import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {searchProducts,searchExtras,suggestQuery,SEARCH_MAX_Q} from '@/lib/search';
export const dynamic='force-dynamic';
/** Predictive storefront search: GET /api/s/<slug>/search?q=term
 * Returns top products (relevance-ranked), matching collections/pages/posts,
 * and a did-you-mean suggestion when nothing matches. Public, read-only. */
export async function GET(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 const q=(new URL(req.url).searchParams.get('q')||'').trim().slice(0,SEARCH_MAX_Q);
 const store=await prisma.store.findUnique({where:{slug},select:{id:true,status:true}});
 if(!store||store.status==='suspended')return NextResponse.json({error:'Store not found'},{status:404});
 if(q.length<2)return NextResponse.json({q,products:[],collections:[],pages:[],posts:[],suggestion:null});
 const [products,extras]=await Promise.all([searchProducts(store.id,q,{take:8}),searchExtras(store.id,q)]);
 const suggestion=products.length===0?await suggestQuery(store.id,q):null;
 return NextResponse.json({q,suggestion,
  products:products.map(p=>({id:p.id,title:p.title,price:p.price,compareAt:p.compareAt,image:p.image,stock:p.stock,collection:p.collection?.title||null})),
  collections:extras.collections.map(c=>({slug:c.slug,title:c.title})),
  pages:extras.pages.map(p=>({slug:p.slug,title:p.title})),
  posts:extras.posts.map(p=>({slug:p.slug,title:p.title}))});
}
