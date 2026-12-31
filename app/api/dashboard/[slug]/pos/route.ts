import {NextResponse} from 'next/server';import {z} from 'zod';import {randomBytes} from 'node:crypto';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';import {requireStore,logActivity} from '@/lib/auth';
import {assertStoreSellable,requireWritableStore} from '@/lib/tenant';import {parseJSON,defaultSettings} from '@/lib/utils';
import {resolveUnitPrice,posTotals,cashChange,netTermsDueDate,paymentMethodError,posPaymentLabel,posDiscountCapError,posNetTermsError,POS_STAFF_DISCOUNT_CAP_PERCENT} from '@/lib/pos-b2b';
import {jsonRoute} from '@/lib/api-error';
import {bundleComponents,activatePurchases} from '@/lib/product-types-server';
import {normalizeKind,isVirtualKind,isPreorder} from '@/lib/product-types';
import {emitWebhook,orderWebhookData,customerWebhookData} from '@/lib/webhooks-out'; // dec31-next137, customer.created next143
export const dynamic='force-dynamic';
// POS (in-person) selling. Any store member (owner/admin/staff) can run the
// till — that is the point of POS — but prices/stock/totals are recomputed
// server-side, stock decrements are conditional (no oversell vs checkout),
// and posRef makes a double-tap / retry create exactly one order.
// GET  -> catalog + companies + price lists for the till screen.
// POST {items:[{productId,variantId?,quantity}], companyId?, customerName?,
//       customerEmail?, customerPhone?, discountPercent?, paymentMethod,
//       tendered?, note?, idempotencyKey} -> creates a delivered order,
//       channel 'pos', paymentStatus paid (net terms: pending + due date).

async function GETHandler(_req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 const sid=ctx.store.id;
 const [products,companies,priceLists]=await Promise.all([
  prisma.product.findMany({where:{storeId:sid,status:'active'},include:{variants:true},orderBy:{title:'asc'},take:500}),
  // Till payload caps: 5000 companies + 1000 price lists x 500 items
  // was a ~500k-row response to any staff login on every till load.
  (prisma as any).company.findMany({where:{storeId:sid},orderBy:{name:'asc'},take:1000}),
  (prisma as any).priceList.findMany({where:{storeId:sid},include:{items:{take:500}},orderBy:{name:'asc'},take:200}),
 ]);
 const settings={...defaultSettings,...parseJSON<any>(ctx.store.settings,{})};
 const admin=ctx.role==='owner'||ctx.role==='admin';
 return NextResponse.json({data:{currency:settings.currency||'Rs',
  products:products.map((p:any)=>({id:p.id,title:p.title,price:p.price,stock:p.stock,sku:p.sku||'',image:p.image||'',
   variants:(p.variants||[]).map((v:any)=>({id:v.id,title:v.title,price:v.price,stock:v.stock,sku:v.sku||''}))})),
  companies:companies.map((c:any)=>({id:c.id,name:c.name,paymentTermsDays:c.paymentTermsDays,priceListId:c.priceListId||null})),
  priceLists:priceLists.map((l:any)=>({id:l.id,name:l.name,percentOff:l.percentOff,
   items:(l.items||[]).map((i:any)=>({productId:i.productId,price:i.price}))})),
  canNetTerms:admin,
  discountCapPercent:admin?100:POS_STAFF_DISCOUNT_CAP_PERCENT}});
}

const Body=z.object({
 items:z.array(z.object({productId:z.string().min(1).max(100),variantId:z.string().max(100).optional().nullable(),
  quantity:z.number().int().min(1).max(999)})).min(1).max(100),
 companyId:z.string().max(100).optional().nullable(),
 customerName:z.string().max(100).optional().default(''),
 customerEmail:z.string().max(254).optional().default(''),
 customerPhone:z.string().max(30).optional().default(''),
 discountPercent:z.number().min(0).max(100).optional().default(0),
 paymentMethod:z.enum(['pos_cash','pos_card','pos_bank','b2b_net']),
 tendered:z.number().min(0).max(100000000).optional(),
 note:z.string().max(500).optional().default(''),
 idempotencyKey:z.string().min(8).max(100),
});

async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 const p=Body.safeParse(await readJsonCapped(req,1048576));
 if(!p.success)return NextResponse.json({error:'Check the sale details.'},{status:400});
 const d=p.data,sid=ctx.store.id;
 const settings={...defaultSettings,...parseJSON<any>(ctx.store.settings,{})};
 const writable=requireWritableStore(ctx.store as any,{suspendedOnly:true});
 if(!writable.ok)return NextResponse.json({error:writable.error,code:writable.code},{status:writable.status});
 const sellable=assertStoreSellable(ctx.store as any,settings);
 if(!sellable.ok)return NextResponse.json({error:sellable.error},{status:sellable.status});
 const posRef=`${sid}:${d.idempotencyKey}`;
 const dup=await prisma.order.findUnique({where:{posRef} as any});
 if(dup)return NextResponse.json({ok:true,number:dup.number,total:dup.total,duplicate:true});

 let company:any=null,priceList:any=null;
 if(d.companyId){
  company=await (prisma as any).company.findFirst({where:{id:d.companyId,storeId:sid},
   // Only this cart's price rows: items:true loaded the company's whole
   // price list (unbounded) on every till sale to price <=100 lines.
   include:{priceList:{include:{items:{where:{productId:{in:[...new Set(d.items.map(i=>i.productId))]}}}}}}});
  if(!company)return NextResponse.json({error:'Company not found in this store.'},{status:404});
  priceList=company.priceList||null;
 }
 const capErr=posDiscountCapError(ctx.role,d.discountPercent);
 if(capErr)return NextResponse.json({error:capErr,code:'POS_STAFF_DISCOUNT_CAP',capPercent:POS_STAFF_DISCOUNT_CAP_PERCENT},{status:403});
 const netErr=posNetTermsError(ctx.role,d.paymentMethod);
 if(netErr)return NextResponse.json({error:netErr,code:'POS_NET_TERMS_ADMIN'},{status:403});
 const pmErr=paymentMethodError(d.paymentMethod,!!company);
 if(pmErr)return NextResponse.json({error:pmErr},{status:400});
 if(d.customerEmail&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.customerEmail))
  return NextResponse.json({error:'Customer email looks invalid.'},{status:400});

 // Merge duplicate lines so split quantities cannot bypass the stock check.
 const merged=new Map<string,any>();
 for(const i of d.items){const k=i.productId+':'+(i.variantId||'');const m=merged.get(k);
  if(m)m.quantity+=i.quantity;else merged.set(k,{...i});}
 const lines:any[]=[];
 for(const item of merged.values()){
  const prod=await prisma.product.findFirst({where:{id:item.productId,storeId:sid,status:'active'},include:{variants:true}});
  if(!prod)return NextResponse.json({error:'A product is unavailable.'},{status:400});
  if(!item.variantId&&prod.variants.length>1)
   return NextResponse.json({error:`Choose a variant for ${prod.title}.`},{status:400});
  const variant=item.variantId?prod.variants.find((v:any)=>v.id===item.variantId):prod.variants[0];
  if(item.variantId&&!variant)return NextResponse.json({error:'A product variant is unavailable.'},{status:400});
  if(variant&&(variant as any).active===false)return NextResponse.json({error:'A product variant is unavailable.'},{status:400});
  const stock=variant?variant.stock:prod.stock;
  const base=variant?variant.price:prod.price;
  if(!Number.isFinite(base)||base<0||!Number.isFinite(stock))return NextResponse.json({error:'A product is unavailable.'},{status:400});
  // Product-kind parity with checkout: bundle stock lives in its
  // components (the bundle row's own stock is never sold), digital/
  // membership never decrement, preorder is deposit+release (not a
  // delivered till sale). POS previously decremented the bundle/
  // digital row itself, so components could be sold forever and a
  // paid digital/membership till sale activated nothing.
  const kind=normalizeKind((prod as any).kind);
  if(isPreorder(prod as any))return NextResponse.json({error:`${prod.title} is a pre-order — sell it through the storefront so the deposit and release date are recorded.`},{status:400});
  let bundleComps:any[]|null=null;
  if(kind==='bundle'){
   bundleComps=await bundleComponents(sid,prod.id);
   if(!bundleComps.length)return NextResponse.json({error:`${prod.title} bundle has no contents yet.`},{status:400});
   for(const c of bundleComps)if(c.trackStock&&!String(c.backorder).startsWith('allow')&&c.stock<c.qty*item.quantity)
    return NextResponse.json({error:`Not enough stock for ${prod.title}.`},{status:400});
  }else if(!isVirtualKind(kind)){
   const untracked=variant&&(variant as any).trackStock===false;
   const backorder=variant&&String((variant as any).backorder||'').startsWith('allow');
   if(!untracked&&!backorder&&stock<item.quantity)return NextResponse.json({error:`Not enough stock for ${prod.title} (${stock} left).`},{status:400});
  }
  lines.push({productId:prod.id,variantId:variant?.id||null,title:prod.title,kind,bundleComps,
   trackStock:!isVirtualKind(kind)&&kind!=='bundle'&&(variant as any)?.trackStock!==false,
   backorder:(variant as any)?.backorder||'deny',basePrice:base,
   variant:prod.variants.length>1?(variant?.title||''):'',
   unitPrice:resolveUnitPrice(base,prod.id,priceList),quantity:item.quantity});
 }
 if(lines.some((l:any)=>isVirtualKind(l.kind))&&!(d.customerEmail||company?.email))
  return NextResponse.json({error:'Digital/membership sales need a customer email — the download/membership is delivered there.'},{status:400});
 const {subtotal,discount,total}=posTotals(lines,d.discountPercent);
 let change:number|null=null;
 if(d.paymentMethod==='pos_cash'&&d.tendered!=null){
  change=cashChange(total,d.tendered);
  if(change===null)return NextResponse.json({error:'Cash tendered is less than the total.'},{status:400});
 }
 const due=company&&d.paymentMethod==='b2b_net'?netTermsDueDate(new Date(),company.paymentTermsDays):null;
 const name=(d.customerName||company?.name||'Walk-in customer').slice(0,100);
 const email=(d.customerEmail||company?.email||'').toLowerCase();
 const number='POS-'+Date.now().toString(36).toUpperCase()+randomBytes(3).toString('hex').toUpperCase();
 let order:any;let newCustomer:any=null;
 try{
  order=await prisma.$transaction(async(tx:any)=>{
   for(const l of lines){
    if(l.bundleComps){for(const c of l.bundleComps){
      if(!c.trackStock||String(c.backorder).startsWith('allow'))continue;
      const need=c.qty*l.quantity;
      if(c.variantId){const r=await tx.variant.updateMany({where:{id:c.variantId,stock:{gte:need}},data:{stock:{decrement:need}}});
       if(r.count===0)throw new Error('STOCK:'+l.title);
       const vars=await tx.variant.findMany({where:{productId:c.componentProductId},select:{stock:true,active:true,trackStock:true}});
       await tx.product.update({where:{id:c.componentProductId},data:{stock:vars.filter((v:any)=>v.active!==false&&v.trackStock!==false).reduce((s2:number,v:any)=>s2+Math.max(0,v.stock),0)}});}
      else{const r=await tx.product.updateMany({where:{id:c.componentProductId,stock:{gte:need}},data:{stock:{decrement:need}}});
       if(r.count===0)throw new Error('STOCK:'+l.title);}
     }continue}
    if(!l.trackStock)continue; // digital/membership/untracked: no stock move
    if(l.variantId){
     const r=await tx.variant.updateMany({where:{id:l.variantId,...(String(l.backorder).startsWith('allow')?{}:{stock:{gte:l.quantity}})},data:{stock:{decrement:l.quantity}}});
     if(r.count===0)throw new Error('STOCK:'+l.title);
     const vars=await tx.variant.findMany({where:{productId:l.productId},select:{stock:true,active:true,trackStock:true}});
     await tx.product.update({where:{id:l.productId},data:{stock:vars.filter((v:any)=>v.active!==false&&v.trackStock!==false).reduce((s:number,v:any)=>s+Math.max(0,v.stock),0)}});
    }else{
     const r=await tx.product.updateMany({where:{id:l.productId,stock:{gte:l.quantity}},data:{stock:{decrement:l.quantity}}});
     if(r.count===0)throw new Error('STOCK:'+l.title);
    }
   }
   let customerId:string|null=null;
   if(email){
    // next143: locked existed-check (same lock key as checkout/account/v1)
    // so a first-seen till customer emits customer.created exactly once.
    if(String(process.env.DATABASE_URL||'').startsWith('postgres'))
     await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'customer:'+sid+':'+email}))`;
    const existed=await tx.customer.findUnique({where:{storeId_email:{storeId:sid,email}},select:{id:true}});
    const customer=await tx.customer.upsert({
     where:{storeId_email:{storeId:sid,email}},
     update:{name,phone:d.customerPhone||company?.phone||'',...(company?{companyId:company.id}:{})},
     create:{storeId:sid,name,email,phone:d.customerPhone||company?.phone||'',companyId:company?.id||null}});
    customerId=customer.id;if(!existed)newCustomer=customer;
   }
   return tx.order.create({data:{storeId:sid,customerId,companyId:company?.id||null,channel:'pos',posRef,number,
    email,name,phone:d.customerPhone||company?.phone||'',status:'delivered',
    paymentMethod:d.paymentMethod,paymentStatus:d.paymentMethod==='b2b_net'?'pending':'paid',
    currency:settings.currency||'Rs',subtotal,discount,shipping:0,tax:0,total,
    note:[`POS sale by ${ctx.user.email}`,company?`Company: ${company.name}`:'',
     priceList?`Price list: ${priceList.name} (list saving ${Math.round(lines.reduce((s2:number,l:any)=>s2+Math.max(0,l.basePrice-l.unitPrice)*l.quantity,0)*100)/100})`:'',
     d.paymentMethod==='pos_cash'&&d.tendered!=null?`Cash tendered ${d.tendered}, change ${change}`:'',
     due?`Net terms due ${due.toISOString().slice(0,10)}`:'',
     d.note].filter(Boolean).join(' · '),
    items:{create:lines.map(l=>({productId:l.productId,title:l.title,variant:l.variant,price:l.unitPrice,quantity:l.quantity}))}}});
  });
 }catch(e:any){
  if(String(e?.message||'').startsWith('STOCK:'))
   return NextResponse.json({error:`Not enough stock for ${String(e.message).slice(6)}.`},{status:400});
  // Lost an idempotency race: the first request's order is the sale.
  const again=await prisma.order.findUnique({where:{posRef} as any}).catch(()=>null);
  if(again)return NextResponse.json({ok:true,number:again.number,total:again.total,duplicate:true});
  return NextResponse.json({error:'Could not complete the sale.'},{status:500});
 }
 // Paid till sale delivers digital/membership now (net-terms pending
 // activates on payment confirmation like checkout); failure is logged,
 // never silently swallowed, and status re-save retries activation.
 let activationWarning='';
 if(lines.some((l:any)=>isVirtualKind(l.kind))){
  try{await activatePurchases(order.id,{paid:d.paymentMethod!=='b2b_net',origin:new URL(req.url).origin});}
  catch(e:any){activationWarning='Digital/membership activation failed — open the order and save its status again to retry.';
   await logActivity(ctx.user.email,'order.activation_failed',`${slug} ${number} ${e?.message||''}`).catch(()=>{});}}
 // dec31-next137: a till sale is a real delivered order — it previously
 // emitted no order.created webhook (checkout/v1/exchange parity), so
 // integrations never saw POS revenue. Fresh-sale path only: the
 // idempotency-replay return above never reaches here (emit once).
 if(newCustomer)emitWebhook(sid,'customer.created',customerWebhookData(newCustomer)).catch(()=>{});
 emitWebhook(sid,'order.created',orderWebhookData({...order,items:lines.map(l=>({productId:l.productId,title:l.title,variant:l.variant,price:l.unitPrice,quantity:l.quantity}))})).catch(()=>{});
 await logActivity(ctx.user.email,'pos.sale',`${slug} ${number} total=${total} discount=${d.discountPercent}% role=${ctx.role} ${posPaymentLabel(d.paymentMethod)}${company?` company=${company.name}`:''}${priceList?` priceList=${priceList.name}`:''}${d.tendered!=null?` tendered=${d.tendered}`:''}`);
 return NextResponse.json({ok:true,number:order.number,total,subtotal,discount,change,
  paymentMethod:d.paymentMethod,paymentStatus:order.paymentStatus,
  dueDate:due?due.toISOString().slice(0,10):null,company:company?.name||null,...(activationWarning?{warning:activationWarning}:{})});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
