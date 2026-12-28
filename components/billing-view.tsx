'use client';
import {useState} from 'react';
import {PLAN_PRICES} from '@/lib/plan-catalogue';
import {toast} from './toast';
import {formatMoney} from '@/lib/markets';
import {BillingActions} from '@/components/billing-actions';

/** Billing page body — presentational only. The server page loads
 *  plan/invoice/payment state and passes it in, so this exact UI can
 *  be rendered (and screenshot-verified) with sample data. */
export type BillingInvoice={id:string;number:string;planId:string;
 periodLabel:string;amountLabel:string;amountMinor?:number;status?:string;refundedMinor?:number;currency?:string};
export const invoiceStatusLabel=(status?:string)=>status==='verified'?'Paid'
 :status==='refunded'?'Refunded':status==='partially_refunded'?'Partially refunded'
 :status==='pending'?'Confirming':status&&status!=='unknown'
 ?status.replace(/_/g,' '):'Status unknown';
export type BillingPending={planId:string;manualReference?:string|null;
 sentLabel:string};

export function BillingView({storeSlug,planLine,businessCountry,hosted,
 banner,paused,deletionLabel,pending,paid,subscribed,currentPlan,cancelled,pastDue,ended,invoices,invoicesError,pendingError}:{
 storeSlug:string;planLine:string;businessCountry?:string;hosted:boolean;
 banner?:string|null;paused?:boolean;deletionLabel?:string|null;
 pending?:BillingPending|null;paid?:string;subscribed:boolean;
 currentPlan:string;cancelled?:boolean;pastDue?:boolean;ended?:boolean;invoices:BillingInvoice[];invoicesError?:boolean;pendingError?:boolean}){
 /* formatMoney throws on a non-finite amount: a corrupt refundedMinor
    (Infinity) crashed the whole Billing page (next42 probe). */
 const fmt=(minor:number,currency='PKR')=>Number.isFinite(minor)?formatMoney(minor,currency):'—';
 const [showAllInvoices,setShowAllInvoices]=useState(false);
 const invoiceList=Array.isArray(invoices)?invoices:[];
 const shownInvoices=showAllInvoices?invoiceList:invoiceList.slice(0,6);
 return <div>
  <h1>Billing</h1>
  {/* Pending payment wins the headline: "grace days left to choose
      a plan" above a "do not pay again" card urged the opposite. */}
  <p className="card" role="status" style={{fontWeight:700,fontSize:16}}>{pending?'Payment confirming — your store stays live while we verify.':planLine}</p>
  {businessCountry==='PK'&&<section className="card" aria-label="Paying from Pakistan" style={{borderColor:'rgba(217,119,6,.55)'}}>
   <h2 style={{marginTop:0}}>Paying from Pakistan</h2>
   <p style={{marginBottom:0}}>No Pakistan bank, JazzCash, Easypaisa or Raast option is connected for plan payment yet — there is no account or number to send plan money to.
   {hosted?' The only way to pay today is card (Stripe) below.':' Card (Stripe) payment is not switched on yet either, so a plan cannot be bought today.'}
   {/* Free-month reassurance only while it is still running: an
       ended paid seller AND a grace/paused free-month seller read
       "Your free month is not affected" under "period ended". */}
   {!subscribed&&!ended?' Your free month is not affected.':''}</p>
   {/* Own row: a 44px link inline in the sentence stretched that
       paragraph line into a tall gap on phones. */}
   <a href="/support" style={{display:"inline-flex",alignItems:"center",minHeight:44,fontWeight:700}}>Ask support about paying ›</a>
  </section>}
  {/* One confirming message, not three: a returning payer in grace
      got this banner + the pending card below + the paid=confirming
      card, all saying the same thing. The pending card is the full
      one (plan, ref, do-not-pay-again), so it wins. */}
  {banner&&!(pending&&banner.startsWith('Payment received'))&&<p className="card" role="status">{banner}
   {/* Data-kept line only when actually paused: on a cancelled-but-
       still-Live plan it read as if the store had already paused. */}
   {paused?(deletionLabel?` Data kept until ${deletionLabel}.`:' Data kept 90 days after pause.'):''}
   {/* Past-due banner says ask support — give the door, not just
       words. PK sellers already have it in the Pakistan card above. */}
   {pastDue&&businessCountry!=='PK'&&<><br/><a href="/support" style={{display:'inline-flex',alignItems:'center',minHeight:44,fontWeight:700}}>Ask support about paying ›</a></>}</p>}
  {/* Paused with no banner (planLine carries the pause message):
      the data-kept date must still show. */}
  {!banner&&paused&&<p className="card" role="status">{deletionLabel?`Data kept until ${deletionLabel}.`:'Data kept 90 days after pause.'}</p>}
  {pendingError&&<p className="card" role="alert">Payment status could not be loaded — this does not mean nothing is pending.<br/><a href="" aria-label="Retry loading payment status" style={{display:'inline-flex',alignItems:'center',justifyContent:'center',minWidth:44,minHeight:44,fontWeight:700}}>Retry</a></p>}
  {/* Long payment refs must wrap, not push the card sideways on phones. */}
  {pending&&<p className="card" role="status" style={{overflowWrap:'anywhere'}}>Payment confirming: {pending.planId==='growth'?'Growth':pending.planId==='pro'?'Pro':String(pending.planId||'').replace(/_/g,' ')||'Plan'} plan
   {pending.manualReference?` · Ref ${pending.manualReference}`:''} · sent {pending.sentLabel}.
   Your store stays live while we verify. Do not pay again — this payment is already being checked.</p>}
  {paid==='confirming'&&!pending&&!banner?.startsWith('Payment received')&&<p className="card" role="status">Payment received. Confirming… your store stays live.</p>}
  {/* Cancelled checkout + a payment already confirming: "store is
      unchanged" beside "do not pay again" invited a second payment. */}
  {paid==='cancelled'&&!pending&&<p className="card" role="status">Payment cancelled. Your store is unchanged.</p>}
  {/* Said once, BEFORE the plan cards: on a phone the disabled Pay
      buttons came first and this explanation sat below both cards. */}
  {/* PK sellers already read this inside the Pakistan card above —
      saying it again here put three warnings before the prices. */}
  {!hosted&&!subscribed&&businessCountry!=='PK'&&<p className="muted" role="status" style={{margin:'18px 0 0',fontWeight:700}}>
   {/* Paused store is NOT running — say so, with the way out. */}
   {paused?'Card payment is not switched on yet, so a plan cannot be bought here today.'
    :'Card payment is not switched on yet. Your store keeps running.'}</p>}
  {/* Before the prices, not below both cards: a first-time seller
      comparing Rs 1,499 vs Rs 3,499 must see this before choosing.
      (Growth-vs-Pro difference itself is still Muzammil's decision.) */}
  <p role="status" style={{margin:'18px 0 0',fontWeight:700}}>Growth and Pro have identical features today — only the price differs.
  {/* Ended period: "stays Live until the paid period ends" is past
      tense already — say what paying does now. */}
  <span className="muted" style={{fontWeight:400}}>{pending?' Wait for confirmation — do not pay again.'
   :paused?' Pay a plan to go Live again.'
   :ended?' Pay a plan to keep your store Live.'
   /* Cannot buy at all (card off, not subscribed): "Cancel anytime"
      under the prices read as if a paid plan were already running
      and cancellable — the Pakistan/no-payment card above is the
      honest line for this state, so add nothing here. */
   :!hosted&&!subscribed?'':' Cancel anytime; your store stays Live until the paid period ends.'}</span></p>
  <div className="grid" style={{marginTop:18,gridTemplateColumns:'repeat(auto-fit,minmax(min(320px,100%),420px))'}}>
   {(['growth','pro'] as const).map(planId=>(
    <div className="card" key={planId}>
     {/* No "Your plan now" pill here: BillingActions already shows
         "✓ Current plan" beside Cancel — same fact twice per card. */}
     <h2 style={{marginTop:0,textTransform:'capitalize'}}>{planId}</h2>
     <div className="price">{fmt(PLAN_PRICES[planId].amountMinor,PLAN_PRICES[planId].currency)}<span className="muted" style={{fontSize:15}}>/month</span></div>
     {/* No per-card "same features" line: the bold line above the
        grid already says it once — repeating it on both cards (and
        again under Switch) was three copies of one fact. */}
     <BillingActions slug={storeSlug} planId={planId} hosted={hosted} current={subscribed&&currentPlan===planId} subscribed={subscribed} cancelled={cancelled} pastDue={pastDue} ended={ended} pendingPlan={pending?.planId}
      priceLabel={`${fmt(PLAN_PRICES[planId].amountMinor,PLAN_PRICES[planId].currency)}/month`}/>
    </div>))}
  </div>
  <h2 style={{marginTop:28}}>Invoices</h2>
  {invoicesError?<p className="card" role="alert">Invoices could not be loaded — they are not deleted.<br/><a href="" aria-label="Retry loading invoices" style={{display:'inline-flex',alignItems:'center',justifyContent:'center',minWidth:44,minHeight:44,fontWeight:700}}>Retry</a></p>
   :invoiceList.length===0?<p className="muted">No invoices yet — your first invoice appears here after your first payment.</p>:
   <div className="card" style={{padding:8}}>{shownInvoices.map((i:any,ix:number)=>
    <a key={i.id} href={`/dashboard/${encodeURIComponent(storeSlug)}/settings/billing/invoice/${encodeURIComponent(i.id)}`}
     aria-label={`View invoice ${i.number}, ${i.planId} plan, ${i.periodLabel}, ${invoiceStatusLabel(i.status)}, ${i.amountLabel}${(i.refundedMinor||0)>0?`, ${fmt(i.refundedMinor,i.currency||'PKR')} refunded`:''}`} title="View invoice"
     style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',padding:'12px 10px',minHeight:44,textDecoration:'none',color:'inherit',borderBottom:ix<shownInvoices.length-1?'1px solid rgba(0,0,0,.07)':'none'}}>
     <span style={{minWidth:0,overflowWrap:'anywhere'}}><b>{i.number} ›</b>
      <span className="muted" style={{display:'block',fontSize:13,textTransform:'capitalize'}}>
       {i.planId} · {i.periodLabel}</span></span>
     <span style={{display:'inline-flex',gap:8,alignItems:'center',flexWrap:'wrap'}}>
      <span className="pill" style={{textTransform:'capitalize'}}>{invoiceStatusLabel(i.status)}</span>
      {/* Refunded amount was loaded but never shown: a partially
          refunded invoice read as the full amount beside the pill. */}
      <span style={{display:'grid',justifyItems:'end'}}><b>{i.amountLabel}</b>
       {(i.refundedMinor||0)>0&&<span className="muted" style={{fontSize:12.5}}>
        − {fmt(i.refundedMinor,i.currency||'PKR')} refunded
        {/* Net kept: amount + refund alone left the seller doing
            maths to learn what Storvia actually kept. */}
        {Number.isFinite(i.amountMinor)&&Number.isFinite(i.refundedMinor)
         ?` · ${fmt(Math.max(i.amountMinor-i.refundedMinor,0),i.currency||'PKR')} kept`:''}</span>}</span></span>
    </a>)}
   {invoiceList.length>6&&<button type="button" className="btn secondary"
    style={{minHeight:44,margin:6}} aria-expanded={showAllInvoices}
    onClick={()=>setShowAllInvoices(v=>!v)}>
    {showAllInvoices?'Show fewer invoices':`Show all ${invoiceList.length} invoices`}</button>}
   </div>}
  <h2 style={{marginTop:28}}>Export data</h2>
  {/* Visible, not title-only: phones have no hover, and a tap here
      downloads a file straight away (easy to miss on mobile). */}
  {/* Zip vs JSON was title-only (no hover on phones): say which is the
      backup a seller wants and which is the developer file. */}
  <p className="muted" style={{margin:'0 0 10px'}}>Tap one — the file downloads to this device. CSV files open in Excel; the zip is your full backup; JSON is for developers.</p>
  <p style={{display:'flex',gap:8,flexWrap:'wrap'}}>
   <a className="btn secondary small" download style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/api/dashboard/${encodeURIComponent(storeSlug)}/export-products`} onClick={()=>toast.success('Preparing download: Products CSV — check your downloads; if nothing arrives, tap again.')} title="Download products as CSV (opens in Excel)">Products CSV</a>
   <a className="btn secondary small" download style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/api/dashboard/${encodeURIComponent(storeSlug)}/export-orders`} onClick={()=>toast.success('Preparing download: Orders CSV — check your downloads; if nothing arrives, tap again.')} title="Download orders as CSV (opens in Excel)">Orders CSV</a>
   <a className="btn secondary small" download style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/api/dashboard/${encodeURIComponent(storeSlug)}/export-customers`} onClick={()=>toast.success('Preparing download: Customers CSV — check your downloads; if nothing arrives, tap again.')} title="Download customers as CSV (opens in Excel)">Customers CSV</a>
   <a className="btn secondary small" download style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/api/dashboard/${encodeURIComponent(storeSlug)}/export-all?format=zip`} onClick={()=>toast.success('Preparing download: All data (.zip) — check your downloads; if nothing arrives, tap again.')} title="Download everything in one zip file">All data (.zip)</a>
   <a className="btn secondary small" download style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/api/dashboard/${encodeURIComponent(storeSlug)}/export-all`} onClick={()=>toast.success('Preparing download: Developer export (.json) — check your downloads; if nothing arrives, tap again.')} title="Download everything as JSON (for developers)">Developer export (.json)</a>
  </p>
</div>;
}
