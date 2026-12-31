import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { requireStore } from '@/lib/auth';
import { isOwnerAdmin } from '@/lib/tenant';
import { toMajor, reasonLabel } from '@/lib/returns';
import { panelLabel } from '@/components/panel-label';
import { panelDateTime } from '@/components/panel-date';
import { parseJSON } from '@/lib/utils';
import { normalizeTimezone } from '@/lib/analytics-insights';
export const dynamic = 'force-dynamic';
export const metadata={title:'Credit note'}; // dec30-next99 own tab title (was layout default)
// Printable credit note (browser print -> PDF, no PDF lib).
export default async function Page({ params }: { params: Promise<{ storeSlug: string; id: string; refundId: string }> }) {
  const { storeSlug, id, refundId } = await params;
  const ctx = await requireStore(storeSlug);
  if (!ctx) return null;
  const refund: any = await (prisma as any).refund.findFirst({
    where: { id: refundId, storeId: ctx.store.id, orderId: id },
    include: { order: { include: { items: true } }, returnCase: { include: { lines: true } } },
  });
  if (!refund) notFound();
  const cur = refund.currency || 'PKR';
  const tz = normalizeTimezone(parseJSON<any>(ctx.store.settings, {}).timezone);
  const fmt = (minor: number) => `${cur} ${toMajor(minor, cur).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  const taxId = (() => { try { return JSON.parse(ctx.store.settings || '{}').taxId || ''; } catch { return ''; } })();
  return <div style={{}}>
    <p className="no-print"><Link href={`/dashboard/${storeSlug}/orders/${id}`} className="panel-back">← Order {refund.order.number}</Link>
      {' '}<button className="btn small" type="button" id="print-doc">Print / save PDF</button></p>
    <div className="card">
      <h1 style={{ marginTop: 0 }}>Credit note {refund.number}</h1>
      <p className="muted">{ctx.store.name}{taxId ? ` · Tax ID ${taxId}` : ''}<br />
        Order {refund.order.number} · {panelDateTime(refund.createdAt, tz)}<br />
        Customer {refund.order.name} ({refund.order.email})</p>
      {!!refund.returnCase?.lines?.length && <table><tbody>
        {refund.returnCase.lines.map((l: any) => <tr key={l.id}>
          <td>{l.title}{l.variant ? ` (${l.variant})` : ''} × {l.qtyReceived || l.qtyRequested}</td>
          <td>{fmt(l.unitPaidMinor * (l.qtyReceived || l.qtyRequested))}</td></tr>)}
      </tbody></table>}
      <table style={{ marginTop: 14 }}><tbody>
        <tr><td>Items</td><td>{fmt(refund.itemsMinor)}</td></tr>
        {refund.shippingMinor > 0 && <tr><td>Shipping refunded</td><td>{fmt(refund.shippingMinor)}</td></tr>}
        {refund.taxMinor > 0 && <tr><td>Tax reversed</td><td>{fmt(refund.taxMinor)}</td></tr>}
        {refund.restockingFeeMinor > 0 && <tr><td>Restocking fee</td><td>-{fmt(refund.restockingFeeMinor)}</td></tr>}
        {refund.returnShippingFeeMinor > 0 && <tr><td>Return shipping fee</td><td>-{fmt(refund.returnShippingFeeMinor)}</td></tr>}
        <tr><td><b>Refund total</b></td><td><b>{fmt(refund.amountMinor)}</b></td></tr>
      </tbody></table>
      <p className="muted">Method: {panelLabel(refund.method)} · Status: {panelLabel(refund.status)}
        {isOwnerAdmin(ctx.role) && refund.providerRef ? ` · Provider ref ${refund.providerRef}` : ''}
        {isOwnerAdmin(ctx.role) && refund.storeCreditCode ? ` · Store credit ${refund.storeCreditCode}` : ''}<br />
        Reason: {reasonLabel(refund.reasonCode)}{refund.reason ? ` — ${refund.reason}` : ''}</p>
    </div>
    <style>{`@media print{.no-print{display:none}}`}</style>
    <script dangerouslySetInnerHTML={{ __html: `document.getElementById('print-doc')?.addEventListener('click',()=>window.print())` }} />
  </div>;
}
