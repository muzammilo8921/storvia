'use client';
import {useState} from 'react';

/* Guest ticket form — same labelled pill-glass fields as signup
   (styles: app/auth-glass.css slice 6). Payload unchanged, plus the
   category the API already accepts. */
const CATEGORIES:[string,string][]=[
 ['account','Account aur login'],['billing','Plan aur payment'],['store','Meri store'],
 ['orders','Orders aur customers'],['themes','Themes aur design'],['apps','Apps aur integrations'],
 ['other','Kuch aur'],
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
  // Roman checks instead of the browser's English popup; likha hua
  // hamesha yahin rehta hai jab tak ticket chala na jaye.
  const bad=!f.name.trim()?'Apna naam likhein.'
   :!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())?'Email theek likhein — jawab isi email par aayega, jaisay name@gmail.com'
   :f.subject.trim().length<3?'Mukhtasar unwaan (subject) likhein — masla kya hai?'
   :f.body.trim().length<5?'Thodi tafseel likhein taake madad jaldi ho sakay.':'';
  if(bad){setOk(false);setMsg(bad);return;}
  setBusy(true);setMsg('');
  try{
   const r=await fetch('/api/support',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...f,name:f.name.trim(),email:f.email.trim(),subject:f.subject.trim(),body:f.body.trim(),storeSlug:storeSlugOf(f.storeSlug)})});
   await r.json().catch(()=>({})); // server ka raw error kabhi na dikhayein
   setOk(r.ok);
   setMsg(r.ok?'Ticket bhej diya hai. Jawab aap ke email par aayega — inbox ke saath spam folder bhi dekh lein.'
    :r.status===429?'Bohat zyada koshishein ho gayi hain. Thodi dair baad dobara bhejein — likha hua yahin hai.'
    :(r.status===400||r.status===422)?'Kuch tafseel theek nahi lagi — email aur unwaan dobara check karke bhejein. Likha hua yahin hai.'
    :'Ticket abhi nahi gaya. Thodi dair baad dobara koshish karein — likha hua yahin hai, dobara likhne ki zaroorat nahi.');
   if(r.ok)setF({name:'',email:'',category:'other',subject:'',body:'',storeSlug:'',website:''});
  }catch{setOk(false);setMsg('Internet ka masla hai — ticket nahi gaya. Likha hua yahin hai, dobara koshish karein.')}
  setBusy(false);}
 return <form className="guest-form" onSubmit={submit} noValidate>
  <div className="guest-grid">
   <div>
    <label htmlFor="guest-name">Aap ka naam</label>
    <input id="guest-name" className="input" required autoComplete="name" placeholder="Aap ka naam" value={f.name} onChange={set('name')}/>
   </div>
   <div>
    <label htmlFor="guest-email">Email (jawab isi par aayega)</label>
    <input id="guest-email" className="input" required type="email" autoComplete="email" inputMode="email" placeholder="name@gmail.com" value={f.email} onChange={set('email')}/>
   </div>
   <div>
    <label htmlFor="guest-category">Masla kis baray mein hai?</label>
    <select id="guest-category" className="input" value={f.category} onChange={set('category')}>
     {CATEGORIES.map(([v,label])=><option key={v} value={v}>{label}</option>)}
    </select>
   </div>
   <div>
    <label htmlFor="guest-store">Store ka link <span style={{textTransform:'none',letterSpacing:0,fontWeight:650}}>(agar hai to, lazmi nahi)</span></label>
    <input id="guest-store" className="input" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="your-store" value={f.storeSlug} onChange={set('storeSlug')}/>
   </div>
  </div>
  <label htmlFor="guest-subject">Unwaan (subject)</label>
  <input id="guest-subject" className="input" required minLength={3} maxLength={160} placeholder="Kis cheez mein madad chahiye?" value={f.subject} onChange={set('subject')}/>
  <label htmlFor="guest-body">Tafseel</label>
  <textarea id="guest-body" className="input" required minLength={5} maxLength={5000} rows={5}
   aria-describedby="guest-body-hint" placeholder="Masla tafseel se likhein — order number hai to wo bhi likh dein" value={f.body} onChange={set('body')}/>
  <p className="field-hint" id="guest-body-hint">Password ya login code kabhi na bhejein — Storvia kabhi nahi maangta.</p>
  <input tabIndex={-1} autoComplete="off" aria-hidden="true" style={{display:'none'}} value={f.website} onChange={set('website')}/>
  <button className="btn" disabled={busy}>{busy?'Bhej rahay hain…':'Ticket bhejein'}</button>
  {msg&&<p className={`guest-msg ${ok?'ok':'err'}`} role={ok?'status':'alert'}>{msg}</p>}
 </form>;
}
