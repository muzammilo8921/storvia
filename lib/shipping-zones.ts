// Agent 79 — Shipping zones & rates. Stored in Store.settings JSON as
// `shippingZones` (no schema change; normalizeStoreSettings preserves unknown
// keys, and the zones API merges instead of replacing the settings blob).
// A zone matches by city and/or country (case-insensitive; empty = matches
// all, "*" = rest-of-world catch-all). Each zone has rates: flat price,
// optional per-kg surcharge, optional free-over threshold, order-value
// window (min/max) and delivery estimate. No matching zone/rate falls back
// to the store's flat shippingFee + freeShippingOver, so existing stores
// keep working unchanged until zones are configured.
export type ShippingRate = {
  id: string; name: string; price: number; perKg: number;
  freeOver: number; minOrder: number; maxOrder: number; // 0 = no bound / off
  estimate: string; active: boolean;
};
export type ShippingZone = {
  id: string; name: string; cities: string[]; countries: string[];
  rates: ShippingRate[]; active: boolean;
};
export type ShippingQuote = {
  fee: number; free: boolean; zoneName: string | null; rateName: string | null;
  estimate: string; source: 'zone' | 'flat';
};
const num = (v: any, max = 1_000_000) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : 0 };
const str = (v: any, max: number) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const list = (v: any) => Array.isArray(v)
  ? [...new Set(v.map((x: any) => str(x, 100)).filter(Boolean))].slice(0, 100)
  : typeof v === 'string' ? [...new Set(v.split(',').map(s => s.trim()).filter(Boolean))].slice(0, 100) : [];
const uid = (v: any, fb: string) => /^[a-zA-Z0-9_-]{1,60}$/.test(String(v || '')) ? String(v) : fb;

export function normalizeRate(raw: any, i = 0): ShippingRate {
  const o = raw && typeof raw === 'object' ? raw : {};
  return {
    id: uid(o.id, `rate-${i + 1}`), name: str(o.name, 80) || 'Standard',
    price: num(o.price), perKg: num(o.perKg, 100_000), freeOver: num(o.freeOver, 100_000_000),
    minOrder: num(o.minOrder, 100_000_000), maxOrder: num(o.maxOrder, 100_000_000),
    estimate: str(o.estimate, 80), active: o.active !== false,
  };
}
export function normalizeZone(raw: any, i = 0): ShippingZone {
  const o = raw && typeof raw === 'object' ? raw : {};
  return {
    id: uid(o.id, `zone-${i + 1}`), name: str(o.name, 80) || `Zone ${i + 1}`,
    cities: list(o.cities), countries: list(o.countries),
    rates: (Array.isArray(o.rates) ? o.rates : []).slice(0, 20).map(normalizeRate),
    active: o.active !== false,
  };
}
export function normalizeZones(raw: unknown): ShippingZone[] {
  return (Array.isArray(raw) ? raw : []).slice(0, 30).map(normalizeZone);
}
export function validateZones(zones: ShippingZone[]): string | null {
  const names = new Set<string>();
  for (const z of zones) {
    const k = z.name.toLowerCase();
    if (names.has(k)) return `Duplicate zone name "${z.name}".`;
    names.add(k);
    if (z.active && !z.rates.some(r => r.active)) return `Zone "${z.name}" needs at least one active rate.`;
    for (const r of z.rates)
      if (r.maxOrder > 0 && r.minOrder > r.maxOrder)
        return `Rate "${r.name}" in "${z.name}": minimum order is above maximum order.`;
  }
  return null;
}
const norm = (s: string) => s.trim().toLowerCase();
/** Specificity: city match (2) beats country match (1) beats catch-all (0); -1 = no match. */
export function zoneScore(z: ShippingZone, city: string, country: string): number {
  if (!z.active) return -1;
  const c = norm(city || ''), co = norm(country || '');
  const cities = z.cities.map(norm), countries = z.countries.map(norm);
  const cityHit = cities.length > 0 && c !== '' && cities.includes(c);
  const countryHit = countries.length > 0 && co !== '' && countries.includes(co);
  if (cities.length && !cityHit) return -1;
  if (countries.length && !countries.includes('*') && !countryHit) return -1;
  return (cityHit ? 2 : 0) + (countryHit ? 1 : 0);
}
export function matchZone(zones: ShippingZone[], city: string, country: string): ShippingZone | null {
  let best: ShippingZone | null = null, bestScore = -1;
  for (const z of zones) { const s = zoneScore(z, city, country); if (s > bestScore) { best = z; bestScore = s } }
  return best;
}
/**
 * Quote shipping. `settings` is the parsed Store.settings blob (needs
 * shippingFee / freeShippingOver / shippingZones / deliveryEstimate).
 * Cheapest applicable rate in the best-matching zone wins; a rate's
 * freeOver (or the store-wide threshold) makes it free.
 */
export function quoteShipping(settings: any, opts: { city?: string; country?: string; subtotal: number; weightKg?: number }): ShippingQuote {
  const s = settings && typeof settings === 'object' ? settings : {};
  const subtotal = Math.max(0, Number(opts.subtotal) || 0);
  const weight = Math.max(0, Number(opts.weightKg) || 0);
  const storeFreeOver = num(s.freeShippingOver, 100_000_000);
  const zone = matchZone(normalizeZones(s.shippingZones), opts.city || '', opts.country || s.country || '');
  if (zone) {
    const applicable = zone.rates.filter(r => r.active
      && (r.minOrder === 0 || subtotal >= r.minOrder)
      && (r.maxOrder === 0 || subtotal <= r.maxOrder));
    if (applicable.length) {
      const priced = applicable.map(r => {
        const free = (r.freeOver > 0 && subtotal >= r.freeOver) || (storeFreeOver > 0 && subtotal >= storeFreeOver);
        return { r, fee: free ? 0 : Math.round((r.price + r.perKg * weight) * 100) / 100, free };
      }).sort((a, b) => a.fee - b.fee);
      const { r, fee, free } = priced[0];
      return { fee, free, zoneName: zone.name, rateName: r.name, estimate: r.estimate || str(s.deliveryEstimate, 120), source: 'zone' };
    }
  }
  const free = storeFreeOver > 0 && subtotal >= storeFreeOver;
  return { fee: free ? 0 : num(s.shippingFee), free, zoneName: null, rateName: null, estimate: str(s.deliveryEstimate, 120), source: 'flat' };
}
/** Sensible Pakistan-first starter zones a merchant can edit. */
export function starterZones(): ShippingZone[] {
  return normalizeZones([
    { id: 'same-city', name: 'Same city', cities: [], countries: ['Pakistan'], rates: [{ id: 'local', name: 'Local delivery', price: 150, freeOver: 5000, estimate: '1-2 business days' }] },
    { id: 'nationwide', name: 'Nationwide', cities: [], countries: ['Pakistan'], rates: [{ id: 'standard', name: 'Standard', price: 250, freeOver: 5000, estimate: '2-4 business days' }, { id: 'express', name: 'Express', price: 450, estimate: '1-2 business days' }] },
    { id: 'international', name: 'International', cities: [], countries: ['*'], rates: [{ id: 'intl', name: 'International', price: 2500, perKg: 800, estimate: '7-14 business days' }] },
  ]);
}
