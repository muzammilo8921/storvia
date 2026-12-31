'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import Link from 'next/link';
import {useSignedIn} from './home-client';

/**
 * Homepage theme store (Storvia original):
 * category filter pills (one row) + large preview cards + preview modal
 * with a desktop/mobile toggle and a Use-theme CTA.
 *
 * Previews are REAL distinct layout mocks (JSX/CSS in app/theme-store.css),
 * one geometry per theme — header form, hero placement, grid density,
 * card shape and footer all differ; they are not recolors of one wireframe
 * and not screenshots of a live store. Every preview is labelled
 * "Sample preview · demo products": the store name, products and prices
 * are illustrative samples, the layout/type/colour are the theme itself.
 * Hero/product imagery is existing local generated art (public/home-*.webp,
 * public/products/*.webp real-photo items only). No third-party brands.
 *
 * Server-rendered: every card is in the first HTML (filtering only toggles
 * `hidden`), nothing waits on a reveal animation, no horizontal page
 * scroll at any width. Modal mock scrolls the full storefront (header →
 * hero → categories → grid → banner → newsletter → footer) and is
 * keyboard reachable/scrollable; Esc closes, ←/→ step themes (unless
 * focus is in the scroll region, where arrows scroll), Tab is trapped.
 */
export type StoreTheme={key:string;name:string;desc:string;category:string;
 style:string;img:string;accent:string};

type MockProduct={img:string;name:string;price:string;was?:string;badge?:string};
type Mock={store:string;nav:string[];kicker:string;head:string;sub:string;
 cta:string;hero:string;cats:string[];products:MockProduct[];
 banner:string;bannerSub:string;foot:string};

const P=(img:string,name:string,price:string,was?:string,badge?:string):MockProduct=>
 ({img:`/products/${img}.webp`,name,price,was,badge});

/* One sample storefront per preset, mirroring the real storefront geometry
   in app/s/[storeSlug]/themes-redo.css + themes-distinct.css. */
const MOCKS:Record<string,Mock>={
 minimal:{store:'Your Store',nav:['New','Women','Men','Sale'],kicker:'New season',
  head:'Less, but better.',sub:'Quiet essentials in monochrome.',cta:'Shop now',
  hero:'/home-48.webp',cats:['Tees','Denim','Wallets','Watches'],
  products:[P('classic-t-shirt','Classic Tee','Rs 1,499'),P('denim-jacket','Denim Jacket','Rs 4,999'),
   P('leather-wallet','Leather Wallet','Rs 2,299'),P('smart-watch','Smart Watch','Rs 8,999'),
   P('sports-bottle','Steel Bottle','Rs 1,199'),P('wireless-headphones','Headphones','Rs 6,499')],
  banner:'Free shipping over Rs 5,000',bannerSub:'Cash on delivery, nationwide.',
  foot:'Your Store — sample preview'},
 bold:{store:'YOUR STORE',nav:['Drops','Shoes','Apparel','Sale'],kicker:'New drop',
  head:'RUN LOUD.',sub:'Streetwear built to be seen.',cta:'Shop the drop',
  hero:'/products/denim-jacket.webp',cats:['Hoodies','Tees','Shoes','Caps'],
  products:[P('wireless-headphones','Bass Headphones','Rs 6,499','Rs 8,999','-28%'),
   P('classic-t-shirt','Heavy Tee','Rs 1,899'),P('yoga-mat','Training Mat','Rs 2,499'),
   P('sports-bottle','Gym Bottle','Rs 1,299'),P('smart-watch','Sport Watch','Rs 8,999'),
   P('denim-jacket','Denim Jacket','Rs 4,999')],
  banner:'DROP 04 — LIVE FRIDAY',bannerSub:'When it is gone, it is gone.',
  foot:'YOUR STORE — sample preview'},
 elegant:{store:'Your Store',nav:['Collection','Atelier','Journal','Contact'],kicker:'Atelier collection',
  head:'Timeless, by hand',sub:'Ivory, gold and quiet craft.',cta:'View collection',
  hero:'/home-11.webp',cats:['Bags','Perfume','Home','Gifts'],
  products:[P('leather-wallet','Leather Wallet','Rs 4,299'),P('scented-candle','Scented Candle','Rs 1,899'),
   P('chocolate-box','Chocolate Box','Rs 2,499'),P('led-table-lamp','Table Lamp','Rs 5,999'),
   P('cotton-throw-blanket','Cotton Throw','Rs 3,499'),P('smart-watch','Classic Watch','Rs 12,999')],
  banner:'The Atelier Edit',bannerSub:'Small batches, made to keep.',
  foot:'Your Store — sample preview'},
 fresh:{store:'Your Store',nav:['Fresh','Pantry','Bakery','Offers'],kicker:'Farm to door',
  head:'Fresh, every morning',sub:'Organic staples, delivered same day.',cta:'Shop fresh',
  hero:'/home-17.webp',cats:['Fruit','Veg','Dairy','Pantry'],
  products:[P('chocolate-box','Dark Chocolate','Rs 899','Rs 1,199','Fresh'),
   P('sports-bottle','Steel Bottle','Rs 1,199'),P('scented-candle','Honey Candle','Rs 749'),
   P('cotton-throw-blanket','Cotton Throw','Rs 2,999'),
   {img:'/home-74.webp',name:'Linen Towels',price:'Rs 1,499'},
   {img:'/home-44.webp',name:'Pantry Shelf Set',price:'Rs 3,299'}],
  banner:'Same-day delivery',bannerSub:'Order by 4pm, at your door by dinner.',
  foot:'Your Store — sample preview'},
 luxe:{store:'YOUR STORE',nav:['Collection','Private','Journal'],kicker:'Noir collection',
  head:'After dark',sub:'Champagne gold on near-black.',cta:'Enter the boutique',
  hero:'/products/scented-candle.webp',cats:['Perfume','Watches','Leather','Gifts'],
  products:[P('leather-wallet','Leather Wallet','Rs 6,999'),P('smart-watch','Noir Watch','Rs 24,999'),
   P('scented-candle','Noir Candle','Rs 3,499'),P('chocolate-box','Truffle Box','Rs 4,999'),
   P('led-table-lamp','Gold Lamp','Rs 9,999'),P('cotton-throw-blanket','Silk Throw','Rs 7,499')],
  banner:'Private preview',bannerSub:'Members shop the noir edit first.',
  foot:'YOUR STORE — sample preview'},
 rose:{store:'Your Store',nav:['Skincare','Makeup','Bath','Gifts'],kicker:'Beauty boutique',
  head:'Soft as petals',sub:'Blush, lace and a little glow.',cta:'Shop beauty',
  hero:'/home-44.webp',cats:['Serums','Lipstick','Candles','Sets'],
  products:[P('scented-candle','Rose Candle','Rs 1,499'),P('cotton-throw-blanket','Blush Throw','Rs 2,999'),
   P('led-table-lamp','Vanity Lamp','Rs 4,499'),P('chocolate-box','Rose Chocolates','Rs 1,999'),
   P('leather-wallet','Mini Wallet','Rs 2,799'),P('smart-watch','Rose Watch','Rs 9,499')],
  banner:'Glow sets from Rs 1,999',bannerSub:'Wrapped free, with a note.',
  foot:'Your Store — sample preview'},
 zero:{store:'YOUR STORE',nav:['Audio','Wearables','Gaming','Deals'],kicker:'Pulse tech',
  head:'FEEL THE PULSE',sub:'Black stage. Electric lime. Zero lag.',cta:'Shop tech',
  hero:'/products/smart-watch.webp',cats:['Audio','Watches','Chargers','Gaming'],
  products:[P('wireless-headphones','Pulse Headphones','Rs 9,999','Rs 12,999','Hot'),
   P('usb-c-charger','Fast Charger','Rs 2,499'),P('smart-watch','Pulse Watch','Rs 14,999'),
   P('sports-bottle','Tech Bottle','Rs 1,799'),P('classic-t-shirt','Pulse Tee','Rs 1,999'),
   P('yoga-mat','Pulse Mat','Rs 2,999')],
  banner:'Launch week — up to 30% off',bannerSub:'Tech that keeps up with you.',
  foot:'YOUR STORE — sample preview'},
 market:{store:'yourstore',nav:['Deals','Electronics','Home','Fashion','Grocery','Beauty'],
  kicker:'Deal of the day',head:'Big deals, every day',sub:'Search millions of sample products.',cta:'See all deals',
  hero:'/home-46.webp',cats:['Deals','Phones','Home','Fashion','Grocery'],
  products:[P('wireless-headphones','Headphones','Rs 3,999','Rs 6,499','-38%'),
   P('classic-t-shirt','Classic Tee','Rs 999','Rs 1,499','-33%'),
   P('usb-c-charger','USB-C Charger','Rs 1,299','Rs 1,999','-35%'),
   P('sports-bottle','Steel Bottle','Rs 799','Rs 1,199','-33%'),
   P('chocolate-box','Chocolate Box','Rs 1,499','Rs 1,999','-25%'),
   P('smart-watch','Smart Watch','Rs 5,999','Rs 8,999','-33%'),
   P('led-table-lamp','Table Lamp','Rs 2,499','Rs 3,499','-29%'),
   P('yoga-mat','Yoga Mat','Rs 1,799','Rs 2,499','-28%'),
   P('leather-wallet','Leather Wallet','Rs 1,599','Rs 2,299','-30%'),
   P('scented-candle','Scented Candle','Rs 899','Rs 1,299','-31%')],
  banner:'Mega sale ends Sunday',bannerSub:'Extra savings at checkout.',
  foot:'yourstore — sample preview'},
 studio:{store:'Your Store',nav:['Rooms','Furniture','Lighting','Textiles','Sale'],
  kicker:'Home showroom',head:'Rooms that work',sub:'Room sets, honest prices, calm spacing.',cta:'Shop rooms',
  hero:'/home-28.webp',cats:['Living','Bedroom','Lighting','Textiles'],
  products:[P('cotton-throw-blanket','Cotton Throw','Rs 2,999','Rs 3,999'),
   P('led-table-lamp','Table Lamp','Rs 3,499'),P('scented-candle','Scented Candle','Rs 999'),
   P('chocolate-box','Gift Box','Rs 1,499'),P('leather-wallet','Storage Wallet','Rs 1,299'),
   P('sports-bottle','Carafe Bottle','Rs 899')],
  banner:'Complete the room',bannerSub:'Bundle a set and save 15%.',
  foot:'Your Store — sample preview'},
};

/** Decorative sample storefront. aria-hidden: the card/modal labels carry
    the accessible name; nothing inside is interactive or a live store. */
function ThemeMock({themeKey,full}:{themeKey:string;full?:boolean}){
 const m=MOCKS[themeKey.trim().toLowerCase()];
 if(!m)return null;
 return <div className={`sv-mock m-${themeKey.trim().toLowerCase()}${full?' full':' thumb'}`} aria-hidden="true">
  <div className="m-announce">{m.banner}</div>
  <div className="m-head">
   <span className="m-logo">{m.store}</span>
   {themeKey.trim().toLowerCase()==='market'&&<span className="m-search">Search products…</span>}
   <span className="m-nav">{m.nav.map(n=><span key={n}>{n}</span>)}</span>
   <span className="m-icons"><i>⌕</i><i>♡</i><i>🛒</i></span>
  </div>
  <div className="m-hero">
   <img src={m.hero} alt="" loading={full?"eager":"lazy"} decoding="async"/>
   <div className="m-hero-copy">
    <span className="m-kicker">{m.kicker}</span>
    <strong>{m.head}</strong>
    <span className="m-sub">{m.sub}</span>
    <span className="m-cta">{m.cta}</span>
   </div>
  </div>
  <div className="m-cats">{m.cats.map(c=><span key={c}>{c}</span>)}</div>
  <div className="m-sec-head"><strong>Featured</strong><span>View all →</span></div>
  <div className="m-grid">
   {m.products.map(p=><div className="m-card" key={p.name}>
    <span className="m-card-img"><img src={p.img} alt="" loading={full?"eager":"lazy"} decoding="async"/>
     {p.badge&&<em>{p.badge}</em>}</span>
    <span className="m-card-name">{p.name}</span>
    <span className="m-price">{p.price}{p.was&&<s>{p.was}</s>}</span>
   </div>)}
  </div>
  <div className="m-banner"><strong>{m.banner}</strong><span>{m.bannerSub}</span>
   <span className="m-cta alt">{m.cta}</span></div>
  <div className="m-news"><strong>Join the list</strong>
   <span>Sample newsletter — offers and new arrivals.</span>
   <span className="m-news-row"><i>you@email.com</i><em>Subscribe</em></span></div>
  <div className="m-foot">
   <span className="m-logo">{m.store}</span>
   <span>{m.nav.join(' · ')}</span>
   <span>{m.foot} · demo products &amp; prices</span>
  </div>
 </div>;
}

export function ThemeStore({themes:themesRaw,categories:categoriesRaw,user:initialUser}:
 {themes:StoreTheme[];categories:readonly string[];user:boolean}){
 const user=useSignedIn(initialUser===true);
 /* Corrupt catalogue rows crashed the homepage store (null theme,
    object name/accent) and a duplicate key rendered two cards for
    one theme; duplicate/blank categories rendered duplicate filter
    pills. Text-only, first per key/category wins (next53 probe). */
 const txt=(v:any,fb='')=>typeof v==='string'?v
  :typeof v==='number'&&Number.isFinite(v)?String(v):fb;
 /* Memoised: themes/open were new objects every render, so the
    modal effect re-ran on a Desktop/Mobile tap and stole focus to
    the close button (next55 probe). Category case must match the
    pill ("home"/"FASHION" counted 0 under Home/Fashion, and a
    lowercase "all" pill sat beside All filtering to nothing). */
 const {themes,categories}=useMemo(()=>{
  const seenCat=new Set<string>(['all']);
  /* 80x "Cat" category printed whole as a filter pill (next83
     probe; name/desc were capped next61, category/style were
     not) — cap like name/desc. */
  const cats=['All',...(Array.isArray(categoriesRaw)?categoriesRaw:[])
   .map((c:any)=>txt(c).trim().slice(0,40))
   .filter(c=>c&&!seenCat.has(c.toLowerCase())
    &&!!seenCat.add(c.toLowerCase()))];
  const canon=(c:string)=>cats.find(x=>x.toLowerCase()===c.toLowerCase())||c;
  const seenKey=new Set<string>();
  const list=(Array.isArray(themesRaw)?themesRaw:[])
   .filter((t:any)=>t&&typeof t==='object'&&txt(t.key).trim()
    &&!seenKey.has(txt(t.key).trim().toLowerCase())
    &&!!seenKey.add(txt(t.key).trim().toLowerCase()))
   .map((t:any)=>{const key=txt(t.key).trim().slice(0,40);return{key, /* 240-char key printed whole in same-name labels/aria (next84) */
    /* Unbounded name/desc blew the card out (next61 probe). */
    name:(txt(t.name).trim()||key).slice(0,80),desc:txt(t.desc).slice(0,160),
    category:canon(txt(t.category).trim().slice(0,40)),style:txt(t.style).trim().slice(0,80),
    /* Blank/foreign img rendered a broken-image icon (next55). */
    img:/^(\/(?![/\\])|https:\/\/)/.test(txt(t.img).trim())?txt(t.img).trim():'',
    accent:/^#[0-9a-fA-F]{3,8}$/.test(txt(t.accent).trim())
     ?txt(t.accent).trim():'#6d28d9'};});
  /* A theme whose category had no pill (corrupt/renamed category)
     was reachable only under All, its category unfilterable
     (next61 probe: "Atlantis"). Give it its pill. */
  list.forEach(t=>{if(t.category&&!cats.some(c=>c.toLowerCase()===t.category.toLowerCase()))
   cats.push(t.category);});
  return{themes:list,categories:cats};
 },[themesRaw,categoriesRaw]);
 /* Two themes sharing a name gave identical Preview/Use labels —
    a screen-reader user could not tell which Studio (next55). */
 const nameCount=new Map<string,number>();
 themes.forEach(t=>nameCount.set(t.name.toLowerCase(),(nameCount.get(t.name.toLowerCase())||0)+1));
 /* Same name AND category still gave identical Preview/Use
    labels (next61 probe: two "Studio (Home)") — key breaks it. */
 const label=(t:StoreTheme)=>{if(nameCount.get(t.name.toLowerCase())!<=1)return t.name;
  const sameCat=themes.filter(x=>x.name.toLowerCase()===t.name.toLowerCase()
   &&x.category.toLowerCase()===t.category.toLowerCase()).length;
  return sameCat>1?`${t.name} (${t.key})`:`${t.name} (${t.category||t.key})`;};
 const [cat,setCat]=useState('All');
 const [openKey,setOpenKey]=useState<string|null>(null);
 const [device,setDevice]=useState<'desktop'|'mobile'>('desktop');
 const dialogRef=useRef<HTMLDivElement>(null);
 const scrollRef=useRef<HTMLDivElement>(null);
 const filtersRef=useRef<HTMLDivElement>(null);
 const lastFocus=useRef<HTMLElement|null>(null);
 const pushedRef=useRef(false);
 const openKeyRef=useRef<string|null>(null);
 openKeyRef.current=openKey;
 const visible=useMemo(()=>themes.filter(t=>cat==='All'||t.category===cat),[themes,cat]);
 const open=themes.find(t=>t.key===openKey)||null;
 /* Signed-in "Use X" went to /dashboard and silently dropped the
    chosen theme. Onboarding carries ?theme= (new store preselected;
    existing-store note + Themes link there) — choice survives. */
 const useHref=(t:StoreTheme)=>user?`/onboarding?theme=${encodeURIComponent(t.key)}`
  :`/signup?theme=${encodeURIComponent(t.key)}`;

 /* dec27-next17: opening pushes one history entry so the phone back
    button/gesture closes the preview instead of leaving Storvia.
    UI close (X/Esc/backdrop) pops that same entry; popstate below
    does the actual close + focus restore either way. */
 /* next146: closing restored focus to the opener card, but the
    browser's scroll restoration for the pushed history entry ran
    after the popstate handler and threw the page back to the top
    (desktop) / a random section (mobile) — focus sat off-screen
    on the card and the visitor lost their place; after stepping
    Next/Prev it also landed on the opener, not the theme they
    were viewing. Restore after two frames (past scroll
    restoration), to the current theme's card when visible. */
 const restoreFocus=useCallback(()=>{
  const key=openKeyRef.current;
  const btn=key?document.querySelector<HTMLElement>(
   `[data-theme-open="${CSS.escape(key)}"]`):null;
  const target=(btn&&btn.offsetParent!==null)?btn:lastFocus.current;
  if(!target)return;
  let done=false;
  const run=()=>{if(done)return;done=true;
   target.focus({preventScroll:true});
   target.scrollIntoView({block:'center',behavior:'auto'});};
  requestAnimationFrame(()=>requestAnimationFrame(run));
  setTimeout(run,120); /* rAF stalls in a backgrounded tab */
 },[]);
 const close=useCallback(()=>{
  if(pushedRef.current){pushedRef.current=false;history.back();return;}
  setOpenKey(null);restoreFocus();},[restoreFocus]);
 const step=useCallback((dir:1|-1)=>{
  if(!open)return;
  const list=visible.length?visible:themes;
  const i=list.findIndex(t=>t.key===open.key);
  /* Open theme filtered out (i=-1): Prev landed mid-list. */
  const next=i<0?(dir===1?list[0]:list[list.length-1])
   :list[(i+dir+list.length)%list.length]||themes[0];
  if(next)setOpenKey(next.key);
 },[open,visible,themes]);

 const wasOpenRef=useRef(false);
 useEffect(()=>{
  if(!open){wasOpenRef.current=false;return;}
  const prevOverflow=document.body.style.overflow;
  document.body.style.overflow='hidden';
  if(scrollRef.current)scrollRef.current.scrollTop=0;
  /* Autofocus only on open: stepping Next/Prev re-ran this effect
     and stole focus to Close, so a keyboard seller lost their
     place after every step (next86 probe). */
  if(!wasOpenRef.current)
   dialogRef.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
  wasOpenRef.current=true;
  const onKey=(e:KeyboardEvent)=>{
   /* A confirm over the preview owns Escape/arrows/Tab: one press
      used to close/step the preview behind it too (next98). */
   if(document.querySelector('[data-sv-overlay]'))return;
   if(e.key==='Escape'){e.preventDefault();close();}
   else if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
    /* Inside the scrollable preview, arrows scroll the mock (native);
       anywhere else in the dialog they step between themes. */
    if(scrollRef.current?.contains(document.activeElement))return;
    e.preventDefault();step(e.key==='ArrowRight'?1:-1);
   }
   else if(e.key==='Tab'&&dialogRef.current){
    const els=[...dialogRef.current.querySelectorAll<HTMLElement>(
     'button,a[href],[tabindex]:not([tabindex="-1"])')]
     .filter(el=>!el.hasAttribute('disabled')&&el.offsetParent!==null);
    if(!els.length)return;
    const first=els[0],last=els[els.length-1];
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
    else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
   }
  };
  const onPop=()=>{/* Back that closed a confirm over the preview
     lands on our svThemePreview entry: preview stays (next98). */
   if((history.state as any)?.svThemePreview)return;
   pushedRef.current=false;setOpenKey(null);
   restoreFocus();};
  document.addEventListener('keydown',onKey);
  window.addEventListener('popstate',onPop);
  return ()=>{document.body.style.overflow=prevOverflow;
   document.removeEventListener('keydown',onKey);
   window.removeEventListener('popstate',onPop);};
 },[open,close,step,restoreFocus]);

 const openPreview=(t:StoreTheme,el:HTMLElement)=>{
  lastFocus.current=el;setDevice(window.innerWidth<640?'mobile':'desktop');
  try{history.pushState({svThemePreview:true},'',location.href);
   pushedRef.current=true;}catch{pushedRef.current=false;}
  setOpenKey(t.key);};

 /* Arrow/Home/End move between filter pills (all remain Tab-reachable). */
 const onFilterKeys=(e:React.KeyboardEvent)=>{
  if(!['ArrowRight','ArrowLeft','Home','End'].includes(e.key))return;
  const btns=[...(filtersRef.current?.querySelectorAll<HTMLButtonElement>('button')||[])];
  const i=btns.indexOf(document.activeElement as HTMLButtonElement);
  if(i<0)return;
  e.preventDefault();
  const next=e.key==='Home'?0:e.key==='End'?btns.length-1
   :(i+(e.key==='ArrowRight'?1:-1)+btns.length)%btns.length;
  btns[next]?.focus();btns[next]?.scrollIntoView({block:'nearest',inline:'nearest'});
 };

 const browserBar=<span className="sv-tcard-bar" aria-hidden="true">
  <i/><i/><i/><em>your-store preview</em>
  <b className="sv-sample-badge">Sample</b></span>;

 return <div dir="ltr" className="sv-tstore">
  <div className="sv-tstore-filters" role="group" aria-label="Filter themes by category"
   ref={filtersRef} onKeyDown={onFilterKeys}>
   {categories.map(c=>{
    const n=c==='All'?themes.length:themes.filter(t=>t.category===c).length;
    return <button key={c} type="button" aria-pressed={cat===c}
     className={cat===c?'on':''} onClick={()=>setCat(c)}>
     {c}<span aria-hidden="true">{n}</span></button>;})}
  </div>
  <p className="sv-tstore-count" role="status">
   {cat==='All'?`All ${themes.length} themes · included in every plan`:`${visible.length} of ${themes.length} themes`}</p>

  {themes.length===0&&<p role="status">No themes to show right now.</p>}
  {themes.length>0&&visible.length===0&&<p role="status">No themes in this category yet.</p>}
  <div className="sv-tstore-grid">
   {themes.map(t=>{
    const show=cat==='All'||t.category===cat;
    return <article key={t.key} className="sv-tcard" hidden={!show}>
     <div className="sv-tcard-shot">
      {browserBar}
      {MOCKS[t.key.toLowerCase()]?<ThemeMock themeKey={t.key}/>
       :t.img?<img src={t.img} alt="" width={1200} height={800} loading="lazy" decoding="async"/>
       :<div aria-hidden="true" style={{minHeight:180,display:'flex',alignItems:'center',justifyContent:'center',fontWeight:800,background:'#f1f5f9'}}>{t.name}</div>}
      <button type="button" className="sv-tcard-open" data-theme-open={t.key}
       aria-label={`Preview the ${label(t)} theme (sample preview)`}
       onClick={e=>openPreview(t,e.currentTarget)}>
       <span className="sv-tcard-hover" aria-hidden="true">Preview</span>
      </button>
     </div>
     <div className="sv-tcard-body">
      <div className="sv-tcard-head">
       <h3><span className="sv-tcard-dot" style={{background:t.accent}} aria-hidden="true"/>{t.name}</h3>
       <span className="sv-tcard-preview-chip" aria-hidden="true">Preview ↑</span>
      </div>
      <p className="sv-tcard-desc">{t.desc}</p>
      <div className="sv-tcard-actions">
       <Link className="sv-btn" href={useHref(t)}>{user?`Use ${label(t)}`:`Start with ${label(t)}`}</Link>
      </div>
     </div>
    </article>;})}
  </div>

  {open&&<div className="sv-tmodal-backdrop" onMouseDown={e=>{
     if(e.target===e.currentTarget)close();}}>
   <div className="sv-tmodal" role="dialog" aria-modal="true"
    aria-labelledby="sv-tmodal-title" aria-describedby="sv-tmodal-sample"
    ref={dialogRef}>
    <div className="sv-tmodal-head">
     <div>
      <h3 id="sv-tmodal-title">{open.name}</h3>
      <p>{[open.style,open.category].filter(Boolean).join(' · ')}</p>
      <p id="sv-tmodal-sample" className="sv-tmodal-sample">
       Sample preview — not a live store.</p>
     </div>
     <div className="sv-tmodal-tools">
      <div className="sv-tdevice" role="group" aria-label="Preview device">
       <button type="button" aria-pressed={device==='desktop'}
        className={device==='desktop'?'on':''}
        onClick={()=>setDevice('desktop')}>Desktop</button>
       <button type="button" aria-pressed={device==='mobile'}
        className={device==='mobile'?'on':''}
        onClick={()=>setDevice('mobile')}>Mobile</button>
      </div>
      <button type="button" className="sv-tmodal-x" data-autofocus
       aria-label="Close preview" onClick={close}>✕</button>
     </div>
    </div>
    <div className={`sv-tmodal-stage ${device}`}>
     <div className="sv-tmodal-frame">
      {browserBar}
      <div className="sv-tmodal-scroll" ref={scrollRef} tabIndex={0}
       aria-label={`${open.name} sample preview, scrollable. Not a live store.`}>
       {MOCKS[open.key.toLowerCase()]?<ThemeMock key={open.key+device} themeKey={open.key} full/>
        :open.img?<img src={open.img} alt="" width={1200} height={800} decoding="async"/>
        :<div aria-hidden="true" style={{minHeight:240,display:'flex',alignItems:'center',justifyContent:'center',fontWeight:800,background:'#f1f5f9'}}>{open.name}</div>}
      </div>
     </div>
    </div>
    <div className="sv-tmodal-foot">
     <button type="button" className="sv-btn ghost" onClick={()=>step(-1)}
      aria-label="Previous theme">← Prev</button>
     <Link className="sv-btn" href={useHref(open)}>{user?`Use ${label(open)}`:`Start with ${label(open)}`}</Link>
     <button type="button" className="sv-btn ghost" onClick={()=>step(1)}
      aria-label="Next theme">Next →</button>
    </div>
   </div>
  </div>}
 </div>;
}
