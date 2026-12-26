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
/* Organization: 6 KPIs as 3x2, bottom 3 cards side by side — tracks are
   minmax(0,1fr) so cards always fit the column (no side scrollbar, no
   cut middle card); they stack 2-up then 1-up as width shrinks. */
.dash .main .ov-kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
.dash .main .ov-kpis>.kpi{flex:none;min-width:0}
.ov-bottom{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-top:20px}
.dash .main .ov-bottom>.card{min-width:0;overflow-x:visible;margin-top:0}
.ov-bottom table{width:100%;min-width:0;table-layout:fixed}
.ov-bottom>.card:nth-child(1) td:first-child{width:42%}
.ov-bottom>.card:nth-child(1) td:nth-child(2){width:30%}
.ov-bottom>.card:nth-child(2) td:first-child{width:26%}
.ov-bottom>.card:nth-child(2) td:nth-child(2){width:24%}
.ov-bottom>.card:nth-child(3) td:first-child{width:46%}
.ov-bottom>.card:nth-child(3) td:nth-child(2){width:24%}
.ov-bottom th,.ov-bottom td{padding:10px 6px;white-space:normal;overflow-wrap:break-word}
.ov-bottom td .muted{overflow-wrap:anywhere}
.ov-bottom td:last-child{text-align:right;font-weight:650}
.ov-bottom .pill{white-space:nowrap;text-align:center;font-size:11px;padding:3px 8px}
.ov-cardhead{flex-wrap:wrap}
@media(max-width:1250px){.ov-bottom{grid-template-columns:repeat(2,minmax(0,1fr))}
 .ov-bottom>.card:nth-child(3){grid-column:1/-1}}
@media(max-width:900px){.dash .main .ov-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:760px){.ov-bottom{grid-template-columns:minmax(0,1fr)}
 .ov-bottom>.card:nth-child(3){grid-column:auto}
 .ov-bottom td:last-child{text-align:left}}
.ov table tbody tr{transition:background .15s ease}
.ov table tbody tr:hover{background:rgba(236,252,203,.45)}
.ov-actions{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0 18px}
.ov-action{display:inline-flex;align-items:center;min-height:44px;padding:9px 16px;border-radius:999px;background:linear-gradient(120deg,rgba(254,249,195,.85),rgba(236,252,203,.75));border:1px solid rgba(132,204,22,.5);color:#365314;font-weight:700;font-size:14px;text-decoration:none}
.ov-action:hover{background:#ecfccb}
.ov-action:focus-visible,.ov-setup-row:focus-visible{outline:2px solid #65a30d;outline-offset:2px}
.ov-setup{margin-top:20px}.ov-setup h3{margin-top:0}
.ov-setup-row{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:48px;padding:10px 4px;border-top:1px solid rgba(190,242,100,.7);color:#26351a;font-weight:600;text-decoration:none}
.ov-setup-row:hover{color:#365314}
@media(prefers-reduced-motion:reduce){.ov-rise,.ov .bar{animation:none}.ov .kpi,.ov-quick a{transition:none}}
`;

export default async function Page() {
  const k = await getOwnerKpis();
  const max = Math.max(...k.dayTotals, 1);
  const up = k.revenueDeltaPct >= 0;
  const delta = `${up ? '▲' : '▼'} ${Math.abs(k.revenueDeltaPct)}% vs previous 30 days`;
  const cards: [string, string, string][] = [
    ['Revenue (all stores)', money(k.revenue), `Today: ${money(k.revenueToday)}`],
    ['Revenue — last 30 days', money(k.revenue30), delta],
    ['MRR (plans)', money(k.mrr), `${k.paidStores} paid store${k.paidStores === 1 ? '' : 's'}`],
    ['Users', String(k.users), `+${k.usersNew7} this week · ${k.usersSuspended} suspended`],
    ['Stores', String(k.stores), `${k.storesActive} active · ${k.storesSuspended} suspended · +${k.storesNew7} this week`],
    ['Subscribers', String(k.subscribers), 'Newsletter list'],
  ];
  // Needs-attention actions (zero hidden) + incomplete-only setup
  // checklist, mirroring the seller dashboard home.
  const actions = [
    ...(k.ordersPending > 0 ? [{ label: `Pending orders · ${k.ordersPending}`, href: '/owner/orders?status=pending' }] : []),
    ...(k.usersSuspended > 0 ? [{ label: `Suspended users · ${k.usersSuspended}`, href: '/owner/users?status=suspended' }] : []),
    ...(k.storesSuspended > 0 ? [{ label: `Suspended stores · ${k.storesSuspended}`, href: '/owner/stores?status=suspended' }] : []),
  ];
  const checklist = [
    ...(k.stores === 0 ? [{ label: 'First store', href: '/owner/stores' }] : []),
    ...(k.products === 0 ? [{ label: 'First product', href: '/owner/products' }] : []),
    ...(k.subscribers === 0 ? [{ label: 'First subscriber', href: '/owner/subscribers' }] : []),
    ...(k.paidStores === 0 ? [{ label: 'Review plans', href: '/owner/plans' }] : []),
  ];
  return <div className="ov"><style>{CSS}</style>
    <div className="ov-head ov-rise">
      <div><h1>Home</h1></div>
    </div>
    {actions.length > 0 && <nav className="ov-actions" aria-label="Needs attention">
      {actions.map(a => <Link key={a.label} href={a.href} className="ov-action">{a.label}</Link>)}
    </nav>}
    <div className="kpis ov-kpis">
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
    <div className="ov-bottom">
      <div className="card ov-rise" style={{ animationDelay: '640ms' }}><div className="ov-cardhead"><h3>Top stores by revenue</h3><Link href="/owner/stores" className="ov-link ov-viewall">View all stores →</Link></div>
        {k.topStores.length === 0 ? <p className="muted">No sales yet.</p> : <table><tbody>{k.topStores.map(r => <tr key={r.store!.id}>
          <td><Link href={`/s/${r.store!.slug}`} target="_blank" rel="noopener noreferrer" className="ov-link">{r.store!.name}</Link>
            <div className="muted">{r.orders} orders</div></td>
          <td><span className="pill">{r.store!.plan}</span></td><td>{money(r.revenue)}</td></tr>)}</tbody></table>}</div>
      <div className="card ov-rise" style={{ animationDelay: '700ms' }}><div className="ov-cardhead"><h3>Plans &amp; orders by status</h3><Link href="/owner/plans" className="ov-link ov-viewall">Manage plans →</Link></div>
        {k.planRows.length === 0 ? <p className="muted">No stores yet.</p> : <table><tbody>
          {k.planRows.map(r => <tr key={r.plan}><td><span className="pill">{r.plan}</span></td>
            <td>{r.stores} stores</td><td>{r.price > 0 ? `${money(r.price)}/mo · MRR ${money(r.mrr)}` : 'Free'}</td></tr>)}
        </tbody></table>}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          {k.statusRows.map(s => <span className="pill" key={s.status}>{s.status}: {s.count} · {money(s.total)}</span>)}
        </div></div>
      <div className="card ov-rise" style={{ animationDelay: '760ms' }}><div className="ov-cardhead"><h3>Newest stores</h3></div>
        {k.recentStores.length === 0 ? <p className="muted">No stores yet.</p> : <table><tbody>{k.recentStores.slice(0, 5).map(s => <tr key={s.id}>
          <td><Link href={`/s/${s.slug}`} target="_blank" rel="noopener noreferrer" className="ov-link">{s.name}</Link><div className="muted">{s.owner.email}</div></td>
          <td><span className="pill">{s.plan}</span></td><td>{s._count.products} products<br />{s._count.orders} orders</td></tr>)}</tbody></table>}</div>
    </div>
    {checklist.length > 0 && <div className="card ov-setup">
      <h3>Setup</h3>
      {checklist.map(c => <Link key={c.label} href={c.href} className="ov-setup-row">
        <span>{c.label}</span><span aria-hidden="true">›</span></Link>)}
    </div>}
  </div>;
}
