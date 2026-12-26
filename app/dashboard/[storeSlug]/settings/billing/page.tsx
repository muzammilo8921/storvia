import {requireStore} from '@/lib/auth';
import {prisma} from '@/lib/prisma';
import {PLAN_PRICES} from '@/lib/billing';
import {getPlanAccess,planRecordFromStore,dataDeletionDate} from '@/lib/plan-state';
import {ownerProviderCredentials} from '@/lib/billing-server';
import {BillingActions} from '@/components/billing-actions';
export const dynamic='force-dynamic';
import {formatMoney,marketsFromSettings} from '@/lib/markets';
import {parseJSON} from '@/lib/utils';
const fmt=(minor:number,currency='PKR')=>formatMoney(minor,currency); // exponent-aware (CLP/JPY/KWD), not /100
const day=(d:Date)=>d.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});

export default async function Page({params,searchParams}:
 {params:Promise<{storeSlug:string}>;searchParams:Promise<{paid?:string}>}){
 const {storeSlug}=await params;const {paid}=await searchParams;
 const ctx=await requireStore(storeSlug);if(!ctx)return null;
 const rec=planRecordFromStore(ctx.store as any);
 const access=getPlanAccess(rec);
 const deletion=dataDeletionDate(rec);
 const store=ctx.store as any;
 const {businessCountry}=marketsFromSettings(parseJSON<any>(store.settings,{}));
 const currentPlan=(store.planId||store.plan||'') as string;
 const subscribed=['active','past_due','cancelled'].includes(store.planStatus)
  &&['growth','pro'].includes(currentPlan);
 const planLine=store.planStatus==='trialing'
  ?(access.daysLeft!=null?`Free month — ${access.daysLeft} ${access.daysLeft===1?'day':'days'} left. No payment needed until it ends.`:'Free month.')
  :access.level==='grace'
   ?`Free month ended — ${access.graceDaysLeft??0} grace ${access.graceDaysLeft===1?'day':'days'} left to choose a plan.`
   :access.level==='paused'?'Store paused — choose a plan to go live again. Your data is safe.'
   :subscribed?`${currentPlan==='growth'?'Growth':'Pro'} plan${access.daysLeft!=null?` — ${access.daysLeft} ${access.daysLeft===1?'day':'days'} left in this period`:''}.`
   :'No paid plan yet.';
 const [stripe,invoices,pending]=await Promise.all([
  ownerProviderCredentials('stripe').catch(()=>null),
  (prisma as any).invoice.findMany({where:{storeId:ctx.store.id},orderBy:{issuedAt:'desc'},take:24}).catch(()=>[]),
  (prisma as any).payment.findFirst({where:{storeId:ctx.store.id,status:'pending'},
   orderBy:{createdAt:'asc'}}).catch(()=>null),
 ]);
 const hosted=!!stripe&&!(stripe.secretKey||'').includes('_test_');
 return <div>
  <h1>Billing</h1>
  <p className="muted">Everything included. Free for 1 month, then paid. Both plans include exactly the same features and limits; Growth costs less.</p>
  <p className="card" role="status" style={{fontWeight:700}}>{planLine}</p>
  {businessCountry==='PK'&&<section className="card" aria-label="Paying from Pakistan" style={{borderColor:'rgba(217,119,6,.55)'}}>
   <h2 style={{marginTop:0}}>Paying from Pakistan</h2>
   <p style={{marginBottom:0}}>Plan payment runs through Stripe, which does not onboard
   Pakistan-registered businesses as the account holder, and no Pakistan plan-payment
   method (bank transfer, JazzCash or Easypaisa) is connected yet.
   {hosted?' Card payment below is the only way to pay right now.'
     :' That is why the pay buttons below are unavailable right now.'}
   {' '}This decision is still open with the Storvia owner — we will not invent a method
   or charge you another way. Your store and free month above are unaffected;
   if your free month is ending, contact support before it runs out.</p>
  </section>}
  {access.banner&&<p className="card" role="status">{access.banner}
   {access.level==='paused'&&deletion?` Data kept until ${day(deletion)}.`:' Data kept 90 days after pause.'}</p>}
  {pending&&<p className="card" role="status">Payment confirming: {pending.planId} plan
   {pending.manualReference?` · Ref ${pending.manualReference}`:''} · sent {day(new Date(pending.createdAt))}.
   Your store stays live while we verify.</p>}
  {paid==='confirming'&&<p className="card" role="status">Payment received. Confirming… your store stays live.</p>}
  {paid==='cancelled'&&<p className="card" role="status">Payment cancelled. Your store is unchanged.</p>}
  <div className="grid grid3" style={{marginTop:18}}>
   {(['growth','pro'] as const).map(planId=>(
    <div className="card" key={planId}>
     <h2 style={{marginTop:0,textTransform:'capitalize'}}>{planId}</h2>
     <div className="price">{fmt(PLAN_PRICES[planId].amountMinor,PLAN_PRICES[planId].currency)}<span className="muted" style={{fontSize:15}}>/month</span></div>
     <p className="muted">{planId==='growth'?'Everything included. For growing stores.':'Everything included.'}</p>
     <BillingActions slug={storeSlug} planId={planId} hosted={hosted} current={subscribed&&currentPlan===planId} subscribed={subscribed}
      priceLabel={`${fmt(PLAN_PRICES[planId].amountMinor,PLAN_PRICES[planId].currency)}/month`}/>
    </div>))}
  </div>
  <h2 style={{marginTop:28}}>Export data</h2>
  <p style={{display:'flex',gap:8,flexWrap:'wrap'}}>
   <a className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/api/dashboard/${storeSlug}/export-products`}>Products CSV</a>
   <a className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/api/dashboard/${storeSlug}/export-orders`}>Orders CSV</a>
   <a className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/api/dashboard/${storeSlug}/export-customers`}>Customers CSV</a>
   <a className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/api/dashboard/${storeSlug}/export-all?format=zip`}>All data ZIP (CSVs + JSON)</a>
   <a className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/api/dashboard/${storeSlug}/export-all`}>All data JSON</a>
  </p>
  <h2 style={{marginTop:28}}>Invoices</h2>
  {invoices.length===0?<p className="muted">None yet.</p>:
   <div className="card" style={{overflowX:'visible'}}><table className="table">
    <thead><tr><th>Number</th><th>Plan</th><th>Amount</th><th>Period</th></tr></thead>
    <tbody>{invoices.map((i:any)=><tr key={i.id}><td><a href={`/dashboard/${storeSlug}/settings/billing/invoice/${i.id}`}>{i.number}</a></td>
     <td style={{textTransform:'capitalize'}}>{i.planId}</td><td>{fmt(i.amountMinor,i.currency)}</td>
     <td>{day(new Date(i.periodStartsAt))} – {day(new Date(i.periodEndsAt))}</td></tr>)}</tbody>
   </table></div>}
 </div>;
}
