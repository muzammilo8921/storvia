import { prisma } from '@/lib/prisma';
import { requireStore } from '@/lib/auth';
import { Crud, CampaignForm } from '@/components/crud';
import { MarketingAutomations } from '@/components/marketing-automations';
import { parseMarketingConfig, segmentCounts, SEGMENTS } from '@/lib/marketing';
export const dynamic = 'force-dynamic';
export default async function Page({ params }: { params: Promise<{ storeSlug: string }> }) {
  const { storeSlug } = await params;
  const ctx = await requireStore(storeSlug);
  if (!ctx) return null;
  const items = await prisma.subscriber.findMany({ where: { storeId: ctx.store.id }, orderBy: { createdAt: 'desc' } });
  // Double opt-in: only status='subscribed' receives campaigns/flows.
  // Pending = confirmation email sent, not yet confirmed. Unsubscribed and
  // suppressed people are never emailed.
  const subscribed = items.filter(i => i.status === 'subscribed').length;
  const pending = items.filter(i => i.status === 'pending').length;
  const unsubscribed = items.filter(i => i.status === 'unsubscribed').length;
  const counts = await segmentCounts(ctx.store.id).catch(() => null);
  const segments = SEGMENTS.map(s => ({ id: s.id, label: s.label, count: counts?.[s.id] ?? 0 }));
  const plain = items.map(i => ({
    ...JSON.parse(JSON.stringify(i)),
    joined: new Date(i.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
  }));
  return <div><h1>Newsletter</h1>
    <p className="muted">{subscribed} confirmed {subscribed === 1 ? 'person' : 'people'} will receive your campaigns.
      New signups confirm by email first (double opt-in){pending ? ` — ${pending} waiting to confirm` : ''}.
      Unsubscribed people stay listed for history but are never emailed.</p>
    <div className="row" style={{ gap: 12, flexWrap: 'wrap', margin: '16px 0' }} aria-label="Subscriber summary">
      <div className="card" style={{ flex: '1 1 140px' }}><p className="muted">Subscribed</p><h2>{subscribed}</h2></div>
      <div className="card" style={{ flex: '1 1 140px' }}><p className="muted">Pending confirm</p><h2>{pending}</h2></div>
      <div className="card" style={{ flex: '1 1 140px' }}><p className="muted">Unsubscribed</p><h2>{unsubscribed}</h2></div>
      <div className="card" style={{ flex: '1 1 140px' }}><p className="muted">Total listed</p><h2>{items.length}</h2></div>
    </div>
    <Crud slug={storeSlug} resource="subscribers" items={plain}
      columns={[{ key: 'email', label: 'Email' }, { key: 'status', label: 'Status' }, { key: 'joined', label: 'Joined' }]}
      fields={[{ key: 'email', label: 'Email', type: 'email' }]} addLabel="Add subscriber" />
    <CampaignForm slug={storeSlug} segments={segments} />
    <MarketingAutomations slug={storeSlug} initial={parseMarketingConfig(ctx.store.settings)} />
  </div>;
}
