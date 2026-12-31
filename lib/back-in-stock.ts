import {prisma} from './prisma';
import {hasApp} from './apps';
import {isProductLive} from './products';
import {isOffValue,parseStrictNumber} from './validation';
import {canonicalEmailIdentity,emailCandidateWhere,sameEmailIdentity} from './email-identity';
import {findCandidate,collectCandidates} from './candidate-scan'; // dec29-next68

// Back in Stock app: per-product AND per-variant notify-me requests.
// (Rewritten from raw SQLite SQL — `?` placeholders/DATETIME — which could
// never run on the live Postgres database; now plain Prisma.)
// When stock goes above 0 (inventory restock, returns, manual dashboard
// notify) every pending requester for that product/variant is emailed once
// and marked notified. Re-subscribing after a notification resets the row
// to pending for the next sell-out. Shoppers can unsubscribe themselves.

export type SubscribeResult={ok:true;already:boolean}|{ok:false;status:number;error:string};

// next53: active:"false"/"off" counted sellable (notify mail for a disabled
// variant, subscribe falsely 409). trackStock keeps exact-false: broadening
// "off" there would grant untracked. Stock must be a real number.
export const isSellableVariant=(v:any)=>!!v&&!isOffValue(v.active)&&(v.trackStock===false||(parseStrictNumber(v.stock)??0)>0||(v.backorder==='allow'||v.backorder==='allow_notify'));
const sellable=isSellableVariant;

export async function subscribeStockAlert(storeSlug:string,productId:string,emailRaw:string,variantId='',memberAuthorized=false):Promise<SubscribeResult>{
 const email=emailRaw.toLowerCase().trim().replace(/\.+$/,''); // dotted = same mailbox (dedupe/victim cap/opt-out)
 const store=await prisma.store.findUnique({where:{slug:storeSlug}});
 if(!store||store.status!=='active')return{ok:false,status:404,error:'Store not found'};
 if(!hasApp(store,'backinstock'))return{ok:false,status:403,error:'Back in Stock app is not installed on this store.'};
 const product=await prisma.product.findFirst({where:{id:productId,storeId:store.id,status:'active'},
  include:{variants:true}});
 if(!product||!isProductLive(product as any))return{ok:false,status:404,error:'Product not found'};
 // Member-only: only a signed-in member may subscribe (route checks the
 // session); a typed email alone never unlocks the product's existence.
 if((product as any).memberOnly&&!memberAuthorized)
  return{ok:false,status:404,error:'Product not found'};
 let variantTitle='';
 if(variantId){
  const v=product.variants.find((x:any)=>x.id===variantId);
  if(!v)return{ok:false,status:404,error:'Variant not found'};
  if(sellable(v))return{ok:false,status:409,error:'This variant is already in stock.'};
  variantTitle=v.title||'';
 }else if(product.variants.length?product.variants.some(sellable):product.stock>0){
  return{ok:false,status:409,error:'This product is already in stock.'};
 }
 // dec29-next57: alias spellings are one mailbox — dedupe/cap/opt-out
 // keyed on the raw spelling let a.b+tag rotations plant many alerts
 // (many restock mails) for one victim and dodge the victim cap.
 // dec29-next68: paged — take:200 truncation planted a duplicate
 // alert (extra restock mail) past the dedupe. Truncated = already.
 const existingScan=await findCandidate((skip,take)=>(prisma as any).stockAlert.findMany({
  where:{productId,variantId,OR:emailCandidateWhere(email)},orderBy:{id:'asc'},skip,take}),
  (r:any)=>sameEmailIdentity(r.email,email));
 if(existingScan.truncated&&!existingScan.row)return{ok:true,already:true};
 const existing=existingScan.row;
 if(existing?.status==='pending')return{ok:true,already:true};
 // Cross-store victim cap, charged only at write time (a capture that
 // stores nothing must not burn the victim's budget — same rule as
 // abandoned-cart): per-store caps alone let rotating IPs plant one
 // victim's email on many stores/products, each mailing on restock.
 const {sharedRateLimited}=await import('./auth-guard');
 if(await sharedRateLimited(null,'backinstock-victim',canonicalEmailIdentity(email),10,3600_000))
  return{ok:false,status:429,error:'Too many requests. Try again later.'};
 try{
  // createdAt doubles as the alert-cycle start: resetting it on
  // re-subscribe gives the notify mail a fresh idempotency key, so a
  // second sell-out cycle is not deduped against the first cycle's mail.
  if(existing)await (prisma as any).stockAlert.update({where:{id:existing.id},
   data:{status:'pending',notifiedAt:null,storeId:store.id,variantTitle,createdAt:new Date()}});
  else await (prisma as any).stockAlert.create({
   data:{storeId:store.id,productId,variantId,variantTitle,email,status:'pending'}});
 }catch(e:any){
  if(e?.code!=='P2002')throw e; // concurrent subscribe won the race
  return{ok:true,already:true};
 }
 return{ok:true,already:false};
}

/** Shopper self-unsubscribe (no account needed; email+product is the key). */
export async function unsubscribeStockAlert(storeSlug:string,productId:string,emailRaw:string,variantId=''){
 const email=emailRaw.toLowerCase().trim().replace(/\.+$/,''); // dotted = same mailbox (dedupe/victim cap/opt-out)
 const store=await prisma.store.findUnique({where:{slug:storeSlug},select:{id:true}});
 if(!store)return{ok:false as const,status:404,error:'Store not found'};
 // Product must belong to this store; suspended stores still honour
 // opt-outs (no status filter). DB failure throws — never fake removed:0.
 const product=await prisma.product.findFirst({where:{id:productId,storeId:store.id},select:{id:true}});
 if(!product)return{ok:false as const,status:404,error:'Product not found'};
 const idScan=await collectCandidates((skip,take)=>(prisma as any).stockAlert.findMany({
  where:{storeId:store.id,productId,variantId,OR:emailCandidateWhere(email),status:'pending'},
  select:{id:true,email:true},orderBy:{id:'asc'},skip,take}),
  (r:any)=>sameEmailIdentity(r.email,email));
 // Truncated opt-out scan: throw, never fake removed:0 (caller shows
 // an error and the shopper retries; a silent partial opt-out would
 // keep mailing someone who opted out).
 if(idScan.truncated)throw new Error('Opt-out lookup too large. Try again.');
 const ids=idScan.rows.map((r:any)=>r.id);
 if(!ids.length)return{ok:true as const,removed:0};
 const r=await (prisma as any).stockAlert.updateMany({
  where:{id:{in:ids},status:'pending'},data:{status:'unsubscribed'}});
 return{ok:true as const,removed:r.count};
}

/** Email pending requesters whose product (or specific variant) is back.
 *  Product-level alerts fire when anything is buyable; variant alerts only
 *  when that variant is. Returns how many were emailed. */
export async function notifyBackInStock(productId:string):Promise<number>{
 const product=await prisma.product.findUnique({where:{id:productId},
  include:{store:true,variants:true}});
 if(!product||product.status!=='active'||!isProductLive(product as any))return 0;
 // Marketing mail never leaves a suspended/non-active store, even when
 // a restock/return path calls this directly.
 if((product.store as any).status!=='active')return 0;
 if(!hasApp(product.store,'backinstock'))return 0;
 const anyBuyable=product.variants.length?product.variants.some(sellable):product.stock>0;
 if(!anyBuyable)return 0;
 // Page-stream pending alerts by id cursor (batch65): loading ALL
 // pending into memory then mailing sequentially had no deadline —
 // a popular restock held the request/cron until killed, alerts
 // half-mailed with no record. 25s budget, page by page; unreached
 // alerts stay pending for the next restock/notify (idempotent key
 // makes re-mail safe), and the stop is logged, never silent.
 const base=(process.env.NEXT_PUBLIC_APP_URL||process.env.APP_URL||'').replace(/\/$/,'');
 const url=`${base}/s/${product.store.slug}/product/${product.id}`;
 let sent=0;
 const memberOnly=!!(product as any).memberOnly;
 const deadline=Date.now()+25_000;
 let cursor='';
 pageLoop:
 for(;;){
  if(Date.now()>deadline){console.error('[back-in-stock] deadline exceeded before page scan, alerts remain pending');break}
  const pending=await (prisma as any).stockAlert.findMany({
   where:{productId,status:'pending',...(cursor?{id:{gt:cursor}}:{})},
   take:200,orderBy:{id:'asc'}});
  if(!pending.length)break;
  cursor=pending[pending.length-1].id;
  for(const alert of pending){
  if(Date.now()>deadline){console.error('[back-in-stock] deadline exceeded, remaining alerts stay pending');break pageLoop}
  if(memberOnly){
   // Product became/stayed member-only: email only current members.
   const {emailIsMember}=await import('./member-access');
   if(!(await emailIsMember(product.store.id,alert.email)))continue;
  }
  if(alert.variantId){
   const v=product.variants.find((x:any)=>x.id===alert.variantId);
   if(!sellable(v))continue; // that variant still sold out — keep waiting
  }
  try{
   const {sendStoreTemplate}=await import('./email-templates');
   const title=alert.variantTitle?`${product.title} (${alert.variantTitle})`:product.title;
   const r:any=await sendStoreTemplate(product.store as any,'back_in_stock',alert.email,
    {customer_name:'there',product_title:title,store_url:url},
    {idempotencyKey:`back-in-stock:${alert.id}:${new Date(alert.createdAt).toISOString()}`});
   if(r.suppressed){
    // Recipient unsubscribed/suppressed: close the alert honestly —
    // never mark notified or count a mail that was not sent.
    await (prisma as any).stockAlert.update({where:{id:alert.id},
     data:{status:'unsubscribed'}});
    continue;
   }
   if(!r.ok)throw new Error(r.error||'not sent');
   await (prisma as any).stockAlert.update({where:{id:alert.id},
    data:{status:'notified',notifiedAt:new Date()}});
   sent++;
  }catch{/* leave pending so a later restock/manual notify retries */}
  }
 } // pageLoop
 return sent;
}

/** Fire-and-forget wrapper for restock paths: never break the stock update. */
export async function notifyBackInStockSafe(productId:string):Promise<void>{
 try{await notifyBackInStock(productId)}catch{}
}

export async function listStockAlerts(storeId:string){
 const alerts=await (prisma as any).stockAlert.findMany({
  where:{storeId},orderBy:{createdAt:'desc'},take:500,
  include:{product:{select:{id:true,title:true,stock:true,image:true}}}});
 const [pendingCount,notifiedCount,demandRows]=await Promise.all([
  (prisma as any).stockAlert.count({where:{storeId,status:'pending'}}),
  (prisma as any).stockAlert.count({where:{storeId,status:'notified'}}),
  (prisma as any).stockAlert.groupBy({by:['productId','variantId','variantTitle'],
   where:{storeId,status:'pending'},_count:{_all:true},_min:{createdAt:true}}),
 ]);
 const demandProducts=demandRows.length?await prisma.product.findMany({
  where:{id:{in:[...new Set<string>(demandRows.map((d:any)=>d.productId))]}},
  select:{id:true,title:true}}):[];
 const demandTitle=new Map(demandProducts.map((x:any)=>[x.id,x.title]));
 // Demand view: pending waiters per product/variant — what to restock first.
 const demandMap=new Map<string,any>();
 for(const d of demandRows){
  demandMap.set(`${d.productId}:${d.variantId||''}`,{productId:d.productId,
   variantId:d.variantId||'',variantTitle:d.variantTitle||'',
   productTitle:demandTitle.get(d.productId)||'',waiting:d._count._all,
   oldestAt:d._min.createdAt});
 }
 return{
  // Explicit DTO: never ship raw rows — no sku/barcode (or any future
  // product/variant field) can ride along to the dashboard client.
  alerts:alerts.map((a:any)=>({
   id:a.id,email:a.email,status:a.status,productId:a.productId,
   variantId:a.variantId||'',variantTitle:a.variantTitle||'',
   createdAt:a.createdAt,notifiedAt:a.notifiedAt||null,
   product:a.product?{id:a.product.id,title:a.product.title,
    inStock:a.product.stock>0,image:a.product.image||''}:null,
  })),
  pending:pendingCount,
  notified:notifiedCount,
  demand:[...demandMap.values()].sort((x,y)=>y.waiting-x.waiting),
 };
}
