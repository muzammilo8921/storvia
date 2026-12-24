'use client';
import CustomSelect from './custom-select';
import {PhoneInput} from './country-select';
// Agent 64 — merchant settings for the WhatsApp Chat app, shown on the
// dashboard Apps page while installed. Saves via
// POST /api/dashboard/[slug]/whatsapp (merges into Store.settings).
import {useState} from 'react';import {useRouter} from 'next/navigation';
import Link from 'next/link';
import {normalizeWhatsAppNumber,whatsappChatLink,type WhatsAppConfig} from '@/lib/whatsapp';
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
 const [hideOnCheckout,setHideOnCheckout]=useState(initial.hideOnCheckout);
 const [busy,setBusy]=useState(false);const [msg,setMsg]=useState('');const [err,setErr]=useState('');
 const valid=normalizeWhatsAppNumber(number);
 const testLink=whatsappChatLink(number,message.replaceAll('{store}',storeName).replaceAll('{page}',''));
 async function save(){
  setBusy(true);setMsg('');setErr('');
  try{
   const r=await fetch(`/api/dashboard/${slug}/whatsapp`,{method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({number,label,greeting,message,agentName,position,showLabel,delaySeconds,hideOnCheckout})});
   const d=await r.json().catch(()=>({}));
   if(r.ok){setMsg(number.trim()
     ?'WhatsApp button saved — it is live on your storefront.'
     :'WhatsApp button turned off — it no longer shows on your storefront.');router.refresh()}
   else setErr(d.error||'Could not save WhatsApp settings.');
  }catch{setErr('Network error — WhatsApp settings were not saved.');}
  finally{setBusy(false);}
 }
 return <details className="card" style={{marginTop:24}} open={!initial.number}>
  <summary style={{cursor:'pointer'}}>
   <h3 style={{margin:0,display:'inline'}}>WhatsApp Chat settings</h3>{' '}
   <span className="muted">{initial.number?`· +${initial.number}`:'· off / no number'}</span>
  </summary>
  <p className="muted">A floating WhatsApp button on every storefront page. Customers tap it,
   see your greeting, and start a chat with a ready-made message.</p>
  {!initial.number&&<div className="error">Installed, but not showing: no WhatsApp number set (button is off).
   Add one below (with country code) and the button appears instantly. You can also set it in{' '}
   <Link href={`/dashboard/${slug}/settings`} style={{fontWeight:700}}>Settings</Link>.</div>}
  {msg&&<div className="success">{msg}</div>}{err&&<div className="error">{err}</div>}
  <div className="form-grid">
   <div><label>WhatsApp number</label>
    <PhoneInput format="digits" value={number} onChange={setNumber}/>
    <p className="muted" style={{margin:'4px 0 0'}}>{number?(valid?`Chats will open to +${valid}. Clear the number and save to turn the button off.`:'That number does not look valid yet.'):'Empty = button off. Local 03xx numbers are converted automatically.'}</p></div>
   <div><label>Button label</label>
    <input className="input" maxLength={40} value={label} onChange={e=>setLabel(e.target.value)} placeholder="WhatsApp us"/></div>
   <div><label>Agent / team name</label>
    <input className="input" maxLength={60} value={agentName} onChange={e=>setAgentName(e.target.value)} placeholder="Support"/></div>
   <div><label>Position</label>
    <CustomSelect className="input" value={position} onChange={e=>setPosition(e.target.value as 'right'|'left')}>
     <option value="right">Bottom right</option><option value="left">Bottom left</option></CustomSelect></div>
   <div><label>Show label text</label>
    <CustomSelect className="input" value={showLabel?'yes':'no'} onChange={e=>setShowLabel(e.target.value==='yes')}>
     <option value="yes">Yes — icon + text</option><option value="no">No — round icon only</option></CustomSelect></div>
   <div><label>Appear after (seconds, 0 = instantly)</label>
    <input className="input" type="number" min={0} max={30} value={delaySeconds}
     onChange={e=>setDelaySeconds(Math.min(30,Math.max(0,Number(e.target.value)||0)))}/></div>
   <div><label>Hide on cart &amp; checkout</label>
    <CustomSelect className="input" value={hideOnCheckout?'yes':'no'} onChange={e=>setHideOnCheckout(e.target.value==='yes')}>
     <option value="yes">Yes — don&apos;t distract buyers</option><option value="no">No — show everywhere</option></CustomSelect></div>
  </div>
  <label>Greeting shown in the chat card</label>
  <input className="input" maxLength={300} value={greeting} onChange={e=>setGreeting(e.target.value)}
   placeholder="Assalam-o-Alaikum! How can we help you today?"/>
  <label>Prefilled customer message — {'{store}'} and {'{page}'} are filled in automatically</label>
  <input className="input" maxLength={500} value={message} onChange={e=>setMessage(e.target.value)}
   placeholder="Assalam-o-Alaikum! I have a question about {store}."/>
  <div className="row" style={{marginTop:16,gap:16,alignItems:'center',flexWrap:'wrap'}}>
   <button className="btn small" disabled={busy||(!!number.trim()&&!valid)} onClick={save}>{busy?'Saving…':number.trim()?'Save WhatsApp button':'Save — keep button off'}</button>
   {testLink&&<a href={testLink} target="_blank" rel="noreferrer"
     style={{background:'#25d366',color:'#fff',fontWeight:700,padding:'10px 16px',borderRadius:999,textDecoration:'none'}}>
     {showLabel?(label||'WhatsApp us'):'💬'} · test chat</a>}
   <Link href={`/s/${slug}`} target="_blank" style={{fontWeight:700}}>View storefront</Link>
  </div>
 </details>;
}
