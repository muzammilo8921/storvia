
import Link from 'next/link';import {notFound} from 'next/navigation';
import './storefront-home.css';
import './full-themes.css';
import {FullThemeHome} from '@/components/full-theme-home';
import {getStore} from '@/lib/store';import {prisma} from '@/lib/prisma';
import {ProductCard} from '@/components/product-card';import {hasApp} from '@/lib/apps';import {RecentlyViewed} from '@/components/recently-viewed';import {FeaturedCollectionSection} from '@/components/featured-collection';import {CategoriesSection} from '@/components/categories-section';import {HeroSection} from '@/components/hero-section';import {NewsletterSection} from '@/components/newsletter-section';import {sanitizeHtml,scopeCss} from '@/lib/sanitize';import {applyStoreVars} from '@/lib/custom-theme';import {CountdownTimer} from '@/components/countdown-timer';import {setting,sectionLimit,sectionAlign,sectionPadding,sectionBg,safeSectionLink} from '@/lib/sections';
import {TestimonialsSection} from '@/components/testimonials-section';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const store=await getStore(storeSlug);if(!store)notFound();
 const t=store.themeObj;const currency=t.currency||store.settingsObj.currency||'Rs';
 const [products,collections]=await Promise.all([
  prisma.product.findMany({where:{storeId:store.id,status:'active'},orderBy:{createdAt:'desc'},take:24}),
  prisma.collection.findMany({where:{storeId:store.id},orderBy:{createdAt:'asc'},include:{_count:{select:{products:{where:{status:'active'}}}}}}),
 ]);
 const featured=products.filter(p=>p.featured);
 const boundSlugs=[...new Set(store.sectionsArr.filter((x:any)=>x.type==='featured-collection'&&x.collectionSlug).map((x:any)=>x.collectionSlug))];
 const boundProducts=boundSlugs.length?await prisma.product.findMany({where:{storeId:store.id,status:'active',collection:{slug:{in:boundSlugs as string[]}}},orderBy:{createdAt:'desc'},include:{collection:true}}):[];
 const covered=new Set(['hero','featured','collections','products','newsletter','banner','slideshow']);
 return <div className="sv-store-home">
  <FullThemeHome storeSlug={storeSlug} storeName={store.name} theme={t} products={products}
   collections={collections} currency={currency} wishlist={hasApp(store as any,'wishlist')}/>
  {store.sectionsArr.filter((s:any)=>s.enabled&&!covered.has(s.type)).map((s:any)=>{const wrap={marginBottom:44,textAlign:sectionAlign(s) as any,background:sectionBg(s)||undefined,color:/^#[0-9a-fA-F]{3,8}$/.test(setting(s,'textColor'))?setting(s,'textColor'):undefined,padding:sectionPadding(s)?`${sectionPadding(s)}px 20px`:undefined,borderRadius:sectionBg(s)?18:undefined};const btnText=setting(s,'buttonText');const btnLink=safeSectionLink(setting(s,'buttonLink'),`/s/${storeSlug}/shop`);
   if(s.type==='hero')return <HeroSection key={s.id} section={s} theme={t} storeSlug={storeSlug}/>;
   if(s.type==='featured')return <section key={s.id} style={wrap}><div className="row between"><div><h2>{s.title}</h2>{s.text&&<p className="muted">{s.text}</p>}</div>
     <Link className="btn secondary" href={`/s/${storeSlug}/shop`}>View all</Link></div>
     <div className="grid grid4">{(featured.length?featured:products).slice(0,sectionLimit(s,4)).map(p=><ProductCard key={p.id} slug={storeSlug} product={p} currency={currency} accent={t.accent} wishlist={hasApp(store as any,'wishlist')}/>)}</div></section>;
   if(s.type==='collections')return <CategoriesSection key={s.id} title={s.title} text={s.text} storeSlug={storeSlug} style={wrap} limit={sectionLimit(s,24)} collections={collections.map(c=>({id:c.id,title:c.title,slug:c.slug,description:c.description,image:c.image,count:c._count.products}))}/>;
   if(s.type==='products')return <section key={s.id} style={wrap}><div className="row between"><div><h2>{s.title}</h2><p className="muted">{s.text}</p></div>
     <Link className="btn secondary" href={`/s/${storeSlug}/shop`}>View all</Link></div>
     <div className="grid grid4">{products.slice(0,sectionLimit(s,8)).map(p=><ProductCard key={p.id} slug={storeSlug} product={p} currency={currency} accent={t.accent} wishlist={hasApp(store as any,'wishlist')}/>)}</div></section>;
   if(s.type==='newsletter')return <NewsletterSection key={s.id} storeSlug={storeSlug} title={s.title} text={s.text} settings={s.settings} accent={t.accent}/>;
   if(s.type==='custom'){const cls='sv-'+String(s.id).replace(/[^a-zA-Z0-9_-]/g,'');
     return <section key={s.id} className={`custom-section ${cls}`} style={wrap}>
      {s.css&&<style dangerouslySetInnerHTML={{__html:scopeCss(s.css,cls)}}/>}
      <div dangerouslySetInnerHTML={{__html:sanitizeHtml(applyStoreVars(s.html||'',{name:store.name,currency}))}}/></section>;}
   if(s.type==='banner'||s.type==='slideshow')return <HeroSection key={s.id} section={s} theme={t} storeSlug={storeSlug}/>;
   if(s.type==='featured-collection')return <FeaturedCollectionSection key={s.id} section={s} storeSlug={storeSlug}
     currency={currency} accent={t.accent} style={wrap} wishlist={hasApp(store as any,'wishlist')}
     boundProducts={boundProducts.filter((p:any)=>p.collection?.slug===s.collectionSlug)}
     fallbackProducts={featured.length?featured:products}
     collection={collections.find((c:any)=>c.slug===s.collectionSlug)}/>;
   if(s.type==='testimonials')return <div key={s.id} style={{...wrap,marginBottom:0}}><TestimonialsSection section={s} accent={t.accent}/>{btnText&&<div style={{textAlign:'center',marginBottom:44}}><Link className="btn" href={btnLink} style={{background:t.accent}}>{btnText}</Link></div>}</div>;
   if(s.type==='multicolumn'){const cols=String(s.text||'').split('\n').filter(Boolean);if(!cols.length)return null;
     return <section key={s.id} style={wrap}>{s.image&&<img src={s.image} alt="" loading="lazy" style={{width:'100%',maxHeight:320,objectFit:'cover',borderRadius:18,marginBottom:20}}/>}<h2 style={{textAlign:'center'}}>{s.title}</h2>
     <div className="grid grid3">{(cols.length?cols:[s.text]).map((c:string,i:number)=>{const[h,...rest]=c.split(' — ');
       return <div className="card" key={i} style={{textAlign:'center'}}>
       <h3>{h}</h3><p className="muted">{rest.join(' — ')}</p></div>})}</div>{btnText&&<div style={{textAlign:'center',marginTop:20}}><Link className="btn" href={btnLink} style={{background:t.accent}}>{btnText}</Link></div>}</section>;}
   if(s.type==='faq'){const rows=String(s.text||'').split('\n').filter(Boolean);if(!rows.length)return null;
     return <section key={s.id} className="card" style={wrap}><h2>{s.title}</h2>
     {rows.map((c:string,i:number)=>{const[q,...rest]=c.split(' — ');return <details key={i} style={{borderTop:'1px solid #f0eef7',padding:'14px 0'}}>
      <summary style={{fontWeight:700,cursor:'pointer'}}>{q}</summary><p className="muted">{rest.join(' — ')}</p></details>})}{btnText&&<div style={{marginTop:16}}><Link className="btn" href={btnLink} style={{background:t.accent}}>{btnText}</Link></div>}</section>;}
   if(s.type==='countdown')return <section key={s.id} className="card" style={{textAlign:'center',padding:44,marginBottom:44,background:t.primary,color:'#fff'}}>
     <h2>{s.title}</h2><p>{s.text||'Limited time offer — order today!'}</p><CountdownTimer endsAt={setting(s,'endsAt')} evergreen={!setting(s,'endsAt')} expiredText={setting(s,'expiredText','Offer ended')}/>
     <Link className="btn" href={btnLink} style={{background:t.accent}}>{btnText||'Shop the sale'}</Link></section>;
   if(s.type==='richtext'||s.type==='text')return <section key={s.id} style={{...wrap,textAlign:sectionAlign(s)==='left'?'center':sectionAlign(s),maxWidth:760,marginLeft:'auto',marginRight:'auto'}}>
     {s.image&&<img src={s.image} alt="" loading="lazy" style={{width:'100%',maxHeight:360,objectFit:'cover',borderRadius:18,marginBottom:20}}/>}<h2>{s.title}</h2><p className="muted" style={{lineHeight:1.8,whiteSpace:'pre-line'}}>{s.text}</p>{btnText&&<Link className="btn" href={btnLink} style={{background:t.accent}}>{btnText}</Link>}</section>;
   if(s.type==='logo-list'){const logos=String(s.text||'').split('\n').map((l:string)=>l.trim()).filter(Boolean).slice(0,12);
     if(!logos.length)return null;
     return <section key={s.id} style={{...wrap,textAlign:'center'}}>{s.title&&<h2>{s.title}</h2>}
      <div style={{display:'flex',flexWrap:'wrap',gap:18,justifyContent:'center',alignItems:'center',marginTop:18}}>
      {logos.map((l:string,i:number)=>{const[name,img]=l.split('|').map((x:string)=>x.trim());
        return img&&/^https:\/\//i.test(img)
         ?<img key={i} src={img} alt={name||'Logo'} loading="lazy" style={{height:44,maxWidth:160,objectFit:'contain',filter:'grayscale(1)',opacity:.75}}/>
         :<span key={i} style={{fontWeight:800,fontSize:20,letterSpacing:1,opacity:.55,textTransform:'uppercase'}}>{name}</span>})}
      </div>{btnText&&<div style={{marginTop:20}}><Link className="btn" href={btnLink} style={{background:t.accent}}>{btnText}</Link></div>}</section>;}
   return <section key={s.id} className="card" style={wrap}><h2>{s.title}</h2><p className="muted">{s.text}</p></section>;
  })}
  {hasApp(store as any,'recently')&&<RecentlyViewed slug={storeSlug} currency={currency} accent={t.accent} wishlist={hasApp(store as any,'wishlist')}/>}
 </div>
}
