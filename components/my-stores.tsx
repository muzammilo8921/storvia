'use client';
import CustomSelect from './custom-select';
import Link from 'next/link';
import {useMemo,useRef,useState} from 'react';
import type {MyStore} from '@/lib/my-stores-shared';
import {filterMyStores,summarizeMyStores} from '@/lib/my-stores-shared';
import {EmptyState} from '@/components/empty-state';
import {PanelPagination} from '@/components/panel-pagination';

const glass:React.CSSProperties={background:'rgba(255,255,255,.72)',backdropFilter:'blur(14px)',WebkitBackdropFilter:'blur(14px)',border:'1px solid rgba(255,255,255,.8)',boxShadow:'0 12px 40px rgba(17,24,39,.08)',borderRadius:20};
const fmtDate=(iso:string)=>{const d=new Date(iso);return isNaN(+d)?'':d.toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'})};
const money=(n:number,c='Rs')=>`${c} ${Number(n||0).toLocaleString(undefined,{maximumFractionDigits:0})}`;
const plain=(s:string)=>String(s||'').replace(/[-_]/g,' ').replace(/^\w/,c=>c.toUpperCase());

/** Searchable / filterable / sortable "My stores" list for /dashboard. */
export function MyStoresList({stores}:{stores:MyStore[]}){
 const [q,setQ]=useState('');const [role,setRole]=useState('all');const [status,setStatus]=useState('all');
 const [plan,setPlan]=useState('all');const [sort,setSort]=useState('recent');const [copied,setCopied]=useState('');
 const [page,setPage]=useState(1);const [perPage,setPerPage]=useState(20);const [copyErr,setCopyErr]=useState<{id:string;msg:string}|null>(null);
 // A copy failure left over from before a search/filter read as if the
 // link now on screen had just failed.
 const resetPage=<T,>(set:(v:T)=>void)=>(v:T)=>{set(v);setPage(1);setCopyErr(null);setCopied('');};
 const copyTimer=useRef<ReturnType<typeof setTimeout>|null>(null);const copySeq=useRef(0);const copyChain=useRef<Promise<void>>(Promise.resolve());
 const summary=useMemo(()=>summarizeMyStores(stores),[stores]);
 const plans=useMemo(()=>[...new Set(stores.map(s=>s.plan))].sort(),[stores]);
 const statuses=useMemo(()=>[...new Set(stores.map(s=>s.status))].sort(),[stores]);
 const shown=useMemo(()=>filterMyStores(stores,{q,role,status,plan,sort}),[stores,q,role,status,plan,sort]);
 const curPage=Math.min(page,Math.max(1,Math.ceil(shown.length/perPage)));
 const pageStores=shown.slice((curPage-1)*perPage,curPage*perPage);
 const copy=async(s:MyStore)=>{const seq=++copySeq.current;try{await (copyChain.current=copyChain.current.then(()=>navigator.clipboard.writeText(location.origin+s.storefrontUrl)));if(seq!==copySeq.current)return;setCopyErr(null);setCopied(s.id);if(copyTimer.current)clearTimeout(copyTimer.current);copyTimer.current=setTimeout(()=>setCopied(''),1800)}catch{if(seq!==copySeq.current)return;setCopied('');setCopyErr({id:s.id,msg:`Copy did not work — the store link is ${location.origin}${s.storefrontUrl}`})}};

 if(!stores.length)return <div style={{marginTop:24}}><EmptyState kind="stores" action={{label:'Create store',href:'/onboarding'}}/></div>;

 const currencies=[...new Set(stores.map(s=>s.currency||'Rs'))];
 const stats:[string,string][]=[['Stores',`${summary.total} (${summary.owned} yours${summary.staff?`, ${summary.staff} staff`:''})`],
  ['Products',String(summary.products)],['Orders',String(summary.orders)],
  ['Pending orders',String(summary.pendingOrders)],
  // Adding Rs + dollars into one "Rs" total would be a made-up number.
  ['Revenue (excl. cancelled)',currencies.length===1?money(summary.revenue,currencies[0]):'Mixed currencies — see each store']];

 return <div>
  <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(170px,100%),1fr))',marginTop:24}}>
   {stats.map(([k,v])=><div key={k} className="card" style={{...glass,padding:'16px 18px'}}>
    <div className="muted" style={{fontSize:12,fontWeight:700,textTransform:'uppercase',letterSpacing:.6}}>{k}</div>
    <div style={{fontSize:22,fontWeight:800,marginTop:4}}>{v}</div></div>)}
  </div>

  <div className="card sv-filter-row" style={{...glass,padding:16,marginTop:20}}>
   <input className="input" type="search" style={{minHeight:48}} aria-label="Search stores" placeholder="Search by store name…" value={q} onChange={e=>resetPage(setQ)(e.target.value)}/>
   <CustomSelect className="input" style={{minHeight:44}} aria-label="Role" value={role} onChange={e=>resetPage(setRole)(e.target.value)}>
    <option value="all">All roles</option><option value="owner">Owned by me</option><option value="staff">Staff access</option></CustomSelect>
   <CustomSelect className="input" style={{minHeight:44}} aria-label="Status" value={status} onChange={e=>resetPage(setStatus)(e.target.value)}>
    <option value="all">All statuses</option>{statuses.map(s=><option key={s} value={s}>{s==='active'?'Store open':s==='suspended'?'Suspended':plain(s)}</option>)}</CustomSelect>
   <CustomSelect className="input" style={{minHeight:44}} aria-label="Plan" value={plan} onChange={e=>resetPage(setPlan)(e.target.value)}>
    <option value="all">All plans</option>{plans.map(p=><option key={p} value={p}>{plain(p)}</option>)}</CustomSelect>
   <CustomSelect className="input" style={{minHeight:44}} aria-label="Sort" value={sort} onChange={e=>resetPage(setSort)(e.target.value)}>
    <option value="recent">Recently updated</option><option value="name">Name A–Z</option>
    <option value="revenue">Revenue</option><option value="orders">Orders</option>
    <option value="products">Products</option><option value="pending">Pending orders</option><option value="oldest">Oldest first</option></CustomSelect>
  </div>
  <p className="muted" role="status" style={{fontSize:13,margin:'12px 0 0'}}>Showing {shown.length} of {stores.length} stores</p>

  {!shown.length?<div style={{marginTop:16}}><EmptyState kind="stores" filtered title="No store matches" action={{label:'Clear filters',onClick:()=>{setQ('');setRole('all');setStatus('all');setPlan('all');setPage(1);setCopyErr(null)}}}/></div>
  :<><div className="grid grid3" style={{marginTop:16}}>{pageStores.map(s=>
   <article key={s.id} className="card" style={{...glass,padding:0,overflow:'hidden',display:'flex',flexDirection:'column'}}>
    <div style={{height:8,background:s.accent}}/>
    <div style={{padding:'20px 22px',display:'flex',flexDirection:'column',gap:10,flex:1}}>
     <div className="row" style={{gap:8}}>
      <span className="pill">{plain(s.category)}</span><span className="pill">{plain(s.plan)} plan</span>
      <span className="pill" style={s.status==='active'?{background:'#dcfce7',color:'#166534'}:{background:'#fee2e2',color:'#991b1b'}}>{s.status==='active'?'Store open':'Suspended — not live'}</span>
      <span className="pill" style={{background:'#e0e7ff',color:'#3730a3'}}>{s.role==='owner'?'Owner':`Staff${s.staffRole?` · ${plain(s.staffRole)}`:''}`}</span>
     </div>
     <h2 style={{margin:0,letterSpacing:-.5}}>{s.name}</h2>
     <p className="muted" style={{margin:0,overflowWrap:'anywhere'}}>/s/{s.slug} · {plain(s.themePreset)} theme · since {fmtDate(s.createdAt)}</p>
     {s.description&&<p className="muted" style={{margin:0,display:'-webkit-box',WebkitLineClamp:2,WebkitBoxOrient:'vertical',overflow:'hidden'}}>{s.description}</p>}
     <div style={{display:'grid',gridTemplateColumns:'repeat(4,minmax(0,1fr))',gap:8,textAlign:'center',marginTop:4}}>
      {([['Products',s.products],['Orders',s.orders],['Pending',s.pendingOrders],['Customers',s.customers]] as [string,number][]).map(([k,v])=>
       <div key={k} style={{background:'rgba(255,255,255,.65)',border:'1px solid #eceaf4',borderRadius:12,padding:'8px 2px'}}>
        <div style={{fontWeight:800}}>{v}</div><div className="muted" style={{fontSize:11}}>{k}</div></div>)}
     </div>
     <p style={{margin:0}}><strong>{money(s.revenue,s.currency)}</strong> <span className="muted">revenue · updated {fmtDate(s.updatedAt)}</span></p>
     <div className="row" style={{marginTop:'auto',gap:8}}>
      <Link className="btn small" style={{minHeight:44}} href={s.dashboardUrl}>Dashboard{s.pendingOrders?` · ${s.pendingOrders} pending`:''}</Link>
      <Link className="btn secondary small" style={{minHeight:44}} href={s.storefrontUrl} target="_blank" rel="noreferrer">View store</Link>
      <button className="btn secondary small" style={{minHeight:44}} onClick={()=>copy(s)}>{copied===s.id?'Copied':'Copy link'}</button>
     </div>
     {copyErr?.id===s.id&&<p className="error" role="alert" style={{margin:0,overflowWrap:'anywhere'}}>{copyErr.msg}</p>}
    </div>
   </article>)}</div>
  <PanelPagination page={curPage} perPage={perPage} total={shown.length} label="Stores pages"
   onSelect={(pg,per)=>{setPerPage(per);setPage(pg);setCopied('');setCopyErr(null);}}/></>}
 </div>;
}
