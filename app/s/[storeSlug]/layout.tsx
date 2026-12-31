import './themes-redo.css';
import './storefront-polish.css'; // 52px thumbs + no-hscroll on EVERY shopper page (home/wishlist/collections/policies/blog too, not only cart/checkout)
import './themes-distinct.css';

import Link from 'next/link';import {notFound} from 'next/navigation';
import {getStore} from '@/lib/store';import {prisma} from '@/lib/prisma';import {CartCount} from '@/components/storefront';import {PixelScripts} from '@/components/pixels';import {FunnelTracker} from '@/components/funnel-tracker';import {publicPixelSettings} from '@/lib/pixel-ids';import {TikTokPixelConnect} from '@/components/tiktok-pixel';import {hasApp} from '@/lib/apps';import {googleFontsHref,sanitizeColorsFonts} from '@/lib/theme-editor';import {AnnouncementBar} from '@/components/announcement-bar';import {CountdownBar} from '@/components/countdown-timer';import {countdownConfig} from '@/lib/countdown';
import {StoreHeader,StoreFooter} from '@/components/store-chrome';import {WhatsAppButton} from '@/components/whatsapp-button';import {whatsappConfig} from '@/lib/whatsapp';
import {InAppBrowserNote} from '@/components/in-app-browser-note'; // dec31-next110
import {JsonLd} from '@/components/json-ld';import {storeMetadata,storeJsonLd} from '@/lib/seo';
import {getPlanAccess,planRecordFromStore} from '@/lib/plan-state';import {marketsFromSettings,countryName} from '@/lib/markets';import {parseCheckoutSettings} from '@/lib/checkout-settings';import {isOwnerEmail} from '@/lib/owner-role';
import {cookies} from 'next/headers';
import {liveWhere} from '@/lib/content';import {menuTargetLists,menuTargetMaps} from '@/lib/menu-targets';
import {LOCALE_COOKIE,localeDir,resolveStoreLocale,storeLanguageSettings} from '@/lib/i18n';
export const dynamic='force-dynamic';
/** Layout/metadata errors escape the segment error boundary and 500 the
 *  whole store, so nothing here may throw on one store's stored data:
 *  every chrome input is computed through `safe` with a plain fallback. */
const safe=<T,>(fn:()=>T,fallback:T):T=>{try{return fn()}catch(e){
 console.error('[storefront] chrome input failed:',e instanceof Error?e.message:e);return fallback}};
export async function generateMetadata({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;
 try{
  const store=await getStore(storeSlug,{preview:true});
  const meta:any=storeMetadata(store as any);
  // Draft preview must never be indexed or shared as the live store.
  if((store as any)?.previewTheme)meta.robots={index:false,follow:false};
  return meta;
 }catch(e){
  // Metadata must never take the store down with it.
  console.error('[storefront] metadata failed:',e instanceof Error?e.message:e);
  return {title:'Store',robots:{index:false,follow:false}};
 }
}
export default async function Layout({children,params}:{children:React.ReactNode;params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const store=await getStore(storeSlug,{preview:true});if(!store)notFound();
 const t=sanitizeColorsFonts(store.themeObj);const fontHref=googleFontsHref(t.font,t.headingFont);
 if((store.settingsObj as any).storeOpen===false)return <div className="auth-wrap"><div className="card auth-card" style={{textAlign:'center'}}>
  <h1>{store.name}</h1><p className="muted">{typeof (store.settingsObj as any).pausedMessage==='string'&&(store.settingsObj as any).pausedMessage||'Store abhi band hai — kuch dair baad dobara dekhein. Pehle se order kiya hai to fikar na karein, order number aur mobile number se track ho jayega jab store khulegi; paisay dobara na bhejein.'}</p>
  <div className="row" style={{justifyContent:'center',flexWrap:'wrap',gap:10,marginTop:16}}><Link className="btn" href="/" style={{minHeight:52,alignItems:'center'}}>Storvia par wapas</Link><Link className="btn secondary" href="/signup" style={{minHeight:52,alignItems:'center'}}>Apni store banayein</Link></div>
  <p className="muted">Powered by <Link href="/" style={{fontWeight:700,display:'inline-flex',alignItems:'center',minHeight:52}}>Storvia</Link></p></div></div>;
 const planPaused=((store as any).planStatus==='paused'||(store as any).trialStartedAt||(store as any).currentPeriodEndsAt)
  &&!getPlanAccess(planRecordFromStore(store as any)).storefrontLive;
 if(planPaused||(store as any).status==='suspended')return <div className="auth-wrap"><div className="card auth-card" style={{textAlign:'center'}}>
  <h1>{store.name}</h1><p className="muted">Ye store abhi nahi khul rahi — kuch dair baad dobara try karein. Pehle se order kiya hai to dobara order ya dobara payment na karein.</p>
  <div className="row" style={{justifyContent:'center',flexWrap:'wrap',gap:10,marginTop:16}}><Link className="btn" href="/" style={{minHeight:52,alignItems:'center'}}>Storvia par wapas</Link><Link className="btn secondary" href="/signup" style={{minHeight:52,alignItems:'center'}}>Apni store banayein</Link></div>
  <p className="muted">Powered by <Link href="/" style={{fontWeight:700,display:'inline-flex',alignItems:'center',minHeight:52}}>Storvia</Link></p></div></div>;
 const settings=store.settingsObj;
 const {languages}=storeLanguageSettings(settings);
 const locale=resolveStoreLocale((await cookies()).get(LOCALE_COOKIE)?.value,settings);
 // One parallel batch (no sequential round-trips): the storefront HTML
 // must arrive complete — name, products, prices — not as a loading shell.
 // Narrow select + catch on every query: this layout is outside the
 // segment error boundary, so one drifted/missing column (full-row
 // select) or a transient DB error here 500'd the entire store while
 // the homepage stayed fine. Footer pages/menu targets are chrome —
 // degrade to empty, never to an error page.
 const [pages,targetLists,ownerRow]=await Promise.all([
  prisma.page.findMany({where:{storeId:store.id,...liveWhere()},
   select:{id:true,slug:true,title:true},orderBy:{title:'asc'}})
   .catch((e:any)=>{console.error('[storefront] pages query failed:',e?.message||e);return[] as {id:string;slug:string;title:string}[]}),
  menuTargetLists(store.id).catch(()=>null),
  prisma.user.findUnique({where:{id:store.ownerId},select:{email:true}}).catch(()=>null)]);
 const menuTargets=targetLists?safe(()=>menuTargetMaps(targetLists),undefined):undefined;
 const rawEmail=String(settings.email||'').trim().toLowerCase();
 const contactEmail=rawEmail&&rawEmail!==String(ownerRow?.email||'').toLowerCase()&&!isOwnerEmail(rawEmail)?rawEmail:'';
 const marketList=safe(()=>marketsFromSettings(settings).markets.filter(m=>m.active!==false)
  .map(m=>({country:m.country,currency:m.currency,label:countryName(m.country),isDefault:!!m.isDefault,exchangeRate:m.exchangeRate||1})),[] as {country:string;currency:string;label:string;isDefault:boolean;exchangeRate:number}[]);
 const pixelSettings=safe(()=>publicPixelSettings(settings),{metaPixelId:'',tiktokPixelId:'',gaId:'',gtmId:'',currency:'Rs'});
 const jsonLd=safe(()=>storeJsonLd(store as any),null);
 const showCartNote=safe(()=>parseCheckoutSettings(store.settings).showCartNote,true);
 return <div lang={locale} dir={localeDir(locale)} className={`sv-storefront cardstyle-${t.cardStyle||'soft'} theme-${t.preset||'minimal'} headerstyle-${t.headerStyle||'classic'}`} style={{background:t.background,color:t.text,fontFamily:t.font,fontSize:t.bodySize,minHeight:'100vh',['--sv-radius' as any]:`${t.radius??18}px`,['--sv-accent' as any]:t.accent,['--sv-primary' as any]:t.primary,['--sv-surface' as any]:t.surface,['--sv-muted' as any]:t.muted,['--sv-button-text' as any]:t.buttonText}}>
  {fontHref&&<link rel="stylesheet" href={fontHref}/>}
  {/* Urdu font whenever Urdu is published (toggle label اردو must
      render before Urdu is active); stamp html
      lang/dir before hydration so client checkout matches SSR chrome. */}
  {languages.includes('ur')&&<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Nastaliq+Urdu:wght@400;700&display=swap"/>}
  <script dangerouslySetInnerHTML={{__html:`document.documentElement.lang='${locale}';document.documentElement.dir='${localeDir(locale)}'`}}/>
  <style>{`.sv-storefront{overflow-x:clip;max-width:100%}.sv-storefront main,.sv-storefront .container{min-width:0;max-width:100%}.sv-storefront img,.sv-storefront video,.sv-storefront iframe{max-width:100%}.sv-storefront table{max-width:100%}.sv-storefront pre{max-width:100%;overflow-x:auto}.sv-storefront .btn,.sv-storefront .btn.small{min-height:52px}.sv-storefront input.input,.sv-storefront select.input,.sv-storefront textarea.input,.sv-storefront button.sv-select-btn.input{min-height:52px}.sv-storefront a.pill{display:inline-flex;align-items:center;min-height:52px}.sv-storefront .header .logo,.sv-storefront .header-in>a{display:inline-flex;align-items:center;min-height:52px;min-width:0;overflow-wrap:anywhere}.sv-storefront .header .nav a,.sv-storefront .header .nav summary{display:inline-flex;align-items:center;min-height:52px}.sv-storefront .footer a{display:inline-flex;align-items:center;min-height:52px;max-width:100%;overflow-wrap:anywhere}.sv-storefront .sv-mobile-menu>summary{display:flex;align-items:center;min-height:52px;cursor:pointer}@media(max-width:900px){.sv-storefront .header.has-mobile-menu .nav{display:none!important}.sv-storefront .header-in{column-gap:10px}.sv-storefront input.input,.sv-storefront select.input,.sv-storefront textarea.input{font-size:16px}} .sv-storefront [id]{scroll-margin-top:96px}.sv-storefront img{max-width:100%}.sv-storefront .header-in{flex-wrap:wrap;height:auto;min-height:68px;padding-top:8px;padding-bottom:8px;row-gap:8px}@media(max-width:900px){.sv-storefront .header-in{flex-wrap:wrap;height:auto;row-gap:8px}.sv-storefront .header-in>*{min-width:0;max-width:100%}.sv-storefront .header .nav{display:flex;order:10;flex:1 1 100%;flex-wrap:wrap;gap:6px;overflow:visible;white-space:normal}.sv-storefront .header .nav a,.sv-storefront .header .nav summary{max-width:100%;white-space:normal;overflow-wrap:anywhere}.sv-storefront .header .nav details{max-width:100%}.sv-storefront .header .nav details>div{position:static!important;min-width:0!important;max-width:100%;margin-top:8px}.sv-storefront .sv-mobile-menu a{display:inline-flex;min-height:52px;align-items:center;max-width:100%;overflow-wrap:anywhere}}
@media(max-width:480px){.sv-storefront .container{padding-left:14px;padding-right:14px}.sv-storefront .header-in{gap:10px}} .sv-storefront h1,.sv-storefront h2,.sv-storefront h3{font-family:${t.headingFont};font-weight:${t.headingWeight}}.sv-storefront h1{font-size:${t.headingSize}px}.sv-storefront .muted{color:${t.muted}}.sv-storefront .card{background:${t.surface}}`}</style>
  {jsonLd&&<JsonLd data={jsonLd}/>}
  {/* Draft preview: empty pixel binding (blocks events + unloads any
      already-loaded containers) and no funnel/TikTok shopper tracking. */}
  <PixelScripts slug={storeSlug} settings={(store as any).previewTheme?{}:pixelSettings}/>
  {!(store as any).previewTheme&&<><FunnelTracker slug={storeSlug}/>
  <TikTokPixelConnect pixelId={pixelSettings.tiktokPixelId} slug={storeSlug} currency={typeof (settings as any).currency==='string'?(settings as any).currency:'Rs'}/></>}
  {!hasApp(store as any,'countdown')&&<AnnouncementBar slug={storeSlug} theme={t}/>}
  {(store as any).previewTheme&&<div role="status" style={{background:'#1c2a12',color:'#ecfccb',textAlign:'center',padding:'9px 14px',fontSize:13.5,fontWeight:700}}>
   Draft preview — “{String((store as any).previewTheme.name||'')}” is not live. Shoppers still see your published theme.{' '}
   <a href={`/s/${storeSlug}/preview?exit=1`} style={{color:'#bef264',textDecoration:'underline',display:'inline-flex',alignItems:'center',minHeight:52,padding:'0 6px'}}>Exit preview</a></div>}
  {hasApp(store as any,'countdown')&&(()=>{const c=safe(()=>countdownConfig(settings),null);return c?<CountdownBar message={c.message} endsAt={c.endsAt} evergreen={c.evergreen} expiredText={c.expiredText} link={c.link||`/s/${storeSlug}/shop`} background={t.accent}/>:null})()}
  <StoreHeader menuTargets={menuTargets} locale={locale} languages={languages} markets={marketList} slug={storeSlug} storeName={store.name} theme={t} wishlistEnabled={hasApp(store as any,'wishlist')} freeOver={hasApp(store as any,'freeshipping')?(Number(settings.freeShippingOver)||0):undefined} codEnabled={!!settings.codEnabled} bankTransferEnabled={!!(settings as any).bankTransferEnabled} showCartNote={showCartNote} minOrderAmount={Number(settings.minOrderAmount||0)}/>
  <main className="container" style={{paddingTop:28,paddingBottom:20}}><InAppBrowserNote codEnabled={settings.codEnabled===true||settings.codEnabled==='true'}/>{children}</main>
  {hasApp(store as any,'whatsapp')&&(()=>{const c=safe(()=>whatsappConfig(settings),null);return c?<WhatsAppButton config={c} storeName={store.name}/>:null})()}
  <StoreFooter menuTargets={menuTargets} locale={locale} contactEmail={contactEmail} slug={storeSlug} store={store} theme={t} settings={settings} pages={pages} wishlistEnabled={hasApp(store as any,'wishlist')}/>
 </div>
}
