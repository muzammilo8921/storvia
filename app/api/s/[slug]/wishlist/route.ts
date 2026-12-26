import {NextResponse} from 'next/server';
import {z} from 'zod';
import {prisma} from '@/lib/prisma';
import {hasApp} from '@/lib/apps';
import {liveProductWhere} from '@/lib/products';
import {WISH_MAX} from '@/lib/wishlist';
import {jsonRoute} from '@/lib/api-error';
import {sessionIsMember} from '@/lib/member-access';

// Fresh-data resolver for the Wishlist app (mirrors recently-viewed).
// The browser sends the product ids it saved; we return only live products
// in this store, with variants + rating, in the requested order. Replaces
// shipping the store's entire catalog to every wishlist visitor.
const bodySchema=z.object({ids:z.array(z.string().trim().min(1).max(64)).max(WISH_MAX)});

async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 const store=await prisma.store.findUnique({where:{slug},select:{id:true,apps:true,status:true}});
 if(!store)return NextResponse.json({error:'Store not found'},{status:404});
 if(store.status!=='active'||!hasApp(store,'wishlist'))
  return NextResponse.json({products:[],disabled:true});
 const parsed=bodySchema.safeParse(await req.json().catch(()=>null));
 if(!parsed.success)return NextResponse.json({error:'Invalid ids.'},{status:400});
 const ids=[...new Set(parsed.data.ids)];
 if(!ids.length)return NextResponse.json({products:[]});
 const rows=await prisma.product.findMany({
  where:{storeId:store.id,...liveProductWhere(),id:{in:ids}},
  select:{id:true,title:true,price:true,compareAt:true,image:true,stock:true,reviewsEnabled:true,memberOnly:true,
   variants:{where:{active:true},orderBy:{position:'asc'},
    select:{id:true,title:true,price:true,compareAt:true,stock:true,image:true,trackStock:true,backorder:true}},
   reviews:{where:{status:'approved'},select:{rating:true}}}});
 const visible=(rows as any[]).some(r=>r.memberOnly)&&!(await sessionIsMember(store.id))
  ?rows.filter((r:any)=>!r.memberOnly):rows;
 const byId=new Map(visible.map(r=>{
  const ratings=hasApp(store,'reviews')&&(r as any).reviewsEnabled!==false?r.reviews.map(x=>x.rating):[];
  return [r.id,{id:r.id,title:r.title,price:r.price,compareAt:r.compareAt,image:r.image,stock:r.stock>0?99:0,
   variants:(r.variants||[]).map((v:any)=>({...v,stock:v.stock>0||v.trackStock===false?99:0})),reviewCount:ratings.length,
   ratingAverage:ratings.length?Math.round(ratings.reduce((a,b)=>a+b,0)/ratings.length*10)/10:0}];
 }));
 return NextResponse.json({products:ids.map(id=>byId.get(id)).filter(Boolean)});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
