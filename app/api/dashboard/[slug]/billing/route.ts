import {NextResponse} from 'next/server';import {z} from 'zod';
import {logEvent} from '@/lib/observability'; // dec31-next143
import {readJsonCapped} from '@/lib/capped-body';
import {requireStore} from '@/lib/auth';
import {sharedRateLimited} from '@/lib/auth-guard';
import {startPlanCheckout,type PlanId} from '@/lib/billing';
import {billingAdapter,billingDeps,stripeTestBlocked,activeBillingSubs,cancelBillingSub,switchBillingPlan} from '@/lib/billing-server';
import {siteUrl} from '@/lib/site-url';
import {jsonRoute,safeErrorMessage} from '@/lib/api-error'; // dec30-next94
export const dynamic='force-dynamic';

const Body=z.object({
 // 'manual' kept in the enum only so old clients get a clear 410 instead
 // of a parse error: owner billing is Stripe subscription only.
 action:z.enum(['hosted','manual','cancel','switch']),
 planId:z.enum(['growth','pro']),
 reference:z.string().trim().max(80).optional().default(''),
});

/** Seller plan billing. Client sends planId only; price is catalogue-owned.
 *  Stripe subscription checkout only; plan state changes only from the
 *  signed invoice.paid webhook. */
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 if(ctx.role!=='owner'&&ctx.user.role!=='OWNER')
  return NextResponse.json({error:'Store owner only.'},{status:403});
 const p=Body.safeParse(await readJsonCapped(req,1048576));
 if(!p.success)return NextResponse.json({error:'Choose a plan.'},{status:400});
 if(p.data.action==='manual')
  return NextResponse.json({error:'Bank transfer is not available. Pay by card (Stripe).'},{status:410});
 if(await sharedRateLimited(null,'billing-hosted',ctx.store.id,10,3600_000))
  return NextResponse.json({error:'Too many checkout attempts. Try again later.'},{status:429});
 try{if(await stripeTestBlocked())return NextResponse.json({error:'Card payment is in test mode and cannot buy a real plan.'},{status:501});}
 catch{return NextResponse.json({error:'Could not check card payment setup. Try again.'},{status:502});}
 try{
  /* Echo the resulting state (cancelled / plan) so the client can
     tell a real switch from a stray/echoed ok and never claim a
     plan the server did not confirm (next56). */
  if(p.data.action==='cancel'){await cancelBillingSub(ctx.store.id);return NextResponse.json({ok:true,cancelled:true,plan:p.data.planId,planId:p.data.planId,message:'Subscription will end at period end. Store stays live until then.'});}
  const active=await activeBillingSubs(ctx.store.id);
  if(active.length&&p.data.action==='switch'){await switchBillingPlan(ctx.store.id,p.data.planId as PlanId);return NextResponse.json({ok:true,plan:p.data.planId,planId:p.data.planId,message:`Switched to ${p.data.planId}. Proration applies on next invoice.`});}
  if(active.length)return NextResponse.json({error:`Already subscribed to ${active[0].planId}. Use Switch or Cancel instead of buying again.`,planId:active[0].planId},{status:409});
 }catch(e:any){logEvent('error','billing.action_failed',{message:e instanceof Error?e.message:String(e)});return NextResponse.json({error:safeErrorMessage(e,'Billing action failed.')},{status:502});} // dec30-next94
 const adapter=await billingAdapter('stripe').catch(()=>null);
 if(!adapter)
  return NextResponse.json({error:'Card payment is not connected yet. Contact support.'},{status:501});
 try{
  const session=await startPlanCheckout({adapter,deps:billingDeps,storeId:ctx.store.id,
   storeSlug:slug,planId:p.data.planId as PlanId,appBaseUrl:siteUrl(),email:(ctx.user as any).emailVerifiedAt?ctx.user.email:''}); // next116: never send Stripe receipts to unverified/reserved address
  return NextResponse.json({ok:true,url:session.url,provider:'stripe'});
 }catch(e:any){
  logEvent('error','billing.checkout_failed',{message:e instanceof Error?e.message:String(e)});
  return NextResponse.json({error:safeErrorMessage(e,'Card payment could not start.')},{status:502}); // dec30-next94
 }
}
// Unhandled throws return JSON {error} 500, never an HTML error page (dec30-next94).
export const POST=jsonRoute(POSTHandler);
