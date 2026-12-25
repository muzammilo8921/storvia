import Link from 'next/link';
import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';import {Crud} from '@/components/crud';import {reviewSummary} from '@/lib/reviews';
export const dynamic='force-dynamic';
// Reviews live here; Pages/Blog have their own pages (no duplicate editors).
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;const sid=ctx.store.id;
 const reviews=await prisma.review.findMany({where:{storeId:sid},include:{product:{select:{id:true,title:true}}},orderBy:{createdAt:'desc'}}).catch(()=>[]);
 const reviewRows=reviews.map(r=>({...r,productTitle:r.product.title}));
 const sum=reviewSummary(reviews.filter(r=>r.status==='approved'));
 const pending=reviews.filter(r=>r.status==='pending').length;
 return <div><h1>Content</h1>
 <div className="row" style={{gap:8,flexWrap:'wrap',overflowX:'visible',width:'100%',margin:'12px 0'}}>
  <Link className="btn secondary small" href={`/dashboard/${storeSlug}/pages`}>Pages</Link>
  <Link className="btn secondary small" href={`/dashboard/${storeSlug}/blog`}>Blog</Link>
  <Link className="btn secondary small" href={`/dashboard/${storeSlug}/policies`}>Policies</Link>
 </div>
 <h2>Reviews</h2>
 <p className="muted">{reviews.length} total · {sum.count} approved · {pending} pending · average {sum.count?sum.average.toFixed(1)+'★':'—'} · {sum.distribution.map(d=>`${d.stars}★:${d.count}`).join('  ')}</p>
 <Crud slug={storeSlug} resource="reviews" items={JSON.parse(JSON.stringify(reviewRows))}
  columns={[{key:'productTitle',label:'Product'},{key:'authorName',label:'Author'},{key:'rating',label:'Rating'},{key:'body',label:'Review'},{key:'helpfulCount',label:'Helpful'},{key:'reply',label:'Your reply'},{key:'status',label:'Status'}]}
  fields={[{key:'status',label:'Status',type:'select',options:['approved','pending','hidden']},{key:'reply',label:'Public reply',type:'textarea'}]} addLabel="Add"/>
 </div>
}
