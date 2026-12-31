'use client';
import CustomSelect from './custom-select';
import {PhoneInput} from './country-select';
// Agent 64 — merchant settings for the WhatsApp Chat app, shown on the
// dashboard Apps page while installed. Saves via
// POST /api/dashboard/[slug]/whatsapp (merges into Store.settings).
import {useRef,useState} from 'react';import {useRouter} from 'next/navigation';
import {normalizeWhatsAppNumber,whatsappChatLink,whatsappNumberWarning,defaultWhatsApp,type WhatsAppConfig} from '@/lib/whatsapp';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {SaveStatus} from './save-status';
import {useUnsavedGuard} from './use-unsaved-guard';
export function WhatsAppSettings({slug,initial:initialRaw,storeName:storeNameRaw}:{slug:string;initial:WhatsAppConfig;storeName:string}){
 const router=useRouter();
 // Corrupt initial (object number, null label/message, NaN delay,
 // "FALSE" toggles) crashed the Apps page (next86 probe).
 const initial:WhatsAppConfig=(()=>{const o:any=initialRaw&&typeof initialRaw==='object'?initialRaw:{};
  const str=(v:any,fb='')=>typeof v==='string'?v:fb;
  return {number:str(o.number),label:str(o.label,defaultWhatsApp.label),greeting:str(o.greeting,defaultWhatsApp.greeting),
   message:str(o.message,defaultWhatsApp.message),agentName:str(o.agentName,defaultWhatsApp.agentName),
   position:o.position==='left'?'left':'right',showLabel:o.showLabel===true,
   delaySeconds:Number.isFinite(Number(o.delaySeconds))?Math.min(30,Math.max(0,Math.round(Number(o.delaySeconds)))):0,
   hideOnCheckout:o.hideOnCheckout===true};})();
 const storeName=typeof storeNameRaw==='string'?storeNameRaw:'';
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
 // {shop}/{Store} in the message, or any {placeholder} in the label/
 // greeting/agent name, saved silently and shoppers saw the raw
 // braces — only {store}/{page} in the message ever fill (next94).
 const phBad=[...new Set([
  ...[...message.matchAll(/\{(\w+)\}/g)].map(m=>m[1]).filter(v=>v!=='store'&&v!=='page').map(v=>`{${v}} in the message`),
  ...[label,greeting,agentName].flatMap(t=>[...t.matchAll(/\{(\w+)\}/g)].map(m=>`{${m[1]}} in the label/greeting`)),
 ])];
 const phErr=phBad.length?`Placeholder ${phBad.join(', ')} will not fill in — shoppers would see it as typed. Only {store} and {page} work, in the prefilled message.`:'';
 async function save(){
  if(busyRef.current)return;busyRef.current=true;
  const sent=current;setBusy(true);setMsg('');setErr('');
  try{
   const r=await fetch(`/api/dashboard/${slug}/whatsapp`,{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(sent)});
   const d=await r.json().catch(()=>({}));
   if(r.ok&&d.ok===true){
    // Server normalises the number and defaults blank label/greeting:
    // adopt its echo or Saved sat over a blank label shoppers never see.
    const e=d.config;
    // Echo naming another number/label was adopted as "Live" and
    // overwrote the typing (next75): echo must be what was sent
    // (server trims, defaults blanks, normalises the number).
    const echoOk=e&&typeof e==='object'&&typeof e.number==='string'
     &&e.number===(sent.number.trim()?normalizeWhatsAppNumber(sent.number):'')
     &&String(e.label||'')===(sent.label.trim()||defaultWhatsApp.label)
     &&String(e.greeting||'')===(sent.greeting.trim()||defaultWhatsApp.greeting)
     &&String(e.message||'')===(sent.message.trim()||defaultWhatsApp.message)
     &&String(e.agentName||'')===(sent.agentName.trim()||defaultWhatsApp.agentName)
     &&(e.position==='left'?'left':'right')===sent.position
     &&!!e.showLabel===sent.showLabel
     &&Number(e.delaySeconds)===sent.delaySeconds
     &&!!e.hideOnCheckout===sent.hideOnCheckout;
    if(!echoOk)
     setErr('Save could not be confirmed — your typing is kept. Try again.');
    else{const echo={number:e.number,label:String(e.label||''),
      greeting:String(e.greeting||''),message:String(e.message||''),
      agentName:String(e.agentName||''),position:e.position==='left'?'left':'right',
      showLabel:!!e.showLabel,delaySeconds:Number.isFinite(Number(e.delaySeconds))?Number(e.delaySeconds):0,
      hideOnCheckout:!!e.hideOnCheckout};
     const newer=JSON.stringify(currentRef.current)!==JSON.stringify(sent);
     setSnap(JSON.stringify(echo));setWarn(typeof d.warning==='string'?d.warning:'');
     if(!newer){setNumber(echo.number);setLabel(echo.label);setGreeting(echo.greeting);
      setMessage(echo.message);setAgentName(echo.agentName);
      setPosition(echo.position as 'right'|'left');setShowLabel(echo.showLabel);
      setDelaySeconds(echo.delaySeconds);setDelayText(String(echo.delaySeconds));
      setHideOnCheckout(echo.hideOnCheckout);}
     setMsg(newer?'Saved — your newer edits are not saved yet.'
      :echo.number?'Live on your store.':'Button off.');router.refresh()}}
   // ok:'false' + config echo read "Live on your store."
   else if(r.ok)setErr('Save could not be confirmed — your typing is kept. Try again.');
   else setErr(humanError({status:r.status,server:typeof d.error==='string'?d.error:undefined,action:'WhatsApp save',dataSafe:'Your saved WhatsApp button is unchanged.'}));
  }catch{setErr(NETWORK_ERROR('WhatsApp save'))}
  finally{busyRef.current=false;setBusy(false);}
 }
 // Compact by default (jan: card too long): collapsed summary, then only
 // number + save; every other control lives under "More options".
 return <details className="card" style={{marginTop:24}}>
  <summary style={{cursor:'pointer',minHeight:48,display:'flex',alignItems:'center',flexWrap:'wrap',gap:8}}>
   <h3 style={{margin:0,display:'inline'}}>WhatsApp Chat</h3>{' '}
   <span className="muted">{savedNumber?`· +${savedNumber} · live · not tested`:'· off — add a number'}{dirty?' · unsaved changes':''}</span>
  </summary>
  <div style={{marginTop:16}}>
   <label htmlFor="wa-number">WhatsApp number</label>
   <PhoneInput id="wa-number" ariaLabel="WhatsApp number" format="digits" value={number} onChange={v=>{setNumber(v);setWarn('');setMsg('');setErr('');}}/>
   <p className="muted" style={{margin:'8px 0 0'}}>{number?(valid?`Chats open to +${valid}.`:'Number not valid yet.'):'Empty = off.'} Same number in Settings → General.</p>
   {(warn||whatsappNumberWarning(number))&&<p role="alert" style={{margin:'8px 0 0',padding:'8px 16px',borderRadius:16,fontSize:13,background:'#fef3c7',color:'#92400e',fontWeight:600}}>{warn||whatsappNumberWarning(number)}</p>}
  </div>
  <details style={{marginTop:16}}>
   <summary style={{cursor:'pointer',fontWeight:700,minHeight:48,display:'flex',alignItems:'center'}}>More options</summary>
   <div className="form-grid" style={{marginTop:16}}>
    <div><label htmlFor="wa-button-label">Button label</label>
     <input id="wa-button-label" className="input" maxLength={40} value={label} onChange={e=>{setLabel(e.target.value);setMsg('');setErr('');}} placeholder="WhatsApp us"/></div>
    <div><label htmlFor="wa-agent-name">Agent name</label>
     <input id="wa-agent-name" className="input" maxLength={60} value={agentName} onChange={e=>{setAgentName(e.target.value);setMsg('');setErr('');}} placeholder="Support"/></div>
    <div><label htmlFor="wa-position">Position</label>
     <CustomSelect id="wa-position" className="input" value={position} onChange={e=>{setPosition(e.target.value as 'right'|'left');setMsg('');setErr('');}}>
      <option value="right">Bottom right</option><option value="left">Bottom left</option></CustomSelect></div>
    <div><label htmlFor="wa-show-label">Show label text</label>
     <CustomSelect id="wa-show-label" className="input" value={showLabel?'yes':'no'} onChange={e=>{setShowLabel(e.target.value==='yes');setMsg('');setErr('');}}>
      <option value="yes">Icon + text</option><option value="no">Icon only</option></CustomSelect></div>
    <div><label htmlFor="wa-delay">Delay (seconds)</label>
     <input id="wa-delay" className="input" type="number" onWheel={e=>e.currentTarget.blur()} inputMode="numeric" min={0} max={30} value={delayText} style={{minHeight:48}}
      onChange={e=>{setDelayText(e.target.value);setMsg('');setErr('');
       const n=Number(e.target.value);
       if(e.target.value.trim()!==''&&Number.isFinite(n)&&n>=0&&n<=30)setDelaySeconds(Math.round(n));}}
      onBlur={()=>{if(!delayErr)setDelayText(String(delaySeconds))}}/>
     {delayErr&&<p role="alert" style={{margin:'8px 0 0',color:'#b91c1c',fontWeight:600,fontSize:13}}>{delayErr}</p>}</div>
    <div><label htmlFor="wa-hide-checkout">Hide at checkout</label>
     <CustomSelect id="wa-hide-checkout" className="input" value={hideOnCheckout?'yes':'no'} onChange={e=>{setHideOnCheckout(e.target.value==='yes');setMsg('');setErr('');}}>
      <option value="yes">Yes</option><option value="no">No</option></CustomSelect></div>
   </div>
   <label htmlFor="wa-greeting">Greeting</label>
   <input id="wa-greeting" className="input" maxLength={300} value={greeting} onChange={e=>{setGreeting(e.target.value);setMsg('');setErr('');}}
    placeholder="Assalam-o-Alaikum! How can we help you today?"/>
   <label htmlFor="wa-message">Prefilled message</label>
   <input id="wa-message" className="input" maxLength={500} value={message} aria-invalid={!!phErr} onChange={e=>{setMessage(e.target.value);setMsg('');setErr('');}}
    placeholder="Assalam-o-Alaikum! I have a question about {store}."/>
   <p className="muted" style={{margin:'8px 0 0'}}>{'{store}'} and {'{page}'} fill in automatically.</p>
   {phErr&&<p role="alert" style={{margin:'8px 0 0',color:'#b91c1c',fontWeight:650,fontSize:13}}>{phErr}</p>}
  </details>
  {msg&&<div className="success" role="status" style={{marginTop:16}}>{msg}</div>}
  {err&&<div className="error" role="alert" style={{marginTop:16}}>{err}</div>}
  <div className="row" style={{marginTop:16,gap:16,alignItems:'center',flexWrap:'wrap'}}>
   <button className="btn small" style={{minHeight:48}} disabled={busy||!dirty||!!delayErr||!!phErr||(!!number.trim()&&!valid)} onClick={save}>{busy?'Saving…':'Save WhatsApp'}</button>
   <SaveStatus busy={busy} dirty={dirty}/>
   {testLink&&<a href={testLink} target="_blank" rel="noreferrer"
     style={{background:'#25d366',color:'#fff',fontWeight:700,padding:'8px 16px',fontSize:13,borderRadius:999,textDecoration:'none',display:'inline-flex',alignItems:'center',minHeight:48}}>
     {showLabel?(label||'WhatsApp us'):'💬'} · {dirty?'test typed number (not saved yet)':'test chat'}</a>}
  </div>
 </details>;
}
