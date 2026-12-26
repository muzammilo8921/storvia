import {NextResponse} from 'next/server';import {z} from 'zod';
import {clientIp} from '@/lib/rate-limit';
import {sharedRateLimited} from '@/lib/auth-guard';
import {subscribeStockAlert,unsubscribeStockAlert} from '@/lib/back-in-stock';
import {jsonRoute} from '@/lib/api-error';
import {prisma} from '@/lib/prisma';
import {sessionMemberEmail} from '@/lib/member-access';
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
 // Durable layered caps (email/IP/store) with an HONEST 429 — the old
 // in-memory limit returned {ok:true} while recording nothing (fake
 // success for both subscribe and unsubscribe).
 const ip=clientIp(req.headers);
 if(await sharedRateLimited(null,'backinstock-email:'+slug,email,10,3600_000)
  ||await sharedRateLimited(null,'backinstock-ip:'+slug,ip,60,3600_000)
  ||await sharedRateLimited(null,'backinstock-store',slug,500,3600_000))
  return NextResponse.json({error:'Too many requests. Try again later.'},{status:429});
 if(p.data.action==='unsubscribe'){
  const r=await unsubscribeStockAlert(slug,p.data.productId,email,p.data.variantId);
  if(!r.ok)return NextResponse.json({error:r.error},{status:r.status});
  return NextResponse.json({ok:true,removed:r.removed});
 }
 const store=await prisma.store.findUnique({where:{slug},select:{id:true}});
 // Member-only alerts bind to the signed-in member's OWN email.
 const memberEmail=store?await sessionMemberEmail(store.id):null;
 const memberAuthorized=!!memberEmail&&memberEmail===email;
 const r=await subscribeStockAlert(slug,p.data.productId,email,p.data.variantId,memberAuthorized);
 if(!r.ok)return NextResponse.json({error:r.error},{status:r.status});
 return NextResponse.json({ok:true,already:r.already});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
