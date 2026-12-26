import { prisma } from './prisma';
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
export const isMarketingKey = (key: string) => MARKETING_KEYS.has(key);

const normEmail = (e: string) => String(e || '').trim().toLowerCase();

export async function suppressionFor(storeId: string, email: string) {
  // No .catch(() => null): a failed lookup must fail closed (caller
  // stops the send), not read as "not suppressed".
  return (prisma as any).emailSuppression
    .findUnique({ where: { storeId_email: { storeId, email: normEmail(email) } } });
}

/** Returns the blocking suppression row, or null when sending is allowed. */
export async function blockedBySuppression(storeId: string, email: string, templateKey: string) {
  const row = await suppressionFor(storeId, email);
  if (!row) return null;
  // Unknown legacy reason: fail closed for every template, never guess
  // that a corrupt suppression row is safe to mail through.
  if (!isSuppressionReason(row.reason)) return row;
  if (isMarketingKey(templateKey)) return row;
  return ['bounce', 'complaint'].includes(row.reason) ? row : null;
}

export async function addSuppression(storeId: string, email: string, reason: SuppressionReason, source = '') {
  // Runtime enum check: TS types do not stop a route/body passing junk.
  if (!isSuppressionReason(reason)) throw new Error('Unknown suppression reason.');
  const e = normEmail(email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new Error('Enter a valid email.');
  // Never downgrade bounce/complaint to unsubscribe on a later opt-out.
  const existing = await suppressionFor(storeId, e);
  const keep = existing && ['bounce', 'complaint'].includes(existing.reason) && reason === 'unsubscribe';
  return (prisma as any).emailSuppression.upsert({
    where: { storeId_email: { storeId, email: e } },
    // Refresh createdAt on re-suppression: confirm-freshness compares the
    // token's issued-at against this timestamp, so it must mean "when
    // this suppression last took effect", not first-ever creation.
    update: keep ? {} : { reason, source: source.slice(0, 120), createdAt: new Date() },
    create: { storeId, email: e, reason, source: source.slice(0, 120) },
  });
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

/** One-line tracking text for the shipped email / WhatsApp message. */
export function trackingInfoText(b: { courier: string; trackingNumber?: string; trackingUrl?: string } | null | undefined) {
  if (!b) return '';
  const url = b.trackingUrl || COURIERS.find(c => c.key === b.courier)?.trackingPage || '';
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
