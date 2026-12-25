// Printable Storvia plan invoice (platform billing, seller -> Storvia).
// Shared by seller Billing and Owner -> Billing. Print = browser print/PDF,
// same pattern as order documents. No fake tax: taxMinor is shown as stored.
const day = (d: any) =>
  new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
import { formatMoney } from '@/lib/markets';
// Exponent-aware: zero-decimal (CLP/JPY) and 3-decimal (KWD) plan
// currencies must not be divided by 100.
const fmt = (m: number, c = 'PKR') => formatMoney(m, c);

export function PlanInvoice({ invoice, store, payment }: { invoice: any; store: any; payment?: any }) {
  const refunded = payment?.refundedMinor || 0;
  return (
    <div>
      <p className="no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn small" id="print-invoice" type="button">Print / save PDF</button>
      </p>
      <div className="card" style={{ maxWidth: 720 }}>
        <h1 style={{ marginTop: 0 }}>Storvia invoice</h1>
        <p className="muted">
          Invoice {invoice.number} · Issued {day(invoice.issuedAt)}
        </p>
        <table className="table">
          <tbody>
            <tr><td>Store</td><td><b>{store?.name}</b> <span className="muted">/s/{store?.slug}</span></td></tr>
            <tr><td>Plan</td><td style={{ textTransform: 'capitalize' }}>{invoice.planId} — everything included</td></tr>
            <tr><td>Period</td><td>{day(invoice.periodStartsAt)} – {day(invoice.periodEndsAt)}</td></tr>
            <tr><td>Amount</td><td>{fmt(invoice.amountMinor, invoice.currency)}</td></tr>
            <tr><td>Tax</td><td>{fmt(invoice.taxMinor || 0, invoice.currency)}</td></tr>
            <tr><td><b>Total paid</b></td><td><b>{fmt(invoice.amountMinor + (invoice.taxMinor || 0), invoice.currency)}</b></td></tr>
            {payment && (
              <tr>
                <td>Payment</td>
                <td style={{ textTransform: 'capitalize' }}>
                  {String(payment.provider).replace('_', ' ')} · {String(payment.status).replace('_', ' ')}
                  {payment.manualReference ? ` · Ref ${payment.manualReference}` : ''}
                  {refunded > 0 ? ` · Refunded ${fmt(refunded, invoice.currency)}` : ''}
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
