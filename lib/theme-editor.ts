import {latinDigits} from './text-fold';
// Theme editor: colors & fonts (agent 47). Single source of truth used by the
// dashboard editor, the theme API validation, and the storefront layout.
export type FontOption={label:string;value:string;google?:string;kind:'sans'|'serif'|'display'|'mono'};
export const FONT_OPTIONS:FontOption[]=[
 {label:'Inter',value:'Inter, system-ui, sans-serif',google:'Inter:wght@400;600;800',kind:'sans'},
 {label:'Poppins',value:"'Poppins', system-ui, sans-serif",google:'Poppins:wght@400;600;800',kind:'sans'},
 {label:'Montserrat',value:"'Montserrat', system-ui, sans-serif",google:'Montserrat:wght@400;600;800',kind:'sans'},
 {label:'Roboto',value:"'Roboto', system-ui, sans-serif",google:'Roboto:wght@400;500;700',kind:'sans'},
 {label:'Open Sans',value:"'Open Sans', system-ui, sans-serif",google:'Open+Sans:wght@400;600;800',kind:'sans'},
 {label:'Lato',value:"'Lato', system-ui, sans-serif",google:'Lato:wght@400;700;900',kind:'sans'},
 {label:'Playfair Display',value:"'Playfair Display', Georgia, serif",google:'Playfair+Display:wght@400;600;800',kind:'serif'},
 {label:'Merriweather',value:"'Merriweather', Georgia, serif",google:'Merriweather:wght@400;700;900',kind:'serif'},
 {label:'Georgia',value:'Georgia, serif',kind:'serif'},
 {label:'DM Serif Display',value:"'DM Serif Display', Georgia, serif",google:'DM+Serif+Display',kind:'display'},
 {label:'Bebas Neue',value:"'Bebas Neue', Impact, sans-serif",google:'Bebas+Neue',kind:'display'},
 {label:'Space Grotesk',value:"'Space Grotesk', system-ui, sans-serif",google:'Space+Grotesk:wght@400;500;700',kind:'display'},
 {label:'JetBrains Mono',value:"'JetBrains Mono', ui-monospace, monospace",google:'JetBrains+Mono:wght@400;700',kind:'mono'},
 {label:'Segoe UI',value:"'Segoe UI', sans-serif",kind:'sans'},
 {label:'Verdana',value:'Verdana, sans-serif',kind:'sans'},
 {label:'Trebuchet MS',value:"'Trebuchet MS', Verdana, system-ui, sans-serif",kind:'sans'},
];
export const COLOR_FIELDS=[
 {key:'primary',label:'Primary (header / footer)',fallback:'#111827'},
 {key:'accent',label:'Accent (buttons / prices)',fallback:'#6d28d9'},
 {key:'buttonText',label:'Button text',fallback:'#ffffff'},
 {key:'background',label:'Page background',fallback:'#ffffff'},
 {key:'surface',label:'Card / surface',fallback:'#ffffff'},
 {key:'text',label:'Body text',fallback:'#111827'},
 {key:'muted',label:'Muted text',fallback:'#6b7280'},
] as const;
export const COLOR_PALETTES:{name:string;colors:Record<string,string>}[]=[
 {name:'Violet Glass',colors:{primary:'#1e1b4b',accent:'#7c3aed',buttonText:'#ffffff',background:'#f5f3ff',surface:'#ffffff',text:'#1e1b4b',muted:'#6d6a8a'}},
 {name:'Emerald Fresh',colors:{primary:'#064e3b',accent:'#059669',buttonText:'#ffffff',background:'#ecfdf5',surface:'#ffffff',text:'#022c22',muted:'#5f7a6e'}},
 {name:'Sunset Bold',colors:{primary:'#7c2d12',accent:'#ea580c',buttonText:'#ffffff',background:'#fff7ed',surface:'#ffffff',text:'#431407',muted:'#8a6a5a'}},
 {name:'Rose Beauty',colors:{primary:'#831843',accent:'#db2777',buttonText:'#ffffff',background:'#fdf2f8',surface:'#ffffff',text:'#500724',muted:'#9d6b84'}},
 {name:'Ocean',colors:{primary:'#0c4a6e',accent:'#0284c7',buttonText:'#ffffff',background:'#f0f9ff',surface:'#ffffff',text:'#082f49',muted:'#5b7d94'}},
 {name:'Dark Luxe',colors:{primary:'#0a0a0a',accent:'#d4af37',buttonText:'#111111',background:'#111111',surface:'#1c1c1c',text:'#f5f5f4',muted:'#a8a29e'}},
 {name:'Mono Minimal',colors:{primary:'#0a0a0a',accent:'#0a0a0a',buttonText:'#ffffff',background:'#ffffff',surface:'#fafafa',text:'#111111',muted:'#737373'}},
 {name:'Sand Atelier',colors:{primary:'#3e3428',accent:'#a67c2e',buttonText:'#ffffff',background:'#faf6ee',surface:'#fffdf7',text:'#2b2318',muted:'#8a7a63'}},
];
/* Pasted colours (next89 probe): palette sites / design tools hand
   over "65a30d" (no #), "#6a3", "65a30dff" (alpha) and
   "rgb(101, 163, 13)" — all read invalid and reset to the fallback
   on blur, losing the colour the seller meant. Accept and
   normalise to #rrggbb; anything else still falls back. */
export const parseColor=(v:any):string|null=>{
 if(typeof v!=='string')return null;
 /* Urdu-keyboard digits (#۶۵a۳۰d) read invalid and reset (next90). */
 const t=latinDigits(v).trim().toLowerCase();
 const rgb=/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*[\d.]+%?)?\s*\)$/.exec(t);
 if(rgb){const p=rgb.slice(1).map(Number);if(p.some(n=>n>255))return null;
  return '#'+p.map(n=>n.toString(16).padStart(2,'0')).join('');}
 const m=/^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(t);if(!m)return null;
 let h=m[1];if(h.length===3)h=h.split('').map(c=>c+c).join('');
 return '#'+h.slice(0,6);};
export const isHexColor=(v:any)=>parseColor(v)!==null;
export function normalizeHex(v:any,fallback:string):string{
 return parseColor(v)||fallback;
}
function luminance(hex:string){const h=normalizeHex(hex,'#000000');const c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(x=>x<=0.03928?x/12.92:Math.pow((x+0.055)/1.055,2.4));return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2]}
export function contrastRatio(a:string,b:string){const [l1,l2]=[luminance(a),luminance(b)].sort((x,y)=>y-x);return Math.round(((l1+0.05)/(l2+0.05))*100)/100}
export const isKnownFont=(v:any)=>FONT_OPTIONS.some(f=>f.value===v);
/** Owner custom themes may carry a free-text font stack; allow safe stacks, block CSS injection. */
export const isSafeFont=(v:any)=>typeof v==='string'&&v.length<=120&&/^[A-Za-z0-9 ,\'"-]+$/.test(v);
export function googleFontsHref(...fontValues:(string|undefined|null)[]):string|null{
 /* Exact-stack match only meant the Elegant/Dark Luxe presets
    ("'Playfair Display', Georgia, 'Times New Roman', serif" — one
    fallback more than the FONT_OPTIONS value) never loaded their
    serif anywhere: live, Customize and the themes list all fell
    back to Georgia, so the atelier identity the seller picked was
    not the one shoppers got (next130 probe). Match the stack's
    FIRST family against the known labels too; only whitelisted
    families ever reach the URL, so a corrupt stack loads nothing. */
 const firstFamily=(v:any)=>typeof v==='string'&&v.length<=160
  ?v.split(',')[0].trim().replace(/^['"]|['"]$/g,'').trim().toLowerCase():'';
 const families=[...new Set(fontValues.map(v=>FONT_OPTIONS.find(f=>
  f.value===v||f.label.toLowerCase()===firstFamily(v))?.google).filter(Boolean))] as string[];
 return families.length?`https://fonts.googleapis.com/css2?${families.map(f=>'family='+f).join('&')}&display=swap`:null;
}
const clamp=(v:any,min:number,max:number,fb:number)=>{const n=typeof v==='boolean'||v==null||v===''||typeof v==='object'?NaN:Number(v);return Number.isFinite(n)?Math.min(max,Math.max(min,Math.round(n))):fb}; /* true->1 radius/size */
/** Return a copy of theme with colors/fonts validated & defaults filled. Safe to render. */
export function sanitizeColorsFonts<T extends Record<string,any>>(theme:T):T{
 const t:any={...(theme&&typeof theme==='object'&&!Array.isArray(theme)?theme:{})};
 for(const f of COLOR_FIELDS)t[f.key]=normalizeHex(t[f.key],f.fallback);
 if(!isSafeFont(t.font))t.font=FONT_OPTIONS[0].value;
 if(!isSafeFont(t.headingFont))t.headingFont=t.font;
 t.bodySize=clamp(t.bodySize,12,20,16);t.headingSize=clamp(t.headingSize,20,64,34);
 t.headingWeight=[400,600,700,800,900].includes(Number(t.headingWeight))?Number(t.headingWeight):800;
 // Layout interpolates these into class names / CSS vars / <style>:
 // non-string or non-numeric stored values must not reach the page.
 t.radius=clamp(t.radius,0,40,18);
 for(const k of ['preset','cardStyle','headerStyle','currency']){
  /* " Dark "/" Sharp " passed the regex with spaces and matched no
     layout class (next50 probe). Trim; styles/preset are lowercase
     keys everywhere they are compared. */
  if(typeof t[k]==='string')t[k]=k==='currency'?t[k].trim():t[k].trim().toLowerCase();
  if(typeof t[k]!=='string'||!/^[A-Za-z0-9 _.-]{1,40}$/.test(t[k]))t[k]=k==='currency'?'Rs':'minimal';}
 /* Wrong-type text fields (heroTitle:{...} in stored JSON) crashed
    the editor/themes preview on render (next44 probe ERROR 500):
    text stays text, anything else is dropped to the fallback. */
 for(const k of ['themeName','heroTitle','heroText','heroImage','buttonText',
  'announcementLink','announcementBg','announcementFg','logoText','storeName'])
  if(t[k]!=null&&typeof t[k]!=='string')delete t[k];
 if(Array.isArray(t.announcement))
  t.announcement=t.announcement.filter((x:any)=>typeof x==='string');
 else if(t.announcement!=null&&typeof t.announcement!=='string')
  delete t.announcement;
 /* Stored "false" (string) is truthy: the announcement bar the
    seller switched off showed in editor + preview (next45).
    Only a real boolean survives; "false" means off. */
 /* "FALSE"/0/'0' were DELETED here, so the editor's annOff never
    saw them and the bar showed again (next50 probe). */
 const annOn=t.announcementOn;
 if(annOn===true||annOn===1||(typeof annOn==='string'&&['true','1'].includes(annOn.trim().toLowerCase())))t.announcementOn=true;
 else if(annOn===false||annOn===0||(typeof annOn==='string'&&['false','0'].includes(annOn.trim().toLowerCase())))t.announcementOn=false;
 else if(annOn!=null&&typeof annOn!=='boolean')
  delete t.announcementOn;
 return t;
}
