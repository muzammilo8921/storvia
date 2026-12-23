// Owner plan-billing webhooks: signature-verified, idempotent, server price.
// Plan state changes only here (or owner manual verification) — never from
// a browser redirect.
import {NextResponse} from 'next/server';
import {handlePaymentWebhook,type BillingProviderId} from '@/lib/billing';
import {billingAdapter,billingDeps} from '@/lib/billing-server';
export const dynamic='force-dynamic';
export async function POST(req:Request,{params}:{params:Promise<{provider:string}>}){
 const {provider}=await params;
 if(!['stripe','safepay','payfast'].includes(provider))
  return NextResponse.json({error:'Unknown provider'},{status:404});
 const adapter=await billingAdapter(provider as BillingProviderId).catch(()=>null);
 if(!adapter)return NextResponse.json({error:'Billing provider not connected'},{status:503});
 const rawBody=await req.text();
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
