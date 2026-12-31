'use client';
// Newsletter section (agent 054): storefront email-capture section.
// Settings (section.settings, all optional strings): buttonText, placeholder,
// successText, note, style ('card'|'minimal'|'gradient'). Subscribes via
// POST /api/s/[slug]/subscribe (real Subscriber row, upsert/reactivate);
// unsubscribe mode via POST /api/s/[slug]/unsubscribe (status='unsubscribed').
import {useState} from 'react';
import {shopperFetch} from '@/lib/shopper-fetch'; // dec30-next90 latka request = hamesha busy
import {shopperOffline} from '@/lib/shopper-offline'; // dec30-next99
import {shopperEmailOk} from '@/lib/shopper-form'; // dec31-next111 native English bubble ki jagah Roman ghalti
import {cleanEmailPaste,overLongEmail,overLongEmailMsg} from '@/lib/shopper-paste'; // dec31-next147 // dec31-next128 section wala form reh gaya tha (form/footer/BIS next92/123): WhatsApp paste "<Naam@Gmail.com>," dirty server gaya, sahi email spelling ilzaam

export function NewsletterSection({storeSlug:rawSlug,title,text,settings,accent:rawAccent}:{
  storeSlug:string;title?:string;text?:string;
  settings?:Record<string,string>;accent?:string;
}){
  const rawS=(settings&&typeof settings==='object'&&!Array.isArray(settings))?settings:{};
  const s:Record<string,string>=Object.fromEntries(Object.entries(rawS).filter(([,v])=>typeof v==='string')) as Record<string,string>; // dec29-next75: object successText/title page girata tha
  const storeSlug=typeof rawSlug==='string'?rawSlug:'';
  const accent=typeof rawAccent==='string'&&rawAccent.trim()?rawAccent.trim():undefined; // dec30-next81 object accent gradient jhoot
  const safeTitle=typeof title==='string'?title:undefined;const safeText=typeof text==='string'?text:undefined;
  const [email,setEmail]=useState('');const [msg,setMsg]=useState('');
  const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
  const [unsub,setUnsub]=useState(false);const [trap,setTrap]=useState('');
  const style=s.style||'card';
  const wrap:React.CSSProperties=style==='minimal'
    ?{textAlign:'center',padding:'28px 20px',marginBottom:44}
    :style==='gradient'
    ?{textAlign:'center',padding:44,marginBottom:44,borderRadius:20,color:'#fff',
      background:`linear-gradient(135deg,${accent||'#6d28d9'},#111827)`}
    :{textAlign:'center',padding:44,marginBottom:44};
  async function submit(e:React.FormEvent){
    e.preventDefault();if(busy)return;
  const overSubEmail=overLongEmail(email,254); // dec31-next147 server had 254, lamba email generic ilzaam khata tha
  if(overSubEmail){setMsg('');setErr(overLongEmailMsg(email,overSubEmail,254,'Abhi subscribe nahi hua, email yahin likha hai.','Apna chhota wala email likhein, saath ki tafseel hata dein.'));(e.currentTarget as HTMLFormElement).querySelector<HTMLInputElement>('input[type=email]')?.focus();return}
  if(!shopperEmailOk(email)){setMsg('');setErr(email.trim()?`"${email.trim().slice(0,60)}" email theek nahi lag raha — maslan naam@gmail.com likhein. Abhi subscribe nahi hua, email yahin likha hai.`:'Email ka khaana khaali hai — apna email likhein, maslan naam@gmail.com. Abhi subscribe nahi hua.');(e.currentTarget as HTMLFormElement).querySelector<HTMLInputElement>('input[type=email]')?.focus();return}
    if(shopperOffline()){setMsg('');setErr('Internet band hai — subscribe nahi bheja gaya, email yahin likha hai. Internet on karke dobara dabayein.');return} // dec30-next99
    setBusy(true);setErr('');setMsg('');const sentEmail=email;
    try{
      const r=await shopperFetch(`/api/s/${encodeURIComponent(storeSlug)}/subscribe`,{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({email:cleanEmailPaste(email),website:trap})});
      const d=await r.json().catch(()=>({}));
      if(r.ok&&d.ok===true){setMsg(unsub?'Unsubscribe ho gaya — ab offers wali email nahi aayegi. Order wali email phir bhi aayegi.':d.alreadySubscribed===true?'Aap pehle se subscribed hain — dobara kuch nahi karna.':(s.successText||'Agar ye email pehle se subscribed nahi hai to confirm karne ka link aayega — inbox aur spam folder dekh lein.'));setEmail(cur=>cur===sentEmail?'':cur);} // dec29-next74: dauran mein likha naya email purana jawab saaf kar deta tha
      else setErr(r.ok?'Abhi subscribe tay nahi hua — email yahin likha hai, dobara koshish karein.':r.status===404?'Store abhi band hai — yahan subscribe nahi ho sakta, dobara try karne se nahi hoga.':/invalid email/i.test(d.error||'')?'Email theek likhein — jaisay name@gmail.com':'Abhi subscribe tay nahi hua. Thodi dair baad dobara koshish karein.'); // dec29-next60
    }catch{setErr('Internet masla hai — subscribe hua ya nahi, tay nahi hai. Confirm karne ka link email par aaye to usay dabayein; na aaye to yahin se dobara koshish karein.');}
    setBusy(false);
  }
  return <section className={style==='card'?'card':undefined} style={wrap} aria-label="Email par khabrein paane ke liye signup">
    <h2 style={{marginTop:0}}>{!safeTitle||safeTitle==='Newsletter'?'Khabrein email par paayein':safeTitle}</h2>
    {safeText&&<p className={style==='gradient'?undefined:'muted'} style={style==='gradient'?{opacity:.85}:undefined}>{safeText}</p>}
    <form noValidate onSubmit={submit} style={{maxWidth:520,margin:'0 auto'}}>
      {!unsub&&<div className="row" style={{justifyContent:'center'}}>
        <input className="input" style={{flex:1,minWidth:'min(220px,100%)',minHeight:52,fontSize:16}} name="email" type="email" required inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="go"
          autoComplete="email" aria-label="Aap ka email"
          placeholder={!s.placeholder||s.placeholder==='Your email'?'Aap ka email':s.placeholder} value={email}
          onChange={e=>{setEmail(cleanEmailPaste(e.target.value));setErr('')}}/>
        {/* honeypot: hidden from humans, catches bots */}
        <input tabIndex={-1} autoComplete="off" aria-hidden="true" value={trap}
          onChange={e=>setTrap(e.target.value)}
          style={{position:'absolute',left:-9999,width:1,height:1,opacity:0}}/>
        <button className="btn" disabled={busy}
          style={{minHeight:52,...(accent&&style!=='gradient'?{background:accent}:{})}}>
          {busy?'Bhej rahay hain…':(!s.buttonText||s.buttonText==='Subscribe'?'Subscribe karein':s.buttonText)}
        </button>
      </div>}
      {unsub&&<p role="status" style={{margin:'0 0 10px'}}>Unsubscribe sirf email ke neeche diye gaye link se hota hai — kisi bhi offer email mein wo link dabayein. Yahan email likhne se unsubscribe nahi hoga (taake koi aur aapko unsubscribe na kar sake). Order wali emails phir bhi aayengi.</p>}
      {msg&&<div className="success" role="status">{msg}</div>}
      {err&&<div className="error" role="alert" style={{overflowWrap:'anywhere'}}>{err}</div>}
    </form>
    <p style={{fontSize:13,opacity:.75,marginBottom:0}}>
      {!s.note||s.note==='No spam — offers and new arrivals only.'?'Spam nahi — sirf offers aur nayi cheezein.':s.note}{' '}
      <button type="button" onClick={()=>{setUnsub(!unsub);setMsg('');setErr('');}}
        style={{background:'none',border:0,padding:'8px',minHeight:52,cursor:'pointer',textDecoration:'underline',color:'inherit',fontSize:13}}>
        {unsub?'Subscribe karna hai?':'Unsubscribe karna hai?'}
      </button>
    </p>
  </section>;
}
