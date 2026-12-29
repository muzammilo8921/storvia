import type { ForecastRow } from '@/lib/inventory-forecast';
import { forecastSummary, reorderList } from '@/lib/inventory-forecast';
import type { PickList } from '@/lib/fulfilment-ops';
import type { VerifyResult } from '@/lib/backup-manifest';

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
export function ReorderInsights({ rows: rawRows, currency = 'Rs' }: { rows: ForecastRow[]; currency?: string }) {
  // Corrupt/legacy rows crashed the whole panel (unknown status had no
  // label) or printed NaN. Normalise numbers/status before any maths.
  const rows = (Array.isArray(rawRows) ? rawRows : []).filter(r => r && typeof r === 'object')
    .map(r => ({ ...r, available: fin(r.available), incoming: fin(r.incoming),
      suggestedOrderQty: fin(r.suggestedOrderQty), inventoryValue: fin(r.inventoryValue),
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
        {summary.reorderNow + summary.outOfStock} to reorder · {summary.reorderUnits} units suggested ·{' '}
        stock value {currency} {summary.inventoryValue.toLocaleString()}
        {summary.deadStockValue > 0 && <> · {currency} {summary.deadStockValue.toLocaleString()} in dead stock</>}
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
                  <td style={td}>{r.available}{r.incoming > 0 ? ` (+${r.incoming} coming)` : ''}</td>
                  <td style={td}>{r.daysOfCover === null ? '—' : `${Math.floor(r.daysOfCover)} days`}</td>
                  <td style={{ ...td, fontWeight: 700 }}>{r.suggestedOrderQty}</td>
                  <td style={td}>{r.abc ?? '—'}{r.xyz ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {attention.length > 0 && (
        <p style={{ margin: '12px 0 0', fontSize: 13, opacity: 0.8 }}>
          Slow stock{attentionAll.length > attention.length ? ` (top ${attention.length} of ${attentionAll.length} by value)` : ''}: {attention.map((r) => `${r.title || r.sku} (${currency} ${r.inventoryValue.toLocaleString()})`).join(' · ')}
        </p>
      )}
    </section>
  );
}

export function PickListView({ pickList: raw }: { pickList: PickList }) {
  const pickList = { totalOrders: fin(raw?.totalOrders), totalUnits: fin(raw?.totalUnits),
    lines: Array.isArray(raw?.lines) ? raw.lines.filter(l => l && typeof l === 'object') : [],
    exceptions: Array.isArray(raw?.exceptions) ? raw.exceptions.filter(e => e && typeof e === 'object') : [] };
  return (
    <section style={card} aria-label="Pick list">
      <h3 style={h}>Pick list — {pickList.totalOrders} orders · {pickList.totalUnits} units</h3>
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
                  <td style={td}>{l.binLocation || '—'}</td>
                  <td style={td}>{l.title}{l.variantTitle ? ` — ${l.variantTitle}` : ''}</td>
                  <td style={td}>{l.sku || <span style={pill('#fef9c3')}>No SKU</span>}</td>
                  <td style={{ ...td, fontWeight: 700 }}>{fin(l.totalQuantity)}</td>
                  <td style={td}>{(Array.isArray(l.orders) ? l.orders : []).map((o) => `#${o.orderRef}×${fin(o.quantity)}`).join(' ')}</td>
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
  const result = { ok: raw?.ok === true, totalRecords: fin(raw?.totalRecords),
    collections: raw?.collections && typeof raw.collections === 'object' ? raw.collections : {},
    errors: Array.isArray(raw?.errors) ? raw.errors.map(String) : [],
    warnings: Array.isArray(raw?.warnings) ? raw.warnings.map(String) : [] };
  const when = exportedAt ? new Date(exportedAt) : null;
  return (
    <section style={card} aria-label="Backup status">
      <h3 style={h}>Backup {result.ok
        ? <span style={pill('#dcfce7')}>Verified</span>
        : <span style={pill('#fee2e2')}>Problem</span>}</h3>
      <p style={{ margin: 0, fontSize: 13, opacity: 0.85 }}>
        {result.totalRecords.toLocaleString()} records
        {when && !isNaN(+when) ? ` · ${when.toLocaleDateString()}` : ''}
        {' · '}{Object.entries(result.collections).map(([k, v]) => `${plain(k)} ${fin(v)}`).join(' · ')}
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
