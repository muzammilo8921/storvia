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
    if(trap){setMsg(s.successText||'Subscribed. Welcome!');return;} // honeypot
    setBusy(true);setErr('');setMsg('');
    try{
      const r=await fetch(`/api/s/${storeSlug}/${unsub?'unsubscribe':'subscribe'}`,{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({email:email.trim()})});
      const d=await r.json().catch(()=>({}));
      if(r.ok){setMsg(unsub?'You have been unsubscribed.':d.alreadySubscribed?'You are already subscribed.':(s.successText||'Check your email to confirm your subscription.'));setEmail('');}
      else setErr(d.error||'Something went wrong. Please try again.');
    }catch{setErr('Network error. Please try again.');}
    setBusy(false);
  }
  return <section className={style==='card'?'card':undefined} style={wrap} aria-label="Newsletter signup">
    <h2 style={{marginTop:0}}>{title||'Newsletter'}</h2>
    {text&&<p className={style==='gradient'?undefined:'muted'} style={style==='gradient'?{opacity:.85}:undefined}>{text}</p>}
    <form onSubmit={submit} style={{maxWidth:520,margin:'0 auto'}}>
      <div className="row" style={{justifyContent:'center'}}>
        <input className="input" style={{flex:1,minWidth:220}} type="email" required
          autoComplete="email" aria-label="Email address"
          placeholder={s.placeholder||'Your email'} value={email}
          onChange={e=>setEmail(e.target.value)}/>
        {/* honeypot: hidden from humans, catches bots */}
        <input tabIndex={-1} autoComplete="off" aria-hidden="true" value={trap}
          onChange={e=>setTrap(e.target.value)}
          style={{position:'absolute',left:-9999,width:1,height:1,opacity:0}}/>
        <button className="btn" disabled={busy}
          style={accent&&style!=='gradient'?{background:accent}:undefined}>
          {busy?'Please wait…':unsub?'Unsubscribe':(s.buttonText||'Subscribe')}
        </button>
      </div>
      {msg&&<div className="success" role="status">{msg}</div>}
      {err&&<div className="error" role="alert">{err}</div>}
    </form>
    <p style={{fontSize:12,opacity:.75,marginBottom:0}}>
      {s.note||'No spam — offers and new arrivals only.'}{' '}
      <button type="button" onClick={()=>{setUnsub(!unsub);setMsg('');setErr('');}}
        style={{background:'none',border:0,padding:0,cursor:'pointer',textDecoration:'underline',color:'inherit',fontSize:12}}>
        {unsub?'Subscribe instead':'Unsubscribe'}
      </button>
    </p>
  </section>;
}
