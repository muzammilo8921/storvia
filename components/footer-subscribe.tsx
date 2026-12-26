'use client';
// Storefront footer newsletter capture. Posts to /api/s/[slug]/subscribe
// (real Subscriber row, upsert/reactivate). Parity with NewsletterSection:
// busy guard against double-submit, network-error message, live-region
// feedback, labelled email input.
import {useState} from 'react';
export function FooterSubscribe({slug,title}:{slug:string;title:string}){
 const [email,setEmail]=useState('');const [msg,setMsg]=useState('');
 const [err,setErr]=useState('');const [busy,setBusy]=useState(false);const [trap,setTrap]=useState('');
 async function submit(e:React.FormEvent){
  e.preventDefault();if(busy)return;
  setBusy(true);setMsg('');setErr('');
  try{
   const r=await fetch(`/api/s/${slug}/subscribe`,{method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({email:email.trim(),website:trap})});
   const d=await r.json().catch(()=>({}));
   if(r.ok){setMsg(d.alreadySubscribed?'You are already subscribed.':'Check your email to confirm your subscription.');setEmail('');}
   else setErr(d.error||'Enter a valid email.');
  }catch{setErr('Network error. Please try again.');}
  setBusy(false);
 }
 return <form onSubmit={submit} style={{maxWidth:340}} aria-label="Newsletter signup">
  <b style={{color:'inherit'}}>{title}</b>
  <div className="row" style={{marginTop:10}}>
   <input className="input" type="email" required autoComplete="email"
    inputMode="email" aria-label="Email address" placeholder="Your email"
    value={email} onChange={e=>setEmail(e.target.value)}
    style={{flex:1,minWidth:160}}/>
   <input tabIndex={-1} autoComplete="off" aria-hidden="true" value={trap} onChange={e=>setTrap(e.target.value)} style={{position:'absolute',left:-9999,width:1,height:1,opacity:0}}/><button className="btn small" type="submit" disabled={busy}>
    {busy?'Joining…':'Join'}
   </button>
  </div>
  {msg&&<p role="status" style={{margin:'8px 0 0',fontSize:13}}>{msg}</p>}
  {err&&<p role="alert" style={{margin:'8px 0 0',fontSize:13}}>{err}</p>}
 </form>;
}
