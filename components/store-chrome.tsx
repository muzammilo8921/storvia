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
import {mailtoHref,telHref} from '@/lib/contact-links'; // dec30-next109 one contact-URI gate
import {isImpersonatingStoreName} from '@/lib/slug-guard'; // dec31-next144
/** Storefront header/footer rendered from theme.header / theme.footer
 * (complete100/050). Defaults reproduce the old hardcoded chrome. */
/** Chrome must never 500 the store: malformed stored theme/settings
 *  degrade to defaults here instead of throwing in the layout (which
 *  sits outside the segment error boundary). */
const asTheme=(t:any)=>t&&typeof t==='object'&&!Array.isArray(t)?t:{};
const safeHeaderFooter=(theme:any)=>{try{return normalizeHeaderFooter(theme)}
 catch{return normalizeHeaderFooter({})}};
const safeMenus=(theme:any)=>{try{return normalizeMenus(theme)}catch{return[]}};
// dec30-next86: theme primary/text/surface normalize nahi hotay — url(evil)
// background har storefront page par tracking pixel tha, object rang bhi.
const safeColor=(v:any)=>typeof v==='string'&&/^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%]+\)|[a-z]{3,20})$/i.test(v.trim())?v.trim():undefined;
/* next149 jan: readable text pick for a seller-set chrome
   background with no seller text colour (same 0.6 luminance
   split as the next148 footer pick). Hex only; named/rgb
   colours keep the designed text colour. */
const lumPick=(bg:any)=>{const m=/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(bg||'');
 if(!m)return undefined;let h=m[1];if(h.length===3)h=h.split('').map(c=>c+c).join('');
 const n=parseInt(h,16);
 return (0.299*(n>>16)+0.587*((n>>8)&255)+0.114*(n&255))/255>0.6?'#111827':'#f9fafb';};
const cap=(v:any,n:number)=>typeof v==='string'?v.slice(0,n):'';
function NavLink({slug,link,locale='en'}:{slug:string;link:{label:string;href:string};locale?:Locale}){
 const href=resolveHref(slug,link.href);
 return isExternal(link.href)
  ? <a href={href} target="_blank" rel="noreferrer">{translateChromeLabel(link.label,locale)}</a>
  : <Link href={href}>{translateChromeLabel(link.label,locale)}</Link>;
}
export function StoreHeader({slug,storeName,theme:rawTheme,wishlistEnabled,freeOver,codEnabled,bankTransferEnabled,markets:rawMarkets,locale='en',languages:rawLanguages=['en','ur-Latn','ur'],menuTargets,showCartNote,minOrderAmount}:{slug:string;storeName:string;theme:any;wishlistEnabled?:boolean;freeOver?:number;codEnabled?:boolean;bankTransferEnabled?:boolean;markets?:{country:string;currency:string;label:string;isDefault?:boolean;exchangeRate?:number}[];locale?:Locale;languages?:Locale[];menuTargets?:MenuTargets;showCartNote?:boolean;minOrderAmount?:number}){
 const theme=asTheme(rawTheme);const enc=encodeURIComponent(slug);
 const markets=Array.isArray(rawMarkets)?rawMarkets.filter(m=>m&&typeof m==='object'):undefined;
 const languages=(Array.isArray(rawLanguages)?rawLanguages:['en','ur-Latn','ur']) as Locale[];
 const {header}=safeHeaderFooter(theme);
 const dark=theme.headerStyle==='dark';const centered=theme.headerStyle==='centered';
 const sellerBg=safeColor(header.background),sellerFg=safeColor(header.textColor);
 const bg=sellerBg||(dark?safeColor(theme.primary):undefined);
 /* next149 jan: preset header background/logo/nav colours are
    !important in themes-distinct, so the seller's Background /
    Text colour fields changed nothing live or in Customize.
    Pass them as --sv-head-* vars (preset = var fallback) and
    gate logo/nav recolour on sv-head-custom; blank fields keep
    the designed header byte-identical. Seller background with
    no text colour gets a luminance-picked text colour instead
    of the preset's (white logo on pale yellow, Pulse leg). */
 const fg=sellerFg||(sellerBg?lumPick(sellerBg):undefined)||(dark?'#fff':safeColor(theme.text));
 const headCustom=!!(sellerBg||sellerFg);
 const wishOn=wishlistEnabled===true; // dec29-next77: 'false' string par band wishlist nav mein tha
 // dec31-next144: legacy impersonating store name never renders as
 // the header identity (create/rename refuse it now).
 const safeStoreName=typeof storeName==='string'&&storeName.trim()&&!isImpersonatingStoreName(storeName)?storeName.trim().slice(0,80):'Store'; // dec30-next86 be-had naam header phaila deta tha
 const nav=header.nav.filter(l=>wishOn||l.href!=='/wishlist');
 if(wishOn&&!nav.some(l=>l.href==='/wishlist'))nav.push({label:'Wishlist',href:'/wishlist'});
 // Menus editor (complete100/078): assigned header menu wins, with dropdowns;
 // optional mobile menu renders as a collapsible row under the header.
 const menus=safeMenus(theme);
 const stripWish=(items:any[],depth=0):any[]=>{
  const list=(Array.isArray(items)?items:[]).filter(it=>it&&typeof it==='object');
  if(wishOn||depth>4)return list;
  return list.filter(it=>menuItemPath(it)!=='/wishlist')
   .map(it=>({...it,children:stripWish(it.children,depth+1)}))};
 const headMenuRaw=theme.menus?menuAt(menus,'header'):undefined;
 const headMenu=headMenuRaw?{...headMenuRaw,items:stripWish(headMenuRaw.items)}:undefined;
 const mobileMenuRaw=theme.menus?menuAt(menus,'mobile'):undefined;
 const mobileMenu=mobileMenuRaw?{...mobileMenuRaw,items:stripWish(mobileMenuRaw.items)}:undefined;
 const menuLink=(it:any,key:string,indent=0)=>(menuItemExternal(it)||it.newTab)
  ? <a key={key} href={menuItemHref(enc,it,menuTargets)} target="_blank" rel="noreferrer" style={indent?{marginInlineStart:indent}:undefined}>{translateChromeLabel(it.label,locale)}{it.badge?` · ${it.badge}`:''}</a>
  : <Link key={key} href={menuItemHref(enc,it,menuTargets)} style={indent?{marginInlineStart:indent}:undefined}>{translateChromeLabel(it.label,locale)}{it.badge?<span className="pill" style={{marginInlineStart:5}}>{it.badge}</span>:null}</Link>;
 // 3-level dropdown: children, then grandchildren indented under them.
 const dropdownKids=(kids:any[])=>(Array.isArray(kids)?kids:[]).flatMap(c=>[
   menuLink(c,c.id),
   ...(c.children||[]).map((g:any)=>menuLink(g,g.id,18))]);
 const mobileKids=(items:any[],depth:number):any[]=>(Array.isArray(items)&&depth<=4?items:[]).flatMap(it=>[
   <span key={it.id} style={{marginInlineStart:depth*18}}>{menuLink(it,it.id+'-m')}</span>,
   ...mobileKids(it.children||[],depth+1)]);
 return (
  <header className={`header${headCustom?' sv-head-custom':''}${centered?' sv-h-centered':''}${centered&&(theme.preset==='elegant'||theme.preset==='rose')?' sv-h-masthead':''}${mobileMenu&&liveMenuItems(mobileMenu.items,menuTargets).length?' has-mobile-menu':''}`} style={{...(bg?{background:bg}:{}),color:fg,
   ...(sellerBg?{['--sv-head-bg' as any]:sellerBg}:{}),
   ...(headCustom&&fg?{['--sv-head-fg' as any]:fg}:{}),...(header.sticky?{}:{position:'static' as const})}}>
   <style>{`.header.header .nav a,.header.header .logo{min-height:52px;display:inline-flex;align-items:center}`}</style>
   <div className="container header-in" style={centered?{flexDirection:'column',height:'auto',padding:'16px 20px',justifyContent:'center'}:{}}>
    <Link href={`/s/${enc}`} className="logo" style={{color:fg}}>
     {header.logoImage
      ? <img src={header.logoImage} alt={header.logoText||safeStoreName} style={{width:header.logoWidth,maxHeight:56,objectFit:'contain',display:'block'}}/>
      : (header.logoText||safeStoreName)}
    </Link>
    <nav className="nav" aria-label={t('mainNavigation',locale)}>{headMenu
      ? liveMenuItems(headMenu.items,menuTargets).map(it=>{
         const kids=it.children;
         if(menuItemPath(it)==='/wishlist'&&wishOn&&!kids.length)
          return <Link key={it.id} href={`/s/${enc}/wishlist`}><WishlistCount slug={slug}/></Link>;
         if(!kids.length)return menuLink(it,it.id);
         return <details key={it.id} style={{position:'relative'}}>
          <summary style={{cursor:'pointer',listStyle:'none',minHeight:52,display:'inline-flex',alignItems:'center',padding:'4px 6px'}} aria-label={`${translateChromeLabel(it.label,locale)} menu kholein`}>{translateChromeLabel(it.label,locale)}{it.badge?<span className="pill" style={{marginInlineStart:5}}>{it.badge}</span>:null} ▾</summary>
          <div style={{position:'absolute',top:'calc(100% + 10px)',insetInlineStart:0,zIndex:60,minWidth:200,display:'grid',gap:10,
           padding:'14px 16px',borderRadius:14,background:safeColor(theme.surface)||'#fff',color:safeColor(theme.text),
           border:'1px solid rgba(0,0,0,.08)',boxShadow:'0 18px 40px rgba(0,0,0,.16)'}}>
           {menuLink(it,it.id+'-self')}{dropdownKids(kids)}
          </div></details>;})
      : nav.map((l,i)=>l.href==='/wishlist'&&wishOn
      ? <Link key={i} href={`/s/${enc}/wishlist`}><WishlistCount slug={slug}/></Link>
       : <NavLink key={i} slug={enc} link={l} locale={locale}/>)}</nav>
    {/* Chips wrapper (next144): market/language/search group so the
        phone header can merge rows (logo+Account+Cart / chips / nav)
        instead of stacking each control on its own 52px row —
        188-356px of header pushed the hero below the fold. Desktop
        display:contents keeps the old spacing byte-identical. */}
    <span className="sv-h-chips">
    {markets&&markets.length>1&&<MarketSelector slug={slug} markets={markets} fg={fg}/>}
    <LanguageToggle initialLocale={locale} enabled={languages} fg={fg}/>
    <StoreSearch slug={slug} currency={theme.currency||'Rs'} accent={theme.accent} fg={fg}/>
    </span>
    <Link href={`/s/${enc}/account`} className="sv-h-account" style={{color:fg,fontWeight:600,minHeight:52,display:'inline-flex',alignItems:'center',padding:'4px 6px'}} aria-label={t('account',locale)}>{t('account',locale)}</Link>
    {header.showCart&&<span className="sv-h-cart"><CartDrawer slug={slug} currency={theme.currency||'Rs'} accent={theme.accent} freeOver={freeOver} codEnabled={codEnabled} bankTransferEnabled={bankTransferEnabled} markets={markets} showCartNote={showCartNote} minOrderAmount={minOrderAmount}/></span>}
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
 const theme=asTheme(rawTheme);const enc=encodeURIComponent(slug);
 const storeRaw=rawStore&&typeof rawStore==='object'?rawStore:{};
 const store={name:typeof storeRaw.name==='string'&&storeRaw.name.trim()&&!isImpersonatingStoreName(storeRaw.name)?storeRaw.name.trim().slice(0,80):'Store', // dec31-next144 legacy impersonating name
  description:cap(storeRaw.description,300),
  category:cap(storeRaw.category,80)}; // dec30-next86 be-had naam/about footer phaila deta tha // dec29-next77 object naam footer gira deta tha
 const settings=rawSettings&&typeof rawSettings==='object'&&!Array.isArray(rawSettings)?rawSettings:{};
 const seenPg=new Set<string>();const pages=(Array.isArray(rawPages)?rawPages:[]).filter(p=>p&&typeof p==='object'&&typeof p.slug==='string'&&p.slug&&typeof p.title==='string'&&p.title&&!seenPg.has(p.slug)&&(seenPg.add(p.slug),true)).slice(0,30); // dec30-next86 dohra slug key/link
 const wishOn=wishlistEnabled===true;
 const safeEmail=typeof contactEmail==='string'&&/^[^@\s?&#]+@[^@\s?&#]+\.[^@\s?&#]+$/.test(contactEmail.trim())?contactEmail.trim():''; // dec29-next77 mailto ?bcc= injection
 const phoneRaw=(typeof settings?.phone==='string'||typeof settings?.phone==='number')?String(settings.phone).trim():'';
 const phoneDigits=phoneRaw.replace(/[^0-9]/g,'');
 const safePhone=/^[+0-9][0-9\s().-]*$/.test(phoneRaw)&&phoneDigits.length>=7&&phoneDigits.length<=15?phoneRaw:''; // dec29-next77 tel:123 murda link
 const {footer}=safeHeaderFooter(theme);
 const socials=[['instagramUrl','Instagram'],['facebookUrl','Facebook'],['tiktokUrl','TikTok']]
  .filter(([k])=>settings?.[k]) as [string,string][];
 const footMenu=theme.menus?menuAt(safeMenus(theme),'footer'):undefined;
 const stripWishF=(items:any[],depth=0):any[]=>{
  const list=(Array.isArray(items)?items:[]).filter(it=>it&&typeof it==='object');
  if(wishOn||depth>4)return list;
  return list.filter(it=>menuItemPath(it)!=='/wishlist')
   .map(it=>({...it,children:stripWishF(it.children,depth+1)}))};
 const footItems=footMenu?liveMenuItems(stripWishF(footMenu.items),menuTargets):[];
 const footLink=(it:any,key:string)=>(menuItemExternal(it)||it.newTab)
  ? <a key={key} href={menuItemHref(enc,it,menuTargets)} target="_blank" rel="noreferrer">{translateChromeLabel(it.label,locale)}</a>
  : <Link key={key} href={menuItemHref(enc,it,menuTargets)}>{translateChromeLabel(it.label,locale)}</Link>;
 const footKids=(items:any[],depth:number):any[]=>(Array.isArray(items)&&depth<=4?items:[]).flatMap(it=>[
  <span key={it.id} style={{marginInlineStart:depth*14}}>{footLink(it,it.id+'-f')}</span>,
  ...footKids(it.children||[],depth+1)]);
 /* next148 jan: a non-preset (custom/imported) footer has no preset
    CSS to rescue it — headings were hard '#fff' and body fell to
    globals .footer grey #9ca3af, so a seller-set light background
    (or light primary) with no text colour hid every heading
    (1.11:1) and washed the body out (2.28:1), while Customize and
    the themes list previewed readable dark text. Presets keep
    their designed footer colours (!important in themes-distinct;
    a missing preset renders as Minimal in the layout), so only
    non-preset themes get a text colour picked from the effective
    background luminance — the copy-link fix (next147) completed:
    seller-set text colour still wins everywhere. */
 const sellerFootBg=safeColor(footer.background);
 const footBg=sellerFootBg||safeColor(theme.primary);
 const presetKey=typeof theme.preset==='string'?theme.preset.trim().toLowerCase():'';
 const knownPreset=!presetKey||['minimal','bold','elegant','fresh','luxe','rose','zero','market','studio'].includes(presetKey);
 const bgLum=(()=>{const m=/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(footBg||'');
  if(!m)return null;let h=m[1];if(h.length===3)h=h.split('').map(c=>c+c).join('');
  const n=parseInt(h,16);
  return (0.299*(n>>16)+0.587*((n>>8)&255)+0.114*(n&255))/255;})();
 /* next149 jan: seller background now wins on presets too
    (--sv-foot-bg var, preset = fallback), so the luminance
    pick applies whenever the seller set a background — preset
    body/heading colours on a pale seller footer were the
    next148 invisible-headings bug in reverse. */
 const autoFg=(sellerFootBg||!knownPreset)&&bgLum!==null?(bgLum>0.6?'#111827':'#f9fafb'):undefined;
 const footFg=safeColor(footer.textColor)||autoFg;
 const headFg=footFg||'#fff';
 return <footer className="footer" style={{background:footBg,...(footFg?{color:footFg}:{}),
   ...(sellerFootBg?{['--sv-foot-bg' as any]:sellerFootBg}:{}),
   ...((sellerFootBg||safeColor(footer.textColor))&&footFg?{['--sv-foot-head' as any]:footFg}:{})}}>
  <style>{`.footer.footer a{min-height:52px;display:inline-flex;align-items:center}`}</style>
  <div className="container">
   <div className="row between sv-f-cols" style={{alignItems:'flex-start',gap:32,flexWrap:'wrap'}}>
    <div className="sv-f-brand" style={{maxWidth:360}}>
     <b style={{color:headFg,fontSize:20}}>{store.name}</b>
     <p>{cap(footer.about,300)||store.description||store.category}</p>
     {footer.showNewsletter&&<FooterSubscribe slug={slug} title={footer.newsletterTitle}/>}
    </div>
    {footItems.length>0
     ? footItems.map(it=><div className={`sv-f-col${(it.children||[]).length>6?' sv-f-col-many':''}`} key={it.id}>
        <b style={{color:headFg}}>{translateChromeLabel(it.label,locale)}</b>
        <div className="sv-f-links" style={{display:'grid',gap:8,marginTop:10}}>
         {(it.children||[]).length?footKids(it.children,0):footLink(it,it.id+'-self')}
        </div>
       </div>)
     : footer.columns.map((col,i)=><div className={`sv-f-col${col.links.length>6?' sv-f-col-many':''}`} key={i}>
     <b style={{color:headFg}}>{translateChromeLabel(col.title,locale)}</b>
     <div className="sv-f-links" style={{display:'grid',gap:8,marginTop:10}}>
      {col.links.filter(l=>!String(l.href).includes('owner-login')&&(wishOn||l.href!=='/wishlist')).map((l,j)=><NavLink key={j} slug={enc} link={l} locale={locale}/>)}
     </div>
    </div>)}
    {footer.showPages&&pages.length>0&&<div className={`sv-f-col${pages.length>6?' sv-f-col-many':''}`}>
     <b style={{color:headFg}}>{t('pages',locale)}</b>
     <div className="sv-f-links" style={{display:'grid',gap:8,marginTop:10}}>
      {pages.map(p=><Link key={p.slug} href={`/s/${enc}/pages/${encodeURIComponent(p.slug)}`}>{p.title.slice(0,120)}</Link>)}
     </div>
    </div>}
   </div>
   {/* Never publish a personal account email: settings.email is seeded from
       the seller account (owner's Gmail included). Layout passes contactEmail
       only when it differs from the account + platform-owner email. */}
   {/* next147 jan: legal+social+copyright regrouped as one bottom
       bar (phone: one wrapping row set under a divider instead of
       three stacked rows + margins; desktop block = unchanged).
       next148: contact joins the bar too — on a phone it was its
       own 92px two-row block above the divider, so the meta zone
       read as two stacked systems; now address/phone/email flow
       first in the same bar, copyright last. Desktop wrapper is
       display:contents, so desktop order/margins are unchanged. */}
   <div className="sv-f-bottom">
   {footer.showContact&&([settings?.address,settings?.city,safePhone,safeEmail].some(Boolean))&&<address className="sv-f-contact" style={{marginTop:16,fontStyle:'normal',display:'flex',gap:'4px 14px',flexWrap:'wrap',overflowWrap:'anywhere'}}>
     {[settings?.address,settings?.city].filter(v=>typeof v==='string'&&v).length>0&&<span style={{display:'inline-flex',alignItems:'center',minHeight:52}}>{[settings?.address,settings?.city].filter(v=>typeof v==='string'&&v).map(v=>v.slice(0,200)).join(', ')}</span>}
     {safePhone&&telHref(safePhone)&&<a href={telHref(safePhone)!}>{safePhone}</a>}
     {safeEmail&&mailtoHref(safeEmail)&&<a href={mailtoHref(safeEmail)!}>{safeEmail}</a>}
    </address>}
   <p className="sv-f-legal" style={{marginTop:10,display:'flex',gap:16,flexWrap:'wrap'}}>
    <Link href={`/s/${enc}/policies`}>{t('policies',locale)}</Link>
    <Link href={`/s/${enc}/track`}>{t('trackOrder',locale)}</Link>
    <Link href={`/s/${enc}/unsubscribe`}>{t('unsubscribe',locale)}</Link>
    <Link href="/accessibility">{t('accessibility',locale)}</Link>
   </p>
   {footer.showSocial&&socials.length>0&&<div className="row sv-f-social">
    {socials.filter(([k])=>isPublicHttpUrl(settings[k],{httpsOnly:true})).map(([k,label])=><a key={k} href={String(settings[k]).trim()} target="_blank" rel="noreferrer">{label}</a>) /* dec28-next36: legacy loopback/userinfo socials dropped */}
   </div>}
   <p className="sv-f-copy" style={{marginTop:28}}>{cap(footer.copyright,160)||`© ${new Date().getFullYear()} ${store.name}`}
    {footer.showPoweredBy&&<> · {t('poweredBy',locale)} <Link href="/" style={{color:footFg||'inherit',fontWeight:700}}>Storvia</Link>{/* next147: was '#fff' — invisible on light footers (minimal/studio) */}</>}
   </p>
   </div>
  </div>
 </footer>;
}
