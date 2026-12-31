import {NextResponse} from 'next/server';import {z} from 'zod';import {prisma} from '@/lib/prisma';
import {readJsonCapped} from '@/lib/capped-body';
import {clientIp} from '@/lib/rate-limit';import {sharedRateLimited} from '@/lib/auth-guard';
import {loyaltyEnabled,loyaltyConfig,awardReviewPoints} from '@/lib/loyalty';import {hasApp} from '@/lib/apps';
import {verifiedBuyerOrderId,publicReview,looksLikeSpam} from '@/lib/reviews'; // dec29-next70
import {jsonRoute} from '@/lib/api-error';import {isStorefrontClosed} from '@/lib/tenant'; // dec31-next112
import {getCustomerSession} from '@/lib/customer-account';
import {sessionIsMember} from '@/lib/member-access';
import {isProductLive} from '@/lib/products';
import {canonicalEmailIdentity,emailCandidateWhere,sameEmailIdentity} from '@/lib/email-identity';
import {findCandidate} from '@/lib/candidate-scan'; // dec29-next68
const S=z.object({productId:z.string().min(1),authorName:z.string().trim().min(2).max(80),
 authorEmail:z.string().trim().max(254).refine(v=>!v||z.string().email().safeParse(v).success).optional().default(''), // dec29-next51: UI email optional hai (sirf Verified badge) — khaali email par review 400 ho jata tha
 rating:z.number().int().min(1).max(5),title:z.string().trim().max(120).optional().default(''),
 body:z.string().trim().min(3).max(2000)});
async function gatedStore(slug:string){
 const store=await prisma.store.findUnique({where:{slug}});
 if(!store)return {error:NextResponse.json({error:'Store not found'},{status:404})};
 // dec31-next112: closed/paused store takes no review reads/writes (points incl.).
 if(isStorefrontClosed(store as any))return {error:NextResponse.json({error:'Store not found'},{status:404})};
 if(!hasApp(store as any,'reviews'))
  return {error:NextResponse.json({error:'Reviews are off for this store.'},{status:403})};
 return {store};
}
async function productGate(storeId:string,productId:string){
 const prod:any=await prisma.product.findFirst({where:{id:productId,storeId},
  select:{id:true,reviewsEnabled:true,memberOnly:true,status:true,visibility:true,publishAt:true} as any});
 if(!prod||!isProductLive(prod))return null;
 if(prod.memberOnly&&!(await sessionIsMember(storeId)))return null;
 return prod;
}
async function GETHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const {store,error}=await gatedStore(slug);if(error)return error;
 // Public GET was the one uncapped storefront resolver (search/cart/
 // wishlist/recently-viewed/product-types/shipping-quote all durable):
 // count+groupBy+contains-search per hit, per-instance middleware cap only.
 if(await sharedRateLimited(null,'reviews:'+slug,clientIp(req.headers),120,60_000))
  return NextResponse.json({error:'Too many requests. Try again in a minute.'},{status:429,headers:{'Retry-After':'60'}});
 const q=new URL(req.url).searchParams;const productId=q.get('productId')||'';
 if(!productId)return NextResponse.json({error:'productId required'},{status:400});
 const prod=await productGate(store!.id,productId);
 if(!prod)return NextResponse.json({error:'Product not found'},{status:404});
 if((prod as any).reviewsEnabled===false)return NextResponse.json({error:'Reviews are off for this product.'},{status:403});
 const rating=Math.min(5,Math.max(0,Math.floor(Number(q.get('rating'))||0))); // dec30-next94: fractional rating reached Prisma where
 const page=Math.min(500,Math.max(1,Math.floor(Number(q.get('page'))||1))); // bounded skip: page=1e9 was an unbounded-offset DB probe
 const perPage=Math.min(50,Math.max(1,Math.floor(Number(q.get('perPage'))||10))); // dec30-next94: fractional take threw -> 500
 const sort=q.get('sort')||'newest';
 const orderBy:any=sort==='oldest'?{createdAt:'asc'}:sort==='highest'?[{rating:'desc'},{createdAt:'desc'}]
  :sort==='lowest'?[{rating:'asc'},{createdAt:'desc'}]
  :sort==='helpful'?[{helpfulCount:'desc'},{createdAt:'desc'}]:{createdAt:'desc'};
 const search=(q.get('q')||'').trim().slice(0,80);
 const verifiedOnly=q.get('verified')==='1';
 const where:any={storeId:store!.id,productId,status:'approved',...(rating?{rating}:{}),
  ...(search?{OR:[{title:{contains:search,mode:'insensitive'}},{body:{contains:search,mode:'insensitive'}},{authorName:{contains:search,mode:'insensitive'}}]}:{})};
 if(verifiedOnly)where.verifiedBuyer=true;
 const [rows,total,groups]=await Promise.all([
  prisma.review.findMany({where,orderBy,skip:(page-1)*perPage,take:perPage}),
  prisma.review.count({where}),
  // Summary from rating groups, not every approved row: a product with
  // 100k reviews previously loaded 100k rows on every public GET.
  prisma.review.groupBy({by:['rating'],where:{storeId:store!.id,productId,status:'approved'},_count:{_all:true}})]);
 // Weighted equivalent of reviewSummary(groups expanded) — same clamp/
 // rounding, O(5) rows regardless of review count.
 const gcount=(groups as any[]).reduce((a,g)=>a+g._count._all,0);
 const gavg=gcount?(groups as any[]).reduce((a,g)=>a+Math.min(5,Math.max(1,g.rating||0))*g._count._all,0)/gcount:0;
 const summary={count:gcount,average:Math.round(gavg*10)/10,
  distribution:[5,4,3,2,1].map(stars=>{const n=(groups as any[]).filter(g=>Math.round(g.rating)===stars).reduce((a,g)=>a+g._count._all,0);
   return {stars,count:n,percent:gcount?Math.round(n/gcount*100):0}}),
  recommendPercent:gcount?Math.round((groups as any[]).filter(g=>g.rating>=4).reduce((a,g)=>a+g._count._all,0)/gcount*100):0};
 return NextResponse.json({reviews:rows.map(r=>publicReview(r)),total,page,perPage,
  hasMore:page*perPage<total,summary});
}
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const {store,error}=await gatedStore(slug);if(error)return error;
 const raw=await readJsonCapped(req,16384);
 // "Was this helpful?" — one vote per review per shopper enforced client-side
 // (localStorage) plus IP+review rate limit here; count is atomic.
 if(raw?.action==='helpful'){
  const reviewId=String(raw.reviewId||'');
  if(!reviewId||reviewId.length>64)return NextResponse.json({error:'Review not found'},{status:404});
  const ip=clientIp(req.headers);
  // Durable (DB) bucket: the in-memory one reset per serverless instance,
  // so one IP could re-vote once per instance per day.
  if(await sharedRateLimited(null,'review-helpful:'+slug,reviewId+'|'+ip,1,86400_000))
   return NextResponse.json({error:'Already counted.'},{status:429});
  const rev:any=await prisma.review.findFirst({where:{id:reviewId,storeId:store!.id,status:'approved'},select:{productId:true}});
  if(!rev||!(await productGate(store!.id,rev.productId)))
   return NextResponse.json({error:'Review not found'},{status:404});
  const r=await prisma.review.updateMany({where:{id:reviewId,storeId:store!.id,status:'approved'},
   data:{helpfulCount:{increment:1}} as any});
  if(!r.count)return NextResponse.json({error:'Review not found'},{status:404});
  const row=await prisma.review.findUnique({where:{id:reviewId},select:{helpfulCount:true} as any});
  return NextResponse.json({ok:true,helpfulCount:(row as any)?.helpfulCount||0});
 }
 const p=S.safeParse(raw);
 if(!p.success)return NextResponse.json({error:p.error.issues[0]?.message||'Check review details.'},{status:400});
 // Durable layered caps: the old in-memory bucket keyed only by typed
 // email, so rotating emails (and instances) flooded the seller's
 // moderation queue / DB at middleware speed. Per-email stays 3/hour;
 // per-IP 20/hour/store bounds rotation while leaving shared-NAT
 // shoppers room. Charged before product lookup: burns only own IP.
 if(await sharedRateLimited(null,'review-ip:'+slug,clientIp(req.headers),20,3600_000)
  ||await sharedRateLimited(null,'review:'+slug,p.data.productId+':'+canonicalEmailIdentity(p.data.authorEmail),3,3600_000)) // dec29-next57: alias rotations share the mailbox cap
  return NextResponse.json({error:'Too many reviews. Please try again later.'},{status:429});
 const prod=await productGate(store!.id,p.data.productId);
 if(!prod)return NextResponse.json({error:'Product not found'},{status:404});
 if((prod as any).reviewsEnabled===false)return NextResponse.json({error:'Reviews are off for this product.'},{status:403});
 const email=(p.data.authorEmail||'').trim().toLowerCase();
 const session=await getCustomerSession(store!.id).catch(()=>null);
 const authenticated=!!session&&String((session as any).email||'').toLowerCase()===email;
 // One review per buyer email per product: resubmitting updates it instead of duplicating.
 // dec29-next57: one review per mailbox per product — alias resubmit
 // duplicated the review (and, verified, its points/badge).
 const existingScan=email?await findCandidate((skip,take)=>prisma.review.findMany({where:{storeId:store!.id,productId:p.data.productId,
  OR:emailCandidateWhere(email).map((c:any)=>({authorEmail:c.authorEmail||c.email}))},orderBy:{id:'asc'},skip,take}),
  (r:any)=>sameEmailIdentity(r.authorEmail,email)) : {row:null,truncated:false};
 // Truncated: an existing (possibly seller-hidden) review may be
 // unseen — creating would duplicate it / resurrect hidden + points.
 if(existingScan.truncated&&!existingScan.row)
  return NextResponse.json({ok:true,updated:false,verified:false,status:'pending',pointsAwarded:0});
 const existing=existingScan.row;
 const data:any={authorName:p.data.authorName,authorEmail:email,rating:p.data.rating,title:p.data.title,body:p.data.body};
 // Anti-spam/impersonation: only a verified buyer publishes instantly.
 // Everyone else (incl. edits claiming someone else's email) goes to the
 // seller's moderation queue as 'pending' — never auto-approved.
 const verifiedOrderId=authenticated?await verifiedBuyerOrderId(store!.id,p.data.productId,email):null; // dec29-next70: paid/delivered only
 const verified=!!verifiedOrderId;
 data.verifiedBuyer=verified; // badge/points/auto-approve all key off the session, never the typed email
 // Seller-hidden is a moderation decision: a verified buyer editing the
 // review must not resurrect it to approved (points included) — only the
 // seller un-hides. Content edit still saves, status stays hidden.
 const status=existing?.status==='hidden'?'hidden'
  :verified&&!looksLikeSpam(p.data.title,p.data.body)?'approved':'pending';
 if(existing&&!authenticated)return NextResponse.json({ok:true,updated:false,verified:false,status:'pending',pointsAwarded:0});
 const review=existing
  ?await prisma.review.update({where:{id:existing.id},data:{...data,status}})
  :await prisma.review.create({data:{storeId:store!.id,productId:p.data.productId,...data,status}});
 let pointsAwarded=0;
 if(status==='approved'&&verified&&loyaltyEnabled(store as any)){
  const rp=loyaltyConfig(store as any).reviewPoints;
  if(rp>0)pointsAwarded=await awardReviewPoints(store!.id,email,review.id,rp,verifiedOrderId||undefined).catch(()=>0); // dec29-next70: order-tied, clawed on reversal
 }
 return NextResponse.json({ok:true,updated:!!existing,verified,status,pointsAwarded,
  review:publicReview(review)});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
