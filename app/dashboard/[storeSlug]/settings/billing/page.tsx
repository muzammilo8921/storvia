import {requireStore} from '@/lib/auth';
import {prisma} from '@/lib/prisma';
import {PLAN_PRICES} from '@/lib/billing';
import {getPlanAccess,planRecordFromStore,dataDeletionDate} from '@/lib/plan-state';
import {ownerProviderCredentials} from '@/lib/billing-server';
import {BillingActions} from '@/components/billing-actions';
export const dynamic='force-dynamic';
import {formatMoney} from '@/lib/markets';
const fmt=(minor:number,currency='PKR')=>formatMoney(minor,currency); // exponent-aware (CLP/JPY/KWD), not /100
const day=(d:Date)=>d.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});

export default async function Page({params,searchParams}:
 {params:Promise<{storeSlug:string}>;searchParams:Promise<{paid?:string}>}){
 const {storeSlug}=await params;const {paid}=await searchParams;
 const ctx=await requireStore(storeSlug);if(!ctx)return null;
 const rec=planRecordFromStore(ctx.store as any);
 const access=getPlanAccess(rec);
 const deletion=dataDeletionDate(rec);
 const [stripe,invoices,pending]=await Promise.all([
  ownerProviderCredentials('stripe').catch(()=>null),
  (prisma as any).invoice.findMany({where:{storeId:ctx.store.id},orderBy:{issuedAt:'desc'},take:24}).catch(()=>[]),
  (prisma as any).payment.findFirst({where:{storeId:ctx.store.id,status:'pending'},
   orderBy:{createdAt:'asc'}}).catch(()=>null),
 ]);
 return <div>
  <h1>Billing</h1>
  <p className="muted">Everything included. Free for 1 month, then paid. Both plans include exactly the same features and limits; Growth costs less.</p>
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
     <BillingActions slug={storeSlug} planId={planId} hosted={!!stripe&&!(stripe.secretKey||'').includes('_test_')}
      priceLabel={`${fmt(PLAN_PRICES[planId].amountMinor,PLAN_PRICES[planId].currency)}/month`}/>
    </div>))}
  </div>
  <h2 style={{marginTop:28}}>Export data</h2>
  <p style={{display:'flex',gap:8,flexWrap:'wrap'}}>
   <a className="btn secondary small" href={`/api/dashboard/${storeSlug}/export-products`}>Products CSV</a>
   <a className="btn secondary small" href={`/api/dashboard/${storeSlug}/export-orders`}>Orders CSV</a>
   <a className="btn secondary small" href={`/api/dashboard/${storeSlug}/export-customers`}>Customers CSV</a>
   <a className="btn secondary small" href={`/api/dashboard/${storeSlug}/export-all?format=zip`}>All data ZIP (CSVs + JSON)</a>
   <a className="btn secondary small" href={`/api/dashboard/${storeSlug}/export-all`}>All data JSON</a>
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
