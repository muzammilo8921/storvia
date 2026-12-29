'use client';
// Newsletter section (agent 054): storefront email-capture section.
// Settings (section.settings, all optional strings): buttonText, placeholder,
// successText, note, style ('card'|'minimal'|'gradient'). Subscribes via
// POST /api/s/[slug]/subscribe (real Subscriber row, upsert/reactivate);
// unsubscribe mode via POST /api/s/[slug]/unsubscribe (status='unsubscribed').
import {useState} from 'react';

export function NewsletterSection({storeSlug,title,text,settings,accent}:{
  storeSlug:string;title?:string;text?:string;
  settings?:Record<string,string>;accent?:string;
}){
  const s=settings||{};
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
    setBusy(true);setErr('');setMsg('');
    try{
      const r=await fetch(`/api/s/${storeSlug}/subscribe`,{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({email:email.trim(),website:trap})});
      const d=await r.json().catch(()=>({}));
      if(r.ok){setMsg(unsub?'Unsubscribe ho gaya — ab offers wali email nahi aayegi. Order wali email phir bhi aayegi.':d.alreadySubscribed?'Aap pehle se subscribed hain — dobara kuch nahi karna.':(s.successText||'Agar ye email pehle se subscribed nahi hai to confirm karne ka link aayega — inbox aur spam folder dekh lein.'));setEmail('');}
      else setErr(/invalid email/i.test(d.error||'')?'Email theek likhein — jaisay name@gmail.com':unsub?'Unsubscribe nahi hua. Email mein diye gaye unsubscribe link se koshish karein.':'Abhi subscribe nahi hua. Thodi dair baad dobara koshish karein.');
    }catch{setErr('Internet masla hai — kuch save nahi hua. Email yahin hai, dobara koshish karein.');}
    setBusy(false);
  }
  return <section className={style==='card'?'card':undefined} style={wrap} aria-label="Email par khabrein paane ke liye signup">
    <h2 style={{marginTop:0}}>{!title||title==='Newsletter'?'Khabrein email par paayein':title}</h2>
    {text&&<p className={style==='gradient'?undefined:'muted'} style={style==='gradient'?{opacity:.85}:undefined}>{text}</p>}
    <form onSubmit={submit} style={{maxWidth:520,margin:'0 auto'}}>
      {!unsub&&<div className="row" style={{justifyContent:'center'}}>
        <input className="input" style={{flex:1,minWidth:'min(220px,100%)',minHeight:52,fontSize:16}} type="email" required inputMode="email"
          autoComplete="email" aria-label="Aap ka email"
          placeholder={!s.placeholder||s.placeholder==='Your email'?'Aap ka email':s.placeholder} value={email}
          onChange={e=>setEmail(e.target.value)}/>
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
      {err&&<div className="error" role="alert">{err}</div>}
    </form>
    <p style={{fontSize:12,opacity:.75,marginBottom:0}}>
      {!s.note||s.note==='No spam — offers and new arrivals only.'?'Spam nahi — sirf offers aur nayi cheezein.':s.note}{' '}
      <button type="button" onClick={()=>{setUnsub(!unsub);setMsg('');setErr('');}}
        style={{background:'none',border:0,padding:'6px 8px',minHeight:52,cursor:'pointer',textDecoration:'underline',color:'inherit',fontSize:13}}>
        {unsub?'Subscribe karna hai?':'Unsubscribe karna hai?'}
      </button>
    </p>
  </section>;
}
