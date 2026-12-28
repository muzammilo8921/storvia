import { createHmac, timingSafeEqual } from 'crypto';
import { prisma } from './prisma';
import { hasApp } from './apps';
import { sendMail, smtpConfigured } from './mailer';
import { escapeHtml, parseJSON, defaultSettings } from './utils';
import { makeConsentToken } from './marketing-core';
import { siteUrl } from './site-url';
import { authSecret } from './session-security';

/**
 * Abandoned Cart Email app (key: 'abandoned').
 * Capture: POST /api/s/[slug]/abandoned (checkout email blur) upserts AbandonedCart.
 * Recovery: order placement flips recovered=true. This module owns the
 * recovery email (absolute storefront link + item list), honest SMTP
 * reporting, resend cooldown, stats, dismiss, and the due-cart sweep
 * used by POST /api/cron/abandoned-cart.
 */
export type CartItem = { title: string; quantity: number; price: number;
  productId?: string; variantId?: string; sellingPlanId?: string; variant?: string; image?: string;
  preorderBalance?: number; preorderReleaseAt?: string };

/** Signed recovery-link token (30 days): lets the email link restore the
 *  cart on any device, since the storefront cart itself is localStorage. */
const tokenSecret = authSecret; // placeholder-aware (see lib/order-proof)
export function makeRecoveryToken(cartId: string, storeId: string): string {
  const payload = Buffer.from(JSON.stringify({ c: cartId, s: storeId, e: Date.now() + 30 * 86400_000 })).toString('base64url');
  const sig = createHmac('sha256', tokenSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}
export function verifyRecoveryToken(token: string): { cartId: string; storeId: string } | null {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;
  let expect: string;
  try { expect = createHmac('sha256', tokenSecret()).update(payload).digest('base64url'); }
  catch { return null; } // no strong AUTH_SECRET => no token verifies (fail closed)
  const a = Buffer.from(sig), b = Buffer.from(expect);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const d = JSON.parse(Buffer.from(payload, 'base64url').toString());
    // Expiry must be a finite future timestamp: a missing/NaN e must never
    // read as "not expired" (NaN < now is false).
    if (!d.c || !d.s || !Number.isFinite(Number(d.e)) || Number(d.e) < Date.now()
      || Number(d.e) > Date.now() + 31 * 86400_000) return null;
    return { cartId: String(d.c), storeId: String(d.s) };
  } catch { return null; }
}

export function parseCartItems(cart: string | null | undefined): CartItem[] {
  const arr = parseJSON<any>(cart, []);
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((i) => i && typeof i.title === 'string')
    .slice(0, 50)
    .map((i) => ({
      title: String(i.title).slice(0, 200),
      quantity: Math.max(1, Math.min(99, Math.floor(Number(i.quantity) || 1))),
      price: Math.min(100_000_000, Math.max(0, Number(i.price) || 0)),
      ...(typeof i.productId === 'string' && i.productId ? { productId: i.productId.slice(0, 100) } : {}),
      ...(typeof i.variantId === 'string' && i.variantId ? { variantId: i.variantId.slice(0, 100) } : {}),
      // dec28-next31: plan + preorder balance survive capture->email->recover
      ...(typeof i.sellingPlanId === 'string' && i.sellingPlanId ? { sellingPlanId: i.sellingPlanId.slice(0, 100) } : {}),
      ...(Number(i.preorderBalance) > 0 ? { preorderBalance: Math.min(100_000_000, Number(i.preorderBalance)) } : {}),
      ...(typeof i.preorderReleaseAt === 'string' && i.preorderReleaseAt ? { preorderReleaseAt: i.preorderReleaseAt.slice(0, 40) } : {}),
      ...(typeof i.variant === 'string' && i.variant ? { variant: i.variant.slice(0, 200) } : {}),
      ...(typeof i.image === 'string' && i.image ? { image: i.image.slice(0, 500) } : {}),
    }));
}

export function storeCurrency(store: { settings?: string | null }): string {
  const s = { ...defaultSettings, ...parseJSON<any>(store?.settings, {}) };
  return String((s as any).currency || 'Rs');
}

export function abandonedStats(carts: { total: number; recovered: boolean; emailedAt: Date | string | null }[]) {
  const waiting = carts.filter((c) => !c.recovered && !c.emailedAt);
  const emailed = carts.filter((c) => !c.recovered && c.emailedAt);
  const recovered = carts.filter((c) => c.recovered);
  const sum = (xs: typeof carts) => xs.reduce((a, c) => a + (Number(c.total) || 0), 0);
  return {
    total: carts.length,
    waiting: waiting.length,
    emailed: emailed.length,
    recovered: recovered.length,
    recoverableValue: sum(waiting) + sum(emailed),
    recoveredValue: sum(recovered),
    recoveryRate: carts.length ? Math.round((recovered.length / carts.length) * 100) : 0,
  };
}

export function buildRecoveryEmail(opts: {
  storeName: string; slug: string; currency: string; items: CartItem[]; total: number;
  cartId?: string; storeId?: string; email?: string; step?: number;
}) {
  const base = siteUrl();
  const unsub = opts.email && opts.storeId
    ? `${base}/s/${opts.slug}/unsubscribe?t=${makeConsentToken('unsubscribe', opts.storeId, opts.email)}` : '';
  const url = opts.cartId && opts.storeId
    ? `${base}/s/${opts.slug}/recover?t=${makeRecoveryToken(opts.cartId, opts.storeId)}`
    : `${base}/s/${opts.slug}/cart`;
  const rows = opts.items.map((i) =>
    `<tr><td style="padding:6px 0">${escapeHtml(i.title)} × ${i.quantity}</td>` +
    `<td style="padding:6px 0;text-align:right">${escapeHtml(opts.currency)} ${(i.price * i.quantity).toLocaleString()}</td></tr>`).join('');
  const preorderBalance = opts.items.reduce((a, i) => a + (Number(i.preorderBalance) || 0) * i.quantity, 0);
  const subject = opts.step && opts.step > 1
    ? `Still waiting for you at ${opts.storeName}` : `You left something at ${opts.storeName}`;
  const html = `<div style="font-family:sans-serif;max-width:520px;margin:auto">
    <h2>Still thinking it over?</h2>
    <p>Hi! Your cart at <b>${escapeHtml(opts.storeName)}</b> is waiting for you:</p>
    <table style="width:100%;border-collapse:collapse">${rows}
    <tr><td style="padding:8px 0;border-top:1px solid #ddd"><b>Total</b></td>
    <td style="padding:8px 0;border-top:1px solid #ddd;text-align:right"><b>${escapeHtml(opts.currency)} ${Number(opts.total).toLocaleString()}</b></td></tr>${preorderBalance > 0 ? `<tr><td style="padding:8px 0;color:#b45309">Pre-order balance due at release (not in total)</td><td style="padding:8px 0;text-align:right;color:#b45309"><b>${escapeHtml(opts.currency)} ${preorderBalance.toLocaleString()}</b></td></tr>` : ''}</table>
    <p style="margin:22px 0"><a href="${url}" style="background:#111;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none">Return to your cart</a></p>
    <p style="color:#666;font-size:13px">If you already placed your order, please ignore this email.${unsub ? ` <a href="${unsub}" style="color:#666">Unsubscribe</a>` : ''}</p></div>`;
  const text = `Your cart at ${opts.storeName} is waiting: ` +
    opts.items.map((i) => `${i.title} x${i.quantity}`).join(', ') +
    `. Total ${opts.currency} ${Number(opts.total).toLocaleString()}` + (preorderBalance > 0 ? ` (pre-order advance; balance ${opts.currency} ${preorderBalance.toLocaleString()} due at release, not in total)` : '') + `. Complete your order: ${url}` +
    (unsub ? `\nUnsubscribe: ${unsub}` : '');
  return { subject, html, text, url, unsub };
}

export type SendResult =
  // sent=true means accepted (delivered now, or queued in the outbox for
  // retry — queued distinguishes the two); dev = logged only, not sent.
  | { ok: true; sent: true; dev: boolean; queued?: boolean }
  | { ok: false; error: string; status: number };

/** Send one recovery email. Marks emailedAt only when mail really went out
 *  (SMTP configured); in dev/no-SMTP it reports dev:true honestly instead of
 *  claiming delivery. Resends are cooled down for 1h; force (manual resend
 *  / automation step) shortens that to a hard 15-minute floor, never zero,
 *  so a force loop cannot spam one shopper. The send is claimed atomically
 *  (conditional emailedAt update scoped by storeId = ownership) before any
 *  mail goes out, so concurrent send/sendAll/cron calls cannot double-send;
 *  a dev/no-SMTP result or a throw reverts the claim. */
export async function sendRecoveryEmail(
  cartId: string, storeId: string, opts: { force?: boolean; step?: number } = {},
): Promise<SendResult> {
  const cart = await prisma.abandonedCart.findFirst({ where: { id: cartId, storeId } });
  if (!cart) return { ok: false, error: 'Not found.', status: 404 };
  if (cart.recovered) return { ok: false, error: 'This cart already recovered (order placed).', status: 409 };
  // Suppression honoured in automations too: unsubscribed = never emailed.
  // blockedBySuppression checks subscriber status + suppression table and
  // throws on lookup failure (fail closed) — no .catch(() => null) here.
  const { blockedBySuppression } = await import('./notifications-center');
  if (await blockedBySuppression(storeId, cart.email, 'abandoned_cart'))
    return { ok: false, error: 'This address is on the suppression list.', status: 409 };
  const cooldownMs = opts.force ? 15 * 60_000 : 3600_000;
  if (cart.emailedAt && Date.now() - new Date(cart.emailedAt).getTime() < cooldownMs)
    return { ok: false, error: opts.force
      ? 'Recovery email was sent in the last 15 minutes. Wait before resending.'
      : 'Recovery email already sent within the last hour.', status: 429 };
  const store = await prisma.store.findUnique({ where: { id: storeId } });
  if (!store) return { ok: false, error: 'Store not found.', status: 404 };
  if ((store as any).status !== 'active') return { ok: false, error: 'This store is suspended. Contact support.', status: 403 };
  { const { hasApp } = await import('./apps'); if (!hasApp(store as any, 'abandoned')) return { ok: false, error: 'Abandoned cart app is not installed.', status: 409 }; }
  const mail = buildRecoveryEmail({
    storeName: store.name, slug: store.slug, currency: storeCurrency(store as any),
    items: parseCartItems(cart.cart), total: cart.total, cartId: cart.id, storeId: cart.storeId,
    email: cart.email, step: opts.step,
  });
  const headers = mail.unsub ? {
    'List-Unsubscribe': `<${siteUrl()}/api/s/${store.slug}/unsubscribe?t=${makeConsentToken('unsubscribe', storeId, cart.email)}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  } : undefined;
  // Atomic claim: only the caller that flips emailedAt from the exact value
  // read above (still unrecovered, still this store's cart) may send. A
  // concurrent send/sendAll/cron/automation call loses the claim and gets
  // 429 instead of double-emailing. Queued counts as emailed for
  // cooldown/step purposes: the outbox owns delivery once claimed.
  const claimAt = new Date();
  const claimed = await prisma.abandonedCart.updateMany({
    // Pin updatedAt + email too: if a verified capture refreshed the cart
    // contents (or the row changed at all) after our read, the claim fails
    // instead of emailing the stale snapshot under the new cart.
    where: { id: cart.id, storeId, recovered: false, emailedAt: cart.emailedAt,
      updatedAt: cart.updatedAt, email: cart.email },
    data: { emailedAt: claimAt },
  });
  if (!claimed.count)
    return { ok: false, error: 'Recovery email is already being sent for this cart.', status: 429 };
  const revertClaim = () => prisma.abandonedCart.updateMany({
    where: { id: cart.id, storeId, emailedAt: claimAt },
    data: { emailedAt: cart.emailedAt },
  }).catch(() => null);
  let r: any;
  try {
    r = await sendMail(cart.email, mail.subject, mail.html, mail.text,
      { storeId, headers, queue: true, kind: 'abandoned_cart',
        // cart.updatedAt in the key: concurrent calls dedupe, but a later
        // forced resend (after emailedAt bumped updatedAt) is a new email.
        idempotencyKey: `abandoned:${cart.id}:${opts.step || 1}:${cart.email.toLowerCase()}:${new Date(cart.updatedAt).getTime()}` });
  } catch (e) { await revertClaim(); throw e; }
  const { logEmail } = await import('./store-mail');
  // A dead/failed outbox result (not sent, not queued, not dev) is NOT a
  // send: revert the claim so emailedAt stays honest and a retry is not
  // blocked by the cooldown, and report the failure instead of ok:true.
  const failed = !r?.dev && !r?.sent && !r?.queued;
  await logEmail(storeId, `marketing_abandoned:${cart.id}:${opts.step || 1}`, cart.email.toLowerCase(),
    mail.subject, r?.dev ? 'dev' : r?.sent ? 'sent' : failed ? 'failed' : 'queued',
    failed ? 'Email provider rejected the recovery email'
      : r?.queued && !r?.sent ? 'Queued in email outbox for retry' : '');
  // Dev/no-SMTP: nothing was sent, so the claim is reverted and emailedAt
  // stays honest (the cart remains waiting, resend stays possible).
  if (r?.dev || failed) await revertClaim();
  if (failed)
    return { ok: false, error: 'Recovery email could not be sent. Check your email settings and try again.', status: 502 };
  return { ok: true, sent: true, dev: !!r?.dev, queued: !!r?.queued && !r?.sent };
}

/** Auto-send sweep: unrecovered, never-emailed carts idle for >= olderThanMinutes,
 *  only for stores with the app installed. Safe to call from cron repeatedly. */
export async function sendDueRecoveryEmails(opts: { olderThanMinutes?: number; limit?: number; deadlineMs?: number } = {}) {
  const olderThanMinutes = Math.max(5, opts.olderThanMinutes ?? 60);
  const limit = Math.min(200, Math.max(1, opts.limit ?? 50));
  const cutoff = new Date(Date.now() - olderThanMinutes * 60_000);
  // Scan past ineligible carts (suspended/deleted store, app removed,
  // suppressed address): they stay due forever, so taking only the
  // oldest `limit` rows let them starve every later cart on every cron
  // run. Keyset-page (updatedAt,id) until `limit` sends are attempted
  // or a bounded scan cap is hit.
  let sent = 0, dev = 0, skipped = 0, failed = 0, scanned = 0, attempted = 0;
  const maxScan = Math.min(1000, limit * 20);
  const storeCache = new Map<string, any>();
  const deadline = Date.now() + Math.min(300_000, Math.max(1_000, opts.deadlineMs ?? 50_000)); // batch64
  let deadlineExceeded = false;
  let cursor: { updatedAt: Date; id: string } | null = null;
  while (attempted < limit && scanned < maxScan && !deadlineExceeded) {
    const batch: any[] = await prisma.abandonedCart.findMany({
      where: { recovered: false, emailedAt: null, updatedAt: { lt: cutoff },
        ...(cursor ? { OR: [{ updatedAt: { gt: cursor.updatedAt, lt: cutoff } },
          { updatedAt: cursor.updatedAt, id: { gt: cursor.id } }] } : {}) },
      orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
      take: Math.min(50, maxScan - scanned),
    });
    if (!batch.length) break;
    for (const cart of batch) {
      if (Date.now() > deadline) { deadlineExceeded = true;
        console.error('[abandoned] deadline exceeded at scan', scanned); break; }
      scanned++;
      cursor = { updatedAt: cart.updatedAt, id: cart.id };
      if (attempted >= limit) break;
      if (!storeCache.has(cart.storeId))
        storeCache.set(cart.storeId, await prisma.store.findUnique({ where: { id: cart.storeId } }));
      const store = storeCache.get(cart.storeId);
      if (!store || store.status !== 'active' || !hasApp(store, 'abandoned')) { skipped++; continue; }
      // Suppressed carts also stay due forever; skip without spending
      // an attempt (sendRecoveryEmail re-checks at send time).
      const { blockedBySuppression } = await import('./notifications-center');
      // A suppression-lookup failure is not "suppressed": counting it
      // skipped let the cron record ok through a DB outage.
      let suppressed = false;
      try { suppressed = await blockedBySuppression(cart.storeId, cart.email, 'abandoned_cart'); }
      catch (e: any) { failed++;
        console.error('[abandoned] suppression check failed:', cart.id, e?.code || '', e instanceof Error ? e.message : e);
        continue; }
      if (suppressed) { skipped++; continue; }
      attempted++;
      try {
        const r = await sendRecoveryEmail(cart.id, cart.storeId);
        // Mail/provider failure (502) is failed, not skipped: counting
        // it as skipped let the cron record ok while no recovery mail
        // went out. Ineligible/cooldown/suppressed stays skipped.
        if (r.ok && r.dev) dev++; else if (r.ok) sent++;
        else if ((r as any).status >= 500) failed++; else skipped++;
      } catch { failed++; }
    }
    if (batch.length < 50) break;
  }
  return { due: scanned, sent, dev, skipped, failed, deadlineExceeded, smtpConfigured: smtpConfigured() };
}

export async function dismissAbandonedCart(cartId: string, storeId: string) {
  const r = await prisma.abandonedCart.deleteMany({ where: { id: cartId, storeId } });
  return r.count > 0;
}
