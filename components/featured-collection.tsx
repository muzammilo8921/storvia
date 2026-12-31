import Link from 'next/link';
import {ProductCard} from '@/components/product-card';
import {parseFeaturedSettings,resolveFeaturedList} from '@/lib/featured-collection';
import {isPublicHttpUrl,isSafeInternalPath} from '@/lib/url-guard'; // dec30-next84

// Storefront renderer for the `featured-collection` theme section.
// boundProducts: active products in the bound collection (live from DB).
// fallbackProducts: used only when no collection is bound yet.
// collection: the bound Collection row (for title/description/image fallback).
export function FeaturedCollectionSection({section,storeSlug,currency,accent,boundProducts,fallbackProducts,collection,style,wishlist,reviews,preview}:{
 section:any;storeSlug:string;currency:string;accent?:string;
 boundProducts:any[];fallbackProducts:any[];collection?:any;style?:React.CSSProperties;wishlist?:boolean;reviews?:boolean;preview?:boolean;
}){
 // dec29-next75: corrupt section/collection (title object, javascript:
 // image) poora home gira deta / kharab photo dikhata tha.
 const sec=(section&&typeof section==='object'&&!Array.isArray(section))?section:{};
 const col=(collection&&typeof collection==='object'&&!Array.isArray(collection))?collection:undefined;
 const txt=(v:any)=>typeof v==='string'?v:'';
 const settings=parseFeaturedSettings(sec.settings);
 const sane=(arr:any)=>Array.isArray(arr)?arr.filter((p:any)=>p&&typeof p==='object'&&typeof p.id==='string'&&p.id):[];
 const {slug,products,bound}=resolveFeaturedList({
  collectionSlug:txt(sec.collectionSlug),bound:sane(boundProducts),fallback:sane(fallbackProducts),settings});
 if(!products.length)return null; // bound-but-empty/missing collection hides; never shows unrelated products
 const genericTitle=!txt(sec.title)||['Featured-collection','Featured collection','Featured','Collection'].includes(sec.title);
 const title=((genericTitle&&txt(col?.title))?txt(col?.title):(txt(sec.title)||txt(col?.title)||'Khaas collection')).slice(0,160); // dec30-next84: be-had lamba title/text
 const text=(txt(sec.text)||txt(col?.description)||'').slice(0,300);
 const colImage=(isSafeInternalPath(txt(col?.image).trim())||isPublicHttpUrl(txt(col?.image).trim()))?txt(col?.image).trim():''; // dec30-next84: /\\evil hero tracking pixel tha
 const encSlug=encodeURIComponent(typeof storeSlug==='string'?storeSlug:''); // dec30-next80 slug encode, wishlist/reviews 'false' heart/stars jhoot
 const viewAllHref=bound?`/s/${encSlug}/collections/${encodeURIComponent(slug)}`:`/s/${encSlug}/shop`;
 const gridStyle=settings.layout==='grid'
  ?{gridTemplateColumns:`repeat(auto-fit,minmax(min(100%,${Math.round(880/settings.columns)}px),1fr))`}
  :undefined;
 return <section style={style||{marginBottom:44}} aria-label={title}>
  {settings.showCollectionImage&&colImage&&
   <img src={colImage} alt={txt(col?.title)||title} loading="lazy" decoding="async" fetchPriority="low"
    style={{display:'block',width:'100%',height:260,objectFit:'cover',objectPosition:'center',background:'#f3f4f6',borderRadius:'var(--sv-radius,18px)',marginBottom:20}}/>}
  <div className="row between" style={{alignItems:'flex-end',flexWrap:'wrap',gap:12}}>
   <div style={{minWidth:0,flex:'1 1 220px'}}><h2 style={{marginBottom:text?6:undefined,overflowWrap:'anywhere'}}>{title}</h2>{text&&<p className="muted">{text}</p>}</div>
   {/* Customize preview: inert pill, like Featured/Product grid —
       a live link here was the one shopper control left in the
       section (next137 probe). */}
   {settings.showViewAll&&(preview
    ?<span className="btn secondary" style={{minHeight:52,flex:'none',alignItems:'center'}}>{settings.viewAllText.trim().toLowerCase()==='view all'?'Sab dekhein':settings.viewAllText}</span>
    :<Link className="btn secondary" style={{minHeight:52,flex:'none'}} href={viewAllHref}>{settings.viewAllText.trim().toLowerCase()==='view all'?'Sab dekhein':settings.viewAllText}</Link>)}
  </div>
  {/* Preview cards must not open the shopper Quick View (Add to
      cart / Buy now) over Customize: its trigger stops the tap
      reaching the section, so the seller could not select this
      section by its cards, unlike Featured/Product grid which
      already pass quickView={!preview} (next137 probe). */}
  {settings.layout==='carousel'
   ?<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(240px,100%),1fr))',gap:20,paddingBottom:10,WebkitOverflowScrolling:'touch'}}>
     {products.map(p=><div key={p.id} style={{minWidth:0}}>
      <ProductCard slug={storeSlug} product={p} currency={currency} accent={accent} wishlist={wishlist===true} reviews={reviews===true} quickView={!preview} preview={preview}/></div>)}
    </div>
   :<div className="grid" style={gridStyle}>
     {products.map(p=><ProductCard key={p.id} slug={storeSlug} product={p} currency={currency} accent={accent} wishlist={wishlist===true} reviews={reviews===true} quickView={!preview} preview={preview}/>)}
    </div>}
 </section>;
}
