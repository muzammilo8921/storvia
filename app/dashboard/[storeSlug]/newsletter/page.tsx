import { prisma } from '@/lib/prisma';
import { requireStore } from '@/lib/auth';
import { Crud, CampaignForm } from '@/components/crud';
import { MarketingAutomations } from '@/components/marketing-automations';
import { parseMarketingConfig, segmentCounts, SEGMENTS } from '@/lib/marketing';
import { redirect } from 'next/navigation';
import { isOwnerAdmin } from '@/lib/tenant';
import { newsletterSummary, segmentOptions, subscriberActions, subscriberEmailLabel,
  subscriberJoinedLabel, subscriberStatusLabels } from '@/components/newsletter-labels';
export const dynamic = 'force-dynamic';
export const metadata={title:'Newsletter'}; // dec30-next99 own tab title (was layout default)
export default async function Page({ params }: { params: Promise<{ storeSlug: string }> }) {
  const { storeSlug } = await params;
  const ctx = await requireStore(storeSlug);
  // dec31-next111: subscriber emails + campaign UI are owner/admin
  // only (sidebar hides it, API 403s staff) — page must gate too,
  // before reading the list, not just hide the nav item.
  if (!ctx || !isOwnerAdmin(ctx.role)) redirect(`/dashboard/${storeSlug}`);
  const items = await prisma.subscriber.findMany({ where: { storeId: ctx.store.id }, orderBy: { createdAt: 'desc' } });
  // Double opt-in: only status='subscribed' receives campaigns/flows.
  // Pending = confirmation email sent, not yet confirmed. Unsubscribed and
  // suppressed people are never emailed. dec31-next139: counts/labels via
  // newsletter-labels — corrupt status/email and duplicate mailboxes read
  // "Needs fix"/"Duplicate", never confirmed; a failed segment count is
  // unknown, not a false audience of 0.
  const sum = newsletterSummary(items, { pendingSuppresses: true }); // dec31-next145: seller suppression includes pending rows
  const counts = await segmentCounts(ctx.store.id).catch(() => null);
  const segments = segmentOptions(SEGMENTS, counts);
  const statusLabels = subscriberStatusLabels(items, { pendingSuppresses: true });
  // dec31-next140: raw status stays on the row (the label goes in
  // statusLabel) so actions can match the API — Edit used to offer an
  // email change that always 400'd, Delete was shown on retained
  // unsubscribed/unknown rows that always 409. The only real edit is
  // Unsubscribe; retained rows say so.
  const actions = subscriberActions(items);
  const plain = items.map((i, ix) => ({
    ...JSON.parse(JSON.stringify(i)),
    emailLabel: subscriberEmailLabel(i),
    statusLabel: statusLabels[ix],
    joined: subscriberJoinedLabel(i),
    __canEdit: actions[ix].canEdit,
    __canDelete: actions[ix].canDelete,
    __actionNote: actions[ix].note,
  }));
  return <div><h1>Newsletter</h1>
    <p className="muted">{sum.header}</p>
    <div className="row" style={{ gap: 12, flexWrap: 'wrap', margin: '16px 0' }} aria-label="Subscriber summary">
      <div className="card" style={{ flex: '1 1 140px' }}><p className="muted">Subscribed</p><h2 className="news-kpi139">{sum.confirmed}</h2></div>
      <div className="card" style={{ flex: '1 1 140px' }}><p className="muted">Pending confirm</p><h2 className="news-kpi139">{sum.pending}</h2></div>
      <div className="card" style={{ flex: '1 1 140px' }}><p className="muted">Unsubscribed</p><h2 className="news-kpi139">{sum.unsubscribed}</h2></div>
      {sum.needsFix > 0 && <div className="card" style={{ flex: '1 1 140px' }}><p className="muted">Needs fix</p><h2 className="news-kpi139">{sum.needsFix}</h2></div>}
      <div className="card" style={{ flex: '1 1 140px' }}><p className="muted">Total listed</p><h2 className="news-kpi139">{sum.total}</h2></div>
    </div>
    <Crud slug={storeSlug} resource="subscribers" items={plain}
      columns={[{ key: 'emailLabel', label: 'Email' }, { key: 'statusLabel', label: 'Status' }, { key: 'joined', label: 'Joined' }]}
      fields={[{ key: 'email', label: 'Email', type: 'email' }]}
      editFields={[{ key: 'emailLabel', label: 'Email (cannot change)', type: 'readonly' },
        { key: 'status', label: 'Status', type: 'select', options: ['unsubscribed'] }]}
      editLabel="Unsubscribe" addLabel="Invite subscriber" pendingConfirmCreate
      createNote="They are not subscribed yet — they join only after confirming from their email." />
    <CampaignForm slug={storeSlug} segments={segments} />
    <MarketingAutomations slug={storeSlug} initial={parseMarketingConfig(ctx.store.settings)} />
  </div>;
}
