'use client';
// Storefront footer newsletter capture. Posts to /api/s/[slug]/subscribe
// (real Subscriber row, upsert/reactivate). Parity with NewsletterSection:
// busy guard against double-submit, network-error message, live-region
// feedback, labelled email input.
import {useState} from 'react';
import {shopperFetch} from '@/lib/shopper-fetch';
import {cleanEmailPaste,overLongEmail,overLongEmailMsg} from '@/lib/shopper-paste'; // dec31-next147 // dec30-next92 paste nishan // dec30-next90 latka request = hamesha busy
import {useShopperBfcache} from '@/lib/shopper-bfcache'; // dec30-next98
import {shopperOffline} from '@/lib/shopper-offline'; // dec30-next99
import {shopperEmailOk} from '@/lib/shopper-form'; // dec31-next111 native English bubble ki jagah Roman ghalti
export function FooterSubscribe({slug,title:rawTitle}:{slug:string;title:string}){
 const title=typeof rawTitle==='string'&&rawTitle.trim()?rawTitle.trim().slice(0,120):'Email par khabrein paayein'; // dec30-next79: object title footer gira deta tha
 const [email,setEmail]=useState('');const [msg,setMsg]=useState('');
 const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
 useShopperBfcache(()=>setBusy(false)); // dec30-next98
 const [trap,setTrap]=useState('');
 async function submit(e:React.FormEvent){
  e.preventDefault();if(busy)return;
  const overSubEmail=overLongEmail(email,254); // dec31-next147 server had 254, lamba email generic "Email theek likhein" khata tha
  if(overSubEmail){setMsg('');setErr(overLongEmailMsg(email,overSubEmail,254,'Abhi subscribe nahi hua, email yahin likha hai.','Apna chhota wala email likhein, saath ki tafseel hata dein.'));(e.currentTarget as HTMLFormElement).querySelector<HTMLInputElement>('input[type=email]')?.focus();return}
  if(!shopperEmailOk(email)){setMsg('');setErr(email.trim()?`"${email.trim().slice(0,60)}" email theek nahi lag raha — maslan naam@gmail.com likhein. Abhi subscribe nahi hua, email yahin likha hai.`:'Email ka khaana khaali hai — apna email likhein, maslan naam@gmail.com. Abhi subscribe nahi hua.'); /* dec31-next123 khaali ko spelling ka ilzaam tha */(e.currentTarget as HTMLFormElement).querySelector<HTMLInputElement>('input[type=email]')?.focus();return}
  if(shopperOffline()){setMsg('');setErr('Internet band hai — subscribe nahi bheja gaya, email yahin likha hai. Internet on karke dobara Join karein.');return} // dec30-next99
  setBusy(true);setMsg('');setErr('');
  try{
   const r=await shopperFetch(`/api/s/${encodeURIComponent(slug)}/subscribe`,{method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({email:email.trim(),website:trap})});
   const d=await r.json().catch(()=>({}));
   // dec29-next73: alreadySubscribed:'false' par pehle-se-subscribed
   // jhoot tha; ok echo tay na ho to kamyabi ka dawa nahi.
   if(r.ok&&d.ok===true){setMsg(d.alreadySubscribed===true?'Aap pehle se subscribed hain — dobara kuch nahi karna.':'Agar ye email pehle se subscribed nahi hai to confirm karne ka link aayega — inbox aur spam folder dekh lein.');setEmail('');}
   else setErr(r.status===404?'Store abhi band hai — yahan subscribe nahi ho sakta, dobara try karne se nahi hoga.'
    :r.status===429?'Bohat zyada koshish ho gayi hai — kuch minute ruk kar dobara try karein, email yahin likha rahega.'
    :/invalid email/i.test(d.error||'')?'Email theek likhein — jaisay name@gmail.com'
    :'Abhi subscribe tay nahi hua — confirm link aaye to dabayein, na aaye to thodi dair baad dobara koshish karein. Email yahin likha hai.');
  }catch{setErr('Internet masla hai — subscribe hua ya nahi, tay nahi hai. Confirm karne ka link email par aaye to usay dabayein; na aaye to yahin se dobara koshish karein.');}
  setBusy(false);
 }
 return <form noValidate onSubmit={submit} style={{maxWidth:340}} aria-label="Email par khabrein paane ke liye signup">
  <b style={{color:'inherit'}}>{title}</b>
  <div className="row" style={{marginTop:10}}>
   <input className="input" name="email" type="email" required autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="go"
    inputMode="email" aria-label="Email address (aap ka email)" placeholder="Aap ka email"
    value={email} onChange={e=>{setEmail(cleanEmailPaste(e.target.value));setErr('')}}
    style={{flex:1,minWidth:'min(160px,100%)',minHeight:52,fontSize:16}}/>
   <input tabIndex={-1} autoComplete="off" aria-hidden="true" value={trap} onChange={e=>setTrap(e.target.value)} style={{position:'absolute',left:-9999,width:1,height:1,opacity:0}}/><button className="btn" type="submit" disabled={busy} style={{minHeight:52}}>
    {busy?'Bhej rahay hain…':'Join karein'}
   </button>
  </div>
  {msg&&<p role="status" style={{margin:'8px 0 0',fontSize:13}}>{msg}</p>}
  {err&&<p role="alert" style={{margin:'8px 0 0',fontSize:13,overflowWrap:'anywhere'}}>{err}</p>}
 </form>;
}
