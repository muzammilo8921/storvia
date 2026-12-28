// Printable Storvia plan invoice (platform billing, seller -> Storvia).
// Shared by seller Billing and Owner -> Billing. Print = browser print/PDF,
// same pattern as order documents. No fake tax: taxMinor is shown as stored.
const day = (d: any) =>
  new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
import { formatMoney } from '@/lib/markets';
// Exponent-aware: zero-decimal (CLP/JPY) and 3-decimal (KWD) plan
// currencies must not be divided by 100.
const fmt = (m: number, c = 'PKR') => formatMoney(m, c);

export function PlanInvoice({ invoice, store, payment, backHref, backLabel }: { invoice: any; store: any; payment?: any; backHref?: string; backLabel?: string }) {
  const refunded = payment?.refundedMinor || 0;
  const total = invoice.amountMinor + (invoice.taxMinor || 0);
  const statusLabel = !payment ? 'Status unknown'
    : payment.status === 'verified' ? 'Paid'
    : payment.status === 'refunded' ? 'Refunded'
    : payment.status === 'partially_refunded' ? 'Partially refunded'
    : payment.status === 'pending' ? 'Confirming'
    : String(payment.status).replace(/_/g, ' ').replace(/^\w/, (c: string) => c.toUpperCase());
  const providerLabel = payment?.provider === 'stripe' ? 'Card (Stripe)'
    : payment?.provider ? String(payment.provider).replace(/_/g, ' ').replace(/^\w/, (c: string) => c.toUpperCase()) : '';
  return (
    <div>
      <p className="no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {/* Way back: the invoice page offered only Print — leaving
            meant the browser back button or hunting the sidebar. */}
        {backHref && <a className="btn secondary small" href={backHref}
          style={{minHeight:48,display:'inline-flex',alignItems:'center'}}>← {backLabel || 'Billing'}</a>}
        <button className="btn small" id="print-invoice" type="button" style={{minHeight:48}} aria-label={`Print or save PDF of invoice ${invoice.number}`}>Print / save PDF</button>
      </p>
      <div className="card" style={{ maxWidth: 720 }}>
        <h1 style={{ marginTop: 0 }}>Storvia invoice</h1>
        <p className="muted">
          Invoice {invoice.number} · Issued {day(invoice.issuedAt)} ·{' '}
          <b style={{ textTransform: 'capitalize' }}>{statusLabel}</b>
        </p>
        <table className="table" style={{width:'100%',tableLayout:'fixed',overflowWrap:'anywhere'}}>
          <tbody>
            <tr><td>Store</td><td><b>{store?.name}</b> <span className="muted">/s/{store?.slug}</span></td></tr>
            <tr><td>Plan</td><td style={{ textTransform: 'capitalize' }}>{invoice.planId} — everything included</td></tr>
            <tr><td>Period</td><td>{day(invoice.periodStartsAt)} – {day(invoice.periodEndsAt)}</td></tr>
            <tr><td>Amount</td><td>{fmt(invoice.amountMinor, invoice.currency)}</td></tr>
            <tr><td>Tax</td><td>{fmt(invoice.taxMinor || 0, invoice.currency)}</td></tr>
            <tr><td><b>{payment?.status === 'verified' ? 'Total paid' : 'Total'}</b></td><td><b>{fmt(total, invoice.currency)}</b></td></tr>
            {/* Refunded amount itself was missing here (the Billing list
                shows it): Total + Net alone left the seller doing maths
                to learn what came back. */}
            {refunded > 0 && (
              <tr><td>Refunded</td><td>− {fmt(refunded, invoice.currency)}</td></tr>
            )}
            {refunded > 0 && (
              <tr><td>Net after refund</td><td>{fmt(Math.max(0, total - refunded), invoice.currency)}</td></tr>
            )}
            {/* No blank Payment row when there is no provider/ref to name. */}
            {payment && (providerLabel || payment.manualReference) && (
              <tr>
                <td>Payment</td>
                <td>
                  {/* Status already named at the top — don't repeat the
                      raw word ("verified") a second time here. */}
                  {providerLabel}
                  {payment.manualReference ? ` · Ref ${payment.manualReference}` : ''}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <p className="muted" style={{ fontSize: 13 }}>
          Storvia platform plan billing. Keep this invoice for your records.
        </p>
      </div>
      <script
        dangerouslySetInnerHTML={{
          __html: `document.getElementById('print-invoice')?.addEventListener('click',()=>window.print())`,
        }}
      />
    </div>
  );
}
