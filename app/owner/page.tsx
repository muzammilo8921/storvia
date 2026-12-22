import Link from 'next/link';
import { money } from '@/lib/utils';
import { getOwnerKpis } from '@/lib/owner-kpis';
export const dynamic = 'force-dynamic';

const CSS = `
.ov-head{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap}
.ov-quick{display:flex;gap:8px;flex-wrap:wrap}
.ov-quick a{padding:8px 16px;border-radius:999px;font-size:13.5px;font-weight:650;color:#3f6212;
 background:rgba(255,255,255,.78);border:1px solid rgba(190,242,100,.9);
 box-shadow:inset 0 1px 0 #fff,0 6px 16px rgba(101,163,13,.08);
 transition:transform .18s ease,background .18s ease,box-shadow .18s ease}
.ov-quick a:hover{background:#fff;transform:translateY(-2px);box-shadow:0 12px 24px rgba(101,163,13,.16)}
.ov-quick a:focus-visible,.ov-link:focus-visible{outline:2px solid #84cc16;outline-offset:2px}
@keyframes ov-rise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:translateY(0)}}
.ov-rise{animation:ov-rise .55s cubic-bezier(.22,.9,.32,1) both}
.ov .kpi{transition:transform .2s ease,box-shadow .2s ease}
.ov .kpi:hover{transform:translateY(-4px);box-shadow:0 26px 50px rgba(101,163,13,.18),inset 0 1px 0 #fff}
.ov .kpi b{color:#16240d}
.ov-delta{font-weight:700}
.ov-up{color:#4d7c0f}.ov-down{color:#dc2626}
@keyframes ov-grow{from{transform:scaleY(0)}to{transform:scaleY(1)}}
.ov .bar{transform-origin:bottom;animation:ov-grow .8s cubic-bezier(.22,.9,.32,1) both;
 border-radius:10px 10px 4px 4px;transition:filter .18s ease}
.ov .bar-wrap:hover .bar{filter:brightness(1.12) saturate(1.2)}
.ov .bar-wrap{transition:color .18s ease}
.ov .bar-wrap:hover{color:#365314;font-weight:650}
.ov-link{color:#4d7c0f;font-weight:700;transition:color .15s ease}
.ov-link:hover{color:#365314;text-decoration:underline;text-underline-offset:3px}
.ov-badge{display:inline-grid;place-items:center;min-width:20px;height:20px;padding:0 6px;margin-left:7px;
 border-radius:999px;background:#dc2626;color:#fff;font-size:11.5px;font-weight:800;vertical-align:2px}
.ov-cardhead{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
.ov-cardhead h3{margin-top:0}
.ov-viewall{font-size:13px;white-space:nowrap}
.ov table tbody tr{transition:background .15s ease}
.ov table tbody tr:hover{background:rgba(236,252,203,.45)}
@media(prefers-reduced-motion:reduce){.ov-rise,.ov .bar{animation:none}.ov .kpi,.ov-quick a{transition:none}}
`;

export default async function Page() {
  const k = await getOwnerKpis();
  const max = Math.max(...k.dayTotals, 1);
  const up = k.revenueDeltaPct >= 0;
  const delta = `${up ? '▲' : '▼'} ${Math.abs(k.revenueDeltaPct)}% vs previous 30 days`;
  const cards: [string, string, string][] = [
    ['Total revenue (all stores)', money(k.revenue), `Today: ${money(k.revenueToday)}`],
    ['Revenue — last 30 days', money(k.revenue30), delta],
    ['Estimated MRR (plans)', money(k.mrr), `${k.paidStores} paid store${k.paidStores === 1 ? '' : 's'}`],
    ['Average order value', money(k.aov), `${k.liveOrders} live orders`],
    ['Orders', String(k.ordersTotal), `${k.orders30} in 30 days · ${k.ordersPending} pending`],
    ['Users', String(k.users), `+${k.usersNew7} this week · ${k.usersSuspended} suspended`],
    ['Stores', String(k.stores), `${k.storesActive} active · ${k.storesSuspended} suspended · +${k.storesNew7} this week`],
    ['Products', String(k.products), 'Across all stores'],
    ['Platform subscribers', String(k.subscribers), 'Newsletter list'],
  ];
  return <div className="ov"><style>{CSS}</style>
    <div className="ov-head ov-rise">
      <div><h1>Owner overview</h1><p className="muted">Whole Storvia platform at a glance — live from the database.</p></div>
      <nav className="ov-quick" aria-label="Quick actions">
        <Link href="/owner/users">Users</Link><Link href="/owner/stores">Stores</Link>
        <Link href="/owner/orders" aria-label={k.ordersPending > 0 ? `Orders, ${k.ordersPending} pending` : 'Orders'}>Orders{k.ordersPending > 0 && <span className="ov-badge" aria-hidden="true">{k.ordersPending}</span>}</Link>
        <Link href="/owner/plans">Plans &amp; pricing</Link><Link href="/owner/settings">Settings</Link>
      </nav>
    </div>
    <div className="kpis">
      {cards.map(([label, value, sub], i) => (
        <div className="card kpi ov-rise" key={label} style={{ animationDelay: `${60 + i * 55}ms` }}>
          <span className="muted">{label}</span><b>{value}</b>
          <span className={i === 1 ? `ov-delta ${up ? 'ov-up' : 'ov-down'}` : 'muted'} style={{ fontSize: 13 }}>{sub}</span></div>
      ))}
    </div>
    <div className="card ov-rise" style={{ animationDelay: '560ms' }}><h3 style={{ marginTop: 0 }}>Platform sales — last 7 days</h3>
      <div className="bars">{k.days.map((d, i) => <div className="bar-wrap" key={i}
        title={`${d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}: ${money(k.dayTotals[i])}`}>
        <div className="bar" style={{ height: `${Math.max(4, k.dayTotals[i] / max * 140)}px`, animationDelay: `${620 + i * 70}ms` }} />
        {d.toLocaleDateString(undefined, { weekday: 'short' })}<br />{money(k.dayTotals[i])}</div>)}</div></div>
    <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', marginTop: 20 }}>
      <div className="card ov-rise" style={{ overflowX: 'auto', animationDelay: '640ms' }}><div className="ov-cardhead"><h3>Top stores by revenue</h3><Link href="/owner/stores" className="ov-link ov-viewall">View all stores →</Link></div>
        {k.topStores.length === 0 ? <p className="muted">No sales yet.</p> : <table><tbody>{k.topStores.map(r => <tr key={r.store!.id}>
          <td><Link href={`/s/${r.store!.slug}`} target="_blank" rel="noopener noreferrer" className="ov-link">{r.store!.name}</Link>
            <div className="muted">{r.orders} orders</div></td>
          <td><span className="pill">{r.store!.plan}</span></td><td>{money(r.revenue)}</td></tr>)}</tbody></table>}</div>
      <div className="card ov-rise" style={{ overflowX: 'auto', animationDelay: '700ms' }}><div className="ov-cardhead"><h3>Plans &amp; orders by status</h3><Link href="/owner/plans" className="ov-link ov-viewall">Manage plans →</Link></div>
        {k.planRows.length === 0 ? <p className="muted">No stores yet.</p> : <table><tbody>
          {k.planRows.map(r => <tr key={r.plan}><td><span className="pill">{r.plan}</span></td>
            <td>{r.stores} stores</td><td>{r.price > 0 ? `${money(r.price)}/mo · MRR ${money(r.mrr)}` : 'Free'}</td></tr>)}
        </tbody></table>}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          {k.statusRows.map(s => <span className="pill" key={s.status}>{s.status}: {s.count} · {money(s.total)}</span>)}
        </div></div>
      <div className="card ov-rise" style={{ overflowX: 'auto', animationDelay: '760ms' }}><div className="ov-cardhead"><h3>Newest stores</h3><Link href="/owner/stores" className="ov-link ov-viewall">View all stores →</Link></div>
        {k.recentStores.length === 0 ? <p className="muted">No stores yet.</p> : <table><tbody>{k.recentStores.map(s => <tr key={s.id}>
          <td><Link href={`/s/${s.slug}`} target="_blank" rel="noopener noreferrer" className="ov-link">{s.name}</Link><div className="muted">{s.owner.email}</div></td>
          <td><span className="pill">{s.plan}</span></td><td>{s._count.products} products<br />{s._count.orders} orders</td></tr>)}</tbody></table>}</div>
      <div className="card ov-rise" style={{ overflowX: 'auto', animationDelay: '820ms' }}><div className="ov-cardhead"><h3>Latest orders</h3><Link href="/owner/orders" className="ov-link ov-viewall">View all orders →</Link></div>
        {k.recentOrders.length === 0 ? <p className="muted">No orders yet.</p> : <table><tbody>{k.recentOrders.map(o => <tr key={o.id}>
          <td><b>{o.number}</b><div className="muted">{o.store.name}</div></td><td><span className="pill">{o.status}</span></td><td>{money(o.total)}</td></tr>)}</tbody></table>}</div>
    </div>
  </div>;
}
