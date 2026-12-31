// Public developer API v1 (API-key auth, scoped, store-bound).
// GET  /api/v1/:slug/products|orders|customers?take=&skip=
// POST /api/v1/:slug/orders   (write:orders)   create order, server-priced
// POST /api/v1/:slug/products (write:products) create product
// POSTs REQUIRE an Idempotency-Key header: a retry with the same key+body
// replays the stored response and never creates a duplicate order/product
// (lib/api-idempotency.ts).
import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {authenticateApiKey,hasScope,apiResourceDto,apiOrderDto,apiProductDto,type ApiScope} from '@/lib/api-keys';
import {claimIdempotency,completeIdempotency,completeIdempotencyTx,idempotencyKeyError,hashRequestBody} from '@/lib/api-idempotency';
import {assertStoreWritable,assertStoreSellable,requireWritableStore} from '@/lib/tenant';
import {emitWebhook,orderWebhookData,productWebhookData,customerWebhookData} from '@/lib/webhooks-out';
import {slugify,parseJSON,defaultSettings} from '@/lib/utils';
import {isValidProductImageUrl} from '@/lib/product-images';
import {liveProductWhere} from '@/lib/products';
import {isPurchasable} from '@/lib/product-options';
import {neutralizeNoteMarkers} from '@/lib/sanitize'; // dec30-next85
import {normalizeKind,isVirtualKind} from '@/lib/product-types';
import {parseCheckoutSettings} from '@/lib/checkout-settings';
import {randomBytes} from 'node:crypto';
import {z} from 'zod';
import {sharedRateLimited} from '@/lib/auth-guard';
import {jsonRoute} from '@/lib/api-error';
import {readTextCapped} from '@/lib/capped-body';
const SCOPES:Record<string,ApiScope>={products:'read:products',orders:'read:orders',customers:'read:customers'};
async function GETHandler(req:Request,{params}:{params:Promise<{slug:string;resource:string}>}){
 const{slug,resource}=await params;
 // dec30-next78: SCOPES['constructor'] is truthy via the prototype chain;
 // the 404 gate passed and the error leaked function text. Own scopes only.
 const scope=Object.prototype.hasOwnProperty.call(SCOPES,resource)?SCOPES[resource]:undefined;if(!scope)return NextResponse.json({error:'Unknown resource. Use products, orders or customers.'},{status:404});
 const a=await authenticateApiKey(req,slug);if('error' in a)return NextResponse.json({error:a.error},{status:a.status});
 if(!hasScope(a.ctx,scope))return NextResponse.json({error:`This key lacks the ${scope} scope.`},{status:403});
 if(await sharedRateLimited(null,'apiv1',a.ctx.key.id,600,3600_000))return NextResponse.json({error:'Rate limit: 600 requests/hour per key.'},{status:429});
 const u=new URL(req.url);
 const take=Math.min(200,Math.max(1,parseInt(u.searchParams.get('take')||'',10)||50));
 const skip=Math.min(100_000,Math.max(0,parseInt(u.searchParams.get('skip')||'',10)||0)); // unbounded OFFSET is a DB scan lever
 const sid=a.ctx.store.id;let data:any,total=0;
 if(resource==='products'){[data,total]=await Promise.all([
   prisma.product.findMany({where:{storeId:sid},include:{variants:true},orderBy:{createdAt:'desc'},take,skip}),
   prisma.product.count({where:{storeId:sid}})]);}
 else if(resource==='orders'){[data,total]=await Promise.all([
   prisma.order.findMany({where:{storeId:sid},include:{items:true},orderBy:{createdAt:'desc'},take,skip}),
   prisma.order.count({where:{storeId:sid}})]);}
 else{[data,total]=await Promise.all([
   prisma.customer.findMany({where:{storeId:sid},orderBy:{createdAt:'desc'},take,skip}),
   prisma.customer.count({where:{storeId:sid}})]);}
 return NextResponse.json({data:(data as any[]).map(r=>apiResourceDto(resource,r)),pagination:{take,skip,total}});
}

const OrderBody=z.object({
 email:z.string().trim().toLowerCase().email().max(254),
 name:z.string().trim().min(1).max(100),
 phone:z.string().max(30).optional().default(''),
 address:z.string().max(500).optional().default(''),
 city:z.string().max(100).optional().default(''),
 province:z.string().max(100).optional().default(''),
 postalCode:z.string().max(20).optional().default(''),
 note:z.string().max(500).optional().default(''),
 items:z.array(z.object({productId:z.string().min(1).max(100),
  variantId:z.string().max(100).optional().nullable(),
  quantity:z.number().int().min(1).max(999)})).min(1).max(100),
});
const ProductBody=z.object({
 title:z.string().trim().min(1).max(200),
 slug:z.string().max(100).optional().default(''),
 description:z.string().max(20000).optional().default(''),
 price:z.number().min(0).max(100_000_000),
 compareAt:z.number().min(0).max(100_000_000).optional().nullable(),
 stock:z.number().int().min(0).max(1_000_000).optional().default(0),
 sku:z.string().max(100).optional().default(''),
 image:z.string().max(2000).optional().default(''),
 status:z.enum(['active','draft','archived']).optional().default('draft'),
});
const err=(m:string,st=400)=>({status:st,body:{error:m}});

/** Create an order priced from the catalogue (client prices are never
 *  trusted), stock decremented conditionally in the same transaction.
 *  No shipping/tax/discount/gift-card via API: total = subtotal, status
 *  pending, payment pending (collect in dashboard/checkout as usual).
 *  checkoutKey carries the idempotency hash, so even a crash between
 *  order-create and response-store cannot duplicate on retry. */
async function createApiOrder(ctx:any,d:z.infer<typeof OrderBody>,keyHash:string,claimId:string,epoch:number){
 const sid=ctx.store.id;
 const settings={...defaultSettings,...parseJSON<any>(ctx.store.settings,{})};
 const sellable=assertStoreSellable(ctx.store,settings);
 if(!sellable.ok)return err(sellable.error,sellable.status);
 const checkoutKey=`api:${ctx.key.id}:${keyHash}`;
 const prior=await prisma.order.findFirst({where:{storeId:sid,checkoutKey} as any,include:{items:true}});
 if(prior)return{status:201,body:{ok:true,data:apiOrderDto(prior)}};
 const merged=new Map<string,any>();
 for(const i of d.items){const k=i.productId+':'+(i.variantId||'');const m=merged.get(k);
  if(m)m.quantity+=i.quantity;else merged.set(k,{...i});}
 // Same quantity caps as storefront checkout: splitting one item over
 // duplicate lines must not bypass the per-item cap, and the store's
 // checkout quantity settings bind API orders too.
 const checkoutCfg=parseCheckoutSettings(ctx.store.settings);
 if([...merged.values()].some((i:any)=>i.quantity>Math.min(99,checkoutCfg.maxQuantityPerItem)))
  return err(`Maximum ${Math.min(99,checkoutCfg.maxQuantityPerItem)} of any one item per order.`);
 if(checkoutCfg.maxItemsPerOrder>0&&[...merged.values()].reduce((a:number,i:any)=>a+i.quantity,0)>checkoutCfg.maxItemsPerOrder)
  return err(`Maximum ${checkoutCfg.maxItemsPerOrder} items per order at this store.`);
 const lines:any[]=[];
 // next142 N+1 fix: one query for every line's product (was one
 // findFirst per item, up to 100 sequential round-trips per order).
 const prodRows=await prisma.product.findMany({where:{id:{in:[...merged.values()].map(i=>i.productId)},storeId:sid,...liveProductWhere()},include:{variants:true}});
 const prodById=new Map(prodRows.map((p:any)=>[p.id,p]));
 for(const item of merged.values()){
  // Uniform 400 for unknown, cross-tenant, hidden/scheduled, inactive
  // variant, member-only and bundle ids alike: the error must not confirm
  // that an id exists in this (or another) store, nor leak title/stock.
  const prod=prodById.get(item.productId);
  if(!prod||prod.memberOnly||normalizeKind(prod.kind)==='bundle')return err('A product is unavailable.');
  if(!item.variantId&&prod.variants.length>1)return err('Choose a variant for each product with variants.');
  const variant=item.variantId?prod.variants.find((v:any)=>v.id===item.variantId):prod.variants[0];
  if(item.variantId&&!variant)return err('A product is unavailable.');
  if(variant&&variant.active===false)return err('A product is unavailable.');
  const virtual=isVirtualKind(prod.kind);
  const trackStock=!virtual&&(variant?variant.trackStock!==false:true);
  const backorder=variant?String(variant.backorder||'deny'):'deny';
  if(trackStock&&!(variant?isPurchasable(variant,item.quantity):prod.stock>=item.quantity))
   return err('Not enough stock for an item in this order.');
  lines.push({productId:prod.id,variantId:variant?.id||null,title:prod.title,
   variant:prod.variants.length>1?(variant?.title||''):'',
   price:variant?variant.price:prod.price,quantity:item.quantity,trackStock,backorder});
 }
 const subtotal=Math.round(lines.reduce((s,l)=>s+l.price*l.quantity,0)*100)/100;
 const number='API-'+Date.now().toString(36).toUpperCase()+randomBytes(3).toString('hex').toUpperCase();
 // Create + idempotency completion commit atomically (see
 // lib/api-idempotency.ts): a crash/retry can never duplicate the order,
 // and the replayed response is byte-identical to this one. One retry on
 // P2002 covers the customer-upsert / order-number race (the failed
 // transaction rolled its stock decrements back).
 for(let attempt=0;attempt<2;attempt++){
  try{
   const done=await prisma.$transaction(async(tx:any)=>{
    for(const l of lines){
     if(!l.trackStock)continue; // digital/membership/untracked: no decrement
     if(l.variantId){
      const allowBack=(l.backorder==='allow'||l.backorder==='allow_notify');
      const r=await tx.variant.updateMany({where:{id:l.variantId,active:true,...(allowBack?{}:{stock:{gte:l.quantity}})},data:{stock:{decrement:l.quantity}}});
      if(!r.count)throw new Error('STOCK');
      const vars=await tx.variant.findMany({where:{productId:l.productId},select:{stock:true,trackStock:true,active:true}});
      await tx.product.update({where:{id:l.productId},data:{stock:vars.filter((v:any)=>v.active!==false&&v.trackStock!==false).reduce((s:number,v:any)=>s+Math.max(0,v.stock),0)}});
     }else{
      const r=await tx.product.updateMany({where:{id:l.productId,storeId:sid,stock:{gte:l.quantity}},data:{stock:{decrement:l.quantity}}});
      if(!r.count)throw new Error('STOCK');
     }
    }
    // write:orders is not write:customers: an existing customer profile is
    // never overwritten by an API order naming their email. The order row
    // itself carries the submitted name/address for fulfilment.
    // dec31-next141: locked existed-check (checkout lock key) so a
    // first-seen API customer emits customer.created exactly once.
    if(String(process.env.DATABASE_URL||'').startsWith('postgres'))
     await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'customer:'+sid+':'+d.email}))`;
    const existed=await tx.customer.findUnique({where:{storeId_email:{storeId:sid,email:d.email}},select:{id:true}});
    const customer=await tx.customer.upsert({where:{storeId_email:{storeId:sid,email:d.email}},
     update:{},
     create:{storeId:sid,name:d.name,email:d.email,phone:d.phone,address:d.address,city:d.city}});
    const order=await tx.order.create({data:{storeId:sid,customerId:customer.id,channel:'api',number,
     email:d.email,name:d.name,phone:d.phone,address:d.address,city:d.city,
     province:d.province,postalCode:d.postalCode,status:'pending',
     paymentMethod:'cod',paymentStatus:'pending',currency:settings.currency||'Rs',
     subtotal,discount:0,shipping:0,tax:0,total:subtotal,checkoutKey,
     note:[`API order (key ${ctx.key.prefix}…)`,neutralizeNoteMarkers(d.note)].filter(Boolean).join(' · '),
     items:{create:lines.map(l=>({productId:l.productId,title:l.title,variant:l.variant,price:l.price,quantity:l.quantity}))}},
     include:{items:true}});
    const body={ok:true,data:apiOrderDto(order)};
    await completeIdempotencyTx(tx,claimId,201,JSON.stringify(body),epoch);
    return{order,body,newCustomer:existed?null:customer};
   });
   if(done.newCustomer)emitWebhook(sid,'customer.created',customerWebhookData(done.newCustomer)).catch(()=>{});
   emitWebhook(sid,'order.created',orderWebhookData(done.order)).catch(()=>{});
   return{status:201,body:done.body,completed:true};
  }catch(e:any){
   if(String(e?.message||'')==='STOCK')
    return err('Not enough stock for an item in this order.');
   // Lost a race with our own retry: the first order is the order, and
   // its stored response is the identical replay.
   const again=await prisma.order.findFirst({where:{storeId:sid,checkoutKey} as any,include:{items:true}}).catch(()=>null);
   if(again)return{status:201,body:{ok:true,data:apiOrderDto(again)},completed:true};
   // Claim taken over (stale retry won): replay its stored 201 if present,
   // else 409 — never a 500, and never store over the winner's claim.
   if(String(e?.message||'')==='IDEMPOTENCY_CLAIM_LOST'){
    const row=await (prisma as any).apiIdempotencyKey.findUnique({where:{id:claimId}}).catch(()=>null);
    if(row?.status==='completed'&&Number.isInteger(row.responseStatus))
     try{return{status:row.responseStatus,body:JSON.parse(row.responseBody),completed:true}}catch{/* bogus stored body: 409 below */}
    return{...err('A request with this Idempotency-Key is still being processed. Retry with the same key.',409),completed:true};
   }
   if(e?.code==='P2002'&&attempt===0)continue;
   // Product/variant deleted (or otherwise vanished) between the check
   // above and the write: same uniform 400 as unknown/cross-tenant ids,
   // never a 500 that distinguishes the cases.
   if(e?.code==='P2003'||e?.code==='P2025')return err('A product is unavailable.');
   throw e;
  }
 }
 return err('Could not complete the request. Retry with the same Idempotency-Key.',500);
}
async function createApiProduct(ctx:any,d:z.infer<typeof ProductBody>,claimId:string,epoch:number){
 const sid=ctx.store.id;
 const writable=assertStoreWritable(ctx.store);
 if(!writable.ok)return err(writable.error,writable.status);
 if(d.image&&!isValidProductImageUrl(d.image))return err('image must be a valid https image URL.');
 // Slug allocation + create + idempotency completion in ONE transaction
 // (per-store advisory lock serializes slug choice): concurrent creates
 // cannot collide on @@unique([storeId,slug]) into a 500, and a crash or
 // retry can never create a duplicate product — either the product and
 // its replayable 201 response both commit, or neither does.
 let done:any;
 try{done=await prisma.$transaction(async(tx:any)=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'api-product-slug:'+sid}))`;
  let slug=slugify(d.slug||d.title);const base=slug;let i=2;
  while(await tx.product.findFirst({where:{storeId:sid,slug},select:{id:true}}))slug=`${base}-${i++}`;
  const prod=await tx.product.create({data:{storeId:sid,slug,title:d.title,
   description:d.description,price:d.price,compareAt:d.compareAt??null,
   stock:d.stock,sku:d.sku,image:d.image,status:d.status},include:{variants:true}});
  const body={ok:true,data:apiProductDto(prod)};
  await completeIdempotencyTx(tx,claimId,201,JSON.stringify(body),epoch);
  return{prod,body};
 });}catch(e:any){
  // A takeover retry already created+completed: replay its stored
  // response identically instead of 500-ing (which must never delete
  // the winner's claim and reopen duplicate creation).
  if(String(e?.message||'')==='IDEMPOTENCY_CLAIM_LOST'){
   const row=await (prisma as any).apiIdempotencyKey.findUnique({where:{id:claimId}}).catch(()=>null);
   if(row?.status==='completed'&&Number.isInteger(row.responseStatus))
    try{return{status:row.responseStatus,body:JSON.parse(row.responseBody),completed:true}}catch{/* bogus stored body: 409 below */}
   return{...err('A request with this Idempotency-Key is still being processed. Retry with the same key.',409),completed:true};
  }
  throw e;
 }
 emitWebhook(sid,'product.created',productWebhookData(done.prod)).catch(()=>{});
 return{status:201,body:done.body,completed:true};
}
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string;resource:string}>}){
 const{slug,resource}=await params;
 if(resource!=='orders'&&resource!=='products')
  return NextResponse.json({error:'POST is supported for orders and products only.'},{status:405});
 const a=await authenticateApiKey(req,slug);if('error' in a)return NextResponse.json({error:a.error},{status:a.status});
 const scope:ApiScope=resource==='orders'?'write:orders':'write:products';
 if(!hasScope(a.ctx,scope))return NextResponse.json({error:`This key lacks the ${scope} scope.`},{status:403});
 // Suspended gate BEFORE the idempotency claim: no claim row is written
 // and no stored response is replayed for a suspended store. Plan-pause
 // semantics stay with createApiOrder (sellable) / createApiProduct.
 const writable=requireWritableStore(a.ctx.store,{suspendedOnly:true});
 if(!writable.ok)return NextResponse.json({error:writable.error,code:writable.code},{status:writable.status});
 if(await sharedRateLimited(null,'apiv1',a.ctx.key.id,600,3600_000))return NextResponse.json({error:'Rate limit: 600 requests/hour per key.'},{status:429});
 const key=req.headers.get('idempotency-key');
 const keyErr=idempotencyKeyError(key);
 if(keyErr)return NextResponse.json({error:keyErr},{status:400});
 const raw=await readTextCapped(req,200_000); // streamed cap (chunked-safe)
 if(raw===null)return NextResponse.json({error:'Request body too large.'},{status:413});
 const claim=await claimIdempotency({storeId:a.ctx.store.id,apiKeyId:a.ctx.key.id,
  key:key!,resource,requestHash:hashRequestBody(raw)});
 if(claim.kind==='replay')
  return new NextResponse(claim.body,{status:claim.status,
   headers:{'content-type':'application/json','Idempotency-Replayed':'true'}});
 if(claim.kind==='conflict')return NextResponse.json({error:claim.error},{status:claim.status});
 let result:{status:number;body:any;completed?:boolean};
 let parsed:any=null;
 try{parsed=JSON.parse(raw||'{}')}catch{parsed=null}
 if(parsed===null||typeof parsed!=='object'||Array.isArray(parsed))
  result=err('Request body must be a JSON object.');
 else try{
  if(resource==='orders'){
   const p=OrderBody.safeParse(parsed);
   result=p.success?await createApiOrder(a.ctx,p.data,claim.keyHash,claim.id,claim.epoch)
    :err(p.error.issues[0]?.message||'Check the order details.');
  }else{
   const p=ProductBody.safeParse(parsed);
   result=p.success?await createApiProduct(a.ctx,p.data,claim.id,claim.epoch)
    :err(p.error.issues[0]?.message||'Check the product details.');
  }
 }catch(e){
  console.error('[api-v1 POST] failed:',e instanceof Error?e.message:e);
  result=err('Could not complete the request. Retry with the same Idempotency-Key.',500);
 }
 const body=JSON.stringify(result.body);
 // 201 creates already stored this exact body in their transaction;
 // every other outcome is stored now so a retry replays it identically
 // (5xx releases the claim instead — see completeIdempotency).
 if(!result.completed)await completeIdempotency(claim.id,result.status,body,claim.epoch);
 return new NextResponse(body,{status:result.status,headers:{'content-type':'application/json'}});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
