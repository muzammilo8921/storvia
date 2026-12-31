// Sections builder catalog + helpers (agent 048).
// Storage shape is unchanged: Store.sections JSON array, validated by
// POST /api/dashboard/[slug]/theme (zod enum of the 15 types below,
// max 40 sections, settings: Record<string,string>). Per-section options
// live in `settings` so no schema/API change is needed.
import type {Section} from './utils';
import {isPublicHttpUrl,isSafeInternalPath} from './url-guard';
export type {Section};
/* String({...}) rendered "[object Object]" as a section title/text
   (next44 probe): only real text/numbers survive coercion. */
// Disabled section/block with wrong-type enabled ("false"/0/"off")
// read as enabled and rendered again (incl. custom HTML). Absent
// keeps legacy enabled; only explicit true-ish is on.
const sectionEnabled=(v:any)=>v===undefined||v===null||v===''
  ||v===true||v===1
  ||(typeof v==='string'&&['true','1'].includes(v.trim().toLowerCase()));
/* Boolean section settings are stored as strings, but each reader
   recognised a different spelling: hideButton "true" showed the
   button, hideSoldOut:true unticked its checkbox, showAverage
   "false" kept the badge (next50 probe). Canonicalise the known
   flags to the one spelling every reader already checks. */
const canonSettings=(raw:any)=>{
 const out=Object.fromEntries(Object.entries(raw).slice(0,20)
  .filter(([,v])=>typeof v==='string'||typeof v==='number'||typeof v==='boolean')
  .map(([k,v])=>[k.slice(0,40),String(v).slice(0,2000)]));
 const on=(v:any)=>v===true||v===1
  ||(typeof v==='string'&&['true','1'].includes(v.trim().toLowerCase()));
 const off=(v:any)=>v===false||v===0
  ||(typeof v==='string'&&['false','0',''].includes(v.trim().toLowerCase()));
 const put=(k:string,onVal:string,offVal:string)=>{
  if(!(k in raw))return;
  if(on(raw[k]))out[k]=onVal;else if(off(raw[k]))out[k]=offVal;};
 put('hideButton','1','');
 put('showViewAll','true','false');
 put('hideSoldOut','true','false');
 put('showCollectionImage','true','false');
 put('showAverage','1','0');
 return out;};
const txt=(v:any,fb='')=>typeof v==='string'?v
 :typeof v==='number'&&Number.isFinite(v)?String(v):fb;

export const SECTION_TYPES=[
 'hero','featured','collections','products','featured-collection','banner',
 'slideshow','richtext','text','multicolumn','testimonials','faq',
 'countdown','newsletter','custom','logo-list',
 'video','image-with-text','gallery','collapsible','featured-product',
] as const;
/** Section types whose repeatable rows are blocks (add/remove/reorder/hide). */
export const BLOCK_TYPES=['multicolumn','faq','testimonials','logo-list','slideshow','collapsible','gallery'] as const;
export const MAX_BLOCKS=50;
export type SectionType=typeof SECTION_TYPES[number];

export type SectionDef={type:SectionType;label:string;desc:string;group:string;
 defaults:Partial<Section>;hint?:string};

export const SECTION_CATALOG:SectionDef[]=[
 {type:'hero',label:'Hero',group:'Header',desc:'Big title, text and button over your hero image',defaults:{title:'Hero',text:''}},
 {type:'banner',label:'Image banner',group:'Header',desc:'Full-width image with heading and button',defaults:{title:'New season is here',text:'Shop the latest drop before it sells out.'}},
 {type:'slideshow',label:'Slideshow',group:'Header',desc:'Image banner (add several for a promo stack)',defaults:{title:'Sale now on',text:'Up to 40% off selected items.'}},
 {type:'featured',label:'Featured products',group:'Products',desc:'Products you marked Featured (falls back to newest)',defaults:{title:'Featured',text:'Our best picks',settings:{limit:'4'}}},
 {type:'products',label:'Product grid',group:'Products',desc:'Newest active products with a View all button',defaults:{title:'Products',text:'Latest arrivals',settings:{limit:'8'}}},
 {type:'featured-collection',label:'Featured collection',group:'Products',desc:'Products from one collection (by its slug)',defaults:{title:'Collection',text:'',settings:{limit:'8'}}},
 {type:'collections',label:'Collection list',group:'Products',desc:'All your collections as cards',defaults:{title:'Collections',text:'Shop by collection'}},
 {type:'richtext',label:'Rich text',group:'Content',desc:'Centered heading + paragraph',defaults:{title:'Our story',text:'Tell customers what makes your store special.'}},
 {type:'text',label:'Text',group:'Content',desc:'Simple heading + paragraph',defaults:{title:'About us',text:''}},
 {type:'multicolumn',label:'Multi-column',group:'Content',desc:'Feature columns (shipping, returns, support…)',defaults:{title:'Why shop with us',text:'Fast delivery — Orders arrive in 2-4 working days\nEasy returns — 7-day hassle-free returns\nCash on Delivery — Pay when your order arrives'},hint:'One column per line: Heading — description'},
 {type:'testimonials',label:'Testimonials',group:'Content',desc:'Customer reviews with star ratings',defaults:{title:'What customers say',text:''},hint:'Add only reviews real customers gave you. One per line: Name, City — review text'},
 {type:'faq',label:'FAQ',group:'Content',desc:'Expandable questions and answers',defaults:{title:'Frequently asked questions',text:'How long is delivery? — 2-4 working days across Pakistan.\nDo you offer Cash on Delivery? — Yes, on every order.'},hint:'One question per line: Question — answer'},
 {type:'countdown',label:'Countdown sale',group:'Marketing',desc:'Live ticking countdown to a sale end date',defaults:{title:'Sale ends soon!',text:'Limited time offer — order today!'}},
 {type:'newsletter',label:'Newsletter',group:'Marketing',desc:'Email signup box (saves real subscribers)',defaults:{title:'Newsletter',text:'Get offers first',settings:{buttonText:'Subscribe',placeholder:'Your email',successText:'Subscribed. Welcome!',note:'No spam — offers and new arrivals only.',style:'card'}},hint:'Settings: buttonText, placeholder, successText, note, style (card|minimal|gradient)'},
 {type:'logo-list',label:'Logo list',group:'Content',desc:'Brand / partner logos in a row',defaults:{title:'As featured in',text:'Brand One\nBrand Two\nBrand Three\nBrand Four'},hint:'One logo per line: Name, or Name | https://image-url'},
 {type:'video',label:'Video',group:'Content',desc:'YouTube or Vimeo video with heading',defaults:{title:'Watch',text:'',settings:{videoUrl:''}},hint:'Paste a YouTube or Vimeo link in section settings.'},
 {type:'image-with-text',label:'Image with text',group:'Content',desc:'Image beside heading, text and button',defaults:{title:'Our story',text:'Tell customers what makes your store special.'}},
 {type:'gallery',label:'Gallery',group:'Content',desc:'Photo grid — one image per block',defaults:{title:'Gallery',text:''},hint:'Add one block per photo.'},
 {type:'collapsible',label:'Collapsible rows',group:'Content',desc:'Expandable rows (shipping, returns, size guide…)',defaults:{title:'Good to know',text:'Shipping — Orders arrive in 2-4 working days.\nReturns — 7-day hassle-free returns.'},hint:'One row per block, or one "Heading — text" per line.'},
 {type:'featured-product',label:'Featured product',group:'Products',desc:'One product, big — pick it in section settings',defaults:{title:'Featured product',text:''}},
 {type:'custom',label:'Custom HTML/CSS',group:'Marketing',desc:'Your own HTML + CSS (scripts removed, CSS auto-scoped)',defaults:{title:'My section',text:'',html:'<h2>Welcome</h2><p>Write anything here.</p>',css:'h2{color:#6d28d9}'}},
];
export const sectionDef=(t:string)=>SECTION_CATALOG.find(d=>d.type===t);

let seq=0;
export function newSection(type:string):Section{
 const def=sectionDef(type);
 const id=`${type}-${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2,6)}`;
 return {id,type:def?def.type:'text',title:def?.defaults.title||'Section',
  text:def?.defaults.text||'',enabled:true,image:'',collectionSlug:'',
  html:def?.defaults.html||'',css:def?.defaults.css||'',
  settings:{...(def?.defaults.settings||{})}};
}
export function duplicateSection(s:Section):Section{
 const c=newSection(s.type);
 const copy=JSON.parse(JSON.stringify(s));
 // Fresh block ids too: duplicated blocks must not share identity with
 // the source section's blocks.
 if(Array.isArray(copy.blocks))copy.blocks=copy.blocks.map((b:any,i:number)=>
  ({...b,id:`blk-${i}-${c.id}`}));
 return {...copy,id:c.id,title:`${txt(s.title,'Section')} (copy)`.slice(0,200)};
}
/** Coerce stored/legacy JSON into safe sections (unique ids, known types). */
export function normalizeSections(raw:any):Section[]{
 if(!Array.isArray(raw))return [];
 const seen=new Set<string>();
 return raw.filter(s=>s&&typeof s==='object').slice(0,40).map((s:any)=>{
  let id=String(s.id||'').slice(0,50)||newSection('text').id;
  if(seen.has(id))id=newSection(String(s.type||'text')).id;
  seen.add(id);
  return {id,type:(SECTION_TYPES as readonly string[]).includes(s.type)?s.type:'text',
   title:txt(s.title,'Section').slice(0,200),text:txt(s.text).slice(0,5000),
   enabled:sectionEnabled(s.enabled),image:txt(s.image).slice(0,2000),
   collectionSlug:txt(s.collectionSlug).slice(0,100),
   html:txt(s.html).slice(0,20000),css:txt(s.css).slice(0,10000),
   settings:(s.settings&&typeof s.settings==='object'&&!Array.isArray(s.settings))
     ?canonSettings(s.settings):{},
   blocks:normalizeBlocks(s.blocks)};
 });
}
export function normalizeBlocks(raw:any){
 if(!Array.isArray(raw))return undefined;
 const seen=new Set<string>();
 const out=raw.filter(b=>b&&typeof b==='object').slice(0,MAX_BLOCKS).map((b:any,i:number)=>{
  let id=String(b.id||'').slice(0,50)||`blk-${i}-${Math.random().toString(36).slice(2,7)}`;
  if(seen.has(id))id=`blk-${i}-${Math.random().toString(36).slice(2,7)}`;
  seen.add(id);
  return{id,title:txt(b.title).slice(0,200),text:txt(b.text).slice(0,2000),
   image:txt(b.image).slice(0,2000),link:txt(b.link).slice(0,500),
   enabled:sectionEnabled(b.enabled)};});
 return out.length?out:undefined;
}
/** Enabled blocks, or rows parsed from legacy newline text (pre-blocks sections). */
export function sectionBlocks(s:Section):{title:string;text:string;image?:string;link?:string}[]{
 if(Array.isArray(s?.blocks)&&s.blocks.length)
  return s.blocks.filter(b=>b&&typeof b==='object'&&sectionEnabled(b.enabled))
   .map(b=>({title:txt(b.title),text:txt(b.text),
     image:txt(b.image),link:txt(b.link)}));
 return txt(s?.text).split('\n').map(l=>l.trim()).filter(Boolean).slice(0,MAX_BLOCKS)
  .map(line=>{const[h,...rest]=line.split(' — ');
   if(s.type==='logo-list'){const[name,img]=line.split('|').map(x=>x.trim());
    return{title:name||'',text:'',image:img||''};}
   if(s.type==='gallery')return{title:'',text:'',image:line};
   return{title:(h||'').trim(),text:rest.join(' — ').trim()};});
}
export const setting=(s:Section,k:string,fallback='')=>{
 const v=(s?.settings&&typeof s.settings==='object'&&!Array.isArray(s.settings))?s.settings[k]:undefined;
 return typeof v==='string'?v:(typeof v==='number'||typeof v==='boolean'?String(v):fallback);};
export const sectionLimit=(s:Section,fallback:number)=>{
 const n=parseInt(setting(s,'limit',''),10);
 return Number.isFinite(n)?Math.min(24,Math.max(1,n)):fallback;};
export const sectionAlign=(s:Section):'left'|'center'|'right'=>{
 const a=setting(s,'align');return a==='center'||a==='right'?a:'left';};
export const sectionPadding=(s:Section)=>{
 const n=parseInt(setting(s,'paddingY',''),10);
 return Number.isFinite(n)?Math.min(120,Math.max(0,n)):0;};
export const sectionBg=(s:Section)=>{
 const c=setting(s,'bg');return /^#[0-9a-fA-F]{3,8}$/.test(c)?c:'';};
/** Only internal paths / https links may be used as a section button. */
export function safeSectionLink(link:string,fallback:string){
 const l=(typeof link==='string'?link:'').trim();
 // Public https only: loopback/userinfo button links probe/phish shoppers
 // (next34 sibling doors; this render choke re-filters stored sections).
 if(isPublicHttpUrl(l,{httpsOnly:true}))return l;
 if(isSafeInternalPath(l)){ // central guard: dot-segment escape (next63)
  // Bare store paths taught by AI prompts (/shop, /cart…) 404 at platform
  // root — rewrite inside this store using the fallback's /s/<slug> base.
  const base=fallback.match(/^\/s\/[^/]+/)?.[0];
  if(base&&!l.startsWith('/s/')&&
   /^\/(shop|cart|checkout|blog|track|collections|pages|product|search|account|wishlist|gift-card)(\/|\?|#|$)/.test(l))
   return base+l;
  return l;
 }
 return fallback;
}
/** YouTube/Vimeo embed URL from a watch/share link, else ''.
   Real seller pastes the old regex rejected (next112 probe): a
   YouTube Live link (youtube.com/live/ID — the sale-live link a
   seller actually shares), watch links where v= is not the first
   param (time_continue/list first), a youtube-nocookie embed
   link copied from another site, and a bare youtube.com/… with
   no scheme. It also accepted lookalike hosts (notyoutube.com,
   evil.example/youtube.com/…) by substring. Parse the URL and
   check the real host; keep the unlisted-Vimeo hash, without
   which that embed refuses to play. */
export function videoEmbedUrl(raw:string):string{
 const l=String(raw||'').trim();
 if(!l)return'';
 let u:URL;
 try{u=new URL(/^[a-z][a-z0-9+.-]*:/i.test(l)?l:'https://'+l)}
 catch{return''}
 if(u.protocol!=='https:'&&u.protocol!=='http:')return'';
 const host=u.hostname.toLowerCase();
 const seg=u.pathname.split('/').filter(Boolean);
 const ytId=(v:string|null)=>v&&/^[A-Za-z0-9_-]{6,20}$/.test(v)?v:'';
 if(host==='youtu.be'||host==='www.youtu.be'){
  const id=ytId(seg[0]||null);
  return id?`https://www.youtube-nocookie.com/embed/${id}`:'';}
 if(host==='youtube.com'||host.endsWith('.youtube.com')
  ||host==='youtube-nocookie.com'||host.endsWith('.youtube-nocookie.com')){
  const id=seg[0]==='watch'?ytId(u.searchParams.get('v'))
   :['live','shorts','embed','v'].includes(seg[0]||'')?ytId(seg[1]||null):'';
  return id?`https://www.youtube-nocookie.com/embed/${id}`:'';}
 if(host==='vimeo.com'||host==='www.vimeo.com'||host==='player.vimeo.com'){
  const id=seg[0]==='video'?seg[1]:seg[0];
  if(!id||!/^\d{5,15}$/.test(id))return'';
  const hash=(seg[0]==='video'?u.searchParams.get('h')||'':seg[1]||'')
   .replace(/[^A-Za-z0-9]/g,'').slice(0,40);
  return`https://player.vimeo.com/video/${id}${hash?`?h=${hash}`:''}`;}
 return'';
}
export const MAX_SECTIONS=40;
