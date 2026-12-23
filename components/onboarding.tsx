'use client';
import CustomSelect from './custom-select';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {THEME_PRESETS} from '@/lib/themes';
import {themeImage} from '@/lib/theme-images';
import {demoProductsForTheme} from '@/lib/theme-demo-products';
import {STORE_CATEGORIES,categoryByKey,onboardingSlug,onboardingChecklist,CURRENCIES} from '@/lib/onboarding';
import {toast} from './toast';
import {intentLabel,planName,type AuthIntent} from '@/lib/auth-intent';

/** Multi-step create-store wizard: 1) name/link/category (live slug check)
 *  2) theme + details  3) review & create  -> success checklist.
 *  Posts to POST /api/stores; all data is persisted server-side in SQLite. */

type SlugState={status:'idle'|'checking'|'available'|'taken'|'error';slug:string;suggestion?:string};

const DRAFT_KEY='storvia-onboarding-draft';
const DEFAULT_FORM={name:'',slug:'',category:'Clothing',themeKey:'minimal',description:'',phone:'',currency:'Rs',seedProducts:true};

export function OnboardingWizard({existingStores=0,intent={}}:{existingStores?:number;intent?:AuthIntent}){
 const router=useRouter();
 const [step,setStep]=useState(1);
 const [form,setForm]=useState({...DEFAULT_FORM,...(intent.theme?{themeKey:intent.theme}:{})});
 const [slugState,setSlugState]=useState<SlugState>({status:'idle',slug:''});
 const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
 const [created,setCreated]=useState<any>(null);
 const [restored,setRestored]=useState(false);
 const timer=useRef<any>(null);
 const slugReq=useRef(0);const stepBox=useRef<HTMLDivElement>(null);const firstStep=useRef(true);
 const skipFirstSave=useRef(true);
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
    currency:CURRENCIES.includes(f.currency)?f.currency:DEFAULT_FORM.currency,
    seedProducts:typeof f.seedProducts==='boolean'?f.seedProducts:true};
   if(intent.theme)next.themeKey=intent.theme; // CTA-chosen theme wins over an old draft
   if(JSON.stringify(next)===JSON.stringify({...DEFAULT_FORM,...(intent.theme?{themeKey:intent.theme}:{})}))return;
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
  setForm({...DEFAULT_FORM});setStep(1);setRestored(false);setErr('');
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

 useEffect(()=>{
  if(firstStep.current){firstStep.current=false;return}
  stepBox.current?.focus();
 },[step]);

 function pickCategory(key:string){
  const cat=categoryByKey(key);
  set(intent.theme?{category:key}:{category:key,themeKey:cat.suggestedTheme});
 }

 async function create(){
  if(busy||created)return; // double-tap / Enter re-entry must not create two stores
  setBusy(true);setErr('');
  try{
   const r=await fetch('/api/stores',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(form)});
   const d=await r.json().catch(()=>({}));
   if(r.status===401){setBusy(false);router.push('/login?next=/onboarding');return}
   if(r.ok&&d.store){setCreated(d.store);setRestored(false);
    try{sessionStorage.removeItem(DRAFT_KEY)}catch{}
    toast.success(`“${d.store.name}” is live at /s/${d.store.slug}`,{action:{label:'Open dashboard',href:`/dashboard/${d.store.slug}`}});}
   else{const m=d.error||'Could not create store. Please try again.';setErr(m);toast.error(m);}
  }catch{const m='Network error — your store was not created. Check your connection and try again.';setErr(m);toast.error(m);}
  setBusy(false);
 }

 if(created)return <div className="ob-success">
  <div className="ob-tick" aria-hidden="true">✓</div>
  <h2>{created.name} is live</h2>
  <p className="ob-hint"><Link href={`/s/${created.slug}`} target="_blank">/s/{created.slug}</Link></p>
  <div className="ob-next">
   {onboardingChecklist(created.slug).map((c,i)=>
    <Link key={i} href={c.href} target={c.href.startsWith('/s/')?'_blank':undefined}><span>{c.label}</span><span>→</span></Link>)}
  </div>
  {intent.plan&&intent.plan!=='free'&&<p className="ob-hint">{planName(intent.plan)} plan: 1 month free first, then request activation.</p>}
  <div className="ob-actions">
   <Link className="ob-ghost" href={`/s/${created.slug}`} target="_blank">View store</Link>
   {intent.plan&&intent.plan!=='free'
    ?<Link className="ob-ghost" href="/support">Request {planName(intent.plan)}</Link>:null}
   <Link className="ob-btn" href={`/dashboard/${created.slug}`}>Open dashboard</Link>
  </div>
 </div>;

 const step1Ok=form.name.trim().length>=2&&slugState.status!=='checking';
 const themeName=THEME_PRESETS.find(t=>t.key===form.themeKey)?.name;
 return <div ref={stepBox} tabIndex={-1}>
  <div className="ob-progress" aria-hidden="true"><i style={{width:`${step/3*100}%`}}/></div>
  <div className="ob-steps">{['Store','Theme','Launch'].map((l,i)=>
   <span key={l} className={step===i+1?'on':''} aria-current={step===i+1?'step':undefined}>{i+1} · {l}</span>)}</div>
  {intentLabel(intent)&&<p className="ob-hint" role="status">{intentLabel(intent)}</p>}
  {existingStores>0&&step===1&&<p className="ob-hint">You have {existingStores} store{existingStores>1?'s':''} — this adds another.</p>}
  {restored&&<p className="ob-hint" role="status">Draft restored. <button type="button" onClick={startFresh} style={{background:'none',border:'none',padding:0,cursor:'pointer',color:'#65a30d',fontWeight:800,textDecoration:'underline'}}>Start fresh</button></p>}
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
   <label id="ob-cat-label">What will you sell?</label>
   <div className="ob-grid" role="group" aria-labelledby="ob-cat-label">
    {STORE_CATEGORIES.map((c,i)=><button type="button" key={c.key} className="ob-pick" style={{animationDelay:`${i*50}ms`}}
      aria-pressed={form.category===c.key} onClick={()=>pickCategory(c.key)}>
      <b>{c.label}</b><span>{c.blurb}</span></button>)}
   </div>
   <div className="ob-actions"><button className="ob-btn" disabled={!step1Ok} onClick={()=>setStep(2)}>Continue →</button></div>
  </div>}

  {step===2&&<div className="ob-step" key="s2">
   <label id="ob-theme-label">Pick a theme</label>
   <div className="ob-grid" role="group" aria-labelledby="ob-theme-label">
    {THEME_PRESETS.map((t,i)=><button type="button" key={t.key} className="ob-pick ob-theme" style={{animationDelay:`${i*50}ms`}}
      aria-pressed={form.themeKey===t.key} onClick={()=>set({themeKey:t.key})}>
      <img src={themeImage(t.key).src} alt={t.name+' homepage preview'} loading="lazy"/>
      <b>{t.name}</b><span>{demoProductsForTheme(t.key).length} demo products included</span></button>)}
   </div>
   <label htmlFor="ob-desc">Short description</label>
   <textarea id="ob-desc" className="ob-input" rows={2} maxLength={300} placeholder="Quality products, honest prices." value={form.description} onChange={e=>set({description:e.target.value})}/>
   <div className="ob-row">
    <div><label htmlFor="ob-phone">Phone / WhatsApp</label>
     <input id="ob-phone" className="ob-input" maxLength={30} type="tel" inputMode="tel" autoComplete="tel" placeholder="03xx-xxxxxxx" value={form.phone} onChange={e=>set({phone:e.target.value})}/></div>
    <div><label htmlFor="ob-currency">Currency</label>
     <CustomSelect id="ob-currency" className="ob-input" value={form.currency} onChange={e=>set({currency:e.target.value})}>
      {CURRENCIES.map(c=><option key={c}>{c}</option>)}</CustomSelect></div>
   </div>
   <label className="ob-check"><input type="checkbox" checked={form.seedProducts} onChange={e=>set({seedProducts:e.target.checked})}/>
    Add {themeName} demo products</label>
   <div className="ob-actions">
    <button className="ob-ghost" onClick={()=>setStep(1)}>Back</button>
    <button className="ob-btn" onClick={()=>setStep(3)}>Review →</button>
   </div>
  </div>}

  {step===3&&<div className="ob-step" key="s3">
   <div className="ob-review">
    <p><strong>{form.name}</strong> · {form.category}</p>
    <p className="muted">/s/{slugState.status==='taken'&&slugState.suggestion?slugState.suggestion:slugState.slug||onboardingSlug(form.name,form.slug)}</p>
    <p className="muted">{themeName} theme · {form.currency}{form.phone?` · ${form.phone}`:''}</p>
    {form.description&&<p className="muted">{form.description}</p>}
    <p className="muted">{form.seedProducts?`${demoProductsForTheme(form.themeKey).length} ${themeName} demo products included.`:'Starts empty.'} Free for 1 month.{intent.plan&&intent.plan!=='free'?` ${planName(intent.plan)} requested after trial.`:''}</p>
   </div>
   <div className="ob-actions">
    <button className="ob-ghost" disabled={busy} onClick={()=>setStep(2)}>Back</button>
    <button className="ob-btn" disabled={busy||!step1Ok} onClick={create}>{busy?'Creating…':'Launch store 🚀'}</button>
   </div>
  </div>}
 </div>;
}
