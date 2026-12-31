'use client';
// Agent 60 — merchant settings for the Announcement Countdown app, shown on
// the dashboard Apps page while the app is installed. Saves via
// POST /api/dashboard/[slug]/countdown (merges into Store.settings).
import {useRef,useState} from 'react';import {useRouter} from 'next/navigation';
import {CountdownTimer} from './countdown-timer';
import type {CountdownConfig} from '@/lib/countdown';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {safeCountdownLink,defaultCountdown} from '@/lib/countdown';
import {SaveStatus} from './save-status';
import {useUnsavedGuard} from './use-unsaved-guard';
export function CountdownSettings({slug,initial}:{slug:string;initial:CountdownConfig}){
 const router=useRouter();
 // Corrupt initial (object message, numeric endsAt, "FALSE" evergreen)
 // crashed / ghost-ticked (next63 probe): strings + real boolean only.
 const str=(v:any)=>typeof v==='string'?v:'';
 // dec31-next112: stored endsAt is an instant (ISO); slicing it showed
 // UTC wall time in the picker (16:00Z read 4pm in PKT, not 9pm) and
 // saving sent raw wall time shoppers elsewhere reinterpreted. Show
 // local wall time, send the instant. Legacy naive values parse as
 // local, so they keep the wall time the seller picked.
 const toLocalInput=(v:string)=>{const d=v?new Date(v):null;if(!d||isNaN(d.getTime()))return '';
  const pad=(n:number)=>String(n).padStart(2,'0');
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;};
 const init={message:str((initial as any)?.message),endsAt:toLocalInput(str((initial as any)?.endsAt)),
  expiredText:str((initial as any)?.expiredText),link:str((initial as any)?.link),
  evergreen:false}; // dec31-next146: legacy daily-restart ignored
 const [message,setMessage]=useState(init.message);
 const [endsAt,setEndsAt]=useState(init.endsAt);
 const [expiredText,setExpiredText]=useState(init.expiredText);
 const [link,setLink]=useState(init.link);
 const [evergreen,setEvergreen]=useState(init.evergreen);
 const [busy,setBusy]=useState(false);const [msg,setMsg]=useState('');const [err,setErr]=useState('');
 const edit=(fn:()=>void)=>{fn();setMsg('');setErr('');};
 const current={message,endsAt,expiredText,link,evergreen};
 const busyRef=useRef(false);const currentRef=useRef(current);currentRef.current=current;
 const [snap,setSnap]=useState(()=>JSON.stringify(init));
 const dirty=JSON.stringify(current)!==snap;
 useUnsavedGuard(dirty,'countdown settings');
 const linkErr=link.trim()&&!safeCountdownLink(link)?'Link must start with / or be a full https:// URL — shoppers cannot open it as typed.':'';
 async function save(){
  if(busyRef.current||!dirty||linkErr)return;busyRef.current=true;
  const sent=current;setBusy(true);setMsg('');setErr('');
  try{
   const r=await fetch(`/api/dashboard/${slug}/countdown`,{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({...sent,endsAt:sent.endsAt?new Date(sent.endsAt).toISOString():''})});
   const d=await r.json().catch(()=>({}));
   if(r.ok&&d.ok===true){ // ok:"false" + echo read "Live on your storefront" (next63)
    // Empty message/expired text save as server defaults — adopt the
    // echo or the fields stayed blank under "Live on your storefront".
    const e=d.config;
    // Ghost echo was adopted under "Live on your storefront" and ate
    // the typing (next78): echo must equal sent, server-normalised
    // (trim, blank = defaults, link sanitised).
    const want={message:sent.message.trim()||defaultCountdown.message,
     endsAt:sent.endsAt?new Date(sent.endsAt).getTime():0,
     expiredText:sent.expiredText.trim()||defaultCountdown.expiredText,
     link:safeCountdownLink(sent.link.trim()),evergreen:sent.evergreen};
    if(!e||typeof e!=='object'||e.message!==want.message
     ||(e.endsAt?new Date(e.endsAt).getTime():0)!==want.endsAt
     ||e.expiredText!==want.expiredText||String(e.link||'')!==want.link
     ||(e.evergreen===true)!==want.evergreen)
     setErr('Save could not be confirmed — your typing is kept. Try again.');
    else{const echo={message:e.message,endsAt:toLocalInput(String(e.endsAt||'')),
      expiredText:e.expiredText,link:String(e.link||''),evergreen:e.evergreen===true};
     const newer=JSON.stringify(currentRef.current)!==JSON.stringify(sent);
     setSnap(JSON.stringify(echo));
     if(!newer){setMessage(echo.message);setEndsAt(echo.endsAt);
      setExpiredText(echo.expiredText);setLink(echo.link);setEvergreen(echo.evergreen);}
     setMsg(newer?'Saved — your newer edits are not saved yet.'
      :!echo.endsAt?'Saved — the bar stays hidden until you set the sale end date.'
      :new Date(echo.endsAt).getTime()<=Date.now()?'The end date has passed, so shoppers see the "after it ends" text.':'Live on your storefront.');
     router.refresh()}}
   else setErr(humanError({status:r.status,server:typeof d.error==='string'?d.error:undefined,action:'Countdown save',dataSafe:'Your saved countdown is unchanged.'}));
  }catch{setErr(NETWORK_ERROR('Countdown save'))}
  finally{busyRef.current=false;setBusy(false)}
 }
 return <div className="card" style={{marginTop:24}}>
  <h3 style={{marginTop:0}}>Announcement Countdown settings</h3>
  <p className="muted">A live ticking sale bar at the top of every storefront page.
   Set the real date your sale ends — with no date, the bar stays hidden. No timer is invented.</p>
  {endsAt&&new Date(endsAt).getTime()<=Date.now()&&<p role="status" style={{color:'#92400e',fontWeight:650,fontSize:13.5}}>That end date has already passed{' — shoppers will see the "after it ends" text, not a ticking timer.'}</p>}
  <label htmlFor="cd-message">Bar message</label>
  <input id="cd-message" className="input" maxLength={160} value={message} onChange={e=>edit(()=>setMessage(e.target.value))}
   placeholder="Sale ends soon — order today!"/>
  <div className="form-grid">
   <div><label htmlFor="cd-ends">Sale ends at · your time (empty = bar hidden)</label>
    <input id="cd-ends" className="input" type="datetime-local" value={endsAt} onChange={e=>edit(()=>setEndsAt(e.target.value))}/></div>
   <div><label htmlFor="cd-expired">Text after it ends</label>
    <input id="cd-expired" className="input" maxLength={160} value={expiredText} onChange={e=>edit(()=>setExpiredText(e.target.value))}
     placeholder="Offer ended"/></div>
   <div><label htmlFor="cd-link">Bar link (optional, /path or https://…)</label>
    <input id="cd-link" className="input" maxLength={500} inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={link} aria-invalid={!!linkErr} onChange={e=>edit(()=>setLink(e.target.value))}
     placeholder={`/s/${slug}/shop`}/>
    {linkErr&&<p role="alert" style={{margin:'6px 0 0',color:'#b91c1c',fontWeight:650,fontSize:13.5}}>{linkErr}</p>}</div>
  </div>
  {msg&&<div className="success" role="status" style={{marginTop:16}}>{msg}</div>}
  {err&&<div className="error" role="alert" style={{marginTop:16}}>{err}</div>}
  <div className="row" style={{marginTop:16,gap:16,alignItems:'center',flexWrap:'wrap'}}>
   <button className="btn small" style={{minHeight:44}} disabled={busy||!dirty||!!linkErr} onClick={save}>{busy?'Saving…':'Save countdown'}</button>
   <SaveStatus busy={busy} dirty={dirty}/>
   <span className="muted">Preview: {endsAt?<>{message||'Sale ends soon — order today!'}{' '}
    <CountdownTimer endsAt={endsAt} evergreen={false} variant="bar" expiredText={expiredText||'Offer ended'}/></>:'bar hidden until a sale end date is set'}</span>
  </div>
 </div>;
}
