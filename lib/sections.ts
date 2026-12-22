// Sections builder catalog + helpers (agent 048).
// Storage shape is unchanged: Store.sections JSON array, validated by
// POST /api/dashboard/[slug]/theme (zod enum of the 15 types below,
// max 40 sections, settings: Record<string,string>). Per-section options
// live in `settings` so no schema/API change is needed.
import type {Section} from './utils';
export type {Section};

export const SECTION_TYPES=[
 'hero','featured','collections','products','featured-collection','banner',
 'slideshow','richtext','text','multicolumn','testimonials','faq',
 'countdown','newsletter','custom','logo-list',
] as const;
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
 return {...JSON.parse(JSON.stringify(s)),id:c.id,title:`${s.title} (copy)`};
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
   title:String(s.title??'Section').slice(0,200),text:String(s.text??'').slice(0,5000),
   enabled:s.enabled!==false,image:String(s.image??'').slice(0,2000),
   collectionSlug:String(s.collectionSlug??'').slice(0,100),
   html:String(s.html??'').slice(0,20000),css:String(s.css??'').slice(0,10000),
   settings:(s.settings&&typeof s.settings==='object'&&!Array.isArray(s.settings))
     ?Object.fromEntries(Object.entries(s.settings).slice(0,20).map(([k,v])=>[k.slice(0,40),String(v).slice(0,2000)])):{}};
 });
}
export const setting=(s:Section,k:string,fallback='')=>s.settings?.[k]??fallback;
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
 const l=(link||'').trim();
 if(l.startsWith('/')&&!l.startsWith('//'))return l;
 if(/^https:\/\/[^\s]+$/i.test(l))return l;
 return fallback;
}
export const MAX_SECTIONS=40;
