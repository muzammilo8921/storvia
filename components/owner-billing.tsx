'use client';
import {useEffect,useState} from 'react';
const fmt=(m:number,c='PKR')=>`${c==='PKR'?'Rs':c} ${(m/100).toLocaleString('en-PK')}`;
const day=(d:string)=>new Date(d).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
export function OwnerBilling(){
 const [d,setD]=useState<any>(null);const [msg,setMsg]=useState('');const [busy,setBusy]=useState('');
 const [pw,setPw]=useState('');const [vals,setVals]=useState<Record<string,string>>({});
 const load=()=>fetch('/api/owner/billing').then(r=>r.ok?r.json():null).then(setD).catch(()=>{});
 useEffect(()=>{load()},[]);
 async function act(body:any,key:string){
  setBusy(key);setMsg('');
  try{const r=await fetch('/api/owner/billing',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   const j=await r.json().catch(()=>({}));setMsg(r.ok?(j.message||'Saved.'):(j.error||'Could not save.'));
   if(r.ok){setPw('');setVals({});await load();}}
  catch{setMsg('Network error. Try again.')}
  setBusy('');
 }
 if(!d)return <p className="muted">Loading…</p>;
 return <div>
  {msg&&<p className="card" role="status">{msg}</p>}
  <h2>Pending upgrades ({d.pending.length})</h2>
  {d.pending.length===0?<p className="muted">None.</p>:<div className="card" style={{overflowX:'auto'}}>
   <table className="table"><thead><tr><th>Store</th><th>Plan</th><th>Amount</th><th>Reference</th><th>Since</th><th>Live while pending until</th><th></th></tr></thead>
   <tbody>{d.pending.map((p:any)=><tr key={p.id}>
    <td><b>{p.store?.name}</b><br/><span className="muted">/s/{p.store?.slug} · {p.store?.owner?.email}</span></td>
    <td style={{textTransform:'capitalize'}}>{p.planId}</td><td>{fmt(p.amountMinor,p.currency)}</td>
    <td>{p.manualReference||p.providerRef||'—'}</td><td>{day(p.createdAt)}</td>
    <td>{p.store?.paymentPendingSince?day(new Date(new Date(p.store.paymentPendingSince).getTime()+7*86400_000).toISOString()):'—'}</td>
    <td style={{whiteSpace:'nowrap'}}>
     <button className="btn small" disabled={!!busy} onClick={()=>act({action:'verify',paymentId:p.id},p.id)}>Verify</button>{' '}
     <button className="btn small secondary" disabled={!!busy} onClick={()=>act({action:'reject',paymentId:p.id},p.id)}>Reject</button>
    </td></tr>)}</tbody></table></div>}
  <h2 style={{marginTop:28}}>Providers</h2>
  <div className="grid grid3">{d.providers.map((p:any)=><div className="card" key={p.id}>
   <h3 style={{marginTop:0}}>{p.label}</h3>
   <p><span className="pill">{p.connected
     ?(p.id==='bank_transfer'?`Instructions saved (${p.source})`:`Keys saved (${p.source}${p.mode==='test'?' · test':''}) — hosted checkout on`)
     :'Not connected'}</span></p>
   {p.id!=='bank_transfer'&&<p className="muted" style={{fontSize:12,wordBreak:'break-all'}}>
     Webhook: {typeof window!=='undefined'?window.location.origin:''}/api/webhooks/billing/{p.id}</p>}
   {p.fields.map((label:string,i:number)=>{
    const key=p.id+':'+i;const fieldKey=(p.fieldKeys||[])[i];
    if(fieldKey==='mode')return <select key={key} className="input" style={{marginBottom:8}}
     aria-label={`${p.label} mode`} value={vals[key]||'live'}
     onChange={e=>setVals(v=>({...v,[key]:e.target.value}))}>
     <option value="live">Live</option><option value="test">Test</option></select>;
    if(p.id==='bank_transfer')return <textarea key={key} className="input" style={{marginBottom:8}} rows={3}
     placeholder="Bank name, account title, IBAN / account number" aria-label={label}
     value={vals[key]||''} onChange={e=>setVals(v=>({...v,[key]:e.target.value}))}/>;
    return <input key={key} className="input" style={{marginBottom:8}} type="password"
     autoComplete="off" placeholder={label} aria-label={`${p.label} ${label}`}
     value={vals[key]||''} onChange={e=>setVals(v=>({...v,[key]:e.target.value}))}/>;})}
   <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
    <button className="btn small" disabled={!!busy} onClick={()=>{
     const values:Record<string,string>={};
     (p.fieldKeys||[]).forEach((k:string,i:number)=>{values[k]=vals[p.id+':'+i]||(k==='mode'?'live':'');});
     act({action:'connect',provider:p.id,values,password:pw},p.id);}}>{p.connected?'Update keys':'Connect'}</button>
    {p.connected&&<button className="btn small secondary" disabled={!!busy}
     onClick={()=>act({action:'test',provider:p.id},p.id)}>Test</button>}
    {p.connected&&p.source==='saved'&&<button className="btn small secondary" disabled={!!busy}
     onClick={()=>act({action:'disconnect',provider:p.id,password:pw},p.id)}>Disconnect</button>}
   </div></div>)}</div>
  <input className="input" style={{maxWidth:320,marginTop:12}} type="password" autoComplete="current-password"
   placeholder="Your password (to connect)" aria-label="Your password" value={pw} onChange={e=>setPw(e.target.value)}/>
  <h2 style={{marginTop:28}}>Stores — trial &amp; plan</h2>
  <div className="card" style={{overflowX:'auto'}}><table className="table">
   <thead><tr><th>Store</th><th>Plan</th><th>Status</th><th>Days left</th></tr></thead>
   <tbody>{d.trial.map((s:any)=><tr key={s.id}><td><b>{s.name}</b> <span className="muted">/s/{s.slug}</span></td>
    <td style={{textTransform:'capitalize'}}>{s.plan}</td>
    <td><span className="pill">{s.level==='full'?'Live':s.level==='grace'?'Grace':'Paused'}</span></td>
    <td>{s.level==='grace'?`${s.graceDaysLeft} grace`:s.daysLeft??'—'}</td></tr>)}</tbody></table></div>
  <h2 style={{marginTop:28}}>Invoices</h2>
  {d.invoices.length===0?<p className="muted">None yet.</p>:<div className="card" style={{overflowX:'auto'}}>
   <table className="table"><thead><tr><th>Number</th><th>Store</th><th>Plan</th><th>Amount</th><th>Period</th></tr></thead>
   <tbody>{d.invoices.map((i:any)=><tr key={i.id}><td><a href={`/owner/billing/invoice/${i.id}`}>{i.number}</a></td><td>{i.store?.name}</td>
    <td style={{textTransform:'capitalize'}}>{i.planId}</td><td>{fmt(i.amountMinor,i.currency)}</td>
    <td>{day(i.periodStartsAt)} – {day(i.periodEndsAt)}</td></tr>)}</tbody></table></div>}
  <h2 style={{marginTop:28}}>Payments</h2>
  {!d.payments?.length?<p className="muted">None yet.</p>:<div className="card" style={{overflowX:'auto'}}>
   <table className="table"><thead><tr><th>When</th><th>Store</th><th>Plan</th><th>Amount</th><th>Provider</th><th>Status</th></tr></thead>
   <tbody>{d.payments.map((p:any)=><tr key={p.id}><td>{day(p.createdAt)}</td><td>{p.store?.name}</td>
    <td style={{textTransform:'capitalize'}}>{p.planId}</td>
    <td>{fmt(p.amountMinor,p.currency)}{p.refundedMinor?` (−${fmt(p.refundedMinor,p.currency)})`:''}</td>
    <td style={{textTransform:'capitalize'}}>{String(p.provider).replace('_',' ')}</td>
    <td><span className="pill">{String(p.status).replace('_',' ')}</span></td></tr>)}</tbody></table></div>}
  <h2 style={{marginTop:28}}>Audit</h2>
  {d.audit.length===0?<p className="muted">None yet.</p>:<div className="card" style={{overflowX:'auto'}}>
   <table className="table"><thead><tr><th>When</th><th>Action</th><th>By</th></tr></thead>
   <tbody>{d.audit.map((a:any)=><tr key={a.id}><td>{day(a.createdAt)}</td><td>{a.action}</td><td>{a.actorType}</td></tr>)}</tbody></table></div>}
 </div>;
}
