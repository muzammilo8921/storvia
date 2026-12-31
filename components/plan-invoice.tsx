// Printable Storvia plan invoice (platform billing, seller -> Storvia).
// Shared by seller Billing and Owner -> Billing. Print = browser print/PDF,
// same pattern as order documents. No fake tax: taxMinor is shown as stored.
/* Wrong-type fields crashed the invoice page (next44 ERROR 500). */
const txt = (v: any, fb = '') => typeof v === 'string' ? v
  : typeof v === 'number' && Number.isFinite(v) ? String(v) : fb;
const day = (d: any) => { /* null/0 rendered "1 Jan 1970" (next45) */
  if (d == null || d === '' || d === 0 || typeof d === 'object' || typeof d === 'boolean')
    return 'date unknown';
  const x = new Date(d);
  /* issuedAt:1 rendered "1 Jan 1970" as fact (next47 probe) — no
     Storvia invoice predates 2000, so epoch-ish dates are corrupt. */
  /* issuedAt in year 9999 printed as fact (next48 probe). */
  return isNaN(x.getTime()) || x.getUTCFullYear() < 2000
    || x.getTime() > Date.now() + 366 * 86400_000 ? 'date unknown'
    : x.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); };
import { formatMoney } from '@/lib/markets';
import { isValidCurrency } from '@/lib/countries';
// Exponent-aware: zero-decimal (CLP/JPY) and 3-decimal (KWD) plan
// currencies must not be divided by 100.
/* formatMoney throws on a non-finite amount: one invoice row with a
   missing amountMinor crashed the whole invoice page (owner billing
   already guards this). Show — for that amount instead. */
/* currency:{...} printed invented "Rs" amounts (next49 probe):
   only a real currency code may name the money. */
/* Fractional/huge minor units and currency "XX" (or a missing
   currency inventing Rs) printed as fact beside "Paid" (next77
   probe; the Billing list got these guards in next68-74, the
   invoice itself had not) — unknown money is —, never invented. */
const fmt = (m: number, c: any) => Number.isInteger(m) && m >= 0 && m <= 1000000000
  && typeof c === 'string' && isValidCurrency(c) ? formatMoney(m, c.trim()) : '—';
const cap = (v: any, n: number, fb = '') => txt(v).trim().slice(0, n) || fb;
/* An invoice cannot be issued in the future (day() allows +366d
   for a period end). */
const dayPast = (d: any) => { const x = new Date(d);
  return day(d) === 'date unknown' || x.getTime() > Date.now() + 86400_000
    ? 'date unknown' : day(d); };

export function PlanInvoice({ invoice: invoiceRaw, store, payment, backHref, backLabel }: { invoice: any; store: any; payment?: any; backHref?: string; backLabel?: string }) {
  const invoice = invoiceRaw && typeof invoiceRaw === 'object' ? invoiceRaw : {};
  /* Missing refund is 0; a corrupt (Infinity/NaN) refund was silently
     dropped, so the invoice read as fully kept. Unknown = —. */
  /* Negative refund was silently dropped (rows hidden), so the
     invoice read as fully kept (next46 probe). Unknown = —. */
  const refunded = payment?.refundedMinor == null ? 0
    : Number.isInteger(payment.refundedMinor) && payment.refundedMinor >= 0
      && payment.refundedMinor <= 1000000000
      ? payment.refundedMinor : NaN;
  /* Missing tax is 0; a corrupt (NaN) tax read as "Rs 0" and was
     silently dropped from the total. Unknown tax = unknown total. */
  /* Negative tax/amount read as real money ("Tax Rs -50",
     next45) — corrupt money is unknown, not a discount. */
  /* Tax above the plan amount (Rs 999,990 tax on Rs 1,499) printed
     a million-rupee total as fact (next55 audit) — unknown. */
  const tax = invoice.taxMinor == null ? 0
    : Number.isInteger(invoice.taxMinor) && invoice.taxMinor >= 0
      && !(Number.isFinite(invoice.amountMinor) && invoice.taxMinor > invoice.amountMinor)
      ? invoice.taxMinor : NaN;
  const amountOk = Number.isInteger(invoice.amountMinor) && invoice.amountMinor > 0
    && invoice.amountMinor <= 1000000000
    && typeof invoice.currency === 'string' && isValidCurrency(invoice.currency);
  const total = (amountOk ? invoice.amountMinor : NaN) + tax;
  const refundUnknown = Number.isNaN(refunded)
    || (Number.isFinite(total) ? refunded > total
      : Number.isFinite(invoice.amountMinor) && refunded > invoice.amountMinor);
  /* status "VERIFIED" read as a raw shout, not "Paid" (next47). */
  const statusKey = txt(payment?.status).trim().toLowerCase();
  /* 'paid' never read Paid; corrupt statuses printed raw (next58). */
  /* "Paid" beside a fractional/XX amount, a future issue date and
     a full refund read as money kept (next77 probe) — unknown or
     fully-refunded money is not Paid (Billing list, next66-74). */
  const statusLabel = !amountOk || Number.isNaN(tax) || refundUnknown
    || (refunded > 0 && Number.isFinite(total) && refunded >= total
      && !(statusKey === 'refunded' || statusKey === 'partially_refunded'))
    ? (refunded > 0 && Number.isFinite(total) && refunded >= total && amountOk
      ? 'Refunded' : 'Status unknown')
    : refunded > 0 && (statusKey === 'verified' || statusKey === 'paid')
    ? 'Partially refunded'
    : statusKey === 'verified' || statusKey === 'paid' ? 'Paid'
    : statusKey === 'refunded' ? 'Refunded'
    : statusKey === 'partially_refunded' ? 'Partially refunded'
    : statusKey === 'pending' || statusKey === 'confirming' ? 'Confirming'
    : ['failed','cancelled','canceled','expired','disputed'].includes(statusKey)
      ? statusKey.replace(/^\w/, (c: string) => c.toUpperCase())
    : 'Status unknown';
  /* Corrupt provider printed an invented payment method on the
     invoice ("Jazzcash fake gateway xyz", next60 probe) — only
     real providers may name how a plan was paid. Pakistan bank/
     wallet plan payment is not connected. */
  const providerLabel = ({stripe:'Card (Stripe)',safepay:'Safepay',payfast:'PayFast',
    bank_transfer:'Bank transfer',manual:'Manual payment'} as Record<string,string>)
    [txt(payment?.provider).trim().toLowerCase()] || '';
  return (
    <div dir="ltr">
      <p className="no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {/* Way back: the invoice page offered only Print — leaving
            meant the browser back button or hunting the sidebar. */}
        {/* //evil.invalid starts with '/' too — protocol-relative
            back link left Storvia entirely (next46 probe). */}
        {typeof backHref === 'string' && /^\/(?![\/\\])/.test(backHref) && <a className="btn secondary small" href={backHref}
          style={{minHeight:48,display:'inline-flex',alignItems:'center'}}>← {cap(backLabel,40,'Billing')}</a>}
        <button className="btn small" id="print-invoice" type="button" style={{minHeight:48}} aria-label={`Print or save PDF of invoice ${cap(invoice.number,40,'invoice')}`}>Print / save PDF</button>
      </p>
      <div className="card" style={{ maxWidth: 720 }}>
        <h1 style={{ marginTop: 0 }}>Storvia invoice</h1>
        <p className="muted">
          Invoice {cap(invoice.number,40,'—')} · Issued {dayPast(invoice.issuedAt)} ·{' '}
          <b style={{ textTransform: 'capitalize' }}>{statusLabel}</b>
        </p>
        <table className="table" style={{width:'100%',tableLayout:'fixed',overflowWrap:'anywhere'}}>
          <tbody>
            <tr><td>Store</td><td><b>{cap(store?.name,80,'—')}</b>{cap(store?.slug,60) && <span className="muted"> /s/{cap(store.slug,60)}</span>}</td></tr>
            {/* Unknown planId ("enterprise") printed as a real Storvia plan
                (next55 probe) — only Growth/Pro exist. */}
            <tr><td>Plan</td><td><span style={{ textTransform: 'capitalize' }}>{['growth','pro'].includes(txt(invoice.planId).trim().toLowerCase())?txt(invoice.planId).trim().toLowerCase():'Plan'}</span> — everything included</td></tr>
            {/* Reversed period (end before start) printed as fact
                (next46 probe) — corrupt dates are unknown. */}
            <tr><td>Period</td><td>{(()=>{const a=new Date(invoice.periodStartsAt),b=new Date(invoice.periodEndsAt);
              /* End null became epoch 1970, so a known start was
                 thrown away as "reversed" (next47 probe). Only two
                 real dates can be reversed. */
              const real=(v:any,x:Date)=>v!=null&&v!==''&&typeof v!=='object'&&typeof v!=='boolean'
                &&!isNaN(x.getTime())&&x.getUTCFullYear()>=2000&&x.getTime()<=Date.now()+366*86400_000; /* start 9999 threw away the known end as "reversed" (next49) */
              /* Future start / a period running years printed as
                 fact (next77 probe; list twin next71-72). */
              return (real(invoice.periodStartsAt,a)&&a.getTime()>Date.now()+86400_000)
                ||(real(invoice.periodStartsAt,a)&&real(invoice.periodEndsAt,b)
                &&(b<a||b.getTime()-a.getTime()>62*86400_000))?'date unknown'
                :`${day(invoice.periodStartsAt)} – ${day(invoice.periodEndsAt)}`;})()}</td></tr>
            <tr><td>Amount</td><td>{fmt(invoice.amountMinor, invoice.currency)}</td></tr>
            <tr><td>Tax</td><td>{fmt(tax, invoice.currency)}</td></tr>
            <tr><td><b>{statusLabel === 'Paid' ? 'Total paid' : 'Total'}</b></td><td><b>{fmt(total, invoice.currency)}</b></td></tr>
            {/* Refunded amount itself was missing here (the Billing list
                shows it): Total + Net alone left the seller doing maths
                to learn what came back. */}
            {/* Refund above the total ("− Rs 2,000" on Rs 1,449)
                is corrupt data, not money back — unknown. */}
            {(refunded > 0 || Number.isNaN(refunded)) && (
              <tr><td>Refunded</td><td>{refundUnknown ? '—' : `− ${fmt(refunded, invoice.currency)}`}</td></tr>
            )}
            {(refunded > 0 || Number.isNaN(refunded)) && (
              <tr><td>Net after refund</td><td>{refundUnknown ? '—' : fmt(Math.max(0, total - refunded), invoice.currency)}</td></tr>
            )}
            {/* No blank Payment row when there is no provider/ref to name. */}
            {payment && (providerLabel || cap(payment.manualReference,64)) && (
              <tr>
                <td>Payment</td>
                <td>
                  {/* Status already named at the top — don't repeat the
                      raw word ("verified") a second time here. */}
                  {providerLabel}
                  {cap(payment.manualReference,64) ? ` · Ref ${cap(payment.manualReference,64)}` : ''}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <p className="muted" style={{ fontSize: 13 }}>
          Storvia platform plan billing. Keep this invoice for your records.
        </p>
      </div>
      {/* .no-print had no print rule on this page (order documents
          carry their own): Back + Print buttons printed on the
          invoice/PDF itself (next87 print-media probe). */}
      <style>{`@media print{.no-print{display:none!important}body{background:#fff}}`}</style>
      <script
        dangerouslySetInnerHTML={{
          /* next101: every invoice tab/PDF was just "Invoice", so a
             seller saving monthly PDFs got identical filenames.
             Name the tab (and the saved PDF) by invoice number. */
          /* Set at print time: a load-time title is overwritten by
             Next's metadata head on hydration (next101 probe). */
          __html: `var t=${JSON.stringify('Storvia invoice ' + cap(invoice.number, 40, ''))}.trim();addEventListener('beforeprint',()=>{document.title=t});document.getElementById('print-invoice')?.addEventListener('click',()=>{document.title=t;window.print()})`,
        }}
      />
    </div>
  );
}
