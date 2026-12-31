import Link from 'next/link';
import { getOwnerAnalytics, clampDays } from '@/lib/owner-analytics';
import { RevenueAreaChart, GrowthBars, DonutChart, RankedBars, Delta, chartCard, OwnerAnalyticsStyles } from '@/components/owner-charts';
import { OwnerAnalyticsInsights } from '@/components/owner-analytics-insights';
import { money } from '@/lib/utils';
import { planLabel } from '@/components/panel-label';
import {panelDateTime} from '@/components/panel-date';

export const dynamic = 'force-dynamic';
export const metadata={title:'Platform analytics'}; // dec30-next99 own tab title (was layout default)

/** Owner-only (guarded by app/owner/layout.tsx requireOwner). All figures are live DB aggregates. */
export default async function Page({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const days = clampDays((await searchParams).days);
  const a = await getOwnerAnalytics(days);
  const ranges = [7, 30, 90, 365];
  const kpis: [string, string, number | null][] = [
    [`Revenue (last ${days} days)`, money(a.period.revenue), a.deltaPct.revenue],
    [`Orders (last ${days} days)`, String(a.period.orders), a.deltaPct.orders],
    [`New users (last ${days} days)`, String(a.period.newUsers), a.deltaPct.newUsers],
    [`New stores (last ${days} days)`, String(a.period.newStores), a.deltaPct.newStores],
    ['All-time revenue', money(a.totals.revenue), null],
    ['Average order value', money(a.totals.aov), null],
    ['Users / Stores / Products', `${a.totals.users} / ${a.totals.stores} / ${a.totals.products}`, null],
    ['Subscribers / Cancelled orders', `${a.totals.subscribers} / ${a.totals.cancelled}`, null],
  ];
  return (
    <div>
      <OwnerAnalyticsStyles />
      <h1>Platform analytics</h1>
      <p className="muted">Live figures from every store on Storvia — cancelled orders excluded from revenue. Updated {panelDateTime(a.generatedAt,'Asia/Karachi')}.</p>
      <nav aria-label="Date range" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '16px 0 4px' }}>
        {ranges.map(d => (
          <Link key={d} href={`/owner/analytics?days=${d}`} className="pill oa-pill"
            style={d === days ? { background: '#7c3aed', color: '#fff', padding: '7px 14px' } : { padding: '7px 14px' }}>
            Last {d === 365 ? 'year' : `${d} days`}
          </Link>
        ))}
        <a href={`/api/owner/analytics?days=${days}&format=csv`} download className="pill oa-pill"
          style={{ padding: '7px 14px', marginLeft: 'auto' }} aria-label={`Download daily analytics for the last ${days} days as CSV`}>
          ↓ Export CSV
        </a>
      </nav>

      <div className="kpis oa-kpis">
        {kpis.map(([label, value, delta]) => (
          <div className="kpi oa-card" style={chartCard} key={label}>
            <span className="muted">{label}</span><b>{value}</b>
            {delta !== null && <Delta value={delta} />}
          </div>
        ))}
      </div>

      <OwnerAnalyticsInsights series={a.series} />

      <section className="oa-card" style={{ ...chartCard, marginTop: 20 }}>
        <h3 style={{ marginTop: 0 }}>Revenue &amp; orders — daily</h3>
        <RevenueAreaChart series={a.series} />
      </section>

      <section className="oa-card" style={{ ...chartCard, marginTop: 20 }}>
        <h3 style={{ marginTop: 0 }}>Growth — new users &amp; new stores</h3>
        <GrowthBars series={a.series} />
      </section>

      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(320px,100%),1fr))', marginTop: 20 }}>
        <section className="oa-card" style={chartCard}><h3 style={{ marginTop: 0 }}>Top stores by revenue</h3>
          <RankedBars format={money} rows={a.topStores.map(s => ({ label: s.name, sub: `${planLabel(s.plan)} · ${s.orders} orders · ${s.ownerEmail}`, value: s.revenue }))} />
          {a.topStores.length > 0 && <p className="muted" style={{ fontSize: 13 }}>{a.topStores.map(s => <span key={s.id} style={{ marginRight: 12 }}><Link href={`/s/${s.slug}`} target="_blank" style={{ color: '#6d28d9', fontWeight: 700 }}>{s.name}</Link> ({s.products} products)</span>)}</p>}
        </section>
        <section className="oa-card" style={chartCard}><h3 style={{ marginTop: 0 }}>Top products by units sold</h3>
          <RankedBars format={n => `${n} sold`} rows={a.topProducts.map(p => ({ label: p.title, sub: money(p.revenue), value: p.units }))} />
        </section>
        <section className="oa-card" style={chartCard}><h3 style={{ marginTop: 0 }}>Order status (all time)</h3>
          <DonutChart slices={a.orderStatus} emptyText="No orders yet." /></section>
        <section className="oa-card" style={chartCard}><h3 style={{ marginTop: 0 }}>Stores by plan</h3>
          <DonutChart slices={a.planDistribution} emptyText="No stores yet." /></section>
        <section className="oa-card" style={chartCard}><h3 style={{ marginTop: 0 }}>Payment methods (orders)</h3>
          <DonutChart slices={a.paymentMethods} emptyText="No paid orders yet." /></section>
        <section className="oa-card" style={chartCard}><h3 style={{ marginTop: 0 }}>Store status</h3>
          <DonutChart slices={a.storeStatus} emptyText="No stores yet." /></section>
      </div>
    </div>
  );
}
