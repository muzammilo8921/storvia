import CustomSelect from '../../../components/custom-select';
import Link from 'next/link';
import {ACTIVITY_CATEGORIES, actionLabel, activityStats, categoryOf, parseActivityFilter, queryActivity} from '@/lib/activity';

export const dynamic = 'force-dynamic';

const qs = (base: Record<string, string>, extra: Record<string, string>) =>
  '/owner/activity?' + new URLSearchParams({...base, ...extra}).toString();

export default async function Page({searchParams}: {searchParams: Promise<Record<string, string | string[] | undefined>>}) {
  const sp = await searchParams;
  const filter = parseActivityFilter(sp);
  const [{logs, total, page, pages}, stats] = await Promise.all([queryActivity(filter), activityStats()]);
  const keep: Record<string, string> = {};
  for (const k of ['q', 'action', 'category', 'actor', 'from', 'to'] as const)
    if (filter[k]) keep[k] = String(filter[k]);
  const csvHref = '/api/owner/activity?' + new URLSearchParams({...keep, format: 'csv'}).toString();
  const statCards: [string, number][] = [['Total events', stats.total], ['Last 24 hours', stats.today], ['Last 7 days', stats.week], ['Matching filter', total]];

  return <div>
    <h1>Activity log</h1>
    <p className="muted">Owner actions and platform events (orders, theme imports, plan changes…), newest first. Only the owner can see this.</p>

    <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 14, marginTop: 18}}>
      {statCards.map(([label, value]) => <div key={label} className="card" style={{padding: 16}}>
        <div className="muted" style={{fontSize: 13}}>{label}</div>
        <div style={{fontSize: 28, fontWeight: 800}}>{value.toLocaleString()}</div>
      </div>)}
    </div>

    <form method="get" className="card" style={{marginTop: 18, display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 12, alignItems: 'end'}}>
      <label>Search<input className="input" name="q" defaultValue={filter.q || ''} placeholder="Actor, action or detail"/></label>
      <label>Category<CustomSelect className="input" name="category" defaultValue={filter.category || ''}>
        <option value="">All categories</option>
        {Object.keys(ACTIVITY_CATEGORIES).map(c => <option key={c} value={c}>{actionLabel(c)}</option>)}
      </CustomSelect></label>
      <label>Action<CustomSelect className="input" name="action" defaultValue={filter.action || ''}>
        <option value="">All actions</option>
        {stats.actions.map(a => <option key={a.action} value={a.action}>{a.action} ({a.count})</option>)}
      </CustomSelect></label>
      <label>Actor<input className="input" name="actor" defaultValue={filter.actor || ''} placeholder="email contains…"/></label>
      <label>From<input className="input" type="date" name="from" defaultValue={filter.from || ''}/></label>
      <label>To<input className="input" type="date" name="to" defaultValue={filter.to || ''}/></label>
      <div style={{display: 'flex', gap: 8, flexWrap: 'wrap'}}>
        <button className="btn small" type="submit">Filter</button>
        <Link className="btn secondary small" href="/owner/activity">Reset</Link>
        <a className="btn secondary small" href={csvHref}>Export CSV</a>
      </div>
    </form>

    <div className="card" style={{overflowX: 'auto', marginTop: 18}}>
      <table>
        <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Category</th><th>Detail</th></tr></thead>
        <tbody>{logs.map(l => <tr key={l.id}>
          <td style={{whiteSpace: 'nowrap'}}>{l.createdAt.toLocaleString()}</td>
          <td>{l.actor || '—'}</td>
          <td><span className="pill" title={l.action}>{actionLabel(l.action)}</span></td>
          <td className="muted">{categoryOf(l.action)}</td>
          <td className="muted">{l.detail}</td>
        </tr>)}</tbody>
      </table>
      {logs.length === 0 && <p className="muted">No activity matches. Events appear here as soon as owner actions, orders or theme imports happen.</p>}
    </div>

    {pages > 1 && <div style={{display: 'flex', gap: 10, alignItems: 'center', marginTop: 16, flexWrap: 'wrap'}}>
      {page > 1 && <Link className="btn secondary small" href={qs(keep, {page: String(page - 1)})}>← Previous</Link>}
      <span className="muted">Page {page} of {pages} · {total.toLocaleString()} events</span>
      {page < pages && <Link className="btn secondary small" href={qs(keep, {page: String(page + 1)})}>Next →</Link>}
    </div>}
  </div>;
}
