import Link from 'next/link';
import './home.css';
import './hero-polish.css';
import './features-polish.css';
import './home-mobile.css';
import './tilt-cards.css';
import './scroll-spy.css';
import './theme-store.css';
import {Icon} from '@/components/ui';
import dynamic from 'next/dynamic';
// Below-fold islands: code-split out of the first-load bundle; SSR HTML
// still renders, so no layout shift or SEO loss.
const NewsletterForm=dynamic(()=>import('@/components/newsletter-form').then(m=>m.NewsletterForm));
const FaqSection=dynamic(()=>import('@/components/faq-section').then(m=>m.FaqSection));
import {HomeFx,HomeNav} from '@/components/home-client';
import {ThemeStore} from '@/components/theme-store';
import {PricingGlass} from '@/components/pricing-glass';
import {HomeFooter} from '@/components/home-footer';
import {MarqueeStrip} from '@/components/marquee-strip';
import {HowItWorks} from '@/components/how-it-works';
import {FinalCta} from '@/components/final-cta';
import {HomeFeatures} from '@/components/home-features';
import {PLAN_PRICES} from '@/lib/billing';
import {getActivePlans,planFeatures} from '@/lib/plans';
import {THEME_PRESETS,THEME_CATEGORIES} from '@/lib/themes';
import {APP_CATALOG} from '@/lib/apps';
import {SECTION_TYPES} from '@/lib/sections';
import {JsonLd} from '@/components/json-ld';
import {platformJsonLd} from '@/lib/seo';
// ISR, not force-dynamic: first paint must not wait on auth/DB (jan batch 12).
// Plans refresh hourly; signed-in state is not needed to render marketing copy.
export const revalidate=3600;

const cats=['Clothing','Beauty','Electronics','Food','Home','Sports','Jewellery','Shoes','Gifts','Handmade'];
const sprite=(i:number,cols:number)=>({backgroundPosition:`${(i%cols)*(100/(cols-1))}% ${Math.floor(i/cols)*100}%`});
const d=(ms:number)=>({'--d':`${ms}ms`} as React.CSSProperties);

// Paid plans only (free = 1-month trial). Prices: lib/billing.ts PLAN_PRICES.
export default async function Home(){
 const user=false;const dbPlans=await getActivePlans();
 const INCLUDED=['Everything included','All themes & apps','COD + online payments','Discounts & newsletter','Staff accounts'];
 const clean=(x:string)=>x.replace(/\s*\(live\)/gi,'').replace(/^basic theme$/i,'All themes').trim();
 // Server price map wins for growth/pro so cards always show Rs 1,499 / 3,499.
 // Exactly two public plans, always: Growth Rs 1,499 / Pro Rs 3,499,
 // everything included. Extra/free DB plan rows never reach the homepage,
 // pricing cards or JSON-LD offers; a missing row falls back to PLAN_PRICES.
 // All features on all plans: both cards list the SAME items (union of any
 // plan-row features), so the compare table never shows a feature as
 // missing from one plan. Catalogue taglines ("Everything included. …")
 // are not features and never become bullets.
 const items=[...new Set([...INCLUDED,...dbPlans.flatMap((p:any)=>
  planFeatures(p.features).map(clean).filter(x=>x&&!/^everything included\b/i.test(x)))])];
 const plans=(['growth','pro'] as const).map(slug=>({slug,
   name:slug==='growth'?'Growth':'Pro',
   price:PLAN_PRICES[slug].amountMinor/100,
   items,hot:slug==='growth'}));
 const themes=THEME_PRESETS.map(t=>({key:t.key,name:t.name,desc:t.desc,
  category:t.category,style:t.style,
  img:`/themes/preview-${t.key}.webp`,accent:t.theme.accent}));
 const cta=user?'/dashboard':'/signup';
 return <div className="sv-home" id="top">
  {/* Scroll reveal is progressive enhancement: content is visible by
      default; HomeFx adds .sv-anim only when JS + motion are available. */}
  <JsonLd data={platformJsonLd(plans.map(p=>({name:p.name,price:p.price})))}/>
  <HomeFx/><HomeNav user={!!user}/>

  {/* HERO */}
  <section className="sv-hero"><div className="sv-wrap">
   <span className="sv-eyebrow"><i aria-hidden="true"/>Your store. Your rules.</span>
   <h1>Open your store.<br/>Own your <span className="accent">future.</span></h1>
   <p className="sv-hero-sub">A beautiful storefront, COD checkout, discounts and email marketing —
    everything you need to sell, in one place.</p>
   <div className="sv-ctas">
    <Link className="sv-btn" href={cta}>{user?'Open dashboard':'Start free month'} <span aria-hidden="true">→</span></Link>
    <a className="sv-btn ghost" href="#features">Explore</a>
   </div>
   <ul className="sv-chips" aria-label="Included"><li>Free first month</li><li>COD</li><li>Themes</li><li>Analytics</li></ul>

   <div className="sv-hero-visual">
    <div className="sv-float sv-f1" aria-hidden="true">✓ Order placed<small>Cash on delivery</small></div>
    <div className="sv-float sv-f2" aria-hidden="true">↗ Sales growing<small>Live analytics</small></div>
    <div className="sv-dash" data-tilt role="img" aria-label="Preview of a Storvia store dashboard">
     <div className="sv-dash-bar"><i style={{background:'#fca5a5'}}/><i style={{background:'#fde68a'}}/><i style={{background:'#a3e635'}}/>
      <span className="url">storvia-tawny.vercel.app/s/your-store</span><span className="sv-demo-tag">Preview</span></div>
     <div className="sv-dash-body">
      <aside className="sv-side" aria-hidden="true">
       <span className="sv-logo"><img src="/logo-96.webp" alt="" width={34} height={34} decoding="async"/>Storvia</span>
       {[['chart','Home',1],['box','Products',0],['cart','Orders',0],['users','Customers',0],
         ['palette','Themes',0],['layers','Apps',0],['tag','Discounts',0],['gear','Settings',0]]
        .map(([icon,label,on]:any)=><span key={label} className={on?'on':''}><Icon name={icon} size={18}/>{label}</span>)}
      </aside>
      <div className="sv-main">
       <div className="sv-main-head"><div><b>Good morning, seller</b><small>Your store at a glance</small></div>
        <span className="sv-live"><i aria-hidden="true"/>Preview</span></div>
       <div className="sv-kpis">
        <div className="sv-kpi"><small>Sales</small><b>Live</b><span>↗ Sales chart</span></div>
        <div className="sv-kpi"><small>Orders</small><b>COD</b><span>↗ Ready</span></div>
        <div className="sv-kpi"><small>Visitors</small><b>Growing</b><span>↗ Analytics</span></div>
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

  {/* PROOF + COUNTERS (honest, from real catalogs) */}
  <section className="sv-proof" aria-label="Made for every seller"><div className="sv-wrap">
   <MarqueeStrip cats={cats}/>
   <div className="sv-stats" style={{marginTop:34}}>
    {[[THEME_PRESETS.length,'Themes'],[SECTION_TYPES.length,'Sections'],[APP_CATALOG.length,'Apps'],[plans.length,'Plans']]
     .map(([n,label],i)=><div className="sv-stat" key={label as string} data-reveal style={d(i*110)}>
      <b>{n as number}</b><span>{label}</span></div>)}
   </div>
  </div></section>

  {/* FEATURES */}
  <HomeFeatures/>

  {/* HOW IT WORKS */}
  <HowItWorks cta={cta} user={!!user}/>

  {/* THEMES */}
  {/* Theme store: server-rendered cards, no reveal gate — visible in
      first HTML, filter/preview are progressive enhancement. */}
  <section id="themes"><div className="sv-wrap">
   <div className="sv-center">
    <span className="sv-eyebrow"><i aria-hidden="true"/>Themes</span>
    <h2>A look for <em>every brand</em></h2>
    <p className="sv-sub">All {THEME_PRESETS.length} themes, included. Preview one, then make it yours.</p>
   </div>
   <ThemeStore themes={themes} categories={THEME_CATEGORIES} user={!!user}/>
  </div></section>

  {/* APPS */}
  <section id="apps"><div className="sv-wrap">
   <div className="sv-center" data-reveal>
    <span className="sv-eyebrow"><i aria-hidden="true"/>Apps</span>
    <h2>Grow with <em>apps</em></h2>
    <p className="sv-sub">Reviews, wishlist, WhatsApp chat and more — one tap to connect, no code.</p>
   </div>
   <div className="sv-apps">
    {APP_CATALOG.map((a,i)=><article className="sv-app" key={a.key} data-reveal data-tilt style={d((i%5)*90)}>
     <div className="tile" style={sprite(i,5)} aria-hidden="true"/>
     <h3>{a.name}</h3><p>{a.desc}</p><small>{a.category}</small></article>)}
   </div>
  </div></section>

  {/* DASHBOARD / ANALYTICS */}
  <section id="dashboard"><div className="sv-wrap sv-split">
   <div data-reveal>
    <span className="sv-eyebrow"><i aria-hidden="true"/>Dashboard</span>
    <h2>Know your <em>numbers</em></h2>
    <p className="sv-sub">Sales, orders, top products and customers — clear at a glance, detailed when you dig in.</p>
    <ul className="sv-checks">
     <li><i aria-hidden="true">✓</i><span><b>Live sales chart</b> — see today move, as it happens.</span></li>
     <li><i aria-hidden="true">✓</i><span><b>Order tracking</b> — COD status from placed to delivered.</span></li>
     <li><i aria-hidden="true">✓</i><span><b>Pixels connected</b> — Meta and TikTok, ready for ads.</span></li>
     <li><i aria-hidden="true">✓</i><span><b>Staff roles</b> — your team helps, you stay in control.</span></li>
    </ul>
    <Link className="sv-btn" href={cta}>{user?'Open dashboard':'Start free month'} <span aria-hidden="true">→</span></Link>
   </div>
   <img className="ph" src="/home-17.webp" alt="Storvia analytics preview in frosted glass" width={1600} height={900} loading="lazy" decoding="async" data-reveal data-tilt/>
  </div></section>

  {/* SELL / TRUST GALLERY */}
  <section id="sell"><div className="sv-wrap">
   <div className="sv-center" data-reveal>
    <span className="sv-eyebrow"><i aria-hidden="true"/>Selling</span>
    <h2>Made for how <em>Pakistan shops</em></h2>
    <p className="sv-sub">Cash on delivery, doorstep trust, and a storefront that feels like yours.</p>
   </div>
   <div className="sv-gallery">
    {[['/home-47.webp',1600,914,'Beautiful products','Cards that make every item shine.'],
      ['/home-49.webp',1200,900,'Cash on delivery','Customers pay at their door.'],
      ['/home-50.webp',1280,800,'Easy shipping','Zones, fees and fulfilment built in.']]
     .map(([img,w,h,title,text]:any,i)=><figure key={title} data-reveal data-tilt style={d(i*130)}>
      <img src={img} alt="" width={w} height={h} loading="lazy" decoding="async"/>
      <figcaption><b>{title}</b><span>{text}</span></figcaption></figure>)}
   </div>
   <div className="sv-grid sv-g3">
    {[['/home-51.webp',880,880,'Secure by design','Safe login with email code.'],
      ['/home-46.webp',1440,960,'Every category','Clothing to handmade — sections for how you sell.'],
      ['/home-45.webp',1600,686,'Your own link','storvia-tawny.vercel.app/s/your-store-name — your own link to share everywhere (example).']]
     .map(([img,w,h,title,text]:any,i)=><article className="sv-card" key={title} data-reveal data-tilt style={d(i*110)}>
      <img src={img} alt="" width={w} height={h} loading="lazy" decoding="async" style={{width:'100%',height:170,objectFit:'cover',borderRadius:20,marginBottom:20}}/>
      <h3>{title}</h3><p>{text}</p></article>)}
   </div>
  </div></section>

  {/* No store showcase: test/demo stores must not be presented as real
      selling stores (jan P0). Re-add only with verified live sellers. */}

  {/* PRICING (live DB plans) */}
  <section id="pricing"><div className="sv-wrap">
   <div className="sv-center" data-reveal>
    <span className="sv-eyebrow"><i aria-hidden="true"/>Pricing</span>
    <h2>Simple <em>pricing</em></h2>
    <p className="sv-sub">Free for 1 month, everything included — one store and one free month per account; deleting and recreating doesn’t restart it. Then Growth Rs 1,499/month or Pro Rs 3,499/month, bought in Settings → Billing. Both plans include exactly the same features and limits — Growth is recommended because it costs less; Pro unlocks nothing extra. No free-forever plan.</p>
   </div>
   <PricingGlass plans={plans} user={!!user}/>
  </div></section>

  {/* WHY SELLERS SWITCH (no invented testimonials) */}
  <section id="stories"><div className="sv-wrap">
   <div className="sv-why" data-reveal>
    <img src="/home-23.webp" alt="" width={1280} height={720} loading="lazy" decoding="async"/>
    <div className="sv-why-in">
     <div className="sv-center">
      <span className="sv-eyebrow"><i aria-hidden="true"/>Why Storvia</span>
      <h2>Sellers switch for <em>calm</em></h2>
      <p className="sv-sub">Everything in one place — nothing to stitch together.</p>
     </div>
     <div className="sv-grid sv-g3">
      {[['COD first','Checkout built around cash on delivery, the way your customers already pay.','Orders'],
        ['Live preview','Change colors and sections and watch your store update instantly.','Themes'],
        ['No plugins','Discounts, gift cards and newsletter are already inside.','Built in']]
       .map(([title,text,tag],i)=><article className="sv-quote" key={title} data-reveal data-tilt style={d(i*130)}>
        <span className="tag">{tag}</span><p>{text}</p><footer>{title}</footer></article>)}
     </div>
     <p className="sv-center" style={{marginTop:36}}>
      <Link className="sv-btn" href={cta}>Start free month <span aria-hidden="true">→</span></Link></p>
    </div>
   </div>
  </div></section>

  <FaqSection limit={6} heading="Questions, answered" signedIn={!!user}/>

  {/* GUIDES */}
  <section id="guides" style={{paddingTop:0}}><div className="sv-wrap">
   <div className="sv-center" data-reveal>
    <span className="sv-eyebrow"><i aria-hidden="true"/>Learn</span>
    <h2>Guides for <em>builders</em></h2>
    <p className="sv-sub">Theme guide, developer docs and support.</p>
   </div>
   <div className="sv-grid sv-g3">
    {[['/blog','Build a theme','How Storvia themes work, step by step.'],
      ['/docs','Developer docs','Sections, apps and pixels for your store.'],
      ['/support','Support','FAQ, plus tickets for signed-in sellers.']]
     .map(([href,title,text],i)=><Link key={href} href={href} className="sv-card" data-reveal data-tilt style={d(i*110)}>
      <h3>{title} <span aria-hidden="true">→</span></h3><p>{text}</p></Link>)}
   </div>
  </div></section>

  {/* NEWSLETTER */}
  <section id="newsletter" style={{paddingTop:0}}><div className="sv-wrap">
   <div className="sv-news" data-reveal>
    <img src="/home-25.webp" alt="" width={1280} height={720} loading="lazy" decoding="async"/>
    <div className="sv-news-in">
     <span className="sv-eyebrow"><i aria-hidden="true"/>Newsletter</span>
     <h2>The Storvia letter</h2>
     <p className="sv-sub" style={{margin:'0 auto'}}>New features and selling tips. Once in a while, never spam.</p>
     <NewsletterForm/>
         </div>
   </div>
  </div></section>

  {/* FINAL CTA */}
  <FinalCta user={!!user}/>

  {/* FOOTER */}
  <HomeFooter user={!!user}/>

 </div>;
}
