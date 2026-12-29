'use client';
import CustomSelect from './custom-select';
import {PhoneInput} from './country-select';
// Agent 64 — merchant settings for the WhatsApp Chat app, shown on the
// dashboard Apps page while installed. Saves via
// POST /api/dashboard/[slug]/whatsapp (merges into Store.settings).
import {useRef,useState} from 'react';import {useRouter} from 'next/navigation';
import {normalizeWhatsAppNumber,whatsappChatLink,whatsappNumberWarning,type WhatsAppConfig} from '@/lib/whatsapp';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {SaveStatus} from './save-status';
import {useUnsavedGuard} from './use-unsaved-guard';
export function WhatsAppSettings({slug,initial,storeName}:{slug:string;initial:WhatsAppConfig;storeName:string}){
 const router=useRouter();
 const [number,setNumber]=useState(initial.number);
 const [label,setLabel]=useState(initial.label);
 const [greeting,setGreeting]=useState(initial.greeting);
 const [message,setMessage]=useState(initial.message);
 const [agentName,setAgentName]=useState(initial.agentName);
 const [position,setPosition]=useState(initial.position);
 const [showLabel,setShowLabel]=useState(initial.showLabel);
 const [delaySeconds,setDelaySeconds]=useState(initial.delaySeconds);
 const [delayText,setDelayText]=useState(String(initial.delaySeconds));
 const [hideOnCheckout,setHideOnCheckout]=useState(initial.hideOnCheckout);
 const [busy,setBusy]=useState(false);const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [warn,setWarn]=useState('');
 const [snap,setSnap]=useState(()=>JSON.stringify(initial));
 const busyRef=useRef(false);
 const current={number,label,greeting,message,agentName,position,showLabel,delaySeconds,hideOnCheckout};
 const currentRef=useRef(current);currentRef.current=current;
 const delayBad=delayText.trim()===''||!Number.isFinite(Number(delayText))
   ||Number(delayText)<0||Number(delayText)>30;
 // A typed-but-invalid delay (90) left delaySeconds untouched, so dirty
 // stayed false: green "Saved", no guard, error showing.
 const dirty=JSON.stringify(current)!==snap||delayBad
   ||Number(delayText)!==(JSON.parse(snap).delaySeconds??initial.delaySeconds);
 useUnsavedGuard(dirty,'WhatsApp settings');
 const savedNumber=(()=>{try{return JSON.parse(snap).number||''}catch{return initial.number}})();
 const valid=normalizeWhatsAppNumber(number);
 // Typed delay outside 0-30 was silently clamped (90 saved as 30).
 const delayErr=delayBad?'Delay must be 0–30 seconds.':'';
 const testLink=whatsappChatLink(number,message.replaceAll('{store}',storeName).replaceAll('{page}',''));
 async function save(){
  if(busyRef.current)return;busyRef.current=true;
  const sent=current;setBusy(true);setMsg('');setErr('');
  try{
   const r=await fetch(`/api/dashboard/${slug}/whatsapp`,{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(sent)});
   const d=await r.json().catch(()=>({}));
   if(r.ok&&d.ok!==false){setSnap(JSON.stringify(sent));
    setWarn(typeof d.warning==='string'?d.warning:'');
    setMsg(JSON.stringify(currentRef.current)!==JSON.stringify(sent)
     ?'Saved — your newer edits are not saved yet.'
     :sent.number.trim()?'Live on your store.':'Button off.');router.refresh()}
   else setErr(humanError({status:r.status,server:typeof d.error==='string'?d.error:undefined,action:'WhatsApp save',dataSafe:'Your saved WhatsApp button is unchanged.'}));
  }catch{setErr(NETWORK_ERROR('WhatsApp save'))}
  finally{busyRef.current=false;setBusy(false);}
 }
 // Compact by default (jan: card too long): collapsed summary, then only
 // number + save; every other control lives under "More options".
 return <details className="card" style={{marginTop:24}}>
  <summary style={{cursor:'pointer',minHeight:44,display:'flex',alignItems:'center',flexWrap:'wrap',gap:4}}>
   <h3 style={{margin:0,display:'inline'}}>WhatsApp Chat</h3>{' '}
   <span className="muted">{savedNumber?`· +${savedNumber} · live · not tested`:'· off — add a number'}{dirty?' · unsaved changes':''}</span>
  </summary>
  <div style={{marginTop:14}}>
   <label>WhatsApp number</label>
   <PhoneInput format="digits" value={number} onChange={v=>{setNumber(v);setWarn('');setMsg('');setErr('');}}/>
   <p className="muted" style={{margin:'4px 0 0'}}>{number?(valid?`Chats open to +${valid}.`:'Number not valid yet.'):'Empty = off.'} Same number in Settings → General.</p>
   {(warn||whatsappNumberWarning(number))&&<p role="alert" style={{margin:'8px 0 0',padding:'10px 12px',borderRadius:10,background:'#fef3c7',color:'#92400e',fontWeight:600}}>{warn||whatsappNumberWarning(number)}</p>}
  </div>
  <details style={{marginTop:14}}>
   <summary style={{cursor:'pointer',fontWeight:700,minHeight:44,display:'flex',alignItems:'center'}}>More options</summary>
   <div className="form-grid" style={{marginTop:12}}>
    <div><label>Button label</label>
     <input className="input" maxLength={40} value={label} onChange={e=>{setLabel(e.target.value);setMsg('');setErr('');}} placeholder="WhatsApp us"/></div>
    <div><label>Agent name</label>
     <input className="input" maxLength={60} value={agentName} onChange={e=>{setAgentName(e.target.value);setMsg('');setErr('');}} placeholder="Support"/></div>
    <div><label>Position</label>
     <CustomSelect className="input" value={position} onChange={e=>{setPosition(e.target.value as 'right'|'left');setMsg('');setErr('');}}>
      <option value="right">Bottom right</option><option value="left">Bottom left</option></CustomSelect></div>
    <div><label>Show label text</label>
     <CustomSelect className="input" value={showLabel?'yes':'no'} onChange={e=>{setShowLabel(e.target.value==='yes');setMsg('');setErr('');}}>
      <option value="yes">Icon + text</option><option value="no">Icon only</option></CustomSelect></div>
    <div><label>Delay (seconds)</label>
     <input className="input" type="number" inputMode="numeric" min={0} max={30} value={delayText} style={{minHeight:48}}
      onChange={e=>{setDelayText(e.target.value);setMsg('');setErr('');
       const n=Number(e.target.value);
       if(e.target.value.trim()!==''&&Number.isFinite(n)&&n>=0&&n<=30)setDelaySeconds(Math.round(n));}}
      onBlur={()=>{if(!delayErr)setDelayText(String(delaySeconds))}}/>
     {delayErr&&<p role="alert" style={{margin:'6px 0 0',color:'#b91c1c',fontWeight:600,fontSize:13.5}}>{delayErr}</p>}</div>
    <div><label>Hide at checkout</label>
     <CustomSelect className="input" value={hideOnCheckout?'yes':'no'} onChange={e=>{setHideOnCheckout(e.target.value==='yes');setMsg('');setErr('');}}>
      <option value="yes">Yes</option><option value="no">No</option></CustomSelect></div>
   </div>
   <label>Greeting</label>
   <input className="input" maxLength={300} value={greeting} onChange={e=>{setGreeting(e.target.value);setMsg('');setErr('');}}
    placeholder="Assalam-o-Alaikum! How can we help you today?"/>
   <label>Prefilled message</label>
   <input className="input" maxLength={500} value={message} onChange={e=>{setMessage(e.target.value);setMsg('');setErr('');}}
    placeholder="Assalam-o-Alaikum! I have a question about {store}."/>
  </details>
  {msg&&<div className="success" role="status" style={{marginTop:16}}>{msg}</div>}
  {err&&<div className="error" role="alert" style={{marginTop:16}}>{err}</div>}
  <div className="row" style={{marginTop:16,gap:16,alignItems:'center',flexWrap:'wrap'}}>
   <button className="btn small" style={{minHeight:44}} disabled={busy||!dirty||!!delayErr||(!!number.trim()&&!valid)} onClick={save}>{busy?'Saving…':'Save WhatsApp'}</button>
   <SaveStatus busy={busy} dirty={dirty}/>
   {testLink&&<a href={testLink} target="_blank" rel="noreferrer"
     style={{background:'#25d366',color:'#fff',fontWeight:700,padding:'10px 16px',borderRadius:999,textDecoration:'none',display:'inline-flex',alignItems:'center',minHeight:44}}>
     {showLabel?(label||'WhatsApp us'):'💬'} · {dirty?'test typed number (not saved yet)':'test chat'}</a>}
  </div>
 </details>;
}
