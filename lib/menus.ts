import {z} from 'zod';
import {normalizeHeaderFooter,resolveHref,isExternal,isSafeNavHref} from '@/lib/header-footer';
/** Menus / navigation editor (complete100/078, FEATURE-PARITY §12).
 * Stored in Store.theme JSON as theme.menus — no schema migration, real DB
 * state. A menu has a handle, title, location (header|footer|mobile|custom)
 * and nested items to 3 levels (item -> child -> grandchild, Shopify parity).
 * Each item links by type so URLs stay correct if slugs change: home, shop,
 * collections, collection, product, page, blog, post, policy, search,
 * account, track, cart, wishlist, or custom/external href.
 * Collection/page/post targets store the row ID (legacy slug targets are
 * migrated to IDs on save and still resolved at render); render-time
 * filtering hides items whose target was deleted/unpublished.
 * On save the assigned header/footer menus are also synced back into the
 * legacy theme.header.nav / theme.footer.columns, so the existing
 * header-footer editor and any older renderer keep working. */
export const MENU_LOCATIONS=['header','footer','mobile','custom'] as const;
export const MENU_LINK_TYPES=['home','shop','collections','collection','product','page','blog','post','policy','search','account','track','cart','wishlist','custom'] as const;
export const TARGET_TYPES=['collection','product','page','post','policy'] as const;
const href=z.string().max(500).refine(isSafeNavHref,
 {message:'Link must start with /, https://, mailto:, tel: or #.'});
const itemBase={
 id:z.string().min(1).max(64),
 label:z.string().min(1).max(60),
 type:z.enum(MENU_LINK_TYPES).default('custom'),
 target:z.string().max(200).default(''), // row id (collection/product/page/post) | policy slug
 href:href.default(''),                   // used when type=custom
 newTab:z.boolean().default(false),
 badge:z.string().max(20).default(''),    // e.g. "New", "Sale"
 visible:z.boolean().default(true),
};
export const menuGrandchildSchema=z.object(itemBase);
export const menuChildSchema=z.object({...itemBase,children:z.array(menuGrandchildSchema).max(20).default([])});
export const menuItemSchema=z.object({...itemBase,children:z.array(menuChildSchema).max(20).default([])});
export const menuSchema=z.object({
 id:z.string().min(1).max(64),
 handle:z.string().min(1).max(60).regex(/^[a-z0-9-]+$/,{message:'Handle: lowercase letters, numbers and dashes only.'}),
 title:z.string().min(1).max(80),
 location:z.enum(MENU_LOCATIONS).default('custom'),
 items:z.array(menuItemSchema).max(30).default([]),
});
export const menusSchema=z.object({menus:z.array(menuSchema).max(20)}).superRefine((d,ctx)=>{
 const handles=new Set<string>();const locations=new Set<string>();
 d.menus.forEach((m,i)=>{
  if(handles.has(m.handle))ctx.addIssue({code:'custom',path:['menus',i,'handle'],message:`Duplicate menu handle "${m.handle}".`});
  handles.add(m.handle);
  if(m.location!=='custom'){
   if(locations.has(m.location))ctx.addIssue({code:'custom',path:['menus',i,'location'],message:`Only one menu can be assigned to ${m.location}.`});
   locations.add(m.location);
  }
  const check=(it:any,path:(string|number)[])=>{
   if((TARGET_TYPES as readonly string[]).includes(it.type)&&!it.target.trim())
    ctx.addIssue({code:'custom',path:[...path,'target'],message:`"${it.label}": pick a ${it.type} to link to.`});
   if(it.type==='custom'&&!it.href.trim())
    ctx.addIssue({code:'custom',path:[...path,'href'],message:`"${it.label}": enter a link.`});
  };
  const walk=(items:any[],path:(string|number)[])=>items.forEach((it,j)=>{
   check(it,[...path,j]);walk(it.children||[],[...path,j,'children']);});
  walk(m.items,['menus',i,'items']);
 });
});
export type MenuItem=z.infer<typeof menuItemSchema>;
export type MenuChild=z.infer<typeof menuChildSchema>;
export type MenuGrandchild=z.infer<typeof menuGrandchildSchema>;
export type Menu=z.infer<typeof menuSchema>;
export type AnyMenuItem={id:string;label:string;type:string;target:string;href:string;newTab:boolean;badge:string;visible:boolean;children?:AnyMenuItem[]};
/** id -> current slug maps for target resolution / dead-target filtering. */
export type MenuTargets={collection?:Record<string,string>;page?:Record<string,string>;post?:Record<string,string>;product?:Record<string,string>};
export const newId=()=>Math.random().toString(36).slice(2,10);
const mk=(label:string,href:string):MenuItem=>({id:newId(),label,type:'custom',target:'',href,newTab:false,badge:'',visible:true,children:[]});
/** Tolerant read. If theme.menus is absent/invalid, derive Main + Footer menus
 * from the legacy header.nav / footer.columns so nothing changes visually.
 * Old 2-level menus parse fine (children get children:[]). */
export function normalizeMenus(theme:any):Menu[]{
 // Same legacy rule as header/footer: an unsafe stored href drops to
 // '/' item-by-item instead of discarding every menu to the fallback.
 const cleanItems=(items:any):any=>Array.isArray(items)
  ?items.map((it:any)=>it&&typeof it==='object'
    ?{...it,href:isSafeNavHref(String(it.href||''))?it.href:'/',children:cleanItems(it.children)}:it):items;
 const rawMenus=Array.isArray(theme?.menus)
  ?theme.menus.map((m:any)=>m&&typeof m==='object'?{...m,items:cleanItems(m.items)}:m):theme?.menus;
 const p=menusSchema.safeParse({menus:rawMenus});
 if(p.success&&p.data.menus.length)return p.data.menus;
 const {header,footer}=normalizeHeaderFooter(theme);
 return [
  {id:'main-menu',handle:'main-menu',title:'Main menu',location:'header',items:header.nav.map(l=>mk(l.label,l.href))},
  {id:'footer-menu',handle:'footer-menu',title:'Footer menu',location:'footer',
   items:footer.columns.map(c=>({...mk(c.title,c.links[0]?.href||'/'),
    children:c.links.map(l=>({...mk(l.label,l.href),children:[]}))}))},
 ];
}
export const menuAt=(menus:Menu[],location:string)=>menus.find(m=>m.location===location);
/** Resolve a target to a slug: ID via map, legacy slug passes through. */
function targetSlug(it:{type:string;target:string},targets?:MenuTargets):string{
 const map=(targets as any)?.[it.type] as Record<string,string>|undefined;
 if(map&&map[it.target])return map[it.target];
 return it.target;
}
/** Store-relative path for an item (before slug prefixing). */
export function menuItemPath(it:{type:string;target:string;href:string},targets?:MenuTargets):string{
 switch(it.type){
  case 'home':return '/';case 'shop':return '/shop';case 'collections':return '/collections';case 'blog':return '/blog';
  case 'search':return '/search';case 'account':return '/account';
  case 'track':return '/track';case 'cart':return '/cart';case 'wishlist':return '/wishlist';
  case 'collection':return `/collections/${encodeURIComponent(targetSlug(it,targets))}`;
  case 'product':return `/product/${encodeURIComponent(it.target)}`;
  case 'page':return `/pages/${encodeURIComponent(targetSlug(it,targets))}`;
  case 'post':return `/blog/${encodeURIComponent(targetSlug(it,targets))}`;
  case 'policy':return `/policies/${encodeURIComponent(it.target)}`;
  default:return it.href||'/';
 }
}
export const menuItemHref=(slug:string,it:{type:string;target:string;href:string},targets?:MenuTargets)=>
 resolveHref(slug,menuItemPath(it,targets));
export const menuItemExternal=(it:{type:string;href:string})=>it.type==='custom'&&isExternal(it.href);
/** Dead-target filter: when target maps are supplied, an item pointing at a
 * deleted/unpublished collection/page/post (id not in map and not a known
 * slug value) is hidden instead of linking to a 404 (Shopify behaviour). */
export function menuItemLive(it:{type:string;target:string},targets?:MenuTargets):boolean{
 if(!targets||!['collection','page','post'].includes(it.type))return true;
 const map=(targets as any)[it.type] as Record<string,string>|undefined;
 if(!map)return true;
 return !!map[it.target]||Object.values(map).includes(it.target);
}
/** Visible + live items, recursively pruned. */
export function liveMenuItems<T extends AnyMenuItem>(items:T[],targets?:MenuTargets):T[]{
 return (items||[]).filter(i=>i.visible&&menuItemLive(i,targets))
  .map(i=>({...i,children:liveMenuItems((i.children||[]) as T[],targets)}));
}
/** Sync assigned menus into legacy header.nav/footer.columns (visible items
 * only, grandchildren flattened into footer columns). Returns theme patch. */
export function syncLegacyNav(theme:any,menus:Menu[],targets?:MenuTargets){
 const {header,footer}=normalizeHeaderFooter(theme);
 const head=menuAt(menus,'header');const foot=menuAt(menus,'footer');
 if(head)header.nav=liveMenuItems(head.items,targets).slice(0,12).map(i=>({label:i.label,href:menuItemPath(i,targets)}));
 if(foot){
  const flat=(i:AnyMenuItem):AnyMenuItem[]=>[i,...(i.children||[]).flatMap(flat)];
  const cols=liveMenuItems(foot.items,targets).map(i=>{
   const links=(i.children||[]).flatMap(flat);
   return links.length?{title:i.label,links:links.slice(0,12).map(c=>({label:c.label,href:menuItemPath(c,targets)}))}:null;
  }).filter(Boolean) as {title:string;links:{label:string;href:string}[]}[];
  const loose=liveMenuItems(foot.items,targets).filter(i=>!(i.children||[]).length)
   .map(i=>({label:i.label,href:menuItemPath(i,targets)}));
  if(loose.length)cols.unshift({title:'Links',links:loose.slice(0,12)});
  footer.columns=cols.slice(0,4);
 }
 return{header,footer};
}
