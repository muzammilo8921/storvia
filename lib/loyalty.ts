import { prisma } from './prisma';

import { hasApp } from './apps';
import { parseStrictNumber } from './validation';

/**
 * Loyalty Points app (agent 059).
 * Earn already existed at checkout (1 pt per Rs 100, Customer.points).
 * This module adds: merchant-configurable rules, tiers, balance lookup,
 * atomic redemption (never negative, safe under concurrent checkouts),
 * and manual merchant adjustment. No schema change: config lives in
 * Store.settings JSON under `loyalty`, balance in Customer.points.
 */
export type LoyaltyConfig = {
  earnPer: number;        // currency amount that earns 1 point (default 100)
  pointValue: number;     // currency value of 1 point when redeeming (default 1)
  minRedeem: number;      // minimum points per redemption (default 50)
  maxRedeemPercent: number; // cap redemption at this % of subtotal (default 20)
  reviewPoints: number;     // points for an approved verified-buyer review (0 = off)
};
export const DEFAULT_LOYALTY: LoyaltyConfig = { earnPer: 100, pointValue: 1, minRedeem: 50, maxRedeemPercent: 20, reviewPoints: 0 };

const clamp = (n: any, lo: number, hi: number, dflt: number, corrupt = dflt) => {
  if (n === undefined || n === null || n === '') return dflt;
  // next53: boolean-only guard passed arrays/hex (earnPer:[1] = 1pt/Rs1,
  // pointValue:[10000], minRedeem:[] -> 1, maxRedeemPercent:[100]).
  const v = parseStrictNumber(n); return v !== null && v >= 0 ? Math.min(hi, Math.max(lo, v)) : corrupt; // dec29-next59: earnPer:-5 clamped to floor 1 = 1pt/Rs1, minRedeem:-5 to 1
};
/** Corrupt-but-present loyalty config (next45): defaults widened
 *  redemption past the seller's rules (pointValue up, minRedeem down,
 *  maxRedeemPercent up, review points on). Absent keeps defaults;
 *  present non-object / corrupt blob fails closed: redemption quote
 *  can never pass (0% cap), review points off, earn at the slowest
 *  rate. Points already earned are untouched. */
export const corruptLoyaltyConfig: LoyaltyConfig = {
  earnPer: 1_000_000, pointValue: 0.01, minRedeem: 1_000_000,
  maxRedeemPercent: 0, reviewPoints: 0,
};
export function loyaltyConfig(store: { settings?: string | null }): LoyaltyConfig {
  let parsed: any = {};
  if (String(store?.settings || '').trim()) {
    try { parsed = JSON.parse(store?.settings as string); } catch { parsed = null; }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      return { ...corruptLoyaltyConfig };
  }
  if (parsed.loyalty !== undefined
    && (!parsed.loyalty || typeof parsed.loyalty !== 'object' || Array.isArray(parsed.loyalty)))
    return { ...corruptLoyaltyConfig };
  const raw = parsed.loyalty ?? {};
  // dec29-next61: writer earnPer>=1, minRedeem/reviewPoints integers.
  // Stored earnPer:0.5 clamped to floor 1 = 1pt/Rs1 (fastest earn, same
  // side as negative), minRedeem:0.5 floored to 1, reviewPoints:1.5
  // granted 1. Below-writer-minimum / fractional counts = corrupt side.
  const earnRaw = raw.earnPer === undefined || raw.earnPer === null || raw.earnPer === '' ? null : parseStrictNumber(raw.earnPer);
  const count = (v: any, lo: number, hi: number, dflt: number, corrupt: number) => {
    if (v === undefined || v === null || v === '') return dflt;
    const n = parseStrictNumber(v);
    return n !== null && Number.isInteger(n) && n >= lo ? Math.min(hi, n) : corrupt;
  };
  return {
    earnPer: earnRaw === null && !(raw.earnPer === undefined || raw.earnPer === null || raw.earnPer === '')
      ? corruptLoyaltyConfig.earnPer
      : earnRaw !== null && earnRaw < 1 ? corruptLoyaltyConfig.earnPer
      : clamp(raw.earnPer, 1, 1_000_000, DEFAULT_LOYALTY.earnPer, corruptLoyaltyConfig.earnPer),
    pointValue: clamp(raw.pointValue, 0.01, 10_000, DEFAULT_LOYALTY.pointValue, corruptLoyaltyConfig.pointValue),
    minRedeem: count(raw.minRedeem, 1, 1_000_000, DEFAULT_LOYALTY.minRedeem, corruptLoyaltyConfig.minRedeem),
    maxRedeemPercent: clamp(raw.maxRedeemPercent, 0, 100, DEFAULT_LOYALTY.maxRedeemPercent, 0),
    reviewPoints: count(raw.reviewPoints, 0, 10_000, 0, 0),
  };
}
export const loyaltyEnabled = (store: { apps?: string | null }) => hasApp(store as any, 'loyalty');
// dec30-next86: no minimum grant. Math.max(1, ...) gave 1pt for ANY
// positive amount, so splitting a purchase into tiny digital orders
// multiplied earn past the seller's "spend earnPer to earn 1 point"
// rule (500xRs10 = 500pts vs 50 for one Rs5,000 order; 50xRs10 farmed
// a full minRedeem). Floor only; non-finite amount/earnPer earns 0
// (Infinity manufactured Infinity points).
export const pointsForAmount = (amount: number, cfg = DEFAULT_LOYALTY) =>
  typeof amount === 'number' && Number.isFinite(amount) && amount > 0
    && Number.isFinite(cfg?.earnPer) && cfg.earnPer > 0
    ? Math.floor(amount / cfg.earnPer) : 0;
export const tierFor = (points: number) =>
  points >= 1000 ? 'Gold' : points >= 300 ? 'Silver' : points >= 50 ? 'Bronze' : 'Member';
export const TIERS = [
  { name: 'Member', at: 0 }, { name: 'Bronze', at: 50 },
  { name: 'Silver', at: 300 }, { name: 'Gold', at: 1000 },
] as const;
/** Progress to the next tier, for account/checkout UI. */
export function tierProgress(points: number) {
  const pts = Math.max(0, Math.floor(points || 0));
  const next = TIERS.find(t => pts < t.at) || null;
  const current = [...TIERS].reverse().find(t => pts >= t.at) || TIERS[0];
  return { tier: current.name, points: pts, nextTier: next?.name ?? null,
    pointsToNext: next ? next.at - pts : 0,
    percent: next ? Math.min(100, Math.round((pts - current.at) / (next.at - current.at) * 100)) : 100 };
}

/** Pure redemption quote: how many points may be spent and their value. */
export function quoteRedemption(balance: number, requested: number, subtotal: number, cfg = DEFAULT_LOYALTY) {
  const bal = Math.max(0, Math.floor(balance || 0));
  const want = Math.max(0, Math.floor(requested || 0));
  const capBySubtotal = Math.floor((Math.max(0, subtotal) * cfg.maxRedeemPercent / 100) / cfg.pointValue);
  const points = Math.min(bal, want, capBySubtotal);
  if (points < cfg.minRedeem) return { ok: false as const, points: 0, value: 0,
    error: bal < cfg.minRedeem ? `You need at least ${cfg.minRedeem} points to redeem (balance ${bal}).`
                               : `Redeem at least ${cfg.minRedeem} points (max ${capBySubtotal} on this order).` };
  return { ok: true as const, points, value: Math.round(points * cfg.pointValue * 100) / 100, error: '' };
}

export async function loyaltyBalance(storeId: string, email: string) {
  const norm = email.toLowerCase().trim().replace(/\.+$/, '');
  // Legacy dotted-spelling customer row is the same mailbox.
  const c = await prisma.customer.findFirst({
    where: { storeId, email: { in: [norm, norm + '.'] } },
    select: { id: true, name: true, points: true } });
  return c ? { customerId: c.id, name: c.name, points: c.points, tier: tierFor(c.points), progress: tierProgress(c.points) } : null;
}

async function writeLedger(tx: any, e: { storeId: string; customerId: string; orderId?: string | null;
  delta: number; balanceAfter: number; reason: string; note?: string }) {
  // No swallow: balance + ledger commit or roll back together. A swallowed
  // ledger failure would leave a credited balance with no once-only marker
  // (double earn/restore on the next call) and a stranded audit trail.
  await tx.loyaltyLedger.create({ data: { storeId: e.storeId, customerId: e.customerId,
    orderId: e.orderId || null, delta: e.delta, balanceAfter: e.balanceAfter, reason: e.reason, note: e.note || '' } });
}

/** Serialize money moves per key inside a tx (no unique index exists on the
 *  ledger, so check-then-write needs the lock to be race-free on Postgres). */
async function lockKey(tx: any, key: string) {
  if (String(process.env.DATABASE_URL || '').startsWith('postgres'))
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
}
async function ledgerRows(db: any, where: any) {
  return db.loyaltyLedger.findMany({ where, select: { id: true, delta: true, reason: true, note: true } });
}

/** Absolute-balance write via CAS on the points value just read.
 *  The per-order / per-customer advisory locks do NOT cover every mover:
 *  checkout redeem (conditional decrement) and earn/review credits
 *  (atomic increment) take neither lock, so a read-then-set reversal or
 *  manual adjustment could resurrect points spent concurrently, or erase
 *  points earned concurrently (lost update). CAS re-reads and recomputes
 *  instead; bounded retries, then throw so the caller's tx rolls back
 *  rather than writing a stale balance. Returns {before, after}. */
async function casPoints(tx: any, storeId: string, customerId: string,
  compute: (points: number) => number) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const c = await tx.customer.findFirst({ where: { id: customerId, storeId },
      select: { id: true, points: true } });
    if (!c) return null;
    const next = compute(c.points);
    if (next === c.points) return { before: c.points, after: next };
    const r = await tx.customer.updateMany({ where: { id: c.id, points: c.points },
      data: { points: next } });
    if (r.count === 1) return { before: c.points, after: next };
  }
  throw new Error('LOYALTY_CONFLICT');
}

/** Award points inside checkout's transaction (or standalone). Ledger-backed.
 *  With an orderId this is idempotent: a second call for the same order
 *  credits nothing (earn ledger row is the marker, lock makes it atomic). */
export async function earnPointsTx(tx: any, storeId: string, customerId: string,
  orderTotal: number, cfg = DEFAULT_LOYALTY, orderId?: string) {
  const pts = pointsForAmount(orderTotal, cfg);
  if (pts <= 0) return 0;
  if (orderId) {
    await lockKey(tx, 'loyalty-order:' + orderId);
    const done = await ledgerRows(tx, { orderId, reason: { in: ['earn', 'refund_clawback'] } });
    if (done.length) return 0;
  }
  const c = await tx.customer.update({ where: { id: customerId },
    data: { points: { increment: pts } }, select: { points: true } });
  await writeLedger(tx, { storeId, customerId, orderId, delta: pts, balanceAfter: c.points, reason: 'earn' });
  return pts;
}

/** Credit an order's PENDING earn (loyaltyPointsEarned recorded at checkout)
 *  once it is actually paid or delivered. Call from the payment webhook and
 *  the dashboard delivered/confirmed transition. Idempotent per order and
 *  a no-op for cancelled/refunded/returned or still-unpaid orders, and for
 *  orders whose pending earn was voided by a cancellation. */
export async function awardOrderLoyaltyEarn(orderId: string, tx?: any) {
  const run = async (t: any) => {
    await lockKey(t, 'loyalty-order:' + orderId);
    const order = await t.order.findUnique({ where: { id: orderId },
      select: { id: true, storeId: true, customerId: true, status: true,
        paymentStatus: true, loyaltyPointsEarned: true } });
    const pts = Math.max(0, Math.floor(order?.loyaltyPointsEarned || 0));
    if (!order?.customerId || pts <= 0) return 0;
    if (['cancelled', 'refunded', 'returned', 'draft'].includes(order.status)) return 0;
    if (order.paymentStatus === 'refunded') return 0;
    if (!(order.paymentStatus === 'paid' || order.status === 'delivered')) return 0;
    const rows = await ledgerRows(t, { orderId, reason: { in: ['earn', 'refund_clawback'] } });
    if (rows.length) return 0; // already credited, or pending earn voided
    // Store-scoped credit: a customer id from another store never earns here.
    const upd = await t.customer.updateMany({ where: { id: order.customerId, storeId: order.storeId },
      data: { points: { increment: pts } } });
    if (upd.count === 0) throw new Error('LOYALTY_CUSTOMER');
    const c = await t.customer.findUnique({ where: { id: order.customerId }, select: { points: true } });
    await writeLedger(t, { storeId: order.storeId, customerId: order.customerId,
      orderId, delta: pts, balanceAfter: c.points, reason: 'earn', note: 'order_paid' });
    return pts;
  };
  return tx ? run(tx) : prisma.$transaction(run);
}

/**
 * Atomically spend points inside a checkout transaction (`tx` = Prisma tx client,
 * or the global prisma). Conditional decrement: concurrent checkouts cannot
 * double-spend or drive the balance negative. Throws Error('LOYALTY') if short.
 */
export async function redeemPoints(tx: any, customerId: string, points: number,
  ledger?: { storeId: string; orderId?: string }) {
  const pts = Math.floor(points);
  if (pts <= 0) return 0;
  const r = await tx.customer.updateMany({ where: { id: customerId, points: { gte: pts } },
    data: { points: { decrement: pts } } });
  if (r.count === 0) throw new Error('LOYALTY');
  if (ledger) {
    const c = await tx.customer.findUnique({ where: { id: customerId }, select: { points: true } });
    await writeLedger(tx, { storeId: ledger.storeId, customerId, orderId: ledger.orderId,
      delta: -pts, balanceAfter: c?.points ?? 0, reason: 'redeem' });
  }
  return pts;
}

/** Cancel/refund reversal: restore redeemed points; claw back earned ones
 *  ONLY if they were actually credited (earn ledger row exists). Pending
 *  earn (unpaid COD/bank/online/gift at checkout) is voided, never clawed
 *  from the customer's existing balance. Idempotent per order: advisory
 *  lock + reversal markers checked inside the same transaction. */
export async function reverseOrderLoyalty(order: { id: string; storeId: string; customerId: string | null;
  loyaltyPointsRedeemed?: number; loyaltyPointsEarned?: number }, tx?: any) {
  const redeemed = Math.max(0, order.loyaltyPointsRedeemed || 0);
  const earned = Math.max(0, order.loyaltyPointsEarned || 0);
  // dec29-next70: no early return on redeemed/earned alone — review
  // points tied to this order must claw back even when the order itself
  // earned/redeemed nothing.
  if (!order.customerId) return { restored: 0, clawedBack: 0, reviewClawed: 0 };
  const run = async (t: any) => {
    await lockKey(t, 'loyalty-order:' + order.id);
    const rows = await ledgerRows(t, { orderId: order.id,
      reason: { in: ['earn', 'cancel_restore', 'refund_clawback', 'review', 'review_clawback'] } });
    const alreadyReversed = rows.some((r: any) => r.reason === 'cancel_restore' || r.reason === 'refund_clawback');
    const credited = rows.some((r: any) => r.reason === 'earn');
    let restored = 0, clawedBack = 0;
    if (!alreadyReversed && (redeemed || earned)) {
      // CAS on the balance (see casPoints): a concurrent checkout redeem /
      // earn credit takes no loyalty-order lock, so read-then-set here
      // could resurrect spent points or erase earned ones.
      const moved = await casPoints(t, order.storeId, order.customerId!, (points) => {
        // Floored at 0: points already spent elsewhere are not clawed into debt.
        clawedBack = credited ? Math.min(earned, points + redeemed) : 0;
        return Math.max(0, points + redeemed - (credited ? earned : 0));
      });
      if (!moved) return { restored: 0, clawedBack: 0, reviewClawed: 0 };
      const next = moved.after;
      restored = redeemed;
      if (redeemed) await writeLedger(t, { storeId: order.storeId, customerId: order.customerId!, orderId: order.id,
        delta: redeemed, balanceAfter: next, reason: 'cancel_restore' });
      if (earned) await writeLedger(t, { storeId: order.storeId, customerId: order.customerId!, orderId: order.id,
        delta: -clawedBack, balanceAfter: next, reason: 'refund_clawback',
        note: credited ? 'credited' : 'pending_void' });
    }
    // Review-points leg (dec29-next70): credits tied to this order claw
    // back once, floored at 0 like earn; the marker is written even when
    // the balance was already spent, so a replay never claws points the
    // customer earns later. Legacy untied awards (orderId null) untouched.
    let reviewClawed = 0;
    const reviewRows = rows.filter((r: any) => r.reason === 'review' && r.delta > 0);
    if (reviewRows.length && !rows.some((r: any) => r.reason === 'review_clawback')) {
      const due = reviewRows.reduce((s: number, r: any) => s + r.delta, 0);
      const moved = await casPoints(t, order.storeId, order.customerId!, (points) => {
        reviewClawed = Math.min(due, points);
        return points - reviewClawed;
      });
      if (moved) await writeLedger(t, { storeId: order.storeId, customerId: order.customerId!, orderId: order.id,
        delta: -reviewClawed, balanceAfter: moved.after, reason: 'review_clawback',
        note: reviewRows.map((r: any) => r.note).filter(Boolean).join(',').slice(0, 200) });
    }
    return { restored, clawedBack, reviewClawed };
  };
  return tx ? run(tx) : prisma.$transaction(run);
}

/** Un-cancel: spend the redeemed points again; re-award earned ones ONLY
 *  if they had been credited before the reversal. Pending earn stays
 *  pending (credited later by awardOrderLoyaltyEarn on paid/delivered).
 *  No reversal marker = nothing to reapply (never double-spend/double-earn).
 *  Throws Error('LOYALTY') if the balance no longer covers redemption. */
export async function reapplyOrderLoyalty(tx: any, order: { id: string; storeId: string;
  customerId: string | null; loyaltyPointsRedeemed?: number; loyaltyPointsEarned?: number }) {
  const redeemed = Math.max(0, order.loyaltyPointsRedeemed || 0);
  const earned = Math.max(0, order.loyaltyPointsEarned || 0);
  if (!order.customerId) return;
  await lockKey(tx, 'loyalty-order:' + order.id);
  const rows = await ledgerRows(tx, { orderId: order.id,
    reason: { in: ['earn', 'cancel_restore', 'refund_clawback', 'review', 'review_clawback'] } });
  const markers = rows.filter((r: any) => ['cancel_restore', 'refund_clawback', 'review_clawback'].includes(r.reason));
  if (!markers.length) return; // never reversed: nothing to undo
  const wasCredited = rows.some((r: any) => r.reason === 'earn');
  if (redeemed) await redeemPoints(tx, order.customerId, redeemed, { storeId: order.storeId, orderId: order.id });
  if (earned && wasCredited) {
    const c = await tx.customer.update({ where: { id: order.customerId },
      data: { points: { increment: earned } }, select: { points: true } });
    await writeLedger(tx, { storeId: order.storeId, customerId: order.customerId, orderId: order.id,
      delta: earned, balanceAfter: c.points, reason: 'earn', note: 'order reactivated' });
  }
  // dec29-next70: review points clawed on cancel re-credit on un-cancel.
  // Reason 'review_restore' (not 'review') so a later cancel sums only
  // the original credit, never double-claws the restore.
  if (rows.some((r: any) => r.reason === 'review_clawback')) {
    const due = rows.filter((r: any) => r.reason === 'review' && r.delta > 0)
      .reduce((s: number, r: any) => s + r.delta, 0);
    if (due > 0) {
      const c = await tx.customer.update({ where: { id: order.customerId },
        data: { points: { increment: due } }, select: { points: true } });
      await writeLedger(tx, { storeId: order.storeId, customerId: order.customerId, orderId: order.id,
        delta: due, balanceAfter: c.points, reason: 'review_restore', note: 'order reactivated' });
    }
  }
  // Clear the reversal marker so a later cancel can reverse again. When the
  // earn was only pending, clearing pending_void re-arms awardOrderLoyaltyEarn.
  // No swallow: a surviving marker would strand the next cancel's restore
  // and block awardOrderLoyaltyEarn forever.
  await tx.loyaltyLedger.deleteMany({ where: { orderId: order.id,
    reason: { in: ['cancel_restore', 'refund_clawback', 'review_clawback'] } } });
}

export async function loyaltyHistory(storeId: string, customerId: string, take = 30) {
  try {
    return await (prisma as any).loyaltyLedger.findMany({
      where: { storeId, customerId }, orderBy: { createdAt: 'desc' },
      take: Math.min(100, Math.max(1, take)) });
  } catch { return []; }
}

/** Merchant manual adjustment (positive grant / negative clawback), floored
 *  at 0. Transaction + per-customer lock: concurrent adjustments/reversals
 *  cannot lose updates or write a stale balanceAfter. */
export async function adjustPoints(storeId: string, customerId: string, delta: number) {
  const d = Math.trunc(delta);
  if (!d || Math.abs(d) > 1_000_000) throw new Error('Invalid adjustment');
  return prisma.$transaction(async (tx: any) => {
    await lockKey(tx, 'loyalty-customer:' + customerId);
    // CAS too: checkout redeem/earn take no customer lock, so the lock
    // alone left a read-then-set lost-update window (see casPoints).
    const moved = await casPoints(tx, storeId, customerId,
      (points) => Math.max(0, points + d));
    if (!moved) throw new Error('Customer not found in this store');
    const { before, after: next } = moved;
    await writeLedger(tx, { storeId, customerId, delta: next - before,
      balanceAfter: next, reason: 'adjust' });
    return { before, after: next, applied: next - before, tier: tierFor(next) };
  });
}

/** Review incentive: award once per review to a verified buyer with a
 *  customer record. Ledger note carries the review id (idempotency key);
 *  lock + tx make the once-only check atomic. */
export async function awardReviewPoints(storeId: string, email: string, reviewId: string, points: number, orderId?: string) {
  const pts = Math.floor(points);
  if (pts <= 0 || !email) return 0;
  const norm = email.toLowerCase().trim().replace(/\.+$/, '');
  const c = await prisma.customer.findFirst({
    where: { storeId, email: { in: [norm, norm + '.'] } }, select: { id: true } });
  if (!c) return 0;
  return prisma.$transaction(async (tx: any) => {
    await lockKey(tx, 'loyalty-review:' + reviewId);
    const done = await tx.loyaltyLedger.findFirst({
      where: { storeId, customerId: c.id, reason: 'review', note: reviewId }, select: { id: true } });
    if (done) return 0;
    const upd = await tx.customer.update({ where: { id: c.id },
      data: { points: { increment: pts } }, select: { points: true } });
    // dec29-next70: tie the credit to the qualifying order so a later
    // cancel/refund reversal claws it back (pay -> review -> refund
    // kept the points forever). Legacy awards carry no orderId.
    await writeLedger(tx, { storeId, customerId: c.id, orderId: orderId || null, delta: pts,
      balanceAfter: upd.points, reason: 'review', note: reviewId });
    return pts;
  });
}
