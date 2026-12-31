import {requireStore} from '@/lib/auth';import {parseJSON,defaultTheme} from '@/lib/utils';
import {redirect} from 'next/navigation';import {isOwnerAdmin} from '@/lib/tenant';
import {normalizeHeaderFooter} from '@/lib/header-footer';
import {HeaderFooterEditor} from '@/components/header-footer-editor';
import {normalizeMenus,menuAt,liveMenuItems,menuItemPath} from '@/lib/menus';
import {hasApp} from '@/lib/apps';
export const dynamic='force-dynamic';
export const metadata={title:'Header & Footer'}; // dec30-next99 own tab title (was layout default)
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);
 // dec31-next111: header/footer editor is owner/admin only (API 403s staff).
 if(!ctx||!isOwnerAdmin(ctx.role))redirect(`/dashboard/${storeSlug}`);
 const theme={...defaultTheme,...parseJSON<any>(ctx.store.theme,{})};
 const {header,footer}=normalizeHeaderFooter(theme);
 /* What shoppers actually see can override this page (next124):
    assigned header menu replaces header.nav, assigned footer menu
    replaces footer.columns only when it has live items (store-chrome
    falls back to columns when empty), Countdown app hides the
    announcement bar, Wishlist app adds/strips the Wishlist link.
    The old note fired for ANY menu (even unplaced/mobile-only),
    claimed both nav+footer edits were dead, and said announcement
    still applied — false under Countdown. Pass exact state; the
    editor warns at the dead fields and previews the live chrome.
    Degrades to no override on any failure. */
 const liveState=(()=>{
  const wishOn=hasApp(ctx.store as any,'wishlist');
  const base={headerMenu:null as any,footerMenu:null as any,
   countdown:hasApp(ctx.store as any,'countdown'),wishlist:wishOn};
  try{
   if(!theme.menus)return base;
   const menus=normalizeMenus(theme);
   const stripWish=(items:any[],depth=0):any[]=>{
    const list=(Array.isArray(items)?items:[]).filter((it:any)=>it&&typeof it==='object');
    if(wishOn||depth>4)return list;
    return list.filter((it:any)=>menuItemPath(it)!=='/wishlist')
     .map((it:any)=>({...it,children:stripWish(it.children,depth+1)}));};
   const head=menuAt(menus,'header');
   if(head)base.headerMenu={title:String(head.title||'Menu').slice(0,80),
    items:liveMenuItems(stripWish(head.items)).map((it:any)=>String(it.label||'').slice(0,60)).filter(Boolean)};
   const foot=menuAt(menus,'footer');
   const footItems=foot?liveMenuItems(stripWish(foot.items)):[];
   if(foot&&footItems.length)base.footerMenu={title:String(foot.title||'Menu').slice(0,80),
    columns:footItems.map((it:any)=>({title:String(it.label||'').slice(0,60),
     links:((it.children||[]).length?it.children:[it])
      .map((c:any)=>String(c.label||'').slice(0,60)).filter(Boolean)}))};
  }catch{/* legacy preview */}
  return base;
 })();
 return <div><h1>Header &amp; Footer</h1>
  <p className="muted">Logo, menu, announcement, footer.</p>
  <HeaderFooterEditor slug={storeSlug} storeName={ctx.store.name} theme={theme} initialHeader={header} initialFooter={footer} liveState={liveState}/>
 </div>;
}
