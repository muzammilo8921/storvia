'use client';
import CustomSelect from './custom-select';
import Link from 'next/link';
import {useMemo,useState} from 'react';
import type {MyStore} from '@/lib/my-stores-shared';
import {filterMyStores,summarizeMyStores} from '@/lib/my-stores-shared';
import {EmptyState} from '@/components/empty-state';

const glass:React.CSSProperties={background:'rgba(255,255,255,.72)',backdropFilter:'blur(14px)',WebkitBackdropFilter:'blur(14px)',border:'1px solid rgba(255,255,255,.8)',boxShadow:'0 12px 40px rgba(17,24,39,.08)',borderRadius:20};
const fmtDate=(iso:string)=>{const d=new Date(iso);return isNaN(+d)?'':d.toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'})};
const money=(n:number,c='Rs')=>`${c} ${Number(n||0).toLocaleString(undefined,{maximumFractionDigits:0})}`;

/** Searchable / filterable / sortable "My stores" list for /dashboard. */
export function MyStoresList({stores}:{stores:MyStore[]}){
 const [q,setQ]=useState('');const [role,setRole]=useState('all');const [status,setStatus]=useState('all');
 const [plan,setPlan]=useState('all');const [sort,setSort]=useState('recent');const [copied,setCopied]=useState('');
 const summary=useMemo(()=>summarizeMyStores(stores),[stores]);
 const plans=useMemo(()=>[...new Set(stores.map(s=>s.plan))].sort(),[stores]);
 const statuses=useMemo(()=>[...new Set(stores.map(s=>s.status))].sort(),[stores]);
 const shown=useMemo(()=>filterMyStores(stores,{q,role,status,plan,sort}),[stores,q,role,status,plan,sort]);
 const copy=async(s:MyStore)=>{try{await navigator.clipboard.writeText(location.origin+s.storefrontUrl);setCopied(s.id);setTimeout(()=>setCopied(''),1800)}catch{setCopied('')}};

 if(!stores.length)return <div style={{marginTop:24}}><EmptyState kind="stores" action={{label:'Create store',href:'/onboarding'}}/></div>;

 const stats:[string,string][]=[['Stores',`${summary.total} (${summary.owned} yours${summary.staff?`, ${summary.staff} staff`:''})`],
  ['Products',String(summary.products)],['Orders',String(summary.orders)],
  ['Pending orders',String(summary.pendingOrders)],['Revenue (excl. cancelled)',money(summary.revenue)]];

 return <div>
  <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(170px,1fr))',marginTop:24}}>
   {stats.map(([k,v])=><div key={k} className="card" style={{...glass,padding:'16px 18px'}}>
    <div className="muted" style={{fontSize:12,fontWeight:700,textTransform:'uppercase',letterSpacing:.6}}>{k}</div>
    <div style={{fontSize:22,fontWeight:800,marginTop:4}}>{v}</div></div>)}
  </div>

  <div className="card" style={{...glass,padding:16,marginTop:20,display:'grid',gap:12,gridTemplateColumns:'repeat(auto-fit,minmax(160px,1fr))'}}>
   <input className="input" aria-label="Search stores" placeholder="Search name, slug, category…" value={q} onChange={e=>setQ(e.target.value)}/>
   <CustomSelect className="input" aria-label="Role" value={role} onChange={e=>setRole(e.target.value)}>
    <option value="all">All roles</option><option value="owner">Owned by me</option><option value="staff">Staff access</option></CustomSelect>
   <CustomSelect className="input" aria-label="Status" value={status} onChange={e=>setStatus(e.target.value)}>
    <option value="all">All statuses</option>{statuses.map(s=><option key={s} value={s}>{s}</option>)}</CustomSelect>
   <CustomSelect className="input" aria-label="Plan" value={plan} onChange={e=>setPlan(e.target.value)}>
    <option value="all">All plans</option>{plans.map(p=><option key={p} value={p}>{p}</option>)}</CustomSelect>
   <CustomSelect className="input" aria-label="Sort" value={sort} onChange={e=>setSort(e.target.value)}>
    <option value="recent">Recently updated</option><option value="name">Name A–Z</option>
    <option value="revenue">Revenue</option><option value="orders">Orders</option>
    <option value="products">Products</option><option value="pending">Pending orders</option><option value="oldest">Oldest first</option></CustomSelect>
  </div>
  <p className="muted" style={{margin:'14px 2px 0'}}>Showing {shown.length} of {stores.length} store{stores.length===1?'':'s'}</p>

  {!shown.length?<div style={{marginTop:16}}><EmptyState kind="stores" filtered title="No store matches" action={{label:'Clear filters',onClick:()=>{setQ('');setRole('all');setStatus('all');setPlan('all')}}}/></div>
  :<div className="grid grid3" style={{marginTop:16}}>{shown.map(s=>
   <article key={s.id} className="card" style={{...glass,padding:0,overflow:'hidden',display:'flex',flexDirection:'column'}}>
    <div style={{height:8,background:s.accent}}/>
    <div style={{padding:'20px 22px',display:'flex',flexDirection:'column',gap:10,flex:1}}>
     <div className="row" style={{gap:8}}>
      <span className="pill">{s.category}</span><span className="pill">{s.plan} plan</span>
      <span className="pill" style={s.status==='active'?{background:'#dcfce7',color:'#166534'}:{background:'#fee2e2',color:'#991b1b'}}>{s.status}</span>
      <span className="pill" style={{background:'#e0e7ff',color:'#3730a3'}}>{s.role==='owner'?'Owner':`Staff${s.staffRole?` · ${s.staffRole}`:''}`}</span>
     </div>
     <h2 style={{margin:0,letterSpacing:-.5}}>{s.name}</h2>
     <p className="muted" style={{margin:0}}>/s/{s.slug} · {s.themePreset} theme · since {fmtDate(s.createdAt)}</p>
     {s.description&&<p className="muted" style={{margin:0,display:'-webkit-box',WebkitLineClamp:2,WebkitBoxOrient:'vertical',overflow:'hidden'}}>{s.description}</p>}
     <div style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:8,textAlign:'center',marginTop:4}}>
      {([['Products',s.products],['Orders',s.orders],['Pending',s.pendingOrders],['Customers',s.customers]] as [string,number][]).map(([k,v])=>
       <div key={k} style={{background:'rgba(255,255,255,.65)',border:'1px solid #eceaf4',borderRadius:12,padding:'8px 2px'}}>
        <div style={{fontWeight:800}}>{v}</div><div className="muted" style={{fontSize:11}}>{k}</div></div>)}
     </div>
     <p style={{margin:0}}><strong>{money(s.revenue,s.currency)}</strong> <span className="muted">revenue · updated {fmtDate(s.updatedAt)}</span></p>
     <div className="row" style={{marginTop:'auto',gap:8}}>
      <Link className="btn small" href={s.dashboardUrl}>Dashboard</Link>
      <Link className="btn secondary small" href={s.storefrontUrl} target="_blank">View store</Link>
      <Link className="btn secondary small" href={`${s.dashboardUrl}/orders`}>Orders{s.pendingOrders?` (${s.pendingOrders})`:''}</Link>
      <Link className="btn secondary small" href={`${s.dashboardUrl}/products`}>Products</Link>
      {s.role==='owner'&&<><Link className="btn secondary small" href={`${s.dashboardUrl}/theme`}>Theme</Link>
      <Link className="btn secondary small" href={`${s.dashboardUrl}/settings`}>Settings</Link></>}
      <button className="btn secondary small" onClick={()=>copy(s)}>{copied===s.id?'Copied ✓':'Copy link'}</button>
     </div>
    </div>
   </article>)}</div>}
 </div>;
}
