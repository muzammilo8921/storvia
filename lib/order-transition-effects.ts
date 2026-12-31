// dec31-next134: forward order-status side effects, shared by the two
// status doors that were still bare writes — v1 API-key PATCH
// (write:orders) and the owner-portal order select. Seller PATCH,
// courier mirror (next131) and COD-confirm (next132) already run
// these; an integration/owner confirming or delivering a
// digital/membership order granted nothing, earned no loyalty, sent
// no status mail, and owner moves never reached integrations.
// Parity with seller PATCH: activation paid:true (the actor is the
// seller's own delegated key / a platform-owner correction, same
// trust as the seller confirming), loyalty/CAPI self-gated on
// paid/delivered, status email with the PATCH idempotency keys.
// Same-status re-save heals activation/loyalty/mail (idempotent
// helpers) without a duplicate order.updated webhook. Failures warn
// and log, never silent. Cancel/reactivate never reach here — both
// callers refuse them (dashboard owns restock/refund/revoke).
import { logActivity } from './auth';
import { parseJSON } from './utils';
import { activatePurchases } from './product-types-server';
import { awardOrderLoyaltyEarn } from './loyalty';
import { sendPurchaseCapiForPaidOrder } from './meta-pixel';
import { emitWebhook, orderWebhookData } from './webhooks-out';
import { sendStoreTemplate } from './email-templates';
import { notificationsFromSettings } from './notifications-settings';
import { latestBooking, trackingInfoText } from './notifications-center';

const FORWARD = ['confirmed', 'ready_for_pickup', 'shipped', 'delivered'];

/** Run PATCH-parity effects for a forward transition (or same-status
 *  heal). `order` is the post-write row incl. items; `from` the status
 *  before the write. Returns warning text ('' when clean). */
export async function runForwardTransitionEffects(args: {
  store: any; order: any; from: string; to: string;
  origin: string; actorLabel: string; logRef: string;
}): Promise<string> {
  const { store, order, from, to } = args;
  if (!FORWARD.includes(to)) return '';
  const transitioned = from !== to;
  let warning = '';
  const fail = async (label: string, fn: () => Promise<any>) => {
    try { await fn(); } catch (e: any) {
      warning = (warning ? warning + ' ' : '') + label;
      await logActivity(args.actorLabel, 'order.activation_failed',
        `${args.logRef} ${order.number} ${from}->${to}: ${e?.message || ''}`).catch(() => {});
    }
  };
  await fail('Digital/membership activation failed — save the order status again to retry.',
    () => activatePurchases(order.id, { paid: true, origin: args.origin }));
  await fail('Loyalty/CAPI update failed — save the order status again to retry.', async () => {
    await awardOrderLoyaltyEarn(order.id);
    await sendPurchaseCapiForPaidOrder(parseJSON<any>(store.settings, {}),
      { ...order, status: to,
        productIds: (order.items || []).map((i: any) => i.productId).filter(Boolean) });
  });
  if (transitioned) emitWebhook(store.id, 'order.updated',
    orderWebhookData({ ...order, status: to })).catch(() => {});
  const key: any = ({ confirmed: 'order_confirmation',
    ready_for_pickup: 'order_ready_pickup', shipped: 'order_shipped',
    delivered: 'order_delivered' } as any)[to];
  const notifOff = key === 'order_confirmation'
    && !notificationsFromSettings(store.settings).orderConfirmation;
  if (key && order.email && !notifOff) {
    const booking = to === 'shipped' ? await latestBooking(order.id) : null;
    sendStoreTemplate(store, key, order.email, {
      customer_name: order.name, order_number: order.number,
      order_total: `${order.currency || 'Rs'} ${order.total}`,
      payment_method: order.paymentMethod,
      tracking_info: trackingInfoText(booking),
    }, { idempotencyKey: to === 'shipped'
      ? `order:${order.id}:shipped:${booking?.trackingNumber || ''}`
      : `order:${order.id}:status:${to}` }).catch(() => {});
  }
  return warning;
}
