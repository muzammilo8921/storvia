// Single source of truth for pixel ID formats — loader, settings UI and
// server validation all use these, so an ID can never show "OK" in the
// dashboard yet silently not load (or load yet be rejected on save).
// Pure functions, safe on server + client. IDs are public identifiers,
// never secrets; a malformed ID must never reach an inline script.
export const validMetaPixelId = (v: unknown) => /^\d{10,20}$/.test(String(v ?? '').trim());
export const validTikTokPixelId = (v: unknown) => /^[A-Za-z0-9]{10,30}$/.test(String(v ?? '').trim());
export const validGaId = (v: unknown) => /^(G|GT|AW)-[A-Za-z0-9-]{4,30}$/i.test(String(v ?? '').trim());
export const validGtmId = (v: unknown) => /^GTM-[A-Za-z0-9]{4,20}$/i.test(String(v ?? '').trim());

export const PIXEL_FIELDS = [
  { key: 'metaPixelId', label: 'Meta Pixel ID', example: '123456789012345', valid: validMetaPixelId },
  { key: 'tiktokPixelId', label: 'TikTok Pixel ID', example: 'CXXXXXXXXXXXXXXXXXXX', valid: validTikTokPixelId },
  { key: 'gaId', label: 'GA4 ID', example: 'G-XXXXXXXXXX', valid: validGaId },
  { key: 'gtmId', label: 'GTM ID', example: 'GTM-XXXXXXX', valid: validGtmId },
] as const;

/** Error message for a non-empty malformed ID, or '' when empty/valid. */
export function pixelIdError(key: string, value: unknown): string {
  const f = PIXEL_FIELDS.find(p => p.key === key);
  const v = String(value ?? '').trim();
  if (!f || !v || f.valid(v)) return '';
  return `Invalid ${f.label}. It should look like ${f.example}.`;
}

/** Only validated IDs leave the server for a storefront; secrets never do. */
export function publicPixelSettings(settings: any) {
  const s = settings && typeof settings === 'object' ? settings : {};
  const keep = (key: string) => {
    const v = String(s[key] ?? '').trim();
    return pixelIdError(key, v) || !v ? '' : v;
  };
  return {
    metaPixelId: keep('metaPixelId'), tiktokPixelId: keep('tiktokPixelId'),
    gaId: keep('gaId').toUpperCase(), gtmId: keep('gtmId').toUpperCase(),
    currency: s.currency || 'Rs',
  };
}

/**
 * Where a seller GTM container may load (dec30-next99). Unlike the fixed
 * Meta/TikTok/GA4 snippets, GTM is seller-controlled arbitrary JS: any
 * custom-HTML tag runs with full page access. On the platform origin
 * (/s/<slug> — the same host that holds merchant + platform-owner
 * session cookies, where middleware deliberately keeps a signed-in
 * seller/owner instead of canonicalising to the store's domain) that
 * tag could call /api/my-stores, dashboard exports or /api/owner/*
 * with the visitor's credentials: cross-tenant session abuse. So GTM
 * loads only on the store's OWN host, which serves clean paths
 * (custom domain / store subdomain — no platform session cookie
 * exists there), and never on checkout/account/recover (form fields)
 * on any host. Fail closed: empty/relative/unknown shapes, and
 * encoded, backslash, duplicate-slash or dot-segment spellings of
 * /s/... all refuse. Pure: the client loader passes usePathname().
 */
/** Normalised path segments, or null for empty/relative/undecodable
 *  shapes. Encoded, backslash, duplicate-slash, dot-segment and
 *  uppercase spellings collapse to the same segments, so no spelling
 *  of a sensitive route can dodge the gates below. */
function pathSegments(pathname: unknown): string[] | null {
  if (typeof pathname !== 'string' || !pathname.startsWith('/')) return null;
  let p = pathname;
  try { p = decodeURIComponent(p); } catch { return null; }
  const segs: string[] = [];
  for (const raw of p.replace(/\\/g, '/').split('/')) {
    const seg = raw.trim().toLowerCase();
    if (!seg || seg === '.') continue;
    if (seg === '..') { segs.pop(); continue; }
    segs.push(seg);
  }
  return segs;
}

const BEARER_SEGMENTS = new Set([
  'subscriptions', 'confirm-subscription', 'unsubscribe', 'recover',
  'discount', 'confirmation',
]);

export function gtmAllowedOnPath(pathname: unknown): boolean {
  const segs = pathSegments(pathname);
  if (!segs) return false;
  if (segs[0] === 's') return false; // platform-origin storefront
  // dec30-next104: bearer-token pages too — a seller tag on the store's
  // own host could read the manage/recovery/consent token or order
  // proof from location.search (or the RSC payload) and replay it.
  return !segs.some(s => s === 'checkout' || s === 'account' || BEARER_SEGMENTS.has(s));
}

/**
 * Bearer-token storefront pages (dec30-next104): emailed links carry a
 * secret in the URL — subscription manage (?token=), cart recovery /
 * unsubscribe / confirm-subscription (?t=), discount code (path), and
 * order confirmation (?order=&proof=, signed 30-day proof). The
 * storefront layout mounts the pixel loader on every page, and the
 * fixed Meta/TikTok/GA4 snippets send the FULL page URL (dl /
 * page_location) with their automatic PageView — so the token landed
 * in third-party logs, replayable by anyone with log access. next88
 * redacted our own telemetry and next99 gated GTM on the platform
 * origin; neither stopped fixed pixels here.
 */
export function bearerTokenPath(pathname: unknown): boolean {
  const segs = pathSegments(pathname);
  return !!segs && segs.some(s => BEARER_SEGMENTS.has(s));
}

/** May the fixed Meta/TikTok/GA4 snippets load/fire on this path?
 *  No on bearer-token pages — except confirmation, where Purchase
 *  tracking is the point; there the loader strips proof/token from
 *  the URL before any pixel script or event can read it (see
 *  stripSensitiveSearch). Fail closed on unknown shapes. A product
 *  literally slugged e.g. "subscriptions" loses pixels on that page:
 *  acceptable, the segment is the route name. */
export function pixelsAllowedOnPath(pathname: unknown): boolean {
  const segs = pathSegments(pathname);
  if (!segs) return false;
  return !segs.some(s => BEARER_SEGMENTS.has(s) && s !== 'confirmation');
}

const SENSITIVE_PARAMS = ['token', 't', 'proof'];
/** Remove bearer params from a query string, keeping commerce params
 *  (order, utm_*). Returns '' or a '?…' string. */
export function stripSensitiveSearch(search: unknown): string {
  const raw = typeof search === 'string' ? search.replace(/^\?/, '') : '';
  if (!raw) return '';
  const q = new URLSearchParams(raw);
  for (const k of SENSITIVE_PARAMS) q.delete(k);
  const out = q.toString();
  return out ? `?${out}` : '';
}

/** Pixels require ISO-4217; storefront currency is a display label ("Rs"). */
export function isoCurrency(c?: string | null): string {
  const s = String(c || '').trim();
  const map: Record<string, string> = {
    Rs: 'PKR', 'Rs.': 'PKR', PKR: 'PKR', $: 'USD', USD: 'USD', '€': 'EUR', EUR: 'EUR',
    '£': 'GBP', GBP: 'GBP', '₹': 'INR', INR: 'INR', AED: 'AED', 'د.إ': 'AED',
    SAR: 'SAR', BDT: 'BDT',
  };
  // dec30-next78: map['constructor'] is a function sent as pixel currency.
  return (Object.prototype.hasOwnProperty.call(map, s) ? map[s] : undefined)
    || (/^[A-Za-z]{3}$/.test(s) ? s.toUpperCase() : 'PKR');
}
