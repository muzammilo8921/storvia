'use client';
import CustomSelect from './custom-select';
import {timedFetch,isTimeoutErr} from '@/lib/timed-fetch';
import {useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import type {OwnerTheme} from '@/lib/owner-themes';
import {themeImage} from '@/lib/theme-images';
import {THEME_PRESETS} from '@/lib/themes';
import {parseColor} from '@/lib/theme-editor';
import {matchSearch,digitsOnly,pasteTrimmed} from '@/lib/text-fold';
import {toast} from './toast';
import {useConfirm} from './modal-drawer';

export type OwnerThemeStore = {id:string;name:string;slug:string;plan:string;status:string;ownerEmail:string;preset:string};
const FONTS=['Inter, system-ui, sans-serif',"'Segoe UI', sans-serif",'Georgia, serif','Verdana, sans-serif',"'Trebuchet MS', sans-serif",'Arial, sans-serif'];
const isHex=(v:any)=>!!parseColor(String(v||''));
const lum=(h:string)=>{const c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2]};
const contrast=(a:string,b:string)=>{if(!isHex(a)||!isHex(b))return 0;const[x,y]=[lum(a),lum(b)].sort((m,n)=>n-m);return (x+.05)/(y+.05)};
/* Wrong-type name/desc/usage crashed owner themes ERROR 500
   (next44 probe). Only text/numbers survive. */
const txt=(v:any,fb='')=>typeof v==='string'?v
 :typeof v==='number'&&Number.isFinite(v)?String(v):fb;
const blank={name:'',desc:'',theme:{primary:'#111827',accent:'#6d28d9',background:'#ffffff',text:'#111827',font:FONTS[0],headerStyle:'classic',cardStyle:'soft',radius:18}};

const SAMPLE=[{img:'/products/classic-t-shirt.webp',name:'Classic Tee',price:'Rs 1,499'},
 {img:'/products/leather-wallet.webp',name:'Leather Wallet',price:'Rs 2,299'},
 {img:'/products/smart-watch.webp',name:'Smart Watch',price:'Rs 8,999'},
 {img:'/products/wireless-headphones.webp',name:'Headphones',price:'Rs 6,499'}];
/* Studio room-set sample (home goods, not the generic tech sample). */
const STUDIO_SAMPLE=[{img:'/products/cotton-throw-blanket.webp',name:'Cotton Throw',price:'Rs 2,999'},
 {img:'/products/led-table-lamp.webp',name:'Table Lamp',price:'Rs 3,499'},
 {img:'/products/ceramic-vase-set.webp',name:'Ceramic Vases',price:'Rs 2,499'}];
function Preview({t}:{t:OwnerTheme['theme']}){
  const preset=(t as any).preset;
  /* Distinct layout preview per preset (header/hero/grid geometry),
     not a lone hero photo: centered arch (elegant), stacked huge type
     (bold/zero), search + dense deals (market), dark noir (luxe)... */
  const centered=['elegant','luxe','rose'].includes(preset);
  const stacked=['bold','zero'].includes(preset)||centered;
  const cols=preset==='market'?4:preset==='bold'?2:['elegant','zero'].includes(preset)?3:3;
  const dark=t.headerStyle==='dark';
  /* CTA text dark on light accents (Bold yellow, Pulse lime, Luxe gold):
     white on #ffd400 was near-invisible in the owner preview. */
  const lumA=(hex:string)=>{const m=/^#([0-9a-f]{6})$/i.exec(String(hex||''));if(!m)return 0;const n=parseInt(m[1],16);return (0.299*(n>>16)+0.587*((n>>8)&255)+0.114*(n&255))/255};
  const ctaBg=preset==='studio'?'#0058a3':t.accent;
  const ctaFg=lumA(ctaBg)>0.6?'#111111':'#ffffff';
  return <div data-preset={preset||'custom'} style={{background:t.background,color:t.text,fontFamily:t.font,borderRadius:14,overflow:'hidden',border:'1px solid rgba(15,23,42,.12)'}}>
    <div style={{background:dark?t.primary:'transparent',color:dark?'#fff':t.text,padding:'10px 14px',display:'flex',justifyContent:t.headerStyle==='centered'?'center':'space-between',fontWeight:800,fontSize:14}}>
      <span>◆ My Store</span>{preset==='market'&&<span style={{flex:1,minWidth:0,background:'#fff',color:'#64748b',borderRadius:8,padding:'6px 10px',fontSize:12,fontWeight:500,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>Search products…</span>}{t.headerStyle!=='centered'&&preset!=='market'&&<span style={{fontWeight:500,fontSize:12,opacity:.75,whiteSpace:'nowrap'}}>Home · Shop · Cart</span>}
    </div>
    <div style={{padding:'14px',textAlign:centered?'center':'left'}}>
      {preset&&<img src={themeImage(preset).src} alt="" loading="lazy" style={{width:stacked?'min(420px,100%)':'100%',height:stacked?170:150,objectFit:'cover',display:'block',margin:centered?'0 auto 12px':'0 0 12px',borderRadius:preset==='elegant'?'150px 150px 6px 6px':preset==='rose'?'50%':preset==='fresh'?'44% 56% 20px 20px/36% 44% 20px 20px':Math.min(Number.isFinite(Number(t.radius))?Number(t.radius):14,20),border:preset==='luxe'?'1px solid #d4af37':preset==='bold'?'3px solid #111':'1px solid rgba(15,23,42,.12)',boxShadow:preset==='bold'?'7px 7px 0 #ffd400':preset==='zero'?'0 0 28px rgba(163,230,53,.4)':undefined}}/>}
      <div style={{fontSize:stacked?28:19,fontWeight:preset==='elegant'||preset==='luxe'?500:900,letterSpacing:preset==='luxe'?.14*10:-.4,textTransform:['bold','zero','luxe'].includes(preset)?'uppercase':'none',fontStyle:preset==='elegant'?'italic':'normal',color:preset==='studio'?'#111111':undefined}}>{preset==='market'?'Big deals, every day':preset==='bold'?'RUN LOUD.':preset==='zero'?'FEEL THE PULSE':preset==='studio'?'Rooms that work':'New season collection'}</div>
      {/* Roman platform defaults, as shoppers see them (hero-section):
          the preview invented English sub + "Shop now" no store shows. */}
      <div style={{fontSize:12.5,opacity:.72,margin:'4px 0 10px'}}>Achhi cheezein, sahi qeematein, tez delivery.</div>
      <span style={{background:ctaBg,color:ctaFg,padding:'7px 14px',borderRadius:preset==='studio'?999:(Number.isFinite(Number(t.radius))?Number(t.radius):14),fontSize:12.5,fontWeight:700,display:'inline-block'}}>Abhi shopping karein</span>
      <div style={{display:'grid',gridTemplateColumns:`repeat(${cols},minmax(0,1fr))`,gap:8,marginTop:12}}>
        {(preset==='studio'?STUDIO_SAMPLE:SAMPLE).slice(0,cols).map((p,i)=><div key={p.name} style={{border:'1px solid rgba(15,23,42,.10)',borderRadius:preset==='studio'?4:t.cardStyle==='sharp'?4:t.cardStyle==='round'?20:12,padding:8,minWidth:0,gridColumn:preset==='studio'&&i===0?'span 2':undefined,background:preset==='studio'?'#fff':undefined}}>
          <img src={p.img} alt="" loading="lazy" style={{width:'100%',height:preset==='studio'&&i===0?92:64,objectFit:'cover',display:'block',borderRadius:preset==='studio'?2:8}}/>
          <div style={{fontSize:11,fontWeight:700,marginTop:6,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{p.name}</div>
          {/* Studio: yellow price tag, as on the real storefront. */}
          {preset==='studio'
            ?<span style={{display:'inline-block',marginTop:3,background:'#ffdb00',color:'#111',fontSize:11,fontWeight:900,padding:'2px 8px',borderRadius:2,boxShadow:'2px 2px 0 #111'}}>{p.price}</span>
            :<div style={{fontSize:11,color:t.accent,fontWeight:800}}>{p.price}</div>}
        </div>)}
      </div>
    </div>
  </div>;
}

export function OwnerThemes({initialThemes,stores,totalStores:totalStoresRaw,customised:customisedRaw}:{initialThemes:OwnerTheme[];stores:OwnerThemeStore[];totalStores:number;customised:number}){
  const router=useRouter();
  /* NaN/-2 store counts rendered literally (next45 probe). */
  /* totalStores:true printed "1" (Number(true)). */
  /* 1e21 stores printed "1e+21" as fact (next71 probe) — cap
     like owner plan counts (next59/60). */
  const countOrDash=(v:any)=>typeof v!=='boolean'&&v!=null&&v!==''&&Number.isFinite(Number(v))&&Number(v)>=0?String(Math.min(Math.round(Number(v)),10000000)):'—';
  const totalStores=countOrDash(totalStoresRaw),customised=countOrDash(customisedRaw);
  const confirmRaw=useConfirm();
  /* busy is set only after a confirm, so a double-tap on Reset/
     Delete/Cancel queued two dialogs; confirming both ran it
     twice (seller themes/editor already guard this). */
  const confirmingRef=useRef(false);
  /* busy is state: a same-tick double-tap on Duplicate/Activate/
     Enable (no confirm dialog) ran act() twice before the buttons
     disabled — two duplicate themes from one double-tap. */
  const actingRef=useRef(false);
  const confirm=async(opts:any)=>{if(confirmingRef.current)return false;
   confirmingRef.current=true;
   try{return await confirmRaw(opts)}finally{confirmingRef.current=false}};
  /* A null theme/store entry crashed the page on t.key/x.preset
     (next43 probe, ERROR 500). Drop non-object entries. */
  /* String flags ("false") are truthy: TWO Active themes and
     TWO Customize buttons, "Default: Minimal", "-3 stores",
     "v-1" (next45 probe). Only real booleans count, counts
     clamp at 0, first entry per key wins. */
  const cleanThemes=(v:any)=>{const seen=new Set<string>();let seenDefault=false;
   /* A second theme keyed " Studio " rendered beside Studio as an
      enabled copy with its own Activate (next50 probe) — dedupe
      trimmed/lowercased like seller presets (next49). */
   return Array.isArray(v)?v.filter((t:any)=>t&&typeof t==='object'&&typeof t.key==='string'&&t.key.trim()&&t.theme&&typeof t.theme==='object'&&!Array.isArray(t.theme)
    &&!seen.has(t.key.trim().toLowerCase())&&!!seen.add(t.key.trim().toLowerCase()))
   .map((t:any)=>{/* Two real isDefault:true rows showed TWO
       Active themes and TWO Customize buttons (next46 probe) —
       Customize is Live/Active only, exactly one. First wins.
       Wrong-type theme fields (primary:{...}, font:{...}) reached
       styles/inputs raw; only sane values survive. */
    const yes=(x:any)=>x===true||x===1||(typeof x==='string'&&['true','1'].includes(x.trim().toLowerCase()));
    const isDef=yes(t.isDefault)&&!seenDefault; /* " TRUE "/'1' read Disabled/not-default (next50) */
    if(isDef)seenDefault=true;
    const th=t.theme;const hex=(x:any,fb:string)=>isHex(x)?x:fb;
    return {...t,key:t.key.trim(),name:txt(t.name).trim()?txt(t.name).trim().slice(0,80):t.key.trim(),desc:txt(t.desc).trim().slice(0,200), /* 300-char name printed whole (next72) */
    enabled:yes(t.enabled),
    isDefault:isDef,
    builtin:yes(t.builtin),
    usage:typeof t.usage!=='boolean'&&Number.isFinite(Number(t.usage))?Math.min(10000000,Math.max(0,Math.round(Number(t.usage)))):0,
    version:typeof t.version!=='boolean'&&Number.isFinite(Number(t.version))?Math.min(100000,Math.max(1,Math.round(Number(t.version)))):1,
    theme:{...th,primary:hex(th.primary,'#111827'),accent:hex(th.accent,'#0058a3'),
     background:hex(th.background,'#ffffff'),text:hex(th.text,'#111111'),
     font:txt(th.font).trim()?txt(th.font):FONTS[0],
     headerStyle:txt(th.headerStyle).trim().toLowerCase()||'classic',cardStyle:txt(th.cardStyle).trim().toLowerCase()||'soft',
     radius:typeof th.radius!=='boolean'&&Number.isFinite(Number(th.radius))?Math.min(Math.max(Number(th.radius),0),40):14,
     preset:typeof th.preset==='string'&&th.preset.trim()?th.preset.trim().toLowerCase():undefined}};}) :[];};
  /* preset " Studio "/"STUDIO" never matched the theme key, so
     "Used by" vanished though stores use it; blank names all read
     "Store" (next54 probe). Normalise preset, fall back to slug. */
  const cleanStores=Array.isArray(stores)?stores.filter((x:any)=>x&&typeof x==='object')
   .map((x:any)=>({...x,name:txt(x.name).trim()||txt(x.slug).trim()||'Store',
    preset:txt(x.preset).trim().toLowerCase()})):[];
  const [themes,setThemes]=useState(()=>cleanThemes(initialThemes));
  const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [busy,setBusy]=useState('');
  const [editing,setEditing]=useState<string|null>(null); // key, 'new', or null
  const [form,setForm]=useState<any>(blank);
  const [assignStore,setAssignStore]=useState<Record<string,string>>({});
  const [pw,setPw]=useState('');const [showPw,setShowPw]=useState(false);const [capsOn,setCapsOn]=useState(false);
  const [q,setQ]=useState('');const [selected,setSelected]=useState<string>('');const [filter,setFilter]=useState<'all'|'enabled'|'custom'|'default'|'used'>('all');
  const editorRef=useRef<HTMLDivElement>(null);const nameRef=useRef<HTMLInputElement>(null);const pwRef=useRef<HTMLInputElement>(null);
  const searchRef=useRef<HTMLInputElement>(null);
  /* Snapshot of the form as opened + which button opened it: Cancel,
     + New and Customize used to throw unsaved edits away silently,
     and closing the editor dropped keyboard focus to <body>. */
  const formSnapRef=useRef('');const openerRef=useRef('');
  const formDirty=!!editing&&JSON.stringify(form)!==formSnapRef.current;
  const focusOpener=()=>setTimeout(()=>{
    const label=openerRef.current;if(!label)return;
    const btns=[...document.querySelectorAll<HTMLButtonElement>('button')];
    (btns.find(b=>b.getAttribute('aria-label')===label&&b.getBoundingClientRect().width>0)
     ||btns.find(b=>b.innerText.trim()===label&&b.getBoundingClientRect().width>0)
     /* Renaming the Active theme in the editor changes the
        Customize aria-label, so the opener label no longer exists
        after Save and focus fell to <body>. Any visible Customize
        (there is one theme it can belong to) is the way back. */
     ||btns.find(b=>b.getAttribute('aria-label')?.startsWith('Customize ')
       &&b.getBoundingClientRect().width>0))?.focus();
  },50);
  const closeEditor=()=>{setEditing(null);focusOpener();};
  // The editor sits above the grid, so Edit on a card far down the page opened
  // it off-screen and looked like nothing happened. Bring it into view and
  // focus the name field (instant jump when reduced motion is preferred).
  useEffect(()=>{
    if(!editing)return;
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    editorRef.current?.scrollIntoView({behavior:reduced?'auto':'smooth',block:'start'});
    nameRef.current?.focus({preventScroll:true});
  },[editing]);

  async function act(action:string,payload:any={},label=action){
    if(actingRef.current)return;actingRef.current=true;
    try{await actInner(action,payload,label);}finally{actingRef.current=false;}
  }
  async function actInner(action:string,payload:any={},label=action){
    const sensitive=['delete','setDefault','reset','toggle','update'].includes(action);
    /* Password BEFORE the discard confirm below: Activate with
       unsaved edits and no password first threw the edits away,
       then failed on the missing password — nothing activated,
       edits gone. */
    if(sensitive&&!pw){setMsg('');setErr('Enter your password to confirm — we took you to the field.');
     toast.error('Enter your password to confirm — we took you to the field.');
     pwRef.current?.scrollIntoView({behavior:'smooth',block:'center'});
     setTimeout(()=>pwRef.current?.focus({preventScroll:true}),350);return;}
    /* Activate (or Reset/Delete/Disable of the theme being edited)
       while the editor holds unsaved edits: the editor stayed open
       headed "the Active theme" after another theme became Active,
       and Save then edited the old theme believing it was Live. */
    if(formDirty&&(action==='setDefault'
      ||(['reset','delete','toggle'].includes(action)&&payload.key===editing))){
      if(!await confirm({title:'Discard unsaved theme edits?',
        description:'The editor has changes that were not saved. This action closes the editor and throws them away.',
        confirmLabel:'Discard edits',cancelLabel:'Keep editing',danger:true}))return;
      closeEditor();
    }
    setBusy(label);setMsg('');setErr('');
    try{
      const r=await timedFetch('/api/owner/themes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...payload,...(sensitive?{password:pw}:{})})});
      const d=await r.json().catch(()=>({}));
      /* ok:"false" is truthy: Duplicate read as done under an
         invented 300-char server message (next62 probe). Real
         boolean ok only, error capped, success in our own words. */
      if(!r.ok||d?.ok!==true)throw Object.assign(new Error(txt(d?.error).trim().slice(0,200)||'Request failed.'),{status:r.status});
      /* Ok with no theme list read "Saved." over a stale catalog —
         the next Activate/Delete could act on a gone theme. */
      /* Empty/all-invalid list wiped the catalog to "0 of 0 shown"
         under a "Duplicated." banner (next47 probe) — the catalog
         always has built-ins, so that is a failed refresh. */
      const cleaned=Array.isArray(d.themes)?cleanThemes(d.themes):[];
      /* A list with NO Active theme wiped Customize to 0 under
         "Duplicated."; a Duplicate returning the same list read
         "Duplicated." with no copy; Activate whose returned list
         still defaults another theme read as done (next48 probes).
         Verify the effect in the returned list, else stale warning
         and keep the old catalog + open editor. */
      const freshKey=(action==='duplicate'||action==='create')
       ?cleaned.find(t=>!themes.some(x=>x.key===t.key))?.key:undefined;
      /* Activate echo defaulting a DISABLED theme read "now the
         default" with Customize on it (next66 probe); update echo
         name right but desc/colours stale read "Saved." and closed
         the editor (next54 name guard, one layer deeper). */
      const upd=action==='update'?cleaned.find(t=>t.key===payload.key):null;
      const srcTheme=action==='duplicate'?themes.find(t=>t.key===payload.key):null;
      const inp=payload.input||{};const inTh=inp.theme||{};
      /* Duplicate echo flipping the default to another theme read
         "Duplicated as…" with Customize moved (next67 probe);
         next66 only checked the default on Activate. The default
         must stay enabled, and only Activate may move it. */
      const prevDefault=themes.find(t=>t.isDefault)?.key;
      /* Echo list quietly dropping/adding a theme (toggle/reset/
         Activate returning a catalog missing one theme) replaced
         the catalog under a success banner — the key set may only
         change by the one theme this action adds or deletes. */
      const oldKeys=new Set(themes.map(t=>t.key));
      const newKeys=cleaned.map(t=>t.key);
      const keySetOk=action==='delete'
       ?cleaned.length===themes.length-1
        &&newKeys.every(k=>oldKeys.has(k)&&k!==payload.key)
       :(action==='duplicate'||action==='create')
       ?cleaned.length===themes.length+1
        &&[...oldKeys].every(k=>newKeys.includes(k))
       :cleaned.length===themes.length
        &&newKeys.every(k=>oldKeys.has(k));
      /* Toggle echo disabling Minimal correctly but also renaming
         + disabling Bold replaced the catalog under "Theme
         disabled" (next74 probe) — themes this action did not
         touch must come back unchanged (name/desc/enabled/
         built-in/design/preset; only Activate may move default,
         only the target may change on update/reset/toggle). */
      const othersOk=cleaned.every(t=>{
       if(freshKey&&t.key===freshKey)return true;
       const prev=themes.find(x=>x.key===t.key);if(!prev)return false;
       const isTarget=t.key===payload.key;
       if(isTarget&&['update','reset'].includes(action))return true;
       return t.name===prev.name&&t.desc===prev.desc
        &&t.builtin===prev.builtin
        &&(t.enabled===prev.enabled||(isTarget&&action==='toggle'))
        &&(t.isDefault===prev.isDefault||action==='setDefault')
        &&['primary','accent','background','text','font','headerStyle','cardStyle','preset','heroImage']
          .every(k=>String((t.theme as any)[k]??'')===String((prev.theme as any)[k]??''))
        /* Usage/version/hero flips on an untouched theme read
           "Theme disabled" with Bold at 5000 stores (next75
           probe; next74 compared name/design only). */
        &&t.usage===prev.usage&&t.version===prev.version
        &&Number(t.theme.radius)===Number(prev.theme.radius);});
      /* List perfect but action:"delete" + status:"pending" +
         pending:true on a Duplicate read "Duplicated as…" and
         the copy appeared (next83 probe) — present top-level
         action/state must be this action, finished. */
      /* List perfect but error + success:false + deleted read
         "Duplicated as…" and the copy appeared (next84). */
      const aliasBad=(typeof d?.error==='string'&&!!d.error.trim())
       ||d?.success===false||d?.failed===true||d?.deleted===true
       ||(d?.action!=null&&(typeof d.action!=='string'
         ||d.action.trim()!==action))
       ||(d?.pending!=null&&d.pending!==false)
       ||(d?.confirming!=null&&d.confirming!==false)
       ||(d?.status!=null&&(typeof d.status!=='string'
         ||['pending','confirming','failed','cancelled','canceled',
          'expired','disputed','refunded'].includes(d.status.trim().toLowerCase())));
      const verified=!aliasBad&&cleaned.length>0&&keySetOk&&othersOk&&cleaned.some(t=>t.isDefault)
       &&cleaned.find(t=>t.isDefault)?.enabled===true
       &&(action==='setDefault'||!prevDefault
        ||cleaned.find(t=>t.isDefault)?.key===prevDefault)
       &&(action!=='setDefault'||cleaned.find(t=>t.isDefault)?.key===payload.key)
       &&(action!=='delete'||!cleaned.some(t=>t.key===payload.key))
       &&(action!=='toggle'||cleaned.find(t=>t.key===payload.key)?.enabled===payload.enabled)
       /* Reset echo still carrying edited name/colours read
          "restored to its original design" (next73 probe) — a
          reset echoes the built-in preset exactly, enabled. */
       &&(action!=='reset'||(()=>{const preset=THEME_PRESETS.find(p=>p.key===payload.key);
         const got=cleaned.find(t=>t.key===payload.key);
         return !!preset&&!!got&&got.builtin===true&&got.enabled===true
          &&got.name.trim()===preset.name&&got.desc.trim()===preset.desc.trim()
          &&['primary','accent','background','text'].every(k=>
           String(got.theme[k]).toLowerCase()===String((preset.theme as any)[k]).toLowerCase())
          &&got.theme.font===(preset.theme as any).font
          &&got.theme.headerStyle===(preset.theme as any).headerStyle
          &&got.theme.cardStyle===(preset.theme as any).cardStyle
          &&Number(got.theme.radius)===Number((preset.theme as any).radius)
          &&got.theme.preset===String(payload.key).toLowerCase()
          /* Reset echo with a swapped hero image, usage 5000 and
             version 999 read "restored to its original design"
             (next78 probe) — a reset restores the preset art and
             moves neither usage nor version backwards/forwards
             beyond the prior row. */
          &&String((got.theme as any).heroImage??'')
           ===String((preset.theme as any).heroImage??'')
          &&got.usage===themes.find(t=>t.key===payload.key)?.usage
          &&got.version===(themes.find(t=>t.key===payload.key)?.version??0)+1;})())
       /* Update echo still carrying the OLD name read "Saved."
          while the catalog kept the old name (next54 probe) —
          the renamed theme must come back renamed. */
       /* Name/desc longer than the catalog caps (80/200) echoed
          sliced read "could not refresh" though the save landed
          (next77 probe) — compare capped, like the server. */
       &&(action!=='update'||(!!upd&&upd.name.trim()===txt(inp.name).trim().slice(0,80)
        &&upd.desc.trim()===txt(inp.desc).trim().slice(0,200)
        &&['primary','accent','background','text'].every(k=>
         String(upd.theme[k]).toLowerCase()===String(inTh[k]||'').toLowerCase())
        &&upd.theme.font===txt(inTh.font)
        &&upd.theme.headerStyle===txt(inTh.headerStyle).trim().toLowerCase()
        &&upd.theme.cardStyle===txt(inTh.cardStyle).trim().toLowerCase()
        /* Radius 12.5 echoed rounded to 13 read stale (next77). */
        &&Number(upd.theme.radius)===Math.min(Math.max(Math.round(Number(inTh.radius)),0),40)
        /* Server theme.preset is always the theme's own key; an
           echo naming another preset lays the storefront out as
           that theme under "Saved." (next70 shape). */
        &&upd.theme.preset===String(payload.key).trim().toLowerCase()
        /* Update echo usage/hero flip read "Saved." (next75 shape)
           — editing a design moves neither. Version may bump. */
        &&upd.usage===themes.find(t=>t.key===payload.key)?.usage
        &&String((upd.theme as any).heroImage??'')
         ===String((themes.find(t=>t.key===payload.key)?.theme as any)?.heroImage??'')
        /* Update echo flipping the Active built-in to a custom
           theme at version 999 read "Saved." — it became
           deletable and sellers saw a phantom update (next79
           probe). Editing a design moves neither builtin/
           enabled/default, and version steps by one (server). */
        &&upd.builtin===themes.find(t=>t.key===payload.key)?.builtin
        &&upd.enabled===themes.find(t=>t.key===payload.key)?.enabled
        &&upd.isDefault===themes.find(t=>t.key===payload.key)?.isDefault
        &&upd.version===(themes.find(t=>t.key===payload.key)?.version??0)+1))
       &&(action!=='create'||(!!freshKey
        &&cleaned.find(t=>t.key===freshKey)?.name.trim()===txt(inp.name).trim().slice(0,80)
        &&cleaned.find(t=>t.key===freshKey)?.desc.trim()===txt(inp.desc).trim().slice(0,200)
        &&['primary','accent','background','text'].every(k=>
         String(cleaned.find(t=>t.key===freshKey)?.theme[k]).toLowerCase()===String(inTh[k]||'').toLowerCase())
        /* Create echo colours right but font/header/radius swapped
           read "created" over a different design (next69 shape,
           duplicate twin below). */
        &&cleaned.find(t=>t.key===freshKey)?.theme.font===txt(inTh.font)
        &&cleaned.find(t=>t.key===freshKey)?.theme.headerStyle===txt(inTh.headerStyle).trim().toLowerCase()
        &&cleaned.find(t=>t.key===freshKey)?.theme.cardStyle===txt(inTh.cardStyle).trim().toLowerCase()
        &&Number(cleaned.find(t=>t.key===freshKey)?.theme.radius)
         ===Math.min(Math.max(Math.round(Number(inTh.radius)),0),40)
        /* New theme echoed with another theme's preset, disabled,
           or as a built-in read "created" though sellers could
           not pick it / got another layout (next70 probe). */
        &&cleaned.find(t=>t.key===freshKey)?.theme.preset===String(freshKey).toLowerCase()
        &&cleaned.find(t=>t.key===freshKey)?.enabled===true
        &&cleaned.find(t=>t.key===freshKey)?.builtin===false))
       /* Duplicate echo adding a copy of a DIFFERENT theme
          ("Minimal copy" for a Studio duplicate) read
          "Duplicated as Minimal copy" (next68 probe) — the copy
          must be this theme's copy: name, desc and colours. */
       &&(action!=='duplicate'||(!!freshKey&&!!srcTheme
        &&cleaned.find(t=>t.key===freshKey)?.name.trim()===`${srcTheme.name} copy`.slice(0,60).trim()
        &&cleaned.find(t=>t.key===freshKey)?.desc.trim()===srcTheme.desc.trim()
        &&['primary','accent','background','text'].every(k=>
         String(cleaned.find(t=>t.key===freshKey)?.theme[k]).toLowerCase()===String(srcTheme.theme[k]).toLowerCase())
        /* Copy name/desc/colours right but font/header/card/radius
           swapped read "Duplicated as Studio copy" over a different
           design (next69 probe). */
        &&cleaned.find(t=>t.key===freshKey)?.theme.font===srcTheme.theme.font
        &&cleaned.find(t=>t.key===freshKey)?.theme.headerStyle===srcTheme.theme.headerStyle
        &&cleaned.find(t=>t.key===freshKey)?.theme.cardStyle===srcTheme.theme.cardStyle
        &&Number(cleaned.find(t=>t.key===freshKey)?.theme.radius)===Number(srcTheme.theme.radius)
        /* Copy name/design right but preset naming Minimal (its
           layout) or the copy disabled read "Duplicated as Studio
           copy" though sellers got another layout / could not
           pick it at all (next70 probes). Server preset is the
           copy's own key; a new copy is enabled, not built-in. */
        &&cleaned.find(t=>t.key===freshKey)?.theme.preset===String(freshKey).toLowerCase()
        &&cleaned.find(t=>t.key===freshKey)?.enabled===true
        &&cleaned.find(t=>t.key===freshKey)?.builtin===false
        &&String((cleaned.find(t=>t.key===freshKey)?.theme as any)?.heroImage??'')
         ===String((srcTheme.theme as any).heroImage??'')))
       /* New copy/create echoed already used by 5000 stores read
          "Duplicated" and could never be deleted (next71 probe)
          — a theme that just appeared has no stores yet. */
       &&(!['duplicate','create'].includes(action)
        ||(!!freshKey&&cleaned.find(t=>t.key===freshKey)?.usage===0
         /* New copy echoed at version 999 read "Duplicated as
            Studio copy · Default V999" (next76 probe) — a theme
            that just appeared is version 1 (server sets it). */
         &&cleaned.find(t=>t.key===freshKey)?.version===1));
      if(!verified){const m='Done — but the theme list could not refresh and may be out of date. Reload before acting on a theme again.';
       setErr(m);toast.warning(m);return;}
      setThemes(cleaned);
      if(action==='setDefault'&&payload.key)setSelected(payload.key);
      /* Duplicate/Create under a search/filter (e.g. Default) left
         the new theme invisible — only "Duplicated as…" showed, so
         the owner tapped Duplicate again. Select the new key and
         clear the filter/search hiding it. */
      if(freshKey){setSelected(freshKey);setQ('');setFilter('all');}
      const freshName=freshKey?cleaned.find(t=>t.key===freshKey)?.name.slice(0,80):'';
      const selName=cleaned.find(t=>t.key===payload.key)?.name.slice(0,80)||'Theme';
      const ownMsg=action==='duplicate'?`Duplicated as \u201c${freshName}\u201d.`
       :action==='create'?`Theme \u201c${freshName}\u201d created.`
       :action==='update'?'Saved. Active stores keep their snapshot; sellers see \u201cUpdate available\u201d and update themselves.'
       :action==='delete'?'Custom theme deleted.'
       :action==='toggle'?(payload.enabled?'Theme enabled for stores.':'Theme disabled \u2014 hidden from pickers; existing stores are unchanged.')
       :action==='setDefault'?`\u201c${selName}\u201d is now the default theme for new stores.`
       :action==='reset'?'Built-in theme restored to its original design.':'Saved.';
      setMsg(ownMsg);
      /* Activate unmounts the tapped button (Customize takes its
         place): land on Customize, not <body>. */
      if(action==='setDefault')setTimeout(()=>{
        [...document.querySelectorAll<HTMLButtonElement>('button')]
         .find(b=>b.getAttribute('aria-label')?.startsWith('Customize ')
          &&b.getBoundingClientRect().width>0)?.focus();},80);
      /* Delete unmounts the tapped button (another theme takes the
         pane): focus fell to <body> (next42 probe). Land on Customize
         of the Active theme, else the search field. */
      if(action==='delete')setTimeout(()=>{
        ([...document.querySelectorAll<HTMLButtonElement>('button')]
         .find(b=>b.getAttribute('aria-label')?.startsWith('Customize ')
          &&b.getBoundingClientRect().width>0)||searchRef.current)?.focus();},80);
      /* Only a save closes the editor: Duplicate/Activate/Disable on a
         card below silently threw away unsaved editor edits. */
      if(action==='create'||action==='update')closeEditor();
      /* Duplicate is not password-gated: clearing a typed password
         after it forced a retype before the next Activate/Save. */
      if(sensitive){setPw('');setShowPw(false);}router.refresh();
      // Toast as well as the inline banner: actions start from cards far
      // down the grid, where the banner at the top is off-screen.
      toast.success(ownMsg);
    }catch(e:any){/* Network drop (next88): "Failed to fetch" raw, and
       the change may have landed — confirm nothing, name the check. */
      /* 403 expired session read bare "Owner only." (next96). */
      const m=(isTimeoutErr(e)||e instanceof TypeError||/failed to fetch|load failed|network/i.test(String(e?.message||'')))
       ?'Connection lost — that change could not be confirmed. Reload and check the catalogue before acting on it again.'
       :e?.status===403?'Session expired — nothing was changed. Sign in again, then retry.'
       :e?.status===429?'Too many tries — nothing was changed. Wait a few minutes, then retry.'
       :(e.message||'Request failed.');
      setErr(m);toast.error(m);router.refresh();}finally{setBusy('')}
  }
  const startEdit=async(t?:OwnerTheme)=>{
    /* + New / Customize during an in-flight Save: the save then
       landed and closeEditor() closed the form just opened
       (Cancel during Save was already disabled for this). */
    if(busy)return;
    if(t&&!t.isDefault)return;
    const target=t?t.key:'new';
    /* Re-tapping Customize on the theme already being edited reset
       the form to the saved values — unsaved edits gone, no warning.
       Just bring the open editor back into view. */
    if(editing===target){editorRef.current?.scrollIntoView({behavior:'smooth',block:'start'});
      nameRef.current?.focus({preventScroll:true});return;}
    if(formDirty&&!await confirm({title:'Discard unsaved theme edits?',
      description:'The editor has changes that were not saved. Opening another theme throws them away.',
      confirmLabel:'Discard edits',cancelLabel:'Keep editing',danger:true}))return;
    const next=t?{name:t.name,desc:t.desc,theme:{...t.theme}}:JSON.parse(JSON.stringify(blank));
    formSnapRef.current=JSON.stringify(next);
    openerRef.current=t?`Customize ${t.name}, the Active theme`:'+ New custom theme';
    setEditing(target);setForm(next);setMsg('');setErr('');};
  const cancelEdit=async()=>{
    if(formDirty&&!await confirm({title:'Discard unsaved theme edits?',
      description:'These changes were not saved. Cancel throws them away; the Active theme is unchanged.',
      confirmLabel:'Discard edits',cancelLabel:'Keep editing',danger:true}))return;
    closeEditor();};
  const setT=(k:string,v:any)=>setForm((f:any)=>({...f,theme:{...f.theme,[k]:v}}));
  /* Active first: Studio sat last below the fold, so Customize was
     hidden until the owner scrolled the sidebar (seller list fixed). */
  /* Whole-phrase search: "luxe dark", "tags yellow", "dark-luxe"
     found nothing though the theme exists (next90 probe) — every
     word must match somewhere, folded like plan-assign. */
  const shown=themes.filter(t=>matchSearch(t.name+' '+t.key+' '+t.desc,q)&&(filter==='all'||(filter==='enabled'&&t.enabled)||(filter==='custom'&&!t.builtin)||(filter==='default'&&t.isDefault)||(filter==='used'&&t.usage>0)))
   .sort((a,b)=>(b.isDefault?1:0)-(a.isDefault?1:0));

  /* Two custom themes can share a name: Activate/Duplicate/Delete
     aria-labels were then identical, so a screen reader could not
     tell which one would act. Append the description only then. */
  /* Duplicate copies the description too, so name+desc still
     collided; fall through to the key when desc is shared too. */
  const nameTag=(t:any)=>{const same=themes.filter(x=>x.key!==t.key&&x.name===t.name);
   if(!same.length)return '';
   return same.some(x=>(x.desc||'')===(t.desc||''))?` (${t.key})`:` (${t.desc||t.key})`;};
  const badHex=editing?['primary','accent','background','text'].filter(k=>!isHex(form.theme[k])):[];
  /* Radius "-"/"1e" typed in the number field is NaN: NaN<0 and
     NaN>40 are both false, so Save stayed enabled and sent
     radius:null. Finite check, not range alone. */
  const badRadius=editing&&(form.theme.radius===''||!Number.isFinite(Number(form.theme.radius))||form.theme.radius<0||form.theme.radius>40);
  const ratio=editing?contrast(form.theme.text,form.theme.background):0;
  const color=(k:string,label:string)=><div><label>{label}</label><div className="row" style={{gap:6}}>
    {/* Invalid hex typed beside it made the picker fall back to
     black, reading as the chosen colour (editor guards this). */}
    <input type="color" aria-label={`${label} colour picker`} value={parseColor(form.theme[k])||'#ffffff'} onChange={e=>setT(k,e.target.value)} style={{width:46,height:44,minHeight:44,border:0,background:'none',padding:0}}/>
    <input className="input" aria-label={`${label} colour hex`} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} style={{flex:1}} value={form.theme[k]} onChange={e=>setT(k,e.target.value)} onBlur={e=>{const p=parseColor(e.target.value);if(p&&p!==e.target.value)setT(k,p);}}/></div></div>;

  return <div dir="ltr">
    <style>{`.ot-glass{background:linear-gradient(160deg,rgba(255,255,255,.82),rgba(219,234,254,.55));backdrop-filter:blur(14px);border:1px solid rgba(59,130,246,.25);border-radius:18px;box-shadow:0 14px 34px rgba(15,23,42,.10)}
    .ot-btn{min-height:44px;border:1px solid rgba(15,23,42,.16);background:rgba(255,255,255,.75);border-radius:10px;padding:7px 12px;font-weight:650;cursor:pointer;font-size:13px}
    .ot-btn:hover{background:#fff}.ot-btn:disabled{opacity:.5;cursor:wait}.ot-danger{color:#b91c1c;border-color:rgba(185,28,28,.35)}
    .ot-gold{background:linear-gradient(90deg,#f59e0b,#fbbf24);border-color:#d97706;color:#1e293b}
    @keyframes ot-in{from{opacity:0;transform:translateY(14px) scale(.985)}to{opacity:1;transform:none}}
    .ot-card{animation:ot-in .55s cubic-bezier(.22,1,.36,1) both;transition:transform .25s ease,box-shadow .25s ease,opacity .25s ease}
    .ot-card:hover{transform:translateY(-4px);box-shadow:0 22px 44px rgba(37,99,235,.16)}
    .ot-btn{transition:transform .15s ease,background .15s ease,box-shadow .15s ease}
    .ot-btn:hover:not(:disabled){transform:translateY(-1px);box-shadow:0 6px 16px rgba(15,23,42,.12)}
    .ot-btn:active:not(:disabled){transform:scale(.97)}
    .ot-btn:focus-visible,.ot-chip:focus-visible{outline:3px solid rgba(59,130,246,.45);outline-offset:2px}
    .ot-chip{min-height:44px;border:1px solid rgba(59,130,246,.3);background:rgba(255,255,255,.65);backdrop-filter:blur(8px);border-radius:999px;padding:6px 13px;font-weight:650;font-size:12.5px;cursor:pointer;transition:all .18s ease}
    .ot-chip:hover{background:#fff;transform:translateY(-1px)}
    .ot-chip[aria-pressed="true"]{background:linear-gradient(90deg,#2563eb,#38bdf8);color:#fff;border-color:transparent;box-shadow:0 8px 20px rgba(37,99,235,.3)}
    .ot-swatch{width:26px;height:26px;border-radius:9px;border:2px solid rgba(255,255,255,.9);box-shadow:0 3px 9px rgba(15,23,42,.18);transition:transform .18s ease}
    .ot-swatch:hover{transform:scale(1.18) rotate(-4deg)}
    @media (prefers-reduced-motion:reduce){.ot-card{animation:none}.ot-card:hover,.ot-btn:hover,.ot-chip:hover{transform:none}}
    @media print{.ot-btn,.ot-chip,input,select{display:none!important}.ot-card{animation:none;box-shadow:none}}`}</style>
    <div className="grid grid3 ot-stats" style={{marginTop:18}}>
      <div className="card ot-glass"><p className="muted">Themes in catalog</p><div className="price">{themes.length}</div><p className="muted">{themes.filter(t=>t.enabled).length} enabled · {themes.filter(t=>!t.builtin).length} custom</p></div>
      <div className="card ot-glass"><p className="muted">Stores</p><div className="price">{totalStores}</div><p className="muted">{customised} with no preset (fully customised)</p></div>
      <div className="card ot-glass"><p className="muted">Default for new stores</p><div className="price" style={{fontSize:26,overflowWrap:'anywhere'}}>{themes.find(t=>t.isDefault)?.name||'—'}</div><p className="muted">Change it with “Activate” on any enabled theme. Customize edits the Active one.</p></div>
    </div>
    {msg&&<p role="status" aria-live="polite" className="card" style={{marginTop:14,borderColor:'#86efac',background:'#f0fdf4'}}>{msg}</p>}
    {err&&<p role="alert" className="card" style={{marginTop:14,borderColor:'#fca5a5',background:'#fef2f2',color:'#991b1b'}}>{err}</p>}
    <div className="row" style={{marginTop:18,gap:10,flexWrap:'wrap'}}>
      <input ref={searchRef} className="input" type="search" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} enterKeyHint="search" style={{maxWidth:'min(320px,100%)',flex:'1 1 200px',minWidth:0}} aria-label="Search themes" placeholder="Search themes…" value={q} onChange={e=>setQ(e.target.value)}/>
      {(['all','enabled','custom','default','used'] as const).map(f=><button key={f} className="ot-chip" aria-pressed={filter===f} onClick={()=>setFilter(f)}>{f[0].toUpperCase()+f.slice(1)}</button>)}
      <span className="muted" style={{fontSize:12.5}}>{shown.length} of {themes.length} shown</span>
      {/* Searching/filtering away from the Active theme left no
          Customize anywhere and no way back but editing the text
          (next42 probe: customize=0). One clear tap, focus to search. */}
      {(q||filter!=='all')&&<button type="button" className="ot-chip"
        onClick={()=>{setQ('');setFilter('all');
         setTimeout(()=>searchRef.current?.focus(),50);}}>Clear</button>}
      <span style={{display:'flex',gap:8,flex:'1 1 260px',maxWidth:'min(340px,100%)',minWidth:0}}>
      <input ref={pwRef} className="input" type={showPw?'text':'password'} autoComplete="current-password" enterKeyHint="go" value={pw} onChange={e=>setPw(e.target.value)} onPaste={e=>pasteTrimmed(e,pw,setPw)} onKeyDown={e=>{if(e.key!=='Enter'||e.nativeEvent.isComposing||e.keyCode===229)return;e.preventDefault();
        /* Enter here did nothing at all (next91 probe) — the owner
           could not tell if the password was accepted. It confirms
           the next tap, so say that instead of silence. */
        if(pw){setErr('');setMsg('Password ready — tap Activate, Save or Delete to use it.');}
        else{setMsg('');setErr('Enter your password to confirm changes.');}}} onKeyUp={e=>setCapsOn(!!e.getModifierState?.('CapsLock')||(/^[a-zA-Z]$/.test(e.key)&&(e.key===e.key.toUpperCase())!==e.shiftKey))} onBlur={()=>setCapsOn(false)} placeholder="Password to confirm changes" aria-label="Your password to confirm theme changes" style={{flex:1,minWidth:0,minHeight:44,margin:0,fontSize:16}}/>
      <button type="button" className="ot-btn" aria-pressed={showPw} aria-label={showPw?'Hide password':'Show password'} onClick={()=>setShowPw(v=>!v)} style={{minHeight:44,minWidth:64,flex:'none',borderRadius:12,fontWeight:700}}>{showPw?'Hide':'Show'}</button></span>
      <button className="btn ot-gold" onClick={()=>startEdit()}>+ New custom theme</button>
      {capsOn&&<p role="status" style={{margin:0,fontWeight:700}}>Caps Lock is on — passwords are case-sensitive.</p>}
    </div>

    {editing&&<div ref={editorRef} className="card ot-glass" style={{marginTop:16,scrollMarginTop:90}}>
      {/* Form stayed editable during Save: typing "Studio Two" while
          "Studio One" was saving, then the save landed and closed
          the editor — the newer edit vanished with no word (next85
          probe shape; Cancel was already disabled for this). */}
      <fieldset disabled={!!busy} style={{border:0,margin:0,padding:0,minWidth:0}}>
      <h2 style={{marginTop:0}}>{editing==='new'?'New custom theme':`Edit ${form.name||'theme'} — the Active theme`}</h2>
      <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(280px,100%),1fr))',gap:18}}>
        <div style={{display:'grid',gap:10}}>
          <div><label htmlFor="ot-name">Theme name</label><input ref={nameRef} id="ot-name" className="input" autoComplete="off" maxLength={80} enterKeyHint="go" value={form.name} onChange={e=>setForm({...form,name:e.target.value})} onKeyDown={e=>{if(e.key!=='Enter'||e.nativeEvent.isComposing||e.keyCode===229)return;e.preventDefault();
            /* Enter in the name/description did nothing (next91
               probe) though Save is the one clear next step. */
            if(!busy&&badHex.length===0&&String(form.name||'').trim().length>=2&&!badRadius)
             act(editing==='new'?'create':'update',editing==='new'?{input:form}:{key:editing,input:form},'save');
            else setErr(badHex.length?'Enter #rrggbb colours before saving.':String(form.name||'').trim().length<2?'Name needs at least 2 characters.':'Radius must be 0–40.');}} placeholder="e.g. Ocean Breeze"/></div>
          <div><label htmlFor="ot-desc">Description</label><input id="ot-desc" className="input" autoComplete="off" maxLength={200} enterKeyHint="go" value={form.desc} onChange={e=>setForm({...form,desc:e.target.value})} onKeyDown={e=>{if(e.key!=='Enter'||e.nativeEvent.isComposing||e.keyCode===229)return;e.preventDefault();
            /* Enter in the name/description did nothing (next91
               probe) though Save is the one clear next step. */
            if(!busy&&badHex.length===0&&String(form.name||'').trim().length>=2&&!badRadius)
             act(editing==='new'?'create':'update',editing==='new'?{input:form}:{key:editing,input:form},'save');
            else setErr(badHex.length?'Enter #rrggbb colours before saving.':String(form.name||'').trim().length<2?'Name needs at least 2 characters.':'Radius must be 0–40.');}} placeholder="Who is this theme for?"/></div>
          <div className="grid" style={{gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:10}}>{color('primary','Primary')}{color('accent','Accent')}{color('background','Background')}{color('text','Text')}</div>
          <div><label>Font</label><CustomSelect className="input" aria-label="Font" value={form.theme.font} onChange={e=>setT('font',e.target.value)}>{[...new Set([form.theme.font,...FONTS])].map(f=><option key={f} value={f}>{String(f).split(',')[0].replace(/'/g,'')}</option>)}</CustomSelect></div>
          <div className="grid" style={{gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:10}}>
            <div><label>Header</label><CustomSelect className="input" aria-label="Header style" value={form.theme.headerStyle} onChange={e=>setT('headerStyle',e.target.value)}><option value="classic">Classic</option><option value="dark">Dark</option><option value="centered">Centered</option><option value="minimal">Minimal</option></CustomSelect></div>
            <div><label>Cards</label><CustomSelect className="input" aria-label="Card style" value={form.theme.cardStyle} onChange={e=>setT('cardStyle',e.target.value)}><option value="soft">Soft</option><option value="sharp">Sharp</option><option value="round">Round</option><option value="flat">Flat (Minimal)</option></CustomSelect></div>
            <div><label htmlFor="ot-radius">Radius</label><input id="ot-radius" className="input" type="text" inputMode="numeric" autoComplete="off" onWheel={e=>e.currentTarget.blur()} aria-label="Corner radius, 0 to 40" value={form.theme.radius} onChange={e=>{const v=digitsOnly(e.target.value);setT('radius',v===''?'':Number(v))}}/></div>
          </div>
          <div className="row" style={{gap:8}}>
            {badHex.length>0&&<p style={{color:'#b91c1c',fontSize:12.5,margin:0}}>Enter #rrggbb for: {badHex.join(', ')}</p>}
          {badHex.length===0&&ratio>0&&ratio<4.5&&<p style={{color:'#b45309',fontSize:12.5,margin:0}}>⚠ Text/background contrast is {ratio.toFixed(1)}:1 — below 4.5:1, hard to read.</p>}
          {badHex.length===0&&ratio>=4.5&&<p style={{color:'#15803d',fontSize:12.5,margin:0}}>✓ Text contrast {ratio.toFixed(1)}:1 — readable.</p>}
            {(String(form.name||'').trim().length<2||badRadius)&&<p style={{color:'#b45309',fontSize:12.5,margin:0}}>{String(form.name||'').trim().length<2?'Name needs at least 2 characters.':'Radius must be 0–40.'}</p>}
            <button className="btn ot-gold" disabled={!!busy||badHex.length>0||String(form.name||'').trim().length<2||!!badRadius} onClick={()=>act(editing==='new'?'create':'update',editing==='new'?{input:form}:{key:editing,input:form},'save')}>{busy==='save'?'Saving…':'Save theme'}</button>
            {/* Cancel during Save: discard-confirm closed the editor
                while the save was in flight, then the save landed
                anyway — "discarded" edits went live in the catalog. */}
            <button className="ot-btn" disabled={!!busy} onClick={cancelEdit}>Cancel</button>
          </div>
        </div>
        <div><span style={{display:'block',marginBottom:6,fontWeight:650}}>Preview</span>
        {/* preset kept: editing Studio previewed as a generic theme
            (no hero art, wrong sample) while its card showed Studio. */}
        <Preview t={{...form.theme,preset:editing==='new'?undefined:form.theme.preset}}/></div>
      </div>
      </fieldset>
    </div>}

    {(()=>{const sel=shown.find(t=>t.key===selected)||shown.find(t=>t.isDefault)||shown[0];return shown.length>0&&sel&&<div style={{display:'grid',gridTemplateColumns:'minmax(0,344px) minmax(0,1fr)',gap:16,marginTop:18,alignItems:'start'}} className="ot-themes-wrap">
      <aside aria-label="Themes" className="card ot-glass" style={{padding:12,position:'sticky',top:12,maxHeight:'calc(100dvh - 24px)',overflow:'auto',minWidth:0}}>
        <h2 style={{margin:'2px 4px 10px',fontSize:18}}>Themes</h2>
        <div style={{display:'grid',gap:6}}>
        {shown.map(t=><div key={t.key} className={[t.isDefault?'ot-active-row':'',sel.key===t.key?'ot-sel-row':''].join(' ')||undefined} style={{display:'flex',alignItems:'center',gap:8,padding:6,borderRadius:14,minWidth:0,border:t.isDefault?'1px solid #65a30d':'1px solid transparent',background:sel.key===t.key?'#f7fee7':'transparent'}}>
          <button type="button" aria-pressed={sel.key===t.key} aria-label={`Select ${t.name}${nameTag(t)}${t.isDefault?', the Active theme':''}`} onClick={()=>setSelected(t.key)} style={{flex:1,minWidth:0,display:'flex',alignItems:'center',gap:10,background:'none',border:0,cursor:'pointer',textAlign:'left',color:'inherit',font:'inherit',minHeight:44,padding:4}}>
            <span style={{width:34,height:34,flex:'none',borderRadius:9,background:`linear-gradient(135deg,${t.theme.primary},${t.theme.accent})`}}/>
            <span style={{display:'grid',gap:2,minWidth:0}}><b style={{whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{t.name}</b>
            {t.isDefault?<span style={{fontSize:12,fontWeight:800,color:'#3f6212'}}>● Active (default)</span>
             :<span style={{fontSize:12,opacity:.65,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{themes.some(x=>x.key!==t.key&&x.name===t.name)&&t.desc?`${t.desc} · `:''}{t.enabled?'Enabled':'Disabled'} · {t.usage} store{t.usage===1?'':'s'}</span>}</span>
          </button>
          {!t.isDefault&&<button type="button" className="ot-btn" style={{minHeight:44,borderRadius:999,flex:'none'}} disabled={!!busy||!t.enabled} aria-label={t.enabled?`Activate ${t.name}${nameTag(t)}`:`Activate ${t.name}${nameTag(t)} — enable it first`} title={!t.enabled?'Enable this theme first':undefined} onClick={()=>act('setDefault',{key:t.key},'def'+t.key)}>{busy==='def'+t.key?'Activating…':!t.enabled?'Enable first':'Activate'}</button>}
          {t.isDefault&&<button type="button" className="btn" aria-label={`Customize ${t.name}, the Active theme`} style={{minHeight:44,borderRadius:999,background:'#65a30d',color:'#fff',fontWeight:800,padding:'8px 16px'}} onClick={()=>startEdit(t)}>Customize</button>}
        </div>)}
        </div>
      </aside>
      <main className="card ot-glass" style={{padding:16,minWidth:0,opacity:sel.enabled?1:.75}}>
        <div className="row" style={{gap:12,flexWrap:'wrap',alignItems:'center',marginBottom:12}}>
          <div style={{flex:1,minWidth:'min(220px,100%)'}}><h2 style={{margin:0,fontSize:24,overflowWrap:'anywhere'}}>{sel.name}</h2>
          <p className="muted" style={{margin:'2px 0 0',overflowWrap:'anywhere'}}>{sel.desc||'—'}</p></div>
          {sel.isDefault&&<span style={{fontWeight:800,color:'#3f6212'}}>● Active</span>}
          {!sel.isDefault&&<button type="button" className="ot-btn" style={{minHeight:48,borderRadius:999,padding:'10px 22px',fontWeight:800}} disabled={!!busy||!sel.enabled} aria-label={sel.enabled?`Activate ${sel.name}${nameTag(sel)}`:`Activate ${sel.name}${nameTag(sel)} — enable it first`} title={!sel.enabled?'Enable this theme first':undefined} onClick={()=>act('setDefault',{key:sel.key},'def'+sel.key)}>{busy==='def'+sel.key?'Activating…':!sel.enabled?'Enable first':'Activate'}</button>}
          {sel.isDefault&&<button type="button" className="btn" aria-label={`Customize ${sel.name}, the Active theme`} style={{minHeight:48,borderRadius:999,background:'#65a30d',color:'#fff',fontWeight:800,padding:'10px 22px'}} onClick={()=>startEdit(sel)}>Customize</button>}
        </div>
        <Preview t={sel.theme}/>
        <div className="row" style={{gap:6,flexWrap:'wrap',marginTop:12}}>
          <span className="pill">{sel.builtin?'Built-in':'Custom'}</span>
          <span className="pill">{sel.enabled?'Enabled':'Disabled'}</span>
          <span className="pill">{sel.usage} store{sel.usage===1?'':'s'}</span>
          <span className="pill">{sel.isDefault?`Default · v${sel.version||1}`:`Version ${sel.version||1}`}</span>
          {(['primary','accent','background','text'] as const).map(k=><span key={k} className="ot-swatch" title={`${k}: ${sel.theme[k]}`} style={{background:sel.theme[k]}}/>)}
        </div>
        <div className="row" style={{gap:6,flexWrap:'wrap',marginTop:12}}>
          <button className="ot-btn" disabled={!!busy} aria-label={`Duplicate ${sel.name}${nameTag(sel)}`} onClick={()=>act('duplicate',{key:sel.key},'dup'+sel.key)}>Duplicate</button>
          <button className="ot-btn" disabled={!!busy||(sel.enabled&&sel.isDefault)} aria-label={`${sel.enabled?'Disable':'Enable'} ${sel.name}${nameTag(sel)}`} title={sel.enabled&&sel.isDefault?'The active theme cannot be disabled — activate another first':undefined} onClick={()=>act('toggle',{key:sel.key,enabled:!sel.enabled},'tog'+sel.key)}>{sel.enabled?'Disable':'Enable'}</button>
          {sel.builtin&&<button className="ot-btn" disabled={!!busy} aria-label={`Reset ${sel.name}${nameTag(sel)} to built-in defaults`} onClick={async()=>{if(!pw){act('reset',{key:sel.key},'res'+sel.key);return;}if(await confirm({title:`Reset “${sel.name}” to its built-in defaults?`,description:'Any edits you made to this built-in theme will be discarded. Stores already using it keep their current look until the theme is applied again.',confirmLabel:'Reset theme',danger:true}))act('reset',{key:sel.key},'res'+sel.key)}}>Reset</button>}
          {!sel.builtin&&<button className="ot-btn ot-danger" disabled={!!busy||sel.isDefault||sel.usage>0} aria-label={`Delete custom theme ${sel.name}${nameTag(sel)}`} title={sel.isDefault?'The Active theme cannot be deleted — activate another first':sel.usage>0?`Used by ${sel.usage} store${sel.usage===1?'':'s'} — cannot delete`:undefined} onClick={async()=>{if(!pw){act('delete',{key:sel.key},'del'+sel.key);return;}if(await confirm({title:`Delete custom theme “${sel.name}”?`,description:'This theme disappears from the catalog and pickers. This cannot be undone.',confirmLabel:'Delete theme',danger:true}))act('delete',{key:sel.key},'del'+sel.key)}}>Delete</button>}
        </div>
        {/* Disabled Delete/Disable reasons were title-only — phones
            have no hover, so the dead button explained nothing. */}
        {((sel.enabled&&sel.isDefault)||(!sel.builtin&&(sel.isDefault||sel.usage>0)))&&
         <p className="muted" style={{fontSize:12.5,marginTop:8}}>
          {sel.isDefault?'The Active theme cannot be disabled or deleted — activate another first.'
           :`Used by ${sel.usage} store${sel.usage===1?'':'s'} — cannot delete.`}</p>}
        {cleanStores.filter(x=>x.preset===sel.key.toLowerCase()).length>0&&<p className="muted" style={{fontSize:12.5,marginTop:8,overflowWrap:'anywhere'}}>
          Used by: {cleanStores.filter(x=>x.preset===sel.key.toLowerCase()).slice(0,6).map(x=>x.name).join(', ')}{cleanStores.filter(x=>x.preset===sel.key.toLowerCase()).length>6?'…':''}</p>}
      </main>
    </div>})()}
    <style>{`.ot-sel-row>.ot-btn,.ot-sel-row>.btn{display:none} @media (max-width:820px){.ot-themes-wrap{grid-template-columns:minmax(0,1fr)!important}.ot-themes-wrap>aside{position:static!important;max-height:none!important;order:2}.ot-themes-wrap>main{order:1}.ot-themes-wrap aside>div{display:grid}.ot-active-row{order:-1}.ot-stats{display:none!important}.ot-themes-wrap .ot-btn,.ot-themes-wrap .btn{padding-left:10px;padding-right:10px}}`}</style>
    {shown.length===0&&<p className="muted" style={{marginTop:18}}>No themes match. <button className="ot-btn" onClick={()=>{setQ('');setFilter('all');
      /* This button unmounts once themes match again: focus fell to
         <body>. Land back in the search field. */
      setTimeout(()=>searchRef.current?.focus(),50);}}>Clear search & filters</button></p>}
  </div>;
}
