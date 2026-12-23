import {NextResponse} from 'next/server';import {z} from 'zod';import {prisma} from '@/lib/prisma';
import {rateLimit} from '@/lib/auth';import {hasApp} from '@/lib/apps';
import {reviewSummary,verifiedBuyerEmails,isVerifiedBuyer,publicReview} from '@/lib/reviews';
const S=z.object({productId:z.string().min(1),authorName:z.string().trim().min(2).max(80),
 authorEmail:z.string().trim().email(),
 rating:z.number().int().min(1).max(5),title:z.string().trim().max(120).optional().default(''),
 body:z.string().trim().min(3).max(2000)});
async function gatedStore(slug:string){
 const store=await prisma.store.findUnique({where:{slug}});
 if(!store)return {error:NextResponse.json({error:'Store not found'},{status:404})};
 if((store as any).status==='suspended')return {error:NextResponse.json({error:'Store not found'},{status:404})};
 if(!hasApp(store as any,'reviews'))
  return {error:NextResponse.json({error:'Reviews are off for this store.'},{status:403})};
 return {store};
}
export async function GET(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const {store,error}=await gatedStore(slug);if(error)return error;
 const q=new URL(req.url).searchParams;const productId=q.get('productId')||'';
 if(!productId)return NextResponse.json({error:'productId required'},{status:400});
 const prod=await prisma.product.findFirst({where:{id:productId,storeId:store!.id},select:{id:true}});
 if(!prod)return NextResponse.json({error:'Product not found'},{status:404});
 const rating=Math.min(5,Math.max(0,Number(q.get('rating'))||0));
 const page=Math.max(1,Number(q.get('page'))||1);
 const perPage=Math.min(50,Math.max(1,Number(q.get('perPage'))||10));
 const sort=q.get('sort')||'newest';
 const orderBy:any=sort==='oldest'?{createdAt:'asc'}:sort==='highest'?[{rating:'desc'},{createdAt:'desc'}]
  :sort==='lowest'?[{rating:'asc'},{createdAt:'desc'}]:{createdAt:'desc'};
 const where:any={storeId:store!.id,productId,status:'approved',...(rating?{rating}:{})};
 const [rows,total,all,verified]=await Promise.all([
  prisma.review.findMany({where,orderBy,skip:(page-1)*perPage,take:perPage}),
  prisma.review.count({where}),
  prisma.review.findMany({where:{storeId:store!.id,productId,status:'approved'},select:{rating:true}}),
  verifiedBuyerEmails(store!.id,productId)]);
 return NextResponse.json({reviews:rows.map(r=>publicReview(r,verified)),total,page,perPage,
  hasMore:page*perPage<total,summary:reviewSummary(all)});
}
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const {store,error}=await gatedStore(slug);if(error)return error;
 const p=S.safeParse(await req.json().catch(()=>null));
 if(!p.success)return NextResponse.json({error:p.error.issues[0]?.message||'Check review details.'},{status:400});
 if(!rateLimit('review:'+p.data.productId+':'+(p.data.authorEmail||p.data.authorName).toLowerCase(),3,3600_000))
  return NextResponse.json({error:'Too many reviews. Please try again later.'},{status:429});
 const prod=await prisma.product.findFirst({where:{id:p.data.productId,storeId:store!.id},select:{id:true}});
 if(!prod)return NextResponse.json({error:'Product not found'},{status:404});
 const email=(p.data.authorEmail||'').trim().toLowerCase();
 // One review per buyer email per product: resubmitting updates it instead of duplicating.
 const existing=email?await prisma.review.findFirst({where:{storeId:store!.id,productId:p.data.productId,
  authorEmail:{equals:email}}}) : null;
 const data={authorName:p.data.authorName,authorEmail:email,rating:p.data.rating,title:p.data.title,body:p.data.body};
 // Anti-spam/impersonation: only a verified buyer publishes instantly.
 // Everyone else (incl. edits claiming someone else's email) goes to the
 // seller's moderation queue as 'pending' — never auto-approved.
 const verified=await isVerifiedBuyer(store!.id,p.data.productId,email);
 const status=verified?'approved':'pending';
 const review=existing
  ?await prisma.review.update({where:{id:existing.id},data:{...data,status}})
  :await prisma.review.create({data:{storeId:store!.id,productId:p.data.productId,...data,status}});
 return NextResponse.json({ok:true,updated:!!existing,verified,status,
  review:publicReview(review,new Set(verified&&email?[email]:[]))});
}
