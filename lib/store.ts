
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
export async function getStore(slug:string,opts?:{preview?:boolean}){
 const store=await prisma.store.findUnique({where:{slug}});
 if(!store)return null;
 let themeRaw=store.theme,sectionsRaw=store.sections,previewTheme:any=null;
 if(opts?.preview){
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
