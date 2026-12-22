// TikTok Pixel helpers (feature 068). Pure functions, safe on server + client.
// Merchant connects by pasting their TikTok Pixel ID in Dashboard -> Settings
// -> "Pixels & analytics" (settings.tiktokPixelId, validated on save by
// lib/store-settings.ts). The base loader lives in components/pixels.tsx
// (PixelScripts); this module + components/tiktok-pixel.tsx add the funnel
// events TikTok Ads optimises on: AddToCart, InitiateCheckout, SPA pageviews.

/** TikTok pixel IDs are ~20 alphanumerics (usually starting with "C").
 *  Accept 10-30 alphanumerics so a valid ID is never rejected, reject the
 *  rest so nothing injectable ever reaches the inline loader script. */
export const validTikTokPixelId = (v?: string | null): boolean =>
  /^[A-Za-z0-9]{10,30}$/.test(String(v || '').trim());

const ISO: Record<string, string> = {
  Rs: 'PKR', PKR: 'PKR', $: 'USD', USD: 'USD', '€': 'EUR', EUR: 'EUR',
  '£': 'GBP', GBP: 'GBP', AED: 'AED', SAR: 'SAR', INR: 'INR', BDT: 'BDT',
};
/** TikTok requires an ISO-4217 code; store settings may hold "Rs"/"$"/"€". */
export const isoCurrency = (c?: string | null): string =>
  ISO[String(c || '').trim()] || (/^[A-Za-z]{3}$/.test(String(c || '').trim())
    ? String(c).trim().toUpperCase() : 'PKR');

export type TikTokContent = {
  content_id: string; content_type: 'product'; content_name?: string;
  quantity: number; price: number;
};
export type CartLine = { productId: string; variantId?: string; title?: string; price: number; quantity: number };

export const toContents = (lines: CartLine[]): TikTokContent[] =>
  lines.filter(l => l && l.productId && Number.isFinite(l.price)).map(l => ({
    content_id: String(l.variantId || l.productId),
    content_type: 'product' as const,
    ...(l.title ? { content_name: String(l.title).slice(0, 200) } : {}),
    quantity: Math.min(99, Math.max(1, Math.floor(Number(l.quantity) || 1))),
    price: Math.round(Number(l.price) * 100) / 100,
  }));

export const cartValue = (lines: CartLine[]): number =>
  Math.round(lines.reduce((a, l) => a + (Number(l.price) || 0) * (Number(l.quantity) || 0), 0) * 100) / 100;

/** Lines whose quantity grew vs the previous cart snapshot = an AddToCart.
 *  Quantity decreases / removals / price revalidation return []. */
export function addedLines(prev: CartLine[], next: CartLine[]): CartLine[] {
  const before = new Map(prev.map(l => [`${l.productId}:${l.variantId || ''}`, Number(l.quantity) || 0]));
  const out: CartLine[] = [];
  for (const l of next) {
    const was = before.get(`${l.productId}:${l.variantId || ''}`) || 0;
    const delta = (Number(l.quantity) || 0) - was;
    if (delta > 0) out.push({ ...l, quantity: delta });
  }
  return out;
}

/** Stable fingerprint so InitiateCheckout fires once per distinct cart. */
export const cartFingerprint = (lines: CartLine[]): string =>
  lines.map(l => `${l.productId}:${l.variantId || ''}x${l.quantity}@${l.price}`).sort().join('|');
