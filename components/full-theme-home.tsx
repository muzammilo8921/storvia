import Link from 'next/link';
import {ProductCard} from './product-card';
import {NewsletterSection} from './newsletter-section';
import {SafeImage} from './safe-image';

/**
 * Full professional theme home (Dec 22 2026 order): every one of the 6
 * themes renders the SAME complete full page — hero, marquee, categories,
 * featured products, banner, testimonials, newsletter — with its own look
 * via .theme-<preset> CSS (full-themes.css). Minimal text, full animation.
 * Seller custom/AI/extra sections render after this in the storefront page.
 */
const FALLBACK_CATS=[
 {title:'New in',image:'/products/classic-t-shirt.webp'},
 {title:'Best sellers',image:'/products/wireless-headphones.webp'},
 {title:'Home',image:'/products/ceramic-vase-set.webp'},
 {title:'Beauty',image:'/products/vitamin-c-serum.webp'},
];
const QUOTES=[
 {text:'Quality is excellent. Delivered fast.',name:'Ayesha · Lahore'},
 {text:'Exactly like the pictures. Loved it.',name:'Bilal · Karachi'},
 {text:'Cash on delivery made it easy.',name:'Fatima · Islamabad'},
];
export function FullThemeHome({storeSlug,storeName,theme,products,collections,currency,wishlist,preview}:{
 storeSlug:string;storeName:string;theme:any;products:any[];collections:any[];
 currency:string;wishlist?:boolean;preview?:boolean;
}){
 const preset=['minimal','bold','elegant','fresh','luxe','rose','zero','market','studio'].includes(theme?.preset)?theme.preset:'minimal';
 const heroImg=theme?.heroImage&&String(theme.heroImage).startsWith('/')?theme.heroImage:`/themes/${preset}.webp`;
 const featured=(products.filter((p:any)=>p.featured).length?products.filter((p:any)=>p.featured):products).slice(0,8);
 const cats=collections.length?collections.slice(0,4).map((c:any,i:number)=>({
   title:c.title,image:c.image||FALLBACK_CATS[i%4].image,href:`/s/${storeSlug}/collections/${c.slug}`,
  })):FALLBACK_CATS.map(c=>({...c,href:`/s/${storeSlug}/shop`}));
 const marquee=['Free delivery','Cash on delivery','Easy returns','New arrivals','Quality checked'];
 return <div className={`ft-home ft-${preset}`}>
  <section className="ft-hero ft-reveal">
   <SafeImage className="ft-hero-img" src={heroImg} fallback="/themes/minimal.webp" alt={storeName} loading="eager" decoding="async"/>
   <div className="ft-hero-shade" aria-hidden="true"/>
   <div className="ft-hero-copy">
    <p className="ft-kicker">{storeName}</p>
    <h1>{theme?.heroTitle||'Welcome to our store'}</h1>
    <p className="ft-sub">{theme?.heroText||'Quality products, honest prices.'}</p>
    <div className="ft-cta">
     <Link className="ft-btn" href={`/s/${storeSlug}/shop`}>Shop now</Link>
     <Link className="ft-btn ft-btn-ghost" href={`/s/${storeSlug}/shop`}>New arrivals</Link>
    </div>
   </div>
  </section>

  <div className="ft-marquee" aria-hidden="true"><div className="ft-marquee-track">
   {[0,1].map(n=><span key={n} className="ft-marquee-set">{marquee.map(m=><span key={m}>{m}<i>✦</i></span>)}</span>)}
  </div></div>

  <section className="ft-sec ft-reveal">
   <div className="ft-head"><h2>Shop by category</h2><Link href={`/s/${storeSlug}/shop`}>View all →</Link></div>
   <div className="ft-cats">
    {cats.map((c:any,i:number)=><Link key={i} className="ft-cat" href={c.href} style={{'--i':i} as any}>
     <SafeImage src={c.image} fallback={FALLBACK_CATS[i%4].image} alt={c.title} loading="lazy" decoding="async"/>
     <span>{c.title}</span></Link>)}
   </div>
  </section>

  <section className="ft-sec ft-reveal">
   <div className="ft-head"><h2>Featured</h2><Link href={`/s/${storeSlug}/shop`}>View all →</Link></div>
   {featured.length
    ?<div className="ft-grid">{featured.map((p:any,i:number)=>
      <div key={p.id} className="ft-cell" style={{'--i':i} as any}>
       <ProductCard slug={storeSlug} product={p} currency={currency} accent={theme?.accent} wishlist={wishlist} preview={preview}/>
      </div>)}</div>
    :<div className="ft-grid">{FALLBACK_CATS.concat(FALLBACK_CATS).map((c,i)=>
      <Link key={i} className="ft-cat ft-cat-tall" href={`/s/${storeSlug}/shop`} style={{'--i':i} as any}>
       <SafeImage src={c.image} fallback="/product-placeholder.webp" alt={c.title} loading="lazy" decoding="async"/>
       <span>{c.title}</span></Link>)}</div>}
  </section>

  <section className="ft-banner ft-reveal">
   <SafeImage className="ft-banner-img" src={`/themes/${preset}.webp`} fallback="/themes/minimal.webp" alt="" loading="lazy" decoding="async"/>
   <div className="ft-banner-copy"><p className="ft-kicker">New season</p><h2>Fresh picks, honest prices</h2>
    <Link className="ft-btn" href={`/s/${storeSlug}/shop`}>Explore</Link></div>
  </section>

  <section className="ft-sec ft-reveal">
   <div className="ft-head"><h2>Loved by customers</h2></div>
   <div className="ft-quotes">{QUOTES.map((q,i)=><figure key={i} className="ft-quote" style={{'--i':i} as any}>
    <div className="ft-stars" aria-label="5 stars">★★★★★</div>
    <blockquote>{q.text}</blockquote><figcaption>{q.name}</figcaption></figure>)}</div>
  </section>

  <section className="ft-news ft-reveal">
   {preview
    ?<div className="ft-news-inner"><h2>Get offers first</h2><p>One email a week. No spam.</p>
      <div className="ft-news-row"><input className="input" placeholder="Your email" readOnly aria-label="Email (preview)"/>
      <span className="ft-btn">Subscribe</span></div></div>
    :<NewsletterSection storeSlug={storeSlug} title="Get offers first" text="One email a week. No spam." accent={theme?.accent}/>}
  </section>
 </div>;
}
