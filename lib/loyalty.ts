import { prisma } from './prisma';
import { parseJSON } from './utils';
import { hasApp } from './apps';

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

const clamp = (n: any, lo: number, hi: number, dflt: number) => {
  const v = Number(n); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt;
};
export function loyaltyConfig(store: { settings?: string | null }): LoyaltyConfig {
  const raw = parseJSON<any>(store?.settings, {})?.loyalty ?? {};
  return {
    earnPer: clamp(raw.earnPer, 1, 1_000_000, DEFAULT_LOYALTY.earnPer),
    pointValue: clamp(raw.pointValue, 0.01, 10_000, DEFAULT_LOYALTY.pointValue),
    minRedeem: Math.floor(clamp(raw.minRedeem, 1, 1_000_000, DEFAULT_LOYALTY.minRedeem)),
    maxRedeemPercent: clamp(raw.maxRedeemPercent, 1, 100, DEFAULT_LOYALTY.maxRedeemPercent),
    reviewPoints: Math.floor(clamp(raw.reviewPoints, 0, 10_000, 0)),
  };
}
export const loyaltyEnabled = (store: { apps?: string | null }) => hasApp(store as any, 'loyalty');
export const pointsForAmount = (amount: number, cfg = DEFAULT_LOYALTY) =>
  amount > 0 ? Math.max(1, Math.floor(amount / cfg.earnPer)) : 0;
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
  const c = await prisma.customer.findUnique({
    where: { storeId_email: { storeId, email: email.toLowerCase().trim() } },
    select: { id: true, name: true, points: true } });
  return c ? { customerId: c.id, name: c.name, points: c.points, tier: tierFor(c.points), progress: tierProgress(c.points) } : null;
}

async function writeLedger(tx: any, e: { storeId: string; customerId: string; orderId?: string | null;
  delta: number; balanceAfter: number; reason: string; note?: string }) {
  try { await tx.loyaltyLedger.create({ data: { storeId: e.storeId, customerId: e.customerId,
    orderId: e.orderId || null, delta: e.delta, balanceAfter: e.balanceAfter, reason: e.reason, note: e.note || '' } }); }
  catch { /* ledger table may lag schema push; balance is the source of truth */ }
}

/** Award points inside checkout's transaction (or standalone). Ledger-backed. */
export async function earnPointsTx(tx: any, storeId: string, customerId: string,
  orderTotal: number, cfg = DEFAULT_LOYALTY, orderId?: string) {
  const pts = pointsForAmount(orderTotal, cfg);
  if (pts <= 0) return 0;
  const c = await tx.customer.update({ where: { id: customerId },
    data: { points: { increment: pts } }, select: { points: true } });
  await writeLedger(tx, { storeId, customerId, orderId, delta: pts, balanceAfter: c.points, reason: 'earn' });
  return pts;
}
export async function earnPoints(customerId: string, orderTotal: number, cfg = DEFAULT_LOYALTY) {
  const pts = pointsForAmount(orderTotal, cfg);
  if (pts > 0) await prisma.customer.update({ where: { id: customerId }, data: { points: { increment: pts } } });
  return pts;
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

/** Cancel/refund reversal: restore redeemed points, claw back earned ones
 *  (floored at 0 — points already spent elsewhere are not clawed into debt).
 *  Idempotent per order via ledger reason check. */
export async function reverseOrderLoyalty(order: { id: string; storeId: string; customerId: string | null;
  loyaltyPointsRedeemed?: number; loyaltyPointsEarned?: number }, tx?: any) {
  const db = tx || prisma;
  const redeemed = Math.max(0, order.loyaltyPointsRedeemed || 0);
  const earned = Math.max(0, order.loyaltyPointsEarned || 0);
  if (!order.customerId || (!redeemed && !earned)) return { restored: 0, clawedBack: 0 };
  try {
    const done = await db.loyaltyLedger.findFirst({
      where: { orderId: order.id, reason: { in: ['cancel_restore', 'refund_clawback'] } }, select: { id: true } });
    if (done) return { restored: 0, clawedBack: 0 };
  } catch { /* ledger unavailable: still reverse the balance once */ }
  const run = async (t: any) => {
    const c = await t.customer.findFirst({ where: { id: order.customerId!, storeId: order.storeId },
      select: { id: true, points: true } });
    if (!c) return { restored: 0, clawedBack: 0 };
    const clawedBack = Math.min(earned, c.points + redeemed);
    const next = Math.max(0, c.points + redeemed - earned);
    await t.customer.update({ where: { id: c.id }, data: { points: next } });
    if (redeemed) await writeLedger(t, { storeId: order.storeId, customerId: c.id, orderId: order.id,
      delta: redeemed, balanceAfter: next, reason: 'cancel_restore' });
    if (earned) await writeLedger(t, { storeId: order.storeId, customerId: c.id, orderId: order.id,
      delta: -clawedBack, balanceAfter: next, reason: 'refund_clawback' });
    return { restored: redeemed, clawedBack };
  };
  return tx ? run(tx) : prisma.$transaction(run);
}

/** Un-cancel: spend the redeemed points again and re-award earned ones.
 *  Throws Error('LOYALTY') if the balance no longer covers redemption. */
export async function reapplyOrderLoyalty(tx: any, order: { id: string; storeId: string;
  customerId: string | null; loyaltyPointsRedeemed?: number; loyaltyPointsEarned?: number }) {
  const redeemed = Math.max(0, order.loyaltyPointsRedeemed || 0);
  const earned = Math.max(0, order.loyaltyPointsEarned || 0);
  if (!order.customerId || (!redeemed && !earned)) return;
  if (redeemed) await redeemPoints(tx, order.customerId, redeemed, { storeId: order.storeId, orderId: order.id });
  if (earned) {
    const c = await tx.customer.update({ where: { id: order.customerId },
      data: { points: { increment: earned } }, select: { points: true } });
    await writeLedger(tx, { storeId: order.storeId, customerId: order.customerId, orderId: order.id,
      delta: earned, balanceAfter: c.points, reason: 'earn', note: 'order reactivated' });
  }
  // Clear the reversal marker so a later cancel can reverse again.
  try { await tx.loyaltyLedger.deleteMany({ where: { orderId: order.id,
    reason: { in: ['cancel_restore', 'refund_clawback'] } } }); } catch {}
}

export async function loyaltyHistory(storeId: string, customerId: string, take = 30) {
  try {
    return await (prisma as any).loyaltyLedger.findMany({
      where: { storeId, customerId }, orderBy: { createdAt: 'desc' },
      take: Math.min(100, Math.max(1, take)) });
  } catch { return []; }
}

/** Merchant manual adjustment (positive grant / negative clawback), floored at 0. */
export async function adjustPoints(storeId: string, customerId: string, delta: number) {
  const d = Math.trunc(delta);
  if (!d || Math.abs(d) > 1_000_000) throw new Error('Invalid adjustment');
  const c = await prisma.customer.findFirst({ where: { id: customerId, storeId }, select: { id: true, points: true } });
  if (!c) throw new Error('Customer not found in this store');
  const next = Math.max(0, c.points + d);
  await prisma.customer.update({ where: { id: c.id }, data: { points: next } });
  await writeLedger(prisma, { storeId, customerId: c.id, delta: next - c.points,
    balanceAfter: next, reason: 'adjust' });
  return { before: c.points, after: next, applied: next - c.points, tier: tierFor(next) };
}

/** Review incentive: award once per review to a verified buyer with a
 *  customer record. Ledger note carries the review id (idempotency key). */
export async function awardReviewPoints(storeId: string, email: string, reviewId: string, points: number) {
  const pts = Math.floor(points);
  if (pts <= 0 || !email) return 0;
  const c = await prisma.customer.findUnique({
    where: { storeId_email: { storeId, email: email.toLowerCase().trim() } }, select: { id: true } });
  if (!c) return 0;
  try {
    const done = await (prisma as any).loyaltyLedger.findFirst({
      where: { storeId, customerId: c.id, reason: 'review', note: reviewId }, select: { id: true } });
    if (done) return 0;
  } catch { return 0; } // no ledger = cannot prove once-only; don't award
  const upd = await prisma.customer.update({ where: { id: c.id },
    data: { points: { increment: pts } }, select: { points: true } });
  await writeLedger(prisma, { storeId, customerId: c.id, delta: pts,
    balanceAfter: upd.points, reason: 'review', note: reviewId });
  return pts;
}
