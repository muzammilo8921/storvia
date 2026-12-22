import {z} from 'zod';
import {normalizeHeaderFooter,resolveHref,isExternal} from '@/lib/header-footer';
/** Menus / navigation editor (complete100/078).
 * Stored in Store.theme JSON as theme.menus — no schema migration, real DB
 * state. A menu has a handle, title, location (header|footer|mobile|custom)
 * and nested items (2 levels: item -> dropdown children). Each item links by
 * type so URLs stay correct if slugs change: home, shop, collection, product,
 * page, blog, track, cart, wishlist, or custom/external href.
 * On save the assigned header/footer menus are also synced back into the
 * legacy theme.header.nav / theme.footer.columns, so the existing
 * header-footer editor and any older renderer keep working. */
export const MENU_LOCATIONS=['header','footer','mobile','custom'] as const;
export const MENU_LINK_TYPES=['home','shop','collection','product','page','blog','track','cart','wishlist','custom'] as const;
const href=z.string().max(500).refine(v=>!v||/^(https?:\/\/|mailto:|tel:|#|\/)/i.test(v.trim()),
 {message:'Link must start with /, https://, mailto:, tel: or #.'});
const itemBase={
 id:z.string().min(1).max(64),
 label:z.string().min(1).max(60),
 type:z.enum(MENU_LINK_TYPES).default('custom'),
 target:z.string().max(200).default(''), // collection slug | product id | page slug
 href:href.default(''),                   // used when type=custom
 newTab:z.boolean().default(false),
 badge:z.string().max(20).default(''),    // e.g. "New", "Sale"
 visible:z.boolean().default(true),
};
export const menuChildSchema=z.object(itemBase);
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
   if(['collection','product','page'].includes(it.type)&&!it.target.trim())
    ctx.addIssue({code:'custom',path:[...path,'target'],message:`"${it.label}": pick a ${it.type} to link to.`});
   if(it.type==='custom'&&!it.href.trim())
    ctx.addIssue({code:'custom',path:[...path,'href'],message:`"${it.label}": enter a link.`});
  };
  m.items.forEach((it,j)=>{check(it,['menus',i,'items',j]);it.children.forEach((c,k)=>check(c,['menus',i,'items',j,'children',k]));});
 });
});
export type MenuItem=z.infer<typeof menuItemSchema>;
export type MenuChild=z.infer<typeof menuChildSchema>;
export type Menu=z.infer<typeof menuSchema>;
export const newId=()=>Math.random().toString(36).slice(2,10);
const mk=(label:string,href:string):MenuItem=>({id:newId(),label,type:'custom',target:'',href,newTab:false,badge:'',visible:true,children:[]});
/** Tolerant read. If theme.menus is absent/invalid, derive Main + Footer menus
 * from the legacy header.nav / footer.columns so nothing changes visually. */
export function normalizeMenus(theme:any):Menu[]{
 const p=menusSchema.safeParse({menus:theme?.menus});
 if(p.success&&p.data.menus.length)return p.data.menus;
 const {header,footer}=normalizeHeaderFooter(theme);
 return [
  {id:'main-menu',handle:'main-menu',title:'Main menu',location:'header',items:header.nav.map(l=>mk(l.label,l.href))},
  {id:'footer-menu',handle:'footer-menu',title:'Footer menu',location:'footer',
   items:footer.columns.map(c=>({...mk(c.title,c.links[0]?.href||'/'),children:c.links.map(l=>({...mk(l.label,l.href),children:undefined} as unknown as MenuChild))}))},
 ];
}
export const menuAt=(menus:Menu[],location:string)=>menus.find(m=>m.location===location);
/** Store-relative path for an item (before slug prefixing). */
export function menuItemPath(it:{type:string;target:string;href:string}):string{
 switch(it.type){
  case 'home':return '/';case 'shop':return '/shop';case 'blog':return '/blog';
  case 'track':return '/track';case 'cart':return '/cart';case 'wishlist':return '/wishlist';
  case 'collection':return `/shop?collection=${encodeURIComponent(it.target)}`;
  case 'product':return `/product/${encodeURIComponent(it.target)}`;
  case 'page':return `/pages/${encodeURIComponent(it.target)}`;
  default:return it.href||'/';
 }
}
export const menuItemHref=(slug:string,it:{type:string;target:string;href:string})=>resolveHref(slug,menuItemPath(it));
export const menuItemExternal=(it:{type:string;href:string})=>it.type==='custom'&&isExternal(it.href);
/** Sync assigned menus into legacy header.nav/footer.columns (visible items
 * only). Returns the theme patch to merge; preserves all other theme keys. */
export function syncLegacyNav(theme:any,menus:Menu[]){
 const {header,footer}=normalizeHeaderFooter(theme);
 const head=menuAt(menus,'header');const foot=menuAt(menus,'footer');
 if(head)header.nav=head.items.filter(i=>i.visible).slice(0,12).map(i=>({label:i.label,href:menuItemPath(i)}));
 if(foot){
  const cols=foot.items.filter(i=>i.visible).map(i=>i.children.filter(c=>c.visible).length
   ?{title:i.label,links:i.children.filter(c=>c.visible).slice(0,12).map(c=>({label:c.label,href:menuItemPath(c)}))}
   :null).filter(Boolean) as {title:string;links:{label:string;href:string}[]}[];
  const loose=foot.items.filter(i=>i.visible&&!i.children.some(c=>c.visible))
   .map(i=>({label:i.label,href:menuItemPath(i)}));
  if(loose.length)cols.unshift({title:'Links',links:loose.slice(0,12)});
  footer.columns=cols.slice(0,4);
 }
 return{header,footer};
}
