'use client';
import {useState} from 'react';

/** Newsletter signup island, split out of components/forms.tsx so the
 *  homepage does not ship the auth forms/validation/router bundle just
 *  for this one form. Same endpoint, copy and markup as before. */
export function NewsletterForm({storeSlug}:{storeSlug?:string}){
 const [email,setEmail]=useState('');const [msg,setMsg]=useState('');const [err,setErr]=useState('');
 return <form onSubmit={async e=>{e.preventDefault();setErr('');
  const url=storeSlug?`/api/s/${storeSlug}/subscribe`:'/api/newsletter';
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({email})});
  const d=await r.json().catch(()=>({}));
  if(r.ok){setMsg(d.alreadySubscribed?'You are already subscribed.':'Check your email to confirm your subscription.');setEmail('')}else setErr(d.error||'Failed')}}>
  <div className="row"><input className="input" style={{flex:1,minWidth:220}} type="email" required autoComplete="email" aria-label="Email address for newsletter" placeholder="Your email" value={email} onChange={e=>setEmail(e.target.value)}/><button className="btn">Subscribe</button></div>
  {msg&&<div className="success" role="status">{msg}</div>}{err&&<div className="error" role="alert">{err}</div>}
 </form>
}
