'use client';
import {useState} from 'react';

/** Newsletter signup island, split out of components/forms.tsx so the
 *  homepage does not ship the auth forms/validation/router bundle just
 *  for this one form. Same endpoint, copy and markup as before. */
export function NewsletterForm({storeSlug}:{storeSlug?:string}){
 const [email,setEmail]=useState('');const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [trap,setTrap]=useState('');
 return <form onSubmit={async e=>{e.preventDefault();setErr('');
  const url=storeSlug?`/api/s/${storeSlug}/subscribe`:'/api/newsletter';
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({email,website:trap})});
  const d=await r.json().catch(()=>({}));
  if(r.ok){setMsg(d.alreadySubscribed?'You are already subscribed.':'Check your email to confirm your subscription.');setEmail('')}else setErr(d.error||'Failed')}}>
  <div className="row"><input className="input" style={{flex:1,minWidth:220}} type="email" required autoComplete="email" aria-label="Email address for newsletter" placeholder="Your email" value={email} onChange={e=>setEmail(e.target.value)}/><input tabIndex={-1} autoComplete="off" aria-hidden="true" value={trap} onChange={e=>setTrap(e.target.value)} style={{position:'absolute',left:-9999,width:1,height:1,opacity:0}}/><button className="btn">Subscribe</button></div>
  {msg&&<div className="success" role="status">{msg}</div>}{err&&<div className="error" role="alert">{err}</div>}
 </form>
}
