'use client';
import {useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
import Link from 'next/link';

async function post(body:any){
 const r=await fetch('/api/auth/owner-login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const d=await r.json().catch(()=>({}));return{r,d};
}

/** Separate owner login: email + password, first-time setup, OTP verify.
 *  Success always lands directly on the sidebar owner dashboard /owner. */
export function OwnerLoginForm(){
 const router=useRouter();
 const [mode,setMode]=useState<'login'|'setup'|'verify'>('login');
 const [email,setEmail]=useState('');
 const [password,setPassword]=useState('');
 const [code,setCode]=useState('');
 const [err,setErr]=useState('');const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);

 useEffect(()=>{ // first visit ever? show one-time setup instead of login
  post({action:'status'}).then(({d})=>{
   if(d.setupNeeded){setMode('setup');setMsg('First time — set your owner password. One time only.');}
   else if(d.needsVerify){setMode('verify');setMsg('Enter the code sent to your owner email.');}
  }).catch(()=>{});
 },[]);

 function done(d:any){router.push(d.redirect||'/owner');router.refresh();}
 async function submit(e:any){
  e.preventDefault();setBusy(true);setErr('');
  const {r,d}=await post({action:mode,email,password,code});
  setBusy(false);
  if(r.ok&&mode!=='setup'&&mode!=='verify')return done(d);
  if(r.ok&&mode==='verify')return done(d);
  if(d.needsSetup){setMode('setup');setMsg('First time — set your owner password. One time only.');return;}
  if(d.needsVerify||mode==='setup'){
   if(r.ok||d.needsVerify){setMode('verify');setCode('');setMsg(d.devOtp?`Dev mode OTP: ${d.devOtp}`:'Code sent to your owner email.');return;}
  }
  if(d.alreadySetup){setMode('login');setMsg('Owner account exists — just log in.');return;}
  setErr(d.error||'Failed. Try again.');
 }
 async function resend(){
  if(busy)return;setBusy(true);setErr('');
  const {d}=await post({action:'resend',email});
  setBusy(false);setMsg(d.devOtp?`Dev mode OTP: ${d.devOtp}`:(d.cooldown?'Wait a minute before resending.':'New code sent.'));
 }
 return <div className="ol-wrap">
  <div className="ol-orb ol-orb-a" aria-hidden="true"/><div className="ol-orb ol-orb-b" aria-hidden="true"/>
  <form className="ol-card" onSubmit={submit}>
   {/* eslint-disable-next-line @next/next/no-img-element */}
   <img className="ol-logo" src="/logo.webp" alt="Storvia" width={52} height={52}/>
   <p className="ol-kicker">Storvia · Owner</p>
   <h1>{mode==='setup'?'Set up owner':mode==='verify'?'Verify email':'Owner login'}</h1>
   {err&&<div className="ol-err" role="alert">{err}</div>}
   {msg&&<div className="ol-msg" role="status">{msg}</div>}
   {mode!=='verify'&&<>
    <label htmlFor="ol-email">Owner email</label>
    <input id="ol-email" className="ol-input" type="email" required autoComplete="email" autoFocus
     placeholder="Owner email" value={email} onChange={e=>setEmail(e.target.value)}/>
    <label htmlFor="ol-password">{mode==='setup'?'Set password':'Password'}</label>
    <input id="ol-password" className="ol-input" type="password" required minLength={mode==='setup'?8:1}
     autoComplete={mode==='setup'?'new-password':'current-password'}
     placeholder={mode==='setup'?'8+ characters':'Your password'}
     value={password} onChange={e=>setPassword(e.target.value)}/>
   </>}
   {mode==='verify'&&<>
    <label htmlFor="ol-code">Email code</label>
    <input id="ol-code" className="ol-input ol-code" inputMode="numeric" autoComplete="one-time-code"
     maxLength={6} pattern="[0-9]{6}" autoFocus required placeholder="000000"
     value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))}/>
   </>}
   <button className="ol-btn" disabled={busy}>
    {busy?'Please wait…':mode==='setup'?'Create owner account':mode==='verify'?'Verify & open dashboard':'Open owner dashboard'}
   </button>
   {mode==='verify'&&<button type="button" className="ol-ghost" disabled={busy} onClick={resend}>Resend code</button>}
   {mode==='login'&&<p className="ol-alt"><Link href="/forgot-password">Forgot password?</Link></p>}
   <p className="ol-alt">Seller? <Link href="/login">Normal login</Link></p>
  </form>
 </div>;
}
