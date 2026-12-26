import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Marketing core (pure, unit-testable): signed consent tokens, preset
 * segments, automation config parsing, campaign cap decisions.
 * Server/DB work lives in lib/marketing.ts. No schema migration: subscriber
 * status is already a free string ('pending'|'subscribed'|'unsubscribed'),
 * automation config rides in Store.settings.marketing, flow dedupe rides in
 * EmailLog.templateKey.
 */

// ---------- strict enums (DB columns are free strings; fail closed) -------
export const SUBSCRIBER_STATUSES = ['pending', 'subscribed', 'unsubscribed'] as const;
export type SubscriberStatus = (typeof SUBSCRIBER_STATUSES)[number];
export const isSubscriberStatus = (v: unknown): v is SubscriberStatus =>
  (SUBSCRIBER_STATUSES as readonly string[]).includes(String(v));
export const SUPPRESSION_REASONS = ['unsubscribe', 'bounce', 'complaint', 'manual'] as const;
export type SuppressionReason = (typeof SUPPRESSION_REASONS)[number];
export const isSuppressionReason = (v: unknown): v is SuppressionReason =>
  (SUPPRESSION_REASONS as readonly string[]).includes(String(v));
/** Reasons a fresh recipient confirmation may clear. Bounce/complaint (and
 *  any unknown legacy value) never clear via confirm — sender reputation. */
export const CONFIRM_CLEARABLE_REASONS: readonly SuppressionReason[] = ['unsubscribe', 'manual'];

// ---------- signed consent tokens (double opt-in + one-click unsubscribe) --
export type ConsentPurpose = 'confirm' | 'unsubscribe';
export const CONSENT_PURPOSES = ['confirm', 'unsubscribe'] as const;
export interface ConsentToken {
  purpose: ConsentPurpose; storeId: string; email: string; exp: number;
  /** Issued-at (ms). 0 for tokens minted before iat existed — such a token
   *  is never "fresh", so it cannot clear a suppression. */
  issuedAt: number;
}

const secret = () => {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error('AUTH_SECRET must be set (32+ chars)');
  return s;
};
const TTL: Record<ConsentPurpose, number> = {
  confirm: 48 * 3600_000, unsubscribe: 365 * 86400_000,
};

/** storeId '' = platform (Storvia) list. Confirm links live 48h; unsubscribe
 *  links 1 year (old campaign mail must keep working). */
export function makeConsentToken(purpose: ConsentPurpose, storeId: string, email: string): string {
  if (!(CONSENT_PURPOSES as readonly string[]).includes(purpose))
    throw new Error('Unknown consent purpose.');
  const now = Date.now();
  const payload = Buffer.from(JSON.stringify({
    p: purpose, s: storeId || '', e: email.toLowerCase().trim(), i: now, x: now + TTL[purpose],
  })).toString('base64url');
  const sig = createHmac('sha256', secret()).update(`consent:${payload}`).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyConsentToken(token: string, purpose: ConsentPurpose): ConsentToken | null {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;
  let expect: string;
  try { expect = createHmac('sha256', secret()).update(`consent:${payload}`).digest('base64url'); }
  catch { return null; } // weak/missing secret: fail closed, never accept
  const a = Buffer.from(sig), b = Buffer.from(expect);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const d = JSON.parse(Buffer.from(payload, 'base64url').toString());
    const now = Date.now();
    const exp = Number(d.x);
    const issuedAt = d.i === undefined ? 0 : Number(d.i);
    if (d.p !== purpose || typeof d.e !== 'string' || !d.e.includes('@')
      || typeof d.s !== 'string' || !Number.isFinite(exp) || exp < now
      || !Number.isFinite(issuedAt) || issuedAt < 0 || issuedAt > now + 5 * 60_000
      // A token claiming a longer life than its purpose allows is forged
      // or corrupt even with a valid signature over a tampered payload
      // shape — strict enum/TTL, never trust the payload's own bounds.
      || (issuedAt > 0 && exp - issuedAt > TTL[purpose] + 5 * 60_000)) return null;
    return { purpose, storeId: d.s, email: d.e.toLowerCase().trim(), exp, issuedAt };
  } catch { return null; }
}

// ---------- preset segments (one definition, shared by UI + sending) -------

export * from './marketing-shared';
