'use client';
import {useState} from 'react';

/** Newsletter signup island, split out of components/forms.tsx so the
 *  homepage does not ship the auth forms/validation/router bundle just
 *  for this one form. Same endpoint as before; busy-lock + network
 *  feedback so a slow connection never looks like nothing happened. */
export function NewsletterForm({storeSlug}:{storeSlug?:string}){
 const [email,setEmail]=useState('');const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [trap,setTrap]=useState('');const [busy,setBusy]=useState(false);
 async function submit(e:React.FormEvent){
  e.preventDefault();if(busy)return;
  setBusy(true);setErr('');setMsg('');
  try{
   const url=storeSlug?`/api/s/${storeSlug}/subscribe`:'/api/newsletter';
   const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({email:email.trim(),website:trap})});
   const d=await r.json().catch(()=>({}));
   if(r.ok){setMsg(d.alreadySubscribed?'Aap pehle se subscribed hain — dobara kuch nahi karna.':'Agar ye email pehle se subscribed nahi hai to confirm karne ka link aayega — inbox aur spam folder dekh lein.');setEmail('');}
   else setErr(/invalid email/i.test(d.error||'')?'Email theek likhein — jaisay name@gmail.com':'Abhi subscribe nahi hua. Thodi dair baad dobara koshish karein.');
  }catch{setErr('Internet masla hai — subscribe nahi hua. Email yahin hai, dobara koshish karein.');}
  setBusy(false);
 }
 return <form onSubmit={submit}>
  <div className="row"><input className="input" style={{flex:1,minWidth:'min(220px,100%)',minHeight:52,fontSize:16}} type="email" required inputMode="email" autoComplete="email" aria-label="Email address for newsletter" placeholder="Aap ka email" value={email} onChange={e=>setEmail(e.target.value)}/><input tabIndex={-1} autoComplete="off" aria-hidden="true" value={trap} onChange={e=>setTrap(e.target.value)} style={{position:'absolute',left:-9999,width:1,height:1,opacity:0}}/><button className="btn" disabled={busy} style={{minHeight:52}}>{busy?'Bhej rahay hain…':'Subscribe karein'}</button></div>
  {msg&&<div className="success" role="status">{msg}</div>}{err&&<div className="error" role="alert">{err}</div>}
 </form>
}
