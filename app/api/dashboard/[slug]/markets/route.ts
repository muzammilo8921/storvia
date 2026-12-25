import {assertStoreWritable} from '@/lib/tenant';
// Seller markets API. Owner/admin only. Business country (provider
// eligibility) is separate from shopper markets (currency/shipping/COD/
// methods per country). Stored in Store.settings (businessCountry+markets);
// default market syncs legacy shipping/COD/bank/currency keys so older
// storefront code and the general settings form stay consistent.
import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {requireStore,logActivity} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';
import {marketsFromSettings,normalizeMarket,validateMarket,minorToMajor,
  providersForBusinessCountry,PROVIDER_META,type Market,type ProviderId} from '@/lib/markets';
import {connectedProviderIds} from '@/lib/payment-connections';
import {canonicalCountryCode,countryByCode} from '@/lib/countries';
import {jsonRoute} from '@/lib/api-error';

async function ctx(slug:string){
  const c=await requireStore(slug);
  if(!c)return{error:NextResponse.json({error:'Not allowed'},{status:403})};
  if(!['owner','admin'].includes(c.role))
    return{error:NextResponse.json({error:'Owner/admin only.'},{status:403})};
  return{c};
}
async function GETHandler(_req:Request,{params}:{params:Promise<{slug:string}>}){
  const{slug}=await params;const{error,c}=await ctx(slug);if(error)return error;
  const settings=parseJSON<any>(c!.store.settings,{});
  const cfg=marketsFromSettings(settings);
  return NextResponse.json({ok:true,...cfg,
    connected:await connectedProviderIds(c!.store.id),
    bankReady:!!String(settings.bankDetails||'').trim()});
}
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
  const{slug}=await params;const{error,c}=await ctx(slug);if(error)return error;const __pw=assertStoreWritable((c as any)?.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
  const body=await req.json().catch(()=>null);
  if(!body||typeof body!=='object')return NextResponse.json({error:'Invalid input'},{status:400});
  // Name/alias -> ISO canonical; unknown business country fails closed
  // (provider eligibility must never be guessed).
  const businessCountry=canonicalCountryCode(String((body as any).businessCountry||''));
  if(!businessCountry)
    return NextResponse.json({error:'Pick your business country.'},{status:400});
  const raw=Array.isArray((body as any).markets)?(body as any).markets:[];
  if(!raw.length||raw.length>30)
    return NextResponse.json({error:'Add at least one market (max 30).'},{status:400});
  const markets=raw.map(normalizeMarket).filter(Boolean) as Market[];
  if(markets.length!==raw.length)
    return NextResponse.json({error:'Check market country and currency.'},{status:400});
  if(new Set(markets.map(m=>m.country)).size!==markets.length)
    return NextResponse.json({error:'One market per country.'},{status:400});
  if(markets.filter(m=>m.isDefault).length!==1)
    return NextResponse.json({error:'Pick one default market.'},{status:400});
  if(!markets.some(m=>m.active!==false))
    return NextResponse.json({error:'Keep at least one market active.'},{status:400});
  const connected=await connectedProviderIds(c!.store.id);
  const eligible=providersForBusinessCountry(businessCountry);
  for(const m of markets){
    // COD flag and method list must agree (normalize keeps both as sent).
    if(m.codEnabled&&!m.paymentMethods.includes('cod'))m.paymentMethods.push('cod');
    if(!m.codEnabled)m.paymentMethods=m.paymentMethods.filter(x=>x!=='cod');
    for(const method of m.paymentMethods){
      if(!eligible.includes(method))
        return NextResponse.json({error:`${PROVIDER_META[method].label} isn't available for businesses in your country yet.`},{status:400});
    }
    const errs=validateMarket(m,connected);
    if(errs.length)return NextResponse.json({error:`${m.country}: ${errs[0]}`},{status:400});
    // validateMarket already rejects a non-positive/huge rate (normalize
    // preserves it for exactly this check instead of resetting to 1).
  }
  const stored=parseJSON<any>(c!.store.settings,{});
  const base=(stored&&typeof stored==='object'&&!Array.isArray(stored))?stored:{};
  const def=markets.find(m=>m.isDefault)!;
  const settings={...base,businessCountry,country:countryByCode(businessCountry)?.name||base.country,markets,
    // Legacy sync from the default market (major units).
    shippingFee:minorToMajor(def.shippingFeeMinor,def.currency),
    freeShippingOver:def.freeShippingOverMinor==null?0:minorToMajor(def.freeShippingOverMinor,def.currency),
    deliveryEstimate:def.deliveryEstimate||base.deliveryEstimate||'',
    codEnabled:def.codEnabled,
    bankTransferEnabled:def.paymentMethods.includes('bank_transfer')?true:!!base.bankTransferEnabled&&markets.some(m=>m.paymentMethods.includes('bank_transfer')),
    currency:def.currency==='PKR'?(base.currency||'Rs'):def.currency};
  await prisma.store.update({where:{id:c!.store.id},data:{settings:JSON.stringify(settings)}});
  await logActivity(c!.user.email,'store.markets',`${slug} business=${businessCountry} markets=${markets.map(m=>m.country).join(',')}`,c!.store.id);
  return NextResponse.json({ok:true,businessCountry,markets,configured:true,connected});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
