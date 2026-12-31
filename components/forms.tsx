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
import {ALL_COUNTRIES} from '@/lib/countries';
import {isWhatsAppFirstCountry,normalizePhoneInput,suggestedCountry,type OtpChannel} from '@/lib/whatsapp-otp-shared';

async function post(url:string,body:any){
 try{const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json().catch(()=>({}));return{r,d}}
 catch{return{r:{ok:false,status:0} as Response,d:{error:'Internet nahi chal raha — connection check karke dobara try karein.'}}}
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
function SuspendedSupport(){return <p className="muted" style={{textAlign:'center',marginTop:8}}><Link href="/support" style={{color:'#4d7c0f',fontWeight:700}}>Account khulwane ke liye support se rabta karein</Link></p>}
const CODE_HINT='Code 10 minute chalta hai. Inbox mein na ho to spam/junk bhi dekhein. Resend par wohi code dobara aayega. Code kisi ko na batayein — Storvia kabhi email, WhatsApp, call ya support par code nahi maangta.';
const WA_CODE_HINT='Code 10 minute chalta hai. Resend par wohi code dobara aayega, naya nahi banta. Code kisi ko na batayein — Storvia kabhi WhatsApp, call ya email par code nahi maangta.';
const codeHint=(c:OtpChannel)=>c==='whatsapp'?WA_CODE_HINT:CODE_HINT;
// Honest gateway-down reassurance: nothing was sent, nothing charged,
// no account touched — email code does the same job.
const WA_DOWN_NOTE='Code bheja hi nahi gaya — account nahi bana, koi paisay nahi katay. Email wala code wohi kaam karega.';
// dec31-next116: server English errors -> Roman, display only (no
// OTP/auth logic change). Unknown/Roman messages pass through.
export function romanErr(m?:string,fallback='Kuch ghalat ho gaya. Dobara try karein.'){
 if(!m)return fallback;
 const map:[RegExp,string][]=[
  [/invalid or expired code/i,'Code ghalat hai ya khatam ho gaya hai. Naya code mangwayein.'],
  [/enter the 6-digit code/i,'6-digit code likhein.'],
  [/account already exists/i,'Is par pehle se account hai. Login karein.'],
  [/complete signup first/i,'Pehle signup mukammal karein, phir code likhein.'],
  [/signups are currently closed/i,'Abhi naye account band hain. Kuch dair baad try karein.'],
  [/could not (send|create)/i,'Code nahi gaya. Dobara try karein.'],
  [/too many attempts/i,'Bohat zyada try ho gaya. Kuch dair baad dobara try karein.'],
  [/invalid (email or password|login|email)/i,'Email/number ya password ghalat hai. Check karke dobara likhein.'],
  [/verify your email first/i,'Pehle email par aaya code likh kar verify karein.'],
  [/suspended/i,'Aapka account band hai. Support se rabta karke khulwayein.'],
  [/cross-site/i,'Ye request rok di gayi hai. Page refresh karke dobara try karein.'],
  [/check name, email and password/i,'Naam, email aur password (kam az kam 8 characters) check karein.'],
  [/account not found/i,'Account nahi mila. Number/email check karein ya naya account banayein.'],
  // dec31-next117: field-level zod messages (lib/validation) shown
  // under inputs were still English — display mapping only.
  [/email is required/i,'Email likhna lazmi hai.'],
  [/email is too long/i,'Email bohat lamba hai.'],
  [/valid email/i,'Email sahi likhein, maslan naam@gmail.com.'],
  [/name must be at least 2/i,'Naam kam az kam 2 characters ka likhein.'],
  [/store name must be at least 2/i,'Store ka naam kam az kam 2 characters ka likhein.'],
  [/^(store )?name is too long/i,'Naam bohat lamba hai.'],
  [/password must be at least 8/i,'Password kam az kam 8 characters ka ho.'],
  [/password is too long/i,'Password bohat lamba hai.'],
  [/valid phone number/i,'Mobile number sahi likhein.'],
  [/phone is too long/i,'Mobile number bohat lamba hai.'],
  [/lowercase letters, numbers and hyphens/i,'Sirf chhote haroof, number aur hyphen (-) likhein.'],
  [/at least 3 characters/i,'Kam az kam 3 characters likhein.'],
  [/at most 50 characters/i,'Zyada se zyada 50 characters likhein.'],
  [/enter your full name/i,'Apna poora naam likhein.'],
  [/enter your full address/i,'Apna poora address likhein.'],
  [/enter your city/i,'Apna shehar likhein.'],
  [/your cart is empty/i,'Cart khaali hai — pehle kuch add karein.'],
  [/check the form/i,'Form check karke dobara try karein.'],
  [/invalid value/i,'Ye sahi nahi likha — check karke dobara likhein.'],
 ];
 for(const[re,txt]of map)if(re.test(m))return txt;
 return m;
}
function WaFallback({onClick}:{onClick:()=>void}){
 return <><button type="button" className="btn sv-wa-fallback-btn" style={{width:'100%',justifyContent:'center',marginTop:16,minHeight:56,fontSize:16}} onClick={onClick}>WhatsApp nahi chal raha — Email par code mangwayein</button>
 <p className="field-hint sv-wa-fallback-note" role="status" style={{textAlign:'center'}}>{WA_DOWN_NOTE}</p></>;
}
function IntentChip({intent}:{intent:AuthIntent}){
 const parts:string[]=[];const t=themeName(intent.theme);const p=planName(intent.plan);
 if(t)parts.push(`${t} theme`);
 if(p&&intent.plan!=='free')parts.push(isPlanId(intent.plan)?`${p} plan · Rs ${(PLAN_CATALOGUE[intent.plan].amountMinor/100).toLocaleString('en-PK')}/mahina`:`${p} plan`);
 if(!parts.length&&!p)return null;
 // The free-month line rides on the chip itself: picking Growth/Pro
 // must never read as "pay now" (was a vague "plan noted" banner with
 // the free month in a separate line above it). No plan difference is
 // claimed here — that decision is still the owner's.
 if(intent.plan==='pro')parts.push('Growth jaisi features · Growth sasta hai');
 parts.push('Pehla month free · card nahi chahiye');
 return <div role="status" style={{display:'flex',flexWrap:'wrap',justifyContent:'center',gap:8,marginTop:16}}>
  {parts.map(part=><span key={part} style={{display:'inline-flex',alignItems:'center',minHeight:32,padding:'8px 16px',borderRadius:999,background:'#f7fee7',border:'1px solid rgba(101,163,13,.45)',color:'#365314',fontSize:13,fontWeight:700,lineHeight:1.3,textAlign:'center',overflowWrap:'break-word'}}>{part}</span>)}
 </div>;
}

export {NewsletterForm} from './newsletter-form';


// dec31-next113: Email / WhatsApp verification choice. WhatsApp-first
// countries (PK IN BD ID BR MX NG EG + similar) get WhatsApp suggested
// first; the user can always switch. Same code rules both channels.
const WA_COUNTRIES=[...ALL_COUNTRIES].sort((a,b)=>
 (isWhatsAppFirstCountry(b.code)?1:0)-(isWhatsAppFirstCountry(a.code)?1:0)||a.name.localeCompare(b.name));
function ChannelChoice({channel,setChannel,idPrefix}:{channel:OtpChannel;setChannel:(c:OtpChannel)=>void;idPrefix:string}){
 return <><div role="group" aria-label="Verification code kahan bhejein" style={{display:'flex',gap:8,margin:'16px 0 0'}}>
  {(['whatsapp','email'] as OtpChannel[]).map(c=>
   <button key={c} type="button" id={`${idPrefix}-channel-${c}`} aria-pressed={channel===c}
    className={channel===c?'btn small':'btn small secondary'}
    style={{flex:1,justifyContent:'center',minHeight:56}}
    onClick={()=>setChannel(c)}>{c==='whatsapp'?'WhatsApp code':'Email code'}</button>)}
 </div>
 <p className="field-hint" role="status" style={{textAlign:'center',margin:'8px 0 0'}}>{channel==='whatsapp'?'Code WhatsApp par aayega — number wohi likhein jo WhatsApp par hai.':'Code email par aayega — inbox aur spam dono dekhein.'}</p></>;
}
function PhoneField({id,country,setCountry,phone,setPhone}:{id:string;country:string;setCountry:(c:string)=>void;phone:string;setPhone:(p:string)=>void}){
 const dial=ALL_COUNTRIES.find(c=>c.code===country)?.dial||'';
 return <>
  <label htmlFor={`${id}-country`}>Mulk</label>
  <CustomSelect id={`${id}-country`} className="input" value={country} searchable
   searchPlaceholder="Mulk talash karein…" onChange={e=>setCountry(e.target.value)}>
   {WA_COUNTRIES.map(c=><option key={c.code} value={c.code} data-search={`${c.name} +${c.dial}`}>{c.flag} {c.name} (+{c.dial})</option>)}
  </CustomSelect>
  <label htmlFor={id}>WhatsApp number</label>
  <input id={id} className="input" type="tel" required autoComplete="tel" inputMode="tel" enterKeyHint="go"
   aria-describedby={`${id}-hint`} dir="ltr"
   style={{minHeight:56,fontSize:16,letterSpacing:'.04em',padding:'16px'}}
   placeholder={dial?`+${dial} 300 1234567`:'+92 300 1234567'} value={phone}
   onChange={e=>setPhone(e.target.value)}/>
  <p className="field-hint" id={`${id}-hint`}>0300… wala local number bhi chalega, +{dial||'92'}… bhi — jo WhatsApp par hai wohi likhein.</p>
 </>;
}
function languageCountry():string|null{
 // navigator.languages in preference order; region = last 2-letter
 // subtag (ur-PK, zh-Hans-CN, es-419 -> none). Timezone still wins
 // via suggestedCountry() first — a Karachi phone set to en-US is PK.
 try{for(const lang of navigator.languages||[navigator.language]){
  const parts=String(lang||'').split('-');
  for(let i=parts.length-1;i>0;i--)
   if(/^[A-Za-z]{2}$/.test(parts[i])){
    const code=parts[i].toUpperCase();
    if(ALL_COUNTRIES.some(c=>c.code===code))return code;
    break;
   }
 }}catch{}
 return null;
}
function useSuggestedChannel(){
 const [channel,setChannelState]=useState<OtpChannel>('email');
 const [country,setCountryState]=useState('PK');
 const [touched,setTouched]=useState(false);
 useEffect(()=>{const c=suggestedCountry()||languageCountry();
  if(c){setCountryState(c);setChannelState(isWhatsAppFirstCountry(c)?'whatsapp':'email')}
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 return{channel,country,
  // Picking a country re-suggests the channel until the user picks a
  // channel themselves — PK->US must not keep pushing WhatsApp.
  setCountry:(c:string)=>{setCountryState(c);
   if(!touched)setChannelState(isWhatsAppFirstCountry(c)?'whatsapp':'email')},
  setChannel:(c:OtpChannel)=>{setTouched(true);setChannelState(c)}};
}

export function SignupForm({intent={}}:{intent?:AuthIntent}){
 const router=useRouter();const [step,setStep]=useState(1);
 const f=useValidatedForm(signupSchema,{name:'',email:'',password:''});
 const [code,setCode]=useState('');const [err,setErr]=useState('');const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);
 const [terms,setTerms]=useState(false);const [termsErr,setTermsErr]=useState('');const [suspended,setSuspended]=useState(false);
 const [phone,setPhone]=useState('');const [waDown,setWaDown]=useState(false);
 const {channel,country,setCountry,setChannel}=useSuggestedChannel();
 const cd=useCooldown();
 const signup=f.onSubmit(async data=>{if(!terms){setTermsErr('Aage barhne ke liye Terms par tick karein.');return}
  f.setValues(data);setBusy(true);setErr('');setSuspended(false);const{r,d}=await post('/api/auth/signup',{...data,channel:'email',termsAccepted:true});setBusy(false);setSuspended(!!d.suspended);
  if(r.ok){setStep(2);cd.start(d.retryAfterSeconds);setMsg('Agar is email par account ban sakta hai, code bheja gaya hai. Account pehle se hai to Login karein.')}
  else{if(d.retryAfterSeconds)cd.start(d.retryAfterSeconds);f.applyServerErrors(d)}});
 async function signupWhatsApp(e:any){e.preventDefault();
  if(!terms){setTermsErr('Aage barhne ke liye Terms par tick karein.');return}
  const{name,email,password}=f.values;
  if(String(name||'').trim().length<2){setErr('Apna naam likhein.');return}
  if(!normalizePhoneInput(country,phone)){setErr('WhatsApp number country code ke saath sahi likhein, maslan +92 300 1234567.');return}
  if(email&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(email).trim())){setErr('Email sahi likhein, ya khali chhor dein.');return}
  if(String(password||'').length<8){setErr('Password kam az kam 8 characters ka ho.');return}
  setBusy(true);setErr('');setMsg('');setWaDown(false);setSuspended(false);
  const{r,d}=await post('/api/auth/signup',{channel:'whatsapp',name,email:email||'',phone,country,password,termsAccepted:true});
  setBusy(false);setSuspended(!!d.suspended);
  if(r.ok){setStep(2);cd.start(d.retryAfterSeconds);setMsg('Agar is number par code ja sakta hai, WhatsApp par bheja gaya hai. Account hai to Login karein.')}
  else{setErr(romanErr(d.error,'Code nahi gaya. Dobara try karein.'));setWaDown(d.channelUnavailable==='whatsapp')}}
 async function verify(e:any){e.preventDefault();setBusy(true);setErr('');setSuspended(false);
  const body=channel==='whatsapp'
   ?{channel:'whatsapp',phone,country,email:f.values.email||'',code,name:f.values.name,password:f.values.password,termsAccepted:true}
   :{email:f.values.email,code,name:f.values.name,password:f.values.password,termsAccepted:true};
  const{r,d}=await post('/api/auth/verify',body);setBusy(false);
  if(r.ok)router.push(d.redirect==='/owner'?'/owner':onboardingPath(intent));else{setSuspended(!!d.suspended);setErr(romanErr(d.error,'Code ghalat hai. Dobara check karke likhein.'))}}
 async function resend(){if(busy||cd.left>0)return;setBusy(true);setErr('');setWaDown(false);
  const{r,d}=await post('/api/auth/otp',channel==='whatsapp'
   ?{channel:'whatsapp',phone,country,purpose:'verify'}
   :{email:f.values.email,purpose:'verify'});setBusy(false);
  cd.start(d.retryAfterSeconds);
  if(!r.ok){setErr(romanErr(d.error,'Code nahi gaya. Dobara try karein.'));setWaDown(d.channelUnavailable==='whatsapp');return}
  setMsg(channel==='whatsapp'?'Agar is number par code ja sakta hai, wohi code dobara WhatsApp par bheja gaya hai.':'Agar is email par account ban sakta hai, wohi code dobara bheja gaya hai.')}
 function fallbackEmail(){setChannel('email');setStep(1);setCode('');setErr('');setWaDown(false);setMsg(f.values.email?'Email par code mangwayein — naam aur password wohi rahenge.':'Apna email likhein, phir code mangwayein — naam aur password wohi rahenge.')}
 const dest=channel==='whatsapp'?phone:f.values.email;
 return <div className="auth-wrap"><div className="card auth-card">
  <Logo/><h1>Account banayein</h1>{!(intent.theme||intent.plan)&&<p className="muted">Pehla month free. Card nahi chahiye.</p>}<IntentChip intent={intent}/>
  {(err||f.formError)&&<div className="error" role="alert">{romanErr(err||f.formError,'')}</div>}{suspended&&<SuspendedSupport/>}{msg&&<div className="success" role="status">{msg}</div>}
  {waDown&&step===1&&<WaFallback onClick={fallbackEmail}/>}
  {step===1?<form noValidate onSubmit={channel==='whatsapp'?signupWhatsApp:signup}>
   <label htmlFor="signup-name">Naam</label><input id="signup-name" className="input" required autoComplete="name" placeholder="Apna naam" {...f.inputProps('name')}/><FieldError error={romanErr(f.errors.name,'')} id="name-error"/>
   <ChannelChoice channel={channel} setChannel={c=>{setChannel(c);setErr('');setWaDown(false)}} idPrefix="signup"/>
   {channel==='whatsapp'&&<PhoneField id="signup-phone" country={country} setCountry={setCountry} phone={phone} setPhone={setPhone}/>}
   <label htmlFor="signup-email">{channel==='whatsapp'?'Email (ikhtiyari)':'Email'}</label><input id="signup-email" className="input" type="email" required={channel==='email'} autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="you@email.com" {...f.inputProps('email')}/><FieldError error={channel==='email'?romanErr(f.errors.email,''):''} id="email-error"/>
   {channel==='whatsapp'&&<p className="field-hint">Code WhatsApp par aayega. Email sirf receipts/recovery ke liye hai — na ho to khali chhor dein.</p>}
   <LoginPasswordField id="signup-password" name="password" autoComplete="new-password" describedBy="signup-password-hint"
    ariaInvalid={!!f.errors.password} value={f.values.password}
    onChange={v=>f.setField('password',v)} onBlur={()=>f.blurField('password')}/>
   <FieldError error={romanErr(f.errors.password,'')} id="password-error"/>{!f.values.password&&<p className="field-hint" id="signup-password-hint">Kam az kam 8 characters.</p>}<SignupPasswordStrength password={f.values.password}/>
   <label className="terms-row" style={{display:'flex',gap:8,alignItems:'flex-start',marginTop:16,cursor:'pointer',minHeight:56}}>
    <input type="checkbox" checked={terms} aria-invalid={!!termsErr||undefined} aria-describedby={termsErr?'terms-error':undefined}
     onChange={e=>{setTerms(e.target.checked);if(e.target.checked)setTermsErr('')}} style={{marginTop:2,width:24,height:24,flex:'none'}}/>
    <span>Main <Link href="/terms" target="_blank" style={{color:'#4d7c0f',fontWeight:700,display:'inline-block',padding:'14px 2px',margin:'-14px -2px'}}>Terms</Link> aur <Link href="/privacy" target="_blank" style={{color:'#4d7c0f',fontWeight:700,display:'inline-block',padding:'14px 2px',margin:'-14px -2px'}}>Privacy</Link> se mutafiq hoon</span></label>
   <FieldError error={termsErr} id="terms-error"/>
   <button className="btn" style={{width:'100%',justifyContent:'center',marginTop:24,minHeight:48}} disabled={busy}>{busy?'Code bheja ja raha hai…':channel==='whatsapp'?'WhatsApp par code bhejein':'Email par code bhejein'}</button>
   <p className="field-hint" style={{textAlign:'center'}}>Agla step: {channel==='whatsapp'?'WhatsApp':'email'} par aaya code likhein, phir store ka naam rakhein.</p>
  </form>:<form onSubmit={verify}>
   <p className="muted" style={{margin:'16px 0 0'}}>Agar code ja sakta hai, is par gaya hai: <strong>{dest}</strong>{channel==='whatsapp'?' (WhatsApp)':''}</p>
   <label htmlFor="signup-code">Tasdeeqi code</label><input id="signup-code" className="input otp-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" title="6-digit code likhein" autoFocus required value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))} placeholder="000000"/>
   <button className="btn" style={{width:'100%',justifyContent:'center',marginTop:24,minHeight:48}} disabled={busy}>{busy?'Code check ho raha hai…':'Code check karke aage barhein'}</button>
   <p className="field-hint" style={{textAlign:'center'}}>{codeHint(channel)}</p>
   <button type="button" className="btn secondary" style={{width:'100%',justifyContent:'center',marginTop:8,minHeight:48}} disabled={busy||cd.left>0} onClick={resend}>{cd.left>0?`Wohi code dobara: ${fmtCountdown(cd.left)} baad`:'Wohi code dobara bhejein'}</button>
   {waDown&&<WaFallback onClick={fallbackEmail}/>}
   <p className="muted" style={{textAlign:'center',marginTop:16}}>{channel==='whatsapp'?'Number':'Email'} ghalat likha? <button type="button" onClick={()=>{setStep(1);setCode('');setErr('');setMsg('')}} style={{background:'none',border:0,padding:'11px 4px',margin:'-11px -4px',font:'inherit',color:'#4d7c0f',fontWeight:700,cursor:'pointer',textDecoration:'underline',textUnderlineOffset:3}}>Doosra {channel==='whatsapp'?'number':'email'} likhein</button></p>
  </form>}
  <p className="muted" style={{textAlign:'center'}}>Account pehle se hai? <Link href={`/login${intentQuery(intent)}`} style={{color:'#4d7c0f',fontWeight:700}}>Login</Link></p>
 </div></div>
}

export function LoginForm({intent={}}:{intent?:AuthIntent}){
 const router=useRouter();const [mode,setMode]=useState<'password'|'otp'|'whatsapp'>('password');const [step,setStep]=useState(1);
 const [form,setForm]=useState({email:'',password:''});const [code,setCode]=useState('');const [err,setErr]=useState('');const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);const [otpPurpose,setOtpPurpose]=useState<'login'|'verify'>('login');
 const [phone,setPhone]=useState('');const [waDown,setWaDown]=useState(false);
 const sug=useSuggestedChannel();
 const [modeTouched,setModeTouched]=useState(false);
 // dec31-next116: WhatsApp-heavy country (PK etc.) -> login opens on
 // WhatsApp code, not password. User's own tap always wins after.
 useEffect(()=>{if(!modeTouched&&sug.channel==='whatsapp')setMode('whatsapp')},[modeTouched,sug.channel]);
 const cd=useCooldown();const hasIntent=!!(intent.theme||intent.plan);const [suspended,setSuspended]=useState(false);
 function go(d?:any){if(d?.redirect==='/owner'){router.push('/owner');return}
  if(hasIntent){router.push(onboardingPath(intent));return}
  const next=new URLSearchParams(location.search).get('next');
  router.push(next?safeInternalPath(next,safeInternalPath(d?.redirect)):safeInternalPath(d?.redirect))}
 async function login(e:any){e.preventDefault();setBusy(true);setErr('');setSuspended(false);
  const{r,d}=await post('/api/auth/login',{identifier:form.email,country:sug.country,password:form.password});setBusy(false);setSuspended(!!d.suspended);
  if(r.ok)go(d);else if(d.needsVerify){setModeTouched(true);setOtpPurpose('verify');setCode('');setMode('otp');setStep(2);cd.start(d.retryAfterSeconds);setMsg(d.cooldown?'Pehle email verify karein. Wohi code abhi chalta hai, spam bhi dekhein.':'Pehle email verify karein. Code bheja gaya hai, spam bhi dekhein.')}else setErr(romanErr(d.error,'Login nahi hua. Dobara try karein.'))}
 async function requestOtp(e:any){e.preventDefault();setBusy(true);setErr('');setOtpPurpose('login');setCode('');const{r,d}=await post('/api/auth/otp',{email:form.email,purpose:'login'});setBusy(false);
  if(!r.ok){setErr(romanErr(d.error,'Code nahi gaya. Kuch dair baad dobara try karein.'));return}
  setStep(2);cd.start(d.retryAfterSeconds);setMsg('Agar is email par account hai, code bheja gaya hai.')}
 async function requestWhatsApp(e:any){e.preventDefault();
  if(!normalizePhoneInput(sug.country,phone)){setErr('WhatsApp number country code ke saath sahi likhein, maslan +92 300 1234567.');return}
  setBusy(true);setErr('');setWaDown(false);setCode('');
  const{r,d}=await post('/api/auth/otp',{channel:'whatsapp',phone,country:sug.country,purpose:'login'});setBusy(false);
  if(!r.ok){setErr(romanErr(d.error,'Code nahi gaya. Dobara try karein.'));setWaDown(d.channelUnavailable==='whatsapp');return}
  setStep(2);cd.start(d.retryAfterSeconds);setMsg('Agar is number par account hai, WhatsApp par code bheja gaya hai.')}
 async function resend(){if(busy||cd.left>0)return;setBusy(true);setErr('');setWaDown(false);
  const{r,d}=await post('/api/auth/otp',mode==='whatsapp'
   ?{channel:'whatsapp',phone,country:sug.country,purpose:'login'}
   :{email:form.email,purpose:otpPurpose});setBusy(false);
  cd.start(d.retryAfterSeconds);if(!r.ok){setErr(romanErr(d.error,'Code nahi gaya. Dobara try karein.'));setWaDown(d.channelUnavailable==='whatsapp');return}
  setMsg(mode==='whatsapp'?'Agar is number par account hai, wohi code dobara WhatsApp par bheja gaya hai.':d.cooldown?'Code pehle bheja ja chuka hai, wohi abhi chalta hai. Spam bhi dekhein.':'Agar is email par account hai, wohi code dobara bheja gaya hai.')}
 async function verifyOtp(e:any){e.preventDefault();setBusy(true);setErr('');
  if(mode==='whatsapp'){
   const res=await post('/api/auth/otp-login',{channel:'whatsapp',phone,country:sug.country,code});
   setBusy(false);if(res.r.ok)go(res.d);else{setSuspended(!!res.d.suspended);setErr(romanErr(res.d.error,'Code ghalat hai. Dobara check karke likhein.'))}
   return;
  }
  // try login OTP, fall back to verify OTP (new accounts)
  let res=await post('/api/auth/otp-login',{email:form.email,code});
  if(!res.r.ok)res=await post('/api/auth/verify',{email:form.email,code});
  setBusy(false);if(res.r.ok)go(res.d);else{setSuspended(!!res.d.suspended);setErr(romanErr(res.d.error,'Code ghalat hai. Dobara check karke likhein.'))}}
 const modeBtn=(m:'password'|'otp'|'whatsapp',label:string)=>
  <button type="button" aria-pressed={mode===m} className={mode===m?'btn small':'btn small secondary'}
   style={{flex:1,justifyContent:'center',minHeight:56}}
   onClick={()=>{setModeTouched(true);setMode(m);setStep(1);setErr('');setMsg('');setCode('');setWaDown(false)}}>{label}</button>;
 return <div className="auth-wrap"><div className="card auth-card">
  <Logo/><h1>Dobara khush aamdeed</h1><p className="muted">Password, email code, ya WhatsApp code — jo asaan lage.</p><IntentChip intent={intent}/>
  {err&&<div className="error" role="alert">{err}</div>}{suspended&&<SuspendedSupport/>}{msg&&<div className="success" role="status">{msg}</div>}
  {waDown&&<WaFallback onClick={()=>{setModeTouched(true);setMode('otp');setStep(1);setErr('');setWaDown(false);
   setMsg(form.email?'Email par code mangwayein.':'Apna email likhein, phir code mangwayein.')}}/>}
  <div style={{display:'flex',gap:8,margin:'16px 0'}}>
   {sug.channel==='whatsapp'?<>{modeBtn('whatsapp','WhatsApp code')}{modeBtn('password','Password')}{modeBtn('otp','Email code')}</>:<>{modeBtn('password','Password')}{modeBtn('whatsapp','WhatsApp code')}{modeBtn('otp','Email code')}</>}
  </div>
  {mode==='password'?<form onSubmit={login}>
   <label htmlFor="login-email">Email ya WhatsApp number</label><input id="login-email" className="input" type="text" required autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="you@email.com ya +92 300 1234567" value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/>
   <LoginPasswordField value={form.password} onChange={password=>setForm({...form,password})}/>
   <button className="btn" style={{width:'100%',justifyContent:'center',marginTop:24,minHeight:48}} disabled={busy}>{busy?'Login ho raha hai…':'Login karein'}</button>
  </form>:mode==='whatsapp'&&step===1?<form onSubmit={requestWhatsApp}>
   <PhoneField id="login-phone" country={sug.country} setCountry={sug.setCountry} phone={phone} setPhone={setPhone}/>
   <button className="btn" style={{width:'100%',justifyContent:'center',marginTop:24,minHeight:48}} disabled={busy}>{busy?'Code bheja ja raha hai…':'WhatsApp par code bhejein'}</button>
  </form>:mode==='otp'&&step===1?<form onSubmit={requestOtp}>
   <label htmlFor="login-otp-email">Email</label><input id="login-otp-email" className="input" type="email" required autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="you@email.com" value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/>
   <button className="btn" style={{width:'100%',justifyContent:'center',marginTop:24,minHeight:48}} disabled={busy}>{busy?'Code bheja ja raha hai…':'Email par code bhejein'}</button>
  </form>:<form onSubmit={verifyOtp}>
   <p className="muted" style={{margin:'16px 0 0'}}>Agar code ja sakta hai, is par gaya hai: <strong>{mode==='whatsapp'?phone:form.email}</strong>{mode==='whatsapp'?' (WhatsApp)':''}</p>
   <label htmlFor="login-code">Login code</label><input id="login-code" className="input otp-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" title="6-digit code likhein" autoFocus required value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))} placeholder="000000"/>
   <p className="field-hint">{codeHint(mode==='whatsapp'?'whatsapp':'email')}</p>
   <button className="btn" style={{width:'100%',justifyContent:'center',marginTop:24,minHeight:48}} disabled={busy}>{busy?'Code check ho raha hai…':'Login karein'}</button>
   <button type="button" className="btn secondary" style={{width:'100%',justifyContent:'center',marginTop:8,minHeight:48}} disabled={busy||cd.left>0} onClick={resend}>{cd.left>0?`Wohi code dobara: ${fmtCountdown(cd.left)} baad`:'Wohi code dobara bhejein'}</button>
   <button type="button" className="btn secondary" style={{width:'100%',justifyContent:'center',marginTop:8,minHeight:48}} disabled={busy} onClick={()=>{setStep(1);setCode('');setErr('');setMsg('')}}>Doosra {mode==='whatsapp'?'number':'email'} likhein</button>
  </form>}
  <p className="muted" style={{textAlign:'center'}}><Link href="/forgot-password" style={{color:'#4d7c0f',fontWeight:700}}>Password bhool gaye?</Link></p>
  <p className="muted" style={{textAlign:'center'}}>Storvia par naye hain? <Link href={`/signup${intentQuery(intent)}`} style={{color:'#4d7c0f',fontWeight:700}}>Free month shuru karein</Link></p>
 </div></div>
}

export function OnboardingForm(){
 const router=useRouter();const [form,setForm]=useState({name:'',slug:'',category:'Clothing'});const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
 return <form onSubmit={async e=>{e.preventDefault();setBusy(true);setErr('');const{r,d}=await post('/api/stores',form);setBusy(false);if(r.ok)router.push(`/dashboard/${d.store.slug}`);else setErr(romanErr(d.error,'Store nahi bana. Dobara try karein.'))}}>
  {err&&<div className="error" role="alert">{err}</div>}
  <label htmlFor="store-name">Store name</label><input id="store-name" className="input" required autoComplete="organization" placeholder="MUZAMMIL Clothing" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/>
  <label htmlFor="store-slug">Store link (optional)</label><input id="store-slug" className="input" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-describedby="store-slug-hint" placeholder="muzammil-clothing" value={form.slug} onChange={e=>setForm({...form,slug:e.target.value})}/>
  <p className="field-hint" id="store-slug-hint">Leave empty to generate one from your store name.</p>
  <label htmlFor="store-category">Category</label><CustomSelect id="store-category" className="input" value={form.category} searchable searchPlaceholder="Search category…" onChange={e=>setForm({...form,category:e.target.value})}>
   {STORE_CATEGORY_OPTIONS.map(c=><option key={c.key} value={c.key} data-search={`${c.label} ${c.blurb}`}>{c.icon} {c.label} — {c.blurb}</option>)}
  </CustomSelect>
  <button className="btn" style={{width:'100%',justifyContent:'center',marginTop:24}} disabled={busy}>{busy?'Creating store...':'Create store'}</button>
 </form>
}

export function LogoutButton(){
 const router=useRouter();const {t}=useLocale();
 const [busy,setBusy]=useState(false);const [err,setErr]=useState('');
 /* A failed logout still pushed to /login: the seller read "logged
    out" while the session stayed alive on a shared device, and a
    double-tap sent two logouts. Only leave on a real logout. */
 return <span style={{display:'inline-flex',flexDirection:'column',gap:4,alignItems:'flex-start'}}>
  <button className="btn secondary small" disabled={busy} style={{minHeight:56}}
   onClick={async()=>{if(busy)return;setBusy(true);setErr('');
    const{r}=await post('/api/auth/logout',{});
    if(r.ok){router.push('/login');return;}
    setBusy(false);setErr('Logout nahi hua — aap abhi bhi logged in hain. Dobara try karein.');}}>
   {busy?'Logout ho raha hai…':t('logout')}</button>
  {err&&<span role="alert" style={{fontSize:13,color:'#b91c1c',fontWeight:650,maxWidth:240}}>{err}</span>}
 </span>
}
