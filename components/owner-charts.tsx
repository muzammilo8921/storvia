import type { DayPoint, Slice } from '@/lib/owner-analytics';
import { money } from '@/lib/utils';

/** Dependency-free SVG charts (server-rendered, glass styling) for the owner portal. */
const COLORS = ['#8b5cf6', '#f59e0b', '#38bdf8', '#34d399', '#f472b6', '#facc15', '#94a3b8', '#fb7185'];
const glass: React.CSSProperties = {
  background: 'linear-gradient(145deg,rgba(255,255,255,.82),rgba(237,233,254,.55))',
  backdropFilter: 'blur(14px)', WebkitBackdropFilter: 'blur(14px)',
  border: '1px solid rgba(139,92,246,.22)', borderRadius: 20, padding: 22,
  boxShadow: '0 12px 34px rgba(76,29,149,.10)',
};
export const chartCard = glass;

/** Light white-glass motion for owner analytics: staggered entrance, chart draw-in,
 *  hover lift/emphasis, keyboard focus, and reduced-motion respect. Server-rendered. */
export function OwnerAnalyticsStyles() {
  return <style>{`
    @keyframes oa-rise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
    @keyframes oa-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
    @keyframes oa-fade{from{opacity:0}to{opacity:1}}
    @keyframes oa-grow-y{from{transform:scaleY(0)}to{transform:scaleY(1)}}
    @keyframes oa-grow-x{from{transform:scaleX(0)}to{transform:scaleX(1)}}
    @keyframes oa-donut-in{from{opacity:0;transform:rotate(-24deg) scale(.92)}to{opacity:1;transform:none}}
    .oa-card{transition:transform .35s cubic-bezier(.22,1,.36,1),box-shadow .35s ease;animation:oa-rise .7s cubic-bezier(.22,1,.36,1) backwards}
    .oa-card:hover{transform:translateY(-3px);box-shadow:0 20px 44px rgba(76,29,149,.16)}
    .oa-kpis>*{animation:oa-rise .65s cubic-bezier(.22,1,.36,1) backwards}
    .oa-kpis>*:nth-child(2){animation-delay:.06s}.oa-kpis>*:nth-child(3){animation-delay:.12s}
    .oa-kpis>*:nth-child(4){animation-delay:.18s}.oa-kpis>*:nth-child(5){animation-delay:.24s}
    .oa-kpis>*:nth-child(6){animation-delay:.30s}.oa-kpis>*:nth-child(7){animation-delay:.36s}
    .oa-kpis>*:nth-child(8){animation-delay:.42s}
    .oa-pill{transition:transform .25s ease,box-shadow .25s ease,background .25s ease}
    .oa-pill:hover{transform:translateY(-2px);box-shadow:0 10px 24px rgba(124,58,237,.22)}
    .oa-pill:focus-visible{outline:3px solid rgba(124,58,237,.45);outline-offset:3px}
    .oa-line{stroke-dasharray:1;animation:oa-draw 1.4s cubic-bezier(.22,1,.36,1) both}
    .oa-line-orders{animation-delay:.25s}
    .oa-area{animation:oa-fade 1.1s ease .35s both}
    .oa-point{transition:r .2s ease,opacity .2s ease;cursor:pointer}
    .oa-point:hover{r:6}
    .oa-bar{transform-box:fill-box;transform-origin:50% 100%;animation:oa-grow-y .8s cubic-bezier(.22,1,.36,1) both;transition:opacity .2s ease}
    .oa-bar:hover{opacity:.72}
    .oa-donut{transform-origin:50% 50%;animation:oa-donut-in .9s cubic-bezier(.22,1,.36,1) both}
    .oa-donut-seg{transition:opacity .25s ease,stroke-width .25s ease;cursor:pointer}
    .oa-donut-seg:hover{opacity:.78;stroke-width:29}
    .oa-rank-fill{transform-origin:0 50%;animation:oa-grow-x 1s cubic-bezier(.22,1,.36,1) both}
    .oa-scroll{overflow-x:visible;scrollbar-width:thin;-webkit-overflow-scrolling:touch}
    .oa-scroll>svg{min-width:560px}
    .oa-chart:focus-visible{outline:3px solid rgba(124,58,237,.45);outline-offset:3px;border-radius:12px}
    @media (prefers-reduced-motion:reduce){
      .oa-card,.oa-kpis>*,.oa-line,.oa-area,.oa-bar,.oa-donut,.oa-rank-fill{animation:none!important}
      .oa-card,.oa-pill,.oa-point,.oa-bar,.oa-donut-seg{transition:none!important}
      .oa-card:hover,.oa-pill:hover{transform:none}
    }
  `}</style>;
}

function Empty({ text }: { text: string }) {
  return <p className="muted" style={{ padding: '28px 0', textAlign: 'center' }}>{text}</p>;
}

/** Smooth revenue area + orders line over time, with per-day <title> tooltips. */
export function RevenueAreaChart({ series }: { series: DayPoint[] }) {
  if (!series.some(p => p.revenue > 0 || p.orders > 0)) return <Empty text="No orders in this period yet — revenue will chart here as stores sell." />;
  const W = 720, H = 240, pad = 34;
  const maxRev = Math.max(...series.map(p => p.revenue), 1);
  const maxOrd = Math.max(...series.map(p => p.orders), 1);
  const x = (i: number) => pad + (i / Math.max(series.length - 1, 1)) * (W - pad * 2);
  const yRev = (v: number) => H - 26 - (v / maxRev) * (H - 56);
  const yOrd = (v: number) => H - 26 - (v / maxOrd) * (H - 56);
  const line = (pts: [number, number][]) => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  const revPts = series.map((p, i): [number, number] => [x(i), yRev(p.revenue)]);
  const ordPts = series.map((p, i): [number, number] => [x(i), yOrd(p.orders)]);
  const area = `${line(revPts)} L${x(series.length - 1)},${H - 26} L${x(0)},${H - 26} Z`;
  const step = Math.ceil(series.length / 8);
  const totRev = series.reduce((a, p) => a + p.revenue, 0);
  const totOrd = series.reduce((a, p) => a + p.orders, 0);
  return (
    <div className="oa-scroll"><svg className="oa-chart" tabIndex={0} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Daily platform revenue and orders over ${series.length} days. Total ${money(totRev)} from ${totOrd} orders. Peak day ${money(maxRev)}.`} style={{ width: '100%', height: 'auto', display: 'block' }}>
      <defs>
        <linearGradient id="oa-rev" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#8b5cf6" stopOpacity=".55" /><stop offset="100%" stopColor="#8b5cf6" stopOpacity=".04" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75, 1].map(f => <line key={f} x1={pad} x2={W - pad} y1={yRev(maxRev * f)} y2={yRev(maxRev * f)} stroke="#ddd6fe" strokeDasharray="3 5" />)}
      <text x={pad} y={16} fontSize="12" fill="#6b7280">Peak day {money(maxRev)}</text>
      <path className="oa-area" d={area} fill="url(#oa-rev)" />
      <path className="oa-line" pathLength={1} d={line(revPts)} fill="none" stroke="#7c3aed" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      <path className="oa-line oa-line-orders" pathLength={1} d={line(ordPts)} fill="none" stroke="#f59e0b" strokeWidth="2" strokeOpacity=".85" strokeLinejoin="round" strokeLinecap="round" />
      {series.map((p, i) => (
        <g key={p.date}>
          <circle className="oa-point" cx={x(i)} cy={yRev(p.revenue)} r="3" fill="#7c3aed"><title>{`${p.label}: ${money(p.revenue)} · ${p.orders} orders · ${p.newUsers} new users · ${p.newStores} new stores`}</title></circle>
          {i % step === 0 && <text x={x(i)} y={H - 6} fontSize="11" fill="#6b7280" textAnchor="middle">{p.label}</text>}
        </g>
      ))}
      <g fontSize="12" fill="#374151">
        <rect x={W - 230} y={4} width="12" height="4" rx="2" fill="#7c3aed" /><text x={W - 212} y={10}>Revenue</text>
        <rect x={W - 130} y={4} width="12" height="4" rx="2" fill="#f59e0b" /><text x={W - 112} y={10}>Orders</text>
      </g>
    </svg></div>
  );
}

/** Daily new users vs new stores (grouped bars). */
export function GrowthBars({ series }: { series: DayPoint[] }) {
  if (!series.some(p => p.newUsers > 0 || p.newStores > 0)) return <Empty text="No new signups or stores in this period yet." />;
  const W = 720, H = 200, pad = 30;
  const max = Math.max(...series.map(p => Math.max(p.newUsers, p.newStores)), 1);
  const slot = (W - pad * 2) / series.length;
  const bw = Math.max(2, Math.min(14, slot / 2 - 1));
  const h = (v: number) => Math.max(v ? 3 : 0, (v / max) * (H - 52));
  const step = Math.ceil(series.length / 8);
  const totUsers = series.reduce((a, p) => a + p.newUsers, 0);
  const totStores = series.reduce((a, p) => a + p.newStores, 0);
  return (
    <div className="oa-scroll"><svg className="oa-chart" tabIndex={0} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Daily new users and new stores over ${series.length} days. Total ${totUsers} new users and ${totStores} new stores.`} style={{ width: '100%', height: 'auto', display: 'block' }}>
      {series.map((p, i) => {
        const cx = pad + slot * i + slot / 2;
        return (
          <g key={p.date}>
            <rect className="oa-bar" style={{ animationDelay: `${Math.min(i * 18, 540)}ms` }} x={cx - bw - 1} y={H - 26 - h(p.newUsers)} width={bw} height={h(p.newUsers)} rx="2" fill="#38bdf8"><title>{`${p.label}: ${p.newUsers} new users`}</title></rect>
            <rect className="oa-bar" style={{ animationDelay: `${Math.min(i * 18 + 90, 630)}ms` }} x={cx + 1} y={H - 26 - h(p.newStores)} width={bw} height={h(p.newStores)} rx="2" fill="#34d399"><title>{`${p.label}: ${p.newStores} new stores`}</title></rect>
            {i % step === 0 && <text x={cx} y={H - 6} fontSize="11" fill="#6b7280" textAnchor="middle">{p.label}</text>}
          </g>
        );
      })}
      <g fontSize="12" fill="#374151">
        <rect x={W - 230} y={4} width="12" height="10" rx="2" fill="#38bdf8" /><text x={W - 212} y={13}>New users</text>
        <rect x={W - 130} y={4} width="12" height="10" rx="2" fill="#34d399" /><text x={W - 112} y={13}>New stores</text>
      </g>
    </svg></div>
  );
}

/** Donut with legend + shares; used for order status, plans, payments. */
export function DonutChart({ slices, emptyText }: { slices: Slice[]; emptyText: string }) {
  const total = slices.reduce((a, s) => a + s.value, 0);
  if (!total) return <Empty text={emptyText} />;
  const R = 62, C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <div style={{ display: 'flex', gap: 18, alignItems: 'center', flexWrap: 'wrap' }}>
      <svg viewBox="0 0 160 160" role="img" aria-label={slices.map(s => `${s.label} ${s.value}`).join(', ')} className="oa-donut" style={{ width: 150, height: 150, flexShrink: 0 }}>
        {slices.map((s, i) => {
          const frac = s.value / total;
          const el = <circle className="oa-donut-seg" key={s.label} cx="80" cy="80" r={R} fill="none" stroke={COLORS[i % COLORS.length]} strokeWidth="24"
            strokeDasharray={`${Math.max(frac * C - 2, 0)} ${C}`} strokeDashoffset={-offset * C} transform="rotate(-90 80 80)">
            <title>{`${s.label}: ${s.value} (${Math.round(frac * 100)}%)`}</title></circle>;
          offset += frac; return el;
        })}
        <text x="80" y="78" textAnchor="middle" fontSize="24" fontWeight="800" fill="#111827">{total}</text>
        <text x="80" y="96" textAnchor="middle" fontSize="11" fill="#6b7280">total</text>
      </svg>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 7, fontSize: 14, textTransform: 'capitalize' }}>
        {slices.map((s, i) => (
          <li key={s.label} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span style={{ width: 11, height: 11, borderRadius: 3, background: COLORS[i % COLORS.length], display: 'inline-block' }} />
            {s.label} <b>{s.value}</b> <span className="muted">({Math.round((s.value / total) * 100)}%)</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Ranked horizontal bars (top stores / products by revenue). */
export function RankedBars({ rows, format }: { rows: { label: string; sub?: string; value: number }[]; format: (n: number) => string }) {
  if (!rows.length) return <Empty text="Nothing to rank in this period yet." />;
  const max = Math.max(...rows.map(r => r.value), 1);
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {rows.map((r, i) => (
        <div key={`${r.label}-${i}`}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 14 }}>
            <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}><b>{i + 1}. {r.label}</b>{r.sub && <span className="muted"> · {r.sub}</span>}</span><b style={{ flexShrink: 0 }}>{format(r.value)}</b>
          </div>
          <div style={{ height: 9, borderRadius: 99, background: 'rgba(139,92,246,.14)', marginTop: 5, overflow: 'hidden' }}>
            <div className="oa-rank-fill" style={{ animationDelay: `${i * 90}ms`, height: '100%', width: `${Math.max(2, (r.value / max) * 100)}%`, borderRadius: 99, background: `linear-gradient(90deg,${COLORS[i % COLORS.length]},#7c3aed)` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function Delta({ value }: { value: number | null }) {
  if (value === null) return <span className="muted" style={{ fontSize: 13 }}>new this period</span>;
  const up = value >= 0;
  return <span style={{ fontSize: 13, fontWeight: 700, color: up ? '#059669' : '#dc2626' }}>{up ? '▲' : '▼'} {Math.abs(value)}% vs previous period</span>;
}
