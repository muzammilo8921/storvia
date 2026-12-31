import Link from 'next/link';
import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';
import {inventoryRows,inventorySummary} from '@/lib/inventory';
import {listLocations,incomingMap} from '@/lib/inventory-service';
import {parseStoreSettings} from '@/lib/store-settings';
import {InventoryManager} from '@/components/inventory-manager';import {inventoryKpiValueLabel} from '@/components/inventory-labels';import {isOwnerAdmin,requireWritableStore} from '@/lib/tenant';
import {BackInStockPanel} from '@/components/back-in-stock-panel';import {hasApp} from '@/lib/apps';
import {matchPanelSearch} from '@/lib/text-fold'; // dec31-next119
import {PanelPagination} from '@/components/panel-pagination';import {parsePerPage} from '@/components/panel-pagination-util';
export const dynamic='force-dynamic';
export const metadata={title:'Inventory'}; // dec30-next99 own tab title (was layout default)
const db=prisma as any;
// Inventory: bulk grid, per-item low-stock thresholds, locations, transfers,
// stock history. Single-location stores see no location picker.
export default async function Page({params,searchParams}:{params:Promise<{storeSlug:string}>;
 searchParams:Promise<{status?:string;q?:string;page?:string;per?:string}>}){
 const {storeSlug}=await params;const sp=await searchParams;
 const ctx=await requireStore(storeSlug);if(!ctx)return null;
 const storeSettings=parseStoreSettings(ctx.store.settings);const threshold=storeSettings.lowStockThreshold;const currency=storeSettings.currency;
 // See products page: Variant.barcode drift fallback, never 500 the page.
 const products=await prisma.product.findMany({where:{storeId:ctx.store.id},include:{variants:true},orderBy:{title:'asc'}})
  .catch(async()=>(await (prisma as any).product.findMany({where:{storeId:ctx.store.id},include:{variants:{select:{id:true,productId:true,title:true,price:true,stock:true,sku:true,weightKg:true,optionValues:true,compareAt:true,image:true,trackStock:true,backorder:true,requiresShipping:true,active:true,isDefault:true,position:true,lowStockThreshold:true}}},orderBy:{title:'asc'}}))
   .map((p:any)=>({...p,variants:p.variants.map((v:any)=>({...v,barcode:''}))})));
 let locations:any[]=[];let transfers:any[]=[];let levels:any[]=[];let incoming=new Map<string,number>();
 try{
  // Page render (GET) never mutates inventory: reconciliation/default
  // location creation happen only on gated POST adjust/bulk/location
  // paths, so suspended stores and plain staff cannot write by viewing.
  locations=await listLocations(db,ctx.store.id);
  transfers=await db.transfer.findMany({where:{storeId:ctx.store.id},
   include:{items:true},orderBy:{createdAt:'desc'},take:50});
  levels=await db.inventoryLevel.findMany({where:{storeId:ctx.store.id}});
  incoming=await incomingMap(db,ctx.store.id);
 }catch{/* pre-migration DB: single-pool view still works */}
 const levelByVariant=new Map<string,any[]>();
 for(const l of levels){const arr=levelByVariant.get(l.variantId)||[];arr.push(l);levelByVariant.set(l.variantId,arr);}
 const all=inventoryRows(products,threshold).map(r=>({...r,
  levels:(r.variantId?levelByVariant.get(r.variantId)||[]:[]).map((l:any)=>({locationId:l.locationId,
   available:l.available,unavailable:l.unavailable,incoming:incoming.get(r.variantId+':'+l.locationId)||0})),
  incoming:[...incoming.entries()].filter(([k])=>k.startsWith((r.variantId||'')+':'))
   .reduce((s,[,v])=>s+v,0)}));
 const s=inventorySummary(all);
 const status=['out','low','in'].includes(sp.status||'')?sp.status!:'';
 const q=(sp.q||'').trim();
 let rows=all;
 if(status)rows=rows.filter(r=>r.status===status);
 if(q)rows=rows.filter(r=>matchPanelSearch(r.title+' '+(r.variantTitle||'')+' '+r.sku+' '+(r.barcode||''),q));
 const perPage=parsePerPage(sp.per,25);
 const pages=Math.max(1,Math.ceil(rows.length/perPage));
 const page=Math.min(Math.max(1,Math.floor(Number(sp.page))||1),pages);
 const pageRows=rows.slice((page-1)*perPage,page*perPage);
 const hrefFor=(v:string)=>{const u=new URLSearchParams();if(v)u.set('status',v);if(q)u.set('q',q);u.set('per',String(perPage));
  const qs=u.toString();return `/dashboard/${storeSlug}/inventory${qs?`?${qs}`:''}`;};
 const pageTemplate=(()=>{const u=new URLSearchParams();if(status)u.set('status',status);if(q)u.set('q',q);
  const qs=u.toString();return `/dashboard/${storeSlug}/inventory${qs?`?${qs}&`:'?'}page={page}&per={per}`;})();
 return <div><h1>Inventory</h1>
  <p className="muted">Stock by product and location.</p>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(150px,100%),1fr))',gap:14,margin:'16px 0'}}>
   <div className="card kpi"><span className="muted">Units in stock</span><b>{s.units.toLocaleString()}</b><span className="muted">{s.skus} SKUs</span></div>
   <div className="card kpi"><span className="muted">Inventory value</span><b className="inv-money137">{inventoryKpiValueLabel(all,currency)}</b></div>
   <div className="card kpi"><span className="muted">Out of stock</span><b style={{color:'#dc2626'}}>{s.out}</b></div>
   <div className="card kpi"><span className="muted">Low stock</span><b style={{color:'#d97706'}}>{s.low}</b></div>
  </div>
  <div style={{display:'flex',gap:8,flexWrap:'wrap',overflowX:'visible',alignItems:'center',margin:'0 0 14px',width:'100%',paddingBottom:2}}>
   {[['','All',s.skus],['out','Out of stock',s.out],['low','Low stock',s.low],['in','In stock',s.inStock]].map(([v,l,c])=>
    <Link key={l as string} className="pill" href={hrefFor(v as string)} aria-current={status===v?'page':undefined}
     style={status===v?{background:'linear-gradient(90deg,#bef264,#a3e635)',color:'#1a2e05',borderColor:'#84cc16'}:undefined}>{l} ({c})</Link>)}
   {isOwnerAdmin(ctx.role)&&<Link className="pill" href={`/api/dashboard/${storeSlug}/export-products`}>Export CSV</Link>}
   <form method="get" role="search" style={{display:'flex',gap:6,alignItems:'center',flex:'1 1 240px',minWidth:0}}>
    {status&&<input type="hidden" name="status" value={status}/>}<input type="hidden" name="per" value={perPage}/>
    <input id="inv-q" name="q" type="search" aria-label="Search inventory" defaultValue={q} placeholder="Search product, variant, SKU or barcode"
     style={{flex:'1 1 auto',minWidth:0,minHeight:44,padding:'7px 12px',borderRadius:999,border:'1px solid rgba(190,242,100,.9)',background:'rgba(255,255,255,.88)'}}/>
    <button className="btn small" type="submit">Filter</button>
    {q&&<Link className="pill" href={hrefFor(status)}>Clear</Link>}
   </form>
  </div>

  {all.length===0?<p className="muted">No products yet. <Link href={`/dashboard/${storeSlug}/products`}>Add a product</Link> and its stock will appear here.</p>
  :<><InventoryManager slug={storeSlug} rows={pageRows} locations={locations} transfers={transfers}
     canEdit={isOwnerAdmin(ctx.role)&&requireWritableStore(ctx.store as any).ok} threshold={threshold} currency={currency}/>
  <PanelPagination page={page} perPage={perPage} total={rows.length} label="Inventory pages" hrefTemplate={pageTemplate}/></>}
  {hasApp(ctx.store as any,'backinstock')&&<BackInStockPanel slug={storeSlug}/>}
 </div>;
}
