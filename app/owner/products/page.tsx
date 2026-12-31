import CustomSelect from '../../../components/custom-select';
import Link from 'next/link';
import {redirect} from 'next/navigation';
import {prisma} from '@/lib/prisma';import {money} from '@/lib/utils';
import {OwnerProductStatus} from '@/components/owner-products';
import {parseOwnerProductFilters,ownerProductWhere,ownerProductOrderBy,productSales,ownerProductStats,LOW_STOCK} from '@/lib/owner-products';
export const dynamic='force-dynamic';
export const metadata={title:'All products'}; // dec30-next99 own tab title (was layout default)
import {PanelPagination} from '@/components/panel-pagination';import {parsePerPage} from '@/components/panel-pagination-util';
import {panelDate} from '@/components/panel-date';
const PAGE=50;
export default async function Page({searchParams}:{searchParams:Promise<any>}){
 const sp=await searchParams;
 const f=parseOwnerProductFilters(k=>sp[k]);
 const page=Math.max(1,Math.floor(Number(sp.page))||1);const perPage=parsePerPage(sp.per,PAGE);
 const where=ownerProductWhere(f);
 const [total,products,stats,sales,stores]=await Promise.all([
  prisma.product.count({where}),
  prisma.product.findMany({where,orderBy:[ownerProductOrderBy(f.sort),{id:'desc'}],skip:(page-1)*perPage,take:perPage,
   include:{store:{select:{name:true,slug:true,owner:{select:{email:true}}}},
    collection:{select:{title:true}},variants:{select:{id:true,stock:true}}}}),
  ownerProductStats(),productSales(),
  prisma.store.findMany({orderBy:{name:'asc'},select:{name:true,slug:true}}),
 ]);
 const unitsSold=[...sales.values()].reduce((a,s)=>a+s.units,0);
 const productRevenue=[...sales.values()].reduce((a,s)=>a+s.revenue,0);
 // Top sellers need titles/stores for the productIds that actually sold.
 const topIds=[...sales.entries()].sort((a,b)=>b[1].revenue-a[1].revenue).slice(0,6).map(([id])=>id);
 const topProducts=topIds.length?await prisma.product.findMany({where:{id:{in:topIds}},
  select:{id:true,title:true,store:{select:{name:true,slug:true}}}}):[];
 const topSellers=topIds.map(id=>({p:topProducts.find(p=>p.id===id),s:sales.get(id)!})).filter(r=>r.p);
 const pages=Math.max(1,Math.ceil(total/perPage));
 const filtered=!!(f.q||f.status||f.store||f.stock);
 const qs=(over:Record<string,string>)=>{const p=new URLSearchParams();
  const base:Record<string,string>={q:f.q,status:f.status,store:f.store,stock:f.stock,
   sort:f.sort==='newest'?'':f.sort,...over};
  Object.entries(base).forEach(([k,v])=>{if(v)p.set(k,v)});const s=p.toString();return s?`?${s}`:''};
 const stockBadge=(stock:number,status:string)=>{
  if(stock<=0)return <span style={{color:'#dc2626',fontWeight:700}}>Out of stock</span>;
  if(status==='active'&&stock<=LOW_STOCK)return <span style={{color:'#d97706',fontWeight:700}}>{stock} · low</span>;
  return <span>{stock}</span>;};
 if(page>pages)redirect(`/owner/products${qs({page:String(pages),per:String(perPage)})}`);
 return <div><h1>All products</h1>
  <p className="muted">Every product listed on every Storvia store — moderate any listing from here. <a href={`/api/owner/products${qs({format:'csv'})}`} className="op-link" download>Export filtered CSV</a></p>
  <div className="kpis">
   <div className="card kpi"><span className="muted">Total products</span><b>{stats.total}</b><span className="muted">{stats.active} active · {stats.draft} draft{stats.archived?` · ${stats.archived} archived`:''}</span></div>
   <div className="card kpi"><span className="muted">Stores with products</span><b>{stats.storesWithProducts}</b><span className="muted">of {stores.length} stores</span></div>
   <div className="card kpi"><span className="muted">Inventory value</span><b>{money(stats.inventoryValue)}</b><span className="muted">{stats.totalStock.toLocaleString()} units in stock</span></div>
   <div className="card kpi"><span className="muted">Avg price</span><b>{money(stats.avgPrice)}</b><span className="muted">{stats.featured} featured</span></div>
   <div className="card kpi"><span className="muted">Units sold</span><b>{unitsSold.toLocaleString()}</b><span className="muted">{money(productRevenue)} product revenue</span></div>
   <div className="card kpi"><span className="muted">Needs attention</span><b>{stats.outOfStock+stats.lowStock}</b><span className="muted">{stats.outOfStock} out of stock · {stats.lowStock} low (≤{LOW_STOCK})</span></div>
  </div>
  <form method="get" className="card sv-filter-row" style={{marginTop:18}}><input type="hidden" name="per" value={perPage}/>
   <input id="op-q" className="input" name="q" defaultValue={f.q} placeholder="Search…" aria-label="Search products"/>
   <CustomSelect aria-label="Status" id="op-status" className="input" name="status" defaultValue={f.status}><option value="">All statuses</option><option value="active">Active</option><option value="draft">Draft</option><option value="archived">Archived</option></CustomSelect>
   <CustomSelect aria-label="Store" id="op-store" className="input" name="store" defaultValue={f.store}><option value="">All stores</option>{stores.map(s=><option key={s.slug} value={s.slug}>{s.name}</option>)}</CustomSelect>
   <CustomSelect aria-label="Stock" id="op-stock" className="input" name="stock" defaultValue={f.stock}><option value="">Any stock</option><option value="out">Out of stock</option><option value="low">Low (1–{LOW_STOCK})</option><option value="in">In stock</option><option value="featured">Featured</option></CustomSelect>
   <CustomSelect aria-label="Sort" id="op-sort" className="input" name="sort" defaultValue={f.sort}><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="price-high">Price high → low</option><option value="price-low">Price low → high</option><option value="stock-low">Stock low → high</option><option value="title">Title A–Z</option></CustomSelect>
   <button className="btn" type="submit">Filter</button>
   {filtered?<Link href="/owner/products" className="btn secondary">Clear</Link>:null}
  </form>
  <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(320px,100%),1fr))',marginTop:20}}>
   <div className="card" style={{overflowX:'visible'}}><h3 style={{marginTop:0}}>Top sellers by revenue</h3>
    {topSellers.length===0?<p className="muted">No product sales yet.</p>:<table><tbody>{topSellers.map(({p,s})=><tr key={p!.id}>
     <td><Link href={`/s/${p!.store.slug}/product/${p!.id}`} target="_blank" rel="noopener noreferrer" className="op-link">{p!.title}</Link><div className="muted">{p!.store.name}</div></td>
     <td>{s.units} sold</td><td>{money(s.revenue)}</td></tr>)}</tbody></table>}</div>
   <div className="card" style={{overflowX:'visible'}}><h3 style={{marginTop:0}}>Stores by catalogue size</h3>
    {stats.topStores.length===0?<p className="muted">No products yet.</p>:<table><tbody>{stats.topStores.map(t=><tr key={t.slug}>
     <td><Link href={`/owner/products${qs({store:t.slug})}`} className="op-link">{t.name}</Link><div className="muted">/s/{t.slug}</div></td>
     <td>{t.products} products<div className="muted">{t.active} active</div></td><td>{money(t.value)}</td></tr>)}</tbody></table>}</div>
  </div>
  <div className="card" style={{overflowX:'visible',marginTop:20}}>
   <h3 style={{marginTop:0}}>{total} product{total===1?'':'s'}{filtered?' (filtered)':''} · page {page} of {pages}</h3>
   {products.length===0?<p className="muted">No products match. Products appear here the moment any store owner adds one.</p>:
   <table><thead><tr><th scope="col">Product</th><th scope="col">Store</th><th scope="col">Price</th><th scope="col">Stock</th><th scope="col">Sold</th><th scope="col">Status</th><th scope="col">Added</th></tr></thead>
   <tbody>{products.map(p=>{const s=sales.get(p.id);return <tr key={p.id}>
    <td><div style={{display:'flex',gap:10,alignItems:'center'}}>
     {p.image?<img src={p.image} alt="" loading="lazy" decoding="async" width={40} height={40} style={{borderRadius:8,objectFit:'cover',flex:'none'}}/>:
      <span aria-hidden className="op-thumb-empty"/>}
     <span><Link href={`/s/${p.store.slug}/product/${p.id}`} target="_blank" rel="noopener noreferrer" style={{fontWeight:700}}>{p.title}</Link>{p.featured?<span className="op-featured" title="Featured" aria-label="Featured"> ★</span>:''}
      <div className="muted">{[p.sku,p.collection?.title,p.variants.length?`${p.variants.length} variants`:''].filter(Boolean).join(' · ')||'—'}</div></span></div></td>
    <td data-label="Store"><Link href={`/s/${p.store.slug}`} target="_blank" rel="noopener noreferrer" style={{fontWeight:600}}>{p.store.name}</Link><div className="muted">{p.store.owner.email}</div></td>
    <td data-label="Price">{money(p.price)}{p.compareAt&&p.compareAt>p.price?<div className="muted"><s>{money(p.compareAt)}</s></div>:null}</td>
    <td data-label="Stock">{stockBadge(p.stock,p.status)}</td>
    <td data-label="Sold">{s?`${s.units}`:'0'}{s?<div className="muted">{money(s.revenue)}</div>:null}</td>
    <td><OwnerProductStatus id={p.id} status={p.status} title={p.title}/></td>
    <td data-label="Added">{panelDate(p.createdAt,'Asia/Karachi')}</td></tr>})}</tbody></table>}
   <PanelPagination page={page} perPage={perPage} total={total} label="Products pages"
    hrefTemplate={`/owner/products${qs({})}${qs({})?'&':'?'}page={page}&per={per}`}/>
  </div>
 </div>
}
