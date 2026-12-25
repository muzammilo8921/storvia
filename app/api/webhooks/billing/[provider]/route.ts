// Owner plan-billing webhooks: signature-verified, idempotent, server price.
// Plan state changes only here (or owner manual verification) — never from
// a browser redirect.
import {NextResponse} from 'next/server';
import {handlePaymentWebhook,type BillingProviderId} from '@/lib/billing';
import {billingAdapter,billingDeps} from '@/lib/billing-server';
import {jsonRoute} from '@/lib/api-error';
export const dynamic='force-dynamic';
async function POSTHandler(req:Request,{params}:{params:Promise<{provider:string}>}){
 const {provider}=await params;
 if(provider!=='stripe')
  return NextResponse.json({error:'Owner billing is Stripe only.'},{status:410});
 const adapter=await billingAdapter(provider as BillingProviderId).catch(()=>null);
 if(!adapter)return NextResponse.json({error:'Billing provider not connected'},{status:503});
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
  return NextResponse.json({error:bad?'Bad signature':'Webhook failed'},{status:bad?401:500});
 }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
