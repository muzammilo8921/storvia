// Inventory/stock: single source of truth for stock status + adjustments.
// Product.stock is kept = sum(variant.stock) whenever variants exist, so
// storefront, checkout and dashboard never disagree.
export const LOW_STOCK_THRESHOLD = 5;
export type StockStatus = 'out' | 'low' | 'in';
export const stockStatus = (stock:number, threshold=LOW_STOCK_THRESHOLD):StockStatus =>
  stock<=0 ? 'out' : stock<=threshold ? 'low' : 'in';
export type InvRow = {productId:string;variantId:string|null;title:string;variantTitle:string|null;
  sku:string;barcode:string;weightKg:number;price:number;stock:number;status:StockStatus;value:number;productStatus:string;threshold:number};
export const MOVEMENT_REASONS=['correction','count','damaged','quality_control','safety_stock','promotion','received','return_restock','theft_loss','order','order_cancel','transfer_out','transfer_in','transfer_cancel','import','reconcile','other'] as const;
export const normalizeReason=(r:any)=> (MOVEMENT_REASONS as readonly string[]).includes(r)?r:'correction';
/** Effective low-stock threshold: variant override > product override > store default. */
export const effectiveThreshold=(variant:any,product:any,storeDefault=LOW_STOCK_THRESHOLD)=>{
 const v=variant?.lowStockThreshold??product?.lowStockThreshold;
 return Number.isInteger(v)?Math.min(100000,Math.max(0,v)):Math.min(100000,Math.max(0,Math.floor(storeDefault)||0));};
export function inventoryRows(products:any[], threshold=LOW_STOCK_THRESHOLD):InvRow[]{
  const rows:InvRow[]=[];
  for(const p of products){
    const vars=p.variants||[];
    if(vars.length>1|| (vars.length===1 && vars[0].title!=='Default')){
      for(const v of vars){const th=effectiveThreshold(v,p,threshold);rows.push({productId:p.id,variantId:v.id,title:p.title,variantTitle:v.title,
        sku:v.sku||p.sku||'',barcode:v.barcode||'',weightKg:v.weightKg||p.weightKg||0,price:v.price,stock:Math.max(0,v.stock||0),
        status:stockStatus(v.stock||0,th),value:v.price*Math.max(0,v.stock||0),productStatus:p.status,threshold:th});}
    } else{const th=effectiveThreshold(vars[0],p,threshold);rows.push({productId:p.id,variantId:vars[0]?.id??null,title:p.title,variantTitle:null,
      sku:p.sku||'',barcode:vars[0]?.barcode||'',weightKg:vars[0]?.weightKg||p.weightKg||0,price:p.price,stock:Math.max(0,p.stock||0),
      status:stockStatus(p.stock||0,th),value:p.price*Math.max(0,p.stock||0),productStatus:p.status,threshold:th});}
  }
  return rows.sort((a,b)=>a.stock-b.stock||a.title.localeCompare(b.title));
}
export function inventorySummary(rows:InvRow[]){
  return {skus:rows.length,units:rows.reduce((s,r)=>s+r.stock,0),
    value:rows.reduce((s,r)=>s+r.value,0),
    out:rows.filter(r=>r.status==='out').length,low:rows.filter(r=>r.status==='low').length,
    inStock:rows.filter(r=>r.status==='in').length};
}
/** Validate an adjustment: exactly one of setTo / delta, integer, result >=0, capped. */
export function parseAdjustment(body:any):{setTo?:number;delta?:number;error?:string}{
  const hasSet=body?.setTo!==undefined&&body?.setTo!==null&&body?.setTo!=='';
  const hasDelta=body?.delta!==undefined&&body?.delta!==null&&body?.delta!=='';
  if(hasSet===hasDelta) return {error:'Provide exactly one of setTo or delta.'};
  const raw=hasSet?body.setTo:body.delta;
  // Number(true)===1 / Number('0x10')===16 must not become stock writes.
  if(typeof raw!=='number'&&!(typeof raw==='string'&&/^-?\d+$/.test(raw.trim())))
    return {error:'Stock must be a whole number.'};
  const n=Number(raw);
  if(!Number.isInteger(n)) return {error:'Stock must be a whole number.'};
  if(hasSet&&(n<0||n>1_000_000)) return {error:'Stock must be between 0 and 1,000,000.'};
  if(hasDelta&&(n===0||Math.abs(n)>1_000_000)) return {error:'Delta must be non-zero and within ±1,000,000.'};
  return hasSet?{setTo:n}:{delta:n};
}

/** Bulk grid validation (pure): cap 200, setTo+expectedStock integers, no dup rows. */
export function parseBulkItems(body:any):{items?:any[];error?:string}{
 const items=body?.items;
 if(!Array.isArray(items)||items.length===0)return{error:'No items to update.'};
 if(items.length>200)return{error:'Bulk update is limited to 200 rows at a time.'};
 const seen=new Set<string>();
 for(const it of items){
  if(!it||typeof it.productId!=='string'||!it.productId)return{error:'Each row needs a productId.'};
  const key=it.productId+':'+(it.variantId||'')+':'+(it.locationId||'');
  if(seen.has(key))return{error:'Duplicate row in bulk update.'};seen.add(key);
  if(!Number.isInteger(it.setTo)||it.setTo<0||it.setTo>1_000_000)return{error:'Stock must be a whole number between 0 and 1,000,000.'};
  if(!Number.isInteger(it.expectedStock)||it.expectedStock<0||it.expectedStock>1_000_000)return{error:'Each row needs expectedStock (stock when editing started).'};
  if(it.lowStockThreshold!==undefined&&it.lowStockThreshold!==null&&(!Number.isInteger(it.lowStockThreshold)||it.lowStockThreshold<0||it.lowStockThreshold>100000))
   return{error:'Low-stock threshold must be a whole number 0-100,000, or blank.'};
 }
 return{items};
}
