import {NextResponse} from 'next/server';import {z} from 'zod';
import {rateLimit} from '@/lib/auth';
import {subscribeStockAlert,unsubscribeStockAlert} from '@/lib/back-in-stock';
import {jsonRoute} from '@/lib/api-error';
import {prisma} from '@/lib/prisma';
import {sessionIsMember} from '@/lib/member-access';
export const dynamic='force-dynamic';
// POST /api/s/:slug/back-in-stock {email, productId, variantId?, action?}
// Notify-me for a sold-out product/variant; action:'unsubscribe' opts out.
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 const p=z.object({email:z.string().email().max(200),productId:z.string().min(1).max(100),
  variantId:z.string().max(100).optional().default(''),
  action:z.enum(['subscribe','unsubscribe']).optional().default('subscribe')})
  .safeParse(await req.json().catch(()=>null));
 if(!p.success)return NextResponse.json({error:'Please enter a valid email.'},{status:400});
 const email=p.data.email.toLowerCase().trim();
 if(!rateLimit('backinstock:'+slug+':'+email,10,3600_000))return NextResponse.json({ok:true});
 if(p.data.action==='unsubscribe'){
  const r=await unsubscribeStockAlert(slug,p.data.productId,email,p.data.variantId);
  if(!r.ok)return NextResponse.json({error:r.error},{status:r.status});
  return NextResponse.json({ok:true,removed:r.removed});
 }
 const store=await prisma.store.findUnique({where:{slug},select:{id:true}});
 const memberAuthorized=store?await sessionIsMember(store.id):false;
 const r=await subscribeStockAlert(slug,p.data.productId,email,p.data.variantId,memberAuthorized);
 if(!r.ok)return NextResponse.json({error:r.error},{status:r.status});
 return NextResponse.json({ok:true,already:r.already});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
