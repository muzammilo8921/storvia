'use client';
import {useEffect,useRef,useState} from 'react';
import {timedFetch,isTimeoutErr} from '@/lib/timed-fetch';
import {useRouter} from 'next/navigation';
import {ShopifyThemeEditor,ChromePreviewChips} from './shopify-theme-editor';
import {THEME_PRESETS} from '@/lib/themes';
import {themeImage} from '@/lib/theme-images';
import {defaultTheme} from '@/lib/utils';
import {currencySymbol} from '@/lib/countries';
import {normalizeHeaderFooter} from '@/lib/header-footer';
import {toast} from './toast';
import {pasteTrimmed} from '@/lib/text-fold';
import {useConfirm} from './modal-drawer';
import styles from './themes-home.module.css';
import {googleFontsHref,isSafeFont} from '@/lib/theme-editor';
import {CountdownTimer} from './countdown-timer';
import {countdownTarget} from '@/lib/countdown';

type Props=React.ComponentProps<typeof ShopifyThemeEditor>&{canManage?:boolean};
/* Wrong-type fields (name/heroTitle:{...}) crashed Themes ERROR 500
   or rendered "[object Object]" (next44 probe). Only text survives. */
const txt=(v:any,fb='')=>typeof v==='string'?v
 :typeof v==='number'&&Number.isFinite(v)?String(v):fb;
/* error:{...} toasted "[object Object]" (next46 probe); 200
   {ok:false} read as success. One shape check for every call. */
/* ok:"false" (string) passed ok===false: Make Live/Delete/Restore
   read as done though the server had not confirmed (next62 probe,
   billing-actions fixed this shape in next61). Every themes API
   returns a real boolean ok. Error text capped — a corrupt 300-char
   invented message printed as fact. */
const errOf=(d:any,fb:string)=>txt(d?.error).trim().slice(0,200)||fb;
const failed=(r:any,d:any)=>!r.ok||d?.ok!==true;
/* Network drop mid-action (next88 probe): fetch throws TypeError
   "Failed to fetch" — shown raw, and Make Live appended "Live
   theme unchanged" though the request may have landed before the
   drop. A network error confirms nothing: say so, name the check. */
const isNetErr=(e:any)=>isTimeoutErr(e)||e instanceof TypeError
 ||/failed to fetch|load failed|network|internet disconnected/i.test(String(e?.message||''));
const errMsg=(e:any,fb:string,unconfirmed:string)=>isNetErr(e)?unconfirmed
 :(typeof e?.message==='string'&&e.message?e.message:fb);
/* Echo id/type/enabled/title/text right but section settings/image
   swapped (button words/link, hero photo) read "now Live"/"Saved"
   over a document the seller never wrote (next69 probe) — the
   whole section must echo, canonicalised like the server
   (lib/sections canonSettings caps/flags). Custom html/css is
   sanitised server-side, so it is not compared raw. */
const secEchoKey=(x:any)=>{
 const canon=(raw:any)=>{if(!raw||typeof raw!=='object'||Array.isArray(raw))return {};
  const out:any=Object.fromEntries(Object.entries(raw).slice(0,20)
   .filter(([,v])=>typeof v==='string'||typeof v==='number'||typeof v==='boolean')
   .map(([k,v])=>[k.slice(0,40),String(v).slice(0,2000)]));
  const on=(v:any)=>v===true||v===1||(typeof v==='string'&&['true','1'].includes(v.trim().toLowerCase()));
  const off=(v:any)=>v===false||v===0||(typeof v==='string'&&['false','0',''].includes(v.trim().toLowerCase()));
  const put=(k:string,a:string,b:string)=>{if(!(k in raw))return;
   if(on(raw[k]))out[k]=a;else if(off(raw[k]))out[k]=b;};
  put('hideButton','1','');put('showViewAll','true','false');
  put('hideSoldOut','true','false');put('showCollectionImage','true','false');
  put('showAverage','1','0');return out;};
 const settings=canon(x?.settings);
 const blocks=Array.isArray(x?.blocks)?x.blocks.filter((b:any)=>b&&typeof b==='object').slice(0,12)
  .map((b:any)=>[txt(b.title).slice(0,200),txt(b.text).slice(0,2000),
   txt(b.image).slice(0,2000),txt(b.link).slice(0,500),b.enabled===false?'0':'1'].join('~')):[];
 return [String(x?.id??''),
  typeof x?.type==='string'?x.type.trim().toLowerCase():'',
  x?.enabled===false?'0':'1',
  typeof x?.title==='string'&&x.title?x.title.slice(0,200):'Section',
  typeof x?.text==='string'?x.text.slice(0,5000):'',
  txt(x?.image).slice(0,2000),txt(x?.collectionSlug).slice(0,100),
  x?.type==='custom'?'':txt(x?.html).slice(0,20000),
  x?.type==='custom'?'':txt(x?.css).slice(0,10000),
  JSON.stringify(Object.keys(settings).sort().map(k=>[k,settings[k]])),
  JSON.stringify(blocks)].join('|');};
/* Preset/sections right but theme colours/font/radius swapped
   (red Minimal) flipped Customize under "now Live" (next69 probe)
   — every styling/word field the seller sent must echo, capped/
   clamped like the server normaliser. Missing expected fields
   are not compared (partial draft payloads). */
const themeEchoOk=(expected:any,got:any)=>{
 if(!expected||typeof expected!=='object'||Array.isArray(expected))return true;
 if(!got||typeof got!=='object'||Array.isArray(got))return false;
 const hex=(v:any)=>{const m=/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(typeof v==='string'?v.trim():'');
  if(!m)return null;const h=m[1].toLowerCase();
  return '#'+(h.length===3?h.split('').map(c=>c+c).join(''):h);};
 for(const k of ['primary','accent','background','text','buttonText','surface','muted','announcementBg','announcementFg']){
  if(expected[k]==null||expected[k]==='')continue;
  const e=hex(expected[k]);if(e&&hex(got[k])!==e)return false;}
 for(const [k,cap] of [['themeName',80],['announcement',600],['announcementLink',500],
   ['heroTitle',200],['heroText',1000],['heroImage',2000]] as const){
  if(typeof expected[k]!=='string')continue;
  if(typeof got[k]!=='string'||got[k].slice(0,cap)!==expected[k].slice(0,cap))return false;}
 for(const k of ['font','headingFont']){
  if(typeof expected[k]!=='string'||!expected[k].trim())continue;
  if(typeof got[k]!=='string'||got[k].trim()!==expected[k].trim())return false;}
 for(const k of ['headerStyle','cardStyle']){
  if(typeof expected[k]!=='string'||!expected[k].trim())continue;
  if(typeof got[k]!=='string'||got[k].trim().toLowerCase()!==expected[k].trim().toLowerCase())return false;}
 if(typeof expected.currency==='string'&&expected.currency.trim()
  &&(typeof got.currency!=='string'
   ||got.currency.trim().toUpperCase()!==expected.currency.trim().toUpperCase()))return false;
 if(typeof expected.announcementOn==='boolean'&&got.announcementOn!==expected.announcementOn)return false;
 const clampN=(v:any,min:number,max:number)=>typeof v==='boolean'||v==null||v===''||typeof v==='object'
  ?null:Number.isFinite(Number(v))?Math.min(max,Math.max(min,Math.round(Number(v)))):null;
 for(const [k,min,max] of [['radius',0,40],['bodySize',12,20],['headingSize',20,64]] as const){
  const e=clampN(expected[k],min,max);if(e==null)continue;
  if(clampN(got[k],min,max)!==e)return false;}
 if(expected.headingWeight!=null&&Number.isFinite(Number(expected.headingWeight))
  &&Number(got.headingWeight)!==Number(expected.headingWeight))return false;
 return true;};
/* Sections/theme echoed right but header/footer swapped (logo
   words, nav links, footer text the seller never wrote) read
   "now Live" and Customize opened that chrome (next70 probe) —
   header/footer must echo too, normalised like the read path
   (defaults filled, blank links dropped) on both sides. A
   partial expected payload with no header/footer object is not
   compared, like missing theme fields above. */
const hfEchoOk=(expected:any,got:any)=>{
 const isObj=(v:any)=>v&&typeof v==='object'&&!Array.isArray(v);
 if(!isObj(expected?.header)&&!isObj(expected?.footer))return true;
 try{return JSON.stringify(normalizeHeaderFooter(
   {header:isObj(expected?.header)?expected.header:{},
    footer:isObj(expected?.footer)?expected.footer:{}}))
  ===JSON.stringify(normalizeHeaderFooter(
   {header:isObj(got?.header)?got.header:{},
    footer:isObj(got?.footer)?got.footer:{}}));}
 catch{return false;}};

type LiveDoc={theme:any;sections:any[];header:any;footer:any};

/** Themes home: sidebar list (9) → Make Live (non-live; disabled on the
 *  active one) → Customize (active only) → editor. The live document is
 *  kept in state and updated on every Make Live/publish, so Customize
 *  always opens the theme that is actually live — never the stale
 *  server props from before a Make Live (which Publish would revert to). */

/** Layout preview, not a stock photo: header / hero / product grid drawn
 *  from the preset's own colours, font, radius and header style, so the
 *  seller sees the layout they are about to Make Live. The hero art sits
 *  inside the hero block only. */
/* Sample products per preset (local art) — grey "Product 1" blocks made
   every theme look unfinished and identical in the grid. */
const SP=(img:string,name:string,price:string)=>({img:`/products/${img}.webp`,name,price});
const SAMPLE_PRODUCTS:Record<string,ReturnType<typeof SP>[]> = {
 minimal:[SP('classic-t-shirt','Classic Tee','Rs 1,499'),SP('denim-jacket','Denim Jacket','Rs 4,999'),SP('leather-wallet','Leather Wallet','Rs 2,299'),SP('smart-watch','Smart Watch','Rs 8,999')],
 bold:[SP('wireless-headphones','Bass Headphones','Rs 6,499'),SP('classic-t-shirt','Heavy Tee','Rs 1,899'),SP('yoga-mat','Training Mat','Rs 2,499'),SP('sports-bottle','Gym Bottle','Rs 1,299')],
 elegant:[SP('leather-wallet','Leather Wallet','Rs 4,299'),SP('scented-candle','Scented Candle','Rs 1,899'),SP('chocolate-box','Chocolate Box','Rs 2,499'),SP('led-table-lamp','Table Lamp','Rs 5,999')],
 fresh:[SP('organic-honey','Organic Honey','Rs 899'),SP('coffee-beans','Coffee Beans','Rs 1,499'),SP('mixed-dry-fruits','Dry Fruits','Rs 1,999'),SP('chocolate-box','Dark Chocolate','Rs 899')],
 luxe:[SP('luxury-perfume','Noir Perfume','Rs 9,999'),SP('smart-watch','Noir Watch','Rs 24,999'),SP('scented-candle','Noir Candle','Rs 3,499'),SP('leather-wallet','Leather Wallet','Rs 6,999')],
 rose:[SP('vitamin-c-serum','Vitamin C Serum','Rs 1,799'),SP('matte-lipstick','Matte Lipstick','Rs 999'),SP('hydrating-moisturiser','Moisturiser','Rs 1,499'),SP('scented-candle','Rose Candle','Rs 1,499')],
 zero:[SP('wireless-headphones','Pulse Headphones','Rs 9,999'),SP('usb-c-charger','Fast Charger','Rs 2,499'),SP('smart-watch','Pulse Watch','Rs 14,999'),SP('bluetooth-speaker','Pulse Speaker','Rs 5,499')],
 market:[SP('wireless-headphones','Headphones','Rs 3,999'),SP('classic-t-shirt','Classic Tee','Rs 999'),SP('usb-c-charger','USB-C Charger','Rs 1,299'),SP('sports-bottle','Steel Bottle','Rs 799')],
 studio:[SP('cotton-throw-blanket','Cotton Throw','Rs 2,999'),SP('led-table-lamp','Table Lamp','Rs 3,499'),SP('ceramic-vase-set','Ceramic Vases','Rs 2,499'),SP('scented-candle','Scented Candle','Rs 999')],
};
function LayoutPreview({preset,liveTheme,storeName,storeDescription,contentTheme,sections,navLabels,appsPreview,chromePreview,headerPreview,footerPreview,footerChrome,footMenu,mobileMenu,wishOn}:any){
 /* The seller's menu carries over on Make Live (assigned menu wins,
    else header.nav), so the preview header must show their labels —
    it hardcoded Home/Shop/Blog/Track for every store (next120). */
 const nav=(Array.isArray(navLabels)?navLabels:['Home','Shop','Blog','Track'])
  .filter((l:any)=>typeof l==='string'&&l.trim())
  .map((l:string)=>l.trim().slice(0,60)).slice(0,30);
 const navText=nav.join('  ');
 const navTextCentered=nav.join('  ·  ');
 const base={...defaultTheme,...(preset?.custom?liveTheme:preset?.theme)};
 /* Seller words carry over on Make Live (hero/announcement), so the
    preview must show THEIR words in the preset's styling — it showed
    the generic "Welcome to our store" + default announcement even
    after the seller had customised both. Draft preview passes the
    draft's own theme as contentTheme. */
 const c=contentTheme||liveTheme||{};
 /* Seller's own uploaded hero carries over on Make Live (activatePreset
    keeps it), so the preview must show it too — it showed preset art,
    and the seller could not tell their photo would stay. Preset art
    from the old theme does NOT carry over, so only a custom upload
    (not a preset/default image) overlays the new preset. */
 const customHero=typeof c.heroImage==='string'&&c.heroImage
  &&!THEME_PRESETS.some((x:any)=>x.theme?.heroImage===c.heroImage)
  &&!c.heroImage.startsWith('/themes/')?c.heroImage:null;
 /* Hero words exactly as shoppers get them (hero-section.tsx): the
    seller's hero section title/text/button win, and the platform
    English defaults render Roman on the store — the preview used to
    invent "Shop now" + English defaults the store never shows. */
 /* Only a VISIBLE hero: a hidden/deleted hero section still
    previewed here with its title/text/button as if Live (and an
    empty home invented a hero block), though shoppers see no
    hero and Make Live keeps sections as they are — the seller
    picked a theme for a hero that never appears (next136 probe).
    Enabled read like lib/sections sectionEnabled: absent = on. */
 const heroOn=(v:any)=>v===undefined||v===null||v===''||v===true||v===1
  ||(typeof v==='string'&&['true','1'].includes(v.trim().toLowerCase()));
 const heroSec=(Array.isArray(sections)?sections:[])
  .find((x:any)=>x?.type==='hero'&&heroOn(x.enabled));
 const heroSet=heroSec?.settings&&typeof heroSec.settings==='object'
  &&!Array.isArray(heroSec.settings)?heroSec.settings:{};
 const heroEyebrow=txt(heroSet.eyebrow).trim().slice(0,60);
 const heroHideBtn=heroSet.hideButton===true||heroSet.hideButton===1
  ||(typeof heroSet.hideButton==='string'
   &&['1','true','yes','on'].includes(heroSet.hideButton.trim().toLowerCase()));
 const heroSecond=txt(heroSet.secondaryText).trim().slice(0,80);
 /* Section image wins over theme/preset art live (hero-section);
    the preview always showed preset art, hiding the seller's own
    hero photo choice. */
 const heroImg=txt(heroSec?.image).trim();
 const rawTitle=(txt(heroSec?.title)&&heroSec.title!=='Hero')?txt(heroSec.title):(txt(c.heroTitle)||txt(base.heroTitle));
 /* Cleared hero text ('') stays cleared, as on the storefront —
    || base.heroText invented the default line in the preview. */
 const rawText=txt(heroSec?.text)||txt(c.heroText??base.heroText);
 const rawBtn=txt(heroSec?.settings?.buttonText).trim();
 const heroCta=!rawBtn||rawBtn==='Shop now'?'Abhi shopping karein':rawBtn;
 const t={...base,
  heroTitle:!rawTitle||rawTitle==='Welcome'||rawTitle==='Welcome to our store'
   ?'Hamari dukaan mein khush aamdeed':rawTitle,
  heroText:rawText==='Quality products, honest prices.'
   ||rawText==='Quality products, honest prices, fast delivery.'
   ?'Achhi cheezein, sahi qeematein, tez delivery.':rawText,
  ...(customHero?{heroImage:customHero}:{}),
  announcement:(typeof c.announcement==='string'||Array.isArray(c.announcement))?c.announcement:base.announcement,
  announcementOn:c.announcementOn??base.announcementOn};
 /* Sample prices in the seller's currency, not always Rs. */
 /* currency:{...} printed "[object Object] 1,499" sample prices. */
 const cur=currencySymbol(typeof c.currency==='string'&&c.currency?c.currency
  :typeof liveTheme?.currency==='string'&&liveTheme.currency?liveTheme.currency:'Rs');
 const dark=t.headerStyle==='dark',centered=t.headerStyle==='centered';
 /* Preview CTA text was always white: on Bold yellow / Pulse lime /
    Luxe gold accents "Shop now" was near-invisible, so those themes
    looked broken in the preview though Make Live sets dark button
    text for them. Pick by accent luminance, like the real button. */
 const lum=(hex:string)=>{const m=/^#([0-9a-f]{6})$/i.exec(String(hex||''));
  if(!m)return 0;const n=parseInt(m[1],16);
  return (0.299*(n>>16)+0.587*((n>>8)&255)+0.114*(n&255))/255;};
 const ctaFg=(lum(t.accent)>0.6
  ||['bold','zero','fresh'].includes(preset?.key))?'#111111':'#ffffff';
 /* Announcement exactly as shoppers get it (announcement-bar.tsx):
    first NON-EMPTY |/newline message, array joined, exact platform
    default in Roman. The preview took split()[0] raw, so
    " | Free delivery…" rendered a blank bar and the default read
    English — neither is what the store shows. */
 const annRaw=Array.isArray(t.announcement)
  ?t.announcement.filter((x:any)=>typeof x==='string').join(' | ')
  :typeof t.announcement==='string'?t.announcement:'';
 const annFirst=annRaw.split(/[|\n]/).map((s:string)=>s.trim()).filter(Boolean)[0]||'';
 const annMsg=annFirst==='Free delivery on orders over Rs 5,000'
  ?'Rs 5,000 se baray order par delivery muft':annFirst;
 const radius=typeof t.radius==='boolean'||t.radius==null||!Number.isFinite(Number(t.radius))?14:Math.min(Math.max(Number(t.radius),0),34);
 /* Object colours/font reached styles raw (owner preview already
    sanitizes; seller preview did not — next47 corrupt probe). */
 const hex=(v:any,fb:string)=>/^#[0-9a-fA-F]{6}$/.test(String(v||''))?v:fb;
 t.background=hex(t.background,'#ffffff');t.text=hex(t.text,'#111111');
 t.primary=hex(t.primary,'#111827');t.accent=hex(t.accent,'#0058a3');
 if(typeof t.font!=='string'||!t.font)t.font='Inter, system-ui, sans-serif';
 /* This preview set fontFamily but loaded no webfont at all, and
    its hero/grid headings inherited the body font — live loads
    the Google font and headings use headingFont, so Elegant/Luxe
    (Playfair) and any custom heading font previewed as Georgia/
    body font on the themes list (next130 probe). Same href helper
    as live/Customize; corrupt stacks load nothing. */
 /* Heading font exactly as Make Live/publish leaves it: a draft/
    custom theme's own, the Live theme's while previewing the
    active preset, else the preset's font (activatePreset sets
    headingFont=preset font) — defaultTheme's Inter leaked in
    here and previewed Elegant headings in Inter. */
 const sameTheme=typeof c.preset==='string'&&typeof preset?.key==='string'
  &&c.preset.trim().toLowerCase()===preset.key.trim().toLowerCase();
 t.headingFont=(typeof preset?.theme?.headingFont==='string'&&preset.theme.headingFont)
  ?preset.theme.headingFont
  :(sameTheme&&typeof c.headingFont==='string'&&c.headingFont)?c.headingFont:t.font;
 if(!isSafeFont(t.headingFont))t.headingFont=t.font; /* corrupt stack: preset font, never raw CSS */
 const fontHref=googleFontsHref(t.font,t.headingFont);
 if(typeof t.announcementBg!=='string')t.announcementBg=undefined;
 if(typeof t.announcementFg!=='string')t.announcementFg=undefined;
 /* Make Live carries the seller's header over whole (activatePreset
    header:live.header; a draft publishes its own header), so the
    preview header must show their logo / hidden cart / header
    colours — it always showed the store name as text + Cart on the
    preset colours, and the seller could not tell their uploaded
    logo and cart choice would stay (next127 probe). Same tolerant
    read as live chrome, so corrupt values degrade like shoppers. */
 const hdr=normalizeHeaderFooter({header:headerPreview&&typeof headerPreview==='object'
  &&!Array.isArray(headerPreview)?headerPreview:{}}).header;
 const headBg=hdr.background||(dark?t.primary:t.background),
  /* next149 jan: seller header background with no text colour
     gets the live luminance pick, not the preset text colour. */
  headFg=hdr.textColor||(hdr.background&&/^#[0-9a-f]{6}$/i.test(hdr.background)
   ?(lum(hdr.background)>0.6?'#111827':'#f9fafb'):(dark?'#fff':t.text));
 /* Make Live carries the seller's footer over whole too (activatePreset
    footer:live.footer; a draft publishes its own footer), and Customize
    already previewed it — but this preview ended at the product grid,
    so about/columns/newsletter/copyright and the assigned footer menu
    were invisible until after Make Live (next127 residual probe).
    Same tolerant read + chrome sanitising as the editor preview. */
 const ftr=normalizeHeaderFooter({footer:footerPreview&&typeof footerPreview==='object'
  &&!Array.isArray(footerPreview)?footerPreview:{}}).footer;
 const fc=footerChrome&&typeof footerChrome==='object'&&!Array.isArray(footerChrome)?footerChrome:{};
 const seenPg=new Set<string>();
 const footPages=(Array.isArray(fc.pages)?fc.pages:[])
  .filter((p:any)=>p&&typeof p==='object'&&typeof p.slug==='string'&&p.slug
   &&typeof p.title==='string'&&p.title.trim()&&!seenPg.has(p.slug)&&!!seenPg.add(p.slug))
  .slice(0,30).map((p:any)=>p.title.trim().slice(0,120));
 const fcContact=fc.contact&&typeof fc.contact==='object'&&!Array.isArray(fc.contact)?fc.contact:{};
 const capTxt=(v:any,n:number)=>typeof v==='string'?v.trim().slice(0,n):'';
 const footPhone=capTxt(fcContact.phone,40);
 const footContact=[ [capTxt(fcContact.address,200),capTxt(fcContact.city,200)].filter(Boolean).join(', '),
  /^[+0-9][0-9\s().-]*$/.test(footPhone)&&footPhone.replace(/[^0-9]/g,'').length>=7
   &&footPhone.replace(/[^0-9]/g,'').length<=15?footPhone:'',
  /^[^@\s?&#]+@[^@\s?&#]+\.[^@\s?&#]+$/.test(capTxt(fcContact.email,200))
   ?capTxt(fcContact.email,200):''].filter(Boolean);
 const footSocials:string[]=[...new Set((Array.isArray(fc.socials)?fc.socials as any[]:[])
  .map((x:any)=>typeof x?.label==='string'?x.label.trim():'')
  .filter((l:string)=>['Instagram','Facebook','TikTok'].includes(l)))];
 /* Assigned footer menu wins over footer.columns live, only when it
    has items; empty/corrupt falls back to the columns (next120). */
 const cleanFootItems=(items:any,depth:number):any[]=>
  (Array.isArray(items)?items:[])
   .filter((x:any)=>x&&typeof x==='object'&&typeof x.label==='string'&&x.label.trim())
   .slice(0,depth===0?30:20)
   .map((x:any)=>({label:x.label.trim().slice(0,60),
    children:depth<2?cleanFootItems(x.children,depth+1):[]}));
 const footMenuItems=footMenu&&typeof footMenu==='object'&&!Array.isArray(footMenu)
  ?cleanFootItems(footMenu.items,0):[];
 const flatFoot=(items:any[],depth:number):string[]=>
  items.flatMap((c:any)=>['  '.repeat(depth)+c.label,...flatFoot(c.children||[],depth+1)]);
 const footCols=footMenuItems.length
  ?footMenuItems.map((it:any)=>({title:it.label,
    links:(it.children||[]).length?flatFoot(it.children,0):[it.label]}))
  :ftr.columns.map((col:any)=>({title:col.title,
    links:col.links.filter((l:any)=>!String(l.href).includes('owner-login')
     &&(wishOn===true||l.href!=='/wishlist')).map((l:any)=>l.label)}));
 /* Assigned mobile menu: live chrome shows its collapsible ☰ row
    under the header on narrow screens (≤900px) and hides the main
    nav ≤820px, and Customize previews both — this list preview
    showed neither rule, so on a phone the seller saw a centered
    nav row shoppers never get and no mobile menu at all, and
    could not tell the menu carries over on Make Live (next131
    probe). Same sanitising as the footer menu, plus badges and
    the wishlist rename live applies. */
 const mobRaw=mobileMenu&&typeof mobileMenu==='object'&&!Array.isArray(mobileMenu)
  ?mobileMenu:null;
 const cleanMobItems=(items:any,depth:number):any[]=>
  (Array.isArray(items)?items:[])
   .filter((x:any)=>x&&typeof x==='object'&&typeof x.label==='string'&&x.label.trim())
   .slice(0,depth===0?30:20)
   .map((x:any)=>({label:x.wish&&wishOn===true&&!(x.children||[]).length
      ?'Wishlist':x.label.trim().slice(0,60),
     badge:txt(x.badge).trim().slice(0,20),
     children:depth<2?cleanMobItems(x.children,depth+1):[]}));
 const mobItems=mobRaw?cleanMobItems(mobRaw.items,0):[];
 const mobTitle=txt(mobRaw?.title).trim().slice(0,80)||'Menu';
 const flatMob=(items:any[],depth:number):any[]=>
  items.flatMap((c:any,i:number)=>[
   <span key={depth+'-'+i} style={{marginInlineStart:depth*18,minHeight:32,
    display:'flex',alignItems:'center',overflowWrap:'anywhere',minWidth:0}}>
    {c.label}{c.badge?` · ${c.badge}`:''}</span>,
   ...flatMob(c.children||[],depth+1)]);
 /* Draft preset " Bold " previewed as Minimal (key never matched
    a sample/chip set) — trim/case-normalise like the Live key. */
 const key=preset?.custom?'custom':(typeof preset?.key==='string'&&preset.key.trim()?preset.key.trim().toLowerCase():'minimal');
 const chips:Record<string,string[]>={minimal:['New','Women','Men'],bold:['Drops','Shoes','Sale'],
  elegant:['Bags','Perfume','Gifts'],fresh:['Fruit','Veg','Bakery'],luxe:['Perfume','Watches','Leather'],
  rose:['Skincare','Makeup','Bath'],zero:['Audio','Wearables','Gaming'],
  market:['Deals','Phones','Home','Grocery'],studio:['Living','Bedroom','Lighting']};
 /* Countdown app replaces the announcement bar live and the
    WhatsApp app floats a button over the page; the layout preview
    showed the announcement and no button either way (next122). */
 const cdRaw=appsPreview?.countdown;
 const countdown=cdRaw&&typeof cdRaw==='object'&&!Array.isArray(cdRaw)
  ?{message:txt(cdRaw.message).trim().slice(0,160),
   endsAt:typeof cdRaw.endsAt==='string'?cdRaw.endsAt.slice(0,40):'',
   evergreen:cdRaw.evergreen===true,
   expiredText:txt(cdRaw.expiredText).trim().slice(0,160)||'Offer khatam ho gayi hai'}
  :null;
 const waRaw=appsPreview?.whatsapp;
 const waLive=!!(waRaw&&typeof waRaw==='object'&&waRaw.live===true);
 const waLabel=txt(waRaw?.label).trim().slice(0,40)||'WhatsApp us';
 /* Recently Viewed app appends its rail after the home sections
    live; the layout preview never showed it, so the app looked
    not-Live on the themes list too (next123 probe). */
 const recentOn=appsPreview?.recently===true;
 /* Reviews app puts approved-review stars on live product cards;
    the layout preview's sample cards never showed them, so the app
    looked not-Live on the themes list too (next126 probe). Sample
    rating only, like the sample names/prices above it. */
 const reviewsOn=appsPreview?.reviews===true;
 const sampleStars=reviewsOn?<span style={{fontSize:12,opacity:.85}}>★★★★★ 4.8 (12 raye)</span>:null;
 /* next148 jan: non-preset footer text colour is picked from the
    background luminance live (store-chrome next148); previewing
    inherited layout text showed a custom dark footer dark-on-dark
    (and a light one only accidentally readable). Presets keep
    their designed footer colours via CSS. */
 /* next149 jan: seller footer background wins on presets too
    (--sv-foot-bg var below), so the luminance pick applies
    whenever it is set, as live. */
 const footAutoFg=(ftr.background
   ||!['minimal','bold','elegant','fresh','luxe','rose','zero','market','studio'].includes(key))
  &&/^#[0-9a-f]{6}$/i.test(ftr.background||t.primary)
  ?(lum(ftr.background||t.primary)>0.6?'#111827':'#f9fafb'):undefined;
 return <div className={styles.layout+' sv-th-layout'} data-preset={key} role="img"
  aria-label={`${txt(preset?.name,'Theme')} layout preview — header, hero, product grid and footer`}
  style={{background:t.background,color:t.text,fontFamily:t.font,position:'relative'}}>
  {fontHref&&<link rel="stylesheet" href={fontHref}/>}
  {countdown
   ?(countdownTarget(countdown)!==null&&<div className={styles.layoutAnn}
     style={{background:t.accent,color:'#fff',display:'flex',gap:10,
      justifyContent:'center',flexWrap:'wrap',whiteSpace:'normal'}}>
     <span>{countdown.message}</span>
     <CountdownTimer endsAt={countdown.endsAt} evergreen={countdown.evergreen}
      variant="bar" expiredText={countdown.expiredText}/></div>)
   /* announcementOn:"FALSE" still showed the bar (next49 probe). */
   :(!(t.announcementOn===false||t.announcementOn===0||(typeof t.announcementOn==='string'&&['false','0'].includes(t.announcementOn.trim().toLowerCase())))&&annMsg&&<div className={styles.layoutAnn} style={{background:t.announcementBg||t.primary,color:t.announcementFg||(t.announcementBg&&/^#[0-9a-f]{6}$/i.test(t.announcementBg)?(lum(t.announcementBg)>0.6?'#111827':'#f9fafb'):'#fff')}}>{annMsg}</div>)}
  <div className={styles.layoutHead} style={{background:headBg,color:headFg,
   flexWrap:'wrap',rowGap:6,
   justifyContent:centered?'center':'space-between',textAlign:centered?'center':'left'}}>
   {hdr.logoImage
    ?<img src={hdr.logoImage} alt={hdr.logoText||txt(storeName,'Your store')}
      style={{width:hdr.logoWidth,maxWidth:'100%',maxHeight:44,objectFit:'contain',display:'block'}}/>
    :<b>{hdr.logoText||txt(storeName,'Your store')||'Your store'}</b>}
   {!centered&&<span className={styles.layoutNav}>{navText}</span>}
   {/* Live header chrome in live order (market, languages, search),
       then Account/Cart — the preview showed a clean row (fake
       Search pill on Market only) that crowds live (next125). */}
   <ChromePreviewChips chromePreview={chromePreview} compact/>
   <span style={{fontSize:13,opacity:.85}}>Account</span>
   {hdr.showCart&&<span style={{fontSize:13,opacity:.85,fontWeight:700}}>Cart</span>}
  </div>
  {centered&&<div className={styles.layoutNavRow+' sv-th-centered-nav'} style={{background:headBg,color:headFg}}>{navTextCentered}</div>}
  {/* Live breakpoints, inline like live chrome: mobile-menu row
      ≤900px, main nav hidden ≤820px (centered row included). */}
  <style>{`.sv-th-mobile-menu{display:none}@media(max-width:900px){.sv-th-mobile-menu{display:block}}@media(max-width:820px){.sv-th-layout .sv-th-centered-nav{display:none}}.sv-th-mobile-menu summary{min-height:44px;display:flex;align-items:center;cursor:pointer;font-weight:700;list-style:none;overflow-wrap:anywhere}.sv-th-mobile-menu summary::-webkit-details-marker{display:none}`}</style>
  {mobItems.length>0&&<details className="sv-th-mobile-menu"
   style={{background:headBg,color:headFg,padding:'0 18px 4px',fontSize:14}}>
   <summary>☰ {mobTitle}</summary>
   <div style={{display:'grid',gap:6,padding:'4px 0 12px'}}>{flatMob(mobItems,0)}</div>
  </details>}
  {heroSec&&<div className={styles.layoutHero}>
   <div className={styles.layoutHeroText}>
    {/* No preset-style eyebrow ("Streetwear · neo-brutalist"): it
        looked like storefront text, but Make Live never puts it on
        the store — the seller's own hero eyebrow (a section setting)
        is what shoppers see. Preview must not invent live words,
        and must show the seller's eyebrow/buttons as set: a hidden
        main button still previewed, the second button and eyebrow
        never did (next136 probe). */}
    {heroEyebrow&&<span className={styles.layoutEyebrow}>{heroEyebrow}</span>}
    <strong style={{fontFamily:t.headingFont}}>{t.heroTitle||'Hamari dukaan mein khush aamdeed'}</strong>
    {/* Cleared hero text stays cleared, as on the storefront — the
        preview invented the English default line shoppers never see. */}
    {t.heroText?<span>{t.heroText}</span>:null}
    {(!heroHideBtn||heroSecond)&&<span style={{display:'flex',gap:8,flexWrap:'wrap',opacity:1}}>
     {!heroHideBtn&&<span className={styles.layoutCta} style={{background:t.accent,color:ctaFg,borderRadius:radius}}>{heroCta}</span>}
     {heroSecond&&<span className={`${styles.layoutCta} ${styles.layoutCtaSec}`} style={{color:t.text,border:`1px solid ${t.accent}`,borderRadius:radius}}>{heroSecond}</span>}
    </span>}
   </div>
   <img src={heroImg||txt(t.heroImage)||themeImage(preset?.key).src} alt="" loading="lazy"
    style={{borderRadius:radius}}/>
  </div>}
  {key!=='studio'&&<div className={styles.layoutChips}>{(chips[key]||chips.minimal).map(c=><span key={c}>{c}</span>)}</div>}
  <div className={styles.layoutGridTitle} style={{fontFamily:t.headingFont}}>{key==='market'?'Deal of the day':key==='studio'?'Featured':key==='bold'?'Latest drop':'New arrivals'}</div>
  <div className={styles.layoutGrid}>
   {(SAMPLE_PRODUCTS[key]||SAMPLE_PRODUCTS.minimal).map((p,i)=><div key={p.name} className={styles.layoutCard}
     style={{borderRadius:radius,borderColor:t.accent+'55'}}>
    <span className={styles.layoutCardArt} style={{borderRadius:Math.max(radius-4,0)}}>
     <img src={p.img} alt="" loading="lazy"/>
     {(key==='market'||key==='bold')&&<em className={styles.layoutBadge}>-{20+(i+1)*4}%</em>}</span>
    <b>{p.name}</b><span className={styles.layoutPrice} style={{color:t.accent}}>{p.price.replace(/^Rs /,cur+' ')}</span>{sampleStars}
   </div>)}
  </div>
  {recentOn&&<>
   <div className={styles.layoutGridTitle} style={{fontFamily:t.headingFont}}>Abhi dekha tha (Recently viewed)</div>
   <div className={styles.layoutGrid}>
    {(SAMPLE_PRODUCTS[key]||SAMPLE_PRODUCTS.minimal).map((p,i)=><div key={p.name} className={styles.layoutCard}
      style={{borderRadius:radius,borderColor:t.accent+'55'}}>
     <span className={styles.layoutCardArt} style={{borderRadius:Math.max(radius-4,0)}}>
      <img src={p.img} alt="" loading="lazy"/></span>
     <b>{p.name}</b><span className={styles.layoutPrice} style={{color:t.accent}}>{p.price.replace(/^Rs /,cur+' ')}</span>{sampleStars}
    </div>)}
   </div></>}
  {/* Carried-over footer, compact: preset footer styling via the
      theme class (live .theme-* .footer rules win over the inline
      colours exactly as on the storefront and in Customize). */}
  <div className={['minimal','bold','elegant','fresh','luxe','rose','zero','market','studio'].includes(key)?`theme-${key}`:undefined}>
   <div className="footer" style={{marginTop:0,padding:'22px 18px 18px',
    background:ftr.background||t.primary,color:ftr.textColor||footAutoFg,
    ...(ftr.background?{['--sv-foot-bg' as any]:ftr.background}:{}),
    ...((ftr.background||ftr.textColor)&&(ftr.textColor||footAutoFg)
     ?{['--sv-foot-head' as any]:ftr.textColor||footAutoFg}:{}),
    fontSize:13,overflowWrap:'anywhere'}}>
    <div style={{display:'flex',gap:28,flexWrap:'wrap',alignItems:'flex-start'}}>
     <div style={{maxWidth:320,minWidth:0}}>
      <b style={{color:ftr.textColor||undefined,fontSize:17}}>{txt(storeName,'Your store')||'Your store'}</b>
      {(ftr.about||txt(storeDescription))&&<p style={{lineHeight:1.6,margin:'8px 0 0'}}>
       {(ftr.about||txt(storeDescription)).slice(0,300)}</p>}
      {ftr.showNewsletter&&<div style={{marginTop:12,display:'grid',gap:8,justifyItems:'start'}}>
       <b style={{color:ftr.textColor||undefined}}>{ftr.newsletterTitle||'Get offers first'}</b>
       <span style={{display:'flex',gap:8,flexWrap:'wrap'}}>
        <span style={{background:'#fff',color:'#64748b',borderRadius:8,padding:'7px 12px'}}>Your email</span>
        <span style={{background:t.accent,color:ctaFg,fontWeight:700,borderRadius:8,padding:'7px 12px'}}>Subscribe</span>
       </span></div>}
     </div>
     {footCols.map((col:any,i:number)=><div key={i} style={{minWidth:0}}>
      <b style={{color:ftr.textColor||undefined}}>{col.title}</b>
      <div style={{display:'grid',gap:6,marginTop:8}}>
       {col.links.map((l:string,j:number)=><span key={j}>{l}</span>)}</div>
     </div>)}
     {ftr.showPages&&footPages.length>0&&<div style={{minWidth:0}}>
      <b style={{color:ftr.textColor||undefined}}>Pages</b>
      <div style={{display:'grid',gap:6,marginTop:8}}>
       {footPages.map((p:string)=><span key={p}>{p}</span>)}</div>
     </div>}
    </div>
    {/* next148 jan: preview bottom rows mirror the live bottom bar
        (next147/148) — contact+legal+social+copyright are one
        wrapping set under a divider on a phone, copyright last;
        this preview stacked four separate rows with margins, so
        the seller judged a footer bottom shoppers never see.
        Desktop wrapper is display:contents (rows as before). */}
    <div className="sv-th-bottom">
    {ftr.showContact&&footContact.length>0&&<p className="sv-th-contact" style={{margin:'14px 0 0',display:'flex',gap:'4px 14px',flexWrap:'wrap'}}>
     {footContact.map((c:string)=><span key={c}>{c}</span>)}</p>}
    <p className="sv-th-legal" style={{margin:'14px 0 0',display:'flex',gap:16,flexWrap:'wrap'}}>
     <span>Policies</span><span>Track order</span><span>Unsubscribe</span><span>Accessibility</span></p>
    {ftr.showSocial&&footSocials.length>0&&<p className="sv-th-social" style={{margin:'10px 0 0',display:'flex',gap:16,flexWrap:'wrap',fontWeight:700}}>
     {footSocials.map((l:string)=><span key={l}>{l}</span>)}</p>}
    <p className="sv-th-copy" style={{margin:'14px 0 0'}}>
     {(ftr.copyright||'').slice(0,160)||`© ${new Date().getFullYear()} ${txt(storeName,'Your store')}`}
     {ftr.showPoweredBy?' · Powered by Storvia':''}</p>
    </div>
   </div>
  </div>
  {waLive&&<div aria-hidden="true" style={{position:'absolute',bottom:12,
    [waRaw?.position==='left'?'left':'right']:12,background:'#25d366',
    color:'#fff',fontWeight:700,fontSize:13,padding:'10px 14px',
    borderRadius:999,boxShadow:'0 8px 24px rgba(0,0,0,.25)',
    maxWidth:'calc(100% - 24px)',overflow:'hidden',textOverflow:'ellipsis',
    whiteSpace:'nowrap',boxSizing:'border-box'}}>
   {waRaw?.showLabel===false?'WhatsApp':waLabel}</div>}
 </div>;
}
function LayoutThumb({preset,liveTheme}:any){
 const t={...defaultTheme,...(preset?.custom?liveTheme:preset?.theme)};
 const hex=(v:any,fb:string)=>/^#[0-9a-fA-F]{6}$/.test(String(v||''))?v:fb;
 t.background=hex(t.background,'#ffffff');t.primary=hex(t.primary,'#111827');
 t.accent=hex(t.accent,'#0058a3');
 return <span className={styles.thumb} data-preset={preset?.custom?'custom':(preset?.key||'minimal')} aria-hidden="true" style={{background:t.background}}>
  <span style={{background:t.headerStyle==='dark'?t.primary:t.accent}}/>
  <span style={{background:`linear-gradient(90deg,${t.accent}66 55%,${t.primary}33 55%)`}}/>
  <span className={styles.thumbGrid}><i style={{background:t.accent+'55'}}/><i style={{background:t.accent+'55'}}/><i style={{background:t.accent+'55'}}/></span>
 </span>;
}


/* Missing/bogus saved dates rendered "Invalid Date" in the draft
   rows and every aria-label; same-minute same-name drafts had
   identical labels (minute precision). Visible stays minute-short;
   aria carries seconds; unknown dates say so. */
/* updatedAt:true rendered "Saved Jan 1, 1970" (next47 probe). */
const savedDate=(v:any)=>{if(v==null||v===''||typeof v==='boolean'||typeof v==='object')return null;
 const d=new Date(v);return isNaN(d.getTime())||d.getUTCFullYear()<2000
  /* Draft/backup "Saved Oct 25, 2027" printed as fact (next72
     probe; billing dates got this guard in next71) — a save
     cannot be in the future. */
  ||d.getTime()>Date.now()+86400_000?null:d;}; /* 9999 draft/backup dates printed as fact (next49) */
const fmtSaved=(v:any)=>{const d=savedDate(v);
 return !d?'date unknown'
  :d.toLocaleString([],{dateStyle:'medium',timeStyle:'short'});};
const fmtSavedAria=(v:any)=>{const d=savedDate(v);
 return !d?'date unknown'
  :d.toLocaleString([],{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'});};

export function ThemesHome(props:Props){
 const router=useRouter();const confirmDialog=useConfirm();
 /* busy is set only after the confirm, so a double-tap on Make Live /
    Delete queued two dialogs; confirming both ran it twice (second
    Make Live on the now-Live theme, delete on a gone draft). */
 const confirmingRef=useRef(false);
 const confirmOnce=async(opts:any)=>{if(confirmingRef.current)return false;
  confirmingRef.current=true;
  try{return await confirmDialog(opts)}finally{confirmingRef.current=false}};
 /* canManage "false" (string) is truthy: view-only staff saw
    Import/Make Live/Delete (next45 probe). Only true manages;
    omitted keeps the old manage default. */
 /* " TRUE "/1/'1' read as view-only though managing was granted
    (next50 probe: Customize/Make Live vanished). */
 const canManage=(props as any).canManage==null?true
  :(props as any).canManage===true||(props as any).canManage===1
  ||(typeof (props as any).canManage==='string'
   &&['true','1'].includes((props as any).canManage.trim().toLowerCase()));
 /* A null preset entry crashed the whole page on p.key (next43
    probe, ERROR 500) — drop non-object entries, keep real ones. */
 /* Duplicate preset keys rendered TWO "Live now" rows for one
    live theme (next45 probe) — first entry per key wins. */
 const seenKeys=new Set<string>();
 /* A second preset keyed "Studio" (case variant) rendered TWO
    Studio rows, the copy offering Make Live on the already-Live
    theme (next49 probe) — dedupe trimmed/lowercased, keep the
    first entry's exact key. */
 const cleanPresets=(Array.isArray(props.presets)?props.presets:[])
  .filter((p:any)=>p&&typeof p==='object'&&typeof p.key==='string'&&p.key.trim()
   &&!seenKeys.has(p.key.trim().toLowerCase())&&!!seenKeys.add(p.key.trim().toLowerCase()))
  .map((p:any)=>({...p,key:p.key.trim(),name:txt(p.name).trim()?txt(p.name):p.key.trim(),desc:txt(p.desc)}));
 const presets=cleanPresets.length?cleanPresets:THEME_PRESETS;
 /* A list arriving as a non-array crashed the page on .find/.map
    (drafts {} = ERROR 500, next42 probe). Normalise every list. */
 /* Null draft/backup entries crashed on d.id/snap.id the same way. */
 /* Duplicate draft/backup ids rendered two rows acting on one
    draft (next47 probe) — first per id wins, like presets. */
 const arrOf=(v:any)=>{const seen=new Set<string>();
  /* Ids normalised to text: a draft selected as id 5 vanished from
     preview when a refresh returned the same draft as id "5". */
  return Array.isArray(v)?v.filter((x:any)=>x&&typeof x==='object'
   &&(typeof x.id==='string'||typeof x.id==='number')&&String(x.id)
   &&!seen.has(String(x.id))&&!!seen.add(String(x.id)))
   .map((x:any)=>({...x,id:String(x.id)})):[];};
 const normLib=(l:any)=>l?{...l,drafts:arrOf(l.drafts),snapshots:arrOf(l.snapshots)}:l;
 const [view,setView]=useState<'list'|'editor'>('list');
 const [live,setLive]=useState<LiveDoc>({theme:props.initialTheme,
  sections:props.initialSections,header:props.initialHeader,footer:props.initialFooter});
 const [library,setLibrary]=useState<any>(normLib(props.initialLibrary)||null);
 const [editorKey,setEditorKey]=useState(0);
 /* preset:" Studio " (spaces/case from stored JSON) showed TWO
    Studio rows — a custom "Live now" one plus the real Studio with
    Make Live on the already-Live theme (next48 probe). Trim, and
    match a known preset key case-insensitively; custom keys keep
    their exact spelling. */
 const rawPreset=typeof live.theme?.preset==='string'?live.theme.preset.trim():'';
 const activeKey:string=presets.find((p:any)=>p.key.toLowerCase()===rawPreset.toLowerCase())?.key||rawPreset;
 const [selected,setSelected]=useState<string>(activeKey||presets[0]?.key||'');
 const [drafts,setDrafts]=useState<any[]>(arrOf(props.initialLibrary?.drafts));
 const [busy,setBusy]=useState('');const [pw,setPw]=useState('');const [showPw,setShowPw]=useState(false);
 const [capsOn,setCapsOn]=useState(false);
 const [err,setErr]=useState('');
 /* Multi-tab (next89 probe): Make Live in another tab left this tab
    showing the old theme as Live, Customize/Make Live acting on
    stale state with no word. The publishing tab signals via
    localStorage; this tab warns and offers reload. */
 const [otherTab,setOtherTab]=useState(false);
 useEffect(()=>{const key=`storvia-theme-changed-${props.slug}`;
  const on=(e:StorageEvent)=>{if(e.key===key&&e.newValue)setOtherTab(true);};
  window.addEventListener('storage',on);return()=>window.removeEventListener('storage',on);},
  [props.slug]);
 const [selDraftId,setSelDraftId]=useState('');
 /* 40 drafts + 30 backups rendered every row (10k px phone page,
    next86 probe) — first 10 each + Show all, like owner billing. */
 const [showAllDrafts,setShowAllDrafts]=useState(false);
 const [showAllBackups,setShowAllBackups]=useState(false);
 const fileRef=useRef<HTMLInputElement>(null);
 const pwRef=useRef<HTMLInputElement>(null);
 const mainRef=useRef<HTMLElement>(null);const sideRef=useRef<HTMLElement>(null);
 /* Every scroll here was smooth even for reduced-motion sellers
    (the editor's reveal already checks). One helper for all. */
 const scrollBehavior=():ScrollBehavior=>typeof window!=='undefined'
  &&window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';
 /* Mobile: the list sits BELOW the preview, so tapping a theme changed
    only the highlight — the preview it selected was off-screen above.
    Take the seller to the preview they just picked. Desktop already
    shows both side by side, so no scroll there. */
 function selectTheme(key:string){
  /* A stale alert (copy-link URL, already-Live, failed Make Live)
     stayed pinned above every theme picked afterwards, reading as
     if it belonged to the new selection. */
  setErr('');
  setSelected(key);setSelDraftId('');
  if(typeof window!=='undefined'&&window.innerWidth<=820)
   requestAnimationFrame(()=>mainRef.current?.scrollIntoView({behavior:scrollBehavior(),block:'start'}));
 }
 /* Draft rows used to be dead text: tapping a draft did nothing, so the
    only way to see it was Make Live blind or copy a preview link.
    Tapping now previews it in the main pane (still not Live). */
 function selectDraft(d:any){
  setErr('');
  setSelDraftId(d.id);
  if(typeof window!=='undefined'&&window.innerWidth<=820)
   requestAnimationFrame(()=>mainRef.current?.scrollIntoView({behavior:scrollBehavior(),block:'start'}));
 }
 /* Mobile: password sits below the preview, so a missing-password
    Make Live must take the seller to the field, not just error above. */
 function needPw(action='Make Live'){setErr(`Enter your password to ${action} — we took you to the field. Then tap ${action} again.`);toast.error(`Enter your password to ${action}.`);pwRef.current?.scrollIntoView({behavior:scrollBehavior(),block:'center'});setTimeout(()=>pwRef.current?.focus({preventScroll:true}),350);}
 /* Active theme may be custom/imported or owner-disabled, so it is not in
    the picker list: still show it (first) with its Customize button. */
 const activeEntry=activeKey&&!presets.some((p:any)=>p.key===activeKey)
  ?{key:activeKey,name:txt(live.theme?.themeName).trim()?txt(live.theme.themeName):'Current theme',
    desc:'Live — shoppers see this',theme:live.theme,custom:true}:null;
 /* Live first at every width — the seller's current theme must not sit
    last (Studio) below the fold; the rest keep picker order. */
 const base=activeEntry?[activeEntry,...presets]:presets;
 const list=[...base].sort((a:any,b:any)=>
  (b.key===activeKey?1:0)-(a.key===activeKey?1:0));
 const sel=list.find((p:any)=>p.key===selected)
  ||list.find((p:any)=>p.key===activeKey)||list[0];
 const selDraft=drafts.find((d:any)=>d.id===selDraftId)||null;
 /* Preview header labels: assigned menu wins (even empty — live
    shows no links then); else the previewed header.nav; empty
    legacy nav falls back to the platform defaults in the preview,
    like normalizeHeaderFooter does live (next120). */
 const assignedHead=(props as any).menusPreview?.header;
 /* Wishlist app on: live header auto-adds Wishlist (and shows it
    under that name); off: /wishlist links are stripped. The
    themes-list preview showed neither rule (next121). */
 const wishOn=(props as any).appsPreview?.wishlist===true;
 const previewNavLabels=assignedHead
  ?(Array.isArray(assignedHead.items)?assignedHead.items:[])
   .map((l:any)=>l?.wish&&wishOn&&!(l.children||[]).length?'Wishlist':l?.label)
  :(()=>{const nav=((selDraft?selDraft.payload?.header?.nav:live.header?.nav)||[])
     .filter((l:any)=>l&&typeof l.label==='string'&&l.label.trim()
      &&(wishOn||l.href!=='/wishlist'));
    const labels=nav.map((l:any)=>l.href==='/wishlist'?'Wishlist':l.label);
    if(wishOn&&!nav.some((l:any)=>l.href==='/wishlist'))labels.push('Wishlist');
    return labels.length?labels:undefined;})();
 const visibleDrafts=showAllDrafts?drafts
  :[...drafts.slice(0,10),...(selDraft&&!drafts.slice(0,10).some((d:any)=>d.id===selDraft.id)?[selDraft]:[])];
 const allBackups=library?.snapshots||[];
 const visibleBackups=showAllBackups?allBackups:allBackups.slice(0,10);
 /* Whitespace-only draft/backup names rendered as blank rows and
    a nameless Make Live; same-name drafts saved the same SECOND
    still had identical visible rows + aria-labels (seconds were
    the last distinguisher). Fallback name + copy number only
    when name AND timestamp collide. */
 const nameOf=(n:any,fb:string)=>txt(n).trim()?txt(n).trim().slice(0,80):fb; /* 300-char names printed whole (next72) */
 const draftName=(d:any)=>nameOf(d?.name,'Untitled draft');
 const copyTag=(list:any[],item:any,dateOf:(x:any)=>any)=>{
  const same=list.filter((x:any)=>nameOf(x.name,'')===nameOf(item.name,'')
   &&String(dateOf(x)||'')===String(dateOf(item)||''));
  /* Duplicate ids both read "copy 1" (findIndex by id) — index
     by identity so same-name/same-second rows stay distinct. */
  return same.length>1?`, copy ${same.indexOf(item)+1}`:'';};
 const draftTag=(d:any)=>copyTag(drafts,d,(x:any)=>x.updatedAt||x.createdAt);
 const backupTag=(snap:any)=>copyTag(library?.snapshots||[],snap,(x:any)=>x.createdAt);

 const refreshSeqRef=useRef(0);
 async function refreshLibrary(){
  /* Out-of-order refreshes: a slow earlier list landing after a
     newer one resurrects deleted drafts/backups as tappable rows
     (next85 stale-load class). Only the latest refresh may land. */
  const seq=++refreshSeqRef.current;
  const lib=await timedFetch(`/api/dashboard/${encodeURIComponent(props.slug)}/themes`)
   .then(x=>x.ok?x.json():null).catch(()=>null);
  if(seq!==refreshSeqRef.current)return null;
  /* 200 {ok:false} wiped Drafts/Backups silently and counted as a
     good refresh, so refreshOrWarn never warned (next47 probe). */
  if(!lib||typeof lib!=='object'||Array.isArray(lib)||lib.ok!==true
   ||!Array.isArray(lib.drafts))return null;
  const n=normLib(lib);setLibrary(n);setDrafts(n.drafts);
  return lib;
 }
 /* A failed refresh after a successful Make Live/Delete/Restore/
    Import left the stale Drafts/Backups list tappable with no
    warning — the just-Live theme still read as a draft, a deleted
    draft could be deleted again. Say the list may be out of date
    (owner-billing got the same guard in next38). */
 async function refreshOrWarn(){
  const lib=await refreshLibrary();
  if(!lib){const m='Done — but the Drafts/Backups list could not refresh and may be out of date. Reload this page before acting on a draft or backup.';
   setErr(m);toast.warning(m);}
  return lib;
 }
 function applyLive(payload:any):boolean{
  /* Publish answered payload.theme:"corrupt" — Customize vanished
     (0 buttons) under a success toast (next47 probe). Only a real
     theme object with a preset may replace the Live document. */
  const thRaw=payload?.theme;
  if(!thRaw||typeof thRaw!=='object'||Array.isArray(thRaw)
   ||typeof thRaw.preset!=='string'||!thRaw.preset.trim())return false;
  const presetKey=presets.find((p:any)=>p.key.toLowerCase()===thRaw.preset.trim().toLowerCase())?.key
   ||thRaw.preset.trim();
  const th={...thRaw,preset:presetKey};
  setLive({theme:th,sections:Array.isArray(payload.sections)?payload.sections:live.sections,
   header:payload.header&&typeof payload.header==='object'&&!Array.isArray(payload.header)?payload.header:live.header,
   footer:payload.footer&&typeof payload.footer==='object'&&!Array.isArray(payload.footer)?payload.footer:live.footer});
  setSelected(presetKey);setSelDraftId('');
  return true;
 }
 /* Publish echo naming a DIFFERENT preset read "Minimal is now
    Live" while Studio stayed Live with the Customize button
    (next63 probe). Only an echo whose payload preset is the one
    just asked for may claim success; anything else is
    unconfirmed — refresh and say so, claim nothing. */
 const publishEchoOk=(pub:any,expectedPreset:string,expectedSections?:any[]|null,expectedId?:string,expectedTheme?:any,expectedHF?:any,expectedName?:string)=>{
  const got=pub?.theme?.payload?.theme?.preset;
  /* Preset right but status still "draft", or payload sections
     wiped/stale, read "now Live — shoppers see it" and Customize
     opened that empty doc (next66 probe). Only a Live echo
     carrying the sections just published may claim it. */
  /* Ids right but a hidden section echoed shown (enabled flipped)
     read "now Live" while shoppers saw the section the seller had
     hidden (next67 probe) — type + hidden/shown must echo too. */
  /* Id/type/enabled right but the section words swapped ("Draft
     hero" echoed "Changed hero") read "now Live" over words the
     seller never wrote (next68 probe) — title + text must echo
     too (server caps title 200 / text 5000, compare capped). */
  const secKey=secEchoKey;
  /* Document right but row name swapped ("My Draft" echoed
     "Changed Draft") read "now Live" and Customize flipped to a
     row the seller never named (next71 probe) — the row that
     goes Live must be the named draft/preset. */
  /* Document right but storeSlug/store_id naming another store
     at version 999999 read "now Live" (next81 probe) — the API
     returns no store id; present slug must be this store and
     version a real bounded integer. */
  /* Document right but top-level status:"draft" + pending:true +
     action:"delete" read "now Live" and Customize flipped to it
     (next83 probe) — present top-level state must be this publish. */
  /* Document right but error:"Publish failed" + success:false +
     deleted:true (top and row) read "now Live" (next84 probe) —
     a contradictory failure flag never claims success. */
  return !(txt(pub?.error).trim()||pub?.success===false
     ||pub?.failed===true||pub?.deleted===true
     ||pub?.theme?.deleted===true||txt(pub?.theme?.error).trim())
   &&pub?.theme?.status==='live'
   &&(pub?.status==null||pub.status==='live')
   &&(pub?.pending==null||pub.pending===false)
   &&(pub?.confirming==null||pub.confirming===false)
   &&(pub?.action==null||(typeof pub.action==='string'
     &&pub.action.trim().toLowerCase()==='publish'))
   &&(['slug','storeSlug'].every(k=>pub?.theme?.[k]==null
     ||String(pub.theme[k]).trim()===String(props.slug).trim()))
   &&(['store_id','storeId'].every(k=>pub?.theme?.[k]==null
     &&pub?.[k]==null))
   &&(pub?.theme?.version==null||(Number.isInteger(pub.theme.version)
     &&pub.theme.version>=1&&pub.theme.version<=100000))
   &&(!expectedName||txt(pub?.theme?.name).trim().slice(0,80)===expectedName.trim().slice(0,80))
   &&(!expectedId||String(pub?.theme?.id??'')===String(expectedId))
   &&typeof got==='string'&&!!got.trim()
   &&(!expectedPreset||got.trim().toLowerCase()===expectedPreset.trim().toLowerCase())
   &&(!expectedSections||(Array.isArray(pub?.theme?.payload?.sections)
    &&JSON.stringify(pub.theme.payload.sections.map(secKey))
     ===JSON.stringify(expectedSections.map(secKey))))
   &&themeEchoOk(expectedTheme,pub?.theme?.payload?.theme)
   &&hfEchoOk(expectedHF,pub?.theme?.payload);};
 async function publishDraftId(id:string){
  const r=await timedFetch(`/api/dashboard/${encodeURIComponent(props.slug)}/themes/${id}/publish`,
   {method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({password:pw})});
  const d=await r.json().catch(()=>({}));
  /* Wrong password stayed typed (and visible if Show was on) after
     the failure, ready to resend as-is (next86 probe). Clear it. */
  if(failed(r,d)){if(r.status===401||r.status===403){setPw('');setShowPw(false);}
   throw new Error(errOf(d,'Make Live failed.'));}
  setPw('');setShowPw(false);
  try{localStorage.setItem(`storvia-theme-changed-${props.slug}`,String(Date.now()));}catch{}
  return d;
 }
 async function activatePreset(p:any){
  if(busy||!canManage||p.key===activeKey)return;
  if(!pw){needPw();return;}
  if(!await confirmOnce({title:`Make ${p.name} Live?`,
   description:'Shoppers will see this theme right away. Your sections stay, and a backup of the current Live theme is saved first — you can restore it from Backups.',
   confirmLabel:'Make Live'}))return;
  setBusy(p.key);setErr('');
  try{
   /* Start from the preset, NOT {...live.theme,...p.theme}: custom
      colours/fonts/radius/header style from the previous theme used to
      leak into the new one, so Make Live looked half-old. Only seller
      CONTENT carries over (words, currency, announcement, uploaded hero);
      every styling field comes from the preset/defaults. */
   const sellerHero=live.theme?.heroImage
    &&!list.some((x:any)=>x.theme?.heroImage===live.theme.heroImage)
    &&!String(live.theme.heroImage).startsWith('/themes/')
    ?live.theme.heroImage:null;
   const payload={theme:{...defaultTheme,...p.theme,themeName:p.name,
     themeVersion:p.version||1,preset:p.key,
     headingFont:p.theme?.font||defaultTheme.headingFont,
     buttonText:['bold','zero','fresh'].includes(p.key)?'#111111':'#ffffff',
     currency:live.theme?.currency||defaultTheme.currency,
     /* ?? not ||: a seller who cleared the announcement text (bar on,
        message blank — preview correctly shows no bar) got the default
        "Free delivery…" message resurrected on their store by Make
        Live. Blank is a choice; only a missing value defaults. */
     announcement:live.theme?.announcement??defaultTheme.announcement,
     announcementOn:live.theme?.announcementOn,
     announcementLink:live.theme?.announcementLink,
     /* ?? not ||: cleared hero words must not resurrect on Make Live. */
     heroTitle:live.theme?.heroTitle??defaultTheme.heroTitle,
     heroText:live.theme?.heroText??defaultTheme.heroText,
     ...(sellerHero?{heroImage:sellerHero}:{})},
    sections:live.sections,header:live.header,footer:live.footer};
   /* Orphan-draft guard: a failed Make Live (e.g. wrong password) used
      to leave a fresh draft behind on every retry until the 20-draft
      cap blocked Make Live entirely. Reuse the leftover draft for this
      preset (refresh its payload first) instead of creating another. */
   /* Only reuse a draft that IS that leftover: a seller draft
      renamed to the preset name ("Bold") with their own sections
      matched name+preset, and the PATCH below overwrote their
      edits with the fresh preset payload. The leftover carries
      the Live sections/header/footer it was created with. */
   const orphan=drafts.find((d:any)=>d.name===p.name
    &&d.payload?.theme?.preset===p.key
    &&d.payload?.theme?.themeName===p.name
    &&JSON.stringify(d.payload?.sections||[])===JSON.stringify(live.sections||[])
    &&JSON.stringify(d.payload?.header||{})===JSON.stringify(live.header||{})
    &&JSON.stringify(d.payload?.footer||{})===JSON.stringify(live.footer||{}));
   /* Echo payload mismatch (next65 probe): PATCH/POST answered ok
      with a stale payload (other preset / old sections), publish
      then made THAT Live under "X is now Live". The draft that
      goes Live must echo the preset + section ids just sent. */
   const echoMatches=(row:any)=>row&&typeof row==='object'
    /* Draft-creation echo already "live" (or renamed) would be
       published next under "X is now Live" (next71 shape). */
    &&(row.status==null||row.status==='draft')
    &&txt(row.name).trim().slice(0,80)===p.name.trim().slice(0,80)
    &&typeof row.payload?.theme?.preset==='string'
    &&row.payload.theme.preset.trim().toLowerCase()===p.key.toLowerCase()
    &&Array.isArray(row.payload?.sections)
    &&JSON.stringify(row.payload.sections.map(secEchoKey))
     ===JSON.stringify((live.sections||[]).map(secEchoKey))
    &&themeEchoOk(payload.theme,row.payload.theme)
    &&hfEchoOk(payload,row.payload);
   let draftId:string;
   if(orphan){
    const pr=await timedFetch(`/api/dashboard/${encodeURIComponent(props.slug)}/themes/${orphan.id}`,
     {method:'PATCH',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({payload,baseVersion:orphan.version})});
    const pd=await pr.json().catch(()=>({}));
    if(failed(pr,pd))throw new Error(errOf(pd,'Make Live failed.'));
    if(String(pd.theme?.id??'')!==String(orphan.id)||!echoMatches(pd.theme))
     throw new Error('Make Live could not be confirmed — your Live theme is unchanged. Try again.');
    draftId=orphan.id;
   }else{
    const r=await timedFetch(`/api/dashboard/${encodeURIComponent(props.slug)}/themes`,{method:'POST',
     headers:{'Content-Type':'application/json'},
     body:JSON.stringify({name:p.name,payload})});
    const d=await r.json().catch(()=>({}));
    if(failed(r,d))throw new Error(errOf(d,'Make Live failed.'));
    /* 200 {} crashed on d.theme.id — "Cannot read properties of
       undefined" was the seller-facing error (next46 probe). */
    if(!(typeof d.theme?.id==='string'||typeof d.theme?.id==='number')||!String(d.theme.id)
     ||!echoMatches(d.theme))
     throw new Error('Make Live could not be confirmed — your Live theme is unchanged. Try again.');
    draftId=String(d.theme.id);
   }
   const pub=await publishDraftId(draftId);
   const applied=publishEchoOk(pub,p.key,Array.isArray(live.sections)?live.sections:null,draftId,payload.theme,payload,p.name)&&applyLive(pub.theme.payload);
   await refreshOrWarn(); // previous live is now a draft in the list
   if(!applied){const m=`Make Live could not be confirmed — reload and check which theme is Live before customizing.`;
    setErr(m);toast.warning(m);}
   else toast.success(`${p.name} is now Live — shoppers see it.`);
   focusCustomize();
   router.refresh();
  }catch(e:any){await refreshLibrary();
   const msg=isNetErr(e)
    ?'Connection lost — Make Live could not be confirmed. Reload and check which theme is Live before trying again; do not assume the old theme is still Live.'
    :(e?.message||'Make Live failed.')
    +' Live theme unchanged — any draft left behind is under Drafts below; retrying reuses it, or delete it there.';
   setErr(msg);toast.error(msg)}
  finally{setBusy('')}
 }
 async function deleteDraft(d:any){
  if(busy||!canManage)return;
  if(!pw){needPw('Delete');return;}
  if(!await confirmOnce({title:`Delete Draft “${draftName(d)}”?`,
   description:'Removed from your account. Your Live theme is unchanged.',
   confirmLabel:'Delete draft',danger:true}))return;
  setBusy('delete-'+d.id);setErr('');
  try{
   const r=await timedFetch(`/api/dashboard/${encodeURIComponent(props.slug)}/themes/${d.id}`,
    {method:'DELETE',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({password:pw})});
   const data=await r.json().catch(()=>({}));
   if(failed(r,data)){if(r.status===401||r.status===403){setPw('');setShowPw(false);}
    throw new Error(errOf(data,'Could not delete that draft.'));}
   setPw('');setShowPw(false);
   /* Ok:true but the refreshed list still shows the draft: the
      toast read "deleted" over a tappable Delete row — a second
      delete door (next64 probe; owner-billing verify twin next63). */
   const libAfterDelete=await refreshOrWarn();
   /* Refresh failed: the stale warning above was followed by a
      "deleted" success toast over the still-listed draft
      (next79 probe shape, editor twin) — claim nothing. */
   if(!libAfterDelete){focusCustomize();return;}
   if(libAfterDelete&&Array.isArray(libAfterDelete.drafts)
    &&libAfterDelete.drafts.some((x:any)=>String(x?.id)===String(d.id))){
    const m=`Delete could not be confirmed — draft “${draftName(d)}” is still in the list below. Reload and check before deleting again. Your Live theme is unchanged.`;
    setErr(m);toast.warning(m);focusCustomize();return;}
   /* Deleting the draft being previewed silently swapped the main
      pane to whatever preset was selected before it — land on Live. */
   if(selDraftId===d.id){setSelDraftId('');if(activeKey)setSelected(activeKey);}
   toast.success(`Draft “${draftName(d)}” deleted. Live theme unchanged.`);
   focusCustomize();
  }catch(e:any){await refreshLibrary();
   const m=errMsg(e,'Could not delete that draft.',
    'Connection lost — delete could not be confirmed. Reload and check Drafts before deleting again. Your Live theme is not changed by a delete.');
   setErr(m);toast.error(m)}
  finally{setBusy('')}
 }
 async function activateDraft(d:any){
  if(busy||!canManage)return;
  if(!pw){needPw();return;}
  if(!await confirmOnce({title:`Make “${draftName(d)}” Live?`,
   description:'Shoppers will see this draft right away. A backup of the current Live theme is saved first — you can restore it from Backups.',
   confirmLabel:'Make Live'}))return;
  setBusy(d.id);setErr('');
  try{
   const pub=await publishDraftId(d.id);
   const expected=typeof d.payload?.theme?.preset==='string'?d.payload.theme.preset:'';
   const applied=publishEchoOk(pub,expected,Array.isArray(d.payload?.sections)?d.payload.sections:null,String(d.id),d.payload?.theme,d.payload,draftName(d))&&applyLive(pub.theme.payload);
   await refreshOrWarn();
   if(!applied){const m=`Make Live could not be confirmed — reload and check which theme is Live before customizing.`;
    setErr(m);toast.warning(m);}
   else toast.success(`“${draftName(d)}” is now Live — shoppers see it.`);
   focusCustomize();
   router.refresh();
  }catch(e:any){const m=errMsg(e,'Make Live failed.',
   'Connection lost — Make Live could not be confirmed. Reload and check which theme is Live before trying again; do not assume the old theme is still Live.');
   setErr(m);toast.error(m)}
  finally{setBusy('')}
 }
 const previewingRef=useRef(false);
 async function previewDraft(d:any){
  /* busy is state: a same-tick double-tap ran this twice and minted
     two preview links (confirm-guarded actions already ref-guard). */
  if(busy||!canManage||previewingRef.current)return;
  previewingRef.current=true;
  setBusy('preview-'+d.id);setErr('');
  try{
   const r=await timedFetch(`/api/dashboard/${encodeURIComponent(props.slug)}/themes/${d.id}/preview-link`,{method:'POST'});
   const data=await r.json().catch(()=>({}));
   if(failed(r,data))throw new Error(errOf(data,'Preview link failed.'));
   /* Ok with no url copied "…undefined"; url:{...} copied
      "…[object Object]" and claimed success (next46 probe). */
   if(typeof data.url!=='string'||!(()=>{try{const u=new URL(data.url,'http://x');
    /* Any same-origin path ("/owner") copied as a "preview link"
       (next73 probe) — only this store's preview path + token.
       An absolute evil.example URL with that path also passed and
       was handed over as origin+https://evil… (next77 probe). */
    return data.url.startsWith(`/s/${encodeURIComponent(props.slug)}/preview?`)
     &&u.pathname===`/s/${encodeURIComponent(props.slug)}/preview`
     &&(u.searchParams.get('token')||'').length>=10
     &&[...u.searchParams.keys()].every(k=>k==='token');}catch{return false}})()
   /* Url right but expiresAt in 1970 (already dead) copied as
      "anyone can view for 7 days" (next74 probe) — a present
      expiry must be a real future date within the 7-day window. */
   ||(data.expiresAt!=null&&!(typeof data.expiresAt==='string'
    &&Number.isFinite(Date.parse(data.expiresAt))
    &&Date.parse(data.expiresAt)>Date.now()
    &&Date.parse(data.expiresAt)<=Date.now()+8*86400_000))
   /* Url/expiry right but echo naming ANOTHER draft, already
      "live", or a 30-day life copied as "view this draft for
      7 days" (next79 probe; editor twin below) — present
      identity/state/life must be this draft's. The API returns
      none of these fields today. */
   ||(['themeId','draftId','id'].some(k=>data[k]!=null
     &&String(data[k])!==String(d.id)))
   ||(data.status!=null&&data.status!=='draft')
   ||(['expiresInDays','validDays','ttlDays'].some(k=>data[k]!=null
     &&data[k]!==7))
   ||(['slug','storeSlug'].some(k=>data[k]!=null
     &&String(data[k]).trim()!==String(props.slug).trim()))
   /* Url right but pending:true + action:"delete" +
      theme_id:other-draft handed the link over (next83 probe). */
   ||(data.pending!=null&&data.pending!==false)
   ||(data.confirming!=null&&data.confirming!==false)
   ||(data.action!=null&&(typeof data.action!=='string'
     ||!['preview-link','preview_link','preview'].includes(data.action.trim().toLowerCase())))
   ||(['theme_id','draft_id','store_id','storeId'].some(k=>data[k]!=null
     &&String(data[k])!==String(d.id)))
   /* Url right but error + success:false + revoked/deleted
      handed the dead link over as live for 7 days (next84). */
   ||txt(data.error).trim()||data.success===false
   ||data.failed===true||data.revoked===true||data.deleted===true)
    throw new Error('Preview link failed — no link came back. Try again.');
   const url=window.location.origin+data.url;
   try{await navigator.clipboard.writeText(url);
    toast.success('Preview link copied — anyone with it can view this draft for 7 days. Shoppers still see the Live theme.');}
   catch{setErr('Copy this preview link: '+url);
    /* err renders at the top of the preview pane — on a phone the
       draft row tapped is far below it, so the link looked lost. */
    toast.error('Copy failed — the preview link is at the top of the preview.');
    mainRef.current?.scrollIntoView({behavior:scrollBehavior(),block:'start'});}
  }catch(e:any){const m=errMsg(e,'Preview link failed.',
   'Connection lost — no preview link was copied. Check your internet and tap Copy preview link again.');
   setErr(m);toast.error(m)}
  finally{setBusy('');previewingRef.current=false;}
 }
 async function restoreBackup(snap:any){
  if(busy||!canManage)return;
  if(!await confirmOnce({title:`Restore “${nameOf(snap.name,'Backup')}”?`,
   description:'It comes back as a draft. Your Live theme does not change until you Make the draft Live.',
   confirmLabel:'Restore as draft'}))return;
  setBusy('restore-'+snap.id);setErr('');
  try{
   const r=await timedFetch(`/api/dashboard/${encodeURIComponent(props.slug)}/themes/snapshots/${snap.id}/restore`,{method:'POST'});
   const data=await r.json().catch(()=>({}));
   if(failed(r,data))throw new Error(errOf(data,'Restore failed.'));
   /* 200 {ok:true} with no restored draft read "Backup restored"
      over an unchanged list (next49 probe; editor restore got
      this guard in next48, Themes home did not). */
   if(!data.theme||typeof data.theme!=='object'||Array.isArray(data.theme)
    ||!(typeof data.theme.id==='string'||typeof data.theme.id==='number')||!String(data.theme.id)
    /* Echo already "live" under a changed name read "Backup
       restored as a draft" and listed that row as a draft
       (next72 probe) — a restore echoes a draft named
       "Restored · <backup>" (server createDraft caps at 80). */
    ||(data.theme.status!=null&&data.theme.status!=='draft')
    ||txt(data.theme.name).trim()!==`Restored · ${nameOf(snap.name,'backup')}`.slice(0,80).trim()
    /* Echo/list row with no usable payload (theme only, no
       sections) read "Backup restored as a draft" though that
       draft cannot be opened or previewed (next78 probe; editor
       restore twin) — a restore echoes a real document. */
    ||!data.theme.payload||typeof data.theme.payload!=='object'
    ||Array.isArray(data.theme.payload)
    ||!data.theme.payload.theme||typeof data.theme.payload.theme!=='object'
    ||Array.isArray(data.theme.payload.theme)
    ||!Array.isArray(data.theme.payload.sections))
    throw new Error('Restore could not be confirmed — check Drafts below before restoring again. Your Live theme is unchanged.');
   /* Echo naming an EXISTING draft (no new row in the refreshed
      list) read "Backup restored" though nothing was restored
      (next64 probe). A restore must add a draft that was not
      there before. */
   const beforeRestore=new Set(drafts.map((x:any)=>String(x.id)));
   const libAfterRestore=await refreshOrWarn();
   /* Refresh failed: the stale warning was followed by a
      "Backup restored" success toast over a Drafts list that
      does not show it (next80 probe; delete twin next79) —
      claim nothing until the list confirms. */
   if(!libAfterRestore)return;
   /* Echo right but the refreshed list added a DIFFERENT row
      ("Changed Backup", status live) read "Backup restored"
      (next75 probe) — the restored draft itself must be listed. */
   if(libAfterRestore&&Array.isArray(libAfterRestore.drafts)
    &&!libAfterRestore.drafts.some((x:any)=>x&&String(x.id)===String(data.theme.id)
     &&!beforeRestore.has(String(x.id))
     &&(x.status==null||x.status==='draft')
     &&txt(x.name).trim()===txt(data.theme.name).trim()
     &&x.payload&&typeof x.payload==='object'&&!Array.isArray(x.payload)
     &&x.payload.theme&&typeof x.payload.theme==='object'
     &&!Array.isArray(x.payload.theme)
     &&Array.isArray(x.payload.sections))){
    const m='Restore could not be confirmed — no new draft appeared in Drafts below. Reload and check before restoring again. Your Live theme is unchanged.';
    setErr(m);toast.warning(m);return;}
   toast.success('Backup restored as a draft — preview it, then Make Live. Live theme unchanged.');
   setTimeout(()=>document.getElementById('themes-drafts')
    ?.scrollIntoView({behavior:scrollBehavior(),block:'start'}),350);
   router.refresh();
  }catch(e:any){const m=errMsg(e,'Restore failed.',
   'Connection lost — restore could not be confirmed. Reload and check Drafts before restoring again, so you do not get two copies. Your Live theme is unchanged.');
   setErr(m);toast.error(m)}
  finally{setBusy('')}
 }
 async function importZip(file:File){
  if(!canManage||busy)return; // picker opened before a Make Live started
  if(!/\.zip$/i.test(file.name)){setErr('Upload a .zip file.');toast.error('Upload a .zip file.');return}
  if(!file.size){setErr('That .zip file is empty — pick the theme zip again.');toast.error('That .zip file is empty — pick the theme zip again.');return}
  if(file.size>25*1024*1024){setErr('Theme zip is too large (max 25 MB).');toast.error('Theme zip is too large (max 25 MB).');return}
  setBusy('import');setErr('');
  try{
   const fd=new FormData();fd.append('file',file);
   const r=await timedFetch(`/api/dashboard/${encodeURIComponent(props.slug)}/theme-import`,{method:'POST',body:fd},120000);
   const d=await r.json().catch(()=>({}));
   if(failed(r,d))throw new Error(errOf(d,'Import failed.'));
   /* 200 {ok:true} with no imported theme read "Theme imported"
      though no draft arrived (next49 probe). */
   /* The import API only CONVERTS the zip (storviaTheme) — it
      creates no draft, so this door always read "could not be
      confirmed" for a valid zip and no draft ever arrived
      (next75 probe; the editor creates the draft itself).
      Create the draft here from the conversion, echo-checked. */
   const conv=d.storviaTheme&&typeof d.storviaTheme==='object'&&!Array.isArray(d.storviaTheme)
    ?d.storviaTheme:null;
   if(!conv||!conv.theme||typeof conv.theme!=='object'||Array.isArray(conv.theme))
    throw new Error('Import could not be confirmed — check Drafts below before importing again. Your Live theme is unchanged.');
   const impName=(txt(conv.name).trim()||txt(d.themeName).trim()||'Imported theme').slice(0,80);
   const impSections=Array.isArray(conv.sections)?conv.sections:[];
   /* Imported header/footer were dropped for the Live ones, so
      the draft silently kept the old logo/nav/footer under
      "Theme imported" (next76 probe; editor import keeps them). */
   const impPayload={theme:{...defaultTheme,...conv.theme,themeName:impName},
    sections:impSections,
    header:conv.header&&typeof conv.header==='object'&&!Array.isArray(conv.header)?conv.header:live.header,
    footer:conv.footer&&typeof conv.footer==='object'&&!Array.isArray(conv.footer)?conv.footer:live.footer};
   const cr=await timedFetch(`/api/dashboard/${encodeURIComponent(props.slug)}/themes`,{method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({name:impName,payload:impPayload})});
   const cd=await cr.json().catch(()=>({}));
   if(failed(cr,cd))throw new Error(errOf(cd,'Import failed.'));
   if(!(typeof cd.theme?.id==='string'||typeof cd.theme?.id==='number')||!String(cd.theme.id)
    ||drafts.some((x:any)=>String(x.id)===String(cd.theme.id))
    ||(cd.theme.status!=null&&cd.theme.status!=='draft')
    ||txt(cd.theme.name).trim()!==impName.trim()
    ||(typeof impPayload.theme.preset==='string'&&impPayload.theme.preset.trim()
     &&txt(cd.theme.payload?.theme?.preset).trim().toLowerCase()
      !==impPayload.theme.preset.trim().toLowerCase())
    ||!Array.isArray(cd.theme.payload?.sections)
    /* Ids/types right but section words + header logo swapped
       read "Theme imported" over a document never imported
       (next77 probe) — whole document must echo, like Make Live. */
    ||JSON.stringify(cd.theme.payload.sections.map(secEchoKey))
     !==JSON.stringify(impSections.map(secEchoKey))
    ||!themeEchoOk(impPayload.theme,cd.theme.payload?.theme)
    ||!hfEchoOk(impPayload,cd.theme.payload))
    throw new Error('Import could not be confirmed — check Drafts below before importing again. Your Live theme is unchanged.');
   const beforeImport=new Set(drafts.map((x:any)=>String(x.id)));
   const libAfterImport=await refreshOrWarn();
   /* Refresh failed read "Theme imported as a draft" over a
      stale list with no imported draft in it (next80 probe
      shape; restore/delete twins) — claim nothing. */
   if(!libAfterImport)return;
   if(libAfterImport&&Array.isArray(libAfterImport.drafts)
    &&!libAfterImport.drafts.some((x:any)=>x&&String(x.id)===String(cd.theme.id)
     &&!beforeImport.has(String(x.id))
     &&(x.status==null||x.status==='draft')
     &&txt(x.name).trim()===impName.trim())){
    const m='Import could not be confirmed — no new draft appeared in Drafts below. Reload and check before importing again. Your Live theme is unchanged.';
    setErr(m);toast.warning(m);return;}
   toast.success('Theme imported as a draft — shoppers still see the Live theme. Preview it, then Make Live.');
   /* The new draft lands below 9 themes, off-screen: take the seller
      to it instead of leaving them hunting for what they imported. */
   setTimeout(()=>document.getElementById('themes-drafts')
    ?.scrollIntoView({behavior:scrollBehavior(),block:'start'}),350);
   router.refresh();
  }catch(e:any){const m=errMsg(e,'Import failed.',
   'Connection lost — import could not be confirmed. Reload and check Drafts before importing again, so you do not get two copies. Your Live theme is unchanged.');
   setErr(m);
   /* err renders in the main pane, which may be off-screen from the
      sidebar Import button on a phone — toast where the tap was. */
   toast.error(m)}
  finally{setBusy('')}
 }
 /* Make Live / Delete unmount the tapped button (the theme becomes
    Live, the draft row goes), so keyboard focus fell to <body> and
    the next Tab restarted from the page top. Land on Customize —
    the one action that is always there afterwards. */
 const focusCustomize=()=>setTimeout(()=>{
  [...document.querySelectorAll<HTMLButtonElement>('button')]
   .find(b=>b.getAttribute('aria-label')?.startsWith('Customize ')
    &&b.getBoundingClientRect().width>0)?.focus();
 },80);
 function openEditor(){
  if(!canManage||busy)return;
  setEditorKey(k=>k+1); // fresh editor on the current live document
  setView('editor');
 }
 /* Returning from the editor unmounted the Customize button that
    opened it, so keyboard focus fell to <body> at the top of the
    page. Land back on the (one visible) Customize button. */
 function closeEditor(){
  setView('list');
  setTimeout(()=>{
   [...document.querySelectorAll<HTMLButtonElement>('button')]
    .find(b=>b.getAttribute('aria-label')?.startsWith('Customize ')
     &&b.getBoundingClientRect().width>0)?.focus();
  },50);
 }

 /* The editor is a fixed fullscreen takeover: a bar above it here was
    hidden underneath (yet still keyboard-focusable) and its ← Themes
    button unreachable. The editor's own back arrow returns via onBack
    after its unsaved-draft check. Customize opens only for the active
    theme (actions() below); drafts get Make Live only. */
 if(view==='editor')return <ShopifyThemeEditor key={editorKey} {...props}
   onBack={closeEditor}
   initialTheme={live.theme} initialSections={live.sections}
   initialHeader={live.header} initialFooter={live.footer}
   initialLibrary={library}
   onPublished={(payload:any)=>{applyLive(payload);refreshLibrary();}}/>;

 const actions=(p:any,big=false)=>{
  const isActive=p.key===activeKey;
  return <>
   {/* View-only staff: no disabled Make Live buttons to tap at — the
       owner/admin note in the main pane says why. */}
   {!isActive&&canManage&&<button type="button" className={(big?styles.activateBig:styles.activate)+' sv-th-make'}
      disabled={!!busy||!canManage}
      /* Named, not nine identical "Make Live" buttons: with a draft
         present the count is 8 presets + 1 draft = 9, and neither a
         screen reader nor an audit could tell which was which. */
      aria-label={big?`Make ${p.name} Live from preview`:`Make ${p.name} Live`}
      title={`Make ${p.name} Live on your store`}
      onClick={()=>activatePreset(p)}>
      {busy===p.key?'Making Live…':'Make Live'}</button>}
   {/* Customize only on the Live theme — in the sidebar row AND as the
       big preview button. When the Live theme is the selected one, CSS
       hides its sidebar copy (.item.sel) so exactly one shows; when
       another theme is selected, the Live row keeps Customize so the
       seller never has to re-select Live just to edit it. */}
   {isActive&&canManage&&<button type="button" disabled={!!busy}
    aria-label={`Customize ${p.name}, the Live theme`}
    className={(big?styles.customizeBig:styles.customize)+' sv-th-customize'}
    /* While a Make Live/delete/import is in flight the Live document
       is about to change: opening the editor then loaded the OLD live
       theme, and publishing from it could revert the new one. */
    title={busy?'Wait for the current change to finish':'Edit the Live theme — sections, colours, text'}
    onClick={openEditor}>{busy&&big?'Wait…':'Customize'}</button>}
  </>;
 };

 /* Dragging a theme .zip onto the page (next88 probe): no drop
    handler meant the browser navigated away to the file, losing
    this page. A dropped zip imports like the Import button. */
 return <div dir="ltr" className={styles.wrap+' sv-th'}
  onDragOver={e=>{if(e.dataTransfer?.types?.includes('Files'))e.preventDefault();}}
  onDrop={e=>{if(!e.dataTransfer?.files?.length)return;e.preventDefault();
   const f=e.dataTransfer.files[0];
   if(!canManage){setErr('Owner/admin only — you can view themes, not import them.');return;}
   importZip(f);}}>
  <aside ref={sideRef} className={styles.side+' sv-th-side'} aria-label="Themes">
   <div className={styles.sideHead}><h2>Themes</h2>
    {canManage&&<><button type="button" className={styles.importBtn} disabled={!!busy}
     title="Import a theme .zip — it arrives as a Draft, shoppers keep seeing the Live theme"
     onClick={()=>fileRef.current?.click()}>{busy==='import'?'Importing…':'Import theme (.zip)'}</button>
    <input ref={fileRef} type="file" accept=".zip" hidden aria-label="Import theme zip"
     onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)importZip(f)}}/></>}
   </div>
   {/* Steps only for who can do them: view-only staff read
       "Make a theme Live" with no Make Live button anywhere. */}
   {canManage&&<p className={styles.note} style={{margin:'0 4px 8px'}}>
    <b>1.</b> Make a theme Live &nbsp;·&nbsp; <b>2.</b> Customize the Live one</p>}
   <nav className={styles.list}>
    {list.map((p:any)=>{
     const isActive=p.key===activeKey;
     return <div key={p.key} className={styles.item+' sv-th-item'+(sel?.key===p.key&&!selDraft?' '+styles.sel+' sv-th-sel':'')+(isActive?' '+styles.isActive+' sv-th-live':'')}>
      <button type="button" className={styles.itemMain} aria-pressed={sel?.key===p.key&&!selDraft}
       onClick={()=>selectTheme(p.key)}>
       <LayoutThumb preset={p} liveTheme={live.theme}/>
       <span className={styles.itemText}><b>{p.name}</b>
        {isActive?<span className={styles.activePill}>● Live now</span>
         :<span className={styles.desc}>{p.desc}</span>}</span>
      </button>
      {actions(p)}
     </div>})}
    {drafts.length>0&&<><div id="themes-drafts" className={styles.group+' '+styles.groupDraft}>Drafts — shoppers do not see these</div>
     {visibleDrafts.map((d:any,di:number)=><div key={String(d.id)+'-'+di} className={styles.item+' '+styles.draftItem+(selDraft?.id===d.id?' '+styles.sel:'')}>
      <button type="button" className={styles.itemMain} aria-pressed={selDraft?.id===d.id}
       aria-label={`Preview draft ${draftName(d)}, saved ${fmtSavedAria(d.updatedAt||d.createdAt)}${draftTag(d)}`}
       title="Preview this draft here — shoppers still see the Live theme"
       onClick={()=>selectDraft(d)}><span className={styles.draftIcon}>◐</span>
       <span className={styles.itemText}><b>{draftName(d)}</b><span className={styles.desc}>{(d.updatedAt||d.createdAt)?'Saved '+fmtSaved(d.updatedAt||d.createdAt):'Draft'}{draftTag(d)} · tap to preview</span></span></button>
      {canManage&&<span className={styles.rowBtns}>
       {/* Make Live first + filled: it is the draft's main action;
           copy/delete are secondary and read that way now. */}
       <button type="button" className={styles.activate+' '+styles.activatePrimary+' sv-th-make'} disabled={!!busy||!canManage}
        aria-label={`Make draft ${draftName(d)} Live, saved ${fmtSavedAria(d.updatedAt||d.createdAt)}${draftTag(d)}`} title={`Make draft “${draftName(d)}” Live on your store`}
        onClick={()=>activateDraft(d)}>{busy===d.id?'Making Live…':'Make Live'}</button>
       <button type="button" className={styles.previewBtn} disabled={!!busy||!canManage}
        aria-label={`Copy preview link for draft ${draftName(d)}, saved ${fmtSavedAria(d.updatedAt||d.createdAt)}${draftTag(d)}`}
        title="Copy a preview link for this draft (works 7 days) — it does not open here"
        onClick={()=>previewDraft(d)}>{busy==='preview-'+d.id?'Copying…':'Copy preview link'}</button>
       <button type="button" className={styles.deleteBtn} disabled={!!busy||!canManage}
        aria-label={`Delete draft ${draftName(d)}, saved ${fmtSavedAria(d.updatedAt||d.createdAt)}${draftTag(d)}`}
        onClick={()=>deleteDraft(d)}>{busy==='delete-'+d.id?'Deleting…':'Delete'}</button>
      </span>}
     </div>)}</>}
    {drafts.length>10&&<button type="button" className={styles.previewBtn} style={{minHeight:44,margin:'6px 0'}}
     aria-expanded={showAllDrafts} onClick={()=>setShowAllDrafts(v=>!v)}>
     {showAllDrafts?`Show fewer drafts (${drafts.length} total)`:`Show all ${drafts.length} drafts`}</button>}
    {(library?.snapshots?.length>0)&&<><div className={styles.group+' '+styles.groupBackup}>Backups — saved before each change</div>
     {visibleBackups.map((snap:any,si:number)=><div key={String(snap.id)+'-'+si} className={styles.item+' '+styles.draftItem+' '+styles.backupItem}>
      <span className={styles.itemMain}><span className={styles.draftIcon}>↺</span>
       <span className={styles.itemText}><b>{nameOf(snap.name,'Backup')}</b>
        <span className={styles.desc}>Backup · {fmtSaved(snap.createdAt)}{backupTag(snap)} · restore as draft to preview it</span></span></span>
      {canManage&&<button type="button" className={styles.previewBtn} disabled={!!busy}
       aria-label={`Restore backup ${nameOf(snap.name,'Backup')} from ${fmtSavedAria(snap.createdAt)}${backupTag(snap)} as draft`}
       onClick={()=>restoreBackup(snap)}>{busy==='restore-'+snap.id?'Restoring…':'Restore as draft'}</button>}
     </div>)}</>}
   </nav>
   {allBackups.length>10&&<button type="button" className={styles.previewBtn} style={{minHeight:44,margin:'6px 0'}}
     aria-expanded={showAllBackups} onClick={()=>setShowAllBackups(v=>!v)}>
     {showAllBackups?`Show fewer backups (${allBackups.length} total)`:`Show all ${allBackups.length} backups`}</button>}
   {/* Password last: a first-time seller meets the themes first, not a
       password demand. needPw() scrolls here on a Make Live tap. */}
   {canManage&&<div className={styles.pwBox} style={{marginTop:14,borderTop:'1px solid rgba(63,98,18,.18)',paddingTop:12}}>
    <label htmlFor="themes-pw" className={styles.note}
     style={{display:'block',margin:'0 4px 4px'}}>Password — only for Make Live or Delete{selDraft?`. Press Enter / Go to Make “${draftName(selDraft)}” Live`:sel&&sel.key!==activeKey?`. Press Enter / Go to Make ${sel.name} Live`:''}</label>
    <span style={{display:'flex',gap:8}}>
    <input ref={pwRef} id="themes-pw" type={showPw?'text':'password'} autoComplete="current-password" enterKeyHint="go" value={pw}
     onChange={e=>{setPw(e.target.value);
     /* next101: the "Enter your password" error stayed on screen
        after typing it and opening the confirm — a false error
        behind the dialog. Typing the password clears that one. */
     if(e.target.value&&err.startsWith('Enter your password'))setErr('');}}
     onPaste={e=>pasteTrimmed(e,pw,setPw)} placeholder="Password"
     onKeyUp={e=>setCapsOn(!!e.getModifierState?.('CapsLock')||(/^[a-zA-Z]$/.test(e.key)&&(e.key===e.key.toUpperCase())!==e.shiftKey))}
     onBlur={()=>setCapsOn(false)}
     onKeyDown={e=>{if(e.key!=='Enter'||e.nativeEvent.isComposing||e.keyCode===229)return;if(selDraft){e.preventDefault();activateDraft(selDraft)}else if(sel&&sel.key!==activeKey){e.preventDefault();activatePreset(sel)}
     /* Enter with the Live theme selected did nothing at all —
        the seller could not tell if the password was accepted. */
     else{e.preventDefault();setErr('This theme is already Live — pick another theme or a draft to Make Live.');toast.success('This theme is already Live.');}}}
     aria-label="Password to Make Live a theme"
     style={{flex:1,minWidth:0,boxSizing:'border-box',minHeight:48,margin:0,padding:'8px 16px',borderRadius:12,border:'1px solid rgba(63,98,18,.35)',font:'inherit',fontSize:16}}/>
    <button type="button" aria-pressed={showPw} aria-label={showPw?'Hide password':'Show password'} onClick={()=>setShowPw(v=>!v)}
     style={{minHeight:44,minWidth:64,flex:'none',borderRadius:12,border:'1px solid rgba(63,98,18,.4)',background:'#fff',fontWeight:700,cursor:'pointer'}}>{showPw?'Hide':'Show'}</button>
    </span>
    {capsOn&&<p role="status" className={styles.note} style={{margin:'6px 4px 0',fontWeight:700}}>Caps Lock is on — passwords are case-sensitive.</p>}
    <a href="/forgot-password" target="_blank" rel="noreferrer"
     style={{display:'inline-flex',alignItems:'center',minHeight:44,fontWeight:700}}>Forgot password?</a></div>}
  </aside>
  <main ref={mainRef} className={styles.main+' sv-th-main'}>
   {/* overflowWrap: the copy-failed preview link is one long
       unbreakable URL — it pushed the pane sideways on a phone. */}
   {otherTab&&<p role="alert" className={styles.err} style={{overflowWrap:'anywhere'}}>
    The Live theme changed in another tab — this page may be out of date.{' '}
    <button type="button" className={styles.previewBtn} onClick={()=>window.location.reload()}>Reload</button></p>}
   {err&&<p role="alert" className={styles.err} style={{overflowWrap:'anywhere'}}>{err}</p>}
   {sel&&<>
    <div className={styles.mainHead}>
     {/* "Draft —" in the title: a draft often shares the Live
         theme's name (orphan/backup of Studio), so the preview read
         as the Live theme itself until the status line below. */}
     <div><h2>{selDraft?`Draft — ${draftName(selDraft)}`:sel.name}</h2>
      {/* No draft line here: the status line below already says
          "Draft preview — not Live" — saying it twice read as clutter. */}
      {!selDraft&&<p>{sel.desc}</p>}</div>
     {selDraft?<span style={{display:'flex',gap:8,flexWrap:'wrap'}}>
       {/* Way back: previewing a draft left no exit in the main pane —
           on a phone the Live row is far below, so sellers were stuck
           looking at a not-Live theme. */}
       <button type="button" className={styles.activateBig}
        aria-label={`Stop previewing draft ${draftName(selDraft)}, saved ${fmtSavedAria(selDraft.updatedAt||selDraft.createdAt)}${draftTag(selDraft)} — back to the Live theme`}
        title="Stop previewing this draft — back to your Live theme"
        onClick={()=>selectTheme(activeKey||sel.key)}>← Live theme</button>
       {canManage&&<button type="button" className={styles.activateBig}
       disabled={!!busy} aria-label={`Make draft ${draftName(selDraft)} Live from preview, saved ${fmtSavedAria(selDraft.updatedAt||selDraft.createdAt)}${draftTag(selDraft)}`}
       title={`Make draft “${draftName(selDraft)}” Live on your store`}
       onClick={()=>activateDraft(selDraft)}>
       {busy===selDraft.id?'Making Live…':'Make Live'}</button>}</span>:actions(sel,true)}
    </div>
    <div style={{display:'flex',gap:8,alignItems:'stretch',marginBottom:16}}>
     <p className={styles.statusLine} role="status" style={{flex:1,margin:0,display:'flex',alignItems:'center'}}>{selDraft
      ?(canManage?'Draft preview — not Live. Make Live (needs password) to show shoppers.'
        :'Draft preview — not Live. Owner/admin can Make it Live.')
      :sel.key===activeKey
      ?(canManage?'● Live now — edits save as a draft first':'● Live now')
      :(canManage?'Not Live — Make Live (needs password), then Customize'
        :'Not Live — owner/admin can Make it Live, then Customize')}</p>
     <button type="button" className={styles.browseBtn}
      onClick={()=>sideRef.current?.scrollIntoView({behavior:scrollBehavior(),block:'start'})}>
      All {list.length} themes ↓</button>
    </div>
    {!canManage&&<p className={styles.note} style={{margin:'0 0 10px'}}>
      Owner/admin only — you can view themes, not change them.</p>}
    {/* Above the picture, not below it: the seller taps "Shop now" in
        the preview long before scrolling to a note underneath. */}
    <p className={styles.note} style={{margin:'0 0 8px'}}>Preview only — picture buttons don't work. Sample products and labels; yours stay yours.</p>
    <LayoutPreview preset={selDraft?{name:draftName(selDraft),style:'Draft preview',
      key:selDraft.payload?.theme?.preset,theme:selDraft.payload?.theme||live.theme}:sel}
     liveTheme={live.theme} storeName={(props as any).storeName}
     sections={selDraft?selDraft.payload?.sections:live.sections}
     navLabels={previewNavLabels}
     contentTheme={selDraft?selDraft.payload?.theme:live.theme}
     appsPreview={(props as any).appsPreview}
     chromePreview={(props as any).chromePreview}
     headerPreview={selDraft?selDraft.payload?.header:live.header}
     storeDescription={(props as any).storeDescription}
     footerPreview={selDraft?selDraft.payload?.footer:live.footer}
     footerChrome={(props as any).footerPreview}
     footMenu={(props as any).menusPreview?.footer}
     mobileMenu={(props as any).menusPreview?.mobile}
     wishOn={wishOn}/>
   </>}
  </main>
 </div>;
}
