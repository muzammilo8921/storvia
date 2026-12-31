/**
 * dec30-next96: chuna hua variant (size/rang) URL mein hi nahi tha.
 * Shopper Size L chun kar WhatsApp par link bhejta, reload karta ya
 * call ke baad wapas aata to page chupke se default Size M par khul
 * jata — ghalat size/qeemat order ho sakti thi, share wala banda bhi
 * doosra option dekhta tha. Ab product page par ?variant=<id>
 * replaceState se sync rehta hai (Back har size tap par nahi rukta),
 * default option par param saaf ho jata hai (canonical link), aur
 * quick-view (shop/catalog) page ka URL kabhi nahi badalta.
 */
const seg = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };

/** Sirf isi product ke apne page par true — quick-view/related card par nahi. */
export function onProductPage(slug: string, product: any): boolean {
  if (typeof window === 'undefined' || !product) return false;
  const parts = window.location.pathname.split('/').filter(Boolean).map(seg);
  const key = parts[parts.length - 1] || '';
  const isProductPath =
    (parts.length === 4 && parts[0] === 's' && parts[1] === String(slug || '') && parts[2] === 'product') ||
    (parts.length === 2 && parts[0] === 'product');
  if (!isProductPath) return false;
  const keys = [product.slug, product.id].filter((x: any) => typeof x === 'string' && x);
  return keys.includes(key);
}

export function variantFromUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (new URLSearchParams(window.location.search).get('variant') || '').slice(0, 200);
  } catch { return ''; }
}

/** Chuna variant URL mein likho; default ho to param hata do. Hash/baaki params mehfooz. */
export function syncVariantUrl(slug: string, product: any, variantId: string, defaultId: string) {
  if (!onProductPage(slug, product)) return;
  try {
    const u = new URL(window.location.href);
    if (variantId && variantId !== defaultId) u.searchParams.set('variant', variantId);
    else u.searchParams.delete('variant');
    const next = u.pathname + (u.searchParams.toString() ? `?${u.searchParams.toString()}` : '') + u.hash;
    if (next !== window.location.pathname + window.location.search + window.location.hash)
      window.history.replaceState(null, '', next);
  } catch { /* URL sync fail ho to khareedari nahi rukni chahiye */ }
}
