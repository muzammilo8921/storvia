'use client';
import {PhoneInput,CurrencySelect,CountrySelect} from './country-select';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {THEME_PRESETS} from '@/lib/themes';
import {themeImage} from '@/lib/theme-images';
import {demoProductsForTheme} from '@/lib/theme-demo-products';
import {STORE_CATEGORIES,categoryByKey,onboardingSlug,onboardingChecklist,CURRENCIES} from '@/lib/onboarding';
import {toast} from './toast';
import {countryByCode} from '@/lib/countries';
import {intentLabel,planName,type AuthIntent} from '@/lib/auth-intent';
import {StoreLogoPicker} from './store-logo-picker';
import CustomSelect from './custom-select';

/** Multi-step create-store wizard: 1) name/link/category (live slug check)
 *  2) theme + details  3) review & create  -> success checklist.
 *  Posts to POST /api/stores; all data is persisted server-side in SQLite. */

type SlugState={status:'idle'|'checking'|'available'|'taken'|'error';slug:string;suggestion?:string};

const DRAFT_KEY='storvia-onboarding-draft';
const DEFAULT_FORM={name:'',slug:'',category:'Clothing',themeKey:'minimal',description:'',phone:'',country:'PK',currency:'PKR',seedProducts:false};

export function OnboardingWizard({existingStores=0,existingSlug='',intent={}}:{existingStores?:number;existingSlug?:string;intent?:AuthIntent}){
 const router=useRouter();
 const [step,setStep]=useState(1);
 const [form,setForm]=useState({...DEFAULT_FORM,...(intent.theme?{themeKey:intent.theme}:{})});
 const [slugState,setSlugState]=useState<SlugState>({status:'idle',slug:''});
 const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
 const [created,setCreated]=useState<any>(null);
 const [restored,setRestored]=useState(false);
 const [logo,setLogo]=useState<File|null>(null);const [logoPreview,setLogoPreview]=useState('');
 const timer=useRef<any>(null);
 const slugReq=useRef(0);const stepBox=useRef<HTMLDivElement>(null);const firstStep=useRef(true);
 const skipFirstSave=useRef(true);const currencyTouched=useRef(false);
 const set=(patch:Partial<typeof form>)=>setForm(f=>({...f,...patch}));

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
    if(r.ok)setSlugState({status:d.available?'available':'taken',slug:d.slug||candidate,suggestion:d.suggestion});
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
  setCreated({...store,logoUrl:extra.logoUrl||'',logoWarning:extra.logoWarning||'',trial:extra.trial||null});
  setRestored(false);
  try{sessionStorage.removeItem(DRAFT_KEY)}catch{}
  toast.success(`“${store.name}” is live at /s/${store.slug}`,{action:{label:'Open dashboard',href:`/dashboard/${store.slug}`}});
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
     const mine=(d.stores||[]).find((x:any)=>x.role==='owner');
     if(mine)return mine;}
   }catch{/* still offline: retry below */}
   if(i<2)await new Promise(res=>setTimeout(res,1500));
  }
  return null;
 }
 async function create(){
  if(busy||created)return; // double-tap / Enter re-entry must not create two stores
  setBusy(true);setErr('');
  const ctrl=new AbortController();
  const killer=setTimeout(()=>ctrl.abort(),90000);
  try{
   const fd=new FormData();fd.set('data',JSON.stringify(form));if(logo)fd.set('logo',logo);
   const r=await fetch('/api/stores',{method:'POST',body:fd,signal:ctrl.signal});
   const d=await r.json().catch(()=>({}));
   if(r.status===401){setBusy(false);router.push('/login?next=/onboarding');return}
   if(r.ok&&d.store)finish(d.store,d);
   else if(r.status>=500){
    const mine=await reconcile();
    if(mine)finish(mine,{logoWarning:logo?'Your store is live. If your logo is not in the store header, add it in Dashboard → Theme → Header.':''});
    else{const m=d.error||'Could not create store. Please try again.';setErr(m);toast.error(m);}
   }
   else{const m=d.error||'Could not create store. Please try again.';setErr(m);toast.error(m);}
  }catch{
   const mine=await reconcile();
   if(mine)finish(mine,{logoWarning:logo?'Your store is live. If your logo is not in the store header, add it in Dashboard → Theme → Header.':''});
   else{const m='Network error — your store was not created. Check your connection and try again.';setErr(m);toast.error(m);}
  }finally{clearTimeout(killer);}
  setBusy(false);
 }

 if(created)return <div className="ob-success">
  {created.logoUrl
   ?<div style={{margin:'0 auto 16px',width:120,height:84,borderRadius:20,display:'grid',placeItems:'center',background:'rgba(255,255,255,.95)',border:'1px solid #e9f3d2',padding:10,boxSizing:'border-box'}}><img src={created.logoUrl} alt={created.name+' logo'} style={{maxWidth:'100%',maxHeight:'100%',objectFit:'contain'}}/></div>
   :<div className="ob-tick" aria-hidden="true">✓</div>}
  {created.logoWarning&&<p className="ob-hint" role="alert" style={{color:'#b45309',fontWeight:700}}>{created.logoWarning}</p>}
  <h2>{created.name} is live</h2>
  <p className="ob-hint"><Link href={`/s/${created.slug}`} target="_blank" rel="noopener noreferrer">/s/{created.slug}</Link></p>
  {created.trial?.resumed&&<p className="ob-hint">{created.trial.daysLeft>0
    ?`Free month resumed — ${created.trial.daysLeft} ${created.trial.daysLeft===1?'day':'days'} left.`
    :'Your free month has ended — choose a plan in Settings → Billing.'}</p>}
  <div className="ob-review-grid ob-success-grid">
   <div className="ob-tile"><span>Category</span><b>{categoryByKey(form.category).icon} {categoryByKey(form.category).label}</b></div>
   <div className="ob-tile"><span>Theme</span><b>{THEME_PRESETS.find(t=>t.key===form.themeKey)?.name}</b></div>
   <div className="ob-tile"><span>Currency</span><b>{form.currency}</b></div>
   <div className="ob-tile"><span>Plan</span><b>1 month free</b></div>
  </div>
  <div className="ob-next">
   {onboardingChecklist(created.slug).map((c,i)=>
    <Link key={i} href={c.href} target={c.href.startsWith('/s/')?'_blank':undefined} rel={c.href.startsWith('/s/')?'noopener noreferrer':undefined}><span>{c.label}</span><span>→</span></Link>)}
  </div>
  {intent.plan&&intent.plan!=='free'&&<p className="ob-hint">{planName(intent.plan)} plan: 1 month free first, then buy it in Settings → Billing.</p>}
  <div className="ob-actions">
   <Link className="ob-ghost" href={`/s/${created.slug}`} target="_blank" rel="noopener noreferrer">View store</Link>
   {intent.plan&&intent.plan!=='free'
    ?<Link className="ob-ghost" href={`/dashboard/${created.slug}/settings/billing`}>Buy {planName(intent.plan)}</Link>:null}
   <Link className="ob-btn" href={`/dashboard/${created.slug}`}>Open dashboard</Link>
  </div>
 </div>;

 if(existingStores>0)return <div className="ob-success">
  <div className="ob-tick" aria-hidden="true">✓</div>
  <h2>Your store is already set up</h2>
  <p className="ob-hint">Each account can own one store, so no new store was created.</p>
  {intent.theme&&<p className="ob-hint" role="note" style={{color:'#92400e',fontWeight:700}}>
   Note: the {THEME_PRESETS.find(t=>t.key===intent.theme)?.name||'selected'} theme was <b>not</b> applied automatically — your current store look is unchanged.
   To use it: Dashboard → Theme → <b>Activate</b> it first, then <b>Customize</b> (Customize only works on the active theme).</p>}
  {intent.plan&&intent.plan!=='free'&&<p className="ob-hint" role="note">
   {planName(intent.plan)} plan was not bought here — check it in Settings → Billing when you are ready.</p>}
  <div className="ob-actions">
   {intent.theme&&existingSlug&&<Link className="ob-ghost" href={`/dashboard/${existingSlug}/theme`}>Open Theme page</Link>}
   {intent.plan&&intent.plan!=='free'&&existingSlug&&<Link className="ob-ghost" href={`/dashboard/${existingSlug}/settings/billing`}>Open Billing</Link>}
   <Link className="ob-btn" href={existingSlug?`/dashboard/${existingSlug}`:'/dashboard'}>Open dashboard</Link>
  </div>
 </div>;
 const step1Ok=form.name.trim().length>=2&&slugState.status!=='checking';
 const phoneDigits=form.phone.replace(/\D/g,'');
 const phoneOk=!form.phone||(phoneDigits.length>=7&&phoneDigits.length<=15);
 const themeName=THEME_PRESETS.find(t=>t.key===form.themeKey)?.name;
 return <div ref={stepBox} tabIndex={-1}>
  <div className="ob-progress" aria-hidden="true"><i style={{width:`${step/3*100}%`}}/></div>
  <div className="ob-steps">{['Store','Theme','Launch'].map((l,i)=>
   <span key={l} className={step===i+1?'on':''} aria-current={step===i+1?'step':undefined}>{i+1} · {l}</span>)}</div>
  {intentLabel(intent)&&<p className="ob-hint" role="status">{intentLabel(intent)}</p>}
  {restored&&<p className="ob-hint" role="status">Draft restored. <button type="button" onClick={startFresh} style={{background:'none',border:'none',padding:'0 6px',minHeight:44,cursor:'pointer',color:'#65a30d',fontWeight:800,textDecoration:'underline'}}>Start fresh</button></p>}
  {err&&<div className="ob-err" role="alert">{err}</div>}

  {step===1&&<div className="ob-step" key="s1">
   <label htmlFor="ob-name">Store name</label>
   <input id="ob-name" className="ob-input" required maxLength={80} autoComplete="organization" autoFocus placeholder="MUZAMMIL Clothing" value={form.name} onChange={e=>set({name:e.target.value})}/>
   <label htmlFor="ob-slug">Store link</label>
   <input id="ob-slug" className="ob-input" maxLength={60} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="muzammil-clothing" value={form.slug} onChange={e=>set({slug:e.target.value})}/>
   {slugState.slug&&<p className="ob-hint" aria-live="polite">
    {slugState.status==='checking'&&`Checking /s/${slugState.slug}…`}
    {slugState.status==='available'&&<span className="ob-ok">✓ /s/{slugState.slug} available</span>}
    {slugState.status==='taken'&&<span className="ob-warn">Taken — we’ll use /s/{slugState.suggestion}</span>}
    {slugState.status==='error'&&`/s/${slugState.slug}`}
   </p>}
   <StoreLogoPicker file={logo} onChange={setLogo} storeName={form.name}/>
   <label id="ob-cat-label" htmlFor="ob-category">What will you sell?</label>
   <CustomSelect id="ob-category" className="ob-input" value={form.category} searchable menuWidth={340}
    searchPlaceholder="Search category…" aria-labelledby="ob-cat-label"
    onChange={(e:any)=>pickCategory(e.target.value)}>
    {STORE_CATEGORIES.map(c=><option key={c.key} value={c.key} data-short={`${c.icon} ${c.label}`} data-search={`${c.label} ${c.key} ${c.blurb}`}>{c.icon} {c.label} — {c.blurb}</option>)}
   </CustomSelect>
   <p className="ob-hint">{categoryByKey(form.category).icon} {categoryByKey(form.category).blurb}</p>
   {!step1Ok&&<p className="ob-hint" role="status">{form.name.trim().length<2?'Store ka naam likhein (kam az kam 2 harf) — phir Continue chalega.':'Store link check ho raha hai — aik lamha rukain.'}</p>}
   <div className="ob-actions"><button className="ob-btn" disabled={!step1Ok} onClick={()=>setStep(2)}>Continue →</button></div>
  </div>}

  {step===2&&<div className="ob-step" key="s2">
   <label id="ob-theme-label">Pick a theme</label>
   <div className="ob-grid" role="group" aria-labelledby="ob-theme-label">
    {THEME_PRESETS.map((t,i)=><button type="button" key={t.key} className="ob-pick ob-theme" style={{animationDelay:`${i*50}ms`}}
      aria-pressed={form.themeKey===t.key} onClick={()=>set({themeKey:t.key})}>
      <img src={themeImage(t.key).src} alt={t.name+' homepage preview'} loading="lazy" decoding="async" width={themeImage(t.key).width} height={themeImage(t.key).height}/>
      <b>{t.name}</b><span>{demoProductsForTheme(t.key).length} starter products (optional)</span></button>)}
   </div>
   <label htmlFor="ob-desc">Short description <span style={{fontWeight:600}}>(optional — baad mein bhi likh saktay hain)</span></label>
   <textarea id="ob-desc" className="ob-input" rows={2} maxLength={300} placeholder="Quality products, honest prices." value={form.description} onChange={e=>set({description:e.target.value})}/>
   <div className="ob-row">
    <div><label htmlFor="ob-country">Store country</label>
     <CountrySelect id="ob-country" className="ob-input" value={form.country}
      onChange={code=>{const c=countryByCode(code);
       set({country:code,...(!currencyTouched.current&&c&&CURRENCIES.includes(c.currency)?{currency:c.currency}:{})});}}/></div>
    <div style={{flex:'1.5 1 220px'}}><label htmlFor="ob-phone">Phone / WhatsApp <span style={{fontWeight:600}}>(optional)</span></label>
     <PhoneInput id="ob-phone" className="ob-input" value={form.phone} defaultCountry={form.country} onChange={phone=>set({phone})}
      onCountryChange={c=>set({country:c.code,...(!currencyTouched.current&&CURRENCIES.includes(c.currency)?{currency:c.currency}:{})})}/></div>
    <div><label htmlFor="ob-currency">Currency</label>
     <CurrencySelect id="ob-currency" className="ob-input" value={form.currency} onChange={currency=>{currencyTouched.current=true;set({currency})}}/></div>
   </div>
   {!phoneOk&&<p className="ob-hint" role="alert" style={{color:'#b91c1c',fontWeight:700}}>Enter the full phone number with country code, or leave it empty.</p>}
   {form.phone&&phoneOk&&<p className="ob-hint" aria-live="polite">Customers will WhatsApp: <b>{form.phone}</b> — number theek hai? (Is this number correct?)</p>}
   <label className="ob-check"><input type="checkbox" checked={form.seedProducts} onChange={e=>set({seedProducts:e.target.checked})}/>
    Add {themeName} starter products</label>
   <div className="ob-actions">
    <button className="ob-ghost" onClick={()=>setStep(1)}>Back</button>
    <button className="ob-btn" disabled={!phoneOk} onClick={()=>setStep(3)}>Review →</button>
   </div>
  </div>}

  {step===3&&<div className="ob-step" key="s3">
   <div className="ob-review">
    <div className="ob-review-hero">
     <img className="ob-review-theme" src={themeImage(form.themeKey).src} alt={themeName+' theme preview'} decoding="async" width={themeImage(form.themeKey).width} height={themeImage(form.themeKey).height}/>
     <div className="ob-review-shade" aria-hidden="true"/>
     <div className="ob-review-id">
      {logoPreview
       ?<img className="ob-review-logo" src={logoPreview} alt="Store logo preview"/>
       :<span className="ob-review-logo ob-review-initial" aria-hidden="true">{(form.name.trim()[0]||'S').toUpperCase()}</span>}
      <div className="ob-review-name">
       <strong>{form.name}</strong>
       <span className="ob-review-link">storvia · /s/{slugState.status==='taken'&&slugState.suggestion?slugState.suggestion:slugState.slug||onboardingSlug(form.name,form.slug)}</span>
      </div>
      <span className="ob-review-chip">{categoryByKey(form.category).icon} {categoryByKey(form.category).label}</span>
     </div>
    </div>
    {form.description&&<p className="ob-review-desc">“{form.description}”</p>}
    <div className="ob-review-grid">
     <div className="ob-tile" style={{animationDelay:'60ms'}}><span>Theme</span><b>{themeName}</b></div>
     <div className="ob-tile" style={{animationDelay:'120ms'}}><span>Country</span><b>{countryByCode(form.country)?.name||form.country}</b></div>
     <div className="ob-tile" style={{animationDelay:'150ms'}}><span>Currency</span><b>{form.currency}</b></div>
     <div className="ob-tile" style={{animationDelay:'180ms'}}><span>Phone / WhatsApp</span><b>{form.phone||'Add later'}</b></div>
     <div className="ob-tile" style={{animationDelay:'240ms'}}><span>Products</span><b>{form.seedProducts?`${demoProductsForTheme(form.themeKey).length} starter products`:'Starts empty'}</b></div>
    </div>
    <div className="ob-review-plan">
     <span className="ob-review-plan-badge">Free</span>
     <div><b>1 month free</b><span>Everything included.{intent.plan&&intent.plan!=='free'?` Buy ${planName(intent.plan)} in Settings → Billing after your trial.`:''}</span></div>
     <span className="ob-review-plan-check" aria-hidden="true">✓</span>
    </div>
   </div>
   <div className="ob-review" style={{marginTop:14}}>
    <b>Launch checklist</b>
    <div style={{display:'grid',gap:6,marginTop:8,fontSize:14}}>
     <span>{form.name.trim().length>=2?'✓':'⚠'} Store name &amp; link</span>
     <span>✓ Theme picked — <b>Customize</b> = change its look later (Theme page)</span>
     <span>{form.phone?'✓ Phone / WhatsApp added':'○ Phone not added — add it so COD customers can reach you'}</span>
     <span>○ Next after launch: add products (start as Draft, then <b>Publish</b>), set payment + delivery</span>
     <span>○ <b>Activate</b> = make a theme/product live · <b>Save</b> = keep changes only · <b>Publish</b> = shoppers can buy</span>
    </div>
    <p className="ob-hint" role="note" style={{color:'#92400e',fontWeight:700}}>Billing: 1 month free, no card now. After that you must buy a plan in Settings → Billing or the store pauses — your data is kept, nothing is charged automatically.</p>
   </div>
   <div className="ob-actions">
    <button className="ob-ghost" disabled={busy} onClick={()=>setStep(2)}>Back</button>
    <button className="ob-btn" disabled={busy||!step1Ok} onClick={create}>{busy?'Creating…':'Launch store 🚀'}</button>
   </div>
  </div>}
 </div>;
}
