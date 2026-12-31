import type { ForecastRow } from '@/lib/inventory-forecast';
import { forecastSummary, reorderList } from '@/lib/inventory-forecast';
import type { PickList } from '@/lib/fulfilment-ops';
import type { VerifyResult } from '@/lib/backup-manifest';
import { panelDate } from './panel-date';

/**
 * Operations insights (parity §02/§04/§14/§23): reorder intelligence, batch
 * pick list and backup-integrity status. Server-safe (no hooks) — pass data
 * from lib/inventory-forecast, lib/fulfilment-ops, lib/backup-manifest.
 * Minimal text by design; each section renders only when its data is given.
 */
const card: React.CSSProperties = {
  border: '1px solid rgba(15,23,42,.1)', borderRadius: 16, padding: 16,
  background: 'rgba(255,255,255,.72)', backdropFilter: 'blur(12px)',
};
const h: React.CSSProperties = { margin: '0 0 10px', fontSize: 15, fontWeight: 700 };
const table: React.CSSProperties = { width: '100%', borderCollapse: 'collapse', fontSize: 13, tableLayout: 'fixed' };
const plain = (s: string) => s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const th: React.CSSProperties = { textAlign: 'left', padding: '6px 8px', opacity: 0.65, fontWeight: 600 };
const td: React.CSSProperties = { padding: '6px 8px', borderTop: '1px solid rgba(15,23,42,.07)', overflowWrap: 'anywhere' };
const pill = (bg: string): React.CSSProperties => ({
  display: 'inline-block', padding: '2px 8px', borderRadius: 999, fontSize: 11,
  fontWeight: 700, background: bg,
});

const STATUS_LABEL: Record<ForecastRow['status'], { label: string; bg: string }> = {
  out_of_stock: { label: 'Out of stock', bg: '#fee2e2' },
  reorder_now: { label: 'Reorder now', bg: '#ffedd5' },
  watch: { label: 'Watch', bg: '#fef9c3' },
  healthy: { label: 'Healthy', bg: '#dcfce7' },
  overstock: { label: 'Overstock', bg: '#e0e7ff' },
  dead_stock: { label: 'Dead stock', bg: '#f3e8ff' },
  no_demand: { label: 'No demand', bg: '#f1f5f9' },
};

const fin = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? n : 0);
/* Counts are whole and never negative: stock 2.5 / -3, buy 3.7 and
   pick qty 1.5 read as fact (next92 probe). Money keeps its value,
   floored at 0. */
const cnt = (n: unknown) => Math.max(0, Math.round(fin(n)));
const txt = (v: unknown, fb = '') => (typeof v === 'string' && v ? v : fb);
export function ReorderInsights({ rows: rawRows, currency: rawCurrency = 'Rs' }: { rows: ForecastRow[]; currency?: string }) {
  const currency = txt(rawCurrency, 'Rs');
  // Corrupt/legacy rows crashed the whole panel (unknown status had no
  // label) or printed NaN. Normalise numbers/status before any maths.
  // Same product row twice double-counted summary/stock value and
  // listed twice to reorder (next75b probe) — first row per id wins.
  const seenRow = new Set<string>();
  const rows = (Array.isArray(rawRows) ? rawRows : []).filter(r => r && typeof r === 'object')
    .filter(r => { const k = txt((r as any).id); return !k || (!seenRow.has(k) && !!seenRow.add(k)); })
    .map(r => ({ ...r, title: txt(r.title), sku: txt(r.sku),
      abc: ['A','B','C'].includes((r as any).abc) ? (r as any).abc : undefined,
      xyz: ['X','Y','Z'].includes((r as any).xyz) ? (r as any).xyz : undefined,
      available: cnt(r.available), incoming: cnt(r.incoming),
      suggestedOrderQty: cnt(r.suggestedOrderQty), inventoryValue: Math.max(0, fin(r.inventoryValue)),
      daysOfCover: typeof r.daysOfCover === 'number' && Number.isFinite(r.daysOfCover) ? r.daysOfCover : null }));
  const summary = forecastSummary(rows);
  const reorderAll = reorderList(rows); const reorder = reorderAll.slice(0, 20);
  const attentionAll = rows.filter((r) => r.status === 'dead_stock' || r.status === 'overstock')
    .sort((a, b) => b.inventoryValue - a.inventoryValue);
  const attention = attentionAll.slice(0, 5);
  return (
    <section style={card} aria-label="Reorder insights">
      <h3 style={h}>Reorder insights</h3>
      <p style={{ margin: '0 0 12px', fontSize: 13, opacity: 0.8 }}>
        {summary.reorderNow + summary.outOfStock} to reorder · {cnt(summary.reorderUnits)} unit{cnt(summary.reorderUnits)===1?'':'s'} suggested ·{' '}
        stock value {currency} {Math.round(summary.inventoryValue).toLocaleString('en-US')}
        {summary.deadStockValue > 0 && <> · {currency} {Math.round(summary.deadStockValue).toLocaleString('en-US')} in dead stock</>}
      </p>
      <p style={{ margin: '0 0 12px', fontSize: 12.5, opacity: 0.7 }}>Cover = how long current stock lasts · Order = suggested quantity to buy{reorderAll.length > reorder.length ? ` · showing the 20 most urgent of ${reorderAll.length}` : ''}</p>
      {reorder.length === 0 ? (
        <p style={{ margin: 0, fontSize: 13, opacity: 0.7 }}>Nothing needs reordering.</p>
      ) : (
        <div style={{ overflowX:'visible' }}>
          <table style={table}>
            <thead><tr>
              <th style={th}>Product</th><th style={th}>Status</th><th style={th}>Stock</th>
              <th style={th}>Stock lasts</th><th style={th}>Buy</th><th style={th}>Sales class</th>
            </tr></thead>
            <tbody>
              {reorder.map((r) => (
                <tr key={r.id}>
                  <td style={td}>{r.title || r.sku || r.id}{r.sku && r.title ? <span style={{ opacity: 0.6 }}> · {r.sku}</span> : null}</td>
                  <td style={td}><span style={pill(STATUS_LABEL[r.status]?.bg ?? '#f1f5f9')}>{STATUS_LABEL[r.status]?.label ?? plain(String(r.status || 'unknown'))}</span></td>
                  <td style={td} data-label="Stock">{r.available}{r.incoming > 0 ? ` (+${r.incoming} coming)` : ''}</td>
                  <td style={td} data-label="Stock lasts">{r.daysOfCover === null || r.daysOfCover < 0 ? '—' : r.daysOfCover < 1 ? '<1 day' : `${Math.floor(r.daysOfCover)} day${Math.floor(r.daysOfCover)===1?'':'s'}`}</td>
                  <td style={{ ...td, fontWeight: 700 }} data-label="Buy">{r.suggestedOrderQty}</td>
                  <td style={td} data-label="Sales class">{r.abc ?? '—'}{r.xyz ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {attention.length > 0 && (
        <p style={{ margin: '12px 0 0', fontSize: 13, opacity: 0.8 }}>
          Slow stock{attentionAll.length > attention.length ? ` (top ${attention.length} of ${attentionAll.length} by value)` : ''}: {attention.map((r) => `${r.title || r.sku || 'Product'} (${currency} ${Math.round(r.inventoryValue).toLocaleString('en-US')})`).join(' · ')}
        </p>
      )}
    </section>
  );
}

export function PickListView({ pickList: raw }: { pickList: PickList }) {
  /* Same line/exception twice listed twice — packer picks it twice
     on paper (next92 probe). Merge lines by key, sum quantities. */
  const lineMap = new Map<string, any>();
  (Array.isArray(raw?.lines) ? raw.lines : []).filter(l => l && typeof l === 'object')
    .forEach((l: any) => { const key = txt(l.key) || `${txt(l.title)}|${txt(l.sku)}|${txt(l.variantTitle)}`;
      const cur = lineMap.get(key) || { ...l, key, title: txt(l.title, 'Item'), sku: txt(l.sku),
        binLocation: txt(l.binLocation), variantTitle: txt(l.variantTitle), totalQuantity: 0, orders: [] };
      cur.totalQuantity += cnt(l.totalQuantity);
      // Same order twice on one line = packer picks it twice (next75b).
      (Array.isArray(l.orders) ? l.orders : []).filter((o: any) => o && typeof o === 'object')
        .forEach((o: any) => { const ref = txt(o.orderRef, '?');
          const prev = cur.orders.find((x: any) => x.orderRef === ref);
          if (prev) prev.quantity = Math.max(prev.quantity, cnt(o.quantity));
          else cur.orders.push({ orderRef: ref, quantity: cnt(o.quantity) }); });
      lineMap.set(key, cur); });
  const seenEx = new Set<string>();
  // Header totals are derived from the lines actually shown: corrupt
  // 999 orders / 888 units over 2 lines printed as fact (next75b).
  const pickLines = [...lineMap.values()].map((l: any) => ({
    ...l, totalQuantity: l.orders.length
      ? l.orders.reduce((a: number, o: any) => a + o.quantity, 0) : l.totalQuantity }));
  const pickList = {
    totalOrders: new Set(pickLines.flatMap((l: any) => l.orders.map((o: any) => o.orderRef))).size,
    totalUnits: pickLines.reduce((a: number, l: any) => a + l.totalQuantity, 0),
    lines: pickLines,
    exceptions: (Array.isArray(raw?.exceptions) ? raw.exceptions : [])
      .filter(e => e && typeof e === 'object')
      .map((e: any) => ({ orderRef: txt(e.orderRef, '?'), title: txt(e.title, 'Item'), reason: txt(e.reason, 'check') }))
      .filter(e => { const k = `${e.orderRef}|${e.title}|${e.reason}`;
        if (seenEx.has(k)) return false; seenEx.add(k); return true; }) };
  return (
    <section style={card} aria-label="Pick list">
      <h3 style={h}>Pick list — {pickList.totalOrders} order{pickList.totalOrders===1?'':'s'} · {pickList.totalUnits} unit{pickList.totalUnits===1?'':'s'}</h3>
      {pickList.lines.length === 0 ? (
        <p style={{ margin: 0, fontSize: 13, opacity: 0.7 }}>Nothing to pick.</p>
      ) : (
        <div style={{ overflowX:'visible' }}>
          <table style={table}>
            <thead><tr>
              <th style={th}>☐</th><th style={th}>Bin</th><th style={th}>Item</th>
              <th style={th}>SKU</th><th style={th}>Qty</th><th style={th}>Orders</th>
            </tr></thead>
            <tbody>
              {pickList.lines.map((l) => (
                <tr key={l.key}>
                  <td style={td} aria-hidden="true">☐</td>
                  <td style={td} data-label="Bin">{l.binLocation || '—'}</td>
                  <td style={td}>{l.title}{l.variantTitle ? ` — ${l.variantTitle}` : ''}</td>
                  <td style={td}>{l.sku || <span style={pill('#fef9c3')}>No SKU</span>}</td>
                  <td style={{ ...td, fontWeight: 700 }} data-label="Qty">{cnt(l.totalQuantity)}</td>
                  <td style={td} data-label="Orders">{(Array.isArray(l.orders) ? l.orders : []).map((o:any) => `#${o.orderRef}×${cnt(o.quantity)}`).join(' ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pickList.exceptions.length > 0 && (
        <p style={{ margin: '12px 0 0', fontSize: 13, color: '#b45309' }}>
          Check before packing: {pickList.exceptions.map((e) => `#${e.orderRef} ${e.title} (${plain(String(e.reason))})`).join(' · ')}
        </p>
      )}
    </section>
  );
}

export function BackupStatus({ result: raw, exportedAt }: { result: VerifyResult; exportedAt?: string }) {
  const result = { ok: raw?.ok === true, totalRecords: cnt(raw?.totalRecords),
    collections: raw?.collections && typeof raw.collections === 'object' ? raw.collections : {},
    // Object errors printed "[object Object]", duplicates walled (next75b).
    errors: [...new Set((Array.isArray(raw?.errors) ? raw.errors : [])
      .filter((e: any) => typeof e === 'string' && e))].slice(0, 5),
    warnings: [...new Set((Array.isArray(raw?.warnings) ? raw.warnings : [])
      .filter((e: any) => typeof e === 'string' && e))].slice(0, 5) };
  const when = exportedAt ? new Date(exportedAt) : null;
  return (
    <section style={card} aria-label="Backup status">
      <h3 style={h}>Backup {result.ok
        ? <span style={pill('#dcfce7')}>Verified</span>
        : <span style={pill('#fee2e2')}>Problem</span>}</h3>
      <p style={{ margin: 0, fontSize: 13, opacity: 0.85 }}>
        {result.totalRecords.toLocaleString('en-US')} record{result.totalRecords===1?'':'s'}
        {when && panelDate(when,undefined,'') ? ` · ${panelDate(when)}` : ''}
        {' · '}{Object.entries(result.collections).slice(0, 12).map(([k, v]) => `${plain(k)} ${cnt(v)}`).join(' · ')}
      </p>
      {result.errors.map((e, i) => (
        <p key={i} role="alert" style={{ margin: '8px 0 0', fontSize: 13, color: '#b91c1c', overflowWrap: 'anywhere' }}>{plain(e)}</p>
      ))}
      {result.warnings.map((w, i) => (
        <p key={i} style={{ margin: '8px 0 0', fontSize: 13, color: '#b45309', overflowWrap: 'anywhere' }}>{plain(w)}</p>
      ))}
    </section>
  );
}
