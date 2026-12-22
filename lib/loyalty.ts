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
};
export const DEFAULT_LOYALTY: LoyaltyConfig = { earnPer: 100, pointValue: 1, minRedeem: 50, maxRedeemPercent: 20 };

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
  };
}
export const loyaltyEnabled = (store: { apps?: string | null }) => hasApp(store as any, 'loyalty');
export const pointsForAmount = (amount: number, cfg = DEFAULT_LOYALTY) =>
  amount > 0 ? Math.max(1, Math.floor(amount / cfg.earnPer)) : 0;
export const tierFor = (points: number) =>
  points >= 1000 ? 'Gold' : points >= 300 ? 'Silver' : points >= 50 ? 'Bronze' : 'Member';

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
  return c ? { customerId: c.id, name: c.name, points: c.points, tier: tierFor(c.points) } : null;
}

/** Award points (call after order creation; idempotency is caller's order guard). */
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
export async function redeemPoints(tx: any, customerId: string, points: number) {
  const pts = Math.floor(points);
  if (pts <= 0) return 0;
  const r = await tx.customer.updateMany({ where: { id: customerId, points: { gte: pts } },
    data: { points: { decrement: pts } } });
  if (r.count === 0) throw new Error('LOYALTY');
  return pts;
}

/** Merchant manual adjustment (positive grant / negative clawback), floored at 0. */
export async function adjustPoints(storeId: string, customerId: string, delta: number) {
  const d = Math.trunc(delta);
  if (!d || Math.abs(d) > 1_000_000) throw new Error('Invalid adjustment');
  const c = await prisma.customer.findFirst({ where: { id: customerId, storeId }, select: { id: true, points: true } });
  if (!c) throw new Error('Customer not found in this store');
  const next = Math.max(0, c.points + d);
  await prisma.customer.update({ where: { id: c.id }, data: { points: next } });
  return { before: c.points, after: next, applied: next - c.points, tier: tierFor(next) };
}
