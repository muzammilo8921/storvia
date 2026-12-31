'use client';
import {useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {PLAN_PRICES} from '@/lib/plan-catalogue';
import {toast} from './toast';
import {formatMoney} from '@/lib/markets';
import {isValidCurrency} from '@/lib/countries';
import {BillingActions} from '@/components/billing-actions';
import {ExportAllButton} from '@/components/export-all-button';

/** Billing page body — presentational only. The server page loads
 *  plan/invoice/payment state and passes it in, so this exact UI can
 *  be rendered (and screenshot-verified) with sample data. */
export type BillingInvoice={id:string;number:string;planId:string;
 periodLabel:string;amountLabel:string;amountMinor?:number;status?:string;refundedMinor?:number;currency?:string};
/* Wrong-type fields (number/ref:{...}) crashed Billing ERROR 500
   (next44 probe). Only text survives. */
const txt=(v:any,fb='')=>typeof v==='string'?v
 :typeof v==='number'&&Number.isFinite(v)?String(v):fb;
export const invoiceStatusLabel=(status?:string,amountMinor?:number,refundedMinor?:number,currency?:string):string=>{const s=typeof status==='string'?status.trim().toLowerCase():'';
 /* Currency "XX" read Paid beside invented "XX 1499.00"; a missing
    currency invented Rs (next69 probe). Unknown money, unknown
    status — only a real currency code may name it. */
 if(currency!==undefined&&!isValidCurrency(typeof currency==='string'?currency:''))return 'Status unknown'; /* " VERIFIED " read "Verified" not "Paid" (next49) */
 /* Status "paid" with the full amount refunded read Paid beside
    "Rs 0 kept" (next66 probe) — the money wins over the label. */
 /* Negative/string refund, or a refund on a Rs 0 invoice, read
    Paid with no refund line (next67 probe) — money unknown
    means the status is unknown, not Paid. */
 if(refundedMinor!=null&&refundedMinor!==0
  &&(!Number.isFinite(refundedMinor)||(refundedMinor as number)<0
   ||!Number.isFinite(amountMinor)||(amountMinor as number)<=0))
  return 'Status unknown';
 /* Amount itself corrupt (negative / string / fractional minor
    units) read Paid beside "—" or an invented "Rs 3,499.01"
    (next68 probe) — unknown money means unknown status. */
 /* Amount 1e21 minor read Paid beside "Rs 10,000,000,000,000,000,000"
    (next72 probe) — a plan invoice above Rs 10,000,000 is corrupt
    money, unknown status (owner twin). */
 if(amountMinor!=null&&(!Number.isInteger(amountMinor)||(amountMinor as number)<0
  ||(amountMinor as number)>1000000000))
  return 'Status unknown';
 /* Amount missing entirely (or Rs 0) read "Paid" beside "—"
    (next74 probe) — a plan invoice with no money is unknown,
    not Paid. Only called with the invoice amount. */
 if(amountMinor==null||amountMinor===0)return 'Status unknown';
 if(refundedMinor!=null&&!Number.isInteger(refundedMinor))
  return 'Status unknown';
 /* Refund ABOVE the invoice total read "Refunded" beside
    "refund amount unknown" (next70 probe) — money that cannot
    be right means the status is unknown, not Refunded. */
 if(Number.isFinite(amountMinor)&&Number.isFinite(refundedMinor)
  &&(amountMinor as number)>0&&(refundedMinor as number)>(amountMinor as number))
  return 'Status unknown';
 if(Number.isFinite(amountMinor)&&Number.isFinite(refundedMinor)
  &&(amountMinor as number)>0&&(refundedMinor as number)>0)
  return (refundedMinor as number)>=(amountMinor as number)?'Refunded'
   :(s==='paid'||s==='verified')?'Partially refunded':invoiceStatusLabel(status);
 /* Corrupt status 'paid_in_full_now' printed raw as fact and a real
    'paid' never read Paid (next58 probe) \u2014 known statuses only. */
 return s==='verified'||s==='paid'?'Paid'
 :s==='refunded'?'Refunded':s==='partially_refunded'?'Partially refunded'
 :s==='pending'||s==='confirming'?'Confirming'
 :['failed','cancelled','canceled','expired','disputed'].includes(s)
 ?s.replace(/^\w/,c=>c.toUpperCase()):'Status unknown';};
export type BillingPending={planId:string;manualReference?:string|null;
 sentLabel:string};

export function BillingView({storeSlug:storeSlugRaw,planLine,businessCountry:businessCountryRaw,hosted:hostedRaw,
 banner,paused:pausedRaw,deletionLabel,pending:pendingRaw,paid,subscribed:subscribedRaw,currentPlan:currentPlanRaw,cancelled:cancelledRaw,pastDue:pastDueRaw,ended:endedRaw,invoices,invoicesError:invoicesErrorRaw,pendingError:pendingErrorRaw,canManagePlan:canManagePlanRaw}:{
 storeSlug:string;planLine:string;businessCountry?:string;hosted:boolean;
 banner?:string|null;paused?:boolean;deletionLabel?:string|null;
 pending?:BillingPending|null;paid?:string;subscribed:boolean;
 currentPlan:string;cancelled?:boolean;pastDue?:boolean;ended?:boolean;invoices:BillingInvoice[];invoicesError?:boolean;pendingError?:boolean;canManagePlan?:boolean}){
 /* formatMoney throws on a non-finite amount: a corrupt refundedMinor
    (Infinity) crashed the whole Billing page (next42 probe). */
 /* String flags ("false") are truthy: hosted/subscribed "false"
    showed Switch on both cards, country "pk" hid the Pakistan
    card (next45 probe). Only real booleans/objects count. */
 const storeSlug=txt(storeSlugRaw).trim();
 /* " pk " hid the Pakistan card, " growth " offered Switch to the
    plan already paid for, paid " confirming " hid the confirming
    line (next50 probe). Trim/case-normalise; " TRUE "/1 count. */
 const businessCountry=txt(businessCountryRaw).trim().toUpperCase();
 const yes=(v:any)=>v===true||v===1||(typeof v==='string'&&['true','1'].includes(v.trim().toLowerCase()));
 const hosted=yes(hostedRaw),subscribed=yes(subscribedRaw);
 const paused=yes(pausedRaw),cancelled=yes(cancelledRaw);
 const pastDue=yes(pastDueRaw),ended=yes(endedRaw);
 const invoicesError=yes(invoicesErrorRaw),pendingError=yes(pendingErrorRaw);
 /* dec31-next146: plan pay/switch/cancel API is store-owner only,
    but admins got the same buttons and a 403 on tap. Fail closed:
    no prop = no pay buttons (invoices/export are owner/admin). */
 const canPay=yes(canManagePlanRaw);
 const pending=pendingRaw&&typeof pendingRaw==='object'&&!Array.isArray(pendingRaw)?pendingRaw:null;
 const currentPlan=txt(currentPlanRaw).trim().toLowerCase();
 const paidState=txt(paid).trim().toLowerCase();
 /* currency:{...} printed invented "Rs" refund amounts (next54
    probe; plan-invoice got this guard in next49, the list did not):
    only a real currency code may name the money. */
 const fmt=(minor:number,currency:any)=>Number.isInteger(minor)&&minor>=0&&minor<=1000000000
  &&typeof currency==='string'&&isValidCurrency(currency)?formatMoney(minor,currency.trim()):'—';
 const [showAllInvoices,setShowAllInvoices]=useState(false);
 /* Stale tab (next95 probe): seller pays, leaves this tab open,
    returns hours later — "Payment confirming — do not pay again"
    (or old trial days) stayed forever though the payment had
    verified/paused meanwhile; nothing refetched. On return after
    a minute away (or a back/forward-cache restore) refresh the
    server truth. Quick app-switches do not refetch. */
 const router=useRouter();const hiddenAt=useRef(0);
 useEffect(()=>{const onVis=()=>{if(document.hidden){hiddenAt.current=Date.now();return;}
   if(hiddenAt.current&&Date.now()-hiddenAt.current>60000)router.refresh();
   hiddenAt.current=0;};
  const onShow=(e:PageTransitionEvent)=>{if(e.persisted)router.refresh();};
  document.addEventListener('visibilitychange',onVis);
  window.addEventListener('pageshow',onShow);
  return()=>{document.removeEventListener('visibilitychange',onVis);
   window.removeEventListener('pageshow',onShow);};},[router]);
 /* A null invoice entry crashed Billing on i.id (next43 probe);
    an entry with no id is a dead invoice link. Drop both. */
 /* Duplicate/object invoice ids made duplicate rows and
    "[object Object]" links — text ids, first per id wins. */
 const seenInv=new Set<string>();const seenNum=new Set<string>();
 /* Same invoice number under two ids rendered two INV-1 rows, the
    second with an invented "Rs 999,999" label (next54 probe) —
    first per id AND per number wins. */
 const invoiceList=Array.isArray(invoices)
  ?invoices.filter((i:any)=>{if(!i||typeof i!=='object'
   ||!(typeof i.id==='string'||typeof i.id==='number')||!String(i.id)
   ||seenInv.has(String(i.id)))return false;
   const num=txt(i.number).trim().toLowerCase();
   if(num&&seenNum.has(num))return false;
   seenInv.add(String(i.id));if(num)seenNum.add(num);return true;}):[];
 /* amountLabel is a rendered string: a corrupt one ("Rs 999,999")
    printed as fact beside the real amountMinor (next54 probe).
    The stored amount wins; the label is only a fallback when the
    amount itself is unknown. */
 /* Label fallback printed a corrupt 'Rs 999,999' when amountMinor
    itself was corrupt (next58 probe) \u2014 the server always sends
    amountMinor, so unknown amount is \u2014, never a stored string. */
 const invAmount=(i:any)=>Number.isInteger(i.amountMinor)&&i.amountMinor>=0
  ?fmt(i.amountMinor,i.currency):'—';
 const shownInvoices=showAllInvoices?invoiceList:invoiceList.slice(0,6);
 /* Corrupt stored strings printed as fact (next64 probe): banner
    8x "JazzCash Rs 999,999 refunded", deletionLabel "Data kept
    until Rs 999,999 refunded via JazzCash", 300-char ref, 200-char
    invoice number, periodLabel "Rs 999,999 Paid Already Forever".
    Server labels are capped; only real date labels may print
    (sentLabel got this guard in next57/58, these had not). */
 /* Shape-only date check printed "99 Zzz 9999", "31 Feb 2026"
    and a reversed period as fact (next70 probe) — only a real
    calendar date may print, and a period must not run backwards. */
 const parseDayLabel=(v:any)=>{if(typeof v!=='string')return null;
  const m=/^(\d{1,2}) ([A-Z][a-z]{2}) (\d{4})$/.exec(v.trim());if(!m)return null;
  const mon=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
   .indexOf(m[2]);if(mon<0)return null;
  const d=new Date(Date.UTC(+m[3],mon,+m[1]));
  /* "sent 1 Jan 1970" / a 1970 invoice period printed as fact
     (next76 probe; owner day() already floors at 2000). */
  return +m[3]>=2000&&d.getUTCFullYear()===+m[3]&&d.getUTCMonth()===mon
   &&d.getUTCDate()===+m[1]?d:null;};
 /* Real calendar dates, but in the wrong direction, printed as
    fact (next71 probe): payment "sent 27 Jun 2027", a Paid
    invoice period starting next year, "Data kept until
    1 Jan 2020". Sent/period-start cannot be future; a
    data-kept date cannot already be past. */
 const dateLabel=(v:any)=>{const d=parseDayLabel(v);
  return d&&d.getTime()<=Date.now()+86400_000?(v as string).trim():'';};
 const delDate=parseDayLabel(deletionLabel);
 /* "Data kept until 1 Jan 2099" printed as fact (next76 probe)
    — data is kept 90 days, so a date years out is corrupt. */
 const delLabel=delDate&&delDate.getTime()>=Date.now()-86400_000
  &&delDate.getTime()<=Date.now()+366*86400_000
  ?(deletionLabel as string).trim():'';
 const periodLabelOf=(i:any)=>{const t=txt(i.periodLabel).trim();
  const m=/^(\d{1,2} [A-Z][a-z]{2} \d{4}) [\u2013-] (\d{1,2} [A-Z][a-z]{2} \d{4})$/.exec(t);
  if(!m)return '';
  const a=parseDayLabel(m[1]),b=parseDayLabel(m[2]);
  /* Period "1 Dec 2026 – 1 Dec 2099" printed as fact (next72
     probe): a monthly plan period cannot run years. */
  return a&&b&&b>=a&&a.getTime()<=Date.now()+86400_000
   &&b.getTime()-a.getTime()<=62*86400_000?t:'';};
 const bannerTxt=txt(banner).trim().slice(0,300);
 const planLineTxt=txt(planLine).trim().slice(0,300);
 /* next94 RTL probe: English-only panels under Urdu dir=rtl
    mangled punctuation/arrows (".not affected", "‹ Ask support").
    dir=ltr inside (same on themes/editor/features/invoice/owner);
    Urdu store names still bidi-render. */
 return <div dir="ltr">
  <h1>Billing</h1>
  {/* Pending payment wins the headline: "grace days left to choose
      a plan" above a "do not pay again" card urged the opposite. */}
  <p className="card" role="status" style={{fontWeight:700,fontSize:16}}>{pending?'Payment confirming — your store stays live while we verify.':planLineTxt||'Your plan'}</p>
  {businessCountry==='PK'&&<section className="card" aria-label="Paying from Pakistan" style={{borderColor:'rgba(217,119,6,.55)'}}>
   <h2 style={{marginTop:0}}>Paying from Pakistan</h2>
   <p style={{marginBottom:0}}>No Pakistan bank, JazzCash, Easypaisa or Raast option is connected for plan payment yet — there is no account or number to send plan money to.
   {hosted?(canPay?' The only way to pay today is card (Stripe) below.':' Ask the store owner to pay by card (Stripe).'):' Card (Stripe) payment is not switched on yet either, so a plan cannot be bought today.'}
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
  {bannerTxt&&!(pending&&bannerTxt.startsWith('Payment received'))&&<p className="card" role="status">{bannerTxt}
   {/* Data-kept line only when actually paused: on a cancelled-but-
       still-Live plan it read as if the store had already paused. */}
   {paused?(delLabel?` Data kept until ${delLabel}.`:' Data kept 90 days after pause.'):''}
   {/* Past-due banner says ask support — give the door, not just
       words. PK sellers already have it in the Pakistan card above. */}
   {pastDue&&businessCountry!=='PK'&&<><br/><a href="/support" style={{display:'inline-flex',alignItems:'center',minHeight:44,fontWeight:700}}>Ask support about paying ›</a></>}</p>}
  {/* Paused with no banner (planLine carries the pause message):
      the data-kept date must still show. */}
  {!bannerTxt&&paused&&<p className="card" role="status">{delLabel?`Data kept until ${delLabel}.`:'Data kept 90 days after pause.'}</p>}
  {pendingError&&<p className="card" role="alert">Payment status could not be loaded — this does not mean nothing is pending.<br/><a href="" aria-label="Retry loading payment status" style={{display:'inline-flex',alignItems:'center',justifyContent:'center',minWidth:44,minHeight:44,fontWeight:700}}>Retry</a></p>}
  {/* Long payment refs must wrap, not push the card sideways on phones. */}
  {/* sentLabel:123 printed "sent 123" as fact (next57 probe) — only a real date label may print. */}
  {pending&&<p className="card" role="status" style={{overflowWrap:'anywhere'}}>Payment confirming: {txt(pending.planId).trim().toLowerCase()==='growth'?'Growth plan':txt(pending.planId).trim().toLowerCase()==='pro'?'Pro plan':'plan'}
   {txt(pending.manualReference).trim()?` · Ref ${txt(pending.manualReference).trim().slice(0,64)}`:''} · sent {dateLabel(pending.sentLabel)||'date unknown'}{/* garbage sentLabel printed as the sent date (next58) */}.
   Your store stays live while we verify. Do not pay again — this payment is already being checked.
   {/* The ref had to be retyped into a bank/support chat by eye
       (next90 probe: no copy door) — one tap, honest failure. */}
   {txt(pending.manualReference).trim()&&<>{' '}<button type="button" className="btn small secondary" style={{minHeight:44}}
    aria-label={`Copy payment reference ${txt(pending.manualReference).trim().slice(0,64)}`}
    onClick={async()=>{const ref=txt(pending.manualReference).trim().slice(0,64);
     try{await navigator.clipboard.writeText(ref);toast.success('Reference copied.')}
     catch{const ta=document.createElement('textarea');ta.value=ref;document.body.appendChild(ta);ta.select();
      /* execCommand returns false when blocked, it does not throw:
         "Reference copied." showed with nothing copied (next99). */
      try{if(!document.execCommand('copy'))throw new Error('blocked');toast.success('Reference copied.')}
      catch{toast.error('Copy failed — the reference is shown above.')}ta.remove();}}}>Copy ref</button></>}</p>}
  {paidState==='confirming'&&!pending&&!bannerTxt.startsWith('Payment received')&&<p className="card" role="status">Payment received. Confirming… your store stays live.</p>}
  {/* Cancelled checkout + a payment already confirming: "store is
      unchanged" beside "do not pay again" invited a second payment. */}
  {paidState==='cancelled'&&!pending&&<p className="card" role="status">Payment cancelled. Your store is unchanged.</p>}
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
   :!canPay?'' /* owner-only card below says it once */
   :paused?' Pay a plan to go Live again.'
   :ended?' Pay a plan to keep your store Live.'
   /* Cannot buy at all (card off, not subscribed): "Cancel anytime"
      under the prices read as if a paid plan were already running
      and cancellable — the Pakistan/no-payment card above is the
      honest line for this state, so add nothing here. */
   :!subscribed?''
   /* Subscribed but currentPlan corrupt/unknown ("enterprise"):
      both cards offered Switch, no Current/Cancel anywhere, and
      "Cancel anytime" claimed a cancellable plan (next65 probe). */
   :!['growth','pro'].includes(currentPlan)?' Your current plan could not be loaded — reload before paying or switching.'
   :' Cancel anytime; your store stays Live until the paid period ends.'}</span></p> {/* free-month seller read "Cancel anytime" with nothing to cancel (next49) */}
  {!canPay&&<p className="card" role="status" style={{margin:'14px 0 0',fontWeight:700}}>Plan payment is store-owner only. Ask the store owner to pay a plan, switch or cancel — invoices and export below still work for you.</p>}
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
     {canPay?<BillingActions slug={storeSlug} planId={planId} hosted={hosted} current={subscribed&&currentPlan===planId} subscribed={subscribed} cancelled={cancelled} pastDue={pastDue} ended={ended} pendingPlan={txt(pending?.planId).trim().toLowerCase()||(pending||paidState==='confirming'?'confirming':subscribed&&!['growth','pro'].includes(currentPlan)?'unknown':'')} /* confirming return with no pending row still offered Switch — double-pay door (next50); a pending row with a corrupt/blank planId offered Pay/Switch under "do not pay again" (next57 probe) */
      priceLabel={`${fmt(PLAN_PRICES[planId].amountMinor,PLAN_PRICES[planId].currency)}/month`}/>
     :subscribed&&currentPlan===planId?<p style={{margin:'10px 0 0'}}><span className="pill">✓ Current plan</span></p>:null}
    </div>))}
  </div>
  <h2 style={{marginTop:28}}>Invoices</h2>
  {invoicesError?<p className="card" role="alert">Invoices could not be loaded — they are not deleted.<br/><a href="" aria-label="Retry loading invoices" style={{display:'inline-flex',alignItems:'center',justifyContent:'center',minWidth:44,minHeight:44,fontWeight:700}}>Retry</a></p>
   :invoiceList.length===0?<p className="muted">No invoices yet — your first invoice appears here after your first payment.</p>:
   <div className="card" style={{padding:8}}>{shownInvoices.map((i:any,ix:number)=>
    <a key={i.id} href={storeSlug?`/dashboard/${encodeURIComponent(storeSlug)}/settings/billing/invoice/${encodeURIComponent(i.id)}`:undefined}
     aria-label={`View invoice ${txt(i.number).trim().slice(0,40)||'invoice'}${['growth','pro'].includes(txt(i.planId).trim().toLowerCase())?`, ${txt(i.planId).trim().toLowerCase()} plan`:''}${periodLabelOf(i)?`, ${periodLabelOf(i)}`:''}, ${invoiceStatusLabel(i.status,i.amountMinor,i.refundedMinor,i.currency)}, ${invAmount(i)}${Number.isInteger(i.refundedMinor)&&i.refundedMinor>0&&typeof i.currency==='string'&&isValidCurrency(i.currency)&&!(Number.isFinite(i.amountMinor)&&i.refundedMinor>i.amountMinor)?`, ${fmt(i.refundedMinor,i.currency)} refunded`:i.refundedMinor!=null&&i.refundedMinor!==0?', refund amount unknown':''}`} title="View invoice"
     style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',padding:'12px 10px',minHeight:44,textDecoration:'none',color:'inherit',borderBottom:ix<shownInvoices.length-1?'1px solid rgba(0,0,0,.07)':'none'}}>
     <span style={{minWidth:0,overflowWrap:'anywhere'}}><b>{txt(i.number).trim().slice(0,40)||'Invoice'} ›</b>
      {/* Blank plan+period rendered a bare "·" row (next54 probe). */}
      <span className="muted" style={{display:'block',fontSize:13,textTransform:'capitalize'}}>
       {/* Unknown planId 'enterprise' printed as a real plan in the list (next58; invoice page fixed next55) */}{[['growth','pro'].includes(txt(i.planId).trim().toLowerCase())?txt(i.planId).trim().toLowerCase():'',periodLabelOf(i)].filter(Boolean).join(' · ')||'Plan invoice'}</span></span>
     <span style={{display:'inline-flex',gap:8,alignItems:'center',flexWrap:'wrap'}}>
      <span className="pill" style={{textTransform:'capitalize'}}>{invoiceStatusLabel(i.status,i.amountMinor,i.refundedMinor,i.currency)}</span>
      {/* Refunded amount was loaded but never shown: a partially
          refunded invoice read as the full amount beside the pill. */}
      <span style={{display:'grid',justifyItems:'end'}}><b>{invAmount(i)}</b>
       {/* String refund read "− — refunded"; refund above the
           invoice total read "− Rs 2,000 refunded · Rs 0 kept" on
           a Rs 1,499 invoice (next45). Unknown stays unknown. */}
       {/* Negative/string refund was silently dropped (owner list
           says refund unknown since next55) — say it here too. */}
       {i.refundedMinor!=null&&i.refundedMinor!==0
        &&!(Number.isFinite(i.refundedMinor)&&i.refundedMinor>0)
        &&<span className="muted" style={{fontSize:12.5}}>refund amount unknown</span>}
       {/* Fractional refund aria read "— refunded" beside visible
           "refund amount unknown" (next73 probe) — aria integer-only.
           Fractional refund (100.5) printed "− — refunded · — kept"
           (next72 probe) — unknown stays unknown, like the label. */}
       {Number.isFinite(i.refundedMinor)&&i.refundedMinor>0&&!Number.isInteger(i.refundedMinor)
        &&<span className="muted" style={{fontSize:12.5}}>refund amount unknown</span>}
       {/* Integer refund in a corrupt currency ("XX") printed
           "− — refunded · — kept" (next78 probe; fractional twin
           next72) — unknown money stays unknown. */}
       {Number.isInteger(i.refundedMinor)&&i.refundedMinor>0&&<span className="muted" style={{fontSize:12.5}}>
        {(Number.isFinite(i.amountMinor)&&i.refundedMinor>i.amountMinor)
         ||!(typeof i.currency==='string'&&isValidCurrency(i.currency))
         ?'refund amount unknown'
         :<>− {fmt(i.refundedMinor,i.currency)} refunded
        {Number.isFinite(i.amountMinor)
         ?` · ${fmt(Math.max(i.amountMinor-i.refundedMinor,0),i.currency)} kept`:''}</>}</span>}</span></span>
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
  <p className="muted" style={{margin:'0 0 10px'}}>Tap one — the file downloads to this device. CSV files open in Excel; the zip is your full backup; JSON is for developers. The full backup asks for your password first.</p>
  {/* No slug: export links pointed at /api/dashboard//export-… and
      downloaded an error page under a "Preparing download" toast. */}
  {!storeSlug?<p className="muted" role="alert">Export could not load for this store — reload the page.</p>
  :<p style={{display:'flex',gap:8,flexWrap:'wrap'}}>
   <a className="btn secondary small" download style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/api/dashboard/${encodeURIComponent(storeSlug)}/export-products`} onClick={()=>toast.info('Preparing download: Products CSV — check your downloads; if nothing arrives, tap again.')} title="Download products as CSV (opens in Excel)">Products CSV</a>
   <a className="btn secondary small" download style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/api/dashboard/${encodeURIComponent(storeSlug)}/export-orders`} onClick={()=>toast.info('Preparing download: Orders CSV — check your downloads; if nothing arrives, tap again.')} title="Download orders as CSV (opens in Excel)">Orders CSV</a>
   <a className="btn secondary small" download style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/api/dashboard/${encodeURIComponent(storeSlug)}/export-customers`} onClick={()=>toast.info('Preparing download: Customers CSV — check your downloads; if nothing arrives, tap again.')} title="Download customers as CSV (opens in Excel)">Customers CSV</a>
   <ExportAllButton slug={storeSlug} format="zip" label="All data (.zip)" title="Download everything in one zip file — needs your password"/>
   <ExportAllButton slug={storeSlug} format="json" label="Developer export (.json)" title="Download everything as JSON (for developers) — needs your password"/>
  </p>}
</div>;
}
