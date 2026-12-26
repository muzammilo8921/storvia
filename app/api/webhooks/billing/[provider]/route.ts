// Owner plan-billing webhooks: signature-verified, idempotent, server price.
// Plan state changes only here (or owner manual verification) — never from
// a browser redirect.
import {NextResponse} from 'next/server';
import {handlePaymentWebhook,type BillingProviderId} from '@/lib/billing';
import {billingAdapter,billingDeps} from '@/lib/billing-server';
import {checkRateLimit,clientIp} from '@/lib/rate-limit';
import {jsonRoute} from '@/lib/api-error';
export const dynamic='force-dynamic';
// Pre-signature failures are uniform: "not connected" vs "bad signature"
// must not tell an unauthenticated caller how owner billing is configured.
const uniformReject=()=>NextResponse.json({error:'Invalid webhook.'},
 {status:401,headers:{'Cache-Control':'no-store'}});
async function POSTHandler(req:Request,{params}:{params:Promise<{provider:string}>}){
 const {provider}=await params;
 if(provider!=='stripe')
  return NextResponse.json({error:'Owner billing is Stripe only.'},{status:410});
 if(!checkRateLimit(`billing-webhook:${clientIp(req.headers)}`,300,60_000).allowed)
  return NextResponse.json({error:'Too many requests.'},{status:429,headers:{'Retry-After':'60'}});
 const adapter=await billingAdapter(provider as BillingProviderId).catch(()=>null);
 if(!adapter)return uniformReject();
 if(Number(req.headers.get('content-length')||0)>262_144)
  return NextResponse.json({error:'Payload too large'},{status:413});
 const rawBody=await req.text();
 if(rawBody.length>262_144)return NextResponse.json({error:'Payload too large'},{status:413});
 const headers:Record<string,string|undefined>={};
 req.headers.forEach((v,k)=>{headers[k.toLowerCase()]=v;});
 try{
  const r=await handlePaymentWebhook({adapter,deps:billingDeps,rawBody,headers});
  return NextResponse.json({ok:true,...r});
 }catch(e:any){
  const bad=String(e?.message||'').includes('signature');
  if(bad)return uniformReject();
  // Post-signature processing failure: 500 so the provider retries.
  console.error('[webhooks/billing] processing failed:',e instanceof Error?e.message:e);
  return NextResponse.json({error:'Webhook failed'},{status:500});
 }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
