import Link from 'next/link';
import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';
import {inventoryRows,inventorySummary,LOW_STOCK_THRESHOLD} from '@/lib/inventory';
import {InventoryAdjust} from '@/components/inventory-adjust';import {isOwnerAdmin} from '@/lib/tenant';
export const dynamic='force-dynamic';
// Dedicated Inventory page: every SKU/variant, out/low first, restock inline.
// Reachable at /dashboard/<slug>/inventory (add to sidebar links in layout when integrating).
export default async function Page({params,searchParams}:{params:Promise<{storeSlug:string}>;
 searchParams:Promise<{status?:string;q?:string}>}){
 const {storeSlug}=await params;const sp=await searchParams;
 const ctx=await requireStore(storeSlug);if(!ctx)return null;
 const products=await prisma.product.findMany({where:{storeId:ctx.store.id},include:{variants:true},orderBy:{title:'asc'}});
 const all=inventoryRows(products);const s=inventorySummary(all);
 const status=['out','low','in'].includes(sp.status||'')?sp.status!:'';
 const q=(sp.q||'').trim();
 let rows=all;
 if(status)rows=rows.filter(r=>r.status===status);
 if(q){const needle=q.toLowerCase();rows=rows.filter(r=>(r.title+' '+(r.variantTitle||'')+' '+r.sku).toLowerCase().includes(needle));}
 const hrefFor=(v:string)=>{const u=new URLSearchParams();if(v)u.set('status',v);if(q)u.set('q',q);
  const qs=u.toString();return `/dashboard/${storeSlug}/inventory${qs?`?${qs}`:''}`;};
 const badge=(st:string)=>st==='out'?['Out of stock','#dc2626']:st==='low'?['Low stock','#d97706']:['In stock','#16a34a'];
 return <div><h1>Inventory</h1>
  <p className="muted">Stock for every product and variant. Low = {LOW_STOCK_THRESHOLD} or fewer. Checkout decrements stock atomically; restock or correct counts here.</p>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:14,margin:'16px 0'}}>
   <div className="card kpi"><span className="muted">Units in stock</span><b>{s.units.toLocaleString()}</b><span className="muted">{s.skus} SKUs</span></div>
   <div className="card kpi"><span className="muted">Inventory value</span><b>{s.value.toLocaleString()}</b></div>
   <div className="card kpi"><span className="muted">Out of stock</span><b style={{color:'#dc2626'}}>{s.out}</b></div>
   <div className="card kpi"><span className="muted">Low stock</span><b style={{color:'#d97706'}}>{s.low}</b></div>
  </div>
  <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center',margin:'0 0 14px'}}>
   {[['','All',s.skus],['out','Out of stock',s.out],['low','Low stock',s.low],['in','In stock',s.inStock]].map(([v,l,c])=>
    <Link key={l as string} className="pill" href={hrefFor(v as string)} aria-current={status===v?'page':undefined}
     style={status===v?{background:'linear-gradient(90deg,#bef264,#a3e635)',color:'#1a2e05',borderColor:'#84cc16'}:undefined}>{l} ({c})</Link>)}
   {isOwnerAdmin(ctx.role)&&<Link className="pill" href={`/api/dashboard/${storeSlug}/export-products`}>Export CSV</Link>}
   <form method="get" role="search" style={{display:'inline-flex',gap:6,alignItems:'center',marginLeft:'auto'}}>
    {status&&<input type="hidden" name="status" value={status}/>}
    <label className="muted" htmlFor="inv-q">Search</label>
    <input id="inv-q" name="q" type="search" defaultValue={q} placeholder="Product, variant or SKU"
     style={{padding:'7px 10px',borderRadius:999,border:'1px solid rgba(190,242,100,.9)',background:'rgba(255,255,255,.88)',minWidth:200}}/>
    <button className="btn small" type="submit">Search</button>
    {q&&<Link className="pill" href={hrefFor(status)}>Clear</Link>}
   </form>
  </div>
  <p className="muted" role="status">Showing {rows.length} of {s.skus} SKUs{q?` matching \u201c${q}\u201d`:''}.</p>
  <div className="card" style={{overflowX:'auto'}}>
  {rows.length===0?<p className="muted">{all.length===0
    ?<>No products yet. <Link href={`/dashboard/${storeSlug}/products`}>Add a product</Link> and its stock will appear here.</>
    :<>No inventory rows match{q?` \u201c${q}\u201d`:''}{status?' in this filter':''}. <Link href={`/dashboard/${storeSlug}/inventory`}>Clear search and filters</Link>.</>}</p>:
  <table><thead><tr><th>Product</th><th>SKU</th><th>Price</th><th>Stock</th><th>Status</th><th>Value</th><th>Restock / correct</th></tr></thead>
  <tbody>{rows.map(r=>{const [label,color]=badge(r.status);return <tr key={r.productId+(r.variantId||'')}>
   <td><b>{r.title}</b>{r.variantTitle?` — ${r.variantTitle}`:''}{r.productStatus!=='active'?' (draft)':''}</td>
   <td>{r.sku||'—'}</td><td>{r.price.toLocaleString()}</td><td><b>{r.stock}</b></td>
   <td><span className="pill" style={{color}}>{label}</span></td><td>{r.value.toLocaleString()}</td>
   <td><InventoryAdjust slug={storeSlug} productId={r.productId} variantId={r.variantId} stock={r.stock}/></td></tr>;})}
  </tbody></table>}
  </div></div>;
}
