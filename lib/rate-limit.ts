// Global / per-IP rate limiting (edge-compatible: no Node imports, safe in middleware).
//
// This complements the per-account limits in lib/auth.ts `rateLimit()` (keyed by
// email/user/store on sensitive routes: login, OTP, signup, checkout, reviews…).
// Those stop abuse of one account; this layer stops one IP hammering the API
// across many accounts/emails, and gives every /api/* route a baseline cap —
// including dashboard/owner routes that had no limit at all.
//
// Store is in-memory per instance (same caveat as lib/auth.ts): a soft per-instance
// flood cap on Vercel. The strict auth/OTP limits are DB-backed and shared
// across instances (lib/auth-guard.ts RateLimitBucket); this layer only
// needs to blunt per-IP floods, so per-instance counting is acceptable.

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  /** epoch ms when the oldest hit in the window expires */
  resetAt: number;
  retryAfterSec: number;
}

interface Bucket { hits: number[]; windowMs: number; lastSeen: number }

const buckets = new Map<string, Bucket>();
const MAX_KEYS = 20_000; // hard bound: a key-rotation flood cannot grow memory forever
let callsSinceSweep = 0;

function sweep(now: number) {
  for (const [k, b] of buckets) {
    if (now - b.lastSeen >= b.windowMs) buckets.delete(k);
  }
  // Still over the cap (all keys active): evict least-recently-seen first.
  if (buckets.size > MAX_KEYS) {
    const byAge = [...buckets.entries()].sort((a, b) => a[1].lastSeen - b[1].lastSeen);
    for (const [k] of byAge.slice(0, buckets.size - MAX_KEYS)) buckets.delete(k);
  }
}

/** Sliding-window check. Records the hit only when allowed. */
export function checkRateLimit(key: string, limit: number, windowMs: number, now = Date.now()): RateLimitResult {
  if (++callsSinceSweep >= 1000 || buckets.size > MAX_KEYS) { callsSinceSweep = 0; sweep(now); }
  let b = buckets.get(key);
  if (!b) { b = { hits: [], windowMs, lastSeen: now }; buckets.set(key, b); }
  b.windowMs = Math.max(b.windowMs, windowMs);
  b.lastSeen = now;
  b.hits = b.hits.filter((t) => now - t < windowMs);
  const resetAt = b.hits.length ? b.hits[0] + windowMs : now + windowMs;
  if (b.hits.length >= limit) {
    return { allowed: false, limit, remaining: 0, resetAt, retryAfterSec: Math.max(1, Math.ceil((resetAt - now) / 1000)) };
  }
  b.hits.push(now);
  return { allowed: true, limit, remaining: limit - b.hits.length, resetAt, retryAfterSec: 0 };
}

/** Boolean form, drop-in compatible with lib/auth.ts `rateLimit(key, limit, windowMs)`. */
export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  return checkRateLimit(key, limit, windowMs).allowed;
}

export function rateLimitHeaders(r: RateLimitResult): Record<string, string> {
  const h: Record<string, string> = {
    'X-RateLimit-Limit': String(r.limit),
    'X-RateLimit-Remaining': String(r.remaining),
    'X-RateLimit-Reset': String(Math.ceil(r.resetAt / 1000)),
  };
  if (!r.allowed) h['Retry-After'] = String(r.retryAfterSec);
  return h;
}

/**
 * Client IP from proxy headers. Behind Vercel/Cloudflare/nginx these are set
 * (and overwritten) by the proxy. If the app is ever exposed directly with no
 * proxy, set TRUST_PROXY=0 so clients cannot spoof X-Forwarded-For to rotate
 * buckets — per-email limits in lib/auth.ts still protect auth either way.
 */
const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
// IPv6: hex groups with at most one '::' compression, optional embedded IPv4 tail.
const IPV6 = /^(([0-9a-f]{1,4}:){7}[0-9a-f]{1,4}|([0-9a-f]{1,4}:){1,7}:|([0-9a-f]{1,4}:){1,6}:[0-9a-f]{1,4}|([0-9a-f]{1,4}:){1,5}(:[0-9a-f]{1,4}){1,2}|([0-9a-f]{1,4}:){1,4}(:[0-9a-f]{1,4}){1,3}|([0-9a-f]{1,4}:){1,3}(:[0-9a-f]{1,4}){1,4}|([0-9a-f]{1,4}:){1,2}(:[0-9a-f]{1,4}){1,5}|[0-9a-f]{1,4}:((:[0-9a-f]{1,4}){1,6})|:((:[0-9a-f]{1,4}){1,7}|:)|fe80:(:[0-9a-f]{0,4}){0,4}%[0-9a-z]+|::(ffff(:0{1,4})?:)?((25[0-5]|(2[0-4]|1?[0-9])?[0-9])\.){3}(25[0-5]|(2[0-4]|1?[0-9])?[0-9])|([0-9a-f]{1,4}:){1,4}:((25[0-5]|(2[0-4]|1?[0-9])?[0-9])\.){3}(25[0-5]|(2[0-4]|1?[0-9])?[0-9]))$/i;

/** Normalize a proxy-supplied IP, or null when it is not a real IPv4/IPv6 address. */
function normalizeIp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let ip = raw.trim().toLowerCase();
  if (ip.startsWith('[')) ip = ip.slice(1, ip.indexOf(']') > 0 ? ip.indexOf(']') : undefined); // [::1]:443
  else if (IPV4.test(ip.split(':')[0]) && ip.includes(':')) ip = ip.split(':')[0]; // 1.2.3.4:443
  const v4 = IPV4.exec(ip);
  if (v4) return v4.slice(1).every((o) => Number(o) <= 255) ? v4.slice(1).map(Number).join('.') : null;
  if (ip.length <= 45 && IPV6.test(ip)) {
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip); // bucket v4-mapped with the plain v4
    return mapped ? normalizeIp(mapped[1]) : ip;
  }
  return null;
}

export function clientIp(headers: Headers): string {
  if (process.env.TRUST_PROXY === '0') return 'direct';
  // Only real IPs become bucket keys: previously any ≤64-char header value did,
  // so rotating garbage X-Forwarded-For strings minted a fresh bucket per
  // request and evaded the per-IP limit entirely. Invalid values now fall
  // through to the next header, then to the shared 'local' bucket.
  return (
    normalizeIp(headers.get('cf-connecting-ip')) ||
    normalizeIp(headers.get('x-real-ip')) ||
    normalizeIp(headers.get('x-forwarded-for')?.split(',')[0]) ||
    'local'
  );
}

export interface ApiRateRule { bucket: string; limit: number; windowMs: number }

const MIN = 60_000;

/**
 * Baseline per-IP rule for an /api/* request, or null when exempt.
 * Limits are deliberately generous (shared NATs, dashboard polling, funnel
 * beacons): they exist to stop floods, while the strict per-email/per-user
 * limits on individual routes stop targeted abuse.
 */
export function classifyApiRateLimit(pathname: string, method: string): ApiRateRule | null {
  const write = method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS';
  if (pathname.startsWith('/api/cron/')) return null; // secret-gated job endpoints
  if (!write && pathname.startsWith('/api/uploads/')) return null; // storefront images
  if (pathname.startsWith('/api/auth/')) {
    return write
      ? { bucket: 'auth-write', limit: 120, windowMs: 15 * MIN } // + per-email 5–10 in routes
      : { bucket: 'auth-read', limit: 300, windowMs: MIN };
  }
  if (/^\/api\/s\/[^/]+\/checkout$/.test(pathname) && write) {
    return { bucket: 'checkout', limit: 60, windowMs: MIN }; // + per-email 10/hour in route
  }
  if (pathname.startsWith('/api/s/')) {
    return write
      ? { bucket: 'storefront-write', limit: 300, windowMs: MIN }
      : { bucket: 'storefront-read', limit: 900, windowMs: MIN };
  }
  // dashboard / owner / stores / support / domains / newsletter / uploads …
  return write
    ? { bucket: 'api-write', limit: 300, windowMs: MIN }
    : { bucket: 'api-read', limit: 900, windowMs: MIN };
}
