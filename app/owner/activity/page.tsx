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
    <p className="muted">Newest first.</p>

    <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(150px,100%),1fr))', gap: 14, marginTop: 18}}>
      {statCards.map(([label, value]) => <div key={label} className="card" style={{padding: 16}}>
        <div className="muted" style={{fontSize: 13}}>{label}</div>
        <div style={{fontSize: 28, fontWeight: 800}}>{value.toLocaleString()}</div>
      </div>)}
    </div>

    <form method="get" className="card sv-filter-row" style={{marginTop: 18, width: '100%', boxSizing: 'border-box'}}>
      <input className="input" name="q" defaultValue={filter.q || ''} placeholder="Search…" aria-label="Search actor, action or detail"/>
      <CustomSelect className="input" name="category" aria-label="Category" defaultValue={filter.category || ''}>
        <option value="">All categories</option>
        {Object.keys(ACTIVITY_CATEGORIES).map(c => <option key={c} value={c}>{actionLabel(c)}</option>)}
      </CustomSelect>
      <CustomSelect className="input" name="action" aria-label="Action" defaultValue={filter.action || ''}>
        <option value="">All actions</option>
        {stats.actions.map(a => <option key={a.action} value={a.action}>{a.action} ({a.count})</option>)}
      </CustomSelect>
      <input className="input" name="actor" defaultValue={filter.actor || ''} placeholder="Actor email…" aria-label="Actor email"/>
      <input className="input" type="date" name="from" defaultValue={filter.from || ''} aria-label="From date"/>
      <input className="input" type="date" name="to" defaultValue={filter.to || ''} aria-label="To date"/>
      <button className="btn" type="submit">Filter</button>
      <Link className="btn secondary" href="/owner/activity">Clear</Link>
      <a className="btn secondary" href={csvHref}>↓ CSV</a>
    </form>

    <div className="card" style={{overflowX:'visible', marginTop: 18}}>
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
