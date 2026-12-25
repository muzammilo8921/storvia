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
import {claimIdempotency,completeIdempotency,idempotencyKeyError,hashRequestBody} from '@/lib/api-idempotency';
import {assertStoreWritable,assertStoreSellable} from '@/lib/tenant';
import {emitWebhook,orderWebhookData,productWebhookData} from '@/lib/webhooks-out';
import {slugify,parseJSON,defaultSettings} from '@/lib/utils';
import {isValidProductImageUrl} from '@/lib/product-images';
import {randomBytes} from 'node:crypto';
import {z} from 'zod';
import {rateLimit} from '@/lib/auth';
import {jsonRoute} from '@/lib/api-error';
const SCOPES:Record<string,ApiScope>={products:'read:products',orders:'read:orders',customers:'read:customers'};
async function GETHandler(req:Request,{params}:{params:Promise<{slug:string;resource:string}>}){
 const{slug,resource}=await params;
 const scope=SCOPES[resource];if(!scope)return NextResponse.json({error:'Unknown resource. Use products, orders or customers.'},{status:404});
 const a=await authenticateApiKey(req,slug);if('error' in a)return NextResponse.json({error:a.error},{status:a.status});
 if(!hasScope(a.ctx,scope))return NextResponse.json({error:`This key lacks the ${scope} scope.`},{status:403});
 if(!rateLimit('apiv1:'+a.ctx.key.id,600,3600_000))return NextResponse.json({error:'Rate limit: 600 requests/hour per key.'},{status:429});
 const u=new URL(req.url);
 const take=Math.min(200,Math.max(1,parseInt(u.searchParams.get('take')||'',10)||50));
 const skip=Math.max(0,parseInt(u.searchParams.get('skip')||'',10)||0);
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
async function createApiOrder(ctx:any,d:z.infer<typeof OrderBody>,keyHash:string){
 const sid=ctx.store.id;
 const settings={...defaultSettings,...parseJSON<any>(ctx.store.settings,{})};
 const sellable=assertStoreSellable(ctx.store,settings);
 if(!sellable.ok)return err(sellable.error,sellable.status);
 const checkoutKey=`api:${ctx.key.id}:${keyHash}`;
 const prior=await prisma.order.findFirst({where:{storeId:sid,checkoutKey} as any,include:{items:true}});
 if(prior)return{status:201,body:{ok:true,data:apiOrderDto(prior),duplicate:true}};
 const merged=new Map<string,any>();
 for(const i of d.items){const k=i.productId+':'+(i.variantId||'');const m=merged.get(k);
  if(m)m.quantity+=i.quantity;else merged.set(k,{...i});}
 const lines:any[]=[];
 for(const item of merged.values()){
  const prod=await prisma.product.findFirst({where:{id:item.productId,storeId:sid,status:'active'},include:{variants:true}});
  if(!prod)return err('A product is unavailable.');
  if(!item.variantId&&prod.variants.length>1)return err(`Choose a variant for ${prod.title}.`);
  const variant=item.variantId?prod.variants.find((v:any)=>v.id===item.variantId):prod.variants[0];
  if(item.variantId&&!variant)return err('A product variant is unavailable.');
  const stock=variant?variant.stock:prod.stock;
  if(stock<item.quantity)return err(`Not enough stock for ${prod.title} (${stock} left).`);
  lines.push({productId:prod.id,variantId:variant?.id||null,title:prod.title,
   variant:prod.variants.length>1?(variant?.title||''):'',
   price:variant?variant.price:prod.price,quantity:item.quantity});
 }
 const subtotal=Math.round(lines.reduce((s,l)=>s+l.price*l.quantity,0)*100)/100;
 const number='API-'+Date.now().toString(36).toUpperCase()+randomBytes(3).toString('hex').toUpperCase();
 try{
  const order=await prisma.$transaction(async(tx:any)=>{
   for(const l of lines){
    if(l.variantId){
     const r=await tx.variant.updateMany({where:{id:l.variantId,stock:{gte:l.quantity}},data:{stock:{decrement:l.quantity}}});
     if(!r.count)throw new Error('STOCK:'+l.title);
     const vars=await tx.variant.findMany({where:{productId:l.productId},select:{stock:true}});
     await tx.product.update({where:{id:l.productId},data:{stock:vars.reduce((s:number,v:any)=>s+Math.max(0,v.stock),0)}});
    }else{
     const r=await tx.product.updateMany({where:{id:l.productId,stock:{gte:l.quantity}},data:{stock:{decrement:l.quantity}}});
     if(!r.count)throw new Error('STOCK:'+l.title);
    }
   }
   const customer=await tx.customer.upsert({where:{storeId_email:{storeId:sid,email:d.email}},
    update:{name:d.name,...(d.phone?{phone:d.phone}:{})},
    create:{storeId:sid,name:d.name,email:d.email,phone:d.phone,address:d.address,city:d.city}});
   return tx.order.create({data:{storeId:sid,customerId:customer.id,channel:'api',number,
    email:d.email,name:d.name,phone:d.phone,address:d.address,city:d.city,
    province:d.province,postalCode:d.postalCode,status:'pending',
    paymentMethod:'cod',paymentStatus:'pending',currency:settings.currency||'Rs',
    subtotal,discount:0,shipping:0,tax:0,total:subtotal,checkoutKey,
    note:[`API order (key ${ctx.key.prefix}…)`,d.note].filter(Boolean).join(' · '),
    items:{create:lines.map(l=>({productId:l.productId,title:l.title,variant:l.variant,price:l.price,quantity:l.quantity}))}},
    include:{items:true}});
  });
  emitWebhook(sid,'order.created',orderWebhookData(order)).catch(()=>{});
  return{status:201,body:{ok:true,data:apiOrderDto(order)}};
 }catch(e:any){
  if(String(e?.message||'').startsWith('STOCK:'))
   return err(`Not enough stock for ${String(e.message).slice(6)}.`);
  // Lost a race with our own retry: the first order is the order.
  const again=await prisma.order.findFirst({where:{storeId:sid,checkoutKey} as any,include:{items:true}}).catch(()=>null);
  if(again)return{status:201,body:{ok:true,data:apiOrderDto(again),duplicate:true}};
  throw e;
 }
}

async function createApiProduct(ctx:any,d:z.infer<typeof ProductBody>){
 const sid=ctx.store.id;
 const writable=assertStoreWritable(ctx.store);
 if(!writable.ok)return err(writable.error,writable.status);
 if(d.image&&!isValidProductImageUrl(d.image))return err('image must be a valid https image URL.');
 let slug=slugify(d.slug||d.title);const base=slug;let i=2;
 while(await prisma.product.findFirst({where:{storeId:sid,slug},select:{id:true}}))slug=`${base}-${i++}`;
 const prod=await prisma.product.create({data:{storeId:sid,slug,title:d.title,
  description:d.description,price:d.price,compareAt:d.compareAt??null,
  stock:d.stock,sku:d.sku,image:d.image,status:d.status},include:{variants:true}});
 emitWebhook(sid,'product.created',productWebhookData(prod)).catch(()=>{});
 return{status:201,body:{ok:true,data:apiProductDto(prod)}};
}

async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string;resource:string}>}){
 const{slug,resource}=await params;
 if(resource!=='orders'&&resource!=='products')
  return NextResponse.json({error:'POST is supported for orders and products only.'},{status:405});
 const a=await authenticateApiKey(req,slug);if('error' in a)return NextResponse.json({error:a.error},{status:a.status});
 const scope:ApiScope=resource==='orders'?'write:orders':'write:products';
 if(!hasScope(a.ctx,scope))return NextResponse.json({error:`This key lacks the ${scope} scope.`},{status:403});
 if(!rateLimit('apiv1:'+a.ctx.key.id,600,3600_000))return NextResponse.json({error:'Rate limit: 600 requests/hour per key.'},{status:429});
 const key=req.headers.get('idempotency-key');
 const keyErr=idempotencyKeyError(key);
 if(keyErr)return NextResponse.json({error:keyErr},{status:400});
 const raw=await req.text();
 if(raw.length>200_000)return NextResponse.json({error:'Request body too large.'},{status:413});
 const claim=await claimIdempotency({storeId:a.ctx.store.id,apiKeyId:a.ctx.key.id,
  key:key!,resource,requestHash:hashRequestBody(raw)});
 if(claim.kind==='replay')
  return new NextResponse(claim.body,{status:claim.status,
   headers:{'content-type':'application/json','Idempotency-Replayed':'true'}});
 if(claim.kind==='conflict')return NextResponse.json({error:claim.error},{status:claim.status});
 let result:{status:number;body:any};
 try{
  const parsed=JSON.parse(raw||'{}');
  if(resource==='orders'){
   const p=OrderBody.safeParse(parsed);
   result=p.success?await createApiOrder(a.ctx,p.data,claim.keyHash)
    :err(p.error.issues[0]?.message||'Check the order details.');
  }else{
   const p=ProductBody.safeParse(parsed);
   result=p.success?await createApiProduct(a.ctx,p.data)
    :err(p.error.issues[0]?.message||'Check the product details.');
  }
 }catch(e){
  console.error('[api-v1 POST] failed:',e instanceof Error?e.message:e);
  result=err('Could not complete the request. Retry with the same Idempotency-Key.',500);
 }
 const body=JSON.stringify(result.body);
 await completeIdempotency(claim.id,result.status,body);
 return new NextResponse(body,{status:result.status,headers:{'content-type':'application/json'}});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
