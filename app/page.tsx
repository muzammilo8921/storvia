import Link from 'next/link';
import './home.css';
import './hero-polish.css';
import './features-polish.css';
import './home-mobile.css';
import './tilt-cards.css';
import './scroll-spy.css';
import './theme-store.css';
import './next147-zohaib.css';
import {Icon} from '@/components/ui';
import {FaqSection} from '@/components/faq-section';
import {HomeApps,HomeCta,HomeFx,HomeNav} from '@/components/home-client';
import {ThemeStore} from '@/components/theme-store';
import {HomeFooter} from '@/components/home-footer';
import {MarqueeStrip} from '@/components/marquee-strip';
import {Hero3D} from '@/components/hero-3d';
import {DawnScroll} from '@/components/dawn-scroll';
import {PLAN_PRICES} from '@/lib/billing';
import {THEME_PRESETS,THEME_CATEGORIES} from '@/lib/themes';
import {APP_CATALOG} from '@/lib/apps';
import {SECTION_TYPES} from '@/lib/sections';
import {STORE_CATEGORY_OPTIONS} from '@/lib/store-categories';
import {JsonLd} from '@/components/json-ld';
import {platformJsonLd} from '@/lib/seo';
// ISR, not force-dynamic: first paint must not wait on auth/DB.
// Signed-in state is not needed to render marketing copy.
export const revalidate=3600;

// dec27-next16 (Zohaib recheck): marquee names come from the real
// category catalogue — the stat says 38, so all 38 scroll (was 10
// hand-typed, incl. Jewellery/Gifts/Handmade which are not categories).
const cats=STORE_CATEGORY_OPTIONS.map(c=>c.key);
const sprite=(i:number,cols:number)=>({backgroundPosition:`${(i%cols)*(100/(cols-1))}% ${Math.floor(i/cols)*100}%`});

// Six features, one line each. No chip lists restating the same words.
const FEATURES:[string,string][]=[
 ['Products','Variants, stock, collections, search.'],
 ['Orders','COD checkout, tracking, fulfilment.'],
 ['Themes','Colours, fonts, sections. Live preview.'],
 ['Discounts','Codes, gift cards, offers.'],
 ['Analytics','Sales, orders, top products.'],
 ['WhatsApp','Chat button on your storefront.'],
];
const STEPS:[string,number,number,string,string][]=[
 ['/home-16.webp',1280,800,'Name','Pick your store name, link and category.'],
 ['/home-15.webp',1600,900,'Theme','Choose a theme, add products, preview live.'],
 ['/home-2.webp',1600,900,'Live','Share your link and take COD orders.'],
];
// Identical on both plans (Muzammil decision): same list, same limits.
// Growth is recommended only because it costs less; Pro stays listed.
const INCLUDED=['All themes & apps','COD + your payment provider','Discounts & newsletter','Staff accounts'];

export default function Home(){
 // Signed-in CTAs resolve client-side (useSignedIn) — no hardcoded
 // guest state, and first paint still waits on no auth/DB (ISR).
 const plans=(['growth','pro'] as const).map(slug=>({slug,
   name:slug==='growth'?'Growth':'Pro',
   price:PLAN_PRICES[slug].amountMinor/100,
   items:INCLUDED,hot:slug==='growth'}));
 // Theme descriptions on the homepage: exactly one trailing period,
 // whether the lib copy ends with one or not (was ".." when it did).
 const themes=THEME_PRESETS.map(t=>({key:t.key,name:t.name,
  desc:`${t.desc.trim().replace(/\.+$/,'')}.`,
  category:t.category,style:t.style,
  img:`/themes/preview-${t.key}.webp`,accent:t.theme.accent}));
 return <div className="sv-home" id="top">
  <JsonLd data={platformJsonLd(plans.map(p=>({name:p.name,price:p.price})))}/>
  <DawnScroll/><HomeFx/><HomeNav user={false} hideCta/>
  <main>

  {/* 1 HERO */}
  <section className="sv-hero"><div className="sv-wrap">
   <h1>Open your store.<br/>Own your <span className="accent">future.</span></h1>
   <p className="sv-hero-sub">Storefront, COD checkout, discounts and email — everything to sell, in one place.</p>
   <div className="sv-ctas">
    <HomeCta/>
    <a className="sv-btn ghost" href="#themes">See themes</a>
   </div>

   <Hero3D/>
   <div className="sv-hero-visual">
    <div className="sv-float sv-f1" aria-hidden="true">✓ Order placed<small>Cash on delivery</small></div>
    <div className="sv-float sv-f2" aria-hidden="true">↗ Sales + orders<small>One dashboard</small></div>
    <div className="sv-dash" data-tilt role="img" aria-label="Illustrative preview of a Storvia store dashboard with example numbers">
     <div className="sv-dash-bar"><i style={{background:'#fca5a5'}}/><i style={{background:'#fde68a'}}/><i style={{background:'#a3e635'}}/>
      <span className="url">Preview · example data</span></div>
     <div className="sv-dash-body">
      <aside className="sv-side" aria-hidden="true">
       <span className="sv-logo"><img src="/logo-96.webp" alt="" width={34} height={34} decoding="async"/>Storvia</span>
       {[['chart','Home',1],['box','Products',0],['cart','Orders',0],
         ['palette','Themes',0],['gear','Settings',0]]
        .map(([icon,label,on]:any)=><span key={label} className={on?'on':''}><Icon name={icon} size={18}/><em>{label}</em></span>)}
      </aside>
      <div className="sv-main">
       <div className="sv-main-head"><div><b>Your store today</b></div></div>
       <div className="sv-kpis">
        <div className="sv-kpi"><small>Sales</small><b>Rs 84,250</b><span>↗ 12% vs last month</span></div>
        <div className="sv-kpi"><small>Orders</small><b>128</b><span>COD + online</span></div>
        <div className="sv-kpi"><small>Visitors</small><b>3,412</b><span>↗ 8% vs last month</span></div>
       </div>
       <div className="sv-chart" aria-hidden="true">
        <svg viewBox="0 0 640 190" fill="none">
         <defs><linearGradient id="svfill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#a3e635" stopOpacity=".45"/><stop offset="1" stopColor="#a3e635" stopOpacity="0"/>
         </linearGradient></defs>
         {[40,85,130,175].map(y=><line key={y} x1="0" x2="640" y1={y} y2={y} stroke="rgba(120,110,60,.14)"/>)}
         <path d="M0 160 C90 150 130 105 210 112 C290 119 320 70 410 76 C500 82 540 34 640 26 L640 190 L0 190Z" fill="url(#svfill)"/>
         <path className="line" d="M0 160 C90 150 130 105 210 112 C290 119 320 70 410 76 C500 82 540 34 640 26"
          stroke="#65a30d" strokeWidth="4" strokeLinecap="round"/>
         <circle cx="410" cy="76" r="7" fill="#fff" stroke="#c9a227" strokeWidth="4"/>
         <circle cx="640" cy="26" r="7" fill="#a3e635" stroke="#fff" strokeWidth="3"/>
        </svg>
       </div>
       <div className="sv-orders" aria-hidden="true">
        {[['/themes/elegant.webp','New order · Lahore','Rs 4,999'],['/themes/fresh.webp','New order · Karachi','Rs 2,450']]
         .map(([img,label,amt])=><div className="sv-order" key={label}><img src={img} alt="" width={1280} height={720} loading="lazy" decoding="async"/>
          <span><b>{label}</b><small>Cash on delivery</small></span><span className="tag">COD</span><span className="amt">{amt}</span></div>)}
       </div>
      </div>
     </div>
    </div>
   </div>
  </div></section>

  {/* 2 PROOF (honest counts, from real catalogs) */}
  <section className="sv-proof" aria-label="Made for every seller"><div className="sv-wrap">
   <MarqueeStrip cats={cats}/>
   {/* No data-reveal on the counts (same as Features/Pricing): the
       reveal gate (opacity:0 + 1.05s) left a blank gap on fast scroll /
       screenshot, so the FEATURES eyebrow below read as stray text
       after counts only a text extraction could see. */}
   <ul className="sv-stats">
    {[[THEME_PRESETS.length,'Themes'],[SECTION_TYPES.length,'Theme sections'],[APP_CATALOG.length,'Apps'],[STORE_CATEGORY_OPTIONS.length,'Store categories']]
     .map(([n,label])=><li className="sv-stat" key={label as string}>
      <b>{n as number}</b> <span>{label}</span></li>)}
   </ul>
  </div></section>

  {/* 3 FEATURES (6) — no data-reveal here: reveal starts opacity:0
      until IntersectionObserver fires, so an anchor jump / screenshot
      taken before the 0.9s transition showed a blank section (jan FAIL).
      Heading + cards are always visible; tilt hover stays. */}
  <section id="features" aria-labelledby="features-title"><div className="sv-wrap">
   <div className="sv-center">
    <h2 id="features-title"><span className="sv-eyebrow"><i aria-hidden="true"/>Features</span><span className="sv-h">Everything, <em>built in</em></span></h2>
    {/* Count truth in SSR/first paint (jan gate: fetched text had the
        6 cards but no count). Index entries, not verified controls:
        25 categories x 40 = 1,000 (800 seller + 200 owner). */}
    <p className="sv-sub">Feature index: 1,000 entries — 25 categories × 40. 800 in your seller panel, 200 owner-only. Each opens its real page.</p>
   </div>
   <div className="sv-grid sv-g3">
    {FEATURES.map(([title,text],i)=><article className="sv-card" key={title} data-tilt>
     <div className="sv-ico" style={sprite(i,4)} aria-hidden="true"/>
     <h3>{title}</h3><p>{text}</p></article>)}
   </div>
  </div></section>

  {/* 4 THEMES — cards/preview owned by slice 7 (theme-store.css) */}
  <section id="themes"><div className="sv-wrap">
   <div className="sv-center">
    <h2><span className="sv-eyebrow"><i aria-hidden="true"/>Themes</span><span className="sv-h">A look for <em>every brand</em></span></h2>
    <p className="sv-sub">Preview one, then make it yours.</p>
   </div>
   <ThemeStore themes={themes} categories={THEME_CATEGORIES} user={false}/>
  </div></section>

  {/* 5 APPS — real catalog, search/filter, one-line cards */}
  <section id="apps" aria-labelledby="apps-title"><div className="sv-wrap">
   {/* No data-reveal (same as Features/Pricing): the reveal gate
       left Apps/How/Final blank on anchor jumps + fast scroll. */}
   <div className="sv-center">
    <h2 id="apps-title"><span className="sv-eyebrow"><i aria-hidden="true"/>Apps</span><span className="sv-h">Apps, <em>included</em></span></h2>
    <p className="sv-sub">Included in every plan. Turn on in your panel.</p>
   </div>
   <HomeApps apps={APP_CATALOG.map(a=>({key:a.key,name:a.name,icon:a.icon,
    category:a.category,
    desc:({
     reviews:'Star ratings on product pages.',
     wishlist:'Save favourite products for later.',
     loyalty:'Points on every order.',
     abandoned:'Recover checkout by email.',
     freeshipping:'Free-shipping goal bar.',
     recently:'Products viewed recently.',
     countdown:'Sale countdown banner.',
     whatsapp:'WhatsApp chat on your store.',
     backinstock:'Notify me when back in stock.',
     quickbuy:'Sticky add-to-cart bar.',
    } as Record<string,string>)[a.key]??`${a.desc.split('.')[0].trim()}.`}))}/>
  </div></section>

  {/* 6 HOW (3 steps, no repeat CTA) */}
  <section id="how" aria-labelledby="how-title"><div className="sv-wrap">
   <div className="sv-center">
    <h2 id="how-title"><span className="sv-eyebrow"><i aria-hidden="true"/>How</span><span className="sv-h">Live in <em>three steps</em></span></h2>
   </div>
   <ol className="sv-steps">
    {STEPS.map(([img,w,h,title,text],i)=><li className="sv-card sv-step" key={title} data-tilt>
     <img src={img} width={w} height={h} alt="" loading="lazy" decoding="async"/>
     <div className="in2"><span className="sv-num" aria-hidden="true">{i+1}</span>
      <h3>{title}</h3><p>{text}</p></div></li>)}
   </ol>
  </div></section>

  {/* 7 PRICING — identical plans, stated once, no compare-table repeat.
      No data-reveal here (same as Features): /pricing redirects to
      /#pricing, and the reveal gate (opacity:0 until IntersectionObserver
      + 1.05s transition) made the anchor landing / screenshot read as a
      blank pricing section (recheck FAIL). Prices are always visible. */}
  <section id="pricing"><div className="sv-wrap">
   <div className="sv-center">
    <h2><span className="sv-eyebrow"><i aria-hidden="true"/>Pricing</span><span className="sv-h">Simple <em>pricing</em></span></h2>
    {/* Prices in the sub too: text extraction dropped the plan cards
        (jan gate), so the fetched/SSR text must carry both prices +
        identical-features truth outside the cards as well. */}
    <p className="sv-sub">Growth Rs 1,499/month · Pro Rs 3,499/month — identical features, Growth simply costs less. Free first month, no card.</p>
   </div>
   <p className="sv-plan-included">{plans[0].items.join(' · ')}</p>
   <div className="sv-plans sv-plans2">
    {plans.map((p,i)=><article key={p.slug} data-tilt
      className={`sv-plan${p.hot?' hot':''}`}>
     {p.hot&&<span className="sv-pop">Recommended</span>}
     <h3>{p.name}</h3>
     <div className="sv-price">Rs {p.price.toLocaleString('en-PK')}<small>/month</small></div>
     <HomeCta plan={p.slug} className="sv-plan-link"
      label={`Start free with ${p.name}`}/>
    </article>)}
   </div>
   <p className="sv-plan-terms">After the free month, pay in Settings → Billing — plan payment from Pakistan is not confirmed yet. Cancel anytime; your store stays live to period end.</p>
  </div></section>

  {/* 8 FAQ (4, compact: no search/pills on homepage) */}
  <FaqSection limit={4} showSearch={false} heading="Questions, answered"/>

  {/* 9 FINAL */}
  <section aria-labelledby="sv-final-title"><div className="sv-wrap">
   <div className="sv-final">
    <h2 id="sv-final-title">Your store is <em>waiting</em></h2>
    <p className="sv-sub">Free for 1 month. No card needed.</p>
    <div className="sv-ctas">
     <HomeCta/>
    </div>
   </div>
  </div></section>

  </main>
  <HomeFooter user={false}/>
 </div>;
}
