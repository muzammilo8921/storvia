'use client';
import CustomSelect from './custom-select';
// Colors & fonts panel for the theme editor (agent 47): validated hex pickers,
// one-click palettes, WCAG contrast warnings, body+heading fonts (Google Fonts
// actually loaded), sizes and heading weight. Controlled: parent owns `theme`.
import {COLOR_FIELDS,COLOR_PALETTES,FONT_OPTIONS,contrastRatio,googleFontsHref,isHexColor,isKnownFont,normalizeHex} from '@/lib/theme-editor';
/* Corrupt stored theme (null theme, object colour/font, bodySize
   "abc"/9999, headingWeight 500) crashed or showed blank selects
   and "abcpx" labels (next52 probe). Normalise for display; the
   parent state is only changed when the seller edits a field. */
/* A corrupt 300-char font string printed in full in both font
   pickers (next59 probe); real font stacks are short. */
const txt=(v:any,fb='')=>typeof v==='string'&&v.trim()&&v.trim().length<=80?v:fb;
const numIn=(v:any,min:number,max:number,fb:number)=>{
 const n=typeof v==='boolean'||v==null||typeof v==='object'?NaN:Number(v);
 return Number.isFinite(n)?Math.min(max,Math.max(min,Math.round(n))):fb;};
export function ThemeColorsFonts({theme:themeRaw,set}:{theme:any;set:(k:string,v:any)=>void}){
 const theme=themeRaw&&typeof themeRaw==='object'&&!Array.isArray(themeRaw)?themeRaw:{};
 const font=txt(theme.font,FONT_OPTIONS[0].value);
 const headingFont=txt(theme.headingFont,font);
 const bodySize=numIn(theme.bodySize,12,20,16);
 const headingSize=numIn(theme.headingSize,20,64,34);
 const headingWeight=[400,600,700,800,900].includes(numIn(theme.headingWeight,0,9999,800))
  ?numIn(theme.headingWeight,0,9999,800):800;
 const href=googleFontsHref(font,headingFont);
 /* next99 probe: accent=white (prices/links white-on-white) and
    surface=body-text colour (card text invisible) warned about
    nothing — only text/muted on background were checked. Accent
    is large/bold price text, so 3:1 (every built-in palette
    passes); body pairs stay 4.5:1. Fallback per field: a missing
    buttonText is white, not near-black, so its warning was
    computed against the wrong colour. */
 const fb=(k:string)=>COLOR_FIELDS.find(f=>f.key===k)?.fallback||'#111827';
 const pairs:[string,string,string,number][]=[
  ['text','background','Body text on background',4.5],
  ['text','surface','Body text on cards',4.5],
  ['muted','background','Muted text on background',4.5],
  ['muted','surface','Muted text on cards',4.5],
  ['accent','background','Prices/links on background',3],
  ['accent','surface','Prices/links on cards',3],
  ['buttonText','accent','Button text on accent',4.5],
  ['#ffffff','primary','White on primary (header/footer)',4.5]];
 const warnings=pairs.map(([a,b,label,min])=>{const fg=a.startsWith('#')?a:normalizeHex(theme[a],fb(a));const bg=normalizeHex(theme[b],fb(b));return{label,ratio:contrastRatio(fg,bg),min}}).filter(w=>w.ratio<w.min);
 return <div>
  {href&&<link rel="stylesheet" href={href}/>}
  <h3 style={{marginBottom:4}}>Colors</h3>
  <p className="muted" style={{marginTop:0}}>Pick a palette or set every color yourself. Changes preview live; nothing is saved until you press Save theme.</p>
  <div className="row" style={{flexWrap:'wrap',gap:8,marginBottom:16}}>
   {COLOR_PALETTES.map(p=>{const active=Object.entries(p.colors).every(([k,v])=>normalizeHex(theme[k],'')===normalizeHex(v,''));return <button key={p.name} type="button" className={'btn secondary small sv-te-palette'+(active?' is-active':'')} title={p.name} aria-pressed={active} style={{minHeight:48}}
     onClick={()=>{for(const [k,v] of Object.entries(p.colors))set(k,v)}}>
     <span className="row" style={{gap:8}}>{[p.colors.primary,p.colors.accent,p.colors.background].map((c,i)=>
       <span key={i} style={{width:14,height:14,borderRadius:4,background:c,border:'1px solid #ddd',display:'inline-block'}}/>)}</span>{p.name}{active?' ✓':''}</button>})}
  </div>
  <div className="form-grid">
   {COLOR_FIELDS.map(f=>{const raw=typeof theme[f.key]==='string'?theme[f.key]:f.fallback;const valid=isHexColor(raw);return <div key={f.key}>
    <label>{f.label}</label>
    <div className="row">
     <input type="color" aria-label={f.label} value={normalizeHex(raw,f.fallback)} onChange={e=>set(f.key,e.target.value)} style={{width:52,height:44,border:0,background:'none',flexShrink:0}}/>
     <input className="input" aria-label={`${f.label} hex value`} style={{flex:1,...(valid?{}:{borderColor:'#dc2626'})}} value={raw} placeholder={f.fallback}
       onChange={e=>set(f.key,e.target.value)} onBlur={e=>set(f.key,normalizeHex(e.target.value,f.fallback))}/>
    </div>
    {!valid&&<span style={{color:'#dc2626',fontSize:13}}>Use a hex color like {f.fallback} — it resets when you leave the field.</span>}
   </div>})}
  </div>
  {warnings.length>0&&<div className="error" style={{marginTop:16}}>Low contrast (hard to read): {warnings.map(w=>`${w.label} ${w.ratio}:1 (needs ${w.min}:1)`).join(' · ')}</div>}
  <h3 style={{marginBottom:8}}>Fonts</h3>
  <div className="form-grid">
   <div><label>Body font</label>
    <CustomSelect className="input" aria-label="Body font" value={font} onChange={e=>set('font',e.target.value)}>
     {!isKnownFont(font)&&<option value={font}>{font} (custom)</option>}{FONT_OPTIONS.map(f=><option key={f.value} value={f.value}>{f.label} ({f.kind})</option>)}
    </CustomSelect>
    <p style={{fontFamily:font,margin:'8px 0 0'}}>The quick brown fox — Rs 1,299</p></div>
   <div><label>Heading font</label>
    <CustomSelect className="input" aria-label="Heading font" value={headingFont} onChange={e=>set('headingFont',e.target.value)}>
     {!isKnownFont(headingFont)&&<option value={headingFont}>{headingFont} (custom)</option>}{FONT_OPTIONS.map(f=><option key={f.value} value={f.value}>{f.label} ({f.kind})</option>)}
    </CustomSelect>
    <p style={{fontFamily:headingFont,fontWeight:headingWeight,fontSize:20,margin:'8px 0 0'}}>New Collection</p></div>
   <div><label>Body text size: {bodySize}px</label>
    <input type="range" aria-label="Body text size" min={12} max={20} value={bodySize} onChange={e=>set('bodySize',Number(e.target.value))} style={{width:'100%',minHeight:44}}/></div>
   <div><label>Heading size: {headingSize}px</label>
    <input type="range" aria-label="Heading size" min={20} max={64} value={headingSize} onChange={e=>set('headingSize',Number(e.target.value))} style={{width:'100%',minHeight:44}}/></div>
   <div><label>Heading weight</label>
    <CustomSelect className="input" aria-label="Heading weight" value={headingWeight} onChange={e=>set('headingWeight',Number(e.target.value))}>
     {[400,600,700,800,900].map(w=><option key={w} value={w}>{w}</option>)}
    </CustomSelect></div>
  </div>
 </div>;
}
