import {NextResponse} from 'next/server';import {z} from 'zod';import bcrypt from 'bcryptjs';
import {prisma} from '@/lib/prisma';import {requireOwner,logActivity} from '@/lib/auth';
import {PLAN_PRICES,type BillingProviderId,type PlanId} from '@/lib/billing';
import {onPaymentVerified,planRecordFromStore,getPlanAccess} from '@/lib/plan-state';
import {billingDeps,nextPeriod,ownerProviderStatuses,saveOwnerProviderCredentials,
 clearOwnerProviderCredentials,auditBilling} from '@/lib/billing-server';
export const dynamic='force-dynamic';

// Owner billing: pending upgrade queue, payments, invoices, provider
// connect (reauth + encrypted), audit. Platform options only.
export async function GET(){
 const owner=await requireOwner();
 if(!owner)return NextResponse.json({error:'Owner only.'},{status:403});
 const db:any=prisma;
 const [pending,payments,invoices,audit,providers,stores]=await Promise.all([
  db.payment.findMany({where:{status:'pending'},orderBy:{createdAt:'asc'},take:100,
   include:{store:{select:{name:true,slug:true,owner:{select:{email:true}}}}}}).catch(()=>[]),
  db.payment.findMany({orderBy:{createdAt:'desc'},take:50,
   include:{store:{select:{name:true,slug:true}}}}).catch(()=>[]),
  db.invoice.findMany({orderBy:{issuedAt:'desc'},take:50,
   include:{store:{select:{name:true,slug:true}}}}).catch(()=>[]),
  db.auditLog.findMany({orderBy:{createdAt:'desc'},take:50}).catch(()=>[]),
  ownerProviderStatuses().catch(()=>[]),
  prisma.store.findMany({select:{id:true,name:true,slug:true,plan:true,planStatus:true,
   trialStartedAt:true,currentPeriodEndsAt:true,paymentPending:true,paymentPendingSince:true,pausedAt:true,createdAt:true},
   orderBy:{createdAt:'desc'},take:200} as any).catch(()=>[]),
 ]);
 const trial=stores.map((s:any)=>{const a=getPlanAccess(planRecordFromStore(s));
  return{id:s.id,name:s.name,slug:s.slug,plan:s.plan,level:a.level,daysLeft:a.daysLeft,
   graceDaysLeft:a.graceDaysLeft,banner:a.banner};});
 return NextResponse.json({pending,payments,invoices,audit,providers,trial});
}

const Body=z.object({
 action:z.enum(['verify','reject','connect','disconnect']),
 paymentId:z.string().max(100).optional().default(''),
 provider:z.enum(['safepay','payfast','stripe','bank_transfer']).optional(),
 values:z.record(z.string().max(500)).optional().default({}),
 password:z.string().max(200).optional().default(''),
});
export async function POST(req:Request){
 const owner=await requireOwner();
 if(!owner)return NextResponse.json({error:'Owner only.'},{status:403});
 const p=Body.safeParse(await req.json().catch(()=>null));
 if(!p.success)return NextResponse.json({error:'Invalid input.'},{status:400});
 const db:any=prisma;
 try{
  if(p.data.action==='verify'||p.data.action==='reject'){
   const payment=await db.payment.findUnique({where:{id:p.data.paymentId},include:{store:true}});
   if(!payment||payment.status!=='pending')
    return NextResponse.json({error:'Payment not pending.'},{status:404});
   if(p.data.action==='reject'){
    await prisma.$transaction(async tx=>{
     await (tx as any).payment.update({where:{id:payment.id},data:{status:'rejected'}});
     const others=await (tx as any).payment.count({where:{storeId:payment.storeId,status:'pending',id:{not:payment.id}}});
     if(!others)await tx.store.update({where:{id:payment.storeId},
      data:{paymentPending:false,paymentPendingSince:null} as any});
    });
    await auditBilling('owner',owner.id,payment.storeId,'payment.rejected',{paymentId:payment.id,planId:payment.planId});
    return NextResponse.json({ok:true,message:'Rejected.'});
   }
   const planId=payment.planId as PlanId;const price=PLAN_PRICES[planId];
   if(!price||payment.amountMinor!==price.amountMinor)
    return NextResponse.json({error:'Amount does not match plan price.'},{status:400});
   const rec=planRecordFromStore(payment.store);
   const {periodStartsAt,periodEndsAt}=nextPeriod(rec,price.periodDays);
   await billingDeps.applyVerifiedPayment({storeId:payment.storeId,planId,
    provider:payment.provider as BillingProviderId,providerRef:payment.providerRef||`manual:${payment.id}`,
    amountMinor:payment.amountMinor,currency:payment.currency,periodStartsAt,periodEndsAt,
    planRecord:onPaymentVerified(rec,periodEndsAt)});
   await auditBilling('owner',owner.id,payment.storeId,'payment.verified_manual',{paymentId:payment.id,planId});
   await logActivity(owner.email,'billing.verify',`${payment.store.slug} ${planId}`);
   return NextResponse.json({ok:true,message:'Verified. Plan active.'});
  }
  // Provider connect/disconnect: reauth with owner password, keys encrypted.
  if(!p.data.provider)return NextResponse.json({error:'Choose a provider.'},{status:400});
  const ok=await bcrypt.compare(p.data.password,owner.passwordHash||'');
  if(!ok)return NextResponse.json({error:'Enter your password to continue.'},{status:401});
  if(p.data.action==='connect'){
   await saveOwnerProviderCredentials(p.data.provider,p.data.values);
   await auditBilling('owner',owner.id,null,'billing.provider_connected',{provider:p.data.provider});
   return NextResponse.json({ok:true,message:'Connected.'});
  }
  await clearOwnerProviderCredentials(p.data.provider);
  await auditBilling('owner',owner.id,null,'billing.provider_disconnected',{provider:p.data.provider});
  return NextResponse.json({ok:true,message:'Disconnected.'});
 }catch(e:any){
  return NextResponse.json({error:String(e?.message||'Could not complete action.')},{status:400});
 }
}
