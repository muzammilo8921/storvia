import {jsonRoute} from '@/lib/api-error';
import { NextResponse } from 'next/server';
import {assertStoreWritable} from '@/lib/tenant';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireStore, logActivity } from '@/lib/auth';
import { parseJSON } from '@/lib/utils';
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
  const status = new URL(req.url).searchParams.get('status') || '';
  const where: any = { storeId: c!.store.id };
  if (['sent', 'failed', 'dev', 'skipped', 'suppressed'].includes(status)) where.status = status;
  const [log, suppressions, counts] = await Promise.all([
    (prisma as any).emailLog.findMany({ where, orderBy: { createdAt: 'desc' }, take: 100 }),
    (prisma as any).emailSuppression.findMany({ where: { storeId: c!.store.id }, orderBy: { createdAt: 'desc' }, take: 200 }),
    (prisma as any).emailLog.groupBy({ by: ['status'], where: { storeId: c!.store.id }, _count: true }).catch(() => []),
  ]);
  return NextResponse.json({
    ok: true, log, suppressions,
    counts: Object.fromEntries(counts.map((r: any) => [r.status, r._count])),
    messaging: messagingFromSettings(parseJSON<any>(c!.store.settings, {})),
    messagingStatus: MESSAGING_STATUS,
  });
}

const Body = z.discriminatedUnion('action', [
  // Sellers may only create MANUAL suppressions. unsubscribe/bounce/
  // complaint are system/recipient facts — letting a seller forge them
  // would create suppressions no confirm link could ever clear.
  z.object({ action: z.literal('suppress'), email: z.string().email().max(200),
    reason: z.literal('manual').default('manual') }),
  z.object({ action: z.literal('unsuppress'), email: z.string().email().max(200) }),
  z.object({ action: z.literal('messaging'),
    smsOrderUpdates: z.boolean(), whatsappOrderUpdates: z.boolean(),
    whatsappCodConfirm: z.boolean(), senderId: z.string().max(20).default('') }),
]);

async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { error, c } = await ctx(slug); if (error) return error;const __pw=assertStoreWritable((c as any)?.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: 'Invalid input.' }, { status: 400 });
  const d = p.data;
  try {
    if (d.action === 'suppress') {
      const row = await addSuppression(c!.store.id, d.email, d.reason, 'dashboard');
      // Keep the newsletter list in step: suppressed = unsubscribed there too.
      await prisma.subscriber.updateMany({ where: { storeId: c!.store.id, email: row.email }, data: { status: 'unsubscribed' } });
      await logActivity(c!.user.email, 'email.suppress', `${slug} ${row.email} ${d.reason}`);
      await logActivity(row.email, 'subscriber.unsubscribe', c!.store.id, { storeId: c!.store.id });
      return NextResponse.json({ ok: true, suppression: row });
    }
    if (d.action === 'unsuppress') {
      const r = await removeSuppression(c!.store.id, d.email);
      if (!r.count)
        return NextResponse.json({ error: 'Only manual suppressions can be removed here. Unsubscribe clears only when the person re-subscribes and confirms; bounce/complaint cannot be removed.' }, { status: 409 });
      await logActivity(c!.user.email, 'email.unsuppress', `${slug} ${d.email.toLowerCase()}`);
      return NextResponse.json({ ok: true });
    }
    // Messaging preferences only — no provider is connected, nothing sends.
    const stored = parseJSON<any>(c!.store.settings, {});
    const settings = { ...(stored && typeof stored === 'object' ? stored : {}),
      messaging: { smsOrderUpdates: d.smsOrderUpdates, whatsappOrderUpdates: d.whatsappOrderUpdates,
        whatsappCodConfirm: d.whatsappCodConfirm, senderId: d.senderId.trim() } };
    await prisma.store.update({ where: { id: c!.store.id }, data: { settings: JSON.stringify(settings) } });
    await logActivity(c!.user.email, 'messaging.preferences', slug);
    return NextResponse.json({ ok: true, messaging: messagingFromSettings(settings), messagingStatus: MESSAGING_STATUS });
  } catch (e: any) {
    console.error('[notifications]', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Could not save.' }, { status: 400 });
  }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
