'use client';
import {useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import styles from './customer-account.module.css';
/** Storefront customer account (complete100/087): email-OTP sign-in/register,
 * order history with items/status, loyalty points, editable profile/address. */
type Item={id:string;title:string;variant:string;price:number;quantity:number};
type Order={id:string;number:string;status:string;paymentMethod:string;total:number;discount:number;shipping:number;tax?:number;discountCode?:string|null;createdAt:string;items:Item[]};
type Customer={name:string;email:string;phone:string;address:string;city:string;points:number};
type Address={id:string;label:string;name:string;phone:string;line:string;city:string;country:string;isDefault:boolean};
const STATUS:Record<string,string>={pending:'Pending',confirmed:'Confirmed',processing:'Processing',shipped:'Shipped',delivered:'Delivered',cancelled:'Cancelled',refunded:'Refunded'};

export function CustomerAccount({slug,storeName,currency}:{slug:string;storeName:string;currency:string}){
 const api=`/api/s/${slug}/account`;
 const [loading,setLoading]=useState(true);
 const [customer,setCustomer]=useState<Customer|null>(null);
 const [orders,setOrders]=useState<Order[]>([]);
 const [stats,setStats]=useState({orders:0,spent:0,points:0});
 const [step,setStep]=useState<'email'|'code'>('email');
 const [email,setEmail]=useState('');const [name,setName]=useState('');const [code,setCode]=useState('');
 const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);
 const [form,setForm]=useState({name:'',phone:'',address:'',city:''});
 const [cooldown,setCooldown]=useState(0);
 const [orderQuery,setOrderQuery]=useState('');const [orderStatus,setOrderStatus]=useState('all');
 const [addresses,setAddresses]=useState<Address[]>([]);
 const [addrForm,setAddrForm]=useState<any>(null);
 const statusCounts=useMemo(()=>{const m:Record<string,number>={};for(const o of orders)m[o.status]=(m[o.status]||0)+1;return m;},[orders]);
 const visibleOrders=useMemo(()=>{const q=orderQuery.trim().toLowerCase();
  return orders.filter(o=>(orderStatus==='all'||o.status===orderStatus)&&
   (!q||o.number.toLowerCase().includes(q)||o.items.some(i=>i.title.toLowerCase().includes(q))));},
  [orders,orderQuery,orderStatus]);
 const money=(n:number)=>`${currency} ${Number(n||0).toLocaleString()}`;
 const apply=(d:any)=>{setCustomer(d.customer);setAddresses(d.addresses||[]);setOrders(d.orders||[]);setStats(d.stats||{orders:0,spent:0,points:d.customer?.points||0});
  if(d.customer)setForm({name:d.customer.name||'',phone:d.customer.phone||'',address:d.customer.address||'',city:d.customer.city||''});};
 useEffect(()=>{if(cooldown<=0)return;const t=setTimeout(()=>setCooldown(c=>c-1),1000);return ()=>clearTimeout(t);},[cooldown]);
 useEffect(()=>{fetch(api).then(async r=>{if(r.ok)apply(await r.json());}).catch(()=>{}).finally(()=>setLoading(false));},[api]);
 async function post(body:any){
  setBusy(true);setMsg('');
  try{const r=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   const d=await r.json().catch(()=>({}));
   if(!r.ok){setMsg(d.error||'Something went wrong.');return null;}
   return d;
  }catch{setMsg('Network error. Try again.');return null;}finally{setBusy(false);}
 }
 async function requestOtp(e:{preventDefault():void}){e.preventDefault();
  const d=await post({action:'request-otp',email});if(!d)return;
  // Server cooldown is 60s (issueOtp in lib/auth); match it so Resend does not
  // unlock early and claim a new code was sent when the old one is still valid.
  setStep('code');setCooldown(60);if(!d.cooldown)setCode('');
  setMsg(d.devOtp?`Dev code: ${d.devOtp}`:(d.cooldown?'A code was already sent — it is still valid. Wait a minute before resending.':'We emailed you a 6-digit code. It expires in 10 minutes.'));}
 async function verify(e:React.FormEvent){e.preventDefault();
  const d=await post({action:'verify',email,code,name:name||undefined});if(d)apply(d);}
 async function addressAction(body:any){const d=await post(body);if(d){apply(d);setAddrForm(null);setMsg('Address saved.');}}
 async function logout(){await post({action:'logout'});setCustomer(null);setOrders([]);setStep('email');setCode('');}
 async function saveProfile(e:React.FormEvent){e.preventDefault();setBusy(true);setMsg('');
  try{const r=await fetch(api,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(form)});
   const d=await r.json().catch(()=>({}));
   if(!r.ok)setMsg(d.error||'Could not save.');else{setCustomer(d.customer);setMsg('Profile saved.');}
  }catch{setMsg('Network error.');}finally{setBusy(false);}}

 if(loading)return <div className={`${styles.card} ${styles.loading}`} role="status" aria-label="Loading your account"><div className={styles.skeleton}><div className={styles.bar}/><div className={`${styles.bar} ${styles.barShort}`}/></div><p className="muted">Loading your account…</p></div>;

 if(!customer)return <div className={`${styles.card} ${styles.auth}`}>
  <h1 style={{marginTop:0}}>My account</h1>
  <p className="muted">Sign in to {storeName} with a one-time code sent to your email — no password needed. New here? The same code creates your account and links orders placed with this email.</p>
  {step==='email'
   ? <form onSubmit={requestOtp} style={{display:'grid',gap:12}}>
      <input className="input" type="email" required placeholder="you@example.com" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email"/>
      <button className="btn" disabled={busy}>{busy?'Sending…':'Email me a code'}</button>
     </form>
   : <form onSubmit={verify} style={{display:'grid',gap:12}}>
      <p className="muted" style={{margin:0}}>Code sent to <b>{email}</b></p>
      <input className="input otp-input" inputMode="numeric" pattern="[0-9]{6}" title="Enter the 6-digit code from your email" aria-label="6-digit code" autoFocus required placeholder="6-digit code" value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))} autoComplete="one-time-code"/>
      <input className="input" placeholder="Your name (new customers)" value={name} onChange={e=>setName(e.target.value)} autoComplete="name"/>
      <button className="btn" disabled={busy||code.length!==6}>{busy?'Checking…':'Sign in'}</button>
      <button type="button" className={`btn ${styles.ghost}`} onClick={()=>{setStep('email');setCode('');setCooldown(0);}}>Use a different email</button>
      <button type="button" className={`btn ${styles.ghost}`} disabled={busy||cooldown>0} onClick={requestOtp}>{cooldown>0?`Resend code in ${cooldown}s`:'Resend code'}</button>
     </form>}
  {msg&&<p role="status" aria-live="polite" style={{marginBottom:0}}>{msg}</p>}
  <p className="muted" style={{marginBottom:0}}>Just checking one order? <Link href={`/s/${slug}/track`}>Track it here</Link>.</p>
 </div>;

 const dirty=form.name!==(customer.name||'')||form.phone!==(customer.phone||'')||form.address!==(customer.address||'')||form.city!==(customer.city||'');
 return <div className={styles.wrap}>
  <div className={styles.card} style={{display:'flex',justifyContent:'space-between',gap:16,flexWrap:'wrap',alignItems:'center'}}>
   <div style={{display:'flex',gap:14,alignItems:'center',minWidth:0}}>
    <div className={styles.avatar} aria-hidden="true">{(customer.name||customer.email||'?').trim().charAt(0).toUpperCase()}</div>
    <div style={{minWidth:0}}><h1 style={{margin:'0 0 4px'}}>Assalam-o-Alaikum, {customer.name}</h1>
    <p className="muted" style={{margin:0,overflowWrap:'anywhere'}}>{customer.email}</p></div></div>
   <div style={{display:'flex',gap:10,flexWrap:'wrap'}}>
    <Link className="btn" href={`/s/${slug}/shop`}>Continue shopping</Link>
    <button className={`btn ${styles.ghost}`} onClick={logout}>Sign out</button>
   </div>
  </div>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(160px,1fr))',gap:16}}>
   {[['Orders',String(stats.orders)],['Total spent',money(stats.spent)],['Loyalty points',String(stats.points)]].map(([k,v],i)=>
    <div key={k} className={`${styles.card} ${styles.stat}`} style={{'--i':i+1} as React.CSSProperties}><div className="muted">{k}</div><div className={styles.statValue}>{v}</div></div>)}
  </div>
  <section className={styles.card} style={{'--i':4} as React.CSSProperties}>
   <h2 style={{marginTop:0}}>Order history</h2>
   {!orders.length&&<p className="muted">No orders yet. <Link href={`/s/${slug}/shop`}>Browse the shop</Link> — orders you place with {customer.email} will appear here.</p>}
   {orders.length>1&&<div className={styles.orderTools}>
    <input className={`input ${styles.orderSearch}`} type="search" placeholder="Search order # or product…" aria-label="Search your orders"
     value={orderQuery} onChange={e=>setOrderQuery(e.target.value)}/>
    <div className={styles.chips} role="group" aria-label="Filter orders by status">
     {['all',...Object.keys(STATUS).filter(s=>statusCounts[s])].map(s=>
      <button key={s} type="button" aria-pressed={orderStatus===s}
       className={`${styles.chip}${orderStatus===s?` ${styles.chipOn}`:''}`} onClick={()=>setOrderStatus(s)}>
       {s==='all'?'All':STATUS[s]} <span className={styles.chipCount}>{s==='all'?orders.length:statusCounts[s]}</span>
      </button>)}
    </div>
   </div>}
   {orders.length>0&&!visibleOrders.length&&<p className="muted" role="status">No orders match{orderQuery.trim()?` “${orderQuery.trim()}”`:''}{orderStatus!=='all'?` with status ${STATUS[orderStatus]||orderStatus}`:''}. <button type="button" className={styles.clearBtn} onClick={()=>{setOrderQuery('');setOrderStatus('all');}}>Clear filters</button></p>}
   <div style={{display:'grid',gap:14}}>
    {visibleOrders.map((o,i)=><article key={o.id} className={styles.order} style={{'--i':i} as React.CSSProperties}>
     <div className="row between" style={{flexWrap:'wrap',gap:8}}>
      <b>#{o.number}</b><span className={`pill ${styles.pill}`} data-status={o.status}>{STATUS[o.status]||o.status}</span>
      <span className="muted">{new Date(o.createdAt).toLocaleDateString()}</span>
      <b>{money(o.total)}</b>
     </div>
     <ul style={{margin:'10px 0',paddingLeft:18}}>
      {o.items.map(i=><li key={i.id}>{i.title}{i.variant?` (${i.variant})`:''} × {i.quantity} — {money(i.price*i.quantity)}</li>)}
     </ul>
     <p className="muted" style={{margin:0}}>
      Payment: {o.paymentMethod.toUpperCase()}{o.shipping?` · Shipping ${money(o.shipping)}`:''}{o.tax?` · Tax ${money(o.tax)}`:''}{o.discount?` · Discount${o.discountCode?` (${o.discountCode})`:''} −${money(o.discount)}`:''}
      {' · '}<Link href={`/s/${slug}/track?order=${encodeURIComponent(o.number)}`} aria-label={`Track order ${o.number}`}>Track</Link>
     </p>
    </article>)}
   </div>
  </section>
  <section className={styles.card} style={{'--i':5} as React.CSSProperties}>
   <h2 style={{marginTop:0}}>Address book</h2>
   {!addresses.length&&<p className="muted">No saved addresses yet. Add one and checkout will prefill it.</p>}
   <div style={{display:'grid',gap:10}}>
    {addresses.map(a=><div key={a.id} className="row between" style={{gap:10,flexWrap:'wrap'}}>
     <span><b>{a.label}</b>{a.isDefault&&<span className="pill" style={{marginLeft:8}}>Default</span>}<br/>
      <span className="muted">{[a.name,a.line,a.city,a.country,a.phone].filter(Boolean).join(' · ')}</span></span>
     <span className="row" style={{gap:6}}>
      {!a.isDefault&&<button className={`btn ${styles.ghost}`} disabled={busy} onClick={()=>addressAction({action:'address-default',addressId:a.id})}>Make default</button>}
      <button className={`btn ${styles.ghost}`} onClick={()=>setAddrForm({...a})}>Edit</button>
      <button className={`btn ${styles.ghost}`} disabled={busy} onClick={()=>addressAction({action:'address-delete',addressId:a.id})}>Delete</button>
     </span>
    </div>)}
   </div>
   {!addrForm&&<button className="btn" style={{marginTop:14}} onClick={()=>setAddrForm({label:'Home',name:customer.name,phone:customer.phone,line:'',city:'',country:'',isDefault:addresses.length===0})}>+ Add address</button>}
   {addrForm&&<form style={{display:'grid',gap:12,marginTop:14}} onSubmit={e=>{e.preventDefault();
     const {id,...address}=addrForm;
     addressAction(id?{action:'address-update',addressId:id,address}:{action:'address-add',address});}}>
    <div className="form-grid">
     {(['label','name','phone','city','country'] as const).map(k=><label key={k} style={{textTransform:'capitalize'}}>{k}
      <input className="input" value={addrForm[k]||''} onChange={e=>setAddrForm({...addrForm,[k]:e.target.value})}/></label>)}
    </div>
    <label>Address line<input className="input" required value={addrForm.line||''} onChange={e=>setAddrForm({...addrForm,line:e.target.value})} autoComplete="street-address"/></label>
    <label className="row" style={{gap:8}}><input type="checkbox" checked={!!addrForm.isDefault}
     onChange={e=>setAddrForm({...addrForm,isDefault:e.target.checked})}/> Default address</label>
    <div className="row" style={{gap:8}}>
     <button className="btn" disabled={busy}>{busy?'Saving…':'Save address'}</button>
     <button type="button" className={`btn ${styles.ghost}`} onClick={()=>setAddrForm(null)}>Cancel</button>
    </div>
   </form>}
  </section>
  <section className={styles.card} style={{'--i':6} as React.CSSProperties}>
   <h2 style={{marginTop:0}}>Profile &amp; delivery address</h2>
   <form onSubmit={saveProfile} className="form-grid" style={{display:'grid',gap:12}}>
    <label>Name<input className="input" required value={form.name} onChange={e=>setForm({...form,name:e.target.value})} autoComplete="name"/></label>
    <label>Phone<input className="input" value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})} autoComplete="tel"/></label>
    <label>Address<input className="input" value={form.address} onChange={e=>setForm({...form,address:e.target.value})} autoComplete="street-address"/></label>
    <label>City<input className="input" value={form.city} onChange={e=>setForm({...form,city:e.target.value})} autoComplete="address-level2"/></label>
    <div><button className="btn" disabled={busy||!dirty}>{busy?'Saving…':'Save profile'}</button>{dirty&&<span className={styles.dirty}><span className={styles.dot}/>Unsaved changes</span>}</div>
   </form>
   {msg&&<p role="status" aria-live="polite">{msg}</p>}
  </section>
 </div>;
}
