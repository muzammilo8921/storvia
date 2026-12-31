import {cache} from 'react';
import {prisma} from './prisma';
import {parseJSON,defaultTheme,defaultSections,defaultSettings} from './utils';
import {ensureDashboardSchemaSafe} from './dashboard-schema';
import {isOnValue,parseStrictNumber} from './validation';
import {normalizeTaxSettings} from './tax-settings';
import {normalizeCodSettings} from './cod-settings';
const asObj=(v:any)=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
/**
 * Stored theme/settings JSON is seller/import/AI-written, so field types
 * are not guaranteed: a number/object where a string is expected used to
 * crash the whole storefront (e.g. seoTitle.trim in generateMetadata,
 * which sits outside the segment error boundary -> root 500 for every
 * shopper of that store). Normalise the known containers/scalars here,
 * once, so every render path can trust the shape. Unknown keys pass
 * through untouched (settings merge semantics depend on them).
 */
const THEME_STRINGS=['preset','cardStyle','headerStyle','currency','heroTitle','heroText','heroImage','announcementLink','announcementBg','announcementFg'];
const SETTINGS_STRINGS=['email','address','city','country','seoTitle','seoDescription','ogImage','currency','googleVerification','bingVerification','customDomain','domainStatus','pausedMessage','instagramUrl','facebookUrl','tiktokUrl','deliveryEstimate','businessCountry','bankDetails','whatsapp','returnPolicy','metaPixelId','tiktokPixelId','gaId','gtmId'];
function normalizeTheme(raw:any){
 const t={...defaultTheme,...asObj(raw)};
 for(const k of THEME_STRINGS)if(typeof (t as any)[k]!=='string')(t as any)[k]=(defaultTheme as any)[k]??'';
 // Announcement bar accepts several messages; an array is a plausible
 // stored shape — join instead of String()-ing it into "a,b".
 if(Array.isArray((t as any).announcement))(t as any).announcement=(t as any).announcement.filter((x:any)=>typeof x==='string').join(' | ');
 else if(typeof (t as any).announcement!=='string')(t as any).announcement=defaultTheme.announcement;
 // Header/footer/menus are zod-normalised at render, but only when they
 // are objects/arrays; drop anything else so defaults apply.
 if(typeof (t as any).header!=='object'||!(t as any).header||Array.isArray((t as any).header))delete (t as any).header;
 if(typeof (t as any).footer!=='object'||!(t as any).footer||Array.isArray((t as any).footer))delete (t as any).footer;
 if(!Array.isArray((t as any).menus))delete (t as any).menus;
 return t;
}
function normalizeSettings(raw:any){
 const o=asObj(raw);
 const s={...defaultSettings,...o};
 for(const k of SETTINGS_STRINGS)if(typeof (s as any)[k]!=='string')(s as any)[k]=(defaultSettings as any)[k]??'';
 if(typeof (s as any).phone==='number')(s as any).phone=String((s as any).phone);
 else if(typeof (s as any).phone!=='string')(s as any).phone='';
 if(!Array.isArray((s as any).markets))delete (s as any).markets;
 if(!Array.isArray((s as any).languages))delete (s as any).languages;
 // dec29-next58: strings were type-fixed here but booleans/numbers were
 // not, so render paths resurrected what the strict server readers had
 // closed: storeOpen:"false" rendered a closed store open + indexable
 // (layout/sitemap/robots test ===false), codEnabled/bankTransferEnabled
 // "false" offered disabled payment methods, shippingFee:[]/freeOver:[1]
 // promised free shipping, minOrderAmount/cod bounds arrays manufactured
 // display values. Mirror normalizeStoreSettings semantics exactly:
 // absent/blank keeps the legacy default, present-corrupt takes the
 // fail-closed side, legit numbers/numeric strings unchanged.
 const bool=(v:any,fallback:boolean)=>typeof v==='boolean'?v
  :v===undefined||v===null||v===''?fallback:isOnValue(v);
 const num=(v:any,fallback:number,min:number,max:number,corrupt=fallback)=>{
  if(v===''||v===null||v===undefined)return fallback;
  const n=parseStrictNumber(v);
  return n!==null&&n>=0?Math.min(max,Math.max(min,n)):corrupt;}; // dec29-next59: shippingFee:-250 promised free at render
 (s as any).storeOpen=bool(o.storeOpen,true);
 (s as any).codEnabled=bool(o.codEnabled,true);
 (s as any).bankTransferEnabled=bool(o.bankTransferEnabled,false);
 (s as any).shippingFee=num(o.shippingFee,250,0,1_000_000);
 (s as any).freeShippingOver=num(o.freeShippingOver,5000,0,100_000_000,0);
 (s as any).minOrderAmount=num(o.minOrderAmount,0,0,100_000_000,100_000_000);
 (s as any).lowStockThreshold=Math.floor(num(o.lowStockThreshold,5,0,100000));
 Object.assign(s,normalizeTaxSettings(o),normalizeCodSettings(o));
 return s;
}
const isSchemaDrift=(e:any)=>e?.code==='P2021'||e?.code==='P2022'
 ||/does not exist in the current database|column .* does not exist/i.test(String(e?.message||''));
/**
 * Store + parsed theme/sections/settings.
 * opts.preview: storefront pages only — if a valid shareable draft-preview
 * cookie is present, theme/sections come from that draft (header/footer
 * included) and `previewTheme` names it. APIs/checkout never pass this,
 * so a preview link can never change prices, orders or the live store.
 *
 * Schema drift: builds never run `prisma db push` (README-DEPLOY), so the
 * runtime self-heal in lib/dashboard-schema is the only thing that adds
 * new columns to live Postgres — and it was only triggered from
 * dashboard/auth paths. A storefront-first request on a fresh instance
 * then ran full-row Prisma selects against a lagging DB and 500'd for
 * every shopper (homepage fine, /s/<slug> dead). Trigger the same
 * once-per-process heal here, before any storefront query, and retry
 * once if a drift error still slips through (heal raced / cooldown).
 */
async function loadStore(slug:string,preview:boolean){
 await ensureDashboardSchemaSafe('storefront');
 let store;
 try{store=await prisma.store.findUnique({where:{slug}})}
 catch(e){
  if(!isSchemaDrift(e))throw e;
  await ensureDashboardSchemaSafe('storefront-retry');
  store=await prisma.store.findUnique({where:{slug}});
 }
 if(!store)return null;
 let themeRaw=store.theme,sectionsRaw=store.sections,previewTheme:any=null;
 if(preview){
  try{
   const {cookies}=await import('next/headers');
   const token=(await cookies()).get('storvia_theme_preview')?.value;
   if(token){
    const {previewPayload}=await import('./theme-drafts');
    const hit=await previewPayload(store,token);
    if(hit){
     previewTheme={id:hit.row.id,name:hit.row.name,status:hit.row.status};
     themeRaw=JSON.stringify({...hit.payload.theme,
      header:hit.payload.header,footer:hit.payload.footer,
      announcementOn:hit.payload.header.showAnnouncement});
     sectionsRaw=JSON.stringify(hit.payload.sections);
    }
   }
  }catch{/* preview is best-effort; live store must always render */}
 }
 const sections=parseJSON<any>(sectionsRaw,defaultSections);
 return {...store,
  themeObj:normalizeTheme(parseJSON<any>(themeRaw,{})),
  // Guard shape, not just parseability: a stored object/string would crash .filter on the storefront
  sectionsArr:Array.isArray(sections)?sections.filter(s=>s&&typeof s==='object'&&!Array.isArray(s)):defaultSections,
  settingsObj:normalizeSettings(parseJSON<any>(store.settings,{})),
  previewTheme,
 };
}

// Per-request dedupe (React cache): layout + page + generateMetadata in one
// render share a single store query instead of 2-3 identical ones. The opts
// object is normalised to a boolean first — a fresh {preview:true} literal
// per caller would otherwise never hit the cache (Object.is keying). Cache
// lifetime is one request, so theme/settings edits are never served stale.
const cachedStore=cache(loadStore);
export function getStore(slug:string,opts?:{preview?:boolean}){
 return cachedStore(slug,!!opts?.preview);
}
