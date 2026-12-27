import {requireStore} from '@/lib/auth';
import {prisma} from '@/lib/prisma';
import {getPlanAccess,planRecordFromStore,dataDeletionDate} from '@/lib/plan-state';
import {ownerProviderCredentials} from '@/lib/billing-server';
import {BillingView} from '@/components/billing-view';
export const dynamic='force-dynamic';
import {formatMoney,marketsFromSettings} from '@/lib/markets';
import {parseJSON} from '@/lib/utils';
const fmt=(minor:number,currency='PKR')=>formatMoney(minor,currency); // exponent-aware (CLP/JPY/KWD), not /100
const day=(d:Date)=>d.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});

export default async function Page({params,searchParams}:
 {params:Promise<{storeSlug:string}>;searchParams:Promise<{paid?:string}>}){
 const {storeSlug}=await params;const {paid}=await searchParams;
 const ctx=await requireStore(storeSlug);
 if(!ctx)return <div className="card" role="alert" style={{padding:20,maxWidth:560}}>
  <h1 style={{marginTop:0}}>Billing</h1>
  <p><b>Billing cannot open.</b> Your login has ended, or you do not have access to this store.
  Your store and data are safe — log in again.</p>
  <p style={{marginBottom:0}}><a className="btn" style={{minHeight:48,display:'inline-flex',alignItems:'center'}} href="/login">Login again</a></p></div>;
 const rec=planRecordFromStore(ctx.store as any);
 const access=getPlanAccess(rec);
 const deletion=dataDeletionDate(rec);
 const store=ctx.store as any;
 const {businessCountry}=marketsFromSettings(parseJSON<any>(store.settings,{}));
 const currentPlan=(store.planId||store.plan||'') as string;
 const subscribed=['active','past_due','cancelled'].includes(store.planStatus)
  &&['growth','pro'].includes(currentPlan);
 /* Grace/paused BEFORE trialing: planStatus stays "trialing" after
    the free month ends, so the trialing branch read "Free month —
    0 days left. No payment needed until it ends" to a seller whose
    store was already in grace or paused. */
 const planLine=access.level==='grace'
   /* Grace after a paid period is not "free month ended" (see
      plan-state banner) — a cancelled/past-due seller paid before. */
   ?`${store.planStatus==='trialing'?'Free month':'Paid period'} ended — ${access.graceDaysLeft??0} grace ${access.graceDaysLeft===1?'day':'days'} left to ${store.planStatus==='trialing'?'choose':'pay'} a plan.`
   :access.level==='paused'?'Store paused — choose a plan to go live again. Your data is safe.'
   :store.planStatus==='trialing'
    ?(access.daysLeft!=null?`Free month — ${access.daysLeft} ${access.daysLeft===1?'day':'days'} left. No payment needed until it ends.`:'Free month.')
   :subscribed?`${currentPlan==='growth'?'Growth':'Pro'} plan${access.daysLeft!=null?` — ${access.daysLeft} ${access.daysLeft===1?'day':'days'} left in this period`:''}.`
   :'No paid plan yet.';
 /* A failed load must not read as "no invoices / nothing pending". */
 let invoicesError=false,pendingError=false;
 const [stripe,invoices,pending]=await Promise.all([
  ownerProviderCredentials('stripe').catch(()=>null),
  (prisma as any).invoice.findMany({where:{storeId:ctx.store.id},orderBy:{issuedAt:'desc'},take:24,
   include:{payment:{select:{status:true,refundedMinor:true}}}})
   .catch(()=>{invoicesError=true;return[];}),
  (prisma as any).payment.findFirst({where:{storeId:ctx.store.id,status:'pending'},
   orderBy:{createdAt:'asc'}}).catch(()=>{pendingError=true;return null;}),
 ]);
 const hosted=!!stripe&&!(stripe.secretKey||'').includes('_test_');
 return <BillingView storeSlug={storeSlug} planLine={planLine}
  businessCountry={businessCountry} hosted={hosted}
  /* Grace/paused: planLine already says it — the banner repeated
     "Paid period ended…" verbatim under it. Keep the banner only
     when it adds news (full-period warnings, payment confirming). */
  /* Cancelled with weeks left: banner said "Plan ends soon" under a
     planLine saying e.g. 29 days left — the card already shows
     Cancelled + Keep, so only warn inside the last week. */
  banner={(access.level==='full'
   &&(store.planStatus!=='cancelled'||(access.daysLeft??0)<=7))
   ||access.banner?.startsWith('Payment received')?access.banner:null}
  paused={access.level==='paused'}
  deletionLabel={deletion?day(deletion):null}
  pending={pending?{planId:pending.planId,manualReference:pending.manualReference,
   sentLabel:day(new Date(pending.createdAt))}:null}
  paid={paid} subscribed={subscribed} currentPlan={currentPlan}
  cancelled={store.planStatus==='cancelled'}
  pastDue={store.planStatus==='past_due'&&access.level==='full'}
  /* Period over (grace/paused) — paid OR free month: the card must
     not say "Live until period ends" / offer Keep or Switch (the
     Stripe sub is gone, those taps land in a fresh checkout while
     promising proration), and copy must not claim the free month
     is unaffected / the store keeps running when it has ended. */
  ended={access.level!=='full'}
  invoicesError={invoicesError} pendingError={pendingError}
  invoices={invoices.map((i:any)=>({id:i.id,number:i.number,planId:i.planId,
   periodLabel:`${day(new Date(i.periodStartsAt))} – ${day(new Date(i.periodEndsAt))}`,
   amountLabel:fmt(i.amountMinor+(i.taxMinor||0),i.currency),amountMinor:i.amountMinor+(i.taxMinor||0),
   status:i.payment?.status||'unknown',refundedMinor:i.payment?.refundedMinor||0,currency:i.currency}))}/>;
}
