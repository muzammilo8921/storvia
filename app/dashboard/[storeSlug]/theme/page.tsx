import {redirect} from 'next/navigation';
import {requireStore} from '@/lib/auth';
import {isOwnerAdmin} from '@/lib/tenant';
import {parseJSON,defaultTheme,defaultSections} from '@/lib/utils';
import {normalizeHeaderFooter} from '@/lib/header-footer';
import {sanitizeColorsFonts} from '@/lib/theme-editor';
import {prisma} from '@/lib/prisma';
import {publicProduct} from '@/lib/public-product';
import {listedProductWhere} from '@/lib/products';
import {attachBundleAvailability} from '@/lib/product-types-server';
import {ThemesHome} from '@/components/themes-home';
import {ThemeUpdateBanner} from '@/components/theme-update-banner';
import {getEnabledThemePresets} from '@/lib/owner-themes';
import {liveWhere} from '@/lib/content';
import {isOwnerEmail} from '@/lib/owner-role';
import {isPublicHttpUrl} from '@/lib/url-guard';
import {listThemes,serializeTheme} from '@/lib/theme-drafts';
import {normalizeMenus,menuAt,liveMenuItems,menuItemPath} from '@/lib/menus';
import {menuTargetLists,menuTargetMaps} from '@/lib/menu-targets';
import {hasApp} from '@/lib/apps';
import {storeLanguageSettings} from '@/lib/i18n';
import {marketsFromSettings,countryName} from '@/lib/markets';
import {countdownConfig} from '@/lib/countdown';
import {whatsappConfig} from '@/lib/whatsapp';
import '../../../theme-editor-glass.css';
export const dynamic='force-dynamic';
export const metadata={title:'Themes'};
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;
 const ctx=await requireStore(storeSlug);
 // dec31-next111: drafts/saved sections are owner/admin only
 // (themeCtx 403s staff reads too) — gate before listThemes.
 if(!ctx||!isOwnerAdmin(ctx.role))redirect(`/dashboard/${storeSlug}`);
 const theme=sanitizeColorsFonts({...defaultTheme,...parseJSON<any>(ctx.store.theme,{})});
 const sections=parseJSON<any[]>(ctx.store.sections,defaultSections);
 const {header,footer}=normalizeHeaderFooter(theme);
 const library=await listThemes(ctx.store).then(({live,drafts,snapshots,saved})=>({
  live:live?serializeTheme(live,true):null,
  drafts:drafts.map((d:any)=>serializeTheme(d,true)),
  snapshots:snapshots.map((x:any)=>({id:x.id,name:x.name,label:x.label,
   createdAt:new Date(x.createdAt).toISOString()})),
  savedSections:saved.map((x:any)=>({id:x.id,name:x.name,
   section:JSON.parse(x.section||'{}'),
   createdAt:new Date(x.createdAt).toISOString()})),
 })).catch(()=>null); // drafts table not pushed yet: editor loads from live cache
 const [products,collections,presets,pages,ownerRow]=await Promise.all([
  // dec28-next34: preview DTO must carry variants/kind/bundle truth or
  // preview cards/sections disagree with live (base price, false sold
  // out, hideSoldOut hiding buyable variant/virtual/bundle items).
  /* Listed only, like the live home query: status:'active' fed
     hidden/unlisted/scheduled/members-only rows into the preview
     and picker, where they occupied section slots shoppers never
     see (next118 probe: three empty preview sections). */
  prisma.product.findMany({where:{storeId:ctx.store.id,...listedProductWhere()},
   orderBy:{createdAt:'desc'},take:48,
   select:{id:true,slug:true,title:true,price:true,compareAt:true,image:true,stock:true,
    featured:true,media:true,kind:true,description:true,shortDescription:true,tags:true,
    vendor:true,productType:true,status:true,visibility:true,publishAt:true,memberOnly:true,
    reviewsEnabled:true,preorderReleaseAt:true,preorderDepositPercent:true,weightKg:true,
    requiresShipping:true,options:true,createdAt:true,collection:{select:{slug:true,title:true}},
    variants:{where:{active:true},orderBy:{position:'asc'},take:200,
     select:{id:true,title:true,price:true,compareAt:true,stock:true,image:true,optionValues:true,
      weightKg:true,trackStock:true,backorder:true,requiresShipping:true,active:true,isDefault:true,position:true}}}}),
  prisma.collection.findMany({where:{storeId:ctx.store.id},orderBy:{createdAt:'asc'},
   include:{_count:{select:{products:{where:listedProductWhere()}}}}}),
  getEnabledThemePresets().catch(()=>[]),
  // Footer preview data, same queries/rules as the live footer
  // (app/s/[storeSlug]/layout.tsx): published pages only, and the
  // account email is never the contact email. Chrome degrades to
  // empty on a query failure, never an error page.
  prisma.page.findMany({where:{storeId:ctx.store.id,...liveWhere()},
   select:{slug:true,title:true},orderBy:{title:'asc'}})
   .catch(()=>[] as {slug:string;title:string}[]),
  prisma.user.findUnique({where:{id:ctx.store.ownerId},select:{email:true}})
   .catch(()=>null),
 ]);
 const settings=parseJSON<any>(ctx.store.settings,{});
 const rawEmail=String(settings.email||'').trim().toLowerCase();
 const contactEmail=rawEmail&&rawEmail!==String(ownerRow?.email||'').toLowerCase()
  &&!isOwnerEmail(rawEmail)?rawEmail:'';
 const phoneRaw=typeof settings.phone==='string'||typeof settings.phone==='number'
  ?String(settings.phone).trim():'';
 const phoneDigits=phoneRaw.replace(/[^0-9]/g,'');
 const footerPreview={pages,
  contact:{address:typeof settings.address==='string'?settings.address:'',
   city:typeof settings.city==='string'?settings.city:'',
   phone:/^[+0-9][0-9\s().-]*$/.test(phoneRaw)&&phoneDigits.length>=7
    &&phoneDigits.length<=15?phoneRaw:'',
   email:contactEmail},
  socials:([['instagramUrl','Instagram'],['facebookUrl','Facebook'],
   ['tiktokUrl','TikTok']] as const)
   .filter(([k])=>isPublicHttpUrl(String(settings[k]||'').trim(),{httpsOnly:true}))
   .map(([,label])=>({label}))};
 // Assigned menus win on the live storefront over header.nav /
 // footer.columns (store-chrome), and publishing carries menus
 // over — the editor preview/inspector must show the assigned
 // menus, or Menu-link edits there look Live but never appear
 // (next120). Same rules as live chrome: only when theme.menus
 // exists, visible + live-target items only, wishlist items
 // stripped while the wishlist app is off. Degrades to null
 // (legacy preview) on any failure, never an error page.
 const menusPreview=await (async()=>{
  try{
   const rawTheme=parseJSON<any>(ctx.store.theme,{});
   if(!rawTheme?.menus)return null;
   const targets=await menuTargetLists(ctx.store.id)
    .then(menuTargetMaps).catch(()=>undefined);
   const menus=normalizeMenus(rawTheme);
   const wishOn=hasApp(ctx.store as any,'wishlist');
   const stripWish=(items:any[],depth=0):any[]=>{
    const list=(Array.isArray(items)?items:[])
     .filter((it:any)=>it&&typeof it==='object');
    if(wishOn||depth>4)return list;
    return list.filter((it:any)=>menuItemPath(it)!=='/wishlist')
     .map((it:any)=>({...it,children:stripWish(it.children,depth+1)}));};
   const shape=(items:any[]):any[]=>(items||[]).map((it:any)=>({
    label:String(it.label||'').slice(0,60),
    badge:String(it.badge||'').slice(0,20),
    wish:menuItemPath(it)==='/wishlist',
    children:shape(it.children||[])}));
   const at=(loc:string)=>{
    const m=menuAt(menus,loc);if(!m)return null;
    return{title:String(m.title||'Menu').slice(0,80),
     items:shape(liveMenuItems(stripWish(m.items),targets))};};
   return{header:at('header'),footer:at('footer'),mobile:at('mobile')};
  }catch{return null;}
 })();
 /* Live header chrome for the previews: published languages
    (absent settings = all three) + active markets, same rules as
    app/s/[storeSlug]/layout.tsx. Without it Customize and the
    themes list previewed a clean header row that crowds live
    with search/language/market controls (next125). Degrades to
    empty (search only) on failure, never an error page. */
 const chromePreview=(()=>{try{
   const {languages,defaultLanguage}=storeLanguageSettings(settings);
   return{languages,defaultLanguage,
    markets:marketsFromSettings(settings).markets
     .filter(m=>m.active!==false)
     .map(m=>({label:countryName(m.country),currency:m.currency,
      isDefault:!!m.isDefault}))};
  }catch{return{languages:[] as string[],defaultLanguage:'en',markets:[]};}})();
 await attachBundleAvailability(ctx.store.id,products as any[]);
 /* Approved-review stars for the editor preview cards, same DB
    aggregate as search/catalog (lib/search.ts): the theme query
    selected no rating data and appsPreview carried no reviews
    state, so Customize never showed the Reviews app's stars
    (next126 probe). Degrades to no stars, never an error page. */
 const ratingRows=products.length?await prisma.review.groupBy({by:['productId'],
   where:{storeId:ctx.store.id,productId:{in:products.map(p=>p.id)},status:'approved'},
   _count:{_all:true},_avg:{rating:true}}).catch(()=>[] as any[]):[];
 const ratingBy=new Map(ratingRows.map((r:any)=>[r.productId,
   {count:r._count._all,avg:r._avg.rating||0}]));
 for(const p of products as any[]){const agg=ratingBy.get(p.id);
   p.ratingAverage=agg?agg.avg:0;p.reviewCount=agg?agg.count:0;}
 return <><ThemeUpdateBanner slug={storeSlug}/><ThemesHome canManage={ctx.role==='owner'||ctx.role==='admin'} slug={storeSlug} storeName={ctx.store.name}
  storeDescription={ctx.store.description||ctx.store.category}
  initialTheme={theme} initialSections={sections}
  initialHeader={header} initialFooter={footer} presets={presets} initialLibrary={library as any}
  products={products.map(p=>publicProduct(p))}
  collections={collections.map(c=>({id:c.id,title:c.title,slug:c.slug,
   description:c.description,image:c.image,count:c._count.products}))}
  footerPreview={footerPreview} menusPreview={menusPreview}
  chromePreview={chromePreview}
  /* Recently Viewed appends its rail after the home sections
     live; Countdown replaces the announcement bar live and WhatsApp
     floats a button over every page; without this the editor
     previewed the announcement as Live and hid the button
     (next122). No number crosses — only whether one is usable. */
  appsPreview={{wishlist:hasApp(ctx.store as any,'wishlist'),
   recently:hasApp(ctx.store as any,'recently'),
   reviews:hasApp(ctx.store as any,'reviews'),
   countdown:hasApp(ctx.store as any,'countdown')
    ?(()=>{const c=countdownConfig(settings);return{message:c.message,
      endsAt:c.endsAt,evergreen:c.evergreen,expiredText:c.expiredText}})()
    :null,
   whatsapp:hasApp(ctx.store as any,'whatsapp')
    ?(()=>{const c=whatsappConfig(settings);return{live:!!c.number,
      label:c.label,position:c.position,showLabel:c.showLabel}})()
    :null}}/></>;
}
