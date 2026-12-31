'use client';
import {PhoneInput,CurrencySelect,CountrySelect} from './country-select';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {THEME_PRESETS} from '@/lib/themes';
import {themeImage} from '@/lib/theme-images';
import {demoProductsForTheme} from '@/lib/theme-demo-products';
import {STORE_CATEGORIES,categoryByKey,onboardingSlug,onboardingChecklist,CURRENCIES} from '@/lib/onboarding';
import {useUnsavedGuard} from './use-unsaved-guard';
import {countryByCode} from '@/lib/countries';
import {intentLabel,planName,type AuthIntent} from '@/lib/auth-intent';
import {StoreLogoPicker} from './store-logo-picker';
import CustomSelect from './custom-select';

/** Multi-step create-store wizard: 1) name/link/category (live slug check)
 *  2) theme + details  3) review & create  -> success checklist.
 *  Posts to POST /api/stores; all data is persisted server-side in SQLite. */

// Roman display names; lib category keys/labels stay as-is (API/store data).
const CAT_ROMAN:Record<string,[string,string]>={Clothing:['Kapray aur fashion','Kapray, jootay aur fashion ki cheezein'],Electronics:['Electronics','Gadgets, audio aur accessories'],Beauty:['Beauty','Skincare, makeup aur khushboo'],Food:['Khana peena','Snacks, grocery aur gourmet'],Home:['Ghar ka saaman','Sajawat, furniture aur ghar ki cheezein'],Sports:['Sports','Fitness, outdoor aur gear'],General:['Aam store','Har tarah ki cheezein']};
const catRoman=(k:string)=>CAT_ROMAN[k]||[categoryByKey(k).label,categoryByKey(k).blurb];
type SlugState={status:'idle'|'checking'|'available'|'taken'|'error';slug:string;suggestion?:string};

const DRAFT_KEY='storvia-onboarding-draft';
const DEFAULT_FORM={name:'',slug:'',category:'Clothing',themeKey:'minimal',description:'',phone:'',country:'PK',currency:'PKR',seedProducts:false};

export function OnboardingWizard({existingStores:rawExisting=0,existingSlug:rawExistingSlug='',intent:rawIntent={}}:{existingStores?:number;existingSlug?:string;intent?:AuthIntent}){
 const router=useRouter();
 // Corrupt props: existingStores:'1'/NaN hid or showed the wizard wrongly,
 // a ghost intent theme left Theme tiles blank and seeded an unknown
 // themeKey the server would reject (next75b probe).
 const existingStores=typeof rawExisting==='number'&&Number.isFinite(rawExisting)?Math.max(0,Math.floor(rawExisting)):0;
 const existingSlug=typeof rawExistingSlug==='string'?rawExistingSlug:'';
 const intent:AuthIntent={...(rawIntent&&typeof rawIntent==='object'?rawIntent:{}),
  theme:THEME_PRESETS.some(t=>t.key===(rawIntent as any)?.theme)?(rawIntent as any).theme:undefined};
 const [step,setStep]=useState(1);
 const [form,setForm]=useState({...DEFAULT_FORM,...(intent.theme?{themeKey:intent.theme}:{})});
 const [slugState,setSlugState]=useState<SlugState>({status:'idle',slug:''});
 const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
 const [created,setCreated]=useState<any>(null);
 const [restored,setRestored]=useState(false);
 const [logo,setLogo]=useState<File|null>(null);const [logoPreview,setLogoPreview]=useState('');
 const timer=useRef<any>(null);
 const slugReq=useRef(0);const busyRef=useRef(false);const stepBox=useRef<HTMLDivElement>(null);const firstStep=useRef(true);
 const skipFirstSave=useRef(true);const currencyTouched=useRef(false);
 const set=(patch:Partial<typeof form>)=>setForm(f=>({...f,...patch}));
 // Typed text survives in the session draft, but a picked logo file cannot:
 // leaving used to drop it silently. Guard only that real loss.
 useUnsavedGuard(!!logo&&!created&&!busy,'picked logo (typed details are kept in the draft, the logo file is not)');

 // Draft survives reload / login redirect (sessionStorage: this tab only,
 // cleared on success). Restored values are re-validated against the same
 // limits/options the server enforces, so a stale draft can never submit
 // something POST /api/stores would reject.
 useEffect(()=>{
  try{
   const raw=sessionStorage.getItem(DRAFT_KEY);if(!raw)return;
   const d=JSON.parse(raw);const f=d?.form;if(!f||typeof f!=='object')return;
   const str=(v:any,max:number)=>typeof v==='string'?v.slice(0,max):'';
   const next={...DEFAULT_FORM,
    name:str(f.name,80),slug:str(f.slug,60),description:str(f.description,300),phone:str(f.phone,30),
    category:STORE_CATEGORIES.some(c=>c.key===f.category)?f.category:DEFAULT_FORM.category,
    themeKey:THEME_PRESETS.some(t=>t.key===f.themeKey)?f.themeKey:DEFAULT_FORM.themeKey,
    country:countryByCode(f.country)?.code||DEFAULT_FORM.country,
    currency:CURRENCIES.includes(f.currency)?f.currency:DEFAULT_FORM.currency,
    seedProducts:typeof f.seedProducts==='boolean'?f.seedProducts:false};
   if(intent.theme)next.themeKey=intent.theme; // CTA-chosen theme wins over an old draft
   if(JSON.stringify(next)===JSON.stringify({...DEFAULT_FORM,...(intent.theme?{themeKey:intent.theme}:{})}))return;
   if(next.currency!==DEFAULT_FORM.currency)currencyTouched.current=true; // restored choice wins over phone-country sync
   setForm(next);
   setStep(next.name.trim().length>=2&&[2,3].includes(d.step)?d.step:1);
   setRestored(true);
  }catch{/* corrupt/blocked storage: start fresh */}
 },[]);
 useEffect(()=>{
  if(skipFirstSave.current){skipFirstSave.current=false;return} // don't overwrite a draft before restore lands
  try{sessionStorage.setItem(DRAFT_KEY,JSON.stringify({form,step}))}
  catch{/* storage unavailable: wizard still works without a draft */}
 },[form,step]);
 function startFresh(){
  try{sessionStorage.removeItem(DRAFT_KEY)}catch{}
  setForm({...DEFAULT_FORM});setStep(1);setRestored(false);setErr('');setLogo(null);
  currencyTouched.current=false;setSlugState({status:'idle',slug:''});
 }

 // Live slug availability (debounced) against the real database.
 useEffect(()=>{
  const candidate=form.name.trim()?onboardingSlug(form.name,form.slug):'';
  if(!candidate){setSlugState({status:'idle',slug:''});return}
  setSlugState({status:'checking',slug:candidate});
  clearTimeout(timer.current);
  const req=++slugReq.current;
  timer.current=setTimeout(async()=>{
   try{
    const r=await fetch(`/api/stores/check-slug?slug=${encodeURIComponent(candidate)}`);
    if(req!==slugReq.current)return; // stale response for an older name/link
    if(r.status===401){router.push('/login?next=/onboarding');return}
    const d=await r.json().catch(()=>({}));
    if(req!==slugReq.current)return;
    // ok:'false' / available:'false' (truthy) promised a taken link.
    // Echo naming another slug promised that ghost address as
    // available (next78): the checked slug must be the candidate,
    // and a suggestion must be a real, different slug.
    if(r.ok&&(d.ok===undefined||d.ok===true)&&typeof d.available==='boolean'
     &&d.slug===candidate)
     setSlugState({status:d.available===true?'available':'taken',
      slug:candidate,
      suggestion:typeof d.suggestion==='string'&&d.suggestion!==candidate
       &&/^[a-z0-9]+(-[a-z0-9]+)*$/.test(d.suggestion)&&d.suggestion.length>=3
       ?d.suggestion:undefined});
    else setSlugState({status:'error',slug:candidate});
   }catch{if(req===slugReq.current)setSlugState({status:'error',slug:candidate})}
  },400);
  return ()=>clearTimeout(timer.current);
 },[form.name,form.slug,router]);

 useEffect(()=>{if(!logo){setLogoPreview('');return}const u=URL.createObjectURL(logo);setLogoPreview(u);return ()=>URL.revokeObjectURL(u)},[logo]);
 useEffect(()=>{
  if(firstStep.current){firstStep.current=false;return}
  stepBox.current?.focus();
 },[step]);

 function pickCategory(key:string){
  const cat=categoryByKey(key);
  set(intent.theme?{category:key}:{category:key,themeKey:cat.suggestedTheme});
 }

 function finish(store:any,extra:any={}){
  setCreated({...store,logoUrl:typeof extra.logoUrl==='string'&&(/^(https:\/\/|\/(?!\/))/.test(extra.logoUrl))?extra.logoUrl:'',logoWarning:typeof extra.logoWarning==='string'?extra.logoWarning:'',
   // trial.daysLeft object/string printed as fact / crashed the success screen.
   trial:extra.trial&&typeof extra.trial==='object'?{resumed:extra.trial.resumed===true,
    daysLeft:typeof extra.trial.daysLeft==='number'&&Number.isFinite(extra.trial.daysLeft)?Math.max(0,Math.floor(extra.trial.daysLeft)):0}:null});
  setRestored(false);
  try{sessionStorage.removeItem(DRAFT_KEY)}catch{}
  // No success toast: the success screen below already says it once and
  // holds the one Dashboard door.
 }
 // The create request can succeed server-side while its response is lost
 // (network drop / timeout): before telling the seller it failed, check
 // whether their store now exists. The wizard only runs for accounts with
 // no store, so any owned store found here is the one just created.
 async function reconcile():Promise<any|null>{
  for(let i=0;i<3;i++){
   try{
    const r=await fetch('/api/stores');
    if(r.ok){const d=await r.json().catch(()=>({}));
     const base=onboardingSlug(form.name,form.slug);
     const mine=(d.ok===undefined||d.ok===true?Array.isArray(d.stores)?d.stores:[]:[])
      .find((x:any)=>x&&x.role==='owner'&&typeof x.slug==='string'
       &&(x.slug===base||new RegExp('^'+base+'-[0-9]+$').test(x.slug))
       &&x.name===form.name.trim());
     if(mine)return mine;}
   }catch{/* still offline: retry below */}
   if(i<2)await new Promise(res=>setTimeout(res,1500));
  }
  return null;
 }
 function romanCreateError(raw:any):string{
  const s=String(raw||'');
  if(/slug|taken|already exists/i.test(s))return 'Yeh store link pehle se kisi ke paas hai — naam ya link thoda badal kar dobara koshish karein.';
  if(/logo|image|file/i.test(s))return 'Logo wali file nahi chali — PNG/JPG/WebP, 5 MB tak ki image lagayein, ya logo chhor kar aagay barhein.';
  if(/name/i.test(s))return 'Store ka naam theek likhein (kam az kam 2 harf) aur dobara koshish karein.';
  if(/phone/i.test(s))return 'Phone number theek likhein — mulk ke code ke saath, jaisay +92 3xx xxxxxxx.';
  if(/already|one store|limit/i.test(s))return 'Is account par pehle se aik store hai — har account ki aik hi store hoti hai.';
  return 'Store abhi nahi bani. Thodi dair baad dobara koshish karein — likha hua yahin hai, dobara likhne ki zaroorat nahi.';
 }
 async function create(){
  if(busyRef.current||created)return; // busy state is stale same-tick: double-tap created two stores
  busyRef.current=true;setBusy(true);setErr('');
  const ctrl=new AbortController();
  const killer=setTimeout(()=>ctrl.abort(),90000);
  try{
   const fd=new FormData();fd.set('data',JSON.stringify(form));if(logo)fd.set('logo',logo);
   const r=await fetch('/api/stores',{method:'POST',body:fd,signal:ctrl.signal});
   const d=await r.json().catch(()=>({}));
   if(r.status===401){busyRef.current=false;setBusy(false);router.push('/login?next=/onboarding');return}
   // Ghost store echo showed another store as "live ho gayi" and
   // cleared the draft (next78): name must be the typed name, slug
   // the typed/derived address (name-derived may be suffixed).
   const base=onboardingSlug(form.name,form.slug);
   const slugOk=d.store&&(form.slug.trim()?d.store.slug===base
    :d.store.slug===base||new RegExp('^'+base+'-[0-9]+$').test(String(d.store.slug||'')));
   if(r.ok&&d.ok===true&&d.store&&slugOk&&d.store.name===form.name.trim())finish(d.store,d);
   else if(r.ok&&d.ok===true){setErr('Store ban gayi ya nahi, ye tay nahi hua — likha hua yahin hai. Dobara launch na karein, pehle Dashboard khol kar check karein.');}
   else if(r.status>=500){
    const mine=await reconcile();
    if(mine)finish(mine,{logoWarning:logo?'Store live hai. Agar logo header mein nazar na aaye to Dashboard → Theme → Header se laga lein.':''});
    else{setErr(romanCreateError(d.error));}
   }
   else{setErr(romanCreateError(d.error));}
  }catch{
   const mine=await reconcile();
   if(mine)finish(mine,{logoWarning:logo?'Store live hai. Agar logo header mein nazar na aaye to Dashboard → Theme → Header se laga lein.':''});
   else setErr('Internet ka masla hai — store nahi bani. Connection check karke dobara koshish karein; likha hua yahin hai.');
  }finally{clearTimeout(killer);}
  busyRef.current=false;setBusy(false);
 }

 if(created)return <div className="ob-success">
  {created.logoUrl
   ?<div style={{margin:'0 auto 16px',width:120,height:84,borderRadius:20,display:'grid',placeItems:'center',background:'rgba(255,255,255,.95)',border:'1px solid #e9f3d2',padding:10,boxSizing:'border-box'}}><img src={created.logoUrl} alt={created.name+' logo'} style={{maxWidth:'100%',maxHeight:'100%',objectFit:'contain'}}/></div>
   :<div className="ob-tick" aria-hidden="true">✓</div>}
  {created.logoWarning&&<p className="ob-hint" role="alert" style={{color:'#b45309',fontWeight:700}}>{created.logoWarning}</p>}
  <h2>{created.name} live ho gayi hai 🎉</h2>
  <p className="ob-hint"><Link href={`/s/${created.slug}`} target="_blank" rel="noopener noreferrer" style={{display:'inline-flex',alignItems:'center',minHeight:44,padding:'0 8px'}}>/s/{created.slug}</Link></p>
  {created.trial?.resumed&&<p className="ob-hint">{created.trial.daysLeft>0
    ?`Muft mahina wapas shuru ho gaya hai — ${created.trial.daysLeft} din baqi hain.`
    :'Muft mahina khatam ho gaya hai — Settings → Billing mein plan chunein.'}</p>}
  <div className="ob-review-grid ob-success-grid">
   <div className="ob-tile"><span>Category</span><b>{categoryByKey(form.category).icon} {catRoman(form.category)[0]}</b></div>
   <div className="ob-tile"><span>Theme</span><b>{THEME_PRESETS.find(t=>t.key===form.themeKey)?.name}</b></div>
   <div className="ob-tile"><span>Currency</span><b>{form.currency}</b></div>
   <div className="ob-tile"><span>Plan</span><b>Pehla mahina muft</b></div>
  </div>
  <div className="ob-next">
   {onboardingChecklist(created.slug).map((c,i)=>
    <Link key={i} href={c.href} target={c.href.startsWith('/s/')?'_blank':undefined} rel={c.href.startsWith('/s/')?'noopener noreferrer':undefined}><span>{c.label}</span><span>→</span></Link>)}
  </div>
  {intent.plan&&intent.plan!=='free'&&<p className="ob-hint">{planName(intent.plan)} plan: pehla mahina muft, phir Settings → Billing se khareedein.</p>}
  <div className="ob-actions">
   <Link className="ob-ghost" href={`/s/${created.slug}`} target="_blank" rel="noopener noreferrer">Store dekhein</Link>
   {intent.plan&&intent.plan!=='free'
    ?<Link className="ob-ghost" href={`/dashboard/${created.slug}/settings/billing`}>{planName(intent.plan)} khareedein</Link>:null}
   <Link className="ob-btn" href={`/dashboard/${created.slug}`}>Dashboard kholein</Link>
  </div>
 </div>;

 if(existingStores>0)return <div className="ob-success">
  <div className="ob-tick" aria-hidden="true">✓</div>
  <h2>Aap ki store pehle se bani hui hai</h2>
  <p className="ob-hint">Har account ki aik hi store hoti hai, is liye nayi store nahi banayi gayi.</p>
  {intent.theme&&<p className="ob-hint" role="note" style={{color:'#92400e',fontWeight:700}}>
   Note: {THEME_PRESETS.find(t=>t.key===intent.theme)?.name||'chuna hua'} theme khud-ba-khud <b>nahi</b> laga — aap ki store ki shakal waisi ki waisi hai.
   Lagana hai to: Dashboard → Theme → pehle <b>Activate</b> karein, phir <b>Customize</b> (Customize sirf active theme par chalta hai).</p>}
  {intent.plan&&intent.plan!=='free'&&<p className="ob-hint" role="note">
   {planName(intent.plan)} plan yahan nahi khareeda gaya — jab tayyar hon, Settings → Billing mein dekh lein.</p>}
  <div className="ob-actions">
   {intent.theme&&existingSlug&&<Link className="ob-ghost" href={`/dashboard/${existingSlug}/theme`}>Theme wala page kholein</Link>}
   {intent.plan&&intent.plan!=='free'&&existingSlug&&<Link className="ob-ghost" href={`/dashboard/${existingSlug}/settings/billing`}>Billing kholein</Link>}
   <Link className="ob-btn" href={existingSlug?`/dashboard/${existingSlug}`:'/dashboard'}>Dashboard kholein</Link>
  </div>
 </div>;
 // Taken with no suggestion: Aagay used to promise a blank "/s/ milega"
 // address and launch into a link the seller never saw. Hold step 1
 // until the name/link changes (a suggestion means the server suffixes).
 const slugBlocked=slugState.status==='taken'&&!slugState.suggestion;
 const step1Ok=form.name.trim().length>=2&&slugState.status!=='checking'&&!slugBlocked;
 const phoneDigits=form.phone.replace(/\D/g,'');
 const phoneOk=!form.phone||(phoneDigits.length>=7&&phoneDigits.length<=15);
 const themeName=THEME_PRESETS.find(t=>t.key===form.themeKey)?.name;
 return <div ref={stepBox} tabIndex={-1}>
  <div className="ob-progress" aria-hidden="true"><i style={{width:`${step/3*100}%`}}/></div>
  <div className="ob-steps">{['Store','Theme','Launch karein'].map((l,i)=>
   <span key={l} className={step===i+1?'on':''} aria-current={step===i+1?'step':undefined}>{i+1} · {l}</span>)}</div>
  {intentLabel(intent)&&<p className="ob-hint" role="status">{intentLabel(intent)}</p>}
  {restored&&<p className="ob-hint" role="status">Pehle likha hua wapas mil gaya hai. <button type="button" onClick={startFresh} style={{background:'none',border:'none',padding:'0 6px',minHeight:52,cursor:'pointer',color:'#65a30d',fontWeight:800,textDecoration:'underline'}}>Naye siray se shuru karein</button></p>}

  {step===1&&<div className="ob-step" key="s1">
   <label htmlFor="ob-name">Store ka naam</label>
   <input id="ob-name" className="ob-input" required maxLength={80} autoComplete="organization" autoFocus placeholder="MUZAMMIL Clothing" value={form.name}
    aria-invalid={form.name.length>0&&form.name.trim().length<2} aria-describedby="ob-name-hint" onChange={e=>set({name:e.target.value})}/>
   {form.name.length>0&&form.name.trim().length<2&&<p id="ob-name-hint" className="ob-hint" role="alert" style={{color:'#b91c1c',fontWeight:700}}>Naam kam az kam 2 harf ka likhein.</p>}
   <label htmlFor="ob-slug">Store ka link <span style={{fontWeight:600}}>(customers yehi kholein ge — angrezi harf aur - chalega)</span></label>
   <input id="ob-slug" className="ob-input" maxLength={60} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="muzammil-clothing" value={form.slug} onChange={e=>set({slug:e.target.value})}/>
   {slugState.slug&&<p className="ob-hint" aria-live="polite">
    {slugState.status==='checking'&&`/s/${slugState.slug} check ho raha hai…`}
    {slugState.status==='available'&&<span className="ob-ok">✓ /s/{slugState.slug} mil sakta hai</span>}
    {slugState.status==='taken'&&(slugState.suggestion
      ?<span className="ob-warn">Yeh link pehle se liya hua hai — aap ko /s/{slugState.suggestion} milega</span>
      :<span className="ob-warn">Yeh link pehle se liya hua hai — naam ya link thoda badal lein, naya link yahin check ho jayega.</span>)}
    {slugState.status==='error'&&<span className="ob-warn">/s/{slugState.slug} — link abhi check nahi ho saka, launch par dobara check hoga.</span>}
   </p>}
   <StoreLogoPicker file={logo} onChange={setLogo} storeName={form.name}/>
   <label id="ob-cat-label" htmlFor="ob-category">Aap kya bechein ge?</label>
   <CustomSelect id="ob-category" className="ob-input" value={form.category} searchable menuWidth={340}
    searchPlaceholder="Category talash karein…" aria-labelledby="ob-cat-label"
    onChange={(e:any)=>pickCategory(e.target.value)}>
    {STORE_CATEGORIES.map(c=><option key={c.key} value={c.key} data-short={`${c.icon} ${catRoman(c.key)[0]}`} data-search={`${c.label} ${c.key} ${c.blurb} ${catRoman(c.key)[0]} ${catRoman(c.key)[1]}`}>{c.icon} {catRoman(c.key)[0]} — {catRoman(c.key)[1]}</option>)}
   </CustomSelect>
   <p className="ob-hint">{categoryByKey(form.category).icon} {catRoman(form.category)[1]}</p>
   {!step1Ok&&<p className="ob-hint" role="status">{form.name.trim().length<2?'Store ka naam likhein (kam az kam 2 harf) — phir Aagay wala button chalega.':slugBlocked?'Link badal lein — yeh wala pehle se liya hua hai, is liye Aagay wala button band hai.':'Store link check ho raha hai — aik lamha rukain.'}</p>}
   <div className="ob-actions"><button className="ob-btn" disabled={!step1Ok} onClick={()=>setStep(2)}>Aagay barhein →</button></div>
  </div>}

  {step===2&&<div className="ob-step" key="s2">
   <label id="ob-theme-label">Theme chunein <span style={{fontWeight:600}}>(store ki shakal — baad mein bhi badal sakte hain)</span></label>
   <div className="ob-grid" role="group" aria-labelledby="ob-theme-label">
    {THEME_PRESETS.map((t,i)=><button type="button" key={t.key} className="ob-pick ob-theme" style={{animationDelay:`${i*50}ms`}}
      aria-pressed={form.themeKey===t.key} onClick={()=>set({themeKey:t.key})}>
      <img src={themeImage(t.key).src} alt={t.name+' theme ki jhalak'} loading="lazy" decoding="async" width={themeImage(t.key).width} height={themeImage(t.key).height}/>
      <b>{t.name}</b><span>{demoProductsForTheme(t.key).length} starter products (lazmi nahi)</span></button>)}
   </div>
   <label htmlFor="ob-desc">Mukhtasar tafseel <span style={{fontWeight:600}}>(lazmi nahi — baad mein bhi likh sakte hain)</span></label>
   <textarea id="ob-desc" className="ob-input" rows={2} maxLength={300} placeholder="Achi quality, munasib qeemat — ghar baithe order karein." value={form.description} onChange={e=>set({description:e.target.value})}/>
   <div className="ob-row">
    <div><label htmlFor="ob-country">Store ka mulk</label>
     <CountrySelect id="ob-country" className="ob-input" value={form.country}
      onChange={code=>{const c=countryByCode(code);
       set({country:code,...(!currencyTouched.current&&c&&CURRENCIES.includes(c.currency)?{currency:c.currency}:{})});}}/></div>
    <div style={{flex:'1.5 1 220px'}}><label htmlFor="ob-phone">Phone / WhatsApp <span style={{fontWeight:600}}>(lazmi nahi, lekin COD customers isi par rabta karein ge)</span></label>
     <PhoneInput id="ob-phone" className="ob-input" value={form.phone} defaultCountry={form.country} onChange={phone=>set({phone})}
      onCountryChange={c=>set({country:c.code,...(!currencyTouched.current&&CURRENCIES.includes(c.currency)?{currency:c.currency}:{})})}/></div>
    <div><label htmlFor="ob-currency">Currency (qeemat kis mein dikhegi)</label>
     <CurrencySelect id="ob-currency" className="ob-input" value={form.currency} onChange={currency=>{currencyTouched.current=true;set({currency})}}/></div>
   </div>
   {!phoneOk&&<p id="ob-phone-err" className="ob-hint" role="alert" style={{color:'#b91c1c',fontWeight:700}}>Poora phone number mulk ke code ke saath likhein (jaisay +92 3xx xxxxxxx), ya khaali chhor dein.</p>}
   {form.phone&&phoneOk&&<p className="ob-hint" aria-live="polite">Customers is number par WhatsApp karein ge: <b>{form.phone}</b> — number theek hai?</p>}
   <label className="ob-check"><input type="checkbox" checked={form.seedProducts} onChange={e=>set({seedProducts:e.target.checked})}/>
    {themeName} ke starter products bhi laga dein (baad mein badal sakte hain)</label>
   <div className="ob-actions">
    <button className="ob-ghost" onClick={()=>setStep(1)}>Wapas</button>
    <button className="ob-btn" disabled={!phoneOk} onClick={()=>setStep(3)}>Aakhri jhalak dekhein →</button>
   </div>
  </div>}

  {step===3&&<div className="ob-step" key="s3">
   <div className="ob-review">
    <div className="ob-review-hero">
     <img className="ob-review-theme" src={themeImage(form.themeKey).src} alt={themeName+' theme ki jhalak'} decoding="async" width={themeImage(form.themeKey).width} height={themeImage(form.themeKey).height}/>
     <div className="ob-review-shade" aria-hidden="true"/>
     <div className="ob-review-id">
      {logoPreview
       ?<img className="ob-review-logo" src={logoPreview} alt="Store ke logo ki jhalak"/>
       :<span className="ob-review-logo ob-review-initial" aria-hidden="true">{(form.name.trim()[0]||'S').toUpperCase()}</span>}
      <div className="ob-review-name">
       <strong>{form.name}</strong>
       <span className="ob-review-link">storvia · /s/{slugState.status==='taken'&&slugState.suggestion?slugState.suggestion:slugState.slug||onboardingSlug(form.name,form.slug)}</span>
      </div>
      <span className="ob-review-chip">{categoryByKey(form.category).icon} {catRoman(form.category)[0]}</span>
     </div>
    </div>
    {form.description&&<p className="ob-review-desc">“{form.description}”</p>}
    <div className="ob-review-grid">
     <div className="ob-tile" style={{animationDelay:'60ms'}}><span>Theme</span><b>{themeName}</b></div>
     <div className="ob-tile" style={{animationDelay:'120ms'}}><span>Mulk</span><b>{countryByCode(form.country)?.name||form.country}</b></div>
     <div className="ob-tile" style={{animationDelay:'150ms'}}><span>Currency</span><b>{form.currency}</b></div>
     <div className="ob-tile" style={{animationDelay:'180ms'}}><span>Phone / WhatsApp</span><b>{form.phone||'Baad mein lagayein ge'}</b></div>
     <div className="ob-tile" style={{animationDelay:'240ms'}}><span>Products</span><b>{form.seedProducts?`${demoProductsForTheme(form.themeKey).length} starter products lagein ge`:'Khaali shuru hogi'}</b></div>
    </div>
    <div className="ob-review-plan">
     <span className="ob-review-plan-badge">Muft</span>
     <div><b>Pehla mahina muft</b><span>Sab features shamil hain, card abhi nahi chahiye.{intent.plan&&intent.plan!=='free'?` Muft mahine ke baad ${planName(intent.plan)} Settings → Billing se khareedein.`:''}</span></div>
     <span className="ob-review-plan-check" aria-hidden="true">✓</span>
    </div>
   </div>
   <div className="ob-review" style={{marginTop:14}}>
    <b>Launch se pehle ki list</b>
    <div style={{display:'grid',gap:6,marginTop:8,fontSize:16}}>
     <span>{form.name.trim().length>=2?'✓':'⚠'} Store ka naam aur link</span>
     <span>✓ Theme chun liya — <b>Customize</b> matlab baad mein us ki shakal badalna (Theme page se)</span>
     <span>{form.phone?'✓ Phone / WhatsApp lag gaya':'○ Phone nahi lagaya — laga lein taake COD customers aap se rabta kar sakein'}</span>
     <span>○ Launch ke baad: products lagayein (pehle Draft, phir <b>Publish</b>), payment aur delivery set karein</span>
     <span>○ <b>Activate</b> = theme/product live karna · <b>Save</b> = sirf tabdeeli mehfooz karna · <b>Publish</b> = customers khareed sakte hain</span>
    </div>
    <p className="ob-hint" role="note" style={{color:'#92400e',fontWeight:700}}>Billing: pehla mahina muft, abhi card nahi chahiye. Us ke baad Settings → Billing se plan khareedna hoga warna store ruk jayegi — data mehfooz rahega, khud-ba-khud kuch charge nahi hoga.</p>
   </div>
   {err&&<div className="ob-err" role="alert">{err}</div>}
   <div className="ob-actions">
    <button className="ob-ghost" disabled={busy} onClick={()=>{setErr('');setStep(2)}}>Wapas</button>
    <button className="ob-btn" disabled={busy||!step1Ok} onClick={create}>{busy?'Store ban rahi hai… rukain':'Store launch karein 🚀'}</button>
   </div>
  </div>}
 </div>;
}
