import { prisma } from '@/lib/prisma';
import { requireStore } from '@/lib/auth';
import { isOwnerAdmin } from '@/lib/tenant';
import { SettingsNav } from '@/components/settings-nav';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

// Store activity / audit log. Owner/admin: whole store. Staff: own actions.
export default async function Page({ params, searchParams }:
  { params: Promise<{ storeSlug: string }>; searchParams: Promise<{ q?: string }> }) {
  const { storeSlug } = await params;
  const { q = '' } = await searchParams;
  const ctx = await requireStore(storeSlug);
  if (!ctx) redirect(`/dashboard/${storeSlug}`);
  const query = q.trim().slice(0, 100);
  const where: any = { AND: [{ OR: [
    { storeId: ctx.store.id },
    { storeId: null, detail: storeSlug },
    { storeId: null, detail: { startsWith: `${storeSlug} ` } },
  ] }] };
  if (!isOwnerAdmin(ctx.role)) where.AND.push({ actor: ctx.user.email });
  if (query) where.AND.push({ OR: [
    { actor: { contains: query } }, { action: { contains: query } }, { detail: { contains: query } },
  ] });
  const logs = await (prisma as any).activityLog.findMany({
    where, orderBy: { createdAt: 'desc' }, take: 100,
    select: { id: true, actor: true, action: true, detail: true, createdAt: true },
  });
  return (
    <div>
      <h1>Activity</h1>
      <SettingsNav slug={storeSlug} />
      <p className="muted">{isOwnerAdmin(ctx.role)
        ? 'Every staff, settings, export and money action in this store.'
        : 'Your actions in this store.'}</p>
      <form method="get" className="row" style={{ gap: 8, maxWidth: 640 }}>
        <input className="input" type="search" name="q" defaultValue={query}
          aria-label="Search activity" placeholder="Search actor, action…" />
        <button className="btn small" type="submit">Search</button>
        <a className="btn small secondary"
          href={`/api/dashboard/${storeSlug}/activity?format=csv${query ? `&q=${encodeURIComponent(query)}` : ''}`}>Export CSV</a>
      </form>
      {logs.length === 0
        ? <p className="muted" role="status">No activity{query ? ` matches “${query}”` : ' yet'}.</p>
        : <div style={{ overflowX: 'auto', maxWidth: 960 }}><table>
            <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Detail</th></tr></thead>
            <tbody>{logs.map((l: any) => (
              <tr key={l.id}>
                <td>{new Date(l.createdAt).toLocaleString()}</td>
                <td>{l.actor}</td>
                <td><span className="pill">{l.action}</span></td>
                <td>{l.detail}</td>
              </tr>))}
            </tbody>
          </table></div>}
    </div>
  );
}
