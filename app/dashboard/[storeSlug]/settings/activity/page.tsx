import { prisma } from '@/lib/prisma';
import { requireStore } from '@/lib/auth';
import { isOwnerAdmin } from '@/lib/tenant';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { PanelPagination } from '@/components/panel-pagination';
import { actionLabel } from '@/lib/activity';
import { parsePerPage } from '@/components/panel-pagination-util';
import { panelDateTime } from '@/components/panel-date';
import { parseJSON } from '@/lib/utils';
import { normalizeTimezone } from '@/lib/analytics-insights';
import { maskedActorIdentity } from '@/lib/whatsapp-otp-shared'; // dec31-next118
import { activitySearchWhere } from '@/lib/activity-search'; // dec31-next127

export const dynamic = 'force-dynamic';
export const metadata={title:'Activity'}; // dec30-next99 own tab title (was layout default)

// Store activity / audit log. Owner/admin: whole store. Staff: own actions.
// Server-paginated (was a silent take:100 cap with no pager): filtered
// total, per-page, Prev/Next, stable createdAt+id order so pages never
// duplicate or skip rows.
export default async function Page({ params, searchParams }:
  { params: Promise<{ storeSlug: string }>;
    searchParams: Promise<{ q?: string; page?: string; per?: string }> }) {
  const { storeSlug } = await params;
  const sp = await searchParams;
  const ctx = await requireStore(storeSlug);
  if (!ctx) redirect(`/dashboard/${storeSlug}`);
  const tz = normalizeTimezone(parseJSON<any>(ctx.store.settings, {}).timezone);
  const query = (sp.q || '').trim().slice(0, 100);
  const perPage = parsePerPage(sp.per, 25);
  const where: any = { AND: [{ OR: [
    { storeId: ctx.store.id },
    { storeId: null, detail: storeSlug },
    { storeId: null, detail: { startsWith: `${storeSlug} ` } },
  ] }] };
  if (!isOwnerAdmin(ctx.role)) where.AND.push({ actor: ctx.user.email });
  const search = activitySearchWhere(query); // dec31-next127: folded words + digit-oracle guard
  if (search) where.AND.push(search);
  const total = await (prisma as any).activityLog.count({ where }).catch(() => 0);
  const pages = Math.max(1, Math.ceil(total / perPage));
  const page = Math.min(Math.max(1, Math.floor(Number(sp.page)) || 1), pages);
  const logs = await (prisma as any).activityLog.findMany({
    where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    skip: (page - 1) * perPage, take: perPage,
    select: { id: true, actor: true, action: true, detail: true, createdAt: true },
  });
  const base = `/dashboard/${storeSlug}/settings/activity`;
  const keep = query ? `q=${encodeURIComponent(query)}&` : '';
  return (
    <div>
      <h1>Activity</h1>
      <p className="muted">{isOwnerAdmin(ctx.role)
        ? 'Every staff, settings, export and money action in this store.'
        : 'Your actions in this store.'}</p>
      <form method="get" className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <input type="hidden" name="per" value={perPage} />
        <input className="input" type="search" name="q" defaultValue={query}
          aria-label="Search activity" placeholder="Search actor, action…"
          style={{ flex: '1 1 200px', minWidth: 0 }} />
        <button className="btn small" style={{ minHeight: 44 }} type="submit">Filter</button>
        {query && <Link className="btn small secondary" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }} href={base}>Clear</Link>}
        <a className="btn small secondary" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }}
          href={`/api/dashboard/${storeSlug}/activity?format=csv${query ? `&q=${encodeURIComponent(query)}` : ''}`}>Export CSV</a>
      </form>
      {logs.length === 0
        ? <p className="muted" role="status">No activity{query ? ` matches “${query}” — try a shorter search, or Clear.` : ' yet — staff, settings and money actions will appear here.'}</p>
        : <div className="card" style={{ overflowX: 'visible', maxWidth: '100%' }}><table style={{ width: '100%', tableLayout: 'fixed' }}>
            <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Detail</th></tr></thead>
            <tbody>{logs.map((l: any) => (
              <tr key={l.id}>
                <td data-label="When" style={{ overflowWrap: 'anywhere' }}>{panelDateTime(l.createdAt, tz)}</td>
                <td data-label="Who" style={{ overflowWrap: 'anywhere' }}>{maskedActorIdentity(l.actor)}</td>
                <td><span className="pill" style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{actionLabel(l.action)}</span></td>
                <td data-label="Detail" style={{ overflowWrap: 'anywhere' }}>{l.detail}</td>
              </tr>))}
            </tbody>
          </table></div>}
      <PanelPagination page={page} perPage={perPage} total={total} label="Activity pages"
        hrefTemplate={`${base}?${keep}page={page}&per={per}`} />
    </div>
  );
}
