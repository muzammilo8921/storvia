import Link from 'next/link';
import {ProductCard} from '@/components/product-card';
import {parseFeaturedSettings,resolveFeaturedList} from '@/lib/featured-collection';

// Storefront renderer for the `featured-collection` theme section.
// boundProducts: active products in the bound collection (live from DB).
// fallbackProducts: used only when no collection is bound yet.
// collection: the bound Collection row (for title/description/image fallback).
export function FeaturedCollectionSection({section,storeSlug,currency,accent,boundProducts,fallbackProducts,collection,style,wishlist,reviews}:{
 section:any;storeSlug:string;currency:string;accent?:string;
 boundProducts:any[];fallbackProducts:any[];collection?:any;style?:React.CSSProperties;wishlist?:boolean;reviews?:boolean;
}){
 const settings=parseFeaturedSettings(section.settings);
 const {slug,products,bound}=resolveFeaturedList({
  collectionSlug:section.collectionSlug,bound:boundProducts,fallback:fallbackProducts,settings});
 if(!products.length)return null; // bound-but-empty/missing collection hides; never shows unrelated products
 const genericTitle=!section.title||['Featured-collection','Featured collection','Featured','Collection'].includes(section.title);
 const title=genericTitle&&collection?.title?collection.title:(section.title||collection?.title||'Featured collection');
 const text=section.text||collection?.description||'';
 const viewAllHref=bound?`/s/${storeSlug}/collections/${encodeURIComponent(slug)}`:`/s/${storeSlug}/shop`;
 const gridStyle=settings.layout==='grid'
  ?{gridTemplateColumns:`repeat(auto-fit,minmax(min(100%,${Math.round(880/settings.columns)}px),1fr))`}
  :undefined;
 return <section style={style||{marginBottom:44}} aria-label={title}>
  {settings.showCollectionImage&&collection?.image&&
   <img src={collection.image} alt={collection.title||title} loading="lazy" decoding="async" fetchPriority="low"
    style={{display:'block',width:'100%',height:260,objectFit:'cover',objectPosition:'center',background:'#f3f4f6',borderRadius:'var(--sv-radius,18px)',marginBottom:20}}/>}
  <div className="row between" style={{alignItems:'flex-end'}}>
   <div><h2 style={{marginBottom:text?6:undefined}}>{title}</h2>{text&&<p className="muted">{text}</p>}</div>
   {settings.showViewAll&&<Link className="btn secondary" href={viewAllHref}>{settings.viewAllText}</Link>}
  </div>
  {settings.layout==='carousel'
   ?<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(240px,100%),1fr))',gap:20,paddingBottom:10,WebkitOverflowScrolling:'touch'}}>
     {products.map(p=><div key={p.id} style={{flex:`0 0 min(78vw,${Math.round(880/settings.columns)}px)`,scrollSnapAlign:'start'}}>
      <ProductCard slug={storeSlug} product={p} currency={currency} accent={accent} wishlist={wishlist} reviews={reviews}/></div>)}
    </div>
   :<div className="grid" style={gridStyle}>
     {products.map(p=><ProductCard key={p.id} slug={storeSlug} product={p} currency={currency} accent={accent} wishlist={wishlist} reviews={reviews}/>)}
    </div>}
 </section>;
}
