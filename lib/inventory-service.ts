// Inventory service: the only writer of InventoryLevel + movement ledger.
// Invariant: Variant.stock = sum(level.available) over active fulfillOnline
// locations; Product.stock = sum(variant.stock). Legacy paths that only move
// Variant.stock (product edit/import/cancel) are reconciled here on next use,
// with a 'reconcile' movement, so levels/history never silently drift.
// Oversell: every decrement is a conditional updateMany (stock>=qty / CAS on
// the exact total read), inside the caller's transaction.
import {normalizeReason} from './inventory';
import {parseStoreSettings} from './store-settings';
import {maskedActorIdentity} from './whatsapp-otp-shared'; // dec31-next118: reserved phone-only actor masked

export class InvError extends Error{constructor(public code:string,msg:string){super(msg)}}
const err=(c:string,m:string)=>new InvError(c,m);

/** Central inventory write gate: re-read store status in the caller's
 *  transaction and default-deny anything not explicitly active. Every
 *  inventory writer funnels through ensureDefaultLocation/resync, so a
 *  route that forgets requireWritableStore (or a suspension landing
 *  mid-request) still cannot move stock. */
export async function assertInventoryWritable(tx:any,storeId:string){
 const fresh=await tx.store.findUnique({where:{id:storeId},select:{status:true}});
 if(!fresh||fresh.status!=='active')
  throw err('SUSPENDED','This store is suspended, so inventory changes are blocked. Contact support to restore access.');
}
export async function ensureDefaultLocation(tx:any,store:any){
 await assertInventoryWritable(tx,store.id);
 const locs=await tx.location.findMany({where:{storeId:store.id,active:true},orderBy:[{rank:'asc'},{createdAt:'asc'}]});
 if(locs.length){const d=locs.find((l:any)=>l.isDefault);if(d)return d;
  await tx.location.update({where:{id:locs[0].id},data:{isDefault:true}});return{...locs[0],isDefault:true};}
 const s=parseStoreSettings(store.settings);
 return tx.location.create({data:{storeId:store.id,name:'Main location',address:s.address||'',city:s.city||'',
  country:s.country||'',phone:s.phone||'',isDefault:true,active:true,fulfillOnline:true}});
}
export const listLocations=(tx:any,storeId:string)=>
 tx.location.findMany({where:{storeId},orderBy:[{active:'desc'},{rank:'asc'},{createdAt:'asc'}]});

async function levelFor(tx:any,storeId:string,variantId:string,locationId:string,seed=0){
 const found=await tx.inventoryLevel.findUnique({where:{variantId_locationId:{variantId,locationId}}});
 if(found)return found;
 return tx.inventoryLevel.create({data:{storeId,variantId,locationId,available:Math.max(0,seed)}});
}
/** Bring levels in line with Variant.stock; returns {levels,locations,total}. */
export async function reconcileVariant(tx:any,store:any,product:any,variant:any){
 const def=await ensureDefaultLocation(tx,store);
 const locations=await listLocations(tx,store.id);
 const byId=new Map<string,any>(locations.map((l:any)=>[l.id,l] as [string,any]));
 let levels=await tx.inventoryLevel.findMany({where:{variantId:variant.id}});
 if(!levels.length){levels=[await levelFor(tx,store.id,variant.id,def.id,variant.stock)];}
 const sellable=(ls:any[])=>ls.reduce((s,l)=>{const loc=byId.get(l.locationId);
  return s+(loc?.active&&loc?.fulfillOnline?Math.max(0,l.available):0)},0);
 const total=Math.max(0,variant.stock||0);const diff=total-sellable(levels);
 if(diff!==0){
  if(diff>0){const lv=await levelFor(tx,store.id,variant.id,def.id);
   await tx.inventoryLevel.update({where:{id:lv.id},data:{available:{increment:diff}}});}
  else{let left=-diff;
   const ordered=[...levels].sort((a,b)=>(b.locationId===def.id?1:0)-(a.locationId===def.id?1:0));
   for(const lv of ordered){if(left<=0)break;const loc=byId.get(lv.locationId);
    if(!loc?.active||!loc?.fulfillOnline)continue;
    const take=Math.min(Math.max(0,lv.available),left);if(!take)continue;
    const r=await tx.inventoryLevel.updateMany({where:{id:lv.id,available:{gte:take}},data:{available:{decrement:take}}});
    if(r.count)left-=take;}
   if(left>0)throw err('CONFLICT','Stock changed while reconciling. Retry.');}
  await tx.inventoryMovement.create({data:{storeId:store.id,productId:product.id,variantId:variant.id,
   locationId:def.id,title:product.title+(variant.title&&variant.title!=='Default'?` — ${variant.title}`:''),
   sku:variant.sku||product.sku||'',deltaAvailable:diff,beforeQty:total-diff,afterQty:total,
   reason:'reconcile',actor:'system',note:'Synced location stock from product stock'}});
  levels=await tx.inventoryLevel.findMany({where:{variantId:variant.id}});
 }
 return{levels,locations,def,total};
}
async function resyncProduct(tx:any,productId:string){
 const vars=await tx.variant.findMany({where:{productId},select:{stock:true,active:true,trackStock:true}});
 if(vars.length)await tx.product.update({where:{id:productId},
  data:{stock:vars.filter((v:any)=>v.active!==false&&v.trackStock!==false).reduce((s:number,v:any)=>s+Math.max(0,v.stock),0)}});
}
/** Recompute every Variant.stock from fulfilling levels (after location toggle). */
export async function resyncVariantTotals(tx:any,storeId:string){
 await assertInventoryWritable(tx,storeId);
 const levels=await tx.inventoryLevel.findMany({where:{storeId},include:{location:{select:{active:true,fulfillOnline:true}}}});
 const sums=new Map<string,number>();
 // dec30-next108: seed 0 for every variant that HAS levels. Building
 // sums only from fulfilling levels omitted a variant whose only level
 // sits at a just-withdrawn (fulfillOnline off / inactive) location, so
 // its Variant.stock was never zeroed and withdrawn stock stayed
 // purchasable online. Variants with no levels at all (legacy
 // variant-only stock) are not seeded and stay untouched.
 for(const l of levels)if(!sums.has(l.variantId))sums.set(l.variantId,0);
 for(const l of levels)if(l.location.active&&l.location.fulfillOnline)
  sums.set(l.variantId,(sums.get(l.variantId)||0)+Math.max(0,l.available));
 const products=new Set<string>();
 for(const[variantId,stock]of sums){const v=await tx.variant.update({where:{id:variantId},data:{stock},select:{productId:true}});
  products.add(v.productId);}
 for(const pid of products)await resyncProduct(tx,pid);
}

export type AdjustArgs={store:any;product:any;variant?:any|null;locationId?:string|null;
 setTo?:number;delta?:number;expectedStock?:number;reason?:string;note?:string;actor?:string;
 refType?:string;refId?:string;deltaUnavailable?:number};
/** Adjust stock at one location (or sellable total). Throws InvError codes:
 *  NOT_FOUND | NEGATIVE | CONFLICT (expectedStock/CAS mismatch). */
export async function adjustStock(tx:any,a:AdjustArgs){
 const reason=normalizeReason(a.reason||'correction');
 if(!a.variant){ // legacy product-only stock
  const def=await ensureDefaultLocation(tx,a.store);
  const cur=Math.max(0,a.product.stock||0);
  if(a.expectedStock!==undefined&&a.expectedStock!==cur)throw err('CONFLICT','Stock changed while editing.');
  const target=a.setTo!==undefined?a.setTo:cur+(a.delta||0);
  if(target<0)throw err('NEGATIVE','Adjustment would make stock negative.');
  const r=await tx.product.updateMany({where:{id:a.product.id,stock:a.product.stock},data:{stock:target}});
  if(!r.count)throw err('CONFLICT','Stock changed while editing.');
  await tx.inventoryMovement.create({data:{storeId:a.store.id,productId:a.product.id,locationId:def.id,
   title:a.product.title,sku:a.product.sku||'',deltaAvailable:target-cur,beforeQty:cur,afterQty:target,
   reason,refType:a.refType||'',refId:a.refId||'',actor:maskedActorIdentity(a.actor),note:a.note||''}});
  return{stock:target,locationStock:target,delta:target-cur};
 }
 const{levels,locations,def,total}=await reconcileVariant(tx,a.store,a.product,a.variant);
 const loc=a.locationId?locations.find((l:any)=>l.id===a.locationId&&l.active):null;
 if(a.locationId&&!loc)throw err('NOT_FOUND','Location not found in this store.');
 const level=loc?await levelFor(tx,a.store.id,a.variant.id,loc.id):null;
 const current=loc?Math.max(0,level.available):total;
 if(a.expectedStock!==undefined&&a.expectedStock!==current)
  throw err('CONFLICT',`Stock changed while editing (now ${current}).`);
 const target=a.setTo!==undefined?a.setTo:current+(a.delta||0);
 if(!Number.isInteger(target)||target<0||target>1_000_000)throw err('NEGATIVE','Stock must be a whole number between 0 and 1,000,000.');
 const delta=target-current;
 const sellableDelta=(!loc||loc.fulfillOnline)?delta:0;
 const afterTotal=total+sellableDelta;
 if(afterTotal<0)throw err('NEGATIVE','Adjustment would make stock negative.');
 if(delta!==0){
  // CAS on the exact total read: a concurrent checkout/adjust wins, we abort.
  const cas=await tx.variant.updateMany({where:{id:a.variant.id,stock:a.variant.stock},data:{stock:afterTotal}});
  if(!cas.count)throw err('CONFLICT','Stock changed while editing.');
  if(loc){
   const r=delta>0
    ?await tx.inventoryLevel.updateMany({where:{id:level.id},data:{available:{increment:delta}}})
    :await tx.inventoryLevel.updateMany({where:{id:level.id,available:{gte:-delta}},data:{available:{decrement:-delta}}});
   if(!r.count)throw err('CONFLICT','Stock changed while editing.');
  }else if(delta>0){
   const lv=await levelFor(tx,a.store.id,a.variant.id,def.id);
   await tx.inventoryLevel.update({where:{id:lv.id},data:{available:{increment:delta}}});
  }else{ // spread a total decrement over fulfilling locations, default first
   let left=-delta;const byId=new Map<string,any>(locations.map((l:any)=>[l.id,l] as [string,any]));
   const ordered=[...levels].sort((x,y)=>(y.locationId===def.id?1:0)-(x.locationId===def.id?1:0));
   for(const lv of ordered){if(left<=0)break;const l=byId.get(lv.locationId);
    if(!l?.active||!l?.fulfillOnline)continue;
    const take=Math.min(Math.max(0,lv.available),left);if(!take)continue;
    const r=await tx.inventoryLevel.updateMany({where:{id:lv.id,available:{gte:take}},data:{available:{decrement:take}}});
    if(!r.count)throw err('CONFLICT','Stock changed while editing.');left-=take;}
   if(left>0)throw err('NEGATIVE','Not enough stock at fulfilling locations.');
  }
 }
 if(a.deltaUnavailable&&loc)
  await tx.inventoryLevel.update({where:{id:level.id},
   data:{unavailable:{increment:a.deltaUnavailable}}});
 await tx.inventoryMovement.create({data:{storeId:a.store.id,productId:a.product.id,variantId:a.variant.id,
  locationId:loc?.id||def.id,
  title:a.product.title+(a.variant.title&&a.variant.title!=='Default'?` — ${a.variant.title}`:''),
  sku:a.variant.sku||a.product.sku||'',deltaAvailable:delta,deltaUnavailable:a.deltaUnavailable||0,
  beforeQty:total,afterQty:afterTotal,reason,refType:a.refType||'',refId:a.refId||'',
  actor:maskedActorIdentity(a.actor),note:a.note||''}});
 await resyncProduct(tx,a.product.id);
 return{stock:afterTotal,locationStock:loc?target:afterTotal,delta};
}
/** Incoming per variant+location from open transfers (not sellable). */
export async function incomingMap(tx:any,storeId:string){
 const items=await tx.transferItem.findMany({where:{transfer:{storeId,status:{in:['in_transit','partially_received']}}},
  include:{transfer:{select:{destinationLocationId:true}}}});
 const map=new Map<string,number>();
 for(const it of items){const left=Math.max(0,it.shippedQty-it.receivedQty-it.rejectedQty);
  if(left)map.set(it.variantId+':'+it.transfer.destinationLocationId,
   (map.get(it.variantId+':'+it.transfer.destinationLocationId)||0)+left);}
 return map;
}
