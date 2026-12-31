// Shipping zones, rates, pickup & local delivery (parity 10).
// Stored in Store.settings JSON: `shippingZones`, `pickupLocations`,
// `shippingUncovered` ('flat'|'block'), `shippingHidePaidWhenFree`.
// No plan gating — every shipping feature is free on all plans.
//
// A zone matches by postal code > city > province > country > catch-all
// ("*" country). Each zone has rates the CUSTOMER chooses between at
// checkout (Standard vs Express): flat price + per-kg + per-item, optional
// weight window (weight tiers = several rates with min/max kg), order-value
// window, free-over threshold (measured on the discounted subtotal), kind
// 'ship' | 'local' (local delivery), estimate + info text.
// Pickup locations are store-level and offered regardless of zone.
// No matching zone/rate falls back to the flat shippingFee + freeShippingOver
// unless the seller set uncovered='block' ("we don't deliver there").
// Server always re-prices the chosen option id — client fees are ignored.
import {canonicalCountryCode} from './countries';
import {parseStrictNumber,badNumericValue,isOffValue} from './validation';
import {canonicalPlaceKey,canonicalPostalKey} from './place-identity'; // dec30-next90
export type ShippingRateKind = 'ship' | 'local';
export type ShippingRate = {
  id: string; name: string; kind: ShippingRateKind;
  price: number; perKg: number; perItem: number;
  freeOver: number; minOrder: number; maxOrder: number; // 0 = no bound / off
  minWeightKg: number; maxWeightKg: number; // 0 = no bound (weight tiers)
  estimate: string; info: string; active: boolean;
};
export type ShippingZone = {
  id: string; name: string; cities: string[]; provinces: string[];
  postals: string[]; countries: string[];
  rates: ShippingRate[]; active: boolean;
};
export type PickupLocation = {
  id: string; name: string; address: string; instructions: string;
  processingTime: string; fee: number; freeOver: number; active: boolean;
};
export type ShippingOption = {
  /** Stable id the client sends back; server re-prices by id. */
  id: string; kind: 'ship' | 'local' | 'pickup';
  fee: number; free: boolean;
  zoneName: string | null; rateName: string | null;
  estimate: string; info: string;
  /** Effective free-over threshold for this option (0 = none), base currency. */
  freeOver: number;
  source: 'zone' | 'flat' | 'pickup' | 'market' | 'none';
  pickupLocation?: string;
};
export type ShippingQuote = {
  fee: number; free: boolean; zoneName: string | null; rateName: string | null;
  estimate: string; source: 'zone' | 'flat';
};
export type QuoteOpts = {
  city?: string; province?: string; postalCode?: string; country?: string;
  subtotal: number; weightKg?: number; itemCount?: number;
  /** false = nothing in the cart needs shipping (digital-only): fee 0. */
  requiresShipping?: boolean;
  /** Extra free-over threshold (e.g. market free-over, base currency). */
  freeOverOverride?: number;
};
// Strict (next51): price:[] was a free active rate, freeOver:[1] free
// over Rs 1, maxOrder:[] unbounded — arrays passed the NaN guard.
const num = (v: any, max = 1_000_000) => { const n = parseStrictNumber(v); return n !== null ? Math.min(max, Math.max(0, n)) : 0 };
const str = (v: any, max: number) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const list = (v: any) => Array.isArray(v)
  ? [...new Set(v.map((x: any) => str(x, 100)).filter(Boolean))].slice(0, 100)
  : typeof v === 'string' ? [...new Set(v.split(',').map(s => s.trim()).filter(Boolean))].slice(0, 100) : [];
const uid = (v: any, fb: string) => /^[a-zA-Z0-9_-]{1,60}$/.test(String(v || '')) ? String(v) : fb;
const round2 = (n: number) => Math.round(n * 100) / 100;
// Wrong-type stored values must not widen: active:"false" is OFF (absent
// stays legacy-on), and a present-but-non-numeric money/bound field makes
// the rate/pickup unusable instead of pricing it at 0 / unbounded.
const isOff = isOffValue; // " FALSE "/"off" no longer resurrect a rate/zone/pickup
const badNum = badNumericValue;
const plainObj = (v: any) => !!v && typeof v === 'object' && !Array.isArray(v);

export function normalizeRate(raw: any, i = 0): ShippingRate {
  // Corrupt entry ("x"/[]/null in the rates array) read as an active
  // Rs 0 "Standard" rate = free shipping in that zone. Inactive instead.
  const o = plainObj(raw) ? raw : {};
  const corrupt = !plainObj(raw)
    || ['price','perKg','perItem','freeOver','minOrder','maxOrder','minWeightKg','maxWeightKg'].some(k => badNum(o[k]));
  return {
    id: uid(o.id, `rate-${i + 1}`), name: str(o.name, 80) || 'Standard',
    kind: o.kind === 'local' ? 'local' : 'ship',
    price: num(o.price), perKg: num(o.perKg, 100_000), perItem: num(o.perItem, 100_000),
    freeOver: num(o.freeOver, 100_000_000),
    minOrder: num(o.minOrder, 100_000_000), maxOrder: num(o.maxOrder, 100_000_000),
    minWeightKg: num(o.minWeightKg, 1000), maxWeightKg: num(o.maxWeightKg, 1000),
    estimate: str(o.estimate, 80), info: str(o.info, 300), active: !corrupt && !isOff(o.active),
  };
}
export function normalizeZone(raw: any, i = 0): ShippingZone {
  // Corrupt entry read as an active zone with no geography = matches
  // every address, then flat fallback bypassed uncovered='block'.
  // Wrong-type geography/rates likewise widen (geo dropped / no rates).
  const o = plainObj(raw) ? raw : {};
  const corrupt = !plainObj(raw)
    || (o.rates !== undefined && !Array.isArray(o.rates))
    || ['cities','provinces','postals','countries'].some(k =>
      o[k] !== undefined && !Array.isArray(o[k]) && typeof o[k] !== 'string');
  return {
    id: uid(o.id, `zone-${i + 1}`), name: str(o.name, 80) || `Zone ${i + 1}`,
    cities: list(o.cities), provinces: list(o.provinces),
    postals: list(o.postals),
    // Country name/alias -> ISO canonical (legacy zones stored "Pakistan").
    // Unknown tokens are KEPT, not dropped: dropping the only country would
    // turn the zone into match-everywhere. Kept unknowns never match a
    // canonical destination and validateZones rejects them on save.
    countries: [...new Set(list(o.countries).map(c=>c==='*'?'*':(canonicalCountryCode(c)||c)))],
    rates: (Array.isArray(o.rates) ? o.rates : []).slice(0, 20).map(normalizeRate),
    active: !corrupt && !isOff(o.active),
  };
}
export function normalizeZones(raw: unknown): ShippingZone[] {
  return (Array.isArray(raw) ? raw : []).slice(0, 30).map(normalizeZone);
}
export function normalizePickupLocations(raw: unknown): PickupLocation[] {
  return (Array.isArray(raw) ? raw : []).slice(0, 20).map((r: any, i: number) => {
    // Corrupt entry read as active free "Store pickup" with no address.
    const o = plainObj(r) ? r : {};
    const corrupt = !plainObj(r) || badNum(o.fee) || badNum(o.freeOver);
    return {
      id: uid(o.id, `pickup-${i + 1}`), name: str(o.name, 80) || 'Store pickup',
      address: str(o.address, 300), instructions: str(o.instructions, 500),
      processingTime: str(o.processingTime, 80),
      fee: num(o.fee), freeOver: num(o.freeOver, 100_000_000), active: !corrupt && !isOff(o.active),
    };
  });
}
export function validateZones(zones: ShippingZone[], pickup: PickupLocation[] = []): string | null {
  const names = new Set<string>(); const zoneIds = new Set<string>();
  for (const z of zones) {
    const k = z.name.toLowerCase();
    if (names.has(k)) return `Duplicate zone name "${z.name}".`;
    names.add(k);
    // Option ids are zone:<zoneId>:<rateId>; a duplicate zone id makes two
    // zones share option ids, so checkout re-prices the first match.
    if (zoneIds.has(z.id)) return `Duplicate zone "${z.name}" — delete one and add it again.`;
    zoneIds.add(z.id);
    // An active zone with no geography matches every address on earth.
    if (z.active && !z.cities.length && !z.provinces.length && !z.postals.length && !z.countries.length)
      return `Zone "${z.name}" needs at least one city, province, postal code or country (use * country for everywhere).`;
    if (z.active && !z.rates.some(r => r.active)) return `Zone "${z.name}" needs at least one active rate.`;
    for (const c of z.countries)
      if (c !== '*' && !canonicalCountryCode(c))
        return `Zone "${z.name}": unknown country "${c}" — use a country name or ISO code (e.g. Pakistan or PK), or * for everywhere.`;
    const rateIds = new Set<string>();
    for (const r of z.rates) {
      if (rateIds.has(r.id)) return `Duplicate rate in "${z.name}" — delete one and add it again.`;
      rateIds.add(r.id);
      if (r.maxOrder > 0 && r.minOrder > r.maxOrder)
        return `Rate "${r.name}" in "${z.name}": minimum order is above maximum order.`;
      if (r.maxWeightKg > 0 && r.minWeightKg > r.maxWeightKg)
        return `Rate "${r.name}" in "${z.name}": minimum weight is above maximum weight.`;
    }
  }
  const pNames = new Set<string>(); const pIds = new Set<string>();
  for (const p of pickup) {
    const k = p.name.toLowerCase();
    if (pNames.has(k)) return `Duplicate pickup location "${p.name}".`;
    pNames.add(k);
    if (pIds.has(p.id)) return `Duplicate pickup location "${p.name}" — delete one and add it again.`;
    pIds.add(p.id);
    if (p.active && !p.address) return `Pickup location "${p.name}" needs an address.`;
  }
  return null;
}
const norm = (s: string) => s.trim().toLowerCase();
/** Postal match: exact, or prefix wildcard "SW1*" / "54*".
 *  dec30-next90: canonical postal identity both sides — Urdu-digit,
 *  hyphen/dot and invisible-char spellings of the same code matched
 *  nothing and fell to the cheaper catch-all zone. */
export function postalMatches(patterns: string[], postal: string): boolean {
  const p = canonicalPostalKey(postal || '');
  if (!p) return false;
  return patterns.some(raw => {
    const pat = canonicalPostalKey(raw);
    return pat.endsWith('*') ? p.startsWith(pat.slice(0, -1)) : !!pat && p === pat;
  });
}
/** Specificity: postal 8 > city 4 > province 2 > country 1 > catch-all 0; -1 = no match.
 *  A zone listing a dimension the address doesn't satisfy never matches. */
export function zoneScore(z: ShippingZone, dest: { city?: string; province?: string; postalCode?: string; country?: string }): number {
  if (!z.active) return -1;
  // No geography at all never matches (validateZones forbids saving it;
  // a legacy/corrupt row must not become match-everywhere — use '*').
  if (!z.cities.length && !z.provinces.length && !z.postals.length && !z.countries.length) return -1;
  // dec30-next90: canonical place identity — "Lahore." / zero-width /
  // "Lahore, Punjab" / diacritic spellings are the seller's Lahore zone,
  // not a cheaper catch-all. Empty canonical key matches nothing.
  const city = canonicalPlaceKey(dest.city || ''), province = canonicalPlaceKey(dest.province || '');
  // Destination name/alias/ISO all canonicalize; unknown/empty = null and
  // can only match a '*' catch-all, never a country zone (fail closed).
  const country = canonicalCountryCode(dest.country || '');
  const postalHit = z.postals.length > 0 && postalMatches(z.postals, dest.postalCode || '');
  const cityHit = z.cities.length > 0 && city !== '' && z.cities.map(canonicalPlaceKey).includes(city);
  const provinceHit = z.provinces.length > 0 && province !== '' && z.provinces.map(canonicalPlaceKey).includes(province);
  const countries = z.countries.map(c => c === '*' ? '*' : (canonicalCountryCode(c) || norm(c)));
  const countryHit = countries.length > 0 && !!country && countries.includes(country);
  if (z.postals.length && !postalHit) return -1;
  if (z.cities.length && !cityHit) return -1;
  if (z.provinces.length && !provinceHit) return -1;
  if (countries.length && !countries.includes('*') && !countryHit) return -1;
  return (postalHit ? 8 : 0) + (cityHit ? 4 : 0) + (provinceHit ? 2 : 0) + (countryHit ? 1 : 0);
}
export function matchZone(zones: ShippingZone[], city: string, country: string,
  extra: { province?: string; postalCode?: string } = {}): ShippingZone | null {
  let best: ShippingZone | null = null, bestScore = -1;
  for (const z of zones) {
    const s = zoneScore(z, { city, country, ...extra });
    if (s > bestScore) { best = z; bestScore = s }
  }
  return best;
}
/** Lowest positive threshold wins; 0 = off. */
const effectiveFreeOver = (...vals: number[]) => {
  const on = vals.filter(v => v > 0);
  return on.length ? Math.min(...on) : 0;
};
/**
 * All shipping options the customer can choose, cheapest first, pickup last.
 * Amounts are base currency; callers convert for markets. `settings` is the
 * parsed Store.settings blob. Empty array = we don't deliver there
 * (uncovered='block' and no pickup) — checkout must block, never charge flat.
 */
export function quoteOptions(settings: any, opts: QuoteOpts): ShippingOption[] {
  const s = settings && typeof settings === 'object' ? settings : {};
  if (opts.requiresShipping === false)
    return [{ id: 'none', kind: 'ship', fee: 0, free: true, zoneName: null, rateName: null, estimate: '', info: '', freeOver: 0, source: 'none' }];
  const subtotal = Math.max(0, parseStrictNumber(opts.subtotal) || 0);
  const weight = Math.max(0, parseStrictNumber(opts.weightKg) || 0);
  const items = Math.max(0, Math.floor(parseStrictNumber(opts.itemCount) || 0));
  // freeShippingOver:true coerced to a Rs 1 free-shipping threshold.
  const storeFreeOver = effectiveFreeOver(badNum(s.freeShippingOver) ? 0 : num(s.freeShippingOver, 100_000_000),
    typeof opts.freeOverOverride === 'boolean' ? 0 : num(opts.freeOverOverride, 100_000_000));
  const zones = normalizeZones(s.shippingZones);
  const zone = matchZone(zones, opts.city || '', opts.country || s.country || '',
    { province: opts.province, postalCode: opts.postalCode });
  const out: ShippingOption[] = [];
  if (zone) {
    for (const r of zone.rates) {
      if (!r.active) continue;
      if (r.minOrder > 0 && subtotal < r.minOrder) continue;
      if (r.maxOrder > 0 && subtotal > r.maxOrder) continue;
      if (r.minWeightKg > 0 && weight < r.minWeightKg) continue;
      if (r.maxWeightKg > 0 && weight > r.maxWeightKg) continue;
      // Per-rate free-over only here; the store-wide threshold is applied
      // below to the cheapest delivery rate, so "free over Rs 5,000" never
      // silently makes Express free too.
      const freeOver = effectiveFreeOver(r.freeOver);
      const free = freeOver > 0 && subtotal >= freeOver;
      out.push({
        id: `zone:${zone.id}:${r.id}`, kind: r.kind,
        fee: free ? 0 : round2(r.price + r.perKg * weight + r.perItem * items),
        free, zoneName: zone.name, rateName: r.name,
        estimate: r.estimate || str(s.deliveryEstimate, 120), info: r.info,
        freeOver, source: 'zone',
      });
    }
  }
  // Present-but-corrupt shippingZones (non-array) or an invalid
  // shippingUncovered value must not fall back to flat delivery
  // everywhere; absent keys keep the legacy flat behaviour. An invalid
  // flat fee likewise blocks instead of shipping free.
  const zonesCorrupt = s.shippingZones !== undefined && !Array.isArray(s.shippingZones);
  // dec30-next83: canonical ' FLAT ' spelling blocked delivery outright.
  const uncovered = s.shippingUncovered === undefined || s.shippingUncovered === ''
    || (typeof s.shippingUncovered === 'string'
      && s.shippingUncovered.trim().toLowerCase() === 'flat') ? 'flat' : 'block';
  if (!out.length && !zonesCorrupt && uncovered !== 'block' && !badNum(s.shippingFee)) {
    const free = storeFreeOver > 0 && subtotal >= storeFreeOver;
    out.push({
      id: 'flat', kind: 'ship', fee: free ? 0 : num(s.shippingFee), free,
      zoneName: null, rateName: null, estimate: str(s.deliveryEstimate, 120),
      info: '', freeOver: storeFreeOver, source: 'flat',
    });
  }
  out.sort((a, b) => a.fee - b.fee);
  if (out.length && storeFreeOver > 0) {
    // Store/market free-over promise: cheapest delivery option goes free,
    // and carries the threshold for the free-shipping bar.
    out[0].freeOver = effectiveFreeOver(out[0].freeOver, storeFreeOver);
    if (subtotal >= storeFreeOver) { out[0].fee = 0; out[0].free = true; }
    out.sort((a, b) => a.fee - b.fee);
  }
  // dec30-next83: 'off'/'no'/' FALSE ' resurrected hide-paid (paid
  // express options vanished when a free rate existed).
  const hidePaid = !isOff(s.shippingHidePaidWhenFree);
  const delivery = hidePaid && out.some(o => o.free && o.fee === 0)
    ? out.filter(o => o.fee === 0) : out;
  for (const p of normalizePickupLocations(s.pickupLocations)) {
    if (!p.active) continue;
    const freeOver = effectiveFreeOver(p.freeOver);
    const free = p.fee === 0 || (freeOver > 0 && subtotal >= freeOver);
    delivery.push({
      id: `pickup:${p.id}`, kind: 'pickup', fee: free ? 0 : round2(p.fee), free,
      zoneName: null, rateName: p.name,
      estimate: p.processingTime, info: [p.address, p.instructions].filter(Boolean).join(' — '),
      freeOver, source: 'pickup', pickupLocation: p.name,
    });
  }
  return delivery;
}
/** Pick the customer's chosen option by id; unknown/inapplicable id = null
 *  (server rejects — a forged cheaper rate never prices). No id = cheapest
 *  delivery option (legacy clients), never pickup by accident. */
export function pickOption(options: ShippingOption[], id?: string | null): ShippingOption | null {
  if (id) return options.find(o => o.id === id) || null;
  return options.find(o => o.kind !== 'pickup') || options[0] || null;
}
/** Back-compat single quote = cheapest delivery option. */
export function quoteShipping(settings: any, opts: QuoteOpts): ShippingQuote {
  const opt = pickOption(quoteOptions(settings, opts));
  if (!opt) return { fee: 0, free: false, zoneName: null, rateName: null, estimate: '', source: 'flat' };
  return {
    fee: opt.fee, free: opt.free, zoneName: opt.zoneName, rateName: opt.rateName,
    estimate: opt.estimate, source: opt.source === 'zone' ? 'zone' : 'flat',
  };
}
/** Sensible Pakistan-first starter zones. Same-city ships inactive until the
 *  seller adds their city (it would otherwise match all Pakistan). */
export function starterZones(): ShippingZone[] {
  return normalizeZones([
    { id: 'same-city', name: 'Same city', cities: [], countries: ['PK'], active: false, rates: [{ id: 'local', name: 'Local delivery', kind: 'local', price: 150, freeOver: 5000, estimate: '1-2 business days' }] },
    { id: 'nationwide', name: 'Nationwide', cities: [], countries: ['PK'], rates: [{ id: 'standard', name: 'Standard', price: 250, freeOver: 5000, estimate: '2-4 business days' }, { id: 'express', name: 'Express', price: 450, estimate: '1-2 business days' }] },
    { id: 'international', name: 'International', cities: [], countries: ['*'], rates: [{ id: 'intl', name: 'International', price: 2500, perKg: 800, estimate: '7-14 business days' }] },
  ]);
}
