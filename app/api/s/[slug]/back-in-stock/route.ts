import {NextResponse} from 'next/server';import {z} from 'zod';
import {rateLimit} from '@/lib/auth';
import {subscribeStockAlert} from '@/lib/back-in-stock';
export const dynamic='force-dynamic';
// POST /api/s/:slug/back-in-stock {email, productId} — notify-me for a sold-out product.
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 const p=z.object({email:z.string().email().max(200),productId:z.string().min(1).max(100)})
  .safeParse(await req.json().catch(()=>null));
 if(!p.success)return NextResponse.json({error:'Please enter a valid email.'},{status:400});
 const email=p.data.email.toLowerCase().trim();
 if(!rateLimit('backinstock:'+slug+':'+email,5,3600_000))return NextResponse.json({ok:true});
 const r=await subscribeStockAlert(slug,p.data.productId,email);
 if(!r.ok)return NextResponse.json({error:r.error},{status:r.status});
 return NextResponse.json({ok:true,already:r.already});
}
