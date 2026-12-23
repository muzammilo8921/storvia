import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Marketing core (pure, unit-testable): signed consent tokens, preset
 * segments, automation config parsing, campaign cap decisions.
 * Server/DB work lives in lib/marketing.ts. No schema migration: subscriber
 * status is already a free string ('pending'|'subscribed'|'unsubscribed'),
 * automation config rides in Store.settings.marketing, flow dedupe rides in
 * EmailLog.templateKey.
 */

// ---------- signed consent tokens (double opt-in + one-click unsubscribe) --
export type ConsentPurpose = 'confirm' | 'unsubscribe';
export interface ConsentToken { purpose: ConsentPurpose; storeId: string; email: string; exp: number }

const secret = () => {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error('AUTH_SECRET must be set (32+ chars)');
  return s;
};

/** storeId '' = platform (Storvia) list. Confirm links live 48h; unsubscribe
 *  links 1 year (old campaign mail must keep working). */
export function makeConsentToken(purpose: ConsentPurpose, storeId: string, email: string): string {
  const ttl = purpose === 'confirm' ? 48 * 3600_000 : 365 * 86400_000;
  const payload = Buffer.from(JSON.stringify({
    p: purpose, s: storeId || '', e: email.toLowerCase().trim(), x: Date.now() + ttl,
  })).toString('base64url');
  const sig = createHmac('sha256', secret()).update(`consent:${payload}`).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyConsentToken(token: string, purpose: ConsentPurpose): ConsentToken | null {
  const [payload, sig] = String(token || '').split('.');
  if (!payload || !sig) return null;
  let expect: string;
  try { expect = createHmac('sha256', secret()).update(`consent:${payload}`).digest('base64url'); }
  catch { return null; } // weak/missing secret: fail closed, never accept
  const a = Buffer.from(sig), b = Buffer.from(expect);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const d = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (d.p !== purpose || !d.e || Number(d.x) < Date.now()) return null;
    return { purpose, storeId: String(d.s || ''), email: String(d.e).toLowerCase(), exp: Number(d.x) };
  } catch { return null; }
}

// ---------- preset segments (one definition, shared by UI + sending) -------

export * from './marketing-shared';
