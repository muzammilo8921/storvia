// dec30-next88: telemetry beacons must never persist bearer secrets
// that ride in URLs. Funnel page_view stored the raw path (the
// /discount/<code> segment, crafted ?proof=/?token= queries) in
// ActivityLog and rendered it in landing/top pages + CSV; the 404
// beacon stored the full document.referrer — a same-origin referrer
// keeps ?order=&proof= and ?token= recovery/subscription/unsubscribe
// links — and the redirects API serves it to plain staff. Sanitise at
// write AND on read (legacy rows), keeping origin + page shape so the
// analytics/404 monitor stay useful: query/fragment dropped, the
// segment after a secret-bearing route key redacted, token-shaped
// segments redacted wherever they sit.
const SECRET_SEGMENT_KEYS = new Set([
  'discount', 'download', 'recover', 'unsubscribe', 'confirm-subscription',
  'subscriptions', 'preview', 'gift-card', 'giftcard',
]);
const REDACTED = '…';

const decoded = (seg: string) => {
  try { return decodeURIComponent(seg); } catch { return seg; }
};
/** A path segment that is itself a credential: long base64url/hex
 *  token, JWT shape, or an email address. Product slugs (hyphenated
 *  words) and cuid ids (25 chars) stay readable. */
const tokenLike = (seg: string) => {
  const d = decoded(seg);
  if (d.includes('@')) return true;
  if (/^[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}$/.test(d)) return true;
  return d.length >= 32 && /^[A-Za-z0-9_-]+$/.test(d) && /[0-9]/.test(d) && /[A-Za-z]/.test(d);
};

export function sanitizeTelemetryPath(raw: unknown, max = 160): string {
  let v = String(raw ?? '').trim();
  if (!v) return '';
  // Absolute URL handed in as a "path": keep only its pathname.
  if (/^https?:\/\//i.test(v)) {
    try { v = new URL(v).pathname; } catch { return ''; }
  }
  // Encoded separators/query markers are the same smuggle:
  // /discount%2F<code> and /confirmation%3Fproof=… must not dodge.
  v = v.split(/%23/i)[0].split(/%3f/i)[0].split('#')[0].split('?')[0]
    .replace(/%2f/gi, '/').replace(/%5c/gi, '/');
  if (!v.startsWith('/')) v = '/' + v;
  const segs = v.split('/');
  let redactNext = false;
  const out = segs.map((seg) => {
    if (!seg) return seg;
    if (redactNext) { redactNext = false; return REDACTED; }
    if (SECRET_SEGMENT_KEYS.has(decoded(seg).toLowerCase())) { redactNext = true; return seg; }
    return tokenLike(seg) ? REDACTED : seg;
  });
  return out.join('/').slice(0, max);
}

/** Referrer for the 404 monitor: origin + sanitised page path only.
 *  Query/fragment/userinfo never stored; non-http(s) dropped. */
export function sanitizeTelemetryReferrer(raw: unknown, max = 300): string {
  const v = String(raw ?? '').trim();
  if (!v) return '';
  let u: URL;
  try { u = new URL(v); } catch { return ''; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
  return (u.origin + sanitizeTelemetryPath(u.pathname, max)).slice(0, max);
}

/** Free-text form (activity detail): redact secret route segments and
 *  relative-path query strings wherever they appear in the text. */
export function redactTelemetryUrlsInText(text: string): string {
  return text
    .replace(/\b(discount|download|recover|unsubscribe|confirm-subscription|subscriptions|preview|gift-card|giftcard)(?:\/|%2f|%5c)[^\s/?#"'}\]]+/gi,
      `$1/${REDACTED}`)
    .replace(/(\/[^\s?#"'}\]]*)\?[^\s"'}\]]*/g, '$1?…');
}
