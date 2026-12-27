'use client';
import CustomSelect from './custom-select';
// Agent 60 — merchant settings for the Announcement Countdown app, shown on
// the dashboard Apps page while the app is installed. Saves via
// POST /api/dashboard/[slug]/countdown (merges into Store.settings).
import {useState} from 'react';import {useRouter} from 'next/navigation';
import {CountdownTimer} from './countdown-timer';
import type {CountdownConfig} from '@/lib/countdown';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
export function CountdownSettings({slug,initial}:{slug:string;initial:CountdownConfig}){
 const router=useRouter();
 const [message,setMessage]=useState(initial.message);
 const [endsAt,setEndsAt]=useState((initial.endsAt||'').slice(0,16));
 const [expiredText,setExpiredText]=useState(initial.expiredText);
 const [link,setLink]=useState(initial.link);
 const [evergreen,setEvergreen]=useState(initial.evergreen);
 const [busy,setBusy]=useState(false);const [msg,setMsg]=useState('');const [err,setErr]=useState('');
 const edit=(fn:()=>void)=>{fn();setMsg('');setErr('');};
 const current={message,endsAt,expiredText,link,evergreen};
 const [snap,setSnap]=useState(()=>JSON.stringify({message:initial.message,endsAt:(initial.endsAt||'').slice(0,16),expiredText:initial.expiredText,link:initial.link,evergreen:initial.evergreen}));
 const dirty=JSON.stringify(current)!==snap;
 async function save(){
  if(busy||!dirty)return;
  setBusy(true);setMsg('');setErr('');
  try{
   const r=await fetch(`/api/dashboard/${slug}/countdown`,{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(current)});
   const d=await r.json().catch(()=>({}));
   if(r.ok){setSnap(JSON.stringify(current));setMsg(endsAt&&new Date(endsAt).getTime()<=Date.now()&&!evergreen?'Countdown saved — the end date has passed, so shoppers see the "after it ends" text.':'Countdown saved — it is live on your storefront.');router.refresh()}
   else setErr(humanError({status:r.status,server:d.error,action:'Countdown save',dataSafe:'Your saved countdown is unchanged.'}));
  }catch{setErr(NETWORK_ERROR('Countdown save'))}
  finally{setBusy(false)}
 }
 return <div className="card" style={{marginTop:24}}>
  <h3 style={{marginTop:0}}>Announcement Countdown settings</h3>
  <p className="muted">A live ticking sale bar at the top of every storefront page.
   Leave the end date empty (with daily restart on) to count down to tonight midnight every day.</p>
  {msg&&<div className="success" role="status">{msg}</div>}{err&&<div className="error" role="alert">{err}</div>}
  {endsAt&&new Date(endsAt).getTime()<=Date.now()&&<p role="status" style={{color:'#92400e',fontWeight:650,fontSize:13.5}}>That end date has already passed{evergreen?' — with daily restart on, the bar counts to tonight midnight instead.':' — shoppers will see the "after it ends" text, not a ticking timer.'}</p>}
  <label htmlFor="cd-message">Bar message</label>
  <input id="cd-message" className="input" maxLength={160} value={message} onChange={e=>edit(()=>setMessage(e.target.value))}
   placeholder="Sale ends soon — order today!"/>
  <div className="form-grid">
   <div><label htmlFor="cd-ends">Sale ends at (empty = daily)</label>
    <input id="cd-ends" className="input" type="datetime-local" value={endsAt} onChange={e=>edit(()=>setEndsAt(e.target.value))}/></div>
   <div><label htmlFor="cd-expired">Text after it ends</label>
    <input id="cd-expired" className="input" maxLength={160} value={expiredText} onChange={e=>edit(()=>setExpiredText(e.target.value))}
     placeholder="Offer ended"/></div>
   <div><label htmlFor="cd-link">Bar link (optional, /path or https://…)</label>
    <input id="cd-link" className="input" maxLength={500} value={link} onChange={e=>edit(()=>setLink(e.target.value))}
     placeholder={`/s/${slug}/shop`}/></div>
   <div><label htmlFor="cd-evergreen">Restart daily at midnight</label>
    <CustomSelect id="cd-evergreen" className="input" value={evergreen?'yes':'no'} onChange={e=>edit(()=>setEvergreen(e.target.value==='yes'))}>
     <option value="yes">Yes — always ticking</option>
     <option value="no">No — stop at the end date</option></CustomSelect></div>
  </div>
  <div className="row" style={{marginTop:16,gap:16,alignItems:'center',flexWrap:'wrap'}}>
   <button className="btn small" style={{minHeight:44}} disabled={busy||!dirty} onClick={save}>{busy?'Saving…':dirty?'Save countdown':'Saved ✓'}</button>
   <span role="status" style={{display:'inline-flex',alignItems:'center',gap:7,fontSize:13.5,fontWeight:650}}>
    <span aria-hidden="true" style={{width:9,height:9,borderRadius:99,background:busy||dirty?'#f59e0b':'#22c55e'}}/>
    {busy?'Saving…':dirty?'Unsaved changes':'Saved'}</span>
   <span className="muted">Preview: {message||'Sale ends soon — order today!'}{' '}
    <CountdownTimer endsAt={endsAt} evergreen={evergreen} variant="bar" expiredText={expiredText||'Offer ended'}/></span>
  </div>
 </div>;
}
