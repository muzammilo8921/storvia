'use client';
import CustomSelect from './custom-select';
// Agent 60 — merchant settings for the Announcement Countdown app, shown on
// the dashboard Apps page while the app is installed. Saves via
// POST /api/dashboard/[slug]/countdown (merges into Store.settings).
import {useRef,useState} from 'react';import {useRouter} from 'next/navigation';
import {CountdownTimer} from './countdown-timer';
import type {CountdownConfig} from '@/lib/countdown';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {safeCountdownLink} from '@/lib/countdown';
import {SaveStatus} from './save-status';
import {useUnsavedGuard} from './use-unsaved-guard';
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
 const busyRef=useRef(false);const currentRef=useRef(current);currentRef.current=current;
 const [snap,setSnap]=useState(()=>JSON.stringify({message:initial.message,endsAt:(initial.endsAt||'').slice(0,16),expiredText:initial.expiredText,link:initial.link,evergreen:initial.evergreen}));
 const dirty=JSON.stringify(current)!==snap;
 useUnsavedGuard(dirty,'countdown settings');
 const linkErr=link.trim()&&!safeCountdownLink(link)?'Link must start with / or be a full https:// URL — shoppers cannot open it as typed.':'';
 async function save(){
  if(busyRef.current||!dirty||linkErr)return;busyRef.current=true;
  const sent=current;setBusy(true);setMsg('');setErr('');
  try{
   const r=await fetch(`/api/dashboard/${slug}/countdown`,{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(sent)});
   const d=await r.json().catch(()=>({}));
   if(r.ok&&d.ok!==false){setSnap(JSON.stringify(sent));
    setMsg(JSON.stringify(currentRef.current)!==JSON.stringify(sent)
     ?'Saved — your newer edits are not saved yet.'
     :sent.endsAt&&new Date(sent.endsAt).getTime()<=Date.now()&&!sent.evergreen?'The end date has passed, so shoppers see the "after it ends" text.':'Live on your storefront.');router.refresh()}
   else setErr(humanError({status:r.status,server:typeof d.error==='string'?d.error:undefined,action:'Countdown save',dataSafe:'Your saved countdown is unchanged.'}));
  }catch{setErr(NETWORK_ERROR('Countdown save'))}
  finally{busyRef.current=false;setBusy(false)}
 }
 return <div className="card" style={{marginTop:24}}>
  <h3 style={{marginTop:0}}>Announcement Countdown settings</h3>
  <p className="muted">A live ticking sale bar at the top of every storefront page.
   Leave the end date empty (with daily restart on) to count down to tonight midnight every day.</p>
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
    <input id="cd-link" className="input" maxLength={500} value={link} aria-invalid={!!linkErr} onChange={e=>edit(()=>setLink(e.target.value))}
     placeholder={`/s/${slug}/shop`}/>
    {linkErr&&<p role="alert" style={{margin:'6px 0 0',color:'#b91c1c',fontWeight:650,fontSize:13.5}}>{linkErr}</p>}</div>
   <div><label htmlFor="cd-evergreen">Restart daily at midnight</label>
    <CustomSelect id="cd-evergreen" className="input" value={evergreen?'yes':'no'} onChange={e=>edit(()=>setEvergreen(e.target.value==='yes'))}>
     <option value="yes">Yes — always ticking</option>
     <option value="no">No — stop at the end date</option></CustomSelect></div>
  </div>
  {msg&&<div className="success" role="status" style={{marginTop:16}}>{msg}</div>}
  {err&&<div className="error" role="alert" style={{marginTop:16}}>{err}</div>}
  <div className="row" style={{marginTop:16,gap:16,alignItems:'center',flexWrap:'wrap'}}>
   <button className="btn small" style={{minHeight:44}} disabled={busy||!dirty||!!linkErr} onClick={save}>{busy?'Saving…':'Save countdown'}</button>
   <SaveStatus busy={busy} dirty={dirty}/>
   <span className="muted">Preview: {message||'Sale ends soon — order today!'}{' '}
    <CountdownTimer endsAt={endsAt} evergreen={evergreen} variant="bar" expiredText={expiredText||'Offer ended'}/></span>
  </div>
 </div>;
}
