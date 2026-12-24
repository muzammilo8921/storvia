
import {cache} from 'react';
import {prisma} from './prisma';
import {parseJSON,defaultTheme,defaultSections,defaultSettings} from './utils';
const asObj=(v:any)=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
/**
 * Store + parsed theme/sections/settings.
 * opts.preview: storefront pages only — if a valid shareable draft-preview
 * cookie is present, theme/sections come from that draft (header/footer
 * included) and `previewTheme` names it. APIs/checkout never pass this,
 * so a preview link can never change prices, orders or the live store.
 */
async function loadStore(slug:string,preview:boolean){
 const store=await prisma.store.findUnique({where:{slug}});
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
  themeObj:{...defaultTheme,...asObj(parseJSON<any>(themeRaw,{}))},
  // Guard shape, not just parseability: a stored object/string would crash .filter on the storefront
  sectionsArr:Array.isArray(sections)?sections.filter(s=>s&&typeof s==='object'):defaultSections,
  settingsObj:{...defaultSettings,...asObj(parseJSON<any>(store.settings,{}))},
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
