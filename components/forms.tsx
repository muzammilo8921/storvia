'use client';
import {useLocale} from './language-toggle';
import CustomSelect from './custom-select';
import {useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
import Link from 'next/link';
import {Logo} from './ui';
import {useValidatedForm, FieldError} from './form-validation';
import {signupSchema} from '@/lib/validation';
import {SignupPasswordStrength} from './signup-password-strength';
import {LoginPasswordField} from './login-password-field';
import {intentQuery,onboardingPath,planName,themeName,type AuthIntent} from '@/lib/auth-intent';
import {safeInternalPath} from '@/lib/sanitize';
import {STORE_CATEGORY_OPTIONS} from '@/lib/store-categories';
import {PLAN_CATALOGUE,isPlanId} from '@/lib/plan-catalogue';

async function post(url:string,body:any){
 try{const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json().catch(()=>({}));return{r,d}}
 catch{return{r:{ok:false,status:0} as Response,d:{error:'Network error — check your connection and try again.'}}}
}

// Resend countdown: server retryAfterSeconds (30s anti-bomb gap). Resend
// re-sends the SAME code while it is valid; a new one comes after expiry.
export function fmtCountdown(s:number){return s>60?`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`:`${s}s`}
function useCooldown(){
 const [left,setLeft]=useState(0);
 useEffect(()=>{if(left<=0)return;const t=setTimeout(()=>setLeft(c=>c-1),1000);return ()=>clearTimeout(t)},[left]);
 return{left,start:(s?:number)=>setLeft(Math.max(1,Math.min(3600,Math.ceil(s||60))))};
}
// Suspended accounts are told to contact support — give them the actual
// route, not just the words (shown only when the API flags suspended).
function SuspendedSupport(){return <p className="muted" style={{textAlign:'center',marginTop:10}}><Link href="/support" style={{color:'#4d7c0f',fontWeight:700}}>Contact support to restore access</Link></p>}
const CODE_HINT='Expires in 10 minutes. Check spam/junk if it is not in your inbox. Never share this code — Storvia will never ask for it by email, WhatsApp, call or support ticket.';
function IntentChip({intent}:{intent:AuthIntent}){
 const parts:string[]=[];const t=themeName(intent.theme);const p=planName(intent.plan);
 if(t)parts.push(`${t} theme`);
 if(p&&intent.plan!=='free')parts.push(isPlanId(intent.plan)?`${p} plan · Rs ${(PLAN_CATALOGUE[intent.plan].amountMinor/100).toLocaleString('en-PK')}/month`:`${p} plan`);
 if(!parts.length&&!p)return null;
 // The free-month line rides on the chip itself: picking Growth/Pro
 // must never read as "pay now" (was a vague "plan noted" banner with
 // the free month in a separate line above it). No plan difference is
 // claimed here — that decision is still the owner's.
 if(intent.plan==='pro')parts.push('Same features as Growth · Growth is cheaper');
 parts.push('Free first month · no card');
 return <div role="status" style={{display:'flex',flexWrap:'wrap',justifyContent:'center',gap:6,marginTop:12}}>
  {parts.map(part=><span key={part} style={{display:'inline-flex',alignItems:'center',minHeight:32,padding:'6px 12px',borderRadius:999,background:'#f7fee7',border:'1px solid rgba(101,163,13,.45)',color:'#365314',fontSize:13.5,fontWeight:700,lineHeight:1.3,textAlign:'center',overflowWrap:'break-word'}}>{part}</span>)}
 </div>;
}

export {NewsletterForm} from './newsletter-form';

export function SignupForm({intent={}}:{intent?:AuthIntent}){
 const router=useRouter();const [step,setStep]=useState(1);
 const f=useValidatedForm(signupSchema,{name:'',email:'',password:''});
 const [code,setCode]=useState('');const [err,setErr]=useState('');const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);
 const [terms,setTerms]=useState(false);const [termsErr,setTermsErr]=useState('');const [suspended,setSuspended]=useState(false);
 const cd=useCooldown();
 const signup=f.onSubmit(async data=>{if(!terms){setTermsErr('Please accept the Terms to continue.');return}
  f.setValues(data);setBusy(true);setErr('');setSuspended(false);const{r,d}=await post('/api/auth/signup',{...data,termsAccepted:true});setBusy(false);setSuspended(!!d.suspended);
  if(r.ok){setStep(2);cd.start(d.retryAfterSeconds);setMsg('If this email can register, a code was sent. Already have an account? Login instead.')}
  else{if(d.retryAfterSeconds)cd.start(d.retryAfterSeconds);f.applyServerErrors(d)}});
 async function verify(e:any){e.preventDefault();setBusy(true);setErr('');setSuspended(false);const{r,d}=await post('/api/auth/verify',{email:f.values.email,code,name:f.values.name,password:f.values.password,termsAccepted:true});setBusy(false);
  if(r.ok)router.push(d.redirect==='/owner'?'/owner':onboardingPath(intent));else{setSuspended(!!d.suspended);setErr(d.error||'Invalid code')}}
 async function resend(){if(busy||cd.left>0)return;setBusy(true);setErr('');const{r,d}=await post('/api/auth/otp',{email:f.values.email,purpose:'verify'});setBusy(false);
  cd.start(d.retryAfterSeconds);if(!r.ok){setErr(d.error||'Could not send the code.');return}
  setMsg('If this email can register, the same code was sent again.')}
 return <div className="auth-wrap"><div className="card auth-card">
  <Logo/><h1>Create account</h1>{!(intent.theme||intent.plan)&&<p className="muted">Free first month. No card needed.</p>}<IntentChip intent={intent}/>
  {(err||f.formError)&&<div className="error" role="alert">{err||f.formError}</div>}{suspended&&<SuspendedSupport/>}{msg&&<div className="success" role="status">{msg}</div>}
  {step===1?<form noValidate onSubmit={signup}>
   <label htmlFor="signup-name">Name</label><input id="signup-name" className="input" required autoComplete="name" placeholder="Your name" {...f.inputProps('name')}/><FieldError error={f.errors.name} id="name-error"/>
   <label htmlFor="signup-email">Email</label><input id="signup-email" className="input" type="email" required autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="you@email.com" {...f.inputProps('email')}/><FieldError error={f.errors.email} id="email-error"/>
   <LoginPasswordField id="signup-password" name="password" autoComplete="new-password" describedBy="signup-password-hint"
    ariaInvalid={!!f.errors.password} value={f.values.password}
    onChange={v=>f.setField('password',v)} onBlur={()=>f.blurField('password')}/>
   <FieldError error={f.errors.password} id="password-error"/>{!f.values.password&&<p className="field-hint" id="signup-password-hint">At least 8 characters.</p>}<SignupPasswordStrength password={f.values.password}/>
   <label className="terms-row" style={{display:'flex',gap:8,alignItems:'flex-start',marginTop:16,cursor:'pointer',minHeight:44}}>
    <input type="checkbox" checked={terms} aria-invalid={!!termsErr||undefined} aria-describedby={termsErr?'terms-error':undefined}
     onChange={e=>{setTerms(e.target.checked);if(e.target.checked)setTermsErr('')}} style={{marginTop:2,width:20,height:20,flex:'none'}}/>
    <span>I agree to the <Link href="/terms" target="_blank" style={{color:'#4d7c0f',fontWeight:700,display:'inline-block',padding:'14px 2px',margin:'-14px -2px'}}>Terms</Link> and <Link href="/privacy" target="_blank" style={{color:'#4d7c0f',fontWeight:700,display:'inline-block',padding:'14px 2px',margin:'-14px -2px'}}>Privacy</Link></span></label>
   <FieldError error={termsErr} id="terms-error"/>
   <button className="btn" style={{width:'100%',justifyContent:'center',marginTop:22}} disabled={busy}>{busy?'Sending code...':'Send verification code'}</button>
   <p className="field-hint" style={{textAlign:'center'}}>Next: enter the code we email you, then name your store.</p>
  </form>:<form onSubmit={verify}>
   <p className="muted" style={{margin:'14px 0 0'}}>Code sent to <strong>{f.values.email}</strong></p>
   <label htmlFor="signup-code">Verification code</label><input id="signup-code" className="input otp-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" title="Enter the 6-digit code from your email" autoFocus required value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))} placeholder="000000"/>
   <button className="btn" style={{width:'100%',justifyContent:'center',marginTop:22}} disabled={busy}>{busy?'Verifying...':'Verify & continue'}</button>
   <p className="field-hint" style={{textAlign:'center'}}>{CODE_HINT}</p>
   <button type="button" className="btn secondary" style={{width:'100%',justifyContent:'center',marginTop:10}} disabled={busy||cd.left>0} onClick={resend}>{cd.left>0?`Resend code in ${fmtCountdown(cd.left)}`:'Resend code'}</button>
   <p className="muted" style={{textAlign:'center',marginTop:14}}>Wrong email? <button type="button" onClick={()=>{setStep(1);setCode('');setErr('');setMsg('')}} style={{background:'none',border:0,padding:'11px 4px',margin:'-11px -4px',font:'inherit',color:'#4d7c0f',fontWeight:700,cursor:'pointer',textDecoration:'underline',textUnderlineOffset:3}}>Use a different email</button></p>
  </form>}
  <p className="muted" style={{textAlign:'center'}}>Already have an account? <Link href={`/login${intentQuery(intent)}`} style={{color:'#4d7c0f',fontWeight:700}}>Login</Link></p>
 </div></div>
}

export function LoginForm({intent={}}:{intent?:AuthIntent}){
 const router=useRouter();const [mode,setMode]=useState<'password'|'otp'>('password');const [step,setStep]=useState(1);
 const [form,setForm]=useState({email:'',password:''});const [code,setCode]=useState('');const [err,setErr]=useState('');const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);const [otpPurpose,setOtpPurpose]=useState<'login'|'verify'>('login');
 const cd=useCooldown();const hasIntent=!!(intent.theme||intent.plan);const [suspended,setSuspended]=useState(false);
 function go(d?:any){if(d?.redirect==='/owner'){router.push('/owner');return}
  if(hasIntent){router.push(onboardingPath(intent));return}
  const next=new URLSearchParams(location.search).get('next');
  router.push(next?safeInternalPath(next,safeInternalPath(d?.redirect)):safeInternalPath(d?.redirect))}
 async function login(e:any){e.preventDefault();setBusy(true);setErr('');setSuspended(false);const{r,d}=await post('/api/auth/login',form);setBusy(false);setSuspended(!!d.suspended);
  if(r.ok)go(d);else if(d.needsVerify){setOtpPurpose('verify');setCode('');setMode('otp');setStep(2);cd.start(d.retryAfterSeconds);setMsg(d.cooldown?'Verify your email first. Your code was already sent and is still valid.':'Verify your email first. Code sent.')}else setErr(d.error||'Failed')}
 async function requestOtp(e:any){e.preventDefault();setBusy(true);setErr('');setOtpPurpose('login');setCode('');const{r,d}=await post('/api/auth/otp',{email:form.email,purpose:'login'});setBusy(false);
  if(!r.ok){setErr(d.error||'Could not send a code. Try again later.');return}
  setStep(2);cd.start(d.retryAfterSeconds);setMsg('If an account exists, a code was sent.')}
 async function resend(){if(busy||cd.left>0)return;setBusy(true);setErr('');const{r,d}=await post('/api/auth/otp',{email:form.email,purpose:otpPurpose});setBusy(false);
  cd.start(d.retryAfterSeconds);if(!r.ok){setErr(d.error||'Could not send the code.');return}
  setMsg(d.cooldown?'Your code was already sent and is still valid.':'If an account exists, the same code was sent again.')}
 async function verifyOtp(e:any){e.preventDefault();setBusy(true);setErr('');
  // try login OTP, fall back to verify OTP (new accounts)
  let res=await post('/api/auth/otp-login',{email:form.email,code});
  if(!res.r.ok)res=await post('/api/auth/verify',{email:form.email,code});
  setBusy(false);if(res.r.ok)go(res.d);else{setSuspended(!!res.d.suspended);setErr(res.d.error||'Invalid code')}}
 return <div className="auth-wrap"><div className="card auth-card">
  <Logo/><h1>Welcome back</h1><p className="muted">Use your password or an email code.</p><IntentChip intent={intent}/>
  {err&&<div className="error" role="alert">{err}</div>}{suspended&&<SuspendedSupport/>}{msg&&<div className="success" role="status">{msg}</div>}
  <div className="row" style={{margin:'16px 0'}}>
   <button type="button" aria-pressed={mode==='password'} className={mode==='password'?'btn small':'btn small secondary'} onClick={()=>{setMode('password');setStep(1);setErr('');setMsg('');setCode('')}}>Password</button>
   <button type="button" aria-pressed={mode==='otp'} className={mode==='otp'?'btn small':'btn small secondary'} onClick={()=>{setMode('otp');setStep(1);setErr('');setMsg('');setCode('')}}>Email code</button>
  </div>
  {mode==='password'?<form onSubmit={login}>
   <label htmlFor="login-email">Email</label><input id="login-email" className="input" type="email" required autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="you@email.com" value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/>
   <LoginPasswordField value={form.password} onChange={password=>setForm({...form,password})}/>
   <button className="btn" style={{width:'100%',justifyContent:'center',marginTop:22}} disabled={busy}>{busy?'Logging in...':'Login'}</button>
  </form>:step===1?<form onSubmit={requestOtp}>
   <label htmlFor="login-otp-email">Email</label><input id="login-otp-email" className="input" type="email" required autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="you@email.com" value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/>
   <button className="btn" style={{width:'100%',justifyContent:'center',marginTop:22}} disabled={busy}>{busy?'Sending...':'Send login code'}</button>
  </form>:<form onSubmit={verifyOtp}>
   <p className="muted" style={{margin:'14px 0 0'}}>Code sent to <strong>{form.email}</strong></p>
   <label htmlFor="login-code">Login code</label><input id="login-code" className="input otp-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" title="Enter the 6-digit code" autoFocus required value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))} placeholder="000000"/>
   <p className="field-hint">{CODE_HINT}</p>
   <button className="btn" style={{width:'100%',justifyContent:'center',marginTop:22}} disabled={busy}>{busy?'Verifying...':'Login'}</button>
   <button type="button" className="btn secondary" style={{width:'100%',justifyContent:'center',marginTop:10}} disabled={busy||cd.left>0} onClick={resend}>{cd.left>0?`Resend code in ${fmtCountdown(cd.left)}`:'Resend code'}</button>
   <button type="button" className="btn secondary" style={{width:'100%',justifyContent:'center',marginTop:10}} disabled={busy} onClick={()=>{setStep(1);setCode('');setErr('');setMsg('')}}>Use a different email</button>
  </form>}
  <p className="muted" style={{textAlign:'center'}}><Link href="/forgot-password" style={{color:'#4d7c0f',fontWeight:700}}>Forgot password?</Link></p>
  <p className="muted" style={{textAlign:'center'}}>New to Storvia? <Link href={`/signup${intentQuery(intent)}`} style={{color:'#4d7c0f',fontWeight:700}}>Start free month</Link></p>
 </div></div>
}

export function OnboardingForm(){
 const router=useRouter();const [form,setForm]=useState({name:'',slug:'',category:'Clothing'});const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
 return <form onSubmit={async e=>{e.preventDefault();setBusy(true);setErr('');const{r,d}=await post('/api/stores',form);setBusy(false);if(r.ok)router.push(`/dashboard/${d.store.slug}`);else setErr(d.error||'Failed')}}>
  {err&&<div className="error" role="alert">{err}</div>}
  <label htmlFor="store-name">Store name</label><input id="store-name" className="input" required autoComplete="organization" placeholder="MUZAMMIL Clothing" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/>
  <label htmlFor="store-slug">Store link (optional)</label><input id="store-slug" className="input" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-describedby="store-slug-hint" placeholder="muzammil-clothing" value={form.slug} onChange={e=>setForm({...form,slug:e.target.value})}/>
  <p className="field-hint" id="store-slug-hint">Leave empty to generate one from your store name.</p>
  <label htmlFor="store-category">Category</label><CustomSelect id="store-category" className="input" value={form.category} searchable searchPlaceholder="Search category…" onChange={e=>setForm({...form,category:e.target.value})}>
   {STORE_CATEGORY_OPTIONS.map(c=><option key={c.key} value={c.key} data-search={`${c.label} ${c.blurb}`}>{c.icon} {c.label} — {c.blurb}</option>)}
  </CustomSelect>
  <button className="btn" style={{width:'100%',justifyContent:'center',marginTop:22}} disabled={busy}>{busy?'Creating store...':'Create store'}</button>
 </form>
}

export function LogoutButton(){
 const router=useRouter();const {t}=useLocale();
 const [busy,setBusy]=useState(false);const [err,setErr]=useState('');
 /* A failed logout still pushed to /login: the seller read "logged
    out" while the session stayed alive on a shared device, and a
    double-tap sent two logouts. Only leave on a real logout. */
 return <span style={{display:'inline-flex',flexDirection:'column',gap:4,alignItems:'flex-start'}}>
  <button className="btn secondary small" disabled={busy} style={{minHeight:44}}
   onClick={async()=>{if(busy)return;setBusy(true);setErr('');
    const{r}=await post('/api/auth/logout',{});
    if(r.ok){router.push('/login');return;}
    setBusy(false);setErr('Logout nahi hua — aap abhi bhi logged in hain. Dobara try karein.');}}>
   {busy?'Logging out…':t('logout')}</button>
  {err&&<span role="alert" style={{fontSize:12.5,color:'#b91c1c',fontWeight:650,maxWidth:240}}>{err}</span>}
 </span>
}
