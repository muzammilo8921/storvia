import type { DayPoint } from '@/lib/owner-analytics';
import { money } from '@/lib/utils';
import { chartCard } from '@/components/owner-charts';

/**
 * Plain-language highlights derived only from the same daily series the
 * owner analytics charts plot (cancelled orders already excluded upstream).
 * No extra queries and no invented figures: every number below is a sum,
 * average, or max of `series`.
 */
export function OwnerAnalyticsInsights({ series }: { series: DayPoint[] }) {
  const days = series.length;
  if (!days) return null;

  const totalRevenue = series.reduce((t, p) => t + p.revenue, 0);
  const totalOrders = series.reduce((t, p) => t + p.orders, 0);
  const sellingDays = series.filter(p => p.orders > 0).length;
  const best = series.reduce((top, p) => (p.revenue > top.revenue ? p : top), series[0]);
  const avgRevenue = totalRevenue / days;
  const avgOrders = totalOrders / days;

  const items: [string, string, string][] = totalOrders === 0
    ? [
        ['Best day', 'No sales yet', `No orders in the last ${days} days — this fills in as stores sell.`],
        ['Average per day', money(0), 'Revenue averaged across every day in the range.'],
        ['Selling days', `0 of ${days}`, 'Days with at least one non-cancelled order.'],
        ['Orders per day', '0', 'Averaged across the whole range, quiet days included.'],
      ]
    : [
        ['Best day', `${best.label} · ${money(best.revenue)}`, `${best.orders} order${best.orders === 1 ? '' : 's'} on the strongest revenue day.`],
        ['Average per day', money(avgRevenue), `Revenue averaged across all ${days} days, quiet days included.`],
        ['Selling days', `${sellingDays} of ${days}`, `${Math.round((sellingDays / days) * 100)}% of days had at least one order.`],
        ['Orders per day', avgOrders.toFixed(1), `${totalOrders} orders across the selected range.`],
      ];

  return (
    <section className="oa-card" style={{ ...chartCard, marginTop: 20 }} aria-label="Period highlights">
      <h3 style={{ marginTop: 0 }}>Period highlights</h3>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(200px,100%),1fr))', gap: 16 }}>
        {items.map(([label, value, note]) => (
          <div key={label}>
            <span className="muted" style={{ fontSize: 13 }}>{label}</span>
            <b style={{ display: 'block', fontSize: 20, margin: '3px 0' }}>{value}</b>
            <span className="muted" style={{ fontSize: 13 }}>{note}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
