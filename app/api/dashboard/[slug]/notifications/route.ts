import {jsonRoute} from '@/lib/api-error';
import {logEvent} from '@/lib/observability'; // dec31-next143
import {readJsonCapped} from '@/lib/capped-body';
import { NextResponse } from 'next/server';
import {assertStoreWritable} from '@/lib/tenant';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireStore, logActivity } from '@/lib/auth';
import { parseJSON } from '@/lib/utils';
import { updateStoreSettingsCas, presentPatch } from '@/lib/store-settings-cas';
import {
  addSuppression, removeSuppression, messagingFromSettings,
  MESSAGING_STATUS,
} from '@/lib/notifications-center';

export const dynamic = 'force-dynamic';

// Notifications centre API: email send log, suppression list, SMS/WhatsApp
// preferences. Owner/admin only (log contains customer emails).
async function ctx(slug: string) {
  const c = await requireStore(slug);
  if (!c) return { error: NextResponse.json({ error: 'Not allowed' }, { status: 403 }) };
  if (!['owner', 'admin'].includes(c.role))
    return { error: NextResponse.json({ error: 'Owner/admin only.' }, { status: 403 }) };
  return { c };
}

async function GETHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { error, c } = await ctx(slug); if (error) return error;
  const sp = new URL(req.url).searchParams;
  const status = sp.get('status') || '';
  const per = [10,20,25,50,100].includes(Number(sp.get('per'))) ? Number(sp.get('per')) : 25;
  const page = Math.min(2000, Math.max(1, Math.floor(Number(sp.get('page'))) || 1)); // bounded OFFSET
  const where: any = { storeId: c!.store.id };
  if (['sent', 'failed', 'dev', 'skipped', 'suppressed'].includes(status)) where.status = status;
  const [log, logTotal, suppressions, suppressionTotal, counts] = await Promise.all([
    (prisma as any).emailLog.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * per, take: per }),
    (prisma as any).emailLog.count({ where }).catch(() => 0),
    (prisma as any).emailSuppression.findMany({ where: { storeId: c!.store.id }, orderBy: { createdAt: 'desc' }, take: 200 }),
    (prisma as any).emailSuppression.count({ where: { storeId: c!.store.id } }).catch(() => 0),
    (prisma as any).emailLog.groupBy({ by: ['status'], where: { storeId: c!.store.id }, _count: true }).catch(() => []),
  ]);
  return NextResponse.json({
    ok: true,
    log: log.map((r: any) => ({ id: r.id, toEmail: r.toEmail, subject: r.subject,
      templateKey: r.templateKey, status: r.status, error: r.error || '',
      createdAt: r.createdAt })),
    suppressions: suppressions.map((r: any) => ({ id: r.id, email: r.email,
      reason: r.reason, source: r.source || '', createdAt: r.createdAt })),
    counts: Object.fromEntries(counts.map((r: any) => [r.status, r._count])),
    logTotal, logPage: page, logPer: per, suppressionTotal,
    messaging: messagingFromSettings(parseJSON<any>(c!.store.settings, {})),
    messagingStatus: MESSAGING_STATUS,
  }, { headers: { 'Cache-Control': 'no-store' } });
}

const Body = z.discriminatedUnion('action', [
  // Sellers may only create MANUAL suppressions. unsubscribe/bounce/
  // complaint are system/recipient facts — letting a seller forge them
  // would create suppressions no confirm link could ever clear.
  z.object({ action: z.literal('suppress'), email: z.string().email().max(200),
    reason: z.literal('manual').default('manual') }),
  z.object({ action: z.literal('unsuppress'), email: z.string().email().max(200) }),
  // Presence: omitted messaging fields keep stored values (no defaults
  // wiping senderId/preferences on a partial save).
  z.object({ action: z.literal('messaging'),
    smsOrderUpdates: z.boolean().optional(), whatsappOrderUpdates: z.boolean().optional(),
    whatsappCodConfirm: z.boolean().optional(), senderId: z.string().max(20).optional() }),
]);

// Same allowlist as the GET list — raw rows would ship storeId and any
// future column to the browser for no reason.
const suppressionDto = (r: any) => ({ id: r.id, email: r.email,
  reason: r.reason, source: r.source || '', createdAt: r.createdAt });

async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { error, c } = await ctx(slug); if (error) return error;const __pw=assertStoreWritable((c as any)?.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
  const p = Body.safeParse(await readJsonCapped(req,1048576));
  if (!p.success) return NextResponse.json({ error: 'Invalid input.' }, { status: 400 });
  const d = p.data;
  try {
    if (d.action === 'suppress') {
      const email = d.email.toLowerCase().trim();
      // Never downgrade an existing suppression to 'manual': manual is
      // seller-removable, so overwriting an unsubscribe (or bounce /
      // complaint / unknown legacy reason) with manual would let the
      // seller unsuppress someone who opted out or hard-bounced, and
      // would also make it confirm-clearable. Keep the stronger row.
      const existing = await (prisma as any).emailSuppression.findUnique({
        where: { storeId_email: { storeId: c!.store.id, email } } });
      if (existing && existing.reason !== 'manual') {
        await prisma.subscriber.updateMany({ where: { storeId: c!.store.id, email }, data: { status: 'unsubscribed' } });
        return NextResponse.json({ ok: true, suppression: suppressionDto(existing),
          message: `Already suppressed (${existing.reason}); that record is kept.` });
      }
      const row = await addSuppression(c!.store.id, email, 'manual', 'dashboard');
      // Race guard: a concurrent unsubscribe/bounce landing between the
      // check and the write must not have been overwritten to manual.
      if (row.reason !== 'manual')
        return NextResponse.json({ ok: true, suppression: suppressionDto(row),
          message: `Already suppressed (${row.reason}); that record is kept.` });
      // Keep the newsletter list in step: suppressed = unsubscribed there too.
      await prisma.subscriber.updateMany({ where: { storeId: c!.store.id, email: row.email }, data: { status: 'unsubscribed' } });
      await logActivity(c!.user.email, 'email.suppress', `${slug} ${row.email} manual`);
      // Freshness instant: a confirm token minted before this manual
      // suppression must not clear it (see lib/marketing confirmSubscription).
      await logActivity(row.email, 'subscriber.unsubscribe', c!.store.id, { storeId: c!.store.id });
      return NextResponse.json({ ok: true, suppression: suppressionDto(row) });
    }
    if (d.action === 'unsuppress') {
      const r = await removeSuppression(c!.store.id, d.email);
      if (!r.count)
        return NextResponse.json({ error: 'Only manual suppressions can be removed here. Unsubscribe clears only when the person re-subscribes and confirms; bounce/complaint cannot be removed.' }, { status: 409 });
      await logActivity(c!.user.email, 'email.unsuppress', `${slug} ${d.email.toLowerCase()}`);
      // Honest result: removing the manual row does not resurrect
      // consent — a subscriber row flipped to unsubscribed stays so
      // until the person re-subscribes and confirms. Never fake-ok
      // as if marketing to them is re-enabled.
      const sub = await prisma.subscriber.findUnique({
        where: { storeId_email: { storeId: c!.store.id, email: d.email.toLowerCase().trim() } },
        select: { status: true } });
      const stillUnsubscribed = !!sub && sub.status !== 'subscribed';
      return NextResponse.json({ ok: true, stillUnsubscribed,
        ...(stillUnsubscribed
          ? { message: 'Manual suppression removed. They are still unsubscribed and must subscribe again themselves to receive marketing.' }
          : {}) });
    }
    // Messaging preferences only — no provider is connected, nothing sends.
    // Presence merge over fresh stored + CAS write (see store-settings-cas).
    const patch = presentPatch(d, ['smsOrderUpdates', 'whatsappOrderUpdates',
      'whatsappCodConfirm', 'senderId']);
    if (typeof patch.senderId === 'string') patch.senderId = patch.senderId.trim();
    const r = await updateStoreSettingsCas(c!.store.id, ({ settings: stored }) => {
      const prev = messagingFromSettings(stored);
      const messaging = { ...prev, ...patch };
      return { settings: { ...stored, messaging }, value: messaging };
    });
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
    await logActivity(c!.user.email, 'messaging.preferences', slug);
    return NextResponse.json({ ok: true, messaging: r.value,
      messagingStatus: MESSAGING_STATUS });
  } catch (e: any) {
    logEvent('error','notifications.failed',{message:e instanceof Error?e.message:String(e)});
    return NextResponse.json({ error: 'Could not save.' }, { status: 400 });
  }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
