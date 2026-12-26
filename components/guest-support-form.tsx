'use client';
import {useState} from 'react';

/* Guest ticket form — same labelled pill-glass fields as signup
   (styles: app/auth-glass.css slice 6). Payload unchanged, plus the
   category the API already accepts. */
const CATEGORIES:[string,string][]=[
 ['account','Account & login'],['billing','Plans & billing'],['store','My store'],
 ['orders','Orders & customers'],['themes','Themes & design'],['apps','Apps & integrations'],
 ['other','Something else'],
];

export function GuestSupportForm(){
 const [f,setF]=useState({name:'',email:'',category:'other',subject:'',body:'',storeSlug:'',website:''});
 const [msg,setMsg]=useState('');const [ok,setOk]=useState(false);const [busy,setBusy]=useState(false);
 const set=(k:string)=>(e:any)=>setF({...f,[k]:e.target.value});
 async function submit(e:any){e.preventDefault();setBusy(true);setMsg('');
  try{
   const r=await fetch('/api/support',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(f)});
   const d=await r.json().catch(()=>({}));
   setOk(r.ok);
   setMsg(r.ok?'Ticket sent. Replies go to your email — no fixed response time yet.':(d.error||'Could not send. Try again.'));
   if(r.ok)setF({name:'',email:'',category:'other',subject:'',body:'',storeSlug:'',website:''});
  }catch{setOk(false);setMsg('Network error — nothing was sent. Try again.')}
  setBusy(false);}
 return <form className="guest-form" onSubmit={submit}>
  <div className="guest-grid">
   <div>
    <label htmlFor="guest-name">Your name</label>
    <input id="guest-name" className="input" required autoComplete="name" placeholder="Your name" value={f.name} onChange={set('name')}/>
   </div>
   <div>
    <label htmlFor="guest-email">Email</label>
    <input id="guest-email" className="input" required type="email" autoComplete="email" placeholder="you@example.com" value={f.email} onChange={set('email')}/>
   </div>
   <div>
    <label htmlFor="guest-category">Topic</label>
    <select id="guest-category" className="input" value={f.category} onChange={set('category')}>
     {CATEGORIES.map(([v,label])=><option key={v} value={v}>{label}</option>)}
    </select>
   </div>
   <div>
    <label htmlFor="guest-store">Store link <span style={{textTransform:'none',letterSpacing:0,fontWeight:650}}>(optional)</span></label>
    <input id="guest-store" className="input" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="your-store" value={f.storeSlug} onChange={set('storeSlug')}/>
   </div>
  </div>
  <label htmlFor="guest-subject">Subject</label>
  <input id="guest-subject" className="input" required minLength={3} maxLength={160} placeholder="What do you need help with?" value={f.subject} onChange={set('subject')}/>
  <label htmlFor="guest-body">Message</label>
  <textarea id="guest-body" className="input" required minLength={5} maxLength={5000} rows={5}
   aria-describedby="guest-body-hint" placeholder="Describe the issue" value={f.body} onChange={set('body')}/>
  <p className="field-hint" id="guest-body-hint">Never share your password or login code — Storvia will never ask for them. Use your account email for account or billing help; changes are only made after login or a reply from that email.</p>
  <input tabIndex={-1} autoComplete="off" aria-hidden="true" style={{display:'none'}} value={f.website} onChange={set('website')}/>
  <button className="btn" disabled={busy}>{busy?'Sending…':'Send ticket'}</button>
  {msg&&<p className={`guest-msg ${ok?'ok':'err'}`} role={ok?'status':'alert'}>{msg}</p>}
 </form>;
}
