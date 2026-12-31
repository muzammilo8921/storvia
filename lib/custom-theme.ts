// Custom AI sections + custom theme import/export (user req 2026-12-22).
// Pure helpers shared by the theme editor (client) and storefront (server).
// Drafts/library live server-side (lib/theme-drafts.ts); these helpers only
// validate/convert documents before they are saved as drafts.
import {SECTION_TYPES,normalizeSections,type Section} from './sections';
import {sanitizeHtml} from './sanitize';
import {escapeHtml} from './utils';

/* ---------------- store variables in custom HTML ---------------- */
/** Replace {{store.name}} / {{store.currency}} (escaped) before sanitizing. */
export function applyStoreVars(html:string,vars:{name:string;currency:string}):string{
 return String(html||'')
  .replace(/\{\{\s*store\.name\s*\}\}/g,escapeHtml(vars.name||''))
  .replace(/\{\{\s*store\.currency\s*\}\}/g,escapeHtml(vars.currency||'Rs'));
}

/* ---------------- pasted / uploaded section code ---------------- */
export type ExtractedCode={html:string;css:string;hadStyle:boolean;hadScript:boolean;hadDocument:boolean};
/**
 * Turn whatever an AI (or an .html file) gave the seller into Storvia's
 * html + css fields: <style> blocks move to the CSS field (the sanitizer
 * drops <style> inside HTML), full documents unwrap to their <body>,
 * scripts are reported so the UI can say honestly that they were removed.
 */
export function extractSectionCode(raw:string):ExtractedCode{
 let s=String(raw||'');
 // Strip a markdown code fence if the AI wrapped its answer in one.
 const fence=s.trim().match(/^```(?:html)?\s*\n([\s\S]*?)\n?```$/i);
 if(fence)s=fence[1];
 const hadDocument=/<!doctype|<html[\s>]/i.test(s);
 const body=s.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
 if(body)s=body[1];
 const cssParts:string[]=[];
 s=s.replace(/<style[^>]*>([\s\S]*?)<\/style>/gi,(_m,css)=>{cssParts.push(String(css).trim());return '';});
 const hadScript=/<script[\s>]|<iframe[\s>]|\son[a-z]+\s*=/i.test(s);
 s=s.replace(/<script[\s\S]*?<\/script>/gi,'').replace(/<link[^>]*>/gi,'')
    .replace(/<\/?(?:html|head|body)[^>]*>/gi,'');
 return {html:s.trim().slice(0,20000),css:cssParts.join('\n').slice(0,10000),
  hadStyle:cssParts.length>0,hadScript,hadDocument};
}

/* ---------------- AI prompts (copy-paste for any AI) ---------------- */
export const AI_SECTION_PROMPT=`Design ONE beautiful, responsive e-commerce homepage section for my Storvia store.

Reply with ONLY one self-contained HTML block — no explanation, no markdown fences:
- Use inline style="..." attributes for ALL styling (no <style> tag, no external CSS/JS files, no JavaScript, no <script>, no <iframe>, no form).
- Mobile friendly: use flex/grid with flex-wrap, max-width:1100px;margin:0 auto, padding, and font sizes that work on a 390px phone.
- Use placeholder image URLs from https://images.unsplash.com (real photo URLs) with alt text and border-radius.
- Buttons should be <a href="/shop" style="...">Shop now</a> style links.
- You may use these Storvia variables — they are replaced automatically when the section is shown:
  {{store.name}} = my store's name, {{store.currency}} = my currency symbol (e.g. Rs). Example: "Welcome to {{store.name}}" or "{{store.currency}} 1,999".
- Keep it under 150 lines. Make it look premium: good spacing, one clear heading, one call-to-action.

Section I want: [DESCRIBE IT HERE — e.g. "a sale banner with 3 offer cards", "why shop with us with 4 features", "a big hero with image right and text left"]`;

export const AI_THEME_PROMPT=`Design a complete Storvia store theme and reply with ONLY valid JSON (no explanation, no markdown fences) in exactly this shape:

{
  "name": "My Theme Name",
  "theme": {
    "themeName": "My Theme Name",
    "primary": "#111827", "accent": "#65a30d", "background": "#ffffff", "text": "#111827",
    "buttonText": "#ffffff", "surface": "#ffffff", "muted": "#6b7280",
    "font": "Inter, system-ui, sans-serif", "headingFont": "Inter, system-ui, sans-serif",
    "headerStyle": "classic", "cardStyle": "soft", "radius": 18,
    "announcement": "Free delivery on orders over Rs 5,000",
    "heroTitle": "Welcome to our store", "heroText": "Quality products, honest prices.",
    "heroImage": "/themes/minimal.webp",
    "currency": "Rs"
  },
  "sections": [
    {"type":"hero","title":"Welcome","text":"Short hero text","enabled":true,"image":"","settings":{"buttonText":"Shop now","buttonLink":"/shop"}},
    {"type":"featured","title":"Featured","text":"Our best picks","enabled":true,"settings":{"limit":"4"}},
    {"type":"custom","title":"My AI section","text":"","enabled":true,
     "html":"<div style=\\"padding:40px;text-align:center\\"><h2>Welcome to {{store.name}}</h2></div>","css":""},
    {"type":"newsletter","title":"Newsletter","text":"Get offers first","enabled":true,"settings":{"buttonText":"Subscribe"}}
  ]
}

Rules:
- Colors must be hex like "#65a30d". headerStyle: classic|dark|centered|minimal. cardStyle: soft|sharp|round|flat. radius: 0-40.
- Section "type" must be one of: ${SECTION_TYPES.join(', ')}.
- Each section: title (max 200 chars), text (use "\\n" lines; multicolumn/faq/testimonials/logo-list use one "Heading — description" per line), enabled true/false, optional image URL, optional collectionSlug (featured-collection), optional settings (string values only, e.g. buttonText, buttonLink, limit, align, bg, textColor).
- "custom" sections: html with inline style="..." only (no <script>, no <iframe>, no external files); {{store.name}} and {{store.currency}} variables are replaced automatically. Optional "css" is scoped to that section.
- 4-8 sections, in the order they should appear on the home page. Make colors/fonts/sections match this style: [DESCRIBE YOUR STYLE HERE — e.g. "fresh green grocery store", "luxury black and gold watches"]`;

/* ---------------- theme JSON export / import ---------------- */
export type ThemeDraft={id:string;name:string;createdAt:string;
 theme:any;sections:Section[];header?:any;footer?:any};
export type SavedCustomSection={id:string;name:string;html:string;css:string;
 settings?:Record<string,string>;createdAt:string};

export function exportThemeJson(name:string,theme:any,sections:Section[],
 header?:any,footer?:any):string{
 const {header:_h,footer:_f,menus:_m,...cleanTheme}=theme||{};
 return JSON.stringify({format:'storvia-theme',version:1,name,
  exportedAt:new Date().toISOString(),theme:cleanTheme,sections,
  ...(header?{header}:{}),...(footer?{footer}:{})},null,2);
}

const HEX=/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const COLOR_KEYS=['primary','accent','background','text','buttonText','surface','muted'];
const STR_CAPS:Record<string,number>={themeName:80,font:120,headingFont:120,
 announcement:600,announcementLink:500,announcementBg:50,announcementFg:50,
 heroTitle:200,heroText:1000,heroImage:2000,currency:10,preset:40};
export type ThemeImportResult=
 |{ok:true;name:string;theme:any;sections:Section[];header?:any;footer?:any;notes:string[]}
 |{ok:false;error:string};

/** Validate an imported/pasted theme (object or JSON text). Clear errors. */
export function validateThemeJson(input:unknown):ThemeImportResult{
 let data:any=input;
 if(typeof input==='string'){
  if(input.length>1024*1024)
   return{ok:false,error:'Theme JSON is too large (max 1 MB).'};
  const text=input.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'');
  if(!text)return{ok:false,error:'Paste the theme JSON first — the box is empty.'};
  try{data=JSON.parse(text);}
  catch(e:any){return{ok:false,error:`That is not valid JSON (${e?.message||'parse error'}). Ask the AI to reply with JSON only, no explanation.`};}
 }
 if(!data||typeof data!=='object'||Array.isArray(data))
  return{ok:false,error:'Theme JSON must be an object like {"name":…,"theme":{…},"sections":[…]}.'};
 // Accept {theme,sections}, {settings,sections} or a bare {sections}.
 const rawTheme=data.theme??data.settings??{};
 if(rawTheme==null||typeof rawTheme!=='object'||Array.isArray(rawTheme))
  return{ok:false,error:'"theme" must be an object of colors/fonts/settings.'};
 if(!Array.isArray(data.sections))
  return{ok:false,error:'"sections" is missing — a theme needs a "sections" array (see the AI prompt / docs for the format).'};
 if(data.sections.length===0)
  return{ok:false,error:'"sections" is empty — add at least one section.'};
 if(data.sections.length>40)
  return{ok:false,error:`Too many sections (${data.sections.length}) — maximum is 40.`};
 const notes:string[]=[];
 const theme:any={};
 for(const k of COLOR_KEYS){
  if(rawTheme[k]==null)continue;
  if(typeof rawTheme[k]!=='string'||!HEX.test(rawTheme[k].trim()))
   return{ok:false,error:`theme.${k} must be a hex color like "#65a30d" (got ${JSON.stringify(rawTheme[k])}).`};
  theme[k]=rawTheme[k].trim();
 }
 for(const [k,cap] of Object.entries(STR_CAPS)){
  if(rawTheme[k]==null)continue;
  if(typeof rawTheme[k]!=='string')
   return{ok:false,error:`theme.${k} must be text.`};
  theme[k]=rawTheme[k].slice(0,cap);
 }
 if(rawTheme.headerStyle!=null){
  if(!['classic','dark','centered','minimal'].includes(rawTheme.headerStyle))
   return{ok:false,error:'theme.headerStyle must be classic, dark, centered or minimal.'};
  theme.headerStyle=rawTheme.headerStyle;
 }
 if(rawTheme.cardStyle!=null){
  if(!['soft','sharp','round','flat'].includes(rawTheme.cardStyle))
   return{ok:false,error:'theme.cardStyle must be soft, sharp, round or flat.'};
  theme.cardStyle=rawTheme.cardStyle;
 }
 if(rawTheme.radius!=null){
  const r=Number(rawTheme.radius);
  if(!Number.isFinite(r))return{ok:false,error:'theme.radius must be a number (0-40).'};
  theme.radius=Math.min(40,Math.max(0,r));
 }
 /* Unbounded sizes (headingSize 99999 / bodySize -50) imported as
    fact (next82 probe) — clamp like sanitizeColorsFonts. */
 const clampN=(v:any,min:number,max:number)=>Math.min(max,Math.max(min,Math.round(Number(v))));
 if(rawTheme.bodySize!=null&&Number.isFinite(Number(rawTheme.bodySize)))theme.bodySize=clampN(rawTheme.bodySize,12,20);
 if(rawTheme.headingSize!=null&&Number.isFinite(Number(rawTheme.headingSize)))theme.headingSize=clampN(rawTheme.headingSize,20,64);
 if(rawTheme.headingWeight!=null)theme.headingWeight=[400,600,700,800,900].includes(Number(rawTheme.headingWeight))?Number(rawTheme.headingWeight):800;
 /* announcementBg url(https://evil/pixel) / announcementLink +
    heroImage javascript: imported as-is (next82 probe) — bar
    colours are hex, links/images https or a store path only. */
 for(const k of ['announcementBg','announcementFg']){
  if(theme[k]!=null&&theme[k]!==''&&!HEX.test(String(theme[k]).trim()))
   return{ok:false,error:`theme.${k} must be a hex color like "#111827", or blank.`};
 }
 for(const k of ['announcementLink','heroImage']){
  if(theme[k]!=null&&theme[k]!==''&&!/^(https:\/\/|\/(?![\/\\]))/.test(String(theme[k]).trim()))
   return{ok:false,error:`theme.${k} must be an https:// URL or a path starting with /.`};
 }
 if(typeof rawTheme.announcementOn==='boolean')theme.announcementOn=rawTheme.announcementOn;
 const unknownKeys=Object.keys(rawTheme).filter(k=>!(k in theme)&&
  !['published','publishedAt','header','footer','menus'].includes(k));
 if(unknownKeys.length)notes.push(`Ignored unknown theme settings: ${unknownKeys.slice(0,6).join(', ')}.`);
 for(let i=0;i<data.sections.length;i++){
  const s=data.sections[i];
  if(!s||typeof s!=='object')
   return{ok:false,error:`sections[${i}] must be an object with a "type".`};
  if(!(SECTION_TYPES as readonly string[]).includes(s.type))
   return{ok:false,error:`sections[${i}] has unknown type ${JSON.stringify(s.type)}. Allowed: ${SECTION_TYPES.join(', ')}.`};
 }
 // Fresh ids (imported ids could collide / carry another store's scope class),
 // custom HTML sanitized now so the draft preview is exactly what publishes.
 for(let i=0;i<data.sections.length;i++){
  const img=data.sections[i]?.image;
  if(img&&typeof img==='string'&&img.trim()&&!/^(https:\/\/|\/)/.test(img.trim()))
   return{ok:false,error:`sections[${i}].image must be an https:// URL or a path starting with /.`};
 }
 const sections=normalizeSections(data.sections).map((s,i)=>({
  ...s,id:`imp-${Date.now().toString(36)}-${i}`,
  html:s.type==='custom'?sanitizeHtml(extractSectionCode(s.html||'').html):s.html,
  css:s.type==='custom'
   ?[extractSectionCode(s.html||'').css,s.css||''].filter(Boolean).join('\n').slice(0,10000)
   :s.css,
 }));
 /* name:{...} imported as "[object Object]" (next82 probe). */
 const name=(typeof data.name==='string'&&data.name.trim()?data.name.trim()
  :typeof theme.themeName==='string'&&theme.themeName.trim()?theme.themeName.trim()
  :'Imported theme').slice(0,80);
 theme.themeName=theme.themeName||name;
 theme.preset=theme.preset||'custom';
 const header=(data.header&&typeof data.header==='object'&&!Array.isArray(data.header))?data.header:undefined;
 const footer=(data.footer&&typeof data.footer==='object'&&!Array.isArray(data.footer))?data.footer:undefined;
 return{ok:true,name,theme,sections,header,footer,notes};
}
