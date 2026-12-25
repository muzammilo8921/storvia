// Atomic webhook-event claim shared by owner billing and seller payment
// webhooks. Idempotency contract:
// - first delivery            -> "new"       (caller processes)
// - already processed         -> "duplicate" (caller no-ops, 200)
// - another delivery is still
//   processing it right now   -> "duplicate" (caller no-ops, 200; the
//                                in-flight delivery owns the outcome and
//                                the provider retry after a failure is
//                                handled by the failed/stale paths below)
// - previous attempt failed,
//   or processing went stale
//   (crashed handler)         -> "retry"     (caller processes; CAS ensures
//                                only one concurrent retry wins the claim)
import {prisma} from './prisma';

const STALE_PROCESSING_MS = 10 * 60_000;

export async function claimWebhookEvent(
  provider: string,
  providerEventId: string,
  type: string,
): Promise<'new' | 'duplicate' | 'retry'> {
  const db: any = prisma;
  try {
    await db.webhookEvent.create({
      data: {provider, providerEventId, type, status: 'processing', attempts: 1},
    });
    return 'new';
  } catch {
    const row = await db.webhookEvent.findUnique({
      where: {provider_providerEventId: {provider, providerEventId}},
    }).catch(() => null);
    if (!row) return 'new'; // create failed for another reason; let handler run
    if (row.status === 'processed') return 'duplicate';
    const staleBefore = new Date(Date.now() - STALE_PROCESSING_MS);
    // CAS: only one concurrent redelivery can flip failed/stale-processing
    // back to processing; losers see count 0 and no-op as duplicates.
    const claimed = await db.webhookEvent.updateMany({
      where: {
        id: row.id,
        OR: [
          {status: 'failed'},
          {status: 'processing', processedAt: {lt: staleBefore}},
        ],
      },
      data: {status: 'processing', processedAt: new Date(), attempts: {increment: 1}},
    }).catch(() => ({count: 0}));
    return claimed.count > 0 ? 'retry' : 'duplicate';
  }
}

export async function markWebhookEvent(
  provider: string,
  providerEventId: string,
  status: 'processed' | 'failed',
): Promise<void> {
  await (prisma as any).webhookEvent.updateMany({
    where: {provider, providerEventId},
    data: {status, processedAt: new Date()},
  }).catch(() => {});
}
