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

/** Pixels require ISO-4217; storefront currency is a display label ("Rs"). */
export function isoCurrency(c?: string | null): string {
  const s = String(c || '').trim();
  const map: Record<string, string> = {
    Rs: 'PKR', 'Rs.': 'PKR', PKR: 'PKR', $: 'USD', USD: 'USD', '€': 'EUR', EUR: 'EUR',
    '£': 'GBP', GBP: 'GBP', '₹': 'INR', INR: 'INR', AED: 'AED', 'د.إ': 'AED',
    SAR: 'SAR', BDT: 'BDT',
  };
  return map[s] || (/^[A-Za-z]{3}$/.test(s) ? s.toUpperCase() : 'PKR');
}
