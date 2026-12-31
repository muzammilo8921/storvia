import CustomSelect from '../../../components/custom-select';
import Link from 'next/link';
import {ACTIVITY_CATEGORIES, actionLabel, activityStats, categoryOf, parseActivityFilter, queryActivity} from '@/lib/activity';
import {PanelPagination} from '@/components/panel-pagination';import {parsePerPage} from '@/components/panel-pagination-util';
import {activityRangeLabel} from '@/lib/activity-range'; // dec31-next132

export const dynamic = 'force-dynamic';
export const metadata={title:'Activity log'}; // dec30-next99 own tab title (was layout default)

const qs = (base: Record<string, string>, extra: Record<string, string>) =>
  '/owner/activity?' + new URLSearchParams({...base, ...extra}).toString();

export default async function Page({searchParams}: {searchParams: Promise<Record<string, string | string[] | undefined>>}) {
  const sp = await searchParams;
  const filter = parseActivityFilter(sp);
  const perPage = parsePerPage(sp.per, 50); filter.pageSize = perPage;
  const [{logs, total, page, pages}, stats] = await Promise.all([queryActivity(filter), activityStats()]);
  const keep: Record<string, string> = {};
  for (const k of ['q', 'action', 'category', 'actor', 'from', 'to'] as const)
    if (filter[k]) keep[k] = String(filter[k]);
  // Rolling range rides pagination/CSV unless a From date superseded it.
  if (filter.range && !filter.from) keep.range = filter.range;
  const csvHref = '/api/owner/activity?' + new URLSearchParams({...keep, format: 'csv'}).toString();
  // dec31-next132: link the same rolling window the card counted —
  // date-only from= widened it to UTC midnight (up to 48h / 8 days),
  // so Matching filter disagreed with the card number.
  const statCards: [string, number, string | null][] = [
    ['Total events', stats.total, '/owner/activity'],
    ['Last 24 hours', stats.today, qs({ range: '24h' }, {})],
    ['Last 7 days', stats.week, qs({ range: '7d' }, {})],
    ['Matching filter', total, null]];

  return <div>
    <h1>Activity log</h1>
    <p className="muted">Newest first.</p>

    <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(150px,100%),1fr))', gap: 14, marginTop: 18}}>
      {statCards.map(([label, value, href]) => href
        ? <Link key={label} href={href} className="card" style={{padding: 16, minHeight: 44, textDecoration: 'none', color: 'inherit'}} aria-label={`Show ${label.toLowerCase()}`}>
          <div className="muted" style={{fontSize: 13}}>{label} ›</div>
          <div style={{fontSize: 28, fontWeight: 800}}>{value.toLocaleString()}</div></Link>
        : <div key={label} className="card" style={{padding: 16}}>
          <div className="muted" style={{fontSize: 13}}>{label}</div>
          <div style={{fontSize: 28, fontWeight: 800}}>{value.toLocaleString()}</div></div>)}
    </div>

    <form method="get" className="card sv-filter-row" style={{marginTop: 18, width: '100%', boxSizing: 'border-box'}}><input type="hidden" name="per" value={perPage}/>
      {filter.range && !filter.from && <><input type="hidden" name="range" value={filter.range}/>
        <span className="pill" role="status">{activityRangeLabel(filter.range)}</span></>}
      <input className="input" name="q" defaultValue={filter.q || ''} placeholder="Search…" aria-label="Search actor, action or detail"/>
      <CustomSelect className="input" name="category" aria-label="Category" defaultValue={filter.category || ''}>
        <option value="">All categories</option>
        {Object.keys(ACTIVITY_CATEGORIES).map(c => <option key={c} value={c}>{actionLabel(c)}</option>)}
      </CustomSelect>
      <CustomSelect className="input" name="action" aria-label="Action" defaultValue={filter.action || ''}>
        <option value="">All actions</option>
        {stats.actions.map(a => <option key={a.action} value={a.action}>{actionLabel(a.action)} ({a.count})</option>)}
      </CustomSelect>
      <input className="input" name="actor" defaultValue={filter.actor || ''} placeholder="Actor email…" aria-label="Actor email"/>
      <input className="input" type="date" name="from" defaultValue={filter.from || ''} aria-label="From date"/>
      <input className="input" type="date" name="to" defaultValue={filter.to || ''} aria-label="To date"/>
      <button className="btn" style={{minHeight: 44}} type="submit">Filter</button>
      <Link className="btn secondary" style={{minHeight: 44, display: 'inline-flex', alignItems: 'center'}} href="/owner/activity">Clear</Link>
      <a className="btn secondary" style={{minHeight: 44, display: 'inline-flex', alignItems: 'center'}} href={csvHref}>↓ CSV</a>
    </form>

    <div className="card" style={{overflowX:'visible', marginTop: 18}}>
      <table style={{width: '100%', tableLayout: 'fixed'}}>
        <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Category</th><th>Detail</th></tr></thead>
        <tbody>{logs.map(l => <tr key={l.id}>
          <td data-label="When" style={{overflowWrap: 'anywhere'}}>{l.createdAt.toLocaleString('en-US', {month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit'})}</td>
          <td data-label="Who" style={{overflowWrap: 'anywhere'}}>{l.actor || '—'}</td>
          <td><span className="pill" style={{whiteSpace: 'normal', overflowWrap: 'anywhere'}}>{actionLabel(l.action)}</span></td>
          <td data-label="Category" className="muted" style={{overflowWrap: 'anywhere'}}>{categoryOf(l.action)}</td>
          <td data-label="Detail" className="muted" style={{overflowWrap: 'anywhere'}}>{l.detail}</td>
        </tr>)}</tbody>
      </table>
      {logs.length === 0 && <p className="muted" role="status">No activity matches — Clear the filter to see everything. Events appear here as soon as owner actions, orders or theme imports happen.</p>}
    </div>

    <PanelPagination page={page} perPage={perPage} total={total} label="Activity pages"
      hrefTemplate={`${qs(keep, {})}${Object.keys(keep).length ? '&' : ''}page={page}&per={per}`} />
  </div>;
}
