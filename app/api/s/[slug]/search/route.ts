import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {searchProductsDetailed,searchExtras,suggestQuery,SEARCH_MAX_Q} from '@/lib/search';
import {clientIp} from '@/lib/rate-limit';
import {sharedRateLimited} from '@/lib/auth-guard';
import {jsonRoute} from '@/lib/api-error';
import {isStorefrontClosed,STOREFRONT_CLOSED_SELECT} from '@/lib/tenant'; // dec31-next112
import {isBuyable,minPurchasablePrice,priceRangeOf,headlineCompareAt} from '@/lib/catalog';
export const dynamic='force-dynamic';
/** Predictive storefront search: GET /api/s/<slug>/search?q=term
 * Returns top products (relevance-ranked), matching collections/pages/posts,
 * and a did-you-mean suggestion when nothing matches. Public, read-only. */
async function GETHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 const q=(new URL(req.url).searchParams.get('q')||'').trim().slice(0,SEARCH_MAX_Q);
 const store=await prisma.store.findUnique({where:{slug},select:{id:true,...STOREFRONT_CLOSED_SELECT}});
 // dec31-next112: closed/paused store catalog must not resolve here either.
 if(!store||isStorefrontClosed(store))return NextResponse.json({error:'Store not found'},{status:404});
 if(q.length<2)return NextResponse.json({q,products:[],collections:[],pages:[],posts:[],suggestion:null});
 if(await sharedRateLimited(null,'search:'+slug,clientIp(req.headers),120,60_000))return NextResponse.json({error:'Too many searches. Try again in a minute.'},{status:429,headers:{'Retry-After':'60'}});
 const [found,extras]=await Promise.all([searchProductsDetailed(store.id,q,{take:8}),searchExtras(store.id,q)]);
 const products=found.products;
 const suggestion=products.length===0?await suggestQuery(store.id,q):null;
 return NextResponse.json({q,suggestion,correctedQuery:found.correctedQuery,
  // dec27-next23: predictive price/stock = cheapest purchasable variant
  // + buyable truth (variant/backorder/digital/preorder), not base
  // price + product.stock (0 for variant-only = false "Stock khatam").
  // Strike only beside a single real price, never beside a range.
  products:products.map(p=>{const range=priceRangeOf(p);
   const pct=(p as any).preorderDepositPercent;
   const livePre=!!(p as any).preorderReleaseAt&&new Date((p as any).preorderReleaseAt)>new Date();
   return {id:p.id,title:p.title,price:minPurchasablePrice(p),priceRange:range,
    // dec28-next33: full price alone hid the advance/balance split.
    preorderAdvance:livePre&&pct!=null&&pct>=0&&pct<100? // dec29-next59 negative=full-now
    Math.round(minPurchasablePrice(p)*Math.min(100,Math.max(0,pct)))/100:null,
    compareAt:headlineCompareAt(p),image:p.image,stock:isBuyable(p)?99:0,
    collection:p.collection?.title||null}}),
  collections:extras.collections.map(c=>({slug:c.slug,title:c.title})),
  pages:extras.pages.map(p=>({slug:p.slug,title:p.title})),
  posts:extras.posts.map(p=>({slug:p.slug,title:p.title}))});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
