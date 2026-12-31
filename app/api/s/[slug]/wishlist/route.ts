import {NextResponse} from 'next/server';
import {readJsonCapped} from '@/lib/capped-body';
import {z} from 'zod';
import {prisma} from '@/lib/prisma';
import {hasApp} from '@/lib/apps';
import {liveProductWhere} from '@/lib/products';
import {WISH_MAX} from '@/lib/wishlist';
import {jsonRoute} from '@/lib/api-error';
import {isStorefrontClosed,STOREFRONT_CLOSED_SELECT} from '@/lib/tenant'; // dec31-next112
import {sessionIsMember} from '@/lib/member-access';
import {sharedRateLimited} from '@/lib/auth-guard';import {clientIp} from '@/lib/rate-limit';
import {minPurchasablePrice,priceRangeOf,isBuyable,bundleCap,headlineCompareAt} from '@/lib/catalog';
import {attachBundleAvailability} from '@/lib/product-types-server';

// Fresh-data resolver for the Wishlist app (mirrors recently-viewed).
// The browser sends the product ids it saved; we return only live products
// in this store, with variants + rating, in the requested order. Replaces
// shipping the store's entire catalog to every wishlist visitor.
const bodySchema=z.object({ids:z.array(z.string().trim().min(1).max(64)).max(WISH_MAX)});

async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 if(await sharedRateLimited(null,'wishlist-resolve:'+slug,clientIp(req.headers),120,60_000))return NextResponse.json({error:'Too many requests. Try again in a minute.'},{status:429,headers:{'Retry-After':'60'}});
 const store=await prisma.store.findUnique({where:{slug},select:{id:true,apps:true,...STOREFRONT_CLOSED_SELECT}});
 if(!store)return NextResponse.json({error:'Store not found'},{status:404});
 if(isStorefrontClosed(store)||!hasApp(store,'wishlist')) // dec31-next112: closed/paused = disabled, history not pruned
  return NextResponse.json({products:[],disabled:true});
 const parsed=bodySchema.safeParse(await readJsonCapped(req,65536));
 if(!parsed.success)return NextResponse.json({error:'Invalid ids.'},{status:400});
 const ids=[...new Set(parsed.data.ids)];
 if(!ids.length)return NextResponse.json({products:[]});
 const rows=await prisma.product.findMany({
  where:{storeId:store.id,...liveProductWhere(),id:{in:ids}},
  // dec29-next48: inactive variants bhi parhein (sirf ginne ke liye) —
  // active-only query mein sab-inactive product no-variant ban kar
  // product.stock par buyable dikhta tha, checkout reject karta hai.
  // Product trackStock/backorder: no-variant backorder buyable hai.
  select:{id:true,title:true,price:true,compareAt:true,image:true,stock:true,kind:true,preorderReleaseAt:true,preorderDepositPercent:true,reviewsEnabled:true,memberOnly:true,requiresShipping:true,weightKg:true, // dec29-next56 product track/backorder select mein thay hi nahi — no-variant backorder sold out dikhta tha
   variants:{orderBy:{position:'asc'},
    select:{id:true,title:true,price:true,compareAt:true,stock:true,image:true,trackStock:true,backorder:true,requiresShipping:true,weightKg:true,active:true}}}});
 // Rating summary via DB aggregate, not every approved review row.
 const ratingRows=hasApp(store,'reviews')&&rows.length
  ?await prisma.review.groupBy({by:['productId'],
     where:{storeId:store.id,productId:{in:rows.map(r=>r.id)},status:'approved'},
     _count:{_all:true},_avg:{rating:true}}).catch(()=>[])
  :[];
 const ratingBy=new Map(ratingRows.map(r=>[r.productId,{count:r._count._all,avg:r._avg.rating||0}]));
 await attachBundleAvailability(store.id,rows as any[]);
 const visible=(rows as any[]).some(r=>r.memberOnly)&&!(await sessionIsMember(store.id))
  ?rows.filter((r:any)=>!r.memberOnly):rows;
 const byId=new Map(visible.map(r=>{
  const agg=(r as any).reviewsEnabled!==false?ratingBy.get(r.id):undefined;
  // dec27-next21: stock must mean buyable — any purchasable variant
  // (incl. backorder/untracked), digital/membership, or live preorder.
  // Product.stock alone is 0 for variant-only products, which showed
  // "Stock khatam" + disabled cart button for in-stock items.
  const variantBuyable=(v:any)=>v.stock>0||v.trackStock===false||(v.backorder==='allow'||v.backorder==='allow_notify');
  // dec28-next24: price = cheapest purchasable (base price promised a
  // sold-out size / nobody-pays price; total + price-drop lied with it).
  // Variant stock bucketed (<=5 exact, else 99) so the move-to-cart cap
  // is truthful without leaking exact inventory.
  const deadVariants=((r as any).variants||[]).length>0&&!((r as any).variants||[]).some((v:any)=>v.active!==false);
  const buyable=!deadVariants&&isBuyable(r); // dec29-next48
  // dec28-next26: virtual variants sell at stock 0 (bucket 99, else the
  // wishlist variant picker disabled every option of a buyable item);
  // compare-at strike only beside a purchasable/no-variant price.
  const virtual=['digital','membership'].includes(r.kind)
   ||(!!r.preorderReleaseAt&&new Date(r.preorderReleaseAt)>new Date());
  // dec28-next34: bundle cap from components (bucketed), not own stock.
  const bc=bundleCap(r);
  return [r.id,{id:r.id,title:r.title,price:minPurchasablePrice(r),priceRange:priceRangeOf(r),kind:r.kind,preorderReleaseAt:r.preorderReleaseAt,preorderDepositPercent:r.preorderDepositPercent,requiresShipping:r.requiresShipping,weightKg:r.weightKg,
   compareAt:buyable?headlineCompareAt(r):null,image:r.image,stock:!buyable?0:bc!==undefined?bc:virtual?99:((r as any).variants||[]).some((v:any)=>v.active!==false)?99:((r as any).trackStock===false||(r as any).backorder==='allow'||(r as any).backorder==='allow_notify'||r.stock>5)?99:Math.max(0,r.stock), // dec29-next56 no-variant stock 2 par cap 99 jhoot tha (variant bucket jaisa)
   variants:((r as any).variants||[]).filter((v:any)=>v.active!==false).map((v:any)=>({...v,stock:virtual?99:bc!==undefined?bc:!variantBuyable(v)?0:(v.trackStock===false||(v.backorder==='allow'||v.backorder==='allow_notify')||v.stock>5)?99:v.stock})),reviewCount:agg?.count||0,
   ratingAverage:agg?.count?Math.round(agg.avg*10)/10:0}];
 }));
 return NextResponse.json({products:ids.map(id=>byId.get(id)).filter(Boolean)});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
