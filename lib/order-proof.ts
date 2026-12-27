import {createHmac, timingSafeEqual} from 'crypto';
import {authSecret} from './session-security';
/** Signed confirmation-link proof (30 days), bound to store + order.
 *  Order numbers are sequential/enumerable, so the confirmation page
 *  must never trust the number alone. */
// authSecret() also rejects the known .env.example placeholder, which a
// length-only check accepted as a forgeable signing key.
const secret = authSecret;
export function makeOrderProof(storeId: string, orderId: string): string {
  const payload = Buffer.from(JSON.stringify({s: storeId, o: orderId, e: Date.now() + 30 * 86400_000})).toString('base64url');
  return `${payload}.${createHmac('sha256', 'order-proof:' + secret()).update(payload).digest('base64url')}`;
}
export function verifyOrderProof(token: string, storeId: string, orderId: string): boolean {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return false; // canonical form only, no trailing segments
  const [payload, sig] = parts;
  if (!payload || !sig) return false;
  let expect: string;
  try { expect = createHmac('sha256', 'order-proof:' + secret()).update(payload).digest('base64url'); }
  catch { return false; }
  const a = Buffer.from(sig), b = Buffer.from(expect);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  try {
    const d = JSON.parse(Buffer.from(payload, 'base64url').toString());
    const exp = Number(d.e);
    return d.s === storeId && d.o === orderId && Number.isFinite(exp)
      && exp >= Date.now() && exp <= Date.now() + 31 * 86400_000;
  } catch { return false; }
}
