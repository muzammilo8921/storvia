import Link from 'next/link';
import { money } from '@/lib/utils';
import { loadRevenueReport } from '@/lib/owner-revenue-data';
import { RevenueBars } from '@/components/owner-revenue-bars';
import { privatePageMetadata } from '@/lib/seo';
import { panelLabel, planLabel } from '@/components/panel-label';
import './revenue.css';

export const dynamic = 'force-dynamic';
/* Own title via the owner layout template ("%s · Owner · Storvia") instead
   of inheriting the "Owner overview" default; privatePageMetadata keeps the
   page noindex like the rest of the /owner tree. */
export const metadata = privatePageMetadata('Revenue reports');
const RANGES: [string, string][] = [['7', '7 days'], ['30', '30 days'], ['90', '90 days'], ['365', '1 year'], ['all', 'All time']];

export default async function Page({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const { range: rangeParam } = await searchParams;
  const { report } = await loadRevenueReport(rangeParam);
  const t = report.totals;
  const bars = report.range === 'all' || Number(report.range) > 90
    ? report.monthly.map(m => ({ label: m.month, revenue: m.revenue, orders: m.orders }))
    : report.daily.map(d => ({ label: d.date.slice(5), revenue: d.revenue, orders: d.orders }));
  const delta = t.deltaPct === null ? '—' : `${t.deltaPct >= 0 ? '▲' : '▼'} ${Math.abs(t.deltaPct)}% vs previous period`;

  return <div className="rev-page">
    <h1>Revenue reports</h1>
    <p className="muted">Real orders across every store. Cancelled/refunded orders are excluded from GMV.
      Plan MRR is an estimate from owner-assigned plans (no online plan purchase yet), not collected cash.</p>
    <div className="row" role="group" aria-label="Revenue date range" style={{ gap: 8, flexWrap: 'wrap', margin: '16px 0' }}>
      {RANGES.map(([v, label]) => <Link key={v} href={`/owner/revenue?range=${v}`}
        aria-current={String(report.range) === v ? 'page' : undefined}
        className="pill rev-range" style={String(report.range) === v ? { background: '#6d28d9', color: '#fff' } : undefined}>{label}</Link>)}
      <a className="pill rev-range" href={`/api/owner/revenue?range=${report.range}&format=csv`}>⬇ Export CSV</a>
      <a className="pill rev-range" href={`/api/owner/revenue?range=${report.range}`} target="_blank" rel="noopener noreferrer">JSON</a>
    </div>

    <div className="kpis">
      <div className="card kpi rev-kpi"><span className="muted">GMV (all stores)</span><b>{money(t.gmv)}</b><span className={`rev-delta ${t.deltaPct === null ? '' : t.deltaPct >= 0 ? 'is-up' : 'is-down'}`}>{delta}</span></div>
      <div className="card kpi rev-kpi"><span className="muted">Orders</span><b>{t.orders}</b><span className="muted">{t.cancelled} cancelled/refunded</span></div>
      <div className="card kpi rev-kpi"><span className="muted">Average order value</span><b>{money(t.aov)}</b></div>
      <div className="card kpi rev-kpi"><span className="muted">Stores with sales</span><b>{t.storesWithSales}</b></div>
      <div className="card kpi rev-kpi"><span className="muted">Plan MRR (estimate)</span><b>{money(t.mrrEstimate)}</b><span className="muted">{money(t.arrEstimate)} / year</span></div>
      <div className="card kpi rev-kpi"><span className="muted">Discounts given</span><b>{money(t.discounts)}</b><span className="muted">shipping {money(t.shipping)} · tax {money(t.tax)}</span></div>
    </div>

    <div className="card rev-chart"><h3 style={{ marginTop: 0 }}>Revenue {report.range === 'all' || Number(report.range) > 90 ? 'by month' : 'by day'}</h3>
      <RevenueBars bars={bars} unit={report.range === 'all' || Number(report.range) > 90 ? 'month' : 'day'} />
    </div>

    <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(320px,100%),1fr))', marginTop: 20 }}>
      <div className="card" style={{ overflowX:'visible' }}><h3 style={{ marginTop: 0 }}>Top stores by revenue</h3>
        {report.topStores.length === 0 ? <p className="muted">No store sales yet.</p> :
        <table><thead><tr><th>Store</th><th>Plan</th><th>Orders</th><th>Revenue</th><th>Share</th></tr></thead>
        <tbody>{report.topStores.map(s => <tr key={s.storeId}>
          <td>{s.slug ? <Link href={`/s/${s.slug}`} target="_blank" rel="noopener noreferrer" style={{ color: '#6d28d9', fontWeight: 700 }}>{s.name}</Link> : s.name}</td>
          <td data-label="Plan"><span className="pill">{planLabel(s.plan)}</span></td><td data-label="Orders">{s.orders}</td><td data-label="Revenue">{money(s.revenue)}</td><td data-label="Share"><span className="rev-share"><i style={{ '--w': `${Math.min(100, Math.max(0, s.sharePct))}%` } as React.CSSProperties} />{s.sharePct}%</span></td></tr>)}</tbody></table>}
      </div>

      <div className="card" style={{ overflowX:'visible' }}><h3 style={{ marginTop: 0 }}>Plans — MRR &amp; store GMV</h3>
        {report.plans.length === 0 ? <p className="muted">No stores yet.</p> :
        <table><thead><tr><th>Plan</th><th>Price/mo</th><th>Stores</th><th>MRR est.</th><th>GMV</th></tr></thead>
        <tbody>{report.plans.map(p => <tr key={p.plan}><td><span className="pill">{planLabel(p.plan)}</span></td>
          <td data-label="Price/mo">{money(p.price)}</td><td data-label="Stores">{p.activeStores}/{p.stores} active</td><td data-label="MRR est.">{money(p.mrr)}</td><td data-label="GMV">{money(p.gmv)}</td></tr>)}</tbody></table>}
        <p className="muted">Assign plans from <Link href="/owner/stores">Stores</Link>; set prices in <Link href="/owner/plans">Plans</Link>.</p>
      </div>

      <div className="card" style={{ overflowX:'visible' }}><h3 style={{ marginTop: 0 }}>By order status</h3>
        {report.byStatus.length === 0 ? <p className="muted">No orders yet.</p> :
        <table><tbody>{report.byStatus.map(s => <tr key={s.key}><td><span className="pill">{panelLabel(s.key)}</span></td>
          <td>{s.orders} orders</td><td>{money(s.revenue)}</td></tr>)}</tbody></table>}
        <h3>By payment method</h3>
        {report.byPayment.length === 0 ? <p className="muted">—</p> :
        <table><tbody>{report.byPayment.map(s => <tr key={s.key}><td><span className="pill">{panelLabel(s.key)}</span></td>
          <td>{s.orders} orders</td><td>{money(s.revenue)}</td></tr>)}</tbody></table>}
      </div>

      <div className="card" style={{ overflowX:'visible' }}><h3 style={{ marginTop: 0 }}>Top products (all stores)</h3>
        {report.topProducts.length === 0 ? <p className="muted">No items sold yet.</p> :
        <table><tbody>{report.topProducts.map(p => <tr key={p.title}><td>{p.title}</td>
          <td>{p.units} sold</td><td>{money(p.revenue)}</td></tr>)}</tbody></table>}
      </div>
    </div>
  </div>;
}
