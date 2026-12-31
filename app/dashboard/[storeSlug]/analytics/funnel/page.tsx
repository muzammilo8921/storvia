import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireStore } from '@/lib/auth';
import { isOwnerAdmin } from '@/lib/tenant';
import { getStoreFunnel, clampFunnelDays } from '@/lib/analytics-funnel';
import { money } from '@/lib/utils';

export const dynamic = 'force-dynamic';
export const metadata={title:'Analytics funnel'}; // dec30-next99 own tab title (was layout default)

/** Analytics funnel: real first-party events (visit → product → cart →
 *  checkout → purchase) with session conversion and drop-off. */
export default async function Page({
  params, searchParams,
}: {
  params: Promise<{ storeSlug: string }>;
  searchParams: Promise<{ days?: string }>;
}) {
  const { storeSlug } = await params;
  const ctx = await requireStore(storeSlug);
  if (!ctx || !isOwnerAdmin(ctx.role)) redirect(`/dashboard/${storeSlug}`);
  const days = clampFunnelDays((await searchParams).days ?? 30);
  const f = await getStoreFunnel(ctx.store.id, days);
  const currency = f.currency;
  const otherCurrencies = f.byCurrency.filter((c) => c.currency !== currency);
  const maxDaily = Math.max(1, ...f.daily.map((d) => d.visits));
  // Revenue per visitor session: real order revenue ÷ real page-view sessions
  // (both already loaded above). Null when there are no sessions to divide by,
  // or when events were truncated — sessions would be under-counted and the
  // figure overstated, so show "—" rather than a misleading number.
  const visitorSessions = f.steps[0].sessions;
  const revenuePerSession = visitorSessions > 0 && !f.truncated
    ? f.revenue / visitorSessions : null;
  // Biggest leak: the transition losing the most sessions in absolute terms
  // (not just the lowest %, which misleads on tiny samples). Derived only
  // from the real step data above — no extra query, no demo numbers.
  const leak = f.steps.slice(1)
    .map((s, i) => ({ step: s, from: f.steps[i] }))
    .filter(({ step, from }) => step.dropOff > 0 && from.sessions > 0)
    .sort((a, b) => b.step.dropOff - a.step.dropOff)[0] ?? null;
  const leakTip: Record<string, string> = {
    product_view: 'Most visitors leave before opening a product — check that your homepage leads with your best products, prices and clear photos.',
    add_to_cart: 'Shoppers view products but rarely add to cart — check price, stock, delivery charges and that the add-to-cart button is easy to find.',
    checkout_start: 'Carts are being abandoned before checkout — check delivery fees and whether cash on delivery is clearly offered.',
    purchase: 'Checkout starts but orders are not finishing — check the checkout form length, payment options and delivery details.',
  };

  return (
    <div>
      <style>{`@keyframes svFunnelGrow{from{transform:scaleX(0)}to{transform:scaleX(1)}}.sv-funnel-fill{transform-origin:left;animation:svFunnelGrow .7s ease both}@media (prefers-reduced-motion:reduce){.sv-funnel-fill{animation:none}}`}</style>
      <p className="muted"><Link href={`/dashboard/${storeSlug}/analytics`} className="panel-back">← Analytics</Link></p>
      <h1>Analytics funnel</h1>
      <p className="muted">
        {ctx.store.name} · last {days} days vs previous {days} days · {f.timezone} · amounts in {currency} unless labelled · real visitor sessions, no demo data.
        {' '}<a className="btn small secondary" href={`/api/dashboard/${storeSlug}/analytics-funnel?days=${days}&format=csv`}>Export CSV</a>
      </p>
      <div style={{ display: 'flex', gap: 8, margin: '14px 0 20px' }}>
        {[7, 30, 90].map((d) => (
          <Link key={d} href={`/dashboard/${storeSlug}/analytics/funnel?days=${d}`} className="pill"
            aria-current={d === days ? 'page' : undefined}
            style={d === days ? { background: 'linear-gradient(135deg,#a3e635,#65a30d)', color: '#1a2e05', fontWeight: 700, borderColor: 'transparent' } : undefined}>
            {d} days
          </Link>
        ))}
      </div>

      {otherCurrencies.length > 0 && (
        <p className="muted" style={{ fontSize: 13, overflowWrap: 'anywhere' }}>
          Other currencies (not added to {currency}): {otherCurrencies.map((c) =>
            `${c.currency} ${money(c.revenue, c.currency)} · ${c.orders} orders`).join('  ·  ')}
        </p>
      )}
      <div className="kpis">
        <div className="card kpi"><span className="muted">Visitor sessions</span><b>{f.steps[0].sessions.toLocaleString()}</b></div>
        <div className="card kpi"><span className="muted">Overall conversion</span><b>{f.overallConversionPct === null ? '—' : `${f.overallConversionPct}%`}</b>
          {f.prevOverallConversionPct !== null && <span className="muted" style={{ fontSize: 13 }}>was {f.prevOverallConversionPct}%</span>}</div>
        <div className="card kpi"><span className="muted">Orders (counted)</span><b>{f.orders.toLocaleString()}</b>
          {f.ordersChangePct !== null && <span className="muted" style={{ fontSize: 13 }}>{f.ordersChangePct >= 0 ? '▲' : '▼'} {Math.abs(f.ordersChangePct)}% vs prev</span>}</div>
        <div className="card kpi"><span className="muted">Revenue · {currency}</span><b>{money(f.revenue, currency)}</b>
          {f.revenueChangePct !== null && <span className="muted" style={{ fontSize: 13 }}>{f.revenueChangePct >= 0 ? '▲' : '▼'} {Math.abs(f.revenueChangePct)}% vs prev</span>}</div>
        <div className="card kpi"><span className="muted">Average order · {currency}</span><b>{money(f.aov, currency)}</b></div>
        <div className="card kpi" title={f.truncated
          ? 'Hidden while showing the most recent 20,000 events — visitor sessions are under-counted in this range.'
          : 'Order revenue in this range divided by visitor sessions. Raising conversion or average order lifts it.'}>
          <span className="muted">Revenue ({currency}) / visitor session</span>
          <b>{revenuePerSession === null ? '—' : money(revenuePerSession, currency)}</b>
        </div>
      </div>

      {!f.hasData ? (
        <div className="card" style={{ marginTop: 20 }}>
          <h3 style={{ marginTop: 0 }}>No visits tracked yet</h3>
          <p className="muted">
            Tracking is live on your storefront now. Share your store link and this funnel
            fills in as real shoppers visit, view products, add to cart and check out.
          </p>
          <Link className="btn small" href={`/s/${storeSlug}`} target="_blank">Open my store</Link>
        </div>
      ) : (
        <>
          {leak && (
            <div className="card" role="note" style={{ marginTop: 20, background: 'rgba(254,243,199,.55)', borderColor: 'rgba(217,119,6,.35)' }}>
              <h3 style={{ marginTop: 0 }}>Biggest drop-off: {leak.from.label} → {leak.step.label}</h3>
              <p className="muted" style={{ marginBottom: 0 }}>
                {leak.step.dropOff.toLocaleString()} of {leak.from.sessions.toLocaleString()} sessions
                {' '}({leak.step.pctOfPrev === null ? '—' : `${Math.max(0, Math.round((100 - leak.step.pctOfPrev) * 10) / 10)}%`}) did not
                continue to “{leak.step.label}” in the last {days} days — the largest loss at any single step.
                {' '}{leakTip[leak.step.key] ?? ''}
              </p>
            </div>
          )}
          <div className="card" style={{ marginTop: 20 }}>
            <h3 style={{ marginTop: 0 }}>Conversion funnel (unique sessions)</h3>
            <div style={{ display: 'grid', gap: 14 }}>
              {f.steps.map((s) => (
                <div key={s.key}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                    <b>{s.label}{leak && s.key === leak.step.key && (
                      <span className="badge" style={{ marginLeft: 8, background: 'rgba(254,243,199,.9)', color: '#92400e', border: '1px solid rgba(217,119,6,.4)' }}>Biggest drop-off</span>
                    )}</b>
                    <span className="muted">
                      {s.sessions.toLocaleString()} sessions · {s.events.toLocaleString()} events · {s.pctOfFirst}% of visits
                      {s.pctOfPrev !== null && <> · {s.pctOfPrev}% from previous step</>}
                      {s.dropOff > 0 && <> · {s.dropOff.toLocaleString()} dropped off</>}
                      {s.changePct !== null && <> · {s.changePct >= 0 ? '▲' : '▼'} {Math.abs(s.changePct)}% vs prev period ({s.prevSessions.toLocaleString()})</>}
                    </span>
                  </div>
                  <div role="progressbar" aria-label={`${s.label}: ${s.pctOfFirst}% of visits`}
                    aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, s.pctOfFirst)}
                    style={{ height: 18, borderRadius: 999, background: 'rgba(101,163,13,.14)', overflow: 'hidden', marginTop: 6 }}>
                    <div className="sv-funnel-fill" style={{
                      height: '100%', borderRadius: 999,
                      width: `${Math.max(s.sessions ? 2 : 0, Math.min(100, s.pctOfFirst))}%`,
                      background: 'linear-gradient(90deg,#84cc16,#65a30d)',
                    }} />
                  </div>
                </div>
              ))}
            </div>
            {f.truncated && <p className="muted">Showing the most recent 20,000 events in this range.</p>}
          </div>

          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(320px,100%),1fr))', marginTop: 20 }}>
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Visits by day</h3>
              <div style={{ overflowX:'visible', paddingBottom: 4 }}>
              <div className="bars" style={{ gap: 2 }} role="img"
                aria-label={`Visits by day, last ${days} days. Peak ${Math.max(0, ...f.daily.map((d) => d.visits))} visits in a day.`}>
                {f.daily.map((d) => (
                  <div className="bar-wrap" key={d.date} style={{ minWidth: 0 }}>
                    <div className="bar" style={{ height: `${Math.max(4, (d.visits / maxDaily) * 140)}px`, background: 'linear-gradient(#a3e635,#65a30d)' }}
                      title={`${d.label}: ${d.visits} visits, ${d.purchases} purchases`} />
                    {days <= 30 ? <>{d.label}<br /></> : null}{d.visits}
                  </div>
                ))}
              </div>
              </div>
            </div>
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Top landing pages</h3>
              {f.landingPages.length === 0 ? <p className="muted">No landing pages yet.</p> : (
                <table><tbody>
                  {f.landingPages.map((p) => (
                    <tr key={p.path}><td style={{ overflowWrap: 'anywhere' }}>{p.path}</td><td><b>{p.sessions} sessions</b></td></tr>
                  ))}
                </tbody></table>
              )}
            </div>
          </div>
          <div className="card" style={{ marginTop: 20, overflowX:'visible' }}>
            <h3 style={{ marginTop: 0 }}>Product funnel (views → cart → buy)</h3>
            {f.productFunnel.length === 0 ? <p className="muted">No product views or sales yet.</p> : (
              <table style={{ fontSize: 13, overflowWrap: 'anywhere' }}>
                <thead><tr><th>Product</th><th>Views</th><th>Cart sessions</th><th>Units</th><th>Orders</th><th>Revenue</th><th>View-to-buy</th></tr></thead>
                <tbody>
                  {f.productFunnel.map((p) => (
                    <tr key={p.productId}><td>{p.title}</td><td>{p.views}</td><td>{p.cartSessions}</td>
                      <td>{p.units}</td><td>{p.orders}</td><td><b>{money(p.revenue, p.currency)}</b></td>
                      <td>{p.viewToBuyPct === null ? '—' : `${p.viewToBuyPct}%`}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="muted" style={{ fontSize: 13 }}>View-to-buy = counted orders ÷ product-view sessions in this period (not last-touch attributed).</p>
          </div>
        </>
      )}
    </div>
  );
}
