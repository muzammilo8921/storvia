'use client';
import {useState} from 'react';

/* Guest ticket form — same labelled pill-glass fields as signup
   (styles: app/auth-glass.css slice 6). Payload unchanged, plus the
   category the API already accepts. */
// dec27-next16 (Zohaib recheck): form language matches the English
// support page around it (was Roman Urdu labels on an English page).
const CATEGORIES:[string,string][]=[
 ['account','Account & login'],['billing','Plan & payment'],['store','My store'],
 ['orders','Orders & customers'],['themes','Themes & design'],['apps','Apps & integrations'],
 ['other','Something else'],
];

/* Visitors paste the whole store link; the API wants just the slug.
   Accept either: ".../s/my-store", "my-store.example.com" or "my-store". */
function storeSlugOf(raw:string){
 const v=raw.trim().toLowerCase().replace(/^https?:\/\//,'').replace(/\/$/,'');
 const seg=v.includes('/s/')?v.split('/s/')[1].split(/[/?#]/)[0]
  :v.includes('/')?v.split('/').filter(Boolean).pop()??''
  :v.split('.')[0];
 return seg.replace(/[^a-z0-9-]/g,'');
}

export function GuestSupportForm(){
 const [f,setF]=useState({name:'',email:'',category:'other',subject:'',body:'',storeSlug:'',website:''});
 const [msg,setMsg]=useState('');const [ok,setOk]=useState(false);const [busy,setBusy]=useState(false);
 const set=(k:string)=>(e:any)=>setF({...f,[k]:e.target.value});
 async function submit(e:any){e.preventDefault();if(busy)return;
  // Inline checks instead of the browser popup; typed text stays
  // in the form until the ticket actually sends.
  const bad=!f.name.trim()?'Enter your name.'
   :!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())?'Enter a valid email — the reply goes there, e.g. name@gmail.com'
   :f.subject.trim().length<3?'Add a short subject — what is the problem?'
   :f.body.trim().length<5?'Add a few details so we can help faster.':'';
  if(bad){setOk(false);setMsg(bad);
   // Put the cursor in the field to fix (message alone left focus on
   // the Send button, so a phone user had to hunt for the problem).
   const fid=!f.name.trim()?'guest-name'
    :!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())?'guest-email'
    :f.subject.trim().length<3?'guest-subject':'guest-body';
   document.getElementById(fid)?.focus();return;}
  setBusy(true);setMsg('');
  try{
   const r=await fetch('/api/support',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...f,name:f.name.trim(),email:f.email.trim(),subject:f.subject.trim(),body:f.body.trim(),storeSlug:storeSlugOf(f.storeSlug)})});
   await r.json().catch(()=>({})); // never show the raw server error
   setOk(r.ok);
   setMsg(r.ok?'Ticket sent. The reply will come to your email — check spam too.'
    :r.status===429?'Too many tries. Wait a bit and send again — your text is still here.'
    :(r.status===400||r.status===422)?'Something looks off — check the email and subject, then send again. Your text is still here.'
    :'Ticket not sent yet. Try again in a bit — your text is still here.');
   if(r.ok)setF({name:'',email:'',category:'other',subject:'',body:'',storeSlug:'',website:''});
  }catch{setOk(false);setMsg('Connection problem — ticket not sent. Your text is still here, try again.')}
  setBusy(false);}
 return <form className="guest-form" onSubmit={submit} noValidate>
  <div className="guest-grid">
   <div>
    <label htmlFor="guest-name">Your name</label>
    <input id="guest-name" className="input" required autoComplete="name" placeholder="Your name" value={f.name} onChange={set('name')}/>
   </div>
   <div>
    <label htmlFor="guest-email">Email (reply goes here)</label>
    <input id="guest-email" className="input" required type="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="email" placeholder="name@gmail.com" value={f.email} onChange={set('email')}/>
   </div>
   <div>
    <label htmlFor="guest-category">What is it about?</label>
    <select id="guest-category" className="input" value={f.category} onChange={set('category')}>
     {CATEGORIES.map(([v,label])=><option key={v} value={v}>{label}</option>)}
    </select>
   </div>
   <div>
    <label htmlFor="guest-store">Store link <span style={{textTransform:'none',letterSpacing:0,fontWeight:650}}>(if you have one, optional)</span></label>
    <input id="guest-store" className="input" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="your-store" value={f.storeSlug} onChange={set('storeSlug')}/>
   </div>
  </div>
  <label htmlFor="guest-subject">Subject</label>
  <input id="guest-subject" className="input" required minLength={3} maxLength={160} placeholder="What do you need help with?" value={f.subject} onChange={set('subject')}/>
  <label htmlFor="guest-body">Details</label>
  <textarea id="guest-body" className="input" required minLength={5} maxLength={5000} rows={5}
   aria-describedby="guest-body-hint" placeholder="Describe the problem — add the order number if you have one" value={f.body} onChange={set('body')}/>
  <p className="field-hint" id="guest-body-hint">Never send your password or login code — Storvia never asks.</p>
  <input tabIndex={-1} autoComplete="off" aria-hidden="true" style={{display:'none'}} value={f.website} onChange={set('website')}/>
  {msg&&<p className={`guest-msg ${ok?'ok':'err'}`} role={ok?'status':'alert'}>{msg}</p>}
  <button className="btn" disabled={busy}>{busy?'Sending…':'Send ticket'}</button>
 </form>;
}
