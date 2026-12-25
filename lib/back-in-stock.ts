import {prisma} from './prisma';
import {hasApp} from './apps';

// Back in Stock app: per-product AND per-variant notify-me requests.
// (Rewritten from raw SQLite SQL — `?` placeholders/DATETIME — which could
// never run on the live Postgres database; now plain Prisma.)
// When stock goes above 0 (inventory restock, returns, manual dashboard
// notify) every pending requester for that product/variant is emailed once
// and marked notified. Re-subscribing after a notification resets the row
// to pending for the next sell-out. Shoppers can unsubscribe themselves.

export type SubscribeResult={ok:true;already:boolean}|{ok:false;status:number;error:string};

const sellable=(v:any)=>!!v&&v.active!==false&&(v.trackStock===false||v.stock>0||String(v.backorder||'').startsWith('allow'));

export async function subscribeStockAlert(storeSlug:string,productId:string,emailRaw:string,variantId=''):Promise<SubscribeResult>{
 const email=emailRaw.toLowerCase().trim();
 const store=await prisma.store.findUnique({where:{slug:storeSlug}});
 if(!store||store.status!=='active')return{ok:false,status:404,error:'Store not found'};
 if(!hasApp(store,'backinstock'))return{ok:false,status:403,error:'Back in Stock app is not installed on this store.'};
 const product=await prisma.product.findFirst({where:{id:productId,storeId:store.id,status:'active'},
  include:{variants:true}});
 if(!product)return{ok:false,status:404,error:'Product not found'};
 let variantTitle='';
 if(variantId){
  const v=product.variants.find((x:any)=>x.id===variantId);
  if(!v)return{ok:false,status:404,error:'Variant not found'};
  if(sellable(v))return{ok:false,status:409,error:'This variant is already in stock.'};
  variantTitle=v.title||'';
 }else if(product.variants.length?product.variants.some(sellable):product.stock>0){
  return{ok:false,status:409,error:'This product is already in stock.'};
 }
 const existing=await (prisma as any).stockAlert.findUnique({
  where:{productId_variantId_email:{productId,variantId,email}}}).catch(()=>null);
 if(existing?.status==='pending')return{ok:true,already:true};
 if(existing)await (prisma as any).stockAlert.update({where:{id:existing.id},
  data:{status:'pending',notifiedAt:null,storeId:store.id,variantTitle}});
 else await (prisma as any).stockAlert.create({
  data:{storeId:store.id,productId,variantId,variantTitle,email,status:'pending'}});
 return{ok:true,already:false};
}

/** Shopper self-unsubscribe (no account needed; email+product is the key). */
export async function unsubscribeStockAlert(storeSlug:string,productId:string,emailRaw:string,variantId=''){
 const email=emailRaw.toLowerCase().trim();
 const store=await prisma.store.findUnique({where:{slug:storeSlug},select:{id:true}});
 if(!store)return{ok:false as const,status:404,error:'Store not found'};
 const r=await (prisma as any).stockAlert.updateMany({
  where:{storeId:store.id,productId,variantId,email,status:'pending'},
  data:{status:'unsubscribed'}}).catch(()=>({count:0}));
 return{ok:true as const,removed:r.count};
}

/** Email pending requesters whose product (or specific variant) is back.
 *  Product-level alerts fire when anything is buyable; variant alerts only
 *  when that variant is. Returns how many were emailed. */
export async function notifyBackInStock(productId:string):Promise<number>{
 const product=await prisma.product.findUnique({where:{id:productId},
  include:{store:true,variants:true}});
 if(!product||product.status!=='active')return 0;
 if(!hasApp(product.store,'backinstock'))return 0;
 const anyBuyable=product.variants.length?product.variants.some(sellable):product.stock>0;
 if(!anyBuyable)return 0;
 const pending=await (prisma as any).stockAlert.findMany({
  where:{productId,status:'pending'},take:500,orderBy:{createdAt:'asc'}}).catch(()=>[]);
 if(!pending.length)return 0;
 const base=(process.env.NEXT_PUBLIC_APP_URL||process.env.APP_URL||'').replace(/\/$/,'');
 const url=`${base}/s/${product.store.slug}/product/${product.id}`;
 let sent=0;
 for(const alert of pending){
  if(alert.variantId){
   const v=product.variants.find((x:any)=>x.id===alert.variantId);
   if(!sellable(v))continue; // that variant still sold out — keep waiting
  }
  try{
   const {sendStoreTemplate}=await import('./email-templates');
   const title=alert.variantTitle?`${product.title} (${alert.variantTitle})`:product.title;
   const r:any=await sendStoreTemplate(product.store as any,'back_in_stock',alert.email,
    {customer_name:'there',product_title:title,store_url:url},
    {idempotencyKey:`back-in-stock:${alert.id}`});
   if(!r.ok&&!r.suppressed)throw new Error(r.error||'not sent');
   await (prisma as any).stockAlert.update({where:{id:alert.id},
    data:{status:'notified',notifiedAt:new Date()}});
   sent++;
  }catch{/* leave pending so a later restock/manual notify retries */}
 }
 return sent;
}

/** Fire-and-forget wrapper for restock paths: never break the stock update. */
export async function notifyBackInStockSafe(productId:string):Promise<void>{
 try{await notifyBackInStock(productId)}catch{}
}

export async function listStockAlerts(storeId:string){
 const alerts=await (prisma as any).stockAlert.findMany({
  where:{storeId},orderBy:{createdAt:'desc'},take:500,
  include:{product:{select:{id:true,title:true,stock:true,image:true}}}}).catch(()=>[]);
 // Demand view: pending waiters per product/variant — what to restock first.
 const demandMap=new Map<string,any>();
 for(const a of alerts){
  if(a.status!=='pending')continue;
  const k=`${a.productId}:${a.variantId||''}`;
  const d=demandMap.get(k)||{productId:a.productId,variantId:a.variantId||'',
   variantTitle:a.variantTitle||'',productTitle:a.product?.title||'',waiting:0,oldestAt:a.createdAt};
  d.waiting++;if(a.createdAt<d.oldestAt)d.oldestAt=a.createdAt;
  demandMap.set(k,d);
 }
 return{
  alerts,
  pending:alerts.filter((a:any)=>a.status==='pending').length,
  notified:alerts.filter((a:any)=>a.status==='notified').length,
  demand:[...demandMap.values()].sort((x,y)=>y.waiting-x.waiting),
 };
}
