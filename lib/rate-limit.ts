// Global / per-IP rate limiting (edge-compatible: no Node imports, safe in middleware).
//
// This complements the per-account limits in lib/auth.ts `rateLimit()` (keyed by
// email/user/store on sensitive routes: login, OTP, signup, checkout, reviews…).
// Those stop abuse of one account; this layer stops one IP hammering the API
// across many accounts/emails, and gives every /api/* route a baseline cap —
// including dashboard/owner routes that had no limit at all.
//
// Store is in-memory per instance: a soft per-instance flood cap on Vercel
// (edge middleware cannot reach Prisma). The strict limits — auth, OTP,
// checkout, code guessing, tracking, search — are DB-backed and shared
// across instances (lib/auth-guard.ts sharedRateLimited / RateLimitBucket).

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
let lastSweepAt = 0;

// dec30-next96: bucket keys are partly attacker-minted (funnel slug,
// identity strings). A verbatim multi-KB key lived in the map for its
// whole window (20k x URL-length keys = hundreds of MB). Long keys are
// compacted to a bounded prefix + length + two independent 53-bit
// hashes of the FULL key, so distinct long keys stay distinct buckets
// (a plain truncation would merge them) while stored size is capped.
function compactKey(key: string): string {
  const k = String(key ?? '');
  if (k.length <= 200) return k;
  const hash = (seed: number) => {
    let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < k.length; i++) {
      const ch = k.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(36) + (h1 >>> 0).toString(36);
  };
  return `${k.slice(0, 80)}#${k.length}#${hash(0)}.${hash(0x9e3779b9)}`;
}

function sweep(now: number) {
  lastSweepAt = now;
  for (const [k, b] of buckets) {
    if (now - b.lastSeen >= b.windowMs) buckets.delete(k);
  }
  // dec30-next96: NO eviction of live buckets. The old LRU eviction let
  // a minted-key flood (rotating funnel slugs) delete an exhausted
  // api-key/cron fail bucket and reset it to full allowance, and once
  // size>MAX_KEYS the sort ran on EVERY check (~3.5ms x every request
  // in the instance). At cap, NEW keys fail closed until expired
  // buckets are reclaimed; existing buckets are never reset by flood.
}

/** Sliding-window check. Records the hit only when allowed. */
export function checkRateLimit(key: string, limit: number, windowMs: number, now = Date.now()): RateLimitResult {
  if (!Number.isFinite(now)) now = Date.now();
  // Fail closed on a corrupt limit/window: hits.length>=NaN is false,
  // so a NaN limit or zero/NaN window silently allowed everything.
  if (!Number.isFinite(limit) || limit < 1 || !Number.isFinite(windowMs) || windowMs < 1)
    return { allowed: false, limit: 0, remaining: 0, resetAt: now + 60_000, retryAfterSec: 60 };
  if (++callsSinceSweep >= 1000) { callsSinceSweep = 0; sweep(now); }
  const k = compactKey(key);
  let b = buckets.get(k);
  if (!b) {
    if (buckets.size >= MAX_KEYS) {
      // Reclaim expired first, at most one full scan per second so the
      // reclaim itself cannot become the per-request O(map) cost.
      if (now - lastSweepAt >= 1000) sweep(now);
      if (buckets.size >= MAX_KEYS)
        return { allowed: false, limit, remaining: 0, resetAt: now + 60_000, retryAfterSec: 60 };
    }
    b = { hits: [], windowMs, lastSeen: now }; buckets.set(k, b);
  }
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
 * Client IP + host trust. Proxy headers are client-spoofable unless the
 * platform in front overwrites them, so trust is explicit:
 *   TRUST_PROXY=0          direct exposure: no header trusted ('direct')
 *   TRUST_PROXY=cloudflare CF-Connecting-IP (only valid behind Cloudflare)
 *   TRUST_PROXY=vercel     x-vercel-forwarded-for / x-real-ip (Vercel sets both)
 *   TRUST_PROXY=1          generic single trusted proxy: x-real-ip, else the
 *                          LAST x-forwarded-for entry (appended by that proxy;
 *                          earlier entries are client-supplied and forgeable)
 *   unset                  same as =1 when VERCEL env is present, else last-XFF
 *                          only — cf-connecting-ip/x-real-ip are ignored, so a
 *                          direct client cannot mint fresh buckets by rotating
 *                          them. Only real IPs become bucket keys; invalid
 *                          values fall through to the shared 'local' bucket.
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
    if (mapped) return normalizeIp(mapped[1]);
    // Canonicalise + bucket by /64: the raw string let one host mint
    // fresh limiter buckets by rotating addresses inside its /64 (or
    // by respelling the same address expanded vs compressed). A /64
    // is one household/site allocation, the IPv6 analogue of a NAT.
    const zone = ip.split('%')[0];
    const [head, tail] = zone.split('::');
    const expand = (s: string) => s ? s.split(':').filter(Boolean) : [];
    let groups = [...expand(head), ...expand(tail ?? '')];
    if (zone.includes('::')) {
      const missing = 8 - groups.length;
      groups = [...expand(head), ...Array(Math.max(0, missing)).fill('0'), ...expand(tail ?? '')];
    }
    if (groups.length !== 8) return null;
    const nums = groups.map((g) => parseInt(g, 16));
    if (nums.some((n) => !Number.isFinite(n) || n < 0 || n > 0xffff)) return null;
    // v4-mapped in hex form (::ffff:0102:0304) buckets with plain v4.
    if (nums.slice(0, 5).every((n) => n === 0) && nums[5] === 0xffff)
      return `${nums[6] >> 8}.${nums[6] & 255}.${nums[7] >> 8}.${nums[7] & 255}`;
    if (nums.every((n) => n === 0)) return '::';
    if (nums.slice(0, 7).every((n) => n === 0) && nums[7] === 1) return '::1';
    return nums.slice(0, 4).map((n) => n.toString(16)).join(':') + '::/64';
  }
  return null;
}

function lastForwardedFor(headers: Headers): string | null {
  const parts = (headers.get('x-forwarded-for') || '').split(',');
  for (let i = parts.length - 1; i >= 0; i--) {
    const ip = normalizeIp(parts[i]);
    if (ip) return ip;
  }
  return null;
}

export function clientIp(headers: Headers): string {
  const mode = (process.env.TRUST_PROXY || '').toLowerCase();
  if (mode === '0') return 'direct';
  if (mode === 'cloudflare')
    return normalizeIp(headers.get('cf-connecting-ip')) || lastForwardedFor(headers) || 'local';
  if (mode === 'vercel' || (!mode && process.env.VERCEL))
    return normalizeIp(headers.get('x-vercel-forwarded-for')?.split(',')[0])
      || normalizeIp(headers.get('x-real-ip')) || lastForwardedFor(headers) || 'local';
  if (mode === '1')
    return normalizeIp(headers.get('x-real-ip')) || lastForwardedFor(headers) || 'local';
  // No trusted proxy declared: forged XFF must not mint fresh rate buckets.
  return process.env.NODE_ENV==='production'?'direct':(lastForwardedFor(headers)||'local');
}

/** Host for CSRF/domain routing: x-forwarded-host only when a trusted proxy
 *  is declared (or on Vercel, which sets it); otherwise the real Host header,
 *  so a direct client cannot spoof another store's domain or a same-origin. */
export function trustedHost(headers: Headers): string | null {
  const mode = (process.env.TRUST_PROXY || '').toLowerCase();
  if (mode !== '0' && (mode || process.env.VERCEL)) {
    const xf = headers.get('x-forwarded-host')?.split(',')[0]?.trim().toLowerCase();
    if (xf && /^[a-z0-9.-]+(:\d+)?$/.test(xf)) return xf;
  }
  return headers.get('host')?.toLowerCase() || null;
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
  if (!write && (pathname==='/api/domains/resolve'||pathname==='/api/redirects/resolve'||pathname==='/api/maintenance')) return null; // middleware-internal, cached
  if (pathname.startsWith('/api/auth/')) {
    if (!write) return { bucket: 'auth-read', limit: 300, windowMs: MIN };
    // OTP rule (no lockout): code issue/verify gets its OWN generous bucket,
    // separate from password login, so login abuse (or a shared NAT: school/
    // office/mobile carrier) can never exhaust the budget and block a user
    // asking for / entering their same 10-minute code. Per-email anti-bomb
    // (30s resend gap, same code) + per-code guess cap live in lib/auth;
    // this is only a per-IP flood ceiling, set far above real use.
    // owner-login included: it carries the owner OTP verify/resend, and
    // sharing the tight password bucket let login abuse (or a shared
    // NAT) exhaust it and block the owner's same-code verify. Route
    // caps (per-email password bucket, OTP guess cap) still apply.
    // Owner login gets its OWN bucket (same generous ceiling): a seller
    // OTP flood from a shared NAT must not exhaust the owner's budget,
    // and owner-login abuse must not block seller code entry. Route
    // buckets (per-email password 10/15, owner-otp 60/15) still apply.
    if (pathname === '/api/auth/owner-login')
      return { bucket: 'auth-owner-write', limit: 600, windowMs: 15 * MIN };
    if (/^\/api\/auth\/(otp|otp-login|signup|verify|forgot-password)$/.test(pathname))
      return { bucket: 'auth-otp-write', limit: 600, windowMs: 15 * MIN };
    // Password login / owner login / reset: tighter (per-email limits in routes too).
    return { bucket: 'auth-write', limit: 120, windowMs: 15 * MIN };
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
