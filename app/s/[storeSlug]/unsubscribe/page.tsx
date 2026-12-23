'use client';
// Newsletter unsubscribe landing page: email links point here
// (/s/<store>/unsubscribe?email=...), one tap confirms via the API.
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {useParams} from 'next/navigation';
export default function Page(){
 const params=useParams();const slug=String(params.storeSlug||'');
 const [email,setEmail]=useState('');const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
 useEffect(()=>{const q=new URLSearchParams(window.location.search).get('email');if(q)setEmail(q)},[]);
 return <div className="card" style={{maxWidth:520,margin:'0 auto'}}>
  <h1 style={{marginTop:0}}>Unsubscribe</h1>
  {msg?<><div className="success" role="status">{msg}</div>
   <p><Link href={`/s/${slug}`} style={{fontWeight:700}}>Back to store</Link></p></>
  :<form onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);setErr('');
    try{const r=await fetch(`/api/s/${slug}/unsubscribe`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:email.trim()})});
     const d=await r.json().catch(()=>({}));
     if(r.ok)setMsg('You have been unsubscribed.');else setErr(d.error||'Enter a valid email.');}
    catch{setErr('Network error. Please try again.')}setBusy(false)}}>
   {err&&<div className="error" role="alert">{err}</div>}
   <label htmlFor="unsub-email">Email</label>
   <input id="unsub-email" className="input" type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/>
   <button className="btn" disabled={busy} style={{marginTop:16,width:'100%',justifyContent:'center'}}>{busy?'Unsubscribing…':'Unsubscribe'}</button>
  </form>}
 </div>;
}
