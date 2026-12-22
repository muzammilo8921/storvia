'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {THEME_PRESETS} from '@/lib/themes';
import {STORE_CATEGORIES,categoryByKey,onboardingSlug,onboardingChecklist,CURRENCIES} from '@/lib/onboarding';
import {toast} from './toast';

/** Multi-step create-store wizard: 1) name/link/category (live slug check)
 *  2) theme + details  3) review & create  -> success checklist.
 *  Posts to POST /api/stores; all data is persisted server-side in SQLite. */

type SlugState={status:'idle'|'checking'|'available'|'taken'|'error';slug:string;suggestion?:string};

const DRAFT_KEY='storvia-onboarding-draft';
const DEFAULT_FORM={name:'',slug:'',category:'Clothing',themeKey:'minimal',description:'',phone:'',currency:'Rs',seedProducts:true};

export function OnboardingWizard({existingStores=0}:{existingStores?:number}){
 const router=useRouter();
 const [step,setStep]=useState(1);
 const [form,setForm]=useState({...DEFAULT_FORM});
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
   if(JSON.stringify(next)===JSON.stringify(DEFAULT_FORM))return;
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
  set({category:key,themeKey:cat.suggestedTheme});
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

 if(created)return <div>
  <div className="success" role="status">Your store is live on the free plan.</div>
  <h2 style={{margin:'14px 0 4px'}}>{created.name}</h2>
  <p className="muted">Store link: <Link href={`/s/${created.slug}`} target="_blank">/s/{created.slug}</Link> · Plan: {created.plan||'free'} (owner can upgrade it later)</p>
  <h3>Next steps</h3>
  <ol style={{lineHeight:2,paddingLeft:20}}>
   {onboardingChecklist(created.slug).map((c,i)=><li key={i}><Link href={c.href} target={c.href.startsWith('/s/')?'_blank':undefined}>{c.label}</Link></li>)}
  </ol>
  <div className="row" style={{marginTop:18}}>
   <Link className="btn" href={`/dashboard/${created.slug}`}>Open dashboard</Link>
   <Link className="btn secondary" href={`/s/${created.slug}`} target="_blank">View store</Link>
  </div>
 </div>;

 const cat=categoryByKey(form.category);
 const step1Ok=form.name.trim().length>=2&&slugState.status!=='checking';
 return <div ref={stepBox} tabIndex={-1}>
  <div className="row" style={{gap:8,margin:'14px 0'}}>
   {['Store','Look & details','Review'].map((label,i)=>
    <span key={label} className="pill" aria-current={step===i+1?'step':undefined} style={{opacity:step===i+1?1:.45,fontWeight:step===i+1?700:400}}>{i+1}. {label}</span>)}
  </div>
  {existingStores>0&&step===1&&<p className="muted">You already have {existingStores} store{existingStores>1?'s':''} — this creates another one.</p>}
  {restored&&<p className="muted" role="status">Draft restored — pick up where you left off. <button type="button" onClick={startFresh} style={{background:'none',border:'none',padding:0,cursor:'pointer',color:'#65a30d',fontWeight:600,textDecoration:'underline'}}>Start fresh</button></p>}
  {err&&<div className="error" role="alert">{err}</div>}

  {step===1&&<div>
   <label htmlFor="ob-name">Store name</label>
   <input id="ob-name" className="input" required maxLength={80} autoComplete="organization" placeholder="MUZAMMIL Clothing" value={form.name} onChange={e=>set({name:e.target.value})}/>
   {form.name.trim().length===1&&<p className="muted" style={{marginTop:6}}>Store name needs at least 2 characters.</p>}
   <label htmlFor="ob-slug">Store link (optional)</label>
   <input id="ob-slug" className="input" maxLength={60} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="muzammil-clothing" value={form.slug} onChange={e=>set({slug:e.target.value})}/>
   {slugState.slug&&<p className="muted" aria-live="polite" style={{marginTop:6}}>
    {slugState.status==='checking'&&`Checking /s/${slugState.slug}…`}
    {slugState.status==='available'&&<span style={{color:'#15803d',fontWeight:600}}>✓ /s/{slugState.slug} is available</span>}
    {slugState.status==='taken'&&<span style={{color:'#b45309',fontWeight:600}}>/s/{slugState.slug} is taken — we will use /s/{slugState.suggestion} instead, or edit the link above.</span>}
    {slugState.status==='error'&&`/s/${slugState.slug}`}
   </p>}
   <label id="ob-cat-label">What will you sell?</label>
   <div role="group" aria-labelledby="ob-cat-label" style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(150px,1fr))',gap:10}}>
    {STORE_CATEGORIES.map(c=><button type="button" key={c.key} aria-pressed={form.category===c.key} onClick={()=>pickCategory(c.key)}
      style={{textAlign:'left',padding:14,borderRadius:14,cursor:'pointer',background:'rgba(255,255,255,.65)',backdropFilter:'blur(8px)',transition:'border-color .2s,box-shadow .2s',
       border:form.category===c.key?'2px solid #65a30d':'1px solid #e5e7eb',boxShadow:form.category===c.key?'0 0 0 3px rgba(163,230,53,.35)':'none'}}>
      <strong>{c.label}</strong><br/><span className="muted" style={{fontSize:13}}>{c.blurb}</span>
     </button>)}
   </div>
   <button className="btn" style={{width:'100%',justifyContent:'center',marginTop:22}} disabled={!step1Ok} onClick={()=>setStep(2)}>Continue</button>
  </div>}

  {step===2&&<div>
   <label id="ob-theme-label">Pick a theme (changeable later)</label>
   <div role="group" aria-labelledby="ob-theme-label" style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(150px,1fr))',gap:10}}>
    {THEME_PRESETS.map(t=><button type="button" key={t.key} aria-pressed={form.themeKey===t.key} onClick={()=>set({themeKey:t.key})}
      style={{textAlign:'left',padding:12,borderRadius:14,cursor:'pointer',background:t.theme.background,color:t.theme.text,transition:'border-color .2s,box-shadow .2s',
       border:form.themeKey===t.key?'2px solid #65a30d':'1px solid #e5e7eb',boxShadow:form.themeKey===t.key?'0 0 0 3px rgba(163,230,53,.35)':'none',fontFamily:t.theme.font}}>
      {t.theme.heroImage&&<img src={t.theme.heroImage} alt={t.name+' theme preview'} loading="lazy" style={{width:'100%',height:76,objectFit:'cover',borderRadius:10,marginBottom:8,display:'block'}}/>}<span style={{display:'inline-block',width:22,height:22,borderRadius:'50%',background:t.theme.accent,verticalAlign:'middle',marginRight:8}}/>
      <strong>{t.name}</strong><br/><span style={{fontSize:13,opacity:.75}}>{t.desc}</span>
     </button>)}
   </div>
   <label htmlFor="ob-desc">Short description (shown on your storefront)</label>
   <textarea id="ob-desc" className="input" rows={2} maxLength={300} placeholder="Quality products, honest prices, fast delivery." value={form.description} onChange={e=>set({description:e.target.value})}/>
   <p className="muted" aria-hidden="true" style={{textAlign:'right',fontSize:12,marginTop:4}}>{form.description.length}/300</p>
   <div className="row" style={{alignItems:'flex-start'}}>
    <div style={{flex:2,minWidth:200}}><label htmlFor="ob-phone">Phone / WhatsApp (optional)</label>
     <input id="ob-phone" className="input" maxLength={30} type="tel" inputMode="tel" autoComplete="tel" placeholder="03xx-xxxxxxx" value={form.phone} onChange={e=>set({phone:e.target.value})}/></div>
    <div style={{flex:1,minWidth:110}}><label htmlFor="ob-currency">Currency</label>
     <select id="ob-currency" className="input" value={form.currency} onChange={e=>set({currency:e.target.value})}>
      {CURRENCIES.map(c=><option key={c}>{c}</option>)}
     </select></div>
   </div>
   <label style={{display:'flex',gap:10,alignItems:'center',marginTop:16,fontWeight:500}}>
    <input type="checkbox" checked={form.seedProducts} onChange={e=>set({seedProducts:e.target.checked})}/>
    Add {cat.products.length} starter {cat.label.toLowerCase()} products I can edit later
   </label>
   <div className="row" style={{marginTop:22}}>
    <button className="btn secondary" onClick={()=>setStep(1)}>Back</button>
    <button className="btn" style={{flex:1,justifyContent:'center'}} onClick={()=>setStep(3)}>Review</button>
   </div>
  </div>}

  {step===3&&<div>
   <div className="card" style={{background:'rgba(255,255,255,.65)',backdropFilter:'blur(10px)'}}>
    <p style={{margin:'4px 0'}}><strong>{form.name}</strong> · {form.category}</p>
    <p className="muted" style={{margin:'4px 0'}}>Link: /s/{slugState.status==='taken'&&slugState.suggestion?slugState.suggestion:slugState.slug||onboardingSlug(form.name,form.slug)}</p>
    <p className="muted" style={{margin:'4px 0'}}>Theme: {THEME_PRESETS.find(t=>t.key===form.themeKey)?.name} · Currency: {form.currency}{form.phone?` · Phone: ${form.phone}`:''}</p>
    {form.description&&<p className="muted" style={{margin:'4px 0'}}>{form.description}</p>}
    <p className="muted" style={{margin:'4px 0'}}>{form.seedProducts?`Includes ${cat.products.length} starter products, a ${cat.collection} collection, About/Shipping/Returns pages and a WELCOME10 discount.`:'Starts empty — add your own products from the dashboard.'}</p>
    <p className="muted" style={{margin:'4px 0'}}>Plan: <strong>Free</strong> — the platform owner can assign Growth/Pro later from the owner panel.</p>
   </div>
   <div className="row" style={{marginTop:22}}>
    <button className="btn secondary" disabled={busy} onClick={()=>setStep(2)}>Back</button>
    <button className="btn" style={{flex:1,justifyContent:'center'}} disabled={busy||!step1Ok} onClick={create}>
     {busy?'Creating your store…':'Create store'}</button>
   </div>
  </div>}
 </div>;
}
