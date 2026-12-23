import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';
import {parseJSON,defaultSettings} from '@/lib/utils';
import {quoteShipping} from '@/lib/shipping-zones';import {assertStoreSellable} from '@/lib/tenant';import {marketsFromSettings,marketForCountry,minorToMajor,toMarketMinor,countryName} from '@/lib/markets';

const S=z.object({city:z.string().max(100).optional().default(''),
 country:z.string().max(100).optional().default(''),marketCountry:z.string().max(2).optional().default(''),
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
 const sellable=assertStoreSellable(store as any,settings);
 if(!sellable.ok)return NextResponse.json({error:sellable.error},{status:sellable.status});
 const cfg=marketsFromSettings(settings);
 if(cfg.configured){
   if(p.data.marketCountry&&!cfg.markets.some(m=>m.country===p.data.marketCountry.toUpperCase()&&m.active!==false))
     return NextResponse.json({error:`We don't deliver to ${countryName(p.data.marketCountry.toUpperCase())} yet.`},{status:400});
   const market=marketForCountry(cfg,p.data.marketCountry||undefined);
   const subtotalMinor=toMarketMinor(p.data.subtotal,market);
   const free=market.freeShippingOverMinor!=null&&subtotalMinor>=market.freeShippingOverMinor;
   const feeMinor=free?0:market.shippingFeeMinor;
   return NextResponse.json({ok:true,fee:minorToMajor(feeMinor,market.currency),feeMinor,
     currency:market.currency,marketCountry:market.country,free,zoneName:null,rateName:null,
     estimate:market.deliveryEstimate,source:'market'});
 }
 return NextResponse.json({ok:true,...quoteShipping(settings,p.data)});
}
