import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';
import {requireStore,rateLimit} from '@/lib/auth';
import {PLAN_PRICES,startPlanCheckout,type PlanId} from '@/lib/billing';
import {billingAdapter,billingDeps,ownerProviderCredentials} from '@/lib/billing-server';
import {siteUrl} from '@/lib/site-url';
export const dynamic='force-dynamic';

const Body=z.object({
 action:z.enum(['hosted','manual']),
 planId:z.enum(['growth','pro']),
 reference:z.string().trim().min(3).max(80).optional().default(''),
});

/** Seller plan billing. Client sends planId only; price is server-owned.
 *  Hosted checkout is an honest stub until a provider adapter + webhook
 *  are activated — it never fakes a payment. Manual = pending until the
 *  owner verifies; plan state never changes from a browser claim alone. */
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 if(ctx.role!=='owner'&&ctx.user.role!=='OWNER')
  return NextResponse.json({error:'Store owner only.'},{status:403});
 const p=Body.safeParse(await req.json().catch(()=>null));
 if(!p.success)return NextResponse.json({error:'Choose a plan.'},{status:400});
 const planId=p.data.planId as PlanId;const price=PLAN_PRICES[planId];

 if(p.data.action==='hosted'){
  // Hosted checkout only when a provider with real hosted flow is
  // connected (Stripe). Safepay/PayFast: ready-to-connect, honest 501.
  const adapter=await billingAdapter('stripe').catch(()=>null);
  if(!adapter)return NextResponse.json({error:'Online payment is not connected yet. Use bank transfer below.'},{status:501});
  if(!rateLimit('billing-hosted:'+ctx.store.id,10,3600_000))
   return NextResponse.json({error:'Too many checkout attempts. Try again later.'},{status:429});
  try{
   const session=await startPlanCheckout({adapter,deps:billingDeps,storeId:ctx.store.id,
    storeSlug:slug,planId,appBaseUrl:siteUrl()});
   return NextResponse.json({ok:true,url:session.url});
  }catch(e:any){return NextResponse.json({error:String(e?.message||'Card payment could not start.')},{status:502});}
 }
 if(!rateLimit('billing-manual:'+ctx.store.id,3,24*3600_000))
  return NextResponse.json({error:'Too many payment claims today.'},{status:429});
 if(!p.data.reference)
  return NextResponse.json({error:'Enter the payment reference.'},{status:400});
 try{
  const store:any=ctx.store;
  const alreadyPending=!!store.paymentPending&&!!store.paymentPendingSince;
  await prisma.$transaction(async tx=>{
   await tx.store.update({where:{id:ctx.store.id},data:{
    paymentPending:true,
    // Repeat clicks must not reset the 7-day pending clock.
    ...(alreadyPending?{}:{paymentPendingSince:new Date()}),
   } as any});
   const db:any=tx;
   if(db.payment)await db.payment.create({data:{
    storeId:ctx.store.id,planId,provider:'bank_transfer',
    manualReference:p.data.reference,amountMinor:price.amountMinor,
    currency:price.currency,status:'pending'}});
   if(db.auditLog)await db.auditLog.create({data:{
    actorType:'seller',actorId:ctx.user.id,storeId:ctx.store.id,
    action:'payment.pending_manual',
    detail:JSON.stringify({planId,reference:p.data.reference})}});
  });
 }catch{
  return NextResponse.json({error:'Billing is not activated yet. Contact support.'},{status:503});
 }
 return NextResponse.json({ok:true,message:'Payment received. Confirming… your store stays live.'});
}
