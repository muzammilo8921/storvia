import Link from 'next/link';
import { money, parseJSON } from '@/lib/utils';
import { normalizeTaxSettings } from '@/lib/tax-settings';
import { paymentMethodLabel } from '@/lib/order-detail';

// Printable packing slip / invoice (parity). Server-rendered from the stored
// order snapshot; browser print -> PDF, no PDF lib (same as credit note).
// Packing slip hides line prices (warehouse copy) but shows the COD amount
// to collect; invoice shows full money + store tax ID.
export function OrderDocument({ kind, slug, store, order }: {
  kind: 'packing-slip' | 'invoice'; slug: string;
  store: { name: string; settings: string };
  order: any;
}) {
  const settings: any = parseJSON(store.settings, {});
  const tax = normalizeTaxSettings(settings);
  const cur = order.currency || settings.currency || 'Rs';
  const isInvoice = kind === 'invoice';
  const isCod = (order.paymentMethod || 'cod') === 'cod';
  const isDraft = order.status === 'draft';
  const addr = [order.address, order.city, order.province, order.postalCode].filter(Boolean).join(', ');
  return (
    <div style={{ maxWidth: 720 }}>
      <p className="no-print">
        <Link href={`/dashboard/${slug}/orders/${order.id}`}>← Order {order.number}</Link>{' '}
        <button className="btn small" type="button" id="print-doc">Print / save PDF</button>{' '}
        <Link className="btn secondary small"
          href={`/dashboard/${slug}/orders/${order.id}/${isInvoice ? 'packing-slip' : 'invoice'}`}>
          {isInvoice ? 'Packing slip' : 'Invoice'}</Link>
      </p>
      <div className="card">
        <h1 style={{ marginTop: 0 }}>
          {isDraft ? (isInvoice ? 'Draft invoice' : 'Draft packing slip')
            : isInvoice ? 'Invoice' : 'Packing slip'} {order.number}
        </h1>
        {isDraft && <p role="note" style={{ border: '1px dashed #d97706', color: '#92400e',
          borderRadius: 10, padding: '8px 12px', fontWeight: 600 }}>
          DRAFT — not a tax invoice and not paid. Prices/stock are confirmed when
          this draft is converted to an order.
        </p>}
        <p className="muted">
          <b>{store.name}</b>
          {settings.address ? <><br />{settings.address}</> : null}
          {settings.phone ? <><br />{settings.phone}</> : null}
          {settings.email ? <><br />{settings.email}</> : null}
          {isInvoice && tax.taxId ? <><br />{tax.taxLabel} ID / NTN: {tax.taxId}</> : null}
        </p>
        <p>
          <b>{isInvoice ? (isDraft ? 'Prepared for' : 'Billed to') : 'Deliver to'}:</b> {order.name}
          {order.phone ? <><br />{order.phone}</> : null}
          {order.email ? <><br />{order.email}</> : null}
          {addr ? <><br />{addr}</> : null}
          {order.pickupLocation ? <><br />Pickup: {order.pickupLocation}</> : null}
        </p>
        <p className="muted">
          Placed {new Date(order.createdAt).toLocaleString()} · Status {order.status}
          {' '}· {paymentMethodLabel(order.paymentMethod)}
          {order.shippingRate ? ` · ${order.shippingRate}${order.shippingZone ? ` (${order.shippingZone})` : ''}` : ''}
          {order.deliveryEstimate ? ` · ${order.deliveryEstimate}` : ''}
        </p>
        <table>
          <thead><tr>
            {!isInvoice && <th aria-label="Packed" />}
            <th style={{ textAlign: 'left' }}>Item</th><th>Qty</th>
            {isInvoice && <><th>Price</th><th>Total</th></>}
          </tr></thead>
          <tbody>
            {order.items.map((i: any) => (
              <tr key={i.id}>
                {!isInvoice && <td style={{ width: 28 }}>☐</td>}
                <td>{i.title}{i.variant ? ` (${i.variant})` : ''}</td>
                <td>{i.quantity}</td>
                {isInvoice && <><td>{money(i.price, cur)}</td><td>{money(i.price * i.quantity, cur)}</td></>}
              </tr>
            ))}
          </tbody>
        </table>
        {isInvoice ? (
          <table style={{ marginTop: 14 }}><tbody>
            <tr><td>Subtotal</td><td>{money(order.subtotal, cur)}</td></tr>
            {order.discount > 0 && <tr><td>Discount{order.discountCode ? ` (${order.discountCode})` : ''}</td><td>-{money(order.discount, cur)}</td></tr>}
            <tr><td>{order.shippingMethod === 'pickup' ? 'Pickup' : 'Shipping'}</td><td>{money(order.shipping, cur)}</td></tr>
            {(order.tax > 0 || order.taxRate > 0) &&
              <tr><td>{order.taxLabel || 'Tax'}{order.taxRate ? ` (${order.taxRate}%)` : ''}{order.taxInclusive ? ' included' : ''}</td>
              <td>{money(order.tax, cur)}</td></tr>}
            <tr><td><b>Total</b></td><td><b>{money(order.total, cur)}</b></td></tr>
            <tr><td>{isDraft ? 'Amount if converted' : isCod ? 'To collect on delivery' : 'Payment status'}</td>
              <td><b>{isDraft || isCod ? money(order.total, cur) : order.paymentStatus}</b></td></tr>
          </tbody></table>
        ) : (
          <p style={{ fontSize: 18, marginTop: 16 }}>
            {isDraft
              ? <>Draft total: <b>{money(order.total, cur)}</b> — do not collect or dispatch yet.</>
              : isCod
              ? <>Collect on delivery: <b>{money(order.total, cur)}</b> (cash)</>
              : <>Payment: <b>{paymentMethodLabel(order.paymentMethod)} · {order.paymentStatus}</b></>}
          </p>
        )}
        {order.note && <p className="muted">Note: {order.note}</p>}
        <p className="muted" style={{ fontSize: 12 }}>
          {store.name} · {order.number} · Thank you for your order.
        </p>
      </div>
      <style>{`@media print{.no-print{display:none}body{background:#fff}}`}</style>
      <script dangerouslySetInnerHTML={{ __html:
        `document.getElementById('print-doc')?.addEventListener('click',()=>window.print())` }} />
    </div>
  );
}
