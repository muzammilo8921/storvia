import {createHmac, timingSafeEqual} from 'crypto';
/** Signed confirmation-link proof (30 days), bound to store + order.
 *  Order numbers are sequential/enumerable, so the confirmation page
 *  must never trust the number alone. */
const secret = () => {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error('AUTH_SECRET must be set (32+ chars)');
  return s;
};
export function makeOrderProof(storeId: string, orderId: string): string {
  const payload = Buffer.from(JSON.stringify({s: storeId, o: orderId, e: Date.now() + 30 * 86400_000})).toString('base64url');
  return `${payload}.${createHmac('sha256', 'order-proof:' + secret()).update(payload).digest('base64url')}`;
}
export function verifyOrderProof(token: string, storeId: string, orderId: string): boolean {
  const [payload, sig] = String(token || '').split('.');
  if (!payload || !sig) return false;
  let expect: string;
  try { expect = createHmac('sha256', 'order-proof:' + secret()).update(payload).digest('base64url'); }
  catch { return false; }
  const a = Buffer.from(sig), b = Buffer.from(expect);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  try {
    const d = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return d.s === storeId && d.o === orderId && Number(d.e) >= Date.now();
  } catch { return false; }
}
