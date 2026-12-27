'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import '../auth-glass.css';
import './forgot-white.css';
import {Logo} from '@/components/ui';

async function post(url:string,body:any){const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json().catch(()=>({}));return{r,d}}

const STEPS=['Email','Code','Done'];

export default function Page(){
 const [step,setStep]=useState(1);
 const [email,setEmail]=useState('');const [code,setCode]=useState('');
 const [password,setPassword]=useState('');const [confirm,setConfirm]=useState('');const [show,setShow]=useState(false);
 const fromOwner=typeof window!=='undefined'&&new URLSearchParams(window.location.search).get('from')==='owner';
 const [err,setErr]=useState('');const [mismatch,setMismatch]=useState('');const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);const [cooldown,setCooldown]=useState(0);
 useEffect(()=>{if(cooldown<=0)return;const t=setTimeout(()=>setCooldown(c=>c-1),1000);return ()=>clearTimeout(t)},[cooldown]);
 async function request(e:any){e.preventDefault();setBusy(true);setErr('');
  const{r,d}=await post('/api/auth/forgot-password',{email});setBusy(false);
  if(r.ok){setStep(2);setCooldown(Math.max(1,Math.min(3600,d.retryAfterSeconds||60)));setMsg(d.devOtp?`Dev mode OTP: ${d.devOtp}`:'If an account exists for that email, a reset code was sent (same code on resend). It expires in 10 minutes.')}
  else setErr(d.error||'Failed')}
 async function reset(e:any){e.preventDefault();setErr('');setMismatch('');
  // Inline under Confirm, not the top banner: on a phone the banner
  // is scrolled off-screen and the tap looks like it did nothing.
  if(password!==confirm){setMismatch('Passwords do not match.');return}
  setBusy(true);const{r,d}=await post('/api/auth/reset-password',{email,code,password});setBusy(false);
  if(r.ok){setStep(3);setMsg('')}else setErr(d.error||'Failed')}
 return <div className="auth-wrap auth-glass forgot-white"><div className="card auth-card">
  <Logo/><h1>Reset password</h1>
  <ol className="forgot-steps" aria-label={`Password reset progress: step ${step} of 3`}>
   {STEPS.map((label,i)=><li key={label} className={i+1<step?'is-done':undefined} aria-current={i+1===step?'step':undefined}>{label}</li>)}
  </ol>
  <p className="muted">{step===1?'Enter your account email and we will send a reset code.':step===2?'Enter the code from your email and choose a new password.':'Your password has been updated.'}</p>
  {err&&<div className="error" role="alert">{err}</div>}{msg&&<div className="success" role="status">{msg}</div>}
  {step===1?<form onSubmit={request}>
   <label htmlFor="forgot-email">Email</label><input id="forgot-email" className="input" type="email" required autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="you@email.com" value={email} onChange={e=>setEmail(e.target.value)}/>
   <button className="btn inner-btn-block" disabled={busy}>{busy?'Sending...':'Send reset code'}</button>
  </form>:step===2?<form onSubmit={reset}>
   <p className="muted" style={{margin:'14px 0 0'}}>Code sent to <strong>{email}</strong></p>
   <p className="field-hint">Expires in 10 minutes. Check spam/junk if it is not in your inbox.</p>
   <label htmlFor="forgot-code">Reset code</label><input id="forgot-code" className="input otp-input" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" title="Enter the 6-digit code from your email" autoFocus required value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))} placeholder="000000"/>
   <label htmlFor="forgot-password">New password</label>
   <div style={{position:'relative'}}><input id="forgot-password" className="input" style={{paddingRight:84}} type={show?'text':'password'} required minLength={8} autoComplete="new-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-describedby="forgot-password-hint" value={password} onChange={e=>setPassword(e.target.value)}/>
   <button type="button" aria-pressed={show} aria-controls="forgot-password forgot-confirm" aria-label={show?'Hide passwords':'Show passwords'}
    onMouseDown={e=>e.preventDefault()} onClick={()=>setShow(s=>!s)}
    style={{position:'absolute',right:8,top:'50%',transform:'translateY(-50%)',border:0,background:'rgba(163,230,53,.25)',borderRadius:999,padding:'6px 12px',minHeight:44,fontWeight:700,cursor:'pointer'}}>{show?'Hide':'Show'}</button></div>
   <p className="field-hint" id="forgot-password-hint">At least 8 characters.</p>
   <label htmlFor="forgot-confirm">Confirm new password</label><input id="forgot-confirm" className="input" type={show?'text':'password'} required minLength={8} autoComplete="new-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={confirm} aria-invalid={!!mismatch||undefined} aria-describedby={mismatch?'forgot-confirm-error':undefined} onChange={e=>{setConfirm(e.target.value);setMismatch('')}}/>
   {mismatch&&<p className="error" id="forgot-confirm-error" role="alert" style={{marginTop:10}}>{mismatch}</p>}
   <button className="btn inner-btn-block" disabled={busy}>{busy?'Updating...':'Set new password'}</button>
   <button type="button" className="btn secondary forgot-resend inner-btn-block" style={{marginTop:10}} disabled={busy||cooldown>0} onClick={request}>{cooldown>0?`Resend code in ${cooldown>60?`${Math.floor(cooldown/60)}:${String(cooldown%60).padStart(2,'0')}`:`${cooldown}s`}`:'Resend code'}</button>
   <p className="muted" style={{textAlign:'center',marginTop:14}}>Wrong email? <button type="button" onClick={()=>{setStep(1);setCode('');setErr('');setMsg('');setCooldown(0)}} style={{background:'none',border:0,padding:'11px 4px',margin:'-11px -4px',font:'inherit',color:'#4d7c0f',fontWeight:700,cursor:'pointer',textDecoration:'underline',textUnderlineOffset:3}}>Use a different email</button></p>
  </form>:<div className="success" role="status">Password updated. All other sessions were signed out.</div>}
  <p className="muted" style={{textAlign:'center'}}>{step===3
   ?<Link href={fromOwner?'/owner-login':'/login'}>Login with new password</Link>
   :<>Remembered it? <Link href={fromOwner?'/owner-login':'/login'}>Back to login</Link></>}</p>
 </div></div>;
}
