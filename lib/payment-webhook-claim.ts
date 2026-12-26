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
// FAIL CLOSED: a claim-store error is never read as "new" (that let two
// deliveries process one event when the DB hiccuped) and never as
// "duplicate" (that acked 200 and lost the event). It throws, the route
// returns 500, and the provider retries.
// FENCING: the claim carries the attempts counter as a fence token. A
// handler that went stale and lost the claim to a retry can no longer
// mark the event processed/failed over the new owner's claim.
import {prisma} from './prisma';

const STALE_PROCESSING_MS = 10 * 60_000;

export interface WebhookClaim {
  result: 'new' | 'duplicate' | 'retry';
  /** attempts value this claim owns; pass back to markWebhookEvent. */
  fence: number;
}

export async function claimWebhookEventFenced(
  provider: string,
  providerEventId: string,
  type: string,
): Promise<WebhookClaim> {
  const db: any = prisma;
  try {
    await db.webhookEvent.create({
      data: {provider, providerEventId, type, status: 'processing', attempts: 1, processedAt: new Date()},
    });
    return {result: 'new', fence: 1};
  } catch (e: any) {
    // Only a unique-violation means "someone claimed it first". Any other
    // create failure (DB down, schema lag) must not fall through to
    // processing unclaimed.
    if (e?.code !== 'P2002') throw e;
  }
  const row = await db.webhookEvent.findUnique({
    where: {provider_providerEventId: {provider, providerEventId}},
  });
  if (!row) throw new Error('Webhook claim row vanished; refusing to process unclaimed.');
  if (row.status === 'processed') return {result: 'duplicate', fence: row.attempts};
  if (!['processing', 'failed'].includes(row.status))
    throw new Error(`Webhook claim in unknown status "${row.status}"; refusing to ack or reprocess.`);
  const staleBefore = new Date(Date.now() - STALE_PROCESSING_MS);
  // CAS on id + attempts + claimable status: only one concurrent
  // redelivery can flip failed/stale-processing back to processing, and
  // the attempts fence means a claim that changed under us never matches.
  const claimed = await db.webhookEvent.updateMany({
    where: {
      id: row.id,
      attempts: row.attempts,
      OR: [
        {status: 'failed'},
        {status: 'processing', processedAt: {lt: staleBefore}},
      ],
    },
    data: {status: 'processing', processedAt: new Date(), attempts: {increment: 1}},
  });
  return claimed.count > 0
    ? {result: 'retry', fence: row.attempts + 1}
    : {result: 'duplicate', fence: row.attempts};
}

export async function claimWebhookEvent(
  provider: string,
  providerEventId: string,
  type: string,
): Promise<'new' | 'duplicate' | 'retry'> {
  return (await claimWebhookEventFenced(provider, providerEventId, type)).result;
}

export async function markWebhookEvent(
  provider: string,
  providerEventId: string,
  status: 'processed' | 'failed',
  fence?: number,
): Promise<void> {
  // No .catch swallow: if the outcome cannot be recorded the caller must
  // 500 so the provider retries (reprocessing is idempotent; acking an
  // unrecorded outcome is not). With a fence, only the current claim
  // owner may mark — a stale handler that lost the claim writes nothing
  // (count 0 is fine: the new owner records the real outcome).
  await (prisma as any).webhookEvent.updateMany({
    where: {
      provider, providerEventId, status: 'processing',
      ...(fence !== undefined ? {attempts: fence} : {}),
    },
    data: {status, processedAt: new Date()},
  });
}
