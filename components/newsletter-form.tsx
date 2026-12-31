'use client';
import {useState} from 'react';
import {shopperFetch} from '@/lib/shopper-fetch'; // dec30-next90 latka request = hamesha busy
import {shopperOffline} from '@/lib/shopper-offline'; // dec30-next99
import {shopperEmailOk} from '@/lib/shopper-form'; // dec31-next111 native English bubble ki jagah Roman ghalti
import {cleanEmailPaste,overLongEmail,overLongEmailMsg} from '@/lib/shopper-paste'; // dec31-next147 // dec31-next123 WhatsApp paste nishan spelling ka ilzaam tha (footer par next92 se tha, yahan reh gaya tha)

/** Newsletter signup island, split out of components/forms.tsx so the
 *  homepage does not ship the auth forms/validation/router bundle just
 *  for this one form. Same endpoint as before; busy-lock + network
 *  feedback so a slow connection never looks like nothing happened. */
export function NewsletterForm({storeSlug}:{storeSlug?:string}){
 const [email,setEmail]=useState('');const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [trap,setTrap]=useState('');const [busy,setBusy]=useState(false);
 async function submit(e:React.FormEvent){
  e.preventDefault();if(busy)return;
  const overSubEmail=overLongEmail(email,254); // dec31-next147 server had 254, lamba email generic ilzaam khata tha
  if(overSubEmail){setMsg('');setErr(overLongEmailMsg(email,overSubEmail,254,'Abhi subscribe nahi hua, email yahin likha hai.','Apna chhota wala email likhein, saath ki tafseel hata dein.'));(e.currentTarget as HTMLFormElement).querySelector<HTMLInputElement>('input[type=email]')?.focus();return}
  if(!shopperEmailOk(email)){setMsg('');setErr(email.trim()?`"${email.trim().slice(0,60)}" email theek nahi lag raha — maslan naam@gmail.com likhein. Abhi subscribe nahi hua, email yahin likha hai.`:'Email ka khaana khaali hai — apna email likhein, maslan naam@gmail.com. Abhi subscribe nahi hua.');(e.currentTarget as HTMLFormElement).querySelector<HTMLInputElement>('input[type=email]')?.focus();return}
  if(shopperOffline()){setMsg('');setErr('Internet band hai — subscribe nahi bheja gaya, email yahin likha hai. Internet on karke dobara dabayein.');return} // dec30-next99
  setBusy(true);setErr('');setMsg('');const sentEmail=email;
  try{
   const url=typeof storeSlug==='string'&&storeSlug?`/api/s/${encodeURIComponent(storeSlug)}/subscribe`:'/api/newsletter'; // dec30-next80 slug encode
   const r=await shopperFetch(url,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({email:email.trim(),website:trap})});
   const d=await r.json().catch(()=>({}));
   if(r.ok&&d.ok===true){setMsg(d.alreadySubscribed===true?'Aap pehle se subscribed hain — dobara kuch nahi karna.':'Agar ye email pehle se subscribed nahi hai to confirm karne ka link aayega — inbox aur spam folder dekh lein.');setEmail(cur=>cur===sentEmail?'':cur);} // dec29-next74: dauran mein likha naya email purana jawab saaf kar deta tha
   else setErr(r.ok?'Abhi subscribe tay nahi hua — email yahin likha hai, dobara koshish karein.':r.status===404?(storeSlug?'Store abhi band hai — yahan subscribe nahi ho sakta, dobara try karne se nahi hoga.':'Abhi subscribe tay nahi hua. Thodi dair baad dobara koshish karein.'):/invalid email/i.test(d.error||'')?'Email theek likhein — jaisay name@gmail.com':'Abhi subscribe tay nahi hua. Thodi dair baad dobara koshish karein.'); // dec29-next60
  }catch{setErr('Internet masla hai — subscribe hua ya nahi, tay nahi hai. Confirm karne ka link email par aaye to usay dabayein; na aaye to yahin se dobara koshish karein.');}
  setBusy(false);
 }
 return <form noValidate onSubmit={submit}>
  <div className="row"><input className="input" style={{flex:1,minWidth:'min(220px,100%)',minHeight:52,fontSize:16}} name="email" type="email" required inputMode="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="go" aria-label="Email address for newsletter" placeholder="Aap ka email" value={email} onChange={e=>{setEmail(cleanEmailPaste(e.target.value));setErr('')}}/><input tabIndex={-1} autoComplete="off" aria-hidden="true" value={trap} onChange={e=>setTrap(e.target.value)} style={{position:'absolute',left:-9999,width:1,height:1,opacity:0}}/><button className="btn" disabled={busy} style={{minHeight:52}}>{busy?'Bhej rahay hain…':'Subscribe karein'}</button></div>
  {msg&&<div className="success" role="status">{msg}</div>}{err&&<div className="error" role="alert" style={{overflowWrap:'anywhere'}}>{err}</div>}
 </form>
}
