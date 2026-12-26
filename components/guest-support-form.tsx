'use client';
import {useState} from 'react';
export function GuestSupportForm(){
 const [f,setF]=useState({name:'',email:'',subject:'',body:'',storeSlug:'',website:''});
 const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);
 const set=(k:string)=>(e:any)=>setF({...f,[k]:e.target.value});
 async function submit(e:any){e.preventDefault();setBusy(true);setMsg('');
  const r=await fetch('/api/support',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(f)});
  const d=await r.json().catch(()=>({}));setBusy(false);
  setMsg(r.ok?'Ticket sent. We will reply to your email.':(d.error||'Could not send. Try again.'));
  if(r.ok)setF({name:'',email:'',subject:'',body:'',storeSlug:'',website:''});}
 return <form className="card" style={{marginTop:24,display:'grid',gap:10}} onSubmit={submit}>
  <b>Open a ticket — no login needed</b>
  <input className="input" required placeholder="Your name" value={f.name} onChange={set('name')}/>
  <input required type="email" placeholder="Your email" value={f.email} onChange={set('email')}/>
  <input className="input" placeholder="Store link (optional)" value={f.storeSlug} onChange={set('storeSlug')}/>
  <input className="input" required placeholder="Subject" value={f.subject} onChange={set('subject')}/>
  <textarea className="input" required placeholder="Describe the issue" rows={5} value={f.body} onChange={set('body')}/>
  <input tabIndex={-1} autoComplete="off" style={{display:'none'}} value={f.website} onChange={set('website')}/>
  <button className="btn" disabled={busy}>{busy?'Sending…':'Send ticket'}</button>
  {msg&&<p className="muted" role="status">{msg}</p>}
 </form>;
}
