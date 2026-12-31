import {NextResponse} from 'next/server';import {z} from 'zod';import {hashPassword,verifyPassword} from '@/lib/password';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';import {requireOwner,logActivity} from '@/lib/auth';
import {sharedRateLimited} from '@/lib/auth-guard';
import {PLAN_PRICES,type BillingProviderId,type PlanId} from '@/lib/billing';
import {onPaymentVerified,planRecordFromStore,getPlanAccess} from '@/lib/plan-state';
import {billingDeps,nextPeriod,ownerProviderStatuses,saveOwnerProviderCredentials,
 clearOwnerProviderCredentials,auditBilling,testOwnerProvider} from '@/lib/billing-server';
import {sendMail} from '@/lib/mailer';import {escapeHtml} from '@/lib/utils';import {siteUrl} from '@/lib/site-url';
import {jsonRoute,safeErrorMessage} from '@/lib/api-error';
export const dynamic='force-dynamic';

// Owner billing: pending upgrade queue, payments, invoices, provider
// connect (reauth + encrypted), audit. Platform options only.
async function GETHandler(){
 const owner=await requireOwner();
 if(!owner)return NextResponse.json({error:'Owner only.'},{status:403});
 const {assertOwnerFresh}=await import('@/lib/owner-admin');
 const stale=await assertOwnerFresh(owner);
 if(stale&&!stale.ok)return NextResponse.json({error:stale.error},{status:stale.status});
 const db:any=prisma;
 const [pending,payments,invoices,audit,providers,stores]=await Promise.all([
  db.payment.findMany({where:{status:'pending'},orderBy:{createdAt:'asc'},take:100,
   include:{store:{select:{name:true,slug:true,paymentPendingSince:true,owner:{select:{email:true}}}}}}).catch(()=>[]),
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
 action:z.enum(['verify','reject','connect','disconnect','test']),
 paymentId:z.string().max(100).optional().default(''),
 provider:z.enum(['safepay','payfast','stripe','bank_transfer']).optional(),
 values:z.record(z.string().max(500)).optional().default({}),
 password:z.string().max(200).optional().default(''),
});
async function POSTHandler(req:Request){
 const owner=await requireOwner();
 if(!owner)return NextResponse.json({error:'Owner only.'},{status:403});
 const p=Body.safeParse(await readJsonCapped(req,1048576));
 if(!p.success)return NextResponse.json({error:'Invalid input.'},{status:400});
 const db:any=prisma;
 try{
  if(p.data.action==='verify'||p.data.action==='reject'){
   // Money-moving owner actions need password reauth, like connect.
   if(await sharedRateLimited(null,'owner-billing-reauth',owner.id,20,3600_000))
    return NextResponse.json({error:'Too many billing actions. Try again later.'},{status:429});
   const okPw=await verifyPassword(p.data.password,owner.passwordHash||'');
   if(!okPw)return NextResponse.json({error:'Enter your password to continue.'},{status:401});
   const payment=await db.payment.findUnique({where:{id:p.data.paymentId},include:{store:true}});
   if(!payment||payment.status!=='pending')
    return NextResponse.json({error:'Payment not pending.'},{status:404});
   // Owner billing is Stripe only: a legacy non-Stripe pending row can
   // be rejected/cleaned up, never verified into a paid plan.
   if(p.data.action==='verify'&&payment.provider!=='stripe')
    return NextResponse.json({error:'Owner billing is Stripe only. This legacy payment cannot be verified — reject it instead.'},{status:400});
   if(p.data.action==='reject'){
    // dec29-next75: CAS on pending — the unconditional update flipped a
    // payment verified (webhook/owner) between the read and this write
    // back to rejected, then mailed the seller "not verified" while the
    // plan stayed active. A miss is a 409: no audit, no mail.
    let rejected=false;
    await prisma.$transaction(async tx=>{
     const won=await (tx as any).payment.updateMany(
      {where:{id:payment.id,status:'pending'},data:{status:'rejected'}});
     if(won.count!==1)return;
     rejected=true;
     const others=await (tx as any).payment.count({where:{storeId:payment.storeId,status:'pending',id:{not:payment.id}}});
     // Pin the pending-claim stamp read with the payment: a newer claim
     // filed since must not have its protection cleared by this reject.
     if(!others)await (tx.store as any).updateMany(
      {where:{id:payment.storeId,
        paymentPendingSince:(payment.store as any).paymentPendingSince??null},
       data:{paymentPending:false,paymentPendingSince:null}});
    });
    if(!rejected)return NextResponse.json(
     {error:'Payment just changed (already verified or rejected). Refresh.'},{status:409});
    await auditBilling('owner',owner.id,payment.storeId,'payment.rejected',{paymentId:payment.id,planId:payment.planId});
    const seller=await prisma.user.findUnique({where:{id:payment.store.ownerId},select:{email:true,emailVerifiedAt:true} as any}).catch(()=>null);
    // dec31-next117: verified inbox only (unverified given/reserved
    // address on a WhatsApp account gets no billing mail).
    if((seller as any)?.email&&(seller as any).emailVerifiedAt){const link=`${siteUrl()}/dashboard/${payment.store.slug}/settings/billing`;
     const text=`We could not verify your Storvia payment (reference ${payment.manualReference||payment.providerRef||''}) for ${payment.store.name}. Check the reference and try again: ${link}`;
     await sendMail((seller as any).email,`Storvia payment not verified — ${payment.store.name}`,
      `<div style="font-family:sans-serif"><p>${escapeHtml(text)}</p></div>`,text).catch(()=>{});}
    return NextResponse.json({ok:true,message:'Rejected.'});
   }
   const planId=payment.planId as PlanId;
   const price=Object.prototype.hasOwnProperty.call(PLAN_PRICES,planId)?PLAN_PRICES[planId]:undefined;
   if(!price||payment.amountMinor!==price.amountMinor||payment.currency!==price.currency)
    return NextResponse.json({error:'Amount does not match plan price.'},{status:400});
   if(!payment.providerRef){payment.providerRef=`manual:${payment.id}`;
    // dec29-next75: stamp only a still-pending, still-unreferenced row.
    // Overwriting a Stripe ref that landed concurrently orphaned the
    // webhook's payment identity — its invoice.paid then created a
    // second payment and extended the plan again.
    const stamped=await db.payment.updateMany(
     {where:{id:payment.id,status:'pending',providerRef:null},
      data:{providerRef:payment.providerRef}});
    if(stamped.count!==1)return NextResponse.json(
     {error:'Payment just changed. Refresh and retry.'},{status:409});}
   const rec=planRecordFromStore(payment.store);
   const {periodStartsAt,periodEndsAt}=nextPeriod(rec,price.periodDays);
   await billingDeps.applyVerifiedPayment({storeId:payment.storeId,planId,
    provider:payment.provider as BillingProviderId,providerRef:payment.providerRef,
    amountMinor:payment.amountMinor,currency:payment.currency,periodStartsAt,periodEndsAt,
    planRecord:onPaymentVerified(rec,periodEndsAt)});
   await auditBilling('owner',owner.id,payment.storeId,'payment.verified_manual',{paymentId:payment.id,planId});
   await logActivity(owner.email,'billing.verify',`${payment.store.slug} ${planId}`);
   return NextResponse.json({ok:true,message:'Verified. Plan active.'});
  }
  if(!p.data.provider)return NextResponse.json({error:'Choose a provider.'},{status:400});
  // Owner billing is Stripe only. Disconnect stays allowed for legacy
  // providers so stored legacy keys can be cleaned up.
  if(p.data.provider!=='stripe'&&p.data.action!=='disconnect')
   return NextResponse.json({error:'Owner billing is Stripe only.'},{status:400});
  if(await sharedRateLimited(null,'owner-billing-reauth',owner.id,20,3600_000))
   return NextResponse.json({error:'Too many billing actions. Try again later.'},{status:429});
  // Test uses saved keys server-side only; nothing is revealed.
  // Reauth first: a stolen owner session must not probe key validity.
  if(p.data.action==='test'){
   const okPw=await verifyPassword(p.data.password,owner.passwordHash||'');
   if(!okPw)return NextResponse.json({error:'Enter your password to continue.'},{status:401});
   const r=await testOwnerProvider(p.data.provider);
   await auditBilling('owner',owner.id,null,'billing.provider_tested',{provider:p.data.provider,ok:r.ok});
   return NextResponse.json({ok:r.ok,message:r.message},{status:r.ok?200:400});
  }
  // Provider connect/disconnect: reauth with owner password, keys encrypted.
  const ok=await verifyPassword(p.data.password,owner.passwordHash||'');
  if(!ok)return NextResponse.json({error:'Enter your password to continue.'},{status:401});
  if(p.data.action==='connect'){
   await saveOwnerProviderCredentials(p.data.provider,p.data.values);
   await auditBilling('owner',owner.id,null,'billing.provider_connected',{provider:p.data.provider});
   return NextResponse.json({ok:true,message:'Connected.'});
  }
  await clearOwnerProviderCredentials(p.data.provider);
  await auditBilling('owner',owner.id,null,'billing.provider_disconnected',{provider:p.data.provider});
  const envLeft=!!(process.env.STRIPE_SECRET_KEY&&process.env.STRIPE_WEBHOOK_SECRET);return NextResponse.json({ok:true,message:envLeft?'Panel copy removed. Server env Stripe is still connected — remove it on the server to fully disconnect.':'Disconnected.'});
 }catch(e:any){
  return NextResponse.json({error:safeErrorMessage(e,'Could not complete action.')},{status:400});
 }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
