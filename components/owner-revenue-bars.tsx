import { money } from '@/lib/utils';

export type RevenueBar = { label: string; revenue: number; orders?: number };

/** Animated light-glass revenue bars with peak/average insight chips.
 *  Pure server component (CSS animation only) — no client JS, no data fetching. */
export function RevenueBars({ bars, unit }: { bars: RevenueBar[]; unit: 'day' | 'month' }) {
  if (!bars.length || bars.every(b => b.revenue <= 0))
    return <p className="muted">No orders in this period yet — reports fill in from real checkouts.</p>;
  const max = Math.max(...bars.map(b => b.revenue), 1);
  const peak = bars.reduce((a, b) => (b.revenue > a.revenue ? b : a), bars[0]);
  const active = bars.filter(b => b.revenue > 0);
  const avg = active.reduce((a, b) => a + b.revenue, 0) / active.length;
  const total = bars.reduce((a, b) => a + b.revenue, 0);
  return <>
    <div className="rev-insights" aria-label="Revenue highlights">
      <span className="rev-chip">★ Peak {unit} <b>{peak.label}</b> · {money(peak.revenue)}{peak.orders ? ` · ${peak.orders} orders` : ''}</span>
      <span className="rev-chip">Average per active {unit} <b>{money(avg)}</b></span>
      <span className="rev-chip"><b>{active.length}</b> of {bars.length} {unit}s with sales</span>
    </div>
    <div className="rev-bars" role="img" tabIndex={0}
      aria-label={`Revenue by ${unit}: ${money(total)} total, ${active.length} of ${bars.length} ${unit}s with sales. Peak ${peak.label} at ${money(peak.revenue)}. Full figures are in the data table after this chart.`}>
      {bars.map((b, i) => <div className="rev-bar-wrap" key={`${b.label}-${i}`}>
        <div className={`rev-bar${b === peak ? ' is-peak' : ''}`}
          style={{ '--h': `${Math.max(4, (b.revenue / max) * 140)}px`, '--d': `${Math.min(i, 24) * 35}ms` } as React.CSSProperties}
          title={`${b.label}: ${money(b.revenue)}${b.orders ? ` · ${b.orders} orders` : ''}`} />
        {b.label}<br />{money(b.revenue)}</div>)}
    </div>
    {/* Screen-reader data table: role="img" above hides every bar value from
        assistive tech and the per-bar figures otherwise live only in mouse
        title tooltips, so expose the same real series as a table. */}
    <div className="sr-only">
      <table>
        <caption>Revenue by {unit}</caption>
        <thead><tr><th scope="col">{unit === 'day' ? 'Day' : 'Month'}</th><th scope="col">Revenue</th><th scope="col">Orders</th></tr></thead>
        <tbody>{bars.map((b, i) => <tr key={`${b.label}-${i}`}>
          <th scope="row">{b.label}</th><td>{money(b.revenue)}</td><td>{b.orders ?? 0}</td></tr>)}</tbody>
      </table>
    </div>
  </>;
}
