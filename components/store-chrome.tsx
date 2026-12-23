import Link from 'next/link';
import {CartDrawer} from '@/components/cart-drawer';
import {WishlistCount} from '@/components/wishlist';
import {FooterSubscribe} from '@/components/footer-subscribe';
import {normalizeHeaderFooter,resolveHref,isExternal} from '@/lib/header-footer';
import {normalizeMenus,menuAt,menuItemHref,menuItemExternal,menuItemPath} from '@/lib/menus';
import {StoreSearch} from '@/components/store-search';
import {MarketSelector} from '@/components/market-selector';
/** Storefront header/footer rendered from theme.header / theme.footer
 * (complete100/050). Defaults reproduce the old hardcoded chrome. */
function NavLink({slug,link}:{slug:string;link:{label:string;href:string}}){
 const href=resolveHref(slug,link.href);
 return isExternal(link.href)
  ? <a href={href} target="_blank" rel="noreferrer">{link.label}</a>
  : <Link href={href}>{link.label}</Link>;
}
export function StoreHeader({slug,storeName,theme,wishlistEnabled,freeOver,codEnabled,bankTransferEnabled,markets}:{slug:string;storeName:string;theme:any;wishlistEnabled?:boolean;freeOver?:number;codEnabled?:boolean;bankTransferEnabled?:boolean;markets?:{country:string;currency:string;label:string;isDefault?:boolean}[]}){
 const {header}=normalizeHeaderFooter(theme);
 const dark=theme.headerStyle==='dark';const centered=theme.headerStyle==='centered';
 const bg=header.background||(dark?theme.primary:undefined);
 const fg=header.textColor||(dark?'#fff':theme.text);
 const nav=[...header.nav];
 if(wishlistEnabled&&!nav.some(l=>l.href==='/wishlist'))nav.push({label:'Wishlist',href:'/wishlist'});
 // Menus editor (complete100/078): assigned header menu wins, with dropdowns;
 // optional mobile menu renders as a collapsible row under the header.
 const menus=normalizeMenus(theme);
 const headMenu=theme.menus?menuAt(menus,'header'):undefined;
 const mobileMenu=theme.menus?menuAt(menus,'mobile'):undefined;
 const menuLink=(it:any,key:string)=>(menuItemExternal(it)||it.newTab)
  ? <a key={key} href={menuItemHref(slug,it)} target="_blank" rel="noreferrer">{it.label}{it.badge?` · ${it.badge}`:''}</a>
  : <Link key={key} href={menuItemHref(slug,it)}>{it.label}{it.badge?<span className="pill" style={{marginLeft:5}}>{it.badge}</span>:null}</Link>;
 return (
  <header className="header" style={{...(bg?{background:bg}:{}),color:fg,...(header.sticky?{}:{position:'static' as const})}}>
   <div className="container header-in" style={centered?{flexDirection:'column',height:'auto',padding:'16px 20px',justifyContent:'center'}:{}}>
    <Link href={`/s/${slug}`} className="logo" style={{color:fg}}>
     {header.logoImage
      ? <img src={header.logoImage} alt={header.logoText||storeName} style={{width:header.logoWidth,maxHeight:56,objectFit:'contain',display:'block'}}/>
      : (header.logoText||storeName)}
    </Link>
    <nav className="nav">{headMenu
      ? headMenu.items.filter(i=>i.visible).map(it=>{
         const kids=it.children.filter(c=>c.visible);
         if(menuItemPath(it)==='/wishlist'&&wishlistEnabled&&!kids.length)
          return <Link key={it.id} href={`/s/${slug}/wishlist`}><WishlistCount slug={slug}/></Link>;
         if(!kids.length)return menuLink(it,it.id);
         return <details key={it.id} style={{position:'relative'}}>
          <summary style={{cursor:'pointer',listStyle:'none'}}>{it.label}{it.badge?<span className="pill" style={{marginLeft:5}}>{it.badge}</span>:null} ▾</summary>
          <div style={{position:'absolute',top:'calc(100% + 10px)',left:0,zIndex:60,minWidth:200,display:'grid',gap:10,
           padding:'14px 16px',borderRadius:14,background:theme.surface||'#fff',color:theme.text,
           border:'1px solid rgba(0,0,0,.08)',boxShadow:'0 18px 40px rgba(0,0,0,.16)'}}>
           {menuLink(it,it.id+'-self')}{kids.map(c=>menuLink(c,c.id))}
          </div></details>;})
      : nav.map((l,i)=>l.href==='/wishlist'&&wishlistEnabled
      ? <Link key={i} href={`/s/${slug}/wishlist`}><WishlistCount slug={slug}/></Link>
      : <NavLink key={i} slug={slug} link={l}/>)}</nav>
    {markets&&markets.length>1&&<MarketSelector slug={slug} markets={markets} fg={fg}/>}
    <StoreSearch slug={slug} currency={theme.currency||'Rs'} accent={theme.accent} fg={fg}/>
    <Link href={`/s/${slug}/account`} style={{color:fg,fontWeight:600}}>Account</Link>
    {header.showCart&&<CartDrawer slug={slug} currency={theme.currency||'Rs'} accent={theme.accent} freeOver={freeOver} codEnabled={codEnabled} bankTransferEnabled={bankTransferEnabled}/>}
   </div>
   {mobileMenu&&mobileMenu.items.some(i=>i.visible)&&<details className="container" style={{paddingBottom:12}}>
    <summary style={{cursor:'pointer',fontWeight:700}}>☰ {mobileMenu.title}</summary>
    <div style={{display:'grid',gap:10,paddingTop:12}}>
     {mobileMenu.items.filter(i=>i.visible).map(it=><span key={it.id} style={{display:'grid',gap:8}}>
      {menuLink(it,it.id)}
      {it.children.filter(c=>c.visible).map(c=><span key={c.id} style={{marginLeft:18}}>{menuLink(c,c.id)}</span>)}
     </span>)}
    </div></details>}
  </header>
 );
}
export function StoreFooter({slug,store,theme,settings,pages,contactEmail=''}:{slug:string;store:any;theme:any;settings:any;pages:{id:string;slug:string;title:string}[];contactEmail?:string}){
 const {footer}=normalizeHeaderFooter(theme);
 const socials=[['instagramUrl','Instagram'],['facebookUrl','Facebook'],['tiktokUrl','TikTok']]
  .filter(([k])=>settings?.[k]) as [string,string][];
 return <footer className="footer" style={{background:footer.background||theme.primary,...(footer.textColor?{color:footer.textColor}:{})}}>
  <div className="container">
   <div className="row between" style={{alignItems:'flex-start',gap:32,flexWrap:'wrap'}}>
    <div style={{maxWidth:360}}>
     <b style={{color:footer.textColor||'#fff',fontSize:20}}>{store.name}</b>
     <p>{footer.about||store.description||store.category}</p>
     {footer.showNewsletter&&<FooterSubscribe slug={slug} title={footer.newsletterTitle}/>}
    </div>
    {footer.columns.map((col,i)=><div key={i}>
     <b style={{color:footer.textColor||'#fff'}}>{col.title}</b>
     <div style={{display:'grid',gap:8,marginTop:10}}>
      {col.links.filter(l=>!String(l.href).includes('owner-login')).map((l,j)=><NavLink key={j} slug={slug} link={l}/>)}
     </div>
    </div>)}
    {footer.showPages&&pages.length>0&&<div>
     <b style={{color:footer.textColor||'#fff'}}>Pages</b>
     <div style={{display:'grid',gap:8,marginTop:10}}>
      {pages.map(p=><Link key={p.id} href={`/s/${slug}/pages/${p.slug}`}>{p.title}</Link>)}
     </div>
    </div>}
   </div>
   {/* Never publish a personal account email: settings.email is seeded from
       the seller account (owner's Gmail included). Layout passes contactEmail
       only when it differs from the account + platform-owner email. */}
   {footer.showContact&&<p style={{marginTop:16}}>{[settings?.address,settings?.city,settings?.phone,contactEmail].filter(Boolean).join(' · ')}</p>}
   <p style={{marginTop:10,display:'flex',gap:16,flexWrap:'wrap'}}>
    <Link href={`/s/${slug}/policies`}>Policies</Link>
    <Link href={`/s/${slug}/track`}>Track order</Link>
    <Link href={`/s/${slug}/unsubscribe`}>Unsubscribe</Link>
   </p>
   {footer.showSocial&&socials.length>0&&<div className="row">
    {socials.map(([k,label])=><a key={k} href={settings[k]} target="_blank" rel="noreferrer">{label}</a>)}
   </div>}
   <p style={{marginTop:28}}>{footer.copyright||`© ${new Date().getFullYear()} ${store.name}`}
    {footer.showPoweredBy&&<> · Powered by <Link href="/" style={{color:footer.textColor||'#fff',fontWeight:700}}>Storvia</Link></>}
   </p>
  </div>
 </footer>;
}
