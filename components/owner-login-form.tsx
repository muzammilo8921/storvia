'use client';
import {useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import Link from 'next/link';

async function post(body:any){
 const r=await fetch('/api/auth/owner-login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const d=await r.json().catch(()=>({}));return{r,d};
}

/** Separate owner login: email + password, emailed-code verify.
 *  First-time setup is a manual choice (no status probe): it needs the
 *  one-time bootstrap token from the server env. Success lands directly
 *  on the sidebar owner dashboard /owner. */
export function OwnerLoginForm({showSetup=false}:{showSetup?:boolean}){
 const router=useRouter();
 const [mode,setMode]=useState<'login'|'setup'|'verify'>('login');
 const [email,setEmail]=useState('');
 const [password,setPassword]=useState('');
 const [bootstrapToken,setBootstrapToken]=useState('');
 const [code,setCode]=useState('');
 const [err,setErr]=useState('');const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);
 const [show,setShow]=useState(false);const [cooldown,setCooldown]=useState(0);
 const busyRef=useRef(false); // Enter resubmit while busy sent a second login/verify
 useEffect(()=>{if(cooldown<=0)return;const t=setTimeout(()=>setCooldown(c=>c-1),1000);return ()=>clearTimeout(t)},[cooldown]);
 const startCd=(d:any)=>setCooldown(Math.max(1,Math.min(3600,Math.ceil(d?.retryAfterSeconds||60))));

 function done(d:any){router.push('/owner');router.refresh();} // API only ever sends /owner; a ghost redirect must not leave the panel
 function switchMode(m:'login'|'setup'){if(busyRef.current)return;setMode(m);setErr('');setMsg(m==='setup'?'First time only: enter your one-time setup code and set your owner password.':'');}
 async function submit(e:any){
  e.preventDefault();if(busyRef.current)return;busyRef.current=true;setBusy(true);setErr('');setMsg('');
  const {r,d}=await post({action:mode,email,password,code,...(mode==='setup'?{bootstrapToken}:{})});
  busyRef.current=false;setBusy(false);
  if(r.ok&&(mode==='login'||mode==='verify'))return done(d);
  if(d.needsVerify&&(r.ok||r.status===403)){
   setMode('verify');setCode('');startCd(d);
   setMsg(d.devOtp?`Dev mode OTP: ${d.devOtp}`:(d.cooldown?'Your code was already sent and is still valid.':'Code sent to your owner email.'));
   return;
  }
  setErr(d.error||'Failed. Try again.');
 }
 async function resend(){
  if(busyRef.current||cooldown>0)return;busyRef.current=true;setBusy(true);setErr('');setMsg('');
  const {r,d}=await post({action:'resend',email,password,bootstrapToken});
  busyRef.current=false;setBusy(false);startCd(d);
  if(!r.ok){setErr(d.error||'Could not send the code.');return;}
  setMsg(d.devOtp?`Dev mode OTP: ${d.devOtp}`:(d.cooldown?'Wait a minute before resending.':'New code sent.'));
 }
 // <main>: owner-login was the only public page with no main
 // landmark (login/signup/support/faq all have one) — screen-reader
 // landmark navigation found nothing here.
 return <main className="ol-wrap">
  <div className="ol-orb ol-orb-a" aria-hidden="true"/><div className="ol-orb ol-orb-b" aria-hidden="true"/>
  <form className="ol-card" onSubmit={submit}>
   {/* eslint-disable-next-line @next/next/no-img-element */}
   <img className="ol-logo" src="/logo-192.webp" alt="Storvia" width={52} height={52}/>
   <p className="ol-kicker">Storvia · Owner</p>
   <h1>{mode==='setup'?'Set up owner':mode==='verify'?'Verify email':'Owner login'}</h1>
   {err&&<div className="ol-err" role="alert">{err}</div>}
   {msg&&<div className="ol-msg" role="status">{msg}</div>}
   {mode!=='verify'&&<>
    <label htmlFor="ol-email">Owner email</label>
    {/* No autoFocus: it jumped keyboard/screen-reader users past
        the skip link and heading on load (every other auth page
        starts at the top). The verify-step code field keeps its
        focus — that follows the user's own submit. */}
    <input id="ol-email" className="ol-input" type="email" required autoComplete="email"
     placeholder="Owner email" value={email} onChange={e=>setEmail(e.target.value)}/>
    <label htmlFor="ol-password">{mode==='setup'?'Set password':'Password'}</label>
    <div style={{position:'relative'}}>
     <input id="ol-password" className="ol-input" style={{paddingRight:84}} type={show?'text':'password'} required minLength={mode==='setup'?8:1}
      autoComplete={mode==='setup'?'new-password':'current-password'} autoCapitalize="none" autoCorrect="off" spellCheck={false}
      placeholder={mode==='setup'?'8+ characters':'Password'}
      value={password} onChange={e=>setPassword(e.target.value)}/>
     <button type="button" aria-pressed={show} aria-controls="ol-password" aria-label={show?'Hide password':'Show password'}
      onMouseDown={e=>e.preventDefault()} onClick={()=>setShow(s=>!s)}
      style={{position:'absolute',right:8,top:'50%',transform:'translateY(-50%)',border:0,background:'rgba(163,230,53,.3)',borderRadius:999,padding:'13px 14px',fontWeight:700,cursor:'pointer'}}>{show?'Hide':'Show'}</button>
    </div>
   </>}
   {mode==='setup'&&<>
    <label htmlFor="ol-token">Setup code</label>
    <input id="ol-token" className="ol-input" type="password" required autoComplete="off"
     placeholder="Paste your one-time setup code"
     value={bootstrapToken} onChange={e=>setBootstrapToken(e.target.value)}/>
   </>}
   {mode==='verify'&&<>
    <label htmlFor="ol-code">Email code</label>
    <input id="ol-code" className="ol-input ol-code" inputMode="numeric" autoComplete="one-time-code"
     maxLength={6} pattern="[0-9]{6}" autoFocus required placeholder="000000"
     value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))}/>
    <p className="ol-alt">Expires in 10 minutes. Check spam/junk.</p>
   </>}
   <button className="ol-btn" disabled={busy}>
    {busy?'Please wait…':mode==='setup'?'Create owner account':mode==='verify'?'Verify & open dashboard':'Open owner dashboard'}
   </button>
   {mode==='verify'&&<button type="button" className="ol-ghost" disabled={busy||cooldown>0} onClick={resend}>{cooldown>0?`Resend code in ${cooldown>60?`${Math.floor(cooldown/60)}:${String(cooldown%60).padStart(2,'0')}`:`${cooldown}s`}`:'Resend code'}</button>}
   {mode==='login'&&<p className="ol-alt"><Link href="/forgot-password?from=owner">Forgot password?</Link></p>}
   {mode==='login'&&showSetup&&<p className="ol-alt">First time? <button type="button" style={{background:'none',border:'none',cursor:'pointer',font:'inherit',textDecoration:'underline',color:'inherit'}} disabled={busy} onClick={()=>switchMode('setup')}>Set up owner</button></p>}
   {mode==='setup'&&<p className="ol-alt"><button type="button" style={{background:'none',border:'none',cursor:'pointer',font:'inherit',textDecoration:'underline',color:'inherit'}} disabled={busy} onClick={()=>switchMode('login')}>Back to owner login</button></p>}
   <p className="ol-alt">Seller? <Link href="/login">Seller login</Link></p>
  </form>
 </main>;
}
