import Link from 'next/link';
import {CartDrawer} from '@/components/cart-drawer';
import {WishlistCount} from '@/components/wishlist';
import {FooterSubscribe} from '@/components/footer-subscribe';
import {normalizeHeaderFooter,resolveHref,isExternal} from '@/lib/header-footer';
import {normalizeMenus,menuAt,menuItemHref,menuItemExternal,menuItemPath,liveMenuItems,type MenuTargets} from '@/lib/menus';
import {StoreSearch} from '@/components/store-search';
import {MarketSelector} from '@/components/market-selector';
import LanguageToggle from '@/components/language-toggle';
import {t,translateChromeLabel,type Locale} from '@/lib/i18n';
import {isPublicHttpUrl} from '@/lib/url-guard';
/** Storefront header/footer rendered from theme.header / theme.footer
 * (complete100/050). Defaults reproduce the old hardcoded chrome. */
/** Chrome must never 500 the store: malformed stored theme/settings
 *  degrade to defaults here instead of throwing in the layout (which
 *  sits outside the segment error boundary). */
const asTheme=(t:any)=>t&&typeof t==='object'&&!Array.isArray(t)?t:{};
const safeHeaderFooter=(theme:any)=>{try{return normalizeHeaderFooter(theme)}
 catch{return normalizeHeaderFooter({})}};
const safeMenus=(theme:any)=>{try{return normalizeMenus(theme)}catch{return[]}};
function NavLink({slug,link,locale='en'}:{slug:string;link:{label:string;href:string};locale?:Locale}){
 const href=resolveHref(slug,link.href);
 return isExternal(link.href)
  ? <a href={href} target="_blank" rel="noreferrer">{translateChromeLabel(link.label,locale)}</a>
  : <Link href={href}>{translateChromeLabel(link.label,locale)}</Link>;
}
export function StoreHeader({slug,storeName,theme:rawTheme,wishlistEnabled,freeOver,codEnabled,bankTransferEnabled,markets:rawMarkets,locale='en',languages:rawLanguages=['en','ur-Latn','ur'],menuTargets,showCartNote,minOrderAmount}:{slug:string;storeName:string;theme:any;wishlistEnabled?:boolean;freeOver?:number;codEnabled?:boolean;bankTransferEnabled?:boolean;markets?:{country:string;currency:string;label:string;isDefault?:boolean;exchangeRate?:number}[];locale?:Locale;languages?:Locale[];menuTargets?:MenuTargets;showCartNote?:boolean;minOrderAmount?:number}){
 const theme=asTheme(rawTheme);
 const markets=Array.isArray(rawMarkets)?rawMarkets.filter(m=>m&&typeof m==='object'):undefined;
 const languages=(Array.isArray(rawLanguages)?rawLanguages:['en','ur-Latn','ur']) as Locale[];
 const {header}=safeHeaderFooter(theme);
 const dark=theme.headerStyle==='dark';const centered=theme.headerStyle==='centered';
 const bg=header.background||(dark?theme.primary:undefined);
 const fg=header.textColor||(dark?'#fff':theme.text);
 const nav=header.nav.filter(l=>wishlistEnabled||l.href!=='/wishlist');
 if(wishlistEnabled&&!nav.some(l=>l.href==='/wishlist'))nav.push({label:'Wishlist',href:'/wishlist'});
 // Menus editor (complete100/078): assigned header menu wins, with dropdowns;
 // optional mobile menu renders as a collapsible row under the header.
 const menus=safeMenus(theme);
 const stripWish=(items:any[],depth=0):any[]=>{
  const list=(Array.isArray(items)?items:[]).filter(it=>it&&typeof it==='object');
  if(wishlistEnabled||depth>4)return list;
  return list.filter(it=>menuItemPath(it)!=='/wishlist')
   .map(it=>({...it,children:stripWish(it.children,depth+1)}))};
 const headMenuRaw=theme.menus?menuAt(menus,'header'):undefined;
 const headMenu=headMenuRaw?{...headMenuRaw,items:stripWish(headMenuRaw.items)}:undefined;
 const mobileMenuRaw=theme.menus?menuAt(menus,'mobile'):undefined;
 const mobileMenu=mobileMenuRaw?{...mobileMenuRaw,items:stripWish(mobileMenuRaw.items)}:undefined;
 const menuLink=(it:any,key:string,indent=0)=>(menuItemExternal(it)||it.newTab)
  ? <a key={key} href={menuItemHref(slug,it,menuTargets)} target="_blank" rel="noreferrer" style={indent?{marginInlineStart:indent}:undefined}>{translateChromeLabel(it.label,locale)}{it.badge?` · ${it.badge}`:''}</a>
  : <Link key={key} href={menuItemHref(slug,it,menuTargets)} style={indent?{marginInlineStart:indent}:undefined}>{translateChromeLabel(it.label,locale)}{it.badge?<span className="pill" style={{marginInlineStart:5}}>{it.badge}</span>:null}</Link>;
 // 3-level dropdown: children, then grandchildren indented under them.
 const dropdownKids=(kids:any[])=>(Array.isArray(kids)?kids:[]).flatMap(c=>[
   menuLink(c,c.id),
   ...(c.children||[]).map((g:any)=>menuLink(g,g.id,18))]);
 const mobileKids=(items:any[],depth:number):any[]=>(Array.isArray(items)&&depth<=4?items:[]).flatMap(it=>[
   <span key={it.id} style={{marginInlineStart:depth*18}}>{menuLink(it,it.id+'-m')}</span>,
   ...mobileKids(it.children||[],depth+1)]);
 return (
  <header className={`header${mobileMenu&&liveMenuItems(mobileMenu.items,menuTargets).length?' has-mobile-menu':''}`} style={{...(bg?{background:bg}:{}),color:fg,...(header.sticky?{}:{position:'static' as const})}}>
   <style>{`.header.header .nav a,.header.header .logo{min-height:52px;display:inline-flex;align-items:center}`}</style>
   <div className="container header-in" style={centered?{flexDirection:'column',height:'auto',padding:'16px 20px',justifyContent:'center'}:{}}>
    <Link href={`/s/${slug}`} className="logo" style={{color:fg}}>
     {header.logoImage
      ? <img src={header.logoImage} alt={header.logoText||storeName} style={{width:header.logoWidth,maxHeight:56,objectFit:'contain',display:'block'}}/>
      : (header.logoText||storeName)}
    </Link>
    <nav className="nav" aria-label={t('mainNavigation',locale)}>{headMenu
      ? liveMenuItems(headMenu.items,menuTargets).map(it=>{
         const kids=it.children;
         if(menuItemPath(it)==='/wishlist'&&wishlistEnabled&&!kids.length)
          return <Link key={it.id} href={`/s/${slug}/wishlist`}><WishlistCount slug={slug}/></Link>;
         if(!kids.length)return menuLink(it,it.id);
         return <details key={it.id} style={{position:'relative'}}>
          <summary style={{cursor:'pointer',listStyle:'none',minHeight:52,display:'inline-flex',alignItems:'center',padding:'4px 6px'}} aria-label={`${translateChromeLabel(it.label,locale)} menu kholein`}>{translateChromeLabel(it.label,locale)}{it.badge?<span className="pill" style={{marginInlineStart:5}}>{it.badge}</span>:null} ▾</summary>
          <div style={{position:'absolute',top:'calc(100% + 10px)',insetInlineStart:0,zIndex:60,minWidth:200,display:'grid',gap:10,
           padding:'14px 16px',borderRadius:14,background:theme.surface||'#fff',color:theme.text,
           border:'1px solid rgba(0,0,0,.08)',boxShadow:'0 18px 40px rgba(0,0,0,.16)'}}>
           {menuLink(it,it.id+'-self')}{dropdownKids(kids)}
          </div></details>;})
      : nav.map((l,i)=>l.href==='/wishlist'&&wishlistEnabled
      ? <Link key={i} href={`/s/${slug}/wishlist`}><WishlistCount slug={slug}/></Link>
      : <NavLink key={i} slug={slug} link={l} locale={locale}/>)}</nav>
    {markets&&markets.length>1&&<MarketSelector slug={slug} markets={markets} fg={fg}/>}
    <LanguageToggle initialLocale={locale} enabled={languages} fg={fg}/>
    <StoreSearch slug={slug} currency={theme.currency||'Rs'} accent={theme.accent} fg={fg}/>
    <Link href={`/s/${slug}/account`} style={{color:fg,fontWeight:600,minHeight:52,display:'inline-flex',alignItems:'center',padding:'4px 6px'}} aria-label={t('account',locale)}>{t('account',locale)}</Link>
    {header.showCart&&<CartDrawer slug={slug} currency={theme.currency||'Rs'} accent={theme.accent} freeOver={freeOver} codEnabled={codEnabled} bankTransferEnabled={bankTransferEnabled} markets={markets} showCartNote={showCartNote} minOrderAmount={minOrderAmount}/>}
   </div>
   {mobileMenu&&liveMenuItems(mobileMenu.items,menuTargets).length>0&&<>
    <style>{`.sv-mobile-menu{display:none}@media(max-width:900px){.sv-mobile-menu{display:block}}.sv-mobile-menu a{display:inline-flex;align-items:center;min-height:52px;padding:4px 6px;overflow-wrap:anywhere}`}</style>
    <details className="container sv-mobile-menu" style={{paddingBottom:12}}>
    <summary style={{cursor:'pointer',fontWeight:700,minHeight:52,display:'flex',alignItems:'center'}} aria-label="Menu kholein ya band karein">☰ {mobileMenu.title}</summary>
    <div style={{display:'grid',gap:10,paddingTop:12}}>
     {mobileKids(liveMenuItems(mobileMenu.items,menuTargets),0)}
    </div></details></>}
  </header>
 );
}
export function StoreFooter({slug,store:rawStore,theme:rawTheme,settings:rawSettings,pages:rawPages,contactEmail='',locale='en',menuTargets,wishlistEnabled}:{slug:string;store:any;theme:any;settings:any;pages:{id:string;slug:string;title:string}[];contactEmail?:string;locale?:Locale;menuTargets?:MenuTargets;wishlistEnabled?:boolean}){
 const theme=asTheme(rawTheme);
 const store=rawStore&&typeof rawStore==='object'?rawStore:{name:'Store'};
 const settings=rawSettings&&typeof rawSettings==='object'&&!Array.isArray(rawSettings)?rawSettings:{};
 const pages=(Array.isArray(rawPages)?rawPages:[]).filter(p=>p&&typeof p==='object'&&p.slug);
 const {footer}=safeHeaderFooter(theme);
 const socials=[['instagramUrl','Instagram'],['facebookUrl','Facebook'],['tiktokUrl','TikTok']]
  .filter(([k])=>settings?.[k]) as [string,string][];
 const footMenu=theme.menus?menuAt(safeMenus(theme),'footer'):undefined;
 const stripWishF=(items:any[],depth=0):any[]=>{
  const list=(Array.isArray(items)?items:[]).filter(it=>it&&typeof it==='object');
  if(wishlistEnabled||depth>4)return list;
  return list.filter(it=>menuItemPath(it)!=='/wishlist')
   .map(it=>({...it,children:stripWishF(it.children,depth+1)}))};
 const footItems=footMenu?liveMenuItems(stripWishF(footMenu.items),menuTargets):[];
 const footLink=(it:any,key:string)=>(menuItemExternal(it)||it.newTab)
  ? <a key={key} href={menuItemHref(slug,it,menuTargets)} target="_blank" rel="noreferrer">{translateChromeLabel(it.label,locale)}</a>
  : <Link key={key} href={menuItemHref(slug,it,menuTargets)}>{translateChromeLabel(it.label,locale)}</Link>;
 const footKids=(items:any[],depth:number):any[]=>(Array.isArray(items)&&depth<=4?items:[]).flatMap(it=>[
  <span key={it.id} style={{marginInlineStart:depth*14}}>{footLink(it,it.id+'-f')}</span>,
  ...footKids(it.children||[],depth+1)]);
 return <footer className="footer" style={{background:footer.background||theme.primary,...(footer.textColor?{color:footer.textColor}:{})}}>
  <div className="container">
   <div className="row between" style={{alignItems:'flex-start',gap:32,flexWrap:'wrap'}}>
    <div style={{maxWidth:360}}>
     <b style={{color:footer.textColor||'#fff',fontSize:20}}>{store.name}</b>
     <p>{footer.about||store.description||store.category}</p>
     {footer.showNewsletter&&<FooterSubscribe slug={slug} title={footer.newsletterTitle}/>}
    </div>
    {footItems.length>0
     ? footItems.map(it=><div key={it.id}>
        <b style={{color:footer.textColor||'#fff'}}>{translateChromeLabel(it.label,locale)}</b>
        <div style={{display:'grid',gap:8,marginTop:10}}>
         {(it.children||[]).length?footKids(it.children,0):footLink(it,it.id+'-self')}
        </div>
       </div>)
     : footer.columns.map((col,i)=><div key={i}>
     <b style={{color:footer.textColor||'#fff'}}>{translateChromeLabel(col.title,locale)}</b>
     <div style={{display:'grid',gap:8,marginTop:10}}>
      {col.links.filter(l=>!String(l.href).includes('owner-login')&&(wishlistEnabled||l.href!=='/wishlist')).map((l,j)=><NavLink key={j} slug={slug} link={l} locale={locale}/>)}
     </div>
    </div>)}
    {footer.showPages&&pages.length>0&&<div>
     <b style={{color:footer.textColor||'#fff'}}>{t('pages',locale)}</b>
     <div style={{display:'grid',gap:8,marginTop:10}}>
      {pages.map(p=><Link key={p.id} href={`/s/${slug}/pages/${p.slug}`}>{p.title}</Link>)}
     </div>
    </div>}
   </div>
   {/* Never publish a personal account email: settings.email is seeded from
       the seller account (owner's Gmail included). Layout passes contactEmail
       only when it differs from the account + platform-owner email. */}
   {footer.showContact&&([settings?.address,settings?.city,settings?.phone,contactEmail].some(Boolean))&&<address style={{marginTop:16,fontStyle:'normal',display:'flex',gap:'4px 14px',flexWrap:'wrap',overflowWrap:'anywhere'}}>
     {[settings?.address,settings?.city].filter(v=>typeof v==='string'&&v).length>0&&<span style={{display:'inline-flex',alignItems:'center',minHeight:52}}>{[settings?.address,settings?.city].filter(v=>typeof v==='string'&&v).join(', ')}</span>}
     {(typeof settings?.phone==='string'||typeof settings?.phone==='number')&&settings.phone&&<a href={`tel:${String(settings.phone).replace(/[^+0-9]/g,'')}`}>{String(settings.phone)}</a>}
     {contactEmail&&<a href={`mailto:${contactEmail}`}>{contactEmail}</a>}
    </address>}
   <p style={{marginTop:10,display:'flex',gap:16,flexWrap:'wrap'}}>
    <Link href={`/s/${slug}/policies`}>{t('policies',locale)}</Link>
    <Link href={`/s/${slug}/track`}>{t('trackOrder',locale)}</Link>
    <Link href={`/s/${slug}/unsubscribe`}>{t('unsubscribe',locale)}</Link>
    <Link href="/accessibility">{t('accessibility',locale)}</Link>
   </p>
   {footer.showSocial&&socials.length>0&&<div className="row">
    {socials.filter(([k])=>isPublicHttpUrl(settings[k],{httpsOnly:true})).map(([k,label])=><a key={k} href={String(settings[k]).trim()} target="_blank" rel="noreferrer">{label}</a>) /* dec28-next36: legacy loopback/userinfo socials dropped */}
   </div>}
   <p style={{marginTop:28}}>{footer.copyright||`© ${new Date().getFullYear()} ${store.name}`}
    {footer.showPoweredBy&&<> · {t('poweredBy',locale)} <Link href="/" style={{color:footer.textColor||'#fff',fontWeight:700}}>Storvia</Link></>}
   </p>
  </div>
 </footer>;
}
