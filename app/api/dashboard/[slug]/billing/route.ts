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
 *  Hosted checkout via owner-connected Safepay/PayFast/Stripe; plan state
 *  changes only from signed webhooks. Manual = pending until the owner
 *  verifies; never from a browser claim alone. */
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 if(ctx.role!=='owner'&&ctx.user.role!=='OWNER')
  return NextResponse.json({error:'Store owner only.'},{status:403});
 const p=Body.safeParse(await req.json().catch(()=>null));
 if(!p.success)return NextResponse.json({error:'Choose a plan.'},{status:400});
 const planId=p.data.planId as PlanId;const price=PLAN_PRICES[planId];

 if(p.data.action==='hosted'){
  // Pakistan owner first: Safepay, then PayFast, then Stripe (supported
  // countries only). Only complete credentials count as connected.
  if(!rateLimit('billing-hosted:'+ctx.store.id,10,3600_000))
   return NextResponse.json({error:'Too many checkout attempts. Try again later.'},{status:429});
  let lastError='';
  for(const provider of ['safepay','payfast','stripe'] as const){
   const adapter=await billingAdapter(provider).catch(()=>null);
   if(!adapter)continue;
   try{
    const session=await startPlanCheckout({adapter,deps:billingDeps,storeId:ctx.store.id,
     storeSlug:slug,planId,appBaseUrl:siteUrl(),email:ctx.user.email});
    return NextResponse.json({ok:true,url:session.url||undefined,form:session.form||undefined,provider});
   }catch(e:any){lastError=String(e?.message||'Online payment could not start.');}
  }
  if(lastError)return NextResponse.json({error:lastError},{status:502});
  return NextResponse.json({error:'Online payment is not connected yet. Use bank transfer below.'},{status:501});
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
   // Same reference claimed twice = one queue row, not two.
   const dupe=db.payment?await db.payment.findFirst({where:{storeId:ctx.store.id,
    status:'pending',manualReference:p.data.reference}}):null;
   if(db.payment&&!dupe)await db.payment.create({data:{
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
