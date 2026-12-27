'use client';
import CustomSelect from './custom-select';
import {useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import type {OwnerTheme} from '@/lib/owner-themes';
import {themeImage} from '@/lib/theme-images';
import {toast} from './toast';
import {useConfirm} from './modal-drawer';

export type OwnerThemeStore = {id:string;name:string;slug:string;plan:string;status:string;ownerEmail:string;preset:string};
const FONTS=['Inter, system-ui, sans-serif',"'Segoe UI', sans-serif",'Georgia, serif','Verdana, sans-serif',"'Trebuchet MS', sans-serif",'Arial, sans-serif'];
const isHex=(v:any)=>/^#[0-9a-fA-F]{6}$/.test(String(v||''));
const lum=(h:string)=>{const c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2]};
const contrast=(a:string,b:string)=>{if(!isHex(a)||!isHex(b))return 0;const[x,y]=[lum(a),lum(b)].sort((m,n)=>n-m);return (x+.05)/(y+.05)};
const blank={name:'',desc:'',theme:{primary:'#111827',accent:'#6d28d9',background:'#ffffff',text:'#111827',font:FONTS[0],headerStyle:'classic',cardStyle:'soft',radius:18}};

const SAMPLE=[{img:'/products/classic-t-shirt.webp',name:'Classic Tee',price:'Rs 1,499'},
 {img:'/products/leather-wallet.webp',name:'Leather Wallet',price:'Rs 2,299'},
 {img:'/products/smart-watch.webp',name:'Smart Watch',price:'Rs 8,999'},
 {img:'/products/wireless-headphones.webp',name:'Headphones',price:'Rs 6,499'}];
function Preview({t}:{t:OwnerTheme['theme']}){
  const preset=(t as any).preset;
  /* Distinct layout preview per preset (header/hero/grid geometry),
     not a lone hero photo: centered arch (elegant), stacked huge type
     (bold/zero), search + dense deals (market), dark noir (luxe)... */
  const centered=['elegant','luxe','rose'].includes(preset);
  const stacked=['bold','zero'].includes(preset)||centered;
  const cols=preset==='market'?4:preset==='bold'?2:['elegant','zero'].includes(preset)?3:3;
  const dark=t.headerStyle==='dark';
  return <div data-preset={preset||'custom'} style={{background:t.background,color:t.text,fontFamily:t.font,borderRadius:14,overflow:'hidden',border:'1px solid rgba(15,23,42,.12)'}}>
    <div style={{background:dark?t.primary:'transparent',color:dark?'#fff':t.text,padding:'10px 14px',display:'flex',justifyContent:t.headerStyle==='centered'?'center':'space-between',fontWeight:800,fontSize:14}}>
      <span>◆ My Store</span>{preset==='market'&&<span style={{flex:1,minWidth:0,background:'#fff',color:'#64748b',borderRadius:8,padding:'6px 10px',fontSize:12,fontWeight:500,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>Search products…</span>}{t.headerStyle!=='centered'&&preset!=='market'&&<span style={{fontWeight:500,fontSize:12,opacity:.75,whiteSpace:'nowrap'}}>Home · Shop · Cart</span>}
    </div>
    <div style={{padding:'14px',textAlign:centered?'center':'left'}}>
      {preset&&<img src={themeImage(preset).src} alt="" loading="lazy" style={{width:stacked?'min(420px,100%)':'100%',height:stacked?170:150,objectFit:'cover',display:'block',margin:centered?'0 auto 12px':'0 0 12px',borderRadius:preset==='elegant'?'150px 150px 6px 6px':preset==='rose'?'50%':preset==='fresh'?'44% 56% 20px 20px/36% 44% 20px 20px':Math.min(t.radius,20),border:preset==='luxe'?'1px solid #d4af37':preset==='bold'?'3px solid #111':'1px solid rgba(15,23,42,.12)',boxShadow:preset==='bold'?'7px 7px 0 #ffd400':preset==='zero'?'0 0 28px rgba(163,230,53,.4)':undefined}}/>}
      <div style={{fontSize:stacked?28:19,fontWeight:preset==='elegant'||preset==='luxe'?500:900,letterSpacing:preset==='luxe'?.14*10:-.4,textTransform:['bold','zero','luxe'].includes(preset)?'uppercase':'none',fontStyle:preset==='elegant'?'italic':'normal'}}>{preset==='market'?'Big deals, every day':preset==='bold'?'RUN LOUD.':preset==='zero'?'FEEL THE PULSE':'New season collection'}</div>
      <div style={{fontSize:12.5,opacity:.72,margin:'4px 0 10px'}}>Quality products, honest prices, fast delivery.</div>
      <span style={{background:t.accent,color:'#fff',padding:'7px 14px',borderRadius:t.radius,fontSize:12.5,fontWeight:700,display:'inline-block'}}>Shop now</span>
      <div style={{display:'grid',gridTemplateColumns:`repeat(${cols},minmax(0,1fr))`,gap:8,marginTop:12}}>
        {SAMPLE.slice(0,cols).map(p=><div key={p.name} style={{border:'1px solid rgba(15,23,42,.10)',borderRadius:t.cardStyle==='sharp'?4:t.cardStyle==='round'?20:12,padding:8,minWidth:0}}>
          <img src={p.img} alt="" loading="lazy" style={{width:'100%',height:64,objectFit:'cover',display:'block',borderRadius:8}}/>
          <div style={{fontSize:11,fontWeight:700,marginTop:6,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{p.name}</div>
          <div style={{fontSize:11,color:t.accent,fontWeight:800}}>{p.price}</div>
        </div>)}
      </div>
    </div>
  </div>;
}

export function OwnerThemes({initialThemes,stores,totalStores,customised}:{initialThemes:OwnerTheme[];stores:OwnerThemeStore[];totalStores:number;customised:number}){
  const router=useRouter();
  const confirm=useConfirm();
  const [themes,setThemes]=useState(initialThemes);
  const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [busy,setBusy]=useState('');
  const [editing,setEditing]=useState<string|null>(null); // key, 'new', or null
  const [form,setForm]=useState<any>(blank);
  const [assignStore,setAssignStore]=useState<Record<string,string>>({});
  const [pw,setPw]=useState('');const [showPw,setShowPw]=useState(false);
  const [q,setQ]=useState('');const [selected,setSelected]=useState<string>('');const [filter,setFilter]=useState<'all'|'enabled'|'custom'|'default'|'used'>('all');
  const editorRef=useRef<HTMLDivElement>(null);const nameRef=useRef<HTMLInputElement>(null);const pwRef=useRef<HTMLInputElement>(null);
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
    setBusy(label);setMsg('');setErr('');
    try{
      const sensitive=['delete','setDefault','reset','toggle','update'].includes(action);
      if(sensitive&&!pw){pwRef.current?.scrollIntoView({behavior:'smooth',block:'center'});setTimeout(()=>pwRef.current?.focus({preventScroll:true}),350);throw new Error('Enter your password to confirm — we took you to the field.');}
      const r=await fetch('/api/owner/themes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...payload,...(sensitive?{password:pw}:{})})});
      const d=await r.json().catch(()=>({}));
      if(!r.ok||!d.ok)throw new Error(d.error||'Request failed.');
      if(Array.isArray(d.themes))setThemes(d.themes);
      if(action==='setDefault'&&payload.key)setSelected(payload.key);
      setMsg(d.message||'Saved.');setEditing(null);setPw('');setShowPw(false);router.refresh();
      // Toast as well as the inline banner: actions start from cards far
      // down the grid, where the banner at the top is off-screen.
      toast.success(d.message||'Saved.');
    }catch(e:any){setErr(e.message||'Request failed.');toast.error(e.message||'Request failed.')}finally{setBusy('')}
  }
  const startEdit=(t?:OwnerTheme)=>{if(t&&!t.isDefault)return;setEditing(t?t.key:'new');setForm(t?{name:t.name,desc:t.desc,theme:{...t.theme}}:JSON.parse(JSON.stringify(blank)));setMsg('');setErr('')};
  const setT=(k:string,v:any)=>setForm((f:any)=>({...f,theme:{...f.theme,[k]:v}}));
  const shown=themes.filter(t=>(t.name+' '+t.key+' '+t.desc).toLowerCase().includes(q.toLowerCase())&&(filter==='all'||(filter==='enabled'&&t.enabled)||(filter==='custom'&&!t.builtin)||(filter==='default'&&t.isDefault)||(filter==='used'&&t.usage>0)));
  const badHex=editing?['primary','accent','background','text'].filter(k=>!isHex(form.theme[k])):[];
  const ratio=editing?contrast(form.theme.text,form.theme.background):0;
  const color=(k:string,label:string)=><div><label>{label}</label><div className="row" style={{gap:6}}>
    <input type="color" value={form.theme[k]} onChange={e=>setT(k,e.target.value)} style={{width:46,height:40,border:0,background:'none',padding:0}}/>
    <input className="input" style={{flex:1}} value={form.theme[k]} onChange={e=>setT(k,e.target.value)}/></div></div>;

  return <div>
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
    @media (prefers-reduced-motion:reduce){.ot-card{animation:none}.ot-card:hover,.ot-btn:hover,.ot-chip:hover{transform:none}}`}</style>
    <div className="grid grid3 ot-stats" style={{marginTop:18}}>
      <div className="card ot-glass"><p className="muted">Themes in catalog</p><div className="price">{themes.length}</div><p className="muted">{themes.filter(t=>t.enabled).length} enabled · {themes.filter(t=>!t.builtin).length} custom</p></div>
      <div className="card ot-glass"><p className="muted">Stores</p><div className="price">{totalStores}</div><p className="muted">{customised} with no preset (fully customised)</p></div>
      <div className="card ot-glass"><p className="muted">Default for new stores</p><div className="price" style={{fontSize:26}}>{themes.find(t=>t.isDefault)?.name||'—'}</div><p className="muted">Change it with “Activate” on any enabled theme. Customize edits the Active one.</p></div>
    </div>
    {msg&&<p role="status" aria-live="polite" className="card" style={{marginTop:14,borderColor:'#86efac',background:'#f0fdf4'}}>{msg}</p>}
    {err&&<p role="alert" className="card" style={{marginTop:14,borderColor:'#fca5a5',background:'#fef2f2',color:'#991b1b'}}>{err}</p>}
    <div className="row" style={{marginTop:18,gap:10,flexWrap:'wrap'}}>
      <input className="input" style={{maxWidth:'min(320px,100%)',flex:'1 1 200px',minWidth:0}} aria-label="Search themes" placeholder="Search themes…" value={q} onChange={e=>setQ(e.target.value)}/>
      {(['all','enabled','custom','default','used'] as const).map(f=><button key={f} className="ot-chip" aria-pressed={filter===f} onClick={()=>setFilter(f)}>{f[0].toUpperCase()+f.slice(1)}</button>)}
      <span className="muted" style={{fontSize:12.5}}>{shown.length} of {themes.length} shown</span>
      <span style={{display:'flex',gap:8,flex:'1 1 260px',maxWidth:'min(340px,100%)',minWidth:0}}>
      <input ref={pwRef} className="input" type={showPw?'text':'password'} autoComplete="current-password" value={pw} onChange={e=>setPw(e.target.value)} placeholder="Password to confirm changes" aria-label="Your password to confirm theme changes" style={{flex:1,minWidth:0,minHeight:44,margin:0,fontSize:16}}/>
      <button type="button" className="ot-btn" aria-pressed={showPw} onClick={()=>setShowPw(v=>!v)} style={{minHeight:44,minWidth:64,flex:'none',borderRadius:12,fontWeight:700}}>{showPw?'Hide':'Show'}</button></span>
      <button className="btn ot-gold" onClick={()=>startEdit()}>+ New custom theme</button>
    </div>

    {editing&&<div ref={editorRef} className="card ot-glass" style={{marginTop:16,scrollMarginTop:90}}>
      <h2 style={{marginTop:0}}>{editing==='new'?'New custom theme':`Edit theme`}</h2>
      <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(280px,100%),1fr))',gap:18}}>
        <div style={{display:'grid',gap:10}}>
          <div><label>Theme name</label><input ref={nameRef} className="input" value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="e.g. Ocean Breeze"/></div>
          <div><label>Description</label><input className="input" value={form.desc} onChange={e=>setForm({...form,desc:e.target.value})} placeholder="Who is this theme for?"/></div>
          <div className="grid" style={{gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:10}}>{color('primary','Primary')}{color('accent','Accent')}{color('background','Background')}{color('text','Text')}</div>
          <div><label>Font</label><CustomSelect className="input" value={form.theme.font} onChange={e=>setT('font',e.target.value)}>{[...new Set([form.theme.font,...FONTS])].map(f=><option key={f} value={f}>{f}</option>)}</CustomSelect></div>
          <div className="grid" style={{gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:10}}>
            <div><label>Header</label><CustomSelect className="input" value={form.theme.headerStyle} onChange={e=>setT('headerStyle',e.target.value)}><option value="classic">Classic</option><option value="dark">Dark</option><option value="centered">Centered</option><option value="minimal">Minimal</option></CustomSelect></div>
            <div><label>Cards</label><CustomSelect className="input" value={form.theme.cardStyle} onChange={e=>setT('cardStyle',e.target.value)}><option value="soft">Soft</option><option value="sharp">Sharp</option><option value="round">Round</option><option value="flat">Flat (Minimal)</option></CustomSelect></div>
            <div><label>Radius</label><input className="input" type="number" min={0} max={40} value={form.theme.radius} onChange={e=>setT('radius',Number(e.target.value))}/></div>
          </div>
          <div className="row" style={{gap:8}}>
            {badHex.length>0&&<p style={{color:'#b91c1c',fontSize:12.5,margin:0}}>Enter #rrggbb for: {badHex.join(', ')}</p>}
          {badHex.length===0&&ratio>0&&ratio<4.5&&<p style={{color:'#b45309',fontSize:12.5,margin:0}}>⚠ Text/background contrast is {ratio.toFixed(1)}:1 — below 4.5:1, hard to read.</p>}
          {badHex.length===0&&ratio>=4.5&&<p style={{color:'#15803d',fontSize:12.5,margin:0}}>✓ Text contrast {ratio.toFixed(1)}:1 — readable.</p>}
            <button className="btn ot-gold" disabled={!!busy||badHex.length>0} onClick={()=>act(editing==='new'?'create':'update',editing==='new'?{input:form}:{key:editing,input:form},'save')}>{busy==='save'?'Saving…':'Save theme'}</button>
            <button className="ot-btn" onClick={()=>setEditing(null)}>Cancel</button>
          </div>
        </div>
        <div><label>Preview</label><Preview t={{...form.theme,preset:undefined}}/></div>
      </div>
    </div>}

    {(()=>{const sel=shown.find(t=>t.key===selected)||shown.find(t=>t.isDefault)||shown[0];return shown.length>0&&sel&&<div style={{display:'grid',gridTemplateColumns:'minmax(0,344px) minmax(0,1fr)',gap:16,marginTop:18,alignItems:'start'}} className="ot-themes-wrap">
      <aside aria-label="Themes" className="card ot-glass" style={{padding:12,position:'sticky',top:12,maxHeight:'calc(100dvh - 24px)',overflow:'auto',minWidth:0}}>
        <h2 style={{margin:'2px 4px 10px',fontSize:18}}>Themes</h2>
        <div style={{display:'grid',gap:6}}>
        {shown.map(t=><div key={t.key} className={[t.isDefault?'ot-active-row':'',sel.key===t.key?'ot-sel-row':''].join(' ')||undefined} style={{display:'flex',alignItems:'center',gap:8,padding:6,borderRadius:14,minWidth:0,border:t.isDefault?'1px solid #65a30d':'1px solid transparent',background:sel.key===t.key?'#f7fee7':'transparent'}}>
          <button type="button" aria-pressed={sel.key===t.key} onClick={()=>setSelected(t.key)} style={{flex:1,minWidth:0,display:'flex',alignItems:'center',gap:10,background:'none',border:0,cursor:'pointer',textAlign:'left',color:'inherit',font:'inherit',minHeight:44,padding:4}}>
            <span style={{width:34,height:34,flex:'none',borderRadius:9,background:`linear-gradient(135deg,${t.theme.primary},${t.theme.accent})`}}/>
            <span style={{display:'grid',gap:2,minWidth:0}}><b style={{whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{t.name}</b>
            {t.isDefault?<span style={{fontSize:12,fontWeight:800,color:'#3f6212'}}>● Active (default)</span>
             :<span style={{fontSize:12,opacity:.65}}>{t.enabled?'Enabled':'Disabled'} · {t.usage} store{t.usage===1?'':'s'}</span>}</span>
          </button>
          {!t.isDefault&&<button type="button" className="ot-btn" style={{minHeight:44,borderRadius:999,flex:'none'}} disabled={!!busy||!t.enabled} title={!t.enabled?'Enable this theme first':undefined} onClick={()=>act('setDefault',{key:t.key},'def'+t.key)}>{busy==='def'+t.key?'Activating…':!t.enabled?'Enable first':'Activate'}</button>}
          {t.isDefault&&<button type="button" className="btn" style={{minHeight:44,borderRadius:999,background:'#65a30d',color:'#fff',fontWeight:800,padding:'8px 16px'}} onClick={()=>startEdit(t)}>Customize</button>}
        </div>)}
        </div>
      </aside>
      <main className="card ot-glass" style={{padding:16,minWidth:0,opacity:sel.enabled?1:.75}}>
        <div className="row" style={{gap:12,flexWrap:'wrap',alignItems:'center',marginBottom:12}}>
          <div style={{flex:1,minWidth:'min(220px,100%)'}}><h2 style={{margin:0,fontSize:24}}>{sel.name}</h2>
          <p className="muted" style={{margin:'2px 0 0'}}>{sel.desc||'—'}</p></div>
          {sel.isDefault&&<span style={{fontWeight:800,color:'#3f6212'}}>● Active</span>}
          {!sel.isDefault&&<button type="button" className="ot-btn" style={{minHeight:48,borderRadius:999,padding:'10px 22px',fontWeight:800}} disabled={!!busy||!sel.enabled} title={!sel.enabled?'Enable this theme first':undefined} onClick={()=>act('setDefault',{key:sel.key},'def'+sel.key)}>{busy==='def'+sel.key?'Activating…':!sel.enabled?'Enable first':'Activate'}</button>}
          {sel.isDefault&&<button type="button" className="btn" style={{minHeight:48,borderRadius:999,background:'#65a30d',color:'#fff',fontWeight:800,padding:'10px 22px'}} onClick={()=>startEdit(sel)}>Customize</button>}
        </div>
        <Preview t={sel.theme}/>
        <div className="row" style={{gap:6,flexWrap:'wrap',marginTop:12}}>
          <span className="pill">{sel.builtin?'built-in':'custom'}</span>
          <span className="pill">{sel.enabled?'enabled':'disabled'}</span>
          <span className="pill">{sel.usage} store{sel.usage===1?'':'s'}</span>
          <span className="pill">default v{sel.version||1}</span>
          {(['primary','accent','background','text'] as const).map(k=><span key={k} className="ot-swatch" title={`${k}: ${sel.theme[k]}`} style={{background:sel.theme[k]}}/>)}
        </div>
        <div className="row" style={{gap:6,flexWrap:'wrap',marginTop:12}}>
          <button className="ot-btn" disabled={!!busy} onClick={()=>act('duplicate',{key:sel.key},'dup'+sel.key)}>Duplicate</button>
          <button className="ot-btn" disabled={!!busy||(sel.enabled&&sel.isDefault)} title={sel.enabled&&sel.isDefault?'The active theme cannot be disabled — activate another first':undefined} onClick={()=>act('toggle',{key:sel.key,enabled:!sel.enabled},'tog'+sel.key)}>{sel.enabled?'Disable':'Enable'}</button>
          {sel.builtin&&<button className="ot-btn" disabled={!!busy} onClick={async()=>{if(await confirm({title:`Reset “${sel.name}” to its built-in defaults?`,description:'Any edits you made to this built-in theme will be discarded. Stores already using it keep their current look until the theme is applied again.',confirmLabel:'Reset theme',danger:true}))act('reset',{key:sel.key},'res'+sel.key)}}>Reset</button>}
          {!sel.builtin&&<button className="ot-btn ot-danger" disabled={!!busy||sel.isDefault||sel.usage>0} onClick={async()=>{if(await confirm({title:`Delete custom theme “${sel.name}”?`,description:'This theme disappears from the catalog and pickers. This cannot be undone.',confirmLabel:'Delete theme',danger:true}))act('delete',{key:sel.key},'del'+sel.key)}}>Delete</button>}
        </div>
        {stores.filter(x=>x.preset===sel.key).length>0&&<p className="muted" style={{fontSize:12.5,marginTop:8}}>
          Used by: {stores.filter(x=>x.preset===sel.key).slice(0,6).map(x=>x.name).join(', ')}{stores.filter(x=>x.preset===sel.key).length>6?'…':''}</p>}
      </main>
    </div>})()}
    <style>{`.ot-sel-row>.ot-btn,.ot-sel-row>.btn{display:none} @media (max-width:820px){.ot-themes-wrap{grid-template-columns:minmax(0,1fr)!important}.ot-themes-wrap>aside{position:static!important;max-height:none!important;order:2}.ot-themes-wrap>main{order:1}.ot-themes-wrap aside>div{display:grid}.ot-active-row{order:-1}.ot-stats{display:none!important}.ot-themes-wrap .ot-btn,.ot-themes-wrap .btn{padding-left:10px;padding-right:10px}}`}</style>
    {shown.length===0&&<p className="muted" style={{marginTop:18}}>No themes match. <button className="ot-btn" onClick={()=>{setQ('');setFilter('all')}}>Clear search & filters</button></p>}
  </div>;
}
