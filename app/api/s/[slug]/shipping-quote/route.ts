import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';
import {parseJSON,defaultSettings} from '@/lib/utils';
import {quoteShipping} from '@/lib/shipping-zones';

const S=z.object({city:z.string().max(100).optional().default(''),
 country:z.string().max(100).optional().default(''),
 subtotal:z.coerce.number().min(0).max(100_000_000).default(0),
 weightKg:z.coerce.number().min(0).max(1000).optional().default(0)});
// Public storefront quote: POST {city,country,subtotal} -> fee/zone/rate/estimate.
// Checkout re-quotes server-side, so this is display-only and safe to expose.
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 const store=await prisma.store.findUnique({where:{slug}});
 if(!store)return NextResponse.json({error:'Store not found'},{status:404});
 const p=S.safeParse(await req.json().catch(()=>({})));
 if(!p.success)return NextResponse.json({error:'Invalid quote request.'},{status:400});
 const settings={...defaultSettings,...parseJSON<any>(store.settings,{})};
 return NextResponse.json({ok:true,...quoteShipping(settings,p.data)});
}
