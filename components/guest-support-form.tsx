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
 // dec31-next119 (Zohaib public/mobile): validation message sits below
 // Details, off screen when focus jumps to the bad field — mark that
 // field aria-invalid (red ring in next119-zohaib.css) and describe
 // it by the message, so the problem is visible where focus lands.
 const [badField,setBadField]=useState('');
 const set=(k:string)=>(e:any)=>{setF({...f,[k]:e.target.value});if(badField==='guest-'+k)setBadField('');};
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
   setBadField(fid);document.getElementById(fid)?.focus();return;}
  setBusy(true);setMsg('');setBadField('');
  try{
   const r=await fetch('/api/support',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...f,name:f.name.trim(),email:f.email.trim(),subject:f.subject.trim(),body:f.body.trim(),storeSlug:storeSlugOf(f.storeSlug)})});
   const d=await r.json().catch(()=>({})); // never show the raw server error
   // dec30-next79: ok:false par bhi "Ticket sent" + form saaf ho jata tha
   const sent=r.ok&&d?.ok===true;
   setOk(sent);
   setMsg(sent?'Ticket sent. The reply will come to your email — check spam too.'
    :r.ok?'Ticket sent or not is not certain — check your email (spam too) before sending again. Your text is still here.'
    :r.status===429?'Too many tries. Wait a bit and send again — your text is still here.'
    :(r.status===400||r.status===422)?'Something looks off — check the email and subject, then send again. Your text is still here.'
    :'Ticket not sent yet. Try again in a bit — your text is still here.');
   if(sent)setF({name:'',email:'',category:'other',subject:'',body:'',storeSlug:'',website:''});
  }catch{setOk(false);setMsg('Connection problem — ticket may or may not have sent. Check your email (spam too) before sending again; your text is still here.')}
  setBusy(false);}
 return <form className="guest-form" onSubmit={submit} noValidate>
  <div className="guest-grid">
   <div>
    <label htmlFor="guest-name">Your name</label>
    <input id="guest-name" aria-invalid={badField==='guest-name'||undefined} aria-describedby={badField==='guest-name'?'guest-msg':undefined} name="name" className="input" required autoComplete="name" autoCapitalize="words" autoCorrect="off" spellCheck={false} enterKeyHint="next" placeholder="Your name" value={f.name} onChange={set('name')}/>
   </div>
   <div>
    <label htmlFor="guest-email">Email (reply goes here)</label>
    <input id="guest-email" aria-invalid={badField==='guest-email'||undefined} aria-describedby={badField==='guest-email'?'guest-msg':undefined} className="input" required type="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="email" enterKeyHint="next" placeholder="name@gmail.com" value={f.email} onChange={set('email')}/>
   </div>
   <div>
    <label htmlFor="guest-category">What is it about?</label>
    <select id="guest-category" className="input" value={f.category} onChange={set('category')}>
     {CATEGORIES.map(([v,label])=><option key={v} value={v}>{label}</option>)}
    </select>
   </div>
   <div>
    <label htmlFor="guest-store">Store link <span style={{textTransform:'none',letterSpacing:0,fontWeight:650}}>(if you have one, optional)</span></label>
    <input id="guest-store" className="input" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next" placeholder="your-store" value={f.storeSlug} onChange={set('storeSlug')}/>
   </div>
  </div>
  <label htmlFor="guest-subject">Subject</label>
  <input id="guest-subject" aria-invalid={badField==='guest-subject'||undefined} aria-describedby={badField==='guest-subject'?'guest-msg':undefined} className="input" required minLength={3} maxLength={160} enterKeyHint="next" placeholder="What do you need help with?" value={f.subject} onChange={set('subject')}/>
  {/* dec31-next124: a long paste truncated silently at 160 — count
      appears only near the limit so the form stays minimal. */}
  {f.subject.length>120&&<p className="guest-count" aria-hidden="true">{f.subject.length}/160</p>}
  <label htmlFor="guest-body">Details</label>
  <textarea id="guest-body" className="input" required minLength={5} maxLength={5000} rows={5}
   aria-invalid={badField==='guest-body'||undefined} aria-describedby={badField==='guest-body'?'guest-body-hint guest-msg':'guest-body-hint'} placeholder="Describe the problem — add the order number if you have one" value={f.body} onChange={set('body')}/>
  {f.body.length>4500&&<p className="guest-count" aria-hidden="true">{f.body.length}/5000</p>}
  <p className="field-hint" id="guest-body-hint">Never send your password or login code — Storvia never asks.</p>
  <input tabIndex={-1} autoComplete="off" aria-hidden="true" style={{display:'none'}} value={f.website} onChange={set('website')}/>
  {msg&&<p id="guest-msg" className={`guest-msg ${ok?'ok':'err'}`} role={ok?'status':'alert'}>{msg}</p>}
  <button className="btn" disabled={busy}>{busy?'Sending…':'Send ticket'}</button>
 </form>;
}
