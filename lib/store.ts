
import {prisma} from './prisma';
import {parseJSON,defaultTheme,defaultSections,defaultSettings} from './utils';
const asObj=(v:any)=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
export async function getStore(slug:string){
 const store=await prisma.store.findUnique({where:{slug}});
 if(!store)return null;
 const sections=parseJSON<any>(store.sections,defaultSections);
 return {...store,
  themeObj:{...defaultTheme,...asObj(parseJSON<any>(store.theme,{}))},
  // Guard shape, not just parseability: a stored object/string would crash .filter on the storefront
  sectionsArr:Array.isArray(sections)?sections.filter(s=>s&&typeof s==='object'):defaultSections,
  settingsObj:{...defaultSettings,...asObj(parseJSON<any>(store.settings,{}))},
 };
}
