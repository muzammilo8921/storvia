import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';import {Crud} from '@/components/crud';import {reviewSummary} from '@/lib/reviews';import {PagesEditor} from '@/components/pages-editor';import {BlogEditor} from '@/components/blog-editor';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;const sid=ctx.store.id;
 const [pages,posts,reviews]=await Promise.all([
  prisma.page.findMany({where:{storeId:sid}}),
  prisma.blogPost.findMany({where:{storeId:sid},orderBy:{createdAt:'desc'}}),
  prisma.review.findMany({where:{storeId:sid},include:{product:{select:{id:true,title:true}}},orderBy:{createdAt:'desc'}}).catch(()=>[]),
 ]);
 const reviewRows=reviews.map(r=>({...r,productTitle:r.product.title}));
 return <div><h1>Content</h1><p className="muted">Pages, blog posts and reviews.</p>
 <h2 style={{marginTop:28}}>Pages</h2>
 <PagesEditor slug={storeSlug} pages={JSON.parse(JSON.stringify(pages))}/>
 <h2 style={{marginTop:36}}>Blog</h2>
 <BlogEditor slug={storeSlug} posts={JSON.parse(JSON.stringify(posts))}/>
 <h2 style={{marginTop:36}}>Reviews</h2>
 {(()=>{const sum=reviewSummary(reviews.filter(r=>r.status==='approved'));
   const pending=reviews.filter(r=>r.status==='pending').length;
   return <p className="muted">{reviews.length} total · {sum.count} approved · {pending} pending · average {sum.count?sum.average.toFixed(1)+'★':'—'} · {sum.distribution.map(d=>`${d.stars}★:${d.count}`).join('  ')}. Change a review's status to approve, hold (pending) or hide it on the storefront, and add a public reply shoppers see under the review.</p>})()}
 <Crud slug={storeSlug} resource="reviews" items={JSON.parse(JSON.stringify(reviewRows))}
  columns={[{key:'productTitle',label:'Product'},{key:'authorName',label:'Author'},{key:'rating',label:'Rating'},{key:'body',label:'Review'},{key:'helpfulCount',label:'Helpful'},{key:'reply',label:'Your reply'},{key:'status',label:'Status'}]}
  fields={[{key:'status',label:'Status',type:'select',options:['approved','pending','hidden']},{key:'reply',label:'Public reply (shown under the review)',type:'textarea'}]} addLabel="Add"/>
 </div>
}
