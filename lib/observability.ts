// Structured logging + honest latency metrics (next142 audit32).
// Logs are single-line JSON for Vercel log drains. Redaction is by key
// name AND value shape (emails, bearer/sk_/whsec_ tokens, long token
// strings) so a careless call site cannot leak secrets/PII into logs.
// Metrics are per-instance in-memory samples only — labelled as such,
// never presented as platform-wide p95 (that needs a paid APM/OTEL
// collector; see docs/production-ops.md).

// dec31-next150: this was the last redaction copy never aligned with
// lib/activity maskPii (next139/140). ~95 call sites pass raw error
// messages here, and spendable/PII shapes rode verbatim into Vercel
// log drains: gift-card codes (GIFT-…), JWTs, phone digit runs, IBANs,
// webhook bearer URLs (secret in the path), key=value secret pairs,
// and secret-named fields the old key list missed (checkoutKey,
// masterKey, smtpPass, paymentRef, databaseUrl, mnemonic). Same
// shapes/boundaries as activity now; order numbers, totals, err codes
// and ids stay readable (probe-asserted). No import of lib/activity:
// it pulls Prisma into every log caller.
const SECRET_KEY = /(token|secret|password|passwd|passphrase|authorization|cookie(?!consent)|api[-_]?key|otp|totp|code|hash|credential|session|jwt|iban|card|cvv|pin|private|bearer|oauth|giftcard|storecredit|checkoutkey|paymentref|securedkey|salt|signing|accesskey|encryptionkey|connectionstring|databaseurl|dsn|certificate|signature|mnemonic|bank(?!details|transferenabled))/i;
const SECRET_KEY_SHAPE = /(^|[^a-z])(pass|key|pin|cvv|cvc|cert|sig|hash|auth|pwd)([^a-z]|$)|Pass(?![a-z])|Key(?![a-z])|Code(?![a-z])|KEY(?![a-z])|CODE(?![a-z])|Cert(?![a-z])|Sig(?![a-z])|Hash(?![a-z])|Auth(?![a-z])|Pwd(?![a-z])/;
const isSecretKey = (k: string) => SECRET_KEY.test(k) || SECRET_KEY_SHAPE.test(k);
const URL_CONTEXT_KEYS = new Set([
  'webhook', 'webhooks', 'hook', 'hooks', 'services', 'catch',
  'discount', 'download', 'recover', 'unsubscribe', 'preview',
  'gift-card', 'giftcard', 'confirm-subscription', 'subscriptions',
]);
function redactUrlPath(path: string): string {
  let afterContext = false;
  return path.replace(/%2f/gi, '/').replace(/%5c/gi, '/').split('/').map((seg) => {
    if (!seg) return seg;
    if (afterContext) return '…';
    let core = seg;
    try { core = decodeURIComponent(seg); } catch { /* keep raw */ }
    if (URL_CONTEXT_KEYS.has(core.toLowerCase())) { afterContext = true; return seg; }
    if (/^bot\d+:[\w-]{20,}$/i.test(core)) return '…';
    if (core.length >= 24 && /^[A-Za-z0-9_-]+$/.test(core)
      && !/^[a-z]{2,}(?:-[a-z0-9]+)+$/.test(core)
      && (/[0-9]/.test(core) || (/[a-z]/.test(core) && /[A-Z]/.test(core)) || core.includes('_')))
      return '…';
    return seg;
  }).join('/');
}
function redactString(raw: string): string {
  let s = raw;
  // key=value / key: value pairs with a secret-shaped key.
  s = s.replace(/\b([A-Za-z][A-Za-z0-9_-]*)=([^\s,;]+)/g,
    (m, k) => (isSecretKey(k) ? `${k}=…` : m));
  s = s.replace(/("?)([A-Za-z][A-Za-z0-9_-]*)\1\s*:\s*("[^"]*"|'[^']*'|[^\s,;}\]]+)/g,
    (m, q, k) => (isSecretKey(k) ? `${q}${k}${q}:…` : m));
  // URL userinfo, query string, and secret-bearing path segments.
  s = s.replace(/https?:\/\/[^\s"'<>}\]]+/gi, (url) => {
    const m = /^(https?:\/\/)(?:[^/\s@]+@)?([^/\s?#]+)(\/[^?\s#]*)?([?#][^\s]*)?$/i.exec(url);
    if (!m) return '…';
    return m[1] + m[2] + redactUrlPath(m[3] || '') + (m[4] ? '?…' : '');
  });
  s = s
    .replace(/\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,3})?\b/g, '…') // IBAN
    .replace(/\bGIFT-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}\b/gi, '…') // spendable gift code
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\b/g, '…') // JWT
    .replace(/\b(?:whsec|svk|sk|rk|pk)_[A-Za-z0-9_-]{6,}\b/g, '…')
    .replace(/\bBearer\s+[A-Za-z0-9._-]+/gi, 'Bearer …')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '…')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '…') // IPv4
    // Phone/card/account digit runs (>=10 digits, separators allowed);
    // dates and order numbers stay readable.
    .replace(/(?<![A-Za-z0-9])\+?\d(?:[\s.-]?\d){6,}(?![A-Za-z0-9])/g, (m) =>
      m.replace(/\D/g, '').length >= 10 ? '…' : m)
    .replace(/\b[A-Za-z0-9_-]{40,}\b/g, '…');
  return s.slice(0, 500);
}

export function redactValue(v: unknown, depth = 0): unknown {
  if (typeof v === 'string') return redactString(v);
  if (v == null || typeof v !== 'object') return v;
  if (depth >= 4) return '…';
  if (Array.isArray(v)) return v.slice(0, 20).map((x) => redactValue(x, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    out[k] = isSecretKey(k) ? '…' : redactValue(val, depth + 1);
  }
  return out;
}

export function logEvent(level: 'info' | 'warn' | 'error', event: string, fields: Record<string, unknown> = {}): void {
  try {
    const line = JSON.stringify({ ts: new Date().toISOString(), level, event, ...(redactValue(fields) as object) });
    (level === 'error' ? console.error : level === 'warn' ? console.warn : console.log)(line);
  } catch { /* logging must never break the request */ }
}

// --- latency ring buffer (per instance, bounded) ---
const MAX_SAMPLES = 512;
const samples: { route: string; ms: number; at: number }[] = [];

export function recordLatency(route: string, ms: number): void {
  if (!Number.isFinite(ms) || ms < 0) return;
  samples.push({ route: String(route).slice(0, 80), ms: Math.round(ms * 10) / 10, at: Date.now() });
  if (samples.length > MAX_SAMPLES) samples.splice(0, samples.length - MAX_SAMPLES);
}

export function latencySnapshot(): {
  scope: string; sampleCount: number; p50Ms: number | null; p95Ms: number | null; maxMs: number | null;
  routes: Record<string, { count: number; p95Ms: number | null }>;
} {
  const pct = (arr: number[], q: number) =>
    arr.length ? arr[Math.min(arr.length - 1, Math.floor(q * arr.length))] : null;
  const all = samples.map((s) => s.ms).sort((a, b) => a - b);
  const byRoute = new Map<string, number[]>();
  for (const s of samples) byRoute.set(s.route, [...(byRoute.get(s.route) ?? []), s.ms]);
  const routes: Record<string, { count: number; p95Ms: number | null }> = {};
  for (const [route, arr] of byRoute) routes[route] = { count: arr.length, p95Ms: pct(arr.sort((a, b) => a - b), 0.95) };
  return {
    scope: 'this serverless instance only, since cold start; not platform-wide',
    sampleCount: all.length, p50Ms: pct(all, 0.5), p95Ms: pct(all, 0.95),
    maxMs: all.length ? all[all.length - 1] : null, routes,
  };
}

// --- circuit breaker for non-critical external calls ---
type Breaker = { fails: number; openUntil: number };
const breakers = new Map<string, Breaker>();

/** Run fn unless the breaker for `name` is open (5 consecutive fails ->
 *  60s open, then one trial). Throws Error('circuit-open:<name>') fast
 *  instead of queueing behind a dead provider. Payment/OTP paths do NOT
 *  use this — they keep their explicit timeouts + idempotency. */
export async function withCircuitBreaker<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const b = breakers.get(name) ?? { fails: 0, openUntil: 0 };
  if (Date.now() < b.openUntil) throw new Error(`circuit-open:${name}`);
  try {
    const r = await fn();
    breakers.set(name, { fails: 0, openUntil: 0 });
    return r;
  } catch (e) {
    const fails = b.fails + 1;
    breakers.set(name, { fails, openUntil: fails >= 5 ? Date.now() + 60_000 : 0 });
    if (fails >= 5) logEvent('warn', 'circuit.open', { name, fails });
    throw e;
  }
}
export const circuitState = () =>
  Object.fromEntries([...breakers].map(([k, v]) => [k, { fails: v.fails, open: Date.now() < v.openUntil }]));
