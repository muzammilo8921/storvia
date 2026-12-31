// Owner plan-billing webhooks: signature-verified, idempotent, server price.
// Plan state changes only here (or owner manual verification) — never from
// a browser redirect.
import {NextResponse} from 'next/server';
import {handlePaymentWebhook,type BillingProviderId} from '@/lib/billing';
import {billingAdapter,billingDeps} from '@/lib/billing-server';
import {checkRateLimit,clientIp} from '@/lib/rate-limit';
import {jsonRoute} from '@/lib/api-error';
import {readTextCapped} from '@/lib/capped-body';
import {logEvent} from '@/lib/observability'; // next143
export const dynamic='force-dynamic';
// Pre-signature failures are uniform: "not connected" vs "bad signature"
// must not tell an unauthenticated caller how owner billing is configured.
const uniformReject=()=>NextResponse.json({error:'Invalid webhook.'},
 {status:401,headers:{'Cache-Control':'no-store'}});
async function POSTHandler(req:Request,{params}:{params:Promise<{provider:string}>}){
 const {provider}=await params;
 // Uniform 401 pre-signature, including non-Stripe providers: which
 // billing providers are wired up is not unauthenticated information.
 if(provider!=='stripe')return uniformReject();
 if(!checkRateLimit(`billing-webhook:${clientIp(req.headers)}`,300,60_000).allowed)
  return NextResponse.json({error:'Too many requests.'},{status:429,headers:{'Retry-After':'60'}});
 const adapter=await billingAdapter(provider as BillingProviderId).catch(()=>null);
 if(!adapter)return uniformReject();
 const rawBody=await readTextCapped(req,262_144); // streamed cap (chunked-safe)
 if(rawBody===null)return NextResponse.json({error:'Payload too large'},{status:413});
 const headers:Record<string,string|undefined>={};
 req.headers.forEach((v,k)=>{headers[k.toLowerCase()]=v;});
 try{
  const r=await handlePaymentWebhook({adapter,deps:billingDeps,rawBody,headers});
  return NextResponse.json({ok:true,...r});
 }catch(e:any){
  // Signature, test-mode and livemode rejections are all uniform 401:
  // a 500 would make the provider retry a permanently-rejected event
  // and reveal how owner billing is configured.
  const bad=/signature|test mode|livemode/i.test(String(e?.message||''));
  if(bad)return uniformReject();
  // Post-signature processing failure: 500 so the provider retries.
  logEvent('error','webhooks.billing.processing_failed',{message:e instanceof Error?e.message:String(e)});
  return NextResponse.json({error:'Webhook failed'},{status:500});
 }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
