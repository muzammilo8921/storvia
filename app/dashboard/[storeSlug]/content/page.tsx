import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';import {Crud} from '@/components/crud';import {reviewSummary} from '@/lib/reviews';import {PagesEditor} from '@/components/pages-editor';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;const sid=ctx.store.id;
 const [pages,posts,reviews]=await Promise.all([
  prisma.page.findMany({where:{storeId:sid}}),
  prisma.blogPost.findMany({where:{storeId:sid},orderBy:{createdAt:'desc'}}),
  prisma.review.findMany({where:{storeId:sid},include:{product:true},orderBy:{createdAt:'desc'}}),
 ]);
 const reviewRows=reviews.map(r=>({...r,productTitle:r.product.title}));
 return <div><h1>Content</h1><p className="muted">Pages, blog posts and reviews.</p>
 <h2 style={{marginTop:28}}>Pages</h2>
 <PagesEditor slug={storeSlug} pages={JSON.parse(JSON.stringify(pages))}/>
 <h2 style={{marginTop:36}}>Blog</h2>
 <Crud slug={storeSlug} resource="posts" items={JSON.parse(JSON.stringify(posts))}
  columns={[{key:'image',label:'Image'},{key:'title',label:'Title'},{key:'slug',label:'Slug'},{key:'published',label:'Published'}]}
  fields={[{key:'title',label:'Title'},{key:'excerpt',label:'Excerpt',type:'textarea'},{key:'body',label:'Body',type:'textarea'},{key:'image',label:'Image URL'},{key:'published',label:'Published',type:'checkbox'}]} addLabel="Add post"/>
 <h2 style={{marginTop:36}}>Reviews</h2>
 {(()=>{const sum=reviewSummary(reviews.filter(r=>r.status==='approved'));
   const pending=reviews.filter(r=>r.status==='pending').length;
   return <p className="muted">{reviews.length} total · {sum.count} approved · {pending} pending · average {sum.count?sum.average.toFixed(1)+'★':'—'} · {sum.distribution.map(d=>`${d.stars}★:${d.count}`).join('  ')}. Change a review's status to approve, hold (pending) or hide it on the storefront.</p>})()}
 <Crud slug={storeSlug} resource="reviews" items={JSON.parse(JSON.stringify(reviewRows))}
  columns={[{key:'productTitle',label:'Product'},{key:'authorName',label:'Author'},{key:'rating',label:'Rating'},{key:'body',label:'Review'},{key:'status',label:'Status'}]}
  fields={[{key:'status',label:'Status',type:'select',options:['approved','pending','hidden']}]} addLabel="Add"/>
 </div>
}
