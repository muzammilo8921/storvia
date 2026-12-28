'use client';
import CustomSelect from './custom-select';
// Colors & fonts panel for the theme editor (agent 47): validated hex pickers,
// one-click palettes, WCAG contrast warnings, body+heading fonts (Google Fonts
// actually loaded), sizes and heading weight. Controlled: parent owns `theme`.
import {COLOR_FIELDS,COLOR_PALETTES,FONT_OPTIONS,contrastRatio,googleFontsHref,isHexColor,isKnownFont,normalizeHex} from '@/lib/theme-editor';
export function ThemeColorsFonts({theme,set}:{theme:any;set:(k:string,v:any)=>void}){
 const href=googleFontsHref(theme.font,theme.headingFont||theme.font);
 const pairs:[string,string,string][]=[['text','background','Body text on background'],['muted','background','Muted text on background'],['buttonText','accent','Button text on accent'],['#ffffff','primary','White on primary (header/footer)']];
 const warnings=pairs.map(([a,b,label])=>{const fg=a.startsWith('#')?a:normalizeHex(theme[a],'#111827');const bg=normalizeHex(theme[b],'#ffffff');return{label,ratio:contrastRatio(fg,bg)}}).filter(w=>w.ratio<4.5);
 return <div>
  {href&&<link rel="stylesheet" href={href}/>}
  <h3 style={{marginBottom:4}}>Colors</h3>
  <p className="muted" style={{marginTop:0}}>Pick a palette or set every color yourself. Changes preview live; nothing is saved until you press Save theme.</p>
  <div className="row" style={{flexWrap:'wrap',gap:8,marginBottom:16}}>
   {COLOR_PALETTES.map(p=>{const active=Object.entries(p.colors).every(([k,v])=>normalizeHex(theme[k],'')===normalizeHex(v,''));return <button key={p.name} type="button" className={'btn secondary small sv-te-palette'+(active?' is-active':'')} title={p.name} aria-pressed={active} style={{minHeight:44}}
     onClick={()=>{for(const [k,v] of Object.entries(p.colors))set(k,v)}}>
     <span className="row" style={{gap:3}}>{[p.colors.primary,p.colors.accent,p.colors.background].map((c,i)=>
       <span key={i} style={{width:14,height:14,borderRadius:4,background:c,border:'1px solid #ddd',display:'inline-block'}}/>)}</span>{p.name}{active?' ✓':''}</button>})}
  </div>
  <div className="form-grid">
   {COLOR_FIELDS.map(f=>{const raw=theme[f.key]??f.fallback;const valid=isHexColor(raw);return <div key={f.key}>
    <label>{f.label}</label>
    <div className="row">
     <input type="color" aria-label={f.label} value={normalizeHex(raw,f.fallback)} onChange={e=>set(f.key,e.target.value)} style={{width:52,height:44,border:0,background:'none',flexShrink:0}}/>
     <input className="input" aria-label={`${f.label} hex value`} style={{flex:1,...(valid?{}:{borderColor:'#dc2626'})}} value={raw} placeholder={f.fallback}
       onChange={e=>set(f.key,e.target.value)} onBlur={e=>set(f.key,normalizeHex(e.target.value,f.fallback))}/>
    </div>
    {!valid&&<span style={{color:'#dc2626',fontSize:12}}>Use a hex color like {f.fallback} — it resets when you leave the field.</span>}
   </div>})}
  </div>
  {warnings.length>0&&<div className="error" style={{marginTop:12}}>Low contrast (hard to read, WCAG needs 4.5:1): {warnings.map(w=>`${w.label} ${w.ratio}:1`).join(' · ')}</div>}
  <h3 style={{marginBottom:4}}>Fonts</h3>
  <div className="form-grid">
   <div><label>Body font</label>
    <CustomSelect className="input" aria-label="Body font" value={theme.font} onChange={e=>set('font',e.target.value)}>
     {!isKnownFont(theme.font)&&<option value={theme.font}>{theme.font} (custom)</option>}{FONT_OPTIONS.map(f=><option key={f.value} value={f.value}>{f.label} ({f.kind})</option>)}
    </CustomSelect>
    <p style={{fontFamily:theme.font,margin:'8px 0 0'}}>The quick brown fox — Rs 1,299</p></div>
   <div><label>Heading font</label>
    <CustomSelect className="input" aria-label="Heading font" value={theme.headingFont||theme.font} onChange={e=>set('headingFont',e.target.value)}>
     {!isKnownFont(theme.headingFont||theme.font)&&<option value={theme.headingFont||theme.font}>{theme.headingFont||theme.font} (custom)</option>}{FONT_OPTIONS.map(f=><option key={f.value} value={f.value}>{f.label} ({f.kind})</option>)}
    </CustomSelect>
    <p style={{fontFamily:theme.headingFont||theme.font,fontWeight:theme.headingWeight||800,fontSize:22,margin:'8px 0 0'}}>New Collection</p></div>
   <div><label>Body text size: {theme.bodySize??16}px</label>
    <input type="range" aria-label="Body text size" min={12} max={20} value={theme.bodySize??16} onChange={e=>set('bodySize',Number(e.target.value))} style={{width:'100%',minHeight:44}}/></div>
   <div><label>Heading size: {theme.headingSize??34}px</label>
    <input type="range" aria-label="Heading size" min={20} max={64} value={theme.headingSize??34} onChange={e=>set('headingSize',Number(e.target.value))} style={{width:'100%',minHeight:44}}/></div>
   <div><label>Heading weight</label>
    <CustomSelect className="input" aria-label="Heading weight" value={theme.headingWeight??800} onChange={e=>set('headingWeight',Number(e.target.value))}>
     {[400,600,700,800,900].map(w=><option key={w} value={w}>{w}</option>)}
    </CustomSelect></div>
  </div>
 </div>;
}
