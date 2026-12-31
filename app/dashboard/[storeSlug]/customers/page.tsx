import { prisma } from '@/lib/prisma';
import { requireStore } from '@/lib/auth';
import { parseJSON, defaultSettings } from '@/lib/utils';
import CustomersList from '@/components/customers-list';
import { LoyaltyPanel } from '@/components/loyalty-panel';
import { hasApp } from '@/lib/apps';
import { loadCrmCustomers } from '@/lib/customer-crm';
import { parseSegmentDef, evaluateSegment, segmentStats } from '@/lib/customer-segments';
import type { CustomerRow } from '@/lib/customers-list';

export const dynamic = 'force-dynamic';
export const metadata={title:'Customers'}; // dec30-next99 own tab title (was layout default)

export default async function Page({ params }: { params: Promise<{ storeSlug: string }> }) {
  const { storeSlug } = await params;
  const ctx = await requireStore(storeSlug);
  if (!ctx) return null;
  const sid = ctx.store.id;
  const currency = parseJSON((ctx.store as any).settings, defaultSettings).currency || 'Rs';

  // One facts loader shared with CRM API/export so segment counts agree (§06).
  const [crmRows, segmentRows] = await Promise.all([
    loadCrmCustomers(sid),
    prisma.customerSegment.findMany({ where: { storeId: sid }, orderBy: { createdAt: 'asc' } }),
  ]);
  const rows: CustomerRow[] = crmRows;
  const segments = segmentRows.map((seg) => {
    const parsed = parseSegmentDef(seg.rules);
    const def = parsed.ok ? parsed.def : { match: 'all' as const, rules: [] };
    const members = crmRows.filter((c) => evaluateSegment(def, c));
    return { id: seg.id, name: seg.name, def, ...segmentStats(members),
      share: crmRows.length ? Math.round((members.length / crmRows.length) * 100) : 0 };
  });

  return (
    <div>
      <h1>Customers</h1>
      <CustomersList slug={storeSlug} rows={rows} currency={currency} segments={segments}
        canExport={['owner', 'admin'].includes(ctx.role)} />
      {hasApp(ctx.store as any, 'loyalty') && <LoyaltyPanel slug={storeSlug} currency={currency} canManage={['owner', 'admin'].includes(ctx.role)} />}
    </div>
  );
}
