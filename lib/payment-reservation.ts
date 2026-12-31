// Online-payment reservations: an unpaid online order holds stock, a
// discount use, gift-card balance and loyalty points only until the
// reservation expires. Expiry (or a failed session creation) releases all
// of it exactly once, in one transaction, via a CAS on paymentStatus —
// a payment webhook racing the release either wins first (order paid,
// release no-ops) or loses (order cancelled/expired, webhook flags a
// late payment for seller refund instead of resurrecting the order).
//
// COD / bank-transfer orders are NOT reservations: the seller manages
// those manually, so they never auto-expire here.
import {prisma} from './prisma';
import {makeOrderProof} from './order-proof';
import {currencyExponent} from './markets';
import {parseJSON} from './utils';
import {getConnection,createStripeCheckoutSession,createSafepayCheckout,
  createPayFastCheckout,retrieveStripeCheckoutSession,expireStripeCheckoutSession,
  signPaymentRetryToken} from './payment-connections';
import {reverseOrderLoyalty} from './loyalty';
import {bundleComponents} from './product-types-server';
import {normalizeKind,isPreorder} from './product-types';
import {isOnlinePaymentMethod} from './checkout-payment';
import {siteUrl} from './site-url';
import {isLoopbackHost} from './url-guard'; // shared loopback set incl. mapped IPv6
import {resolveVariantByTitle} from './variants'; // dec29-next67
import {validateDomain} from './store-domains'; // dec30-next92: payment origin revalidation
import {emitWebhook, orderWebhookData} from './webhooks-out'; // dec31-next138

export const RESERVATION_TTL_MS = 2 * 60 * 60_000; // 2 hours to pay online
export const reservationExpiresAt = (order: {createdAt: Date | string}) =>
  new Date(new Date(order.createdAt).getTime() + RESERVATION_TTL_MS);
export const isReservationExpired = (order: {createdAt: Date | string}, now = new Date()) =>
  now.getTime() >= reservationExpiresAt(order).getTime();

const UNPAID = ['awaiting_payment', 'failed'];

/** Release one unpaid online order's reservation. Returns true only for
 *  the caller that won the CAS (the one that actually restored things). */
export async function releaseOrderReservation(
  orderId: string,
  reason: 'expired' | 'session_failed' = 'expired',
): Promise<boolean> {
  const released = await prisma.$transaction(async (tx: any) => {
    const order = await tx.order.findUnique({
      where: {id: orderId},
      include: {items: true, orderDiscounts: true, orderGiftCards: true},
    });
    if (!order || !isOnlinePaymentMethod(order.paymentMethod)) return null;
    if (!UNPAID.includes(order.paymentStatus)) return null;
    if (['cancelled', 'refunded', 'returned', 'shipped', 'delivered'].includes(order.status)) return null;
    const claimed = await tx.order.updateMany({
      where: {id: orderId, paymentStatus: {in: UNPAID}, status: order.status},
      data: {
        status: 'cancelled',
        paymentStatus: reason === 'expired' ? 'expired' : 'failed',
        discountRestored: true,
      },
    });
    if (claimed.count === 0) return null; // paid or released concurrently

    // Stock: mirror what checkout took (bundle components, tracked
    // variants, product-only lines; digital/membership/preorder took none).
    for (const item of order.items) {
      if (!item.productId) continue;
      const prod = await tx.product.findFirst({
        where: {id: item.productId, storeId: order.storeId}, include: {variants: true}});
      if (!prod) continue;
      const kind = normalizeKind((prod as any).kind);
      if (kind === 'digital' || kind === 'membership' || isPreorder(prod as any)) continue;
      if (kind === 'bundle') {
        for (const c of await bundleComponents(order.storeId, prod.id)) {
          if (c.unavailable || !c.trackStock || (c.backorder==='allow'||c.backorder==='allow_notify')) continue; // unavailable: nothing was taken at sale time
          const need = c.qty * item.quantity;
          if (c.variantId) {
            await tx.variant.update({where: {id: c.variantId}, data: {stock: {increment: need}}});
            const vars = await tx.variant.findMany({where: {productId: c.componentProductId}, select: {stock: true, active: true, trackStock: true}});
            await tx.product.update({where: {id: c.componentProductId},
              data: {stock: vars.filter((v: any) => v.active !== false && v.trackStock !== false).reduce((s: number, v: any) => s + Math.max(0, v.stock), 0)}});
          } else {
            await tx.product.update({where: {id: c.componentProductId}, data: {stock: {increment: need}}});
          }
        }
        continue;
      }
      const variant :any = resolveVariantByTitle(prod.variants, item.variant); // dec29-next67
      if (variant) {
        if ((variant as any).trackStock === false) continue; // checkout took none
        await tx.variant.update({where: {id: variant.id}, data: {stock: {increment: item.quantity}}});
        const vars = await tx.variant.findMany({where: {productId: prod.id}, select: {stock: true, active: true, trackStock: true}});
        await tx.product.update({where: {id: prod.id},
          data: {stock: vars.filter((v: any) => v.active !== false && v.trackStock !== false).reduce((s: number, v: any) => s + Math.max(0, v.stock), 0)}});
      } else if (!prod.variants.length) {
        await tx.product.update({where: {id: prod.id}, data: {stock: {increment: item.quantity}}});
      } // dec29-next67: variants exist but title unresolved — never inflate the mirror
    }

    // Discount uses back + redemption rows gone (per-customer cap freed).
    if (order.orderDiscounts?.length) {
      for (const od of order.orderDiscounts) {
        if (od.discountId)
          await tx.discount.updateMany({
            where: {id: od.discountId, storeId: order.storeId, usedCount: {gt: 0}},
            data: {usedCount: {decrement: 1}}});
      }
    } else if (order.discountCode) {
      await tx.discount.updateMany({
        where: {storeId: order.storeId, code: order.discountCode, usedCount: {gt: 0}},
        data: {usedCount: {decrement: 1}}});
    }
    // No .catch(()=>{}): a swallowed redemption delete committed the
    // release with the per-customer cap still consumed (gift-ledger pattern).
    await tx.discountRedemption.deleteMany({where: {orderId}});

    // Gift-card balance back, ledger-backed.
    const restoreGift = async (card: any, back: number) => {
      if (!card || !(back > 0)) return;
      await tx.giftCard.update({where: {id: card.id}, data: {balance: {increment: back}}});
      await tx.giftCardLedger.create({data: {
        storeId: order.storeId, giftCardId: card.id, orderId, delta: back,
        balanceAfter: Math.round((card.balance + back) * 100) / 100,
        reason: 'cancel_restore', note: order.number}});
    };
    if (order.orderGiftCards?.length) {
      for (const og of order.orderGiftCards) {
        const back = og.baseAmount > 0 ? og.baseAmount : og.amount;
        const card = og.giftCardId
          ? await tx.giftCard.findFirst({where: {id: og.giftCardId, storeId: order.storeId}})
          : await tx.giftCard.findFirst({where: {storeId: order.storeId, code: og.code}});
        await restoreGift(card, back);
      }
    } else if (order.giftCardCode && order.giftCardAmount > 0) {
      const card = await tx.giftCard.findFirst({
        where: {storeId: order.storeId, code: order.giftCardCode}});
      await restoreGift(card, order.giftCardAmount);
    }

    // Loyalty: redeemed points back, earned points clawed back (floored).
    await reverseOrderLoyalty(order, tx);
    return { ...order, status: 'cancelled',
      paymentStatus: reason === 'expired' ? 'expired' : 'failed' };
  });
  // dec31-next138: auto-cancel is an order.updated — integrations kept
  // fulfilling a released order. After commit, CAS winner only.
  if (released)
    emitWebhook(released.storeId, 'order.updated',
      orderWebhookData(released)).catch(() => {});
  return released !== null;
}

/** Sweep expired reservations (bounded). Called lazily from checkout and
 *  the retry route, plus the cron route — never rely on cron alone. */
export async function releaseExpiredReservations(
  args: {storeId?: string; limit?: number;
    /** Cron honesty out-param: list failure / per-order throw must not
     *  read as released=0 ok. Lazy checkout callers omit it (their own
     *  catch keeps checkout moving; the cron backstop reports). A
     *  false from releaseOrderReservation is a legit CAS no-op
     *  (paid/released concurrently), never counted as failed. */
    stats?: {listFailed: boolean; failed: number; deadlineExceeded?: boolean; remaining?: number};
    /** Total budget (batch65): 100 sequential releases had no bound;
     *  cron looped 10 batches = 1000 unbounded, killed unrecorded. */
    deadlineMs?: number} = {},
): Promise<number> {
  const cutoff = new Date(Date.now() - RESERVATION_TTL_MS);
  const rows = await prisma.order.findMany({
    where: {
      ...(args.storeId ? {storeId: args.storeId} : {}),
      paymentMethod: {in: ['stripe', 'safepay', 'payfast']},
      paymentStatus: {in: UNPAID},
      status: {notIn: ['cancelled', 'refunded', 'returned', 'shipped', 'delivered']},
      createdAt: {lt: cutoff},
    },
    select: {id: true},
    orderBy: {createdAt: 'asc'},
    take: Math.min(100, Math.max(1, args.limit ?? 20)),
  }).catch((e: any) => {
    if (args.stats) args.stats.listFailed = true;
    console.error('[payment-reservations] list failed:', e?.code || '',
      e instanceof Error ? e.message : e);
    return [] as {id: string}[];
  });
  const deadline = Date.now() + Math.min(300_000, Math.max(1_000, args.deadlineMs ?? 50_000));
  let released = 0;
  for (let ri = 0; ri < rows.length; ri++) {
    const r = rows[ri];
    if (Date.now() > deadline) {
      if (args.stats) { args.stats.deadlineExceeded = true; args.stats.remaining = rows.length - ri; }
      console.error('[payment-reservations] deadline exceeded:', rows.length - ri, 'order(s) not reached');
      break;
    }
    const ok = await releaseOrderReservation(r.id, 'expired').catch((e: any) => {
      if (args.stats) args.stats.failed++;
      console.error('[payment-reservations] release failed:', r.id, e?.code || '',
        e instanceof Error ? e.message : e);
      return false;
    });
    if (ok) released++;
  }
  return released;
}

/** Provider checkout destinations must be https: a downgraded/http URL
 *  from a provider response (or a future provider) would send the shopper
 *  — and for form-post providers the signed payment fields — in clear. */
export function httpsPaymentUrl(v: unknown): string {
  try { const u = new URL(String(v || ''));
    // Loopback destination strands the payer (and, for form-post
    // providers, posts the signed payment fields to the payer's own
    // machine) — same full set incl. trailing-dot localhost./0/8.
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
    const loopback = isLoopbackHost(host);
    return u.protocol === 'https:' && !!host && !loopback && !u.port && !u.username && !u.password // nonstandard port (:8443) = non-canonical payment destination
      ? u.toString() : '';
  } catch { return ''; }
}

export interface PaymentSessionResult {
  redirectUrl?: string;
  paymentForm?: {action: string; fields: Record<string, string>};
  paymentRef: string;
  expiresAt: Date;
  retryUrl: string;
}

/** Create (or, for Stripe, reuse the still-open) hosted payment session
 *  for an existing unpaid online order, and bind it as paymentRef.
 *  Used by checkout (first session) and the retry link. Throws Error
 *  with a customer-safe message; caller decides release vs keep. */
export async function createPaymentSessionForOrder(args: {
  store: any;
  order: any;
  origin: string;
  /** Exact minor total when known (checkout); retry recomputes from order. */
  amountMinor?: number;
  retry?: boolean;
}): Promise<PaymentSessionResult> {
  const {store, order, origin} = args;
  const slug = store.slug;
  const method = order.paymentMethod;
  if (!isOnlinePaymentMethod(method)) throw new Error('This order is not paid online.');
  const expiresAt = reservationExpiresAt(order);
  if (Date.now() >= expiresAt.getTime()) throw new Error('RESERVATION_EXPIRED');
  const conn = await getConnection(store.id, method);
  if (!conn) throw new Error('Online payment is not connected yet.');
  if (conn.mode==='test') throw new Error('Payment method is in test mode and cannot take a real payment.');
  const creds = conn.creds;
  const settings = parseJSON<any>(store.settings, {});
  const reqHost = (() => { try { return new URL(origin).hostname.toLowerCase(); } catch { return ''; } })();
  const cd = String(settings.customDomain || '').trim().toLowerCase();
  const twin = cd.split('.').length === 2 ? 'www.' + cd : (cd.startsWith('www.') ? cd.slice(4) : '');
  // dec30-next92: the success URL carries the signed order proof and
  // the IPN rides this origin — a legacy verified homograph/IP/
  // platform/hosting domain must not become that origin on stored
  // status alone. Revalidate exactly as claim time does; otherwise
  // fall back to the canonical platform origin below.
  const onCustomDomain = Boolean(cd) && validateDomain(cd).ok
    && (reqHost === cd || reqHost === twin)
    && ['verified', 'live'].includes(String(settings.domainStatus || ''));
  // Success URL carries the signed order proof and the PayFast IPN URL
  // rides this origin: production http would leak the proof in cleartext
  // and let a downgrade forge payment notifications. Fail closed.
  const originUrl = (() => { try { return new URL(origin); } catch { return null; } })();
  if (!originUrl || originUrl.username || originUrl.password
    || (originUrl.protocol !== 'https:'
      && !(originUrl.hostname === 'localhost' && process.env.NODE_ENV !== 'production')))
    throw new Error('Payment could not start.');
  // Canonical origin only — never the caller-supplied Host/port. The
  // success URL carries the signed order proof and the PayFast IPN URL
  // rides this origin: checkout reached via another store's domain, a
  // preview/attached host, or a nonstandard port would send the proof
  // (and IPN) there. Verified custom domain -> its canonical https
  // host; otherwise the configured platform origin (siteUrl), failing
  // closed in production when that is loopback/unusable. Dev keeps the
  // localhost request origin.
  const canonicalOrigin = (() => {
    if (onCustomDomain) return `https://${cd}`;
    if (process.env.NODE_ENV !== 'production'
      && (originUrl.hostname === 'localhost' || originUrl.hostname === '127.0.0.1'))
      return originUrl.origin;
    try {
      const u = new URL(siteUrl());
      // Canonical https origin only (batch62): no userinfo, no
      // nonstandard port (:8443 — URL normalises :443 away), no
      // loopback in production. Hostname keeps IPv6 brackets, and
      // loopback is all of 127/8 + *.localhost, not just 127.0.0.1.
      // Trailing dot (https://localhost.) dodged exact/suffix checks;
      // 0/8 strands the proof/IPN like 0.0.0.0.
      const host = u.hostname.toLowerCase().replace(/\.+$/,'');
      const loopback = isLoopbackHost(host);
      if (u.protocol === 'https:' && !u.username && !u.password && !u.port && !loopback)
        return u.origin;
    } catch {}
    return '';
  })();
  if (!canonicalOrigin) throw new Error('Payment could not start.');
  const base = onCustomDomain ? canonicalOrigin : `${canonicalOrigin}/s/${slug}`;
  const amountMinor = args.amountMinor
    ?? Math.round(order.total * 10 ** currencyExponent(order.currency || 'PKR'));
  if (!(amountMinor > 0)) throw new Error('Nothing to pay for this order.');
  const successUrl = `${base}/confirmation?order=${order.number}&proof=${encodeURIComponent(makeOrderProof(store.id, order.id))}`;
  const cancelUrl = `${base}/checkout`;
  const retryUrl = `${canonicalOrigin}/api/s/${slug}/checkout/retry?order=${encodeURIComponent(order.number)}`
    + `&token=${signPaymentRetryToken(slug, order.number, expiresAt)}`;

  let redirectUrl = '';
  let paymentForm: PaymentSessionResult['paymentForm'];
  let paymentRef = '';

  if (method === 'stripe') {
    // Retry: reuse the open session instead of minting a second payable
    // session for the same order (double-pay guard).
    if (args.retry && order.paymentRef) {
      const existing = await retrieveStripeCheckoutSession(creds.secretKey, order.paymentRef);
      // Fail closed on unknown state: retrieve failure (null) or an
      // unrecognised status used to fall through and mint a SECOND
      // payable session while the first might still be open — the
      // shopper could pay both. Only a known-expired session may be
      // replaced; anything else asks them to wait/retry.
      if (!existing)
        throw new Error('Payment is confirming. Check your email before paying again.');
      if (existing.status === 'open' && existing.url) {
        const reuseUrl = httpsPaymentUrl(existing.url);
        if (!reuseUrl) throw new Error('Payment could not start.');
        return {redirectUrl: reuseUrl, paymentRef: order.paymentRef, expiresAt, retryUrl};
      }
      if (existing.status !== 'expired')
        throw new Error('Payment is confirming. Check your email before paying again.');
    }
    const session = await createStripeCheckoutSession({
      secretKey: creds.secretKey, amountMinor, currency: order.currency || 'PKR',
      orderNumber: order.number, storeSlug: slug, storeName: store.name,
      customerEmail: order.email, successUrl, cancelUrl, expiresAt,
      idempotencyKey: args.retry
        ? `storvia-${slug}-${order.number}-retry-${order.paymentRef || 'first'}`
        : undefined,
    });
    if ('error' in session) throw new Error(session.error);
    redirectUrl = session.url; paymentRef = session.id;
  } else if (method === 'safepay') {
    // No way to read back/expire a Safepay tracker: a retry while the
    // first tracker may still be payable could double-charge. Retry is
    // only offered after Safepay reported failure; otherwise the
    // reservation expires and gift/discount/loyalty are restored.
    if (args.retry && order.paymentStatus !== 'failed')
      throw new Error('Payment is still open. Use the original payment page, or wait for it to expire and order again.');
    const session = await createSafepayCheckout({
      apiKey: creds.apiKey, secretKey: creds.secretKey, mode: conn.mode,
      amountMinor, currency: order.currency || 'PKR', orderId: order.number,
      metadata: {store_slug: slug}, successUrl, cancelUrl});
    if ('error' in session) throw new Error(session.error);
    redirectUrl = session.url; paymentRef = session.tracker;
  } else {
    if (args.retry && order.paymentStatus !== 'failed') throw new Error('Payment is still open. Use the original payment page, or wait for it to expire.');
    // PayFast basket = order number, so a retry re-posts the same basket.
    const form = await createPayFastCheckout({
      merchantId: creds.merchantId, merchantName: creds.merchantName,
      securedKey: creds.securedKey, mode: conn.mode, amountMinor,
      basketId: order.number, email: order.email, phone: order.phone || '',
      successUrl, failureUrl: cancelUrl,
      ipnUrl: `${canonicalOrigin}/api/webhooks/payments/payfast`,
      description: `${store.name} order ${order.number}`});
    if ('error' in form) throw new Error(form.error);
    paymentForm = form; paymentRef = order.number;
  }

  if (redirectUrl) { redirectUrl = httpsPaymentUrl(redirectUrl);
    if (!redirectUrl) throw new Error('Payment could not start.'); }
  if (paymentForm && !httpsPaymentUrl(paymentForm.action))
    throw new Error('Payment could not start.');
  // Bind the session only if the order is still unpaid and unreleased.
  const bound = await prisma.order.updateMany({
    where: {id: order.id, paymentStatus: {in: UNPAID},
      status: {notIn: ['cancelled', 'refunded', 'returned']}},
    data: {paymentRef, paymentStatus: 'awaiting_payment'} as any,
  });
  if (bound.count === 0) {
    if (method === 'stripe') await expireStripeCheckoutSession(creds.secretKey, paymentRef);
    throw new Error('This order is no longer payable.');
  }
  return {redirectUrl: redirectUrl || undefined, paymentForm, paymentRef, expiresAt, retryUrl};
}
