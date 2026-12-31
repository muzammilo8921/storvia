import {NextResponse} from 'next/server';import {z} from 'zod';
import {strictNumber} from '@/lib/validation';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';
import {parseJSON,defaultSettings} from '@/lib/utils';
import {pickOption} from '@/lib/shipping-zones';import {shippingOptionsFor,optionFeeMinor} from '@/lib/checkout-shipping';
import {assertStoreSellable} from '@/lib/tenant';import {marketsFromSettings,marketForCountry,deliveryCountryMismatch,minorToMajor,countryName} from '@/lib/markets';
import {jsonRoute} from '@/lib/api-error';
import {clientIp} from '@/lib/rate-limit';import {sharedRateLimited} from '@/lib/auth-guard';

const S=z.object({city:z.string().max(120).optional().default(''),
 province:z.string().max(100).optional().default(''),postalCode:z.string().max(20).optional().default(''),
 country:z.string().max(100).optional().default(''),marketCountry:z.string().max(2).optional().default(''),
 subtotal:strictNumber(z.number().min(0).max(100_000_000).default(0)),
 weightKg:strictNumber(z.number().min(0).max(1000).optional().default(0)),
 itemCount:strictNumber(z.number().int().min(0).max(10000).optional().default(0))});
// Public storefront quote: all options the customer can choose (zones/rates/
// pickup/local, markets merged) in the market currency. Display-only —
// checkout re-prices the chosen option id server-side from DB weights.
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 // Durable cap (middleware is per-instance): full settings parse +
 // zone/market compute per call, legit use is a few quotes per checkout.
 if(await sharedRateLimited(null,'ship-quote:'+slug,clientIp(req.headers),120,60_000))
  return NextResponse.json({error:'Too many requests. Try again in a minute.'},{status:429,headers:{'Retry-After':'60'}});
 const store=await prisma.store.findUnique({where:{slug}});
 if(!store)return NextResponse.json({error:'Store not found'},{status:404});
 const p=S.safeParse((await readJsonCapped(req,65536)) ?? {});
 if(!p.success)return NextResponse.json({error:'Invalid quote request.'},{status:400});
 const settings={...defaultSettings,...parseJSON<any>(store.settings,{})};
 const sellable=assertStoreSellable(store as any,settings);
 if(!sellable.ok)return NextResponse.json({error:sellable.error},{status:sellable.status});
 const cfg=marketsFromSettings(settings);
 if(cfg.configured&&p.data.marketCountry&&!cfg.markets.some(m=>m.country===p.data.marketCountry.toUpperCase()&&m.active!==false))
   return NextResponse.json({error:`We don't deliver to ${countryName(p.data.marketCountry.toUpperCase())} yet.`},{status:400});
 const market=marketForCountry(cfg,p.data.marketCountry||undefined);
 // dec30-next102: same gate as checkout — a quote for one market with
 // another delivery country promised a fee checkout must not honour.
 if(deliveryCountryMismatch(cfg,market,p.data.country))
   return NextResponse.json({error:`Delivery country does not match the selected market (${countryName(market.country)}). Choose your delivery country first.`},{status:400});
 const options=shippingOptionsFor({settings,market,configured:cfg.configured,opts:{
   city:p.data.city,province:p.data.province,postalCode:p.data.postalCode,
   country:countryName(market.country),
   subtotal:p.data.subtotal,weightKg:p.data.weightKg,itemCount:p.data.itemCount}})
  .map(o=>{const feeMinor=optionFeeMinor(o,market);
   return{...o,fee:minorToMajor(feeMinor,market.currency),feeMinor,
     freeOver:Math.round(o.freeOver*(market.exchangeRate||1)*100)/100}});
 const first=pickOption(options as any);
 return NextResponse.json({ok:true,options,currency:market.currency,marketCountry:market.country,
   fee:first?.fee??0,feeMinor:(first as any)?.feeMinor??0,free:first?.free??false,
   zoneName:first?.zoneName??null,rateName:first?.rateName??null,
   estimate:first?.estimate??'',source:first?.source??'none'});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
