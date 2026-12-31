// Order fraud/risk flags (FEATURE-PARITY fraud §Phase 1, jan batches 17/21).
// Plain, explainable signals from THIS store's own order history — repeat
// COD refusal/cancellation, velocity, identity churn, high-value first order.
// Warning only: nothing here blocks or auto-cancels an order (jan rule); the
// seller decides. The one hard stop is a customer the seller explicitly
// blocked (Customer.status='blocked', enforced in checkout/account routes).
import { prisma } from './prisma';
import { normalizePhoneIdentity, phoneCandidatePatterns } from './phone-identity';
import { canonicalEmailIdentity, emailCandidateWhere } from './email-identity';
export { phoneCandidatePatterns } from './phone-identity';

export type RiskFlag = { code: string; label: string; severity: 'medium' | 'high' };
export type OrderRisk = { score: number; level: 'low' | 'medium' | 'high'; flags: RiskFlag[] };
export type RiskOrderLike = {
  id?: string; email: string; phone?: string | null; total: number;
  paymentMethod?: string | null; status?: string; createdAt?: Date | string;
};

/** Digits only, PK trunk/country unified: 03xx… and +923xx… compare equal.
 *  Shared definition in lib/phone-identity.ts (dec29-next55: also the
 *  +92 (0)3xx… trunk spelling and non-ASCII digit spellings). */
export const normalizePhone = normalizePhoneIdentity;

const DISPOSABLE = new Set(['mailinator.com', 'tempmail.com', 'temp-mail.org', 'guerrillamail.com',
  '10minutemail.com', 'yopmail.com', 'throwaway.email', 'sharklasers.com', 'getnada.com', 'dispostable.com']);

/** Pure scorer: `history` = other orders in the same store (any status). */
export function scoreOrderRisk(order: RiskOrderLike, history: RiskOrderLike[], storeAvgTotal = 0): OrderRisk {
  const flags: RiskFlag[] = [];
  const add = (code: string, label: string, severity: RiskFlag['severity']) => flags.push({ code, label, severity });
  const normEmail = canonicalEmailIdentity; // dec29-next56: alias spellings = one mailbox (history/churn)
  const email = normEmail(order.email);
  const phone = normalizePhone(order.phone);
  const at = order.createdAt ? new Date(order.createdAt).getTime() : Date.now();
  const prior = history.filter((h) => h.id !== order.id && new Date(h.createdAt || 0).getTime() <= at);
  const samePhone = phone ? prior.filter((h) => normalizePhone(h.phone) === phone) : [];
  const sameEmail = email ? prior.filter((h) => normEmail(h.email) === email) : []; // '' = email-optional COD, not a shared identity
  const related = [...new Map([...samePhone, ...sameEmail].map((h, i) => [h.id || `x${i}`, h])).values()];

  const refused = related.filter((h) => ['cancelled', 'returned', 'refunded'].includes(h.status || ''));
  if (refused.length >= 2) add('repeat-refusal', `${refused.length} earlier cancelled/returned orders for this phone/email`, 'high');
  else if (refused.length === 1) add('prior-refusal', '1 earlier cancelled/returned order for this phone/email', 'medium');

  const delivered = related.filter((h) => h.status === 'delivered').length;
  const day = 86_400_000;
  const last24h = related.filter((h) => at - new Date(h.createdAt || 0).getTime() < day).length;
  const last7d = related.filter((h) => at - new Date(h.createdAt || 0).getTime() < 7 * day).length;
  if (last24h >= 3) add('velocity-24h', `${last24h} orders from this phone/email in 24 hours`, 'high');
  else if (last7d >= 5) add('velocity-7d', `${last7d} orders from this phone/email in 7 days`, 'medium');

  const emailsForPhone = new Set(samePhone.map((h) => normEmail(h.email)).filter(Boolean));
  if (phone && emailsForPhone.size >= 3) add('phone-churn', `This phone ordered with ${emailsForPhone.size} different emails`, 'medium');
  const phonesForEmail = new Set(sameEmail.map((h) => normalizePhone(h.phone)).filter(Boolean));
  if (phonesForEmail.size >= 3) add('email-churn', `This email ordered with ${phonesForEmail.size} different phones`, 'medium');

  const dupTotal = related.some((h) => Math.abs(h.total - order.total) < 0.01
    && at - new Date(h.createdAt || 0).getTime() < day && !['cancelled', 'refunded', 'returned'].includes(h.status || ''));
  if (dupTotal) add('duplicate-total', 'Same total ordered again within 24 hours — possible duplicate', 'medium');

  if (!delivered && storeAvgTotal > 0 && order.total >= storeAvgTotal * 3)
    add('high-value-first', 'High-value order with no delivered order history in this store', 'medium');
  if ((order.paymentMethod || 'cod') === 'cod' && !delivered && refused.length >= 1)
    add('cod-after-refusal', 'Cash on delivery after an earlier refusal — confirm by phone first', 'high');

  if (!phone || phone.length < 10) add('weak-phone', 'Missing or very short phone number', 'medium');
  const domain = email.split('@')[1] || '';
  if (DISPOSABLE.has(domain)) add('disposable-email', 'Disposable email domain', 'medium');

  const score = flags.reduce((s, f) => s + (f.severity === 'high' ? 40 : 20), 0);
  return { score, level: score >= 40 ? 'high' : score >= 20 ? 'medium' : 'low', flags };
}

const HISTORY_SELECT = { id: true, email: true, phone: true, total: true, status: true, paymentMethod: true, createdAt: true } as const;

/** Risk for a batch of orders in one store: 2 queries total (history + avg). */
export async function assessOrdersRisk(storeId: string, orders: RiskOrderLike[]): Promise<Map<string, OrderRisk>> {
  const out = new Map<string, OrderRisk>();
  if (!orders.length) return out;
  // dec29-next56: candidate clauses per canonical mailbox — history may
  // hold an alias spelling (a.b+tag@gmail.com) the plain repeat's equals
  // fetch never returned, so refusal/velocity history was invisible.
  const emailClauses = [...new Map(orders.map((o) => canonicalEmailIdentity(o.email))
    .filter(Boolean).map((e) => [e, e])).values()]
    .flatMap((e) => emailCandidateWhere(e));
  const phones = [...new Set(orders.map((o) => normalizePhone(o.phone)).filter((p) => p.length >= 10))];
  const [history, agg] = await Promise.all([
    prisma.order.findMany({
      // Candidate patterns for every separator grouping of the stored
      // phone (dec29-next55: a dashed stored "0300-1234567" does not
      // contain the last-9 contiguous run, so refusal history was never
      // fetched); exact normalized comparison in the scorer rejects the
      // false positives the grouping patterns can pull in.
      where: { storeId, OR: [...(emailClauses.length ? emailClauses : [{ email: { in: [] } }]),
        ...phones.flatMap((ph) => phoneCandidatePatterns(ph).map((p) => ({ phone: { contains: p } })))] },
      select: HISTORY_SELECT, orderBy: { createdAt: 'desc' }, take: 2000,
    }).catch(() => [] as any[]),
    prisma.order.aggregate({ where: { storeId, status: { notIn: ['cancelled', 'refunded', 'returned'] } }, _avg: { total: true } })
      .catch(() => null),
  ]);
  const avg = agg?._avg.total || 0;
  for (const o of orders) if (o.id) out.set(o.id, scoreOrderRisk(o, history as any, avg));
  return out;
}

/** Risk for a not-yet-created checkout order (for the seller alert email). */
export async function assessCheckoutRisk(storeId: string, order: RiskOrderLike): Promise<OrderRisk> {
  const m = await assessOrdersRisk(storeId, [{ ...order, id: '__new__' }]);
  return m.get('__new__') || { score: 0, level: 'low', flags: [] };
}

export function riskPill(r: OrderRisk | undefined): { label: string; bg: string; fg: string } | null {
  if (!r || r.level === 'low') return null;
  return r.level === 'high'
    ? { label: 'High risk', bg: '#fee2e2', fg: '#991b1b' }
    : { label: 'Check', bg: '#fef3c7', fg: '#92400e' };
}
