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
 const ctx=await requireStore(storeSlug);
 if(!ctx)return <div className="card" role="alert" style={{padding:20,maxWidth:560}}>
  <h1 style={{marginTop:0}}>Billing</h1>
  <p><b>Billing abhi nahi khul rahi.</b> Login khatam ho gaya hai ya is store ki access nahi hai.
  Aapki store aur data safe hain — dobara login karein.</p>
  <p style={{marginBottom:0}}><a className="btn" style={{minHeight:48,display:'inline-flex',alignItems:'center'}} href="/login">Login again</a></p></div>;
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
  <p className="muted">First month free — no card. Then pick a plan to stay Live. Growth and Pro include the same features today; only the price differs, so Growth is enough for most stores.</p>
  <p className="card" role="status" style={{fontWeight:700,fontSize:16}}>{planLine}</p>
  {businessCountry==='PK'&&<section className="card" aria-label="Paying from Pakistan" style={{borderColor:'rgba(217,119,6,.55)'}}>
   <h2 style={{marginTop:0}}>Paying from Pakistan</h2>
   <p style={{marginBottom:0}}>Plan payment from Pakistan is not connected yet
   (bank / JazzCash / Easypaisa is still being decided).
   {hosted?' Card payment below is the only way to pay right now.'
     :' That is why the pay buttons below are off.'}
   {' '}Your store and free month are not affected. If your free month is
   about to end, contact support before it ends.</p>
  </section>}
  {access.banner&&<p className="card" role="status">{access.banner}
   {access.level==='paused'&&deletion?` Data kept until ${day(deletion)}.`:' Data kept 90 days after pause.'}</p>}
  {pending&&<p className="card" role="status">Payment confirming: {pending.planId==='growth'?'Growth':pending.planId==='pro'?'Pro':pending.planId} plan
   {pending.manualReference?` · Ref ${pending.manualReference}`:''} · sent {day(new Date(pending.createdAt))}.
   Your store stays live while we verify.</p>}
  {paid==='confirming'&&<p className="card" role="status">Payment received. Confirming… your store stays live.</p>}
  {paid==='cancelled'&&<p className="card" role="status">Payment cancelled. Your store is unchanged.</p>}
  <p className="muted" role="status" style={{margin:'14px 0 0'}}><b>What happens next:</b> 1. Pick a plan below. 2. Pay by card (when connected). 3. Your store stays Live — cancel anytime, it stays Live until the paid period ends.</p>
  <div className="grid grid3" style={{marginTop:18}}>
   {(['growth','pro'] as const).map(planId=>(
    <div className="card" key={planId}>
     <h2 style={{marginTop:0,textTransform:'capitalize'}}>{planId}</h2>
     <div className="price">{fmt(PLAN_PRICES[planId].amountMinor,PLAN_PRICES[planId].currency)}<span className="muted" style={{fontSize:15}}>/month</span></div>
     <p className="muted">Every feature included{subscribed&&currentPlan===planId?' · this is your plan':''}. Cancel anytime — your store stays Live until the paid period ends.</p>
     <BillingActions slug={storeSlug} planId={planId} hosted={hosted} current={subscribed&&currentPlan===planId} subscribed={subscribed}
      priceLabel={`${fmt(PLAN_PRICES[planId].amountMinor,PLAN_PRICES[planId].currency)}/month`}/>
    </div>))}
  </div>
  <h2 style={{marginTop:28}}>Invoices</h2>
  {invoices.length===0?<p className="muted">No invoices yet — your first invoice appears here after your first payment.</p>:
   <div className="card" style={{padding:8}}>{invoices.map((i:any)=>
    <div key={i.id} style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',padding:'12px 10px',borderBottom:'1px solid rgba(0,0,0,.07)'}}>
     <span style={{minWidth:0}}><a href={`/dashboard/${storeSlug}/settings/billing/invoice/${i.id}`}
      style={{fontWeight:800}}>{i.number}</a>
      <span className="muted" style={{display:'block',fontSize:13,textTransform:'capitalize'}}>
       {i.planId} · {day(new Date(i.periodStartsAt))} – {day(new Date(i.periodEndsAt))}</span></span>
     <b>{fmt(i.amountMinor,i.currency)}</b>
    </div>)}</div>}
  <h2 style={{marginTop:28}}>Export data</h2>
  <p style={{display:'flex',gap:8,flexWrap:'wrap'}}>
   <a className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/api/dashboard/${storeSlug}/export-products`}>Products CSV</a>
   <a className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/api/dashboard/${storeSlug}/export-orders`}>Orders CSV</a>
   <a className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/api/dashboard/${storeSlug}/export-customers`}>Customers CSV</a>
   <a className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/api/dashboard/${storeSlug}/export-all?format=zip`}>All data ZIP (CSVs + JSON)</a>
   <a className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/api/dashboard/${storeSlug}/export-all`}>All data JSON</a>
  </p>
</div>;
}
