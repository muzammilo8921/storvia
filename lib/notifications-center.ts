import { prisma } from './prisma';
import { safePublicHttpUrl } from './url-guard';
import { SUPPRESSION_REASONS, isSuppressionReason, type SuppressionReason } from './marketing-core';
export { SUPPRESSION_REASONS, isSuppressionReason, type SuppressionReason };

// Notifications centre (Dec 24 round): suppression list, honest SMS/WhatsApp
// settings, and courier-booking basics. Rules that keep this honest:
// - Suppression is enforced in sendStoreTemplate + campaigns, never just UI.
// - SMS/WhatsApp automated sending needs the seller's OWN provider account
//   (Twilio / WhatsApp Business API). No provider is connected yet, so the
//   settings save preferences only and say so; the working paths today are
//   the WhatsApp chat button and wa.me order links the seller taps.
// - Courier booking is a manual record (seller books in their own courier
//   account, pastes the AWB/tracking number). Storvia never claims an API
//   booking happened. Tracking info feeds the shipped email.


// Marketing templates: blocked by every suppression reason.
// Transactional (order_*, staff_invite, alerts): blocked only by
// bounce/complaint — an unsubscribe must not stop order emails.
const MARKETING_KEYS = new Set(['newsletter_welcome', 'abandoned_cart', 'back_in_stock', 'welcome', 'campaign']);
export const isMarketingKey = (key: string) =>
  MARKETING_KEYS.has(key) || String(key).startsWith('marketing_');

// Trailing-dot domain is the same mailbox: a@gmail.com. must hit the
// suppression recorded for a@gmail.com, never mail through it.
const normEmail = (e: string) => String(e || '').trim().toLowerCase().replace(/\.+$/,'');

export async function suppressionFor(storeId: string, email: string, db: any = prisma) {
  // No .catch(() => null): a failed lookup must fail closed (caller
  // stops the send), not read as "not suppressed".
  return db.emailSuppression
    .findUnique({ where: { storeId_email: { storeId, email: normEmail(email) } } });
}

/** Returns the blocking suppression row, or null when sending is allowed. */
export async function blockedBySuppression(storeId: string, email: string, templateKey: string) {
  // Subscriber status is a second suppression record: a dashboard/legacy
  // unsubscribe flip with no suppression-table row must still block
  // marketing. Unknown legacy status fails closed for marketing too.
  // No .catch: a failed lookup throws and stops the send.
  if (isMarketingKey(templateKey)) {
    const sub = await prisma.subscriber.findFirst({
      where: { storeId, email: normEmail(email) }, select: { status: true } });
    if (sub && sub.status !== 'subscribed' && sub.status !== 'pending')
      return { reason: 'unsubscribe' } as any;
  }
  const row = await suppressionFor(storeId, email);
  if (!row) return null;
  // Unknown legacy reason: fail closed for every template, never guess
  // that a corrupt suppression row is safe to mail through.
  if (!isSuppressionReason(row.reason)) return row;
  if (isMarketingKey(templateKey)) return row;
  return ['bounce', 'complaint'].includes(row.reason) ? row : null;
}

export async function addSuppression(storeId: string, email: string, reason: SuppressionReason, source = '', db: any = prisma) {
  // Runtime enum check: TS types do not stop a route/body passing junk.
  if (!isSuppressionReason(reason)) throw new Error('Unknown suppression reason.');
  const e = normEmail(email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new Error('Enter a valid email.');
  const src = source.slice(0, 120);
  // Never downgrade bounce/complaint to unsubscribe/manual. The old
  // read-then-upsert raced: an opt-out that read "no row" could upsert
  // over a bounce written in between, resurrecting a dead address for
  // fresh-confirm clearing. Conditional updateMany + create-or-retry
  // makes the no-downgrade rule atomic.
  for (let attempt = 0; attempt < 3; attempt++) {
    const existing = await suppressionFor(storeId, e, db);
    if (!existing) {
      try {
        return await db.emailSuppression.create({
          data: { storeId, email: e, reason, source: src } });
      } catch (err: any) {
        if (err?.code === 'P2002') continue; // concurrent writer won; re-read
        throw err;
      }
    }
    // Strength order: bounce/complaint > unsubscribe > manual. A weaker
    // reason must NEVER overwrite a stronger one — manual overwriting
    // unsubscribe (the race: opt-out lands between the dashboard's
    // pre-check and this write) downgraded a recipient opt-out into a
    // seller-removable manual row.
    const STRENGTH: Record<string, number> = { manual: 1, unsubscribe: 2, bounce: 3, complaint: 3 };
    if ((STRENGTH[existing.reason] ?? 99) > STRENGTH[reason])
      return existing; // keep the stronger suppression untouched
    // Refresh createdAt on re-suppression: confirm-freshness compares the
    // token's issued-at against this timestamp, so it must mean "when
    // this suppression last took effect", not first-ever creation. The
    // reason guard in the WHERE re-checks no-downgrade at write time:
    // only rows whose current reason is no stronger than the new one
    // may be overwritten (unknown legacy reasons are strongest).
    const weakerOrEqual = Object.keys(STRENGTH)
      .filter(r => STRENGTH[r] <= STRENGTH[reason]);
    const updated = await db.emailSuppression.updateMany({
      where: { id: existing.id, reason: { in: weakerOrEqual } },
      data: { reason, source: src, createdAt: new Date() } });
    if (updated.count === 1) return suppressionFor(storeId, e, db);
    // Lost a race (row upgraded/deleted under us): re-read and re-decide.
  }
  const final = await suppressionFor(storeId, e, db);
  if (final) return final;
  throw new Error('Suppression could not be recorded.');
}

export async function removeSuppression(storeId: string, email: string) {
  // Only seller-created manual suppressions can be removed by the seller.
  // unsubscribe clears only via a fresh recipient confirmation (token
  // issued after the suppression); bounce/complaint/unknown never clear
  // through the dashboard or a confirm link.
  return (prisma as any).emailSuppression.deleteMany({ where: { storeId, email: normEmail(email), reason: 'manual' } });
}

// --- SMS / WhatsApp settings (preferences only until a provider connects) ---
export interface MessagingSettings {
  smsOrderUpdates: boolean;      // preference; needs seller SMS provider
  whatsappOrderUpdates: boolean; // preference; needs WhatsApp Business API
  whatsappCodConfirm: boolean;   // preference; wa.me link works today
  senderId: string;              // SMS sender ID the seller will register
}
export function messagingFromSettings(settings: any): MessagingSettings {
  const m = settings?.messaging && typeof settings.messaging === 'object' ? settings.messaging : {};
  return {
    smsOrderUpdates: m.smsOrderUpdates === true,
    whatsappOrderUpdates: m.whatsappOrderUpdates === true,
    whatsappCodConfirm: m.whatsappCodConfirm !== false,
    senderId: String(m.senderId || '').slice(0, 20),
  };
}
export const MESSAGING_STATUS = {
  sms: 'not_connected',
  whatsappApi: 'not_connected',
  note: 'Automated SMS/WhatsApp sending is not connected yet — it needs your own provider account (e.g. Twilio or WhatsApp Business API), and message cost is yours. Saving these preferences does not send anything. Working today: the WhatsApp chat button on your storefront and one-tap WhatsApp order/COD links in the dashboard.',
} as const;

// --- Courier booking basics (manual record, seller's own courier account) ---
export const COURIERS = [
  { key: 'tcs', label: 'TCS', trackingPage: 'https://www.tcsexpress.com/tracking' },
  { key: 'leopards', label: 'Leopards', trackingPage: 'https://www.leopardscourier.com/tracking' },
  { key: 'postex', label: 'PostEx', trackingPage: 'https://postex.pk/tracking' },
  { key: 'trax', label: 'Trax', trackingPage: 'https://trax.pk/tracking' },
  { key: 'mp', label: 'M&P', trackingPage: 'https://mulphilog.com/tracking' },
  { key: 'callcourier', label: 'CallCourier', trackingPage: '' },
  { key: 'self', label: 'Self delivery', trackingPage: '' },
  { key: 'other', label: 'Other', trackingPage: '' },
] as const;
export const COURIER_STATUSES = ['booked', 'picked_up', 'in_transit', 'out_for_delivery', 'delivered', 'returned', 'cancelled'] as const;
export const courierLabel = (key: string) => COURIERS.find(c => c.key === key)?.label || 'Courier';

/** Seller-pasted tracking link, shown/emailed to the customer: public
 *  https only (loopback probes the customer's machine, userinfo phishes
 *  under a courier-looking prefix). '' when unsafe/absent. */
export const safeTrackingUrl = (raw: unknown) => safePublicHttpUrl(raw, { httpsOnly: true });

/** One-line tracking text for the shipped email / WhatsApp message. */
export function trackingInfoText(b: { courier: string; trackingNumber?: string; trackingUrl?: string } | null | undefined) {
  if (!b) return '';
  const url = safeTrackingUrl(b.trackingUrl) || COURIERS.find(c => c.key === b.courier)?.trackingPage || '';
  const parts = [`Courier: ${courierLabel(b.courier)}`];
  if (b.trackingNumber) parts.push(`Tracking: ${b.trackingNumber}`);
  if (url) parts.push(`Track: ${url}`);
  return parts.join(' · ');
}

export async function latestBooking(orderId: string) {
  return (prisma as any).courierBooking
    .findFirst({ where: { orderId }, orderBy: { createdAt: 'desc' } })
    .catch(() => null);
}
