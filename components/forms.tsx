'use client';
import CustomSelect from './custom-select';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import Link from 'next/link';
import {Logo} from './ui';
import {useValidatedForm, FieldError} from './form-validation';
import {signupSchema} from '@/lib/validation';
import {SignupPasswordStrength} from './signup-password-strength';
import {LoginPasswordField} from './login-password-field';

async function post(url:string,body:any){const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json().catch(()=>({}));return{r,d}}

export function NewsletterForm({storeSlug}:{storeSlug?:string}){
 const [email,setEmail]=useState('');const [msg,setMsg]=useState('');const [err,setErr]=useState('');
 return <form onSubmit={async e=>{e.preventDefault();setErr('');const url=storeSlug?`/api/s/${storeSlug}/subscribe`:'/api/newsletter';const{r,d}=await post(url,{email});if(r.ok){setMsg('Subscribed. Welcome!');setEmail('')}else setErr(d.error||'Failed')}}>
  <div className="row"><input className="input" style={{flex:1,minWidth:220}} type="email" required autoComplete="email" aria-label="Email address for newsletter" placeholder="Your email" value={email} onChange={e=>setEmail(e.target.value)}/><button className="btn">Subscribe</button></div>
  {msg&&<div className="success" role="status">{msg}</div>}{err&&<div className="error" role="alert">{err}</div>}
 </form>
}

export function SignupForm(){
 const router=useRouter();const [step,setStep]=useState(1);
 const f=useValidatedForm(signupSchema,{name:'',email:'',password:''});
 const [code,setCode]=useState('');const [err,setErr]=useState('');const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);
 const signup=f.onSubmit(async data=>{f.setValues(data);setBusy(true);setErr('');const{r,d}=await post('/api/auth/signup',data);setBusy(false);
  if(r.ok){setStep(2);setMsg(d.devOtp?`Dev mode OTP: ${d.devOtp}`:'Code sent to your email.')}else f.applyServerErrors(d)});
 async function verify(e:any){e.preventDefault();setBusy(true);setErr('');const{r,d}=await post('/api/auth/verify',{email:f.values.email,code});setBusy(false);
  if(r.ok)router.push(d.redirect||'/onboarding');else setErr(d.error||'Invalid code')}
 async function resend(){if(busy)return;setBusy(true);setErr('');const{r,d}=await post('/api/auth/otp',{email:f.values.email,purpose:'verify'});setBusy(false);if(!d.cooldown)setCode('');setMsg(d.devOtp?`Dev mode OTP: ${d.devOtp}`:(d.cooldown?'Wait a minute before resending.':'New code sent.'))}
 return <div className="auth-wrap"><div className="card auth-card">
  <Logo/><h1>Create account</h1><p className="muted">Start selling in minutes.</p>
  {(err||f.formError)&&<div className="error" role="alert">{err||f.formError}</div>}{msg&&<div className="success" role="status">{msg}</div>}
  {step===1?<form noValidate onSubmit={signup}>
   <label htmlFor="signup-name">Name</label><input id="signup-name" className="input" required autoComplete="name" {...f.inputProps('name')}/><FieldError error={f.errors.name} id="name-error"/>
   <label htmlFor="signup-email">Email</label><input id="signup-email" className="input" type="email" required autoComplete="email" {...f.inputProps('email')}/><FieldError error={f.errors.email} id="email-error"/>
   <label htmlFor="signup-password">Password</label><input id="signup-password" className="input" type="password" required minLength={8} autoComplete="new-password" {...f.inputProps('password',{describedBy:'signup-password-hint'})}/><FieldError error={f.errors.password} id="password-error"/><p className="field-hint" id="signup-password-hint">At least 8 characters.</p><SignupPasswordStrength password={f.values.password}/>
   <button className="btn" style={{width:'100%',justifyContent:'center',marginTop:22}} disabled={busy}>{busy?'Sending code...':'Send verification code'}</button>
  </form>:<form onSubmit={verify}>
   <p className="muted" style={{margin:'14px 0 0'}}>Code sent to <strong>{f.values.email}</strong></p>
   <label htmlFor="signup-code">Verification code</label><input id="signup-code" className="input otp-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" title="Enter the 6-digit code from your email" autoFocus required value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))} placeholder="000000"/>
   <button className="btn" style={{width:'100%',justifyContent:'center',marginTop:22}} disabled={busy}>{busy?'Verifying...':'Verify & continue'}</button>
   <button type="button" className="btn secondary" style={{width:'100%',justifyContent:'center',marginTop:10}} disabled={busy} onClick={resend}>Resend code</button>
   <p className="muted" style={{textAlign:'center',marginTop:14}}>Wrong email? <button type="button" onClick={()=>{setStep(1);setCode('');setErr('');setMsg('')}} style={{background:'none',border:0,padding:0,font:'inherit',color:'#4d7c0f',fontWeight:700,cursor:'pointer',textDecoration:'underline',textUnderlineOffset:3}}>Use a different email</button></p>
  </form>}
  <p className="muted" style={{textAlign:'center'}}>Already have an account? <Link href="/login" style={{color:'#6d28d9',fontWeight:700}}>Login</Link></p>
 </div></div>
}

export function LoginForm(){
 const router=useRouter();const [mode,setMode]=useState<'password'|'otp'>('password');const [step,setStep]=useState(1);
 const [form,setForm]=useState({email:'',password:''});const [code,setCode]=useState('');const [err,setErr]=useState('');const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);const [otpPurpose,setOtpPurpose]=useState<'login'|'verify'>('login');
 function go(d?:any){if(d?.redirect==='/owner'){router.push('/owner');return}const next=new URLSearchParams(location.search).get('next');router.push(next&&next.startsWith('/')&&!next.startsWith('//')&&!next.startsWith('/\\')?next:(d?.redirect||'/dashboard'))}
 async function login(e:any){e.preventDefault();setBusy(true);setErr('');const{r,d}=await post('/api/auth/login',form);setBusy(false);
  if(r.ok)go(d);else if(d.needsVerify){setOtpPurpose('verify');setCode('');setMode('otp');setStep(2);setMsg(d.devOtp?`Verify first. Dev OTP: ${d.devOtp}`:'Verify your email first. Code sent.')}else setErr(d.error||'Failed')}
 async function requestOtp(e:any){e.preventDefault();setBusy(true);setErr('');setOtpPurpose('login');setCode('');const{r,d}=await post('/api/auth/otp',{email:form.email,purpose:'login'});setBusy(false);setStep(2);setMsg(d.devOtp?`Dev mode OTP: ${d.devOtp}`:'If an account exists, a code was sent.')}
 async function resend(){if(busy)return;setBusy(true);setErr('');const{r,d}=await post('/api/auth/otp',{email:form.email,purpose:otpPurpose});setBusy(false);if(!d.cooldown)setCode('');setMsg(d.devOtp?`Dev mode OTP: ${d.devOtp}`:(d.cooldown?'Wait a minute before resending.':'If an account exists, a new code was sent.'))}
 async function verifyOtp(e:any){e.preventDefault();setBusy(true);setErr('');
  // try login OTP, fall back to verify OTP (new accounts)
  let res=await post('/api/auth/otp-login',{email:form.email,code});
  if(!res.r.ok)res=await post('/api/auth/verify',{email:form.email,code});
  setBusy(false);if(res.r.ok)go(res.d);else setErr(res.d.error||'Invalid code')}
 return <div className="auth-wrap"><div className="card auth-card">
  <Logo/><h1>Welcome back</h1><p className="muted">Login to your dashboard.</p>
  {err&&<div className="error" role="alert">{err}</div>}{msg&&<div className="success" role="status">{msg}</div>}
  <div className="row" style={{margin:'16px 0'}}>
   <button type="button" aria-pressed={mode==='password'} className={mode==='password'?'btn small':'btn small secondary'} onClick={()=>{setMode('password');setStep(1);setErr('');setMsg('');setCode('')}}>Password</button>
   <button type="button" aria-pressed={mode==='otp'} className={mode==='otp'?'btn small':'btn small secondary'} onClick={()=>{setMode('otp');setStep(1);setErr('');setMsg('');setCode('')}}>Email code</button>
  </div>
  {mode==='password'?<form onSubmit={login}>
   <label htmlFor="login-email">Email</label><input id="login-email" className="input" type="email" required autoComplete="email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/>
   <LoginPasswordField value={form.password} onChange={password=>setForm({...form,password})}/>
   <button className="btn" style={{width:'100%',justifyContent:'center',marginTop:22}} disabled={busy}>{busy?'Logging in...':'Login'}</button>
  </form>:step===1?<form onSubmit={requestOtp}>
   <label htmlFor="login-otp-email">Email</label><input id="login-otp-email" className="input" type="email" required autoComplete="email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/>
   <button className="btn" style={{width:'100%',justifyContent:'center',marginTop:22}} disabled={busy}>{busy?'Sending...':'Send login code'}</button>
  </form>:<form onSubmit={verifyOtp}>
   <label htmlFor="login-code">Login code</label><input id="login-code" className="input otp-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" title="Enter the 6-digit code" autoFocus required value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))} placeholder="000000"/>
   <button className="btn" style={{width:'100%',justifyContent:'center',marginTop:22}} disabled={busy}>{busy?'Verifying...':'Login'}</button>
   <button type="button" className="btn secondary" style={{width:'100%',justifyContent:'center',marginTop:10}} disabled={busy} onClick={resend}>Resend code</button>
   <button type="button" className="btn secondary" style={{width:'100%',justifyContent:'center',marginTop:10}} disabled={busy} onClick={()=>{setStep(1);setCode('');setErr('');setMsg('')}}>Use a different email</button>
  </form>}
  <p className="muted" style={{textAlign:'center'}}><Link href="/forgot-password" style={{color:'#6d28d9',fontWeight:700}}>Forgot password?</Link></p>
  <p className="muted" style={{textAlign:'center'}}>New to Storvia? <Link href="/signup" style={{color:'#6d28d9',fontWeight:700}}>Sign up</Link></p>
 </div></div>
}

export function OnboardingForm(){
 const router=useRouter();const [form,setForm]=useState({name:'',slug:'',category:'Clothing'});const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
 return <form onSubmit={async e=>{e.preventDefault();setBusy(true);setErr('');const{r,d}=await post('/api/stores',form);setBusy(false);if(r.ok)router.push(`/dashboard/${d.store.slug}`);else setErr(d.error||'Failed')}}>
  {err&&<div className="error" role="alert">{err}</div>}
  <label htmlFor="store-name">Store name</label><input id="store-name" className="input" required autoComplete="organization" placeholder="MUZAMMIL Clothing" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/>
  <label htmlFor="store-slug">Store link (optional)</label><input id="store-slug" className="input" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-describedby="store-slug-hint" placeholder="muzammil-clothing" value={form.slug} onChange={e=>setForm({...form,slug:e.target.value})}/>
  <p className="field-hint" id="store-slug-hint">Leave empty to generate one from your store name.</p>
  <label htmlFor="store-category">Category</label><CustomSelect id="store-category" className="input" value={form.category} onChange={e=>setForm({...form,category:e.target.value})}>
   {['Clothing','Electronics','Beauty','Food','Home','Sports','General'].map(c=><option key={c}>{c}</option>)}
  </CustomSelect>
  <button className="btn" style={{width:'100%',justifyContent:'center',marginTop:22}} disabled={busy}>{busy?'Creating store...':'Create store'}</button>
 </form>
}

export function LogoutButton(){
 const router=useRouter();
 return <button className="btn secondary small" onClick={async()=>{await post('/api/auth/logout',{});router.push('/login')}}>Logout</button>
}
