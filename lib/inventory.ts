// Inventory/stock: single source of truth for stock status + adjustments.
// Product.stock is kept = sum(variant.stock) whenever variants exist, so
// storefront, checkout and dashboard never disagree.
export const LOW_STOCK_THRESHOLD = 5;
export type StockStatus = 'out' | 'low' | 'in';
export const stockStatus = (stock:number, threshold=LOW_STOCK_THRESHOLD):StockStatus =>
  stock<=0 ? 'out' : stock<=threshold ? 'low' : 'in';
export type InvRow = {productId:string;variantId:string|null;title:string;variantTitle:string|null;
  sku:string;price:number;stock:number;status:StockStatus;value:number;productStatus:string};
export function inventoryRows(products:any[], threshold=LOW_STOCK_THRESHOLD):InvRow[]{
  const rows:InvRow[]=[];
  for(const p of products){
    const vars=p.variants||[];
    if(vars.length>1|| (vars.length===1 && vars[0].title!=='Default')){
      for(const v of vars) rows.push({productId:p.id,variantId:v.id,title:p.title,variantTitle:v.title,
        sku:v.sku||p.sku||'',price:v.price,stock:Math.max(0,v.stock||0),
        status:stockStatus(v.stock||0,threshold),value:v.price*Math.max(0,v.stock||0),productStatus:p.status});
    } else rows.push({productId:p.id,variantId:vars[0]?.id??null,title:p.title,variantTitle:null,
      sku:p.sku||'',price:p.price,stock:Math.max(0,p.stock||0),
      status:stockStatus(p.stock||0,threshold),value:p.price*Math.max(0,p.stock||0),productStatus:p.status});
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
  const n=Number(hasSet?body.setTo:body.delta);
  if(!Number.isInteger(n)) return {error:'Stock must be a whole number.'};
  if(hasSet&&(n<0||n>1_000_000)) return {error:'Stock must be between 0 and 1,000,000.'};
  if(hasDelta&&(n===0||Math.abs(n)>1_000_000)) return {error:'Delta must be non-zero and within ±1,000,000.'};
  return hasSet?{setTo:n}:{delta:n};
}
