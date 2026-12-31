import {isNonPublicHost} from './url-guard'; // dec29-next64: private/link-local hosts too, not loopback only
import {isOffValue} from './validation'; // next52: active:" FALSE "/"off" resurrected disabled variants (exact false/'false'/0 only) // shared loopback set incl. mapped IPv6 ::ffff:7f00:1 (inline sets missed it)
// Product options / swatches / media — FEATURE-PARITY §01 B1/B2/B23/B24,
// C1/C2/C3/C5/C8. Pure/client-safe (no prisma): dashboard editor, API routes
// and storefront share the same normalisation so stored JSON is always sane.
//
// Storage (additive, codebase JSON-string style — no new tables):
//   Product.options: [{name, values:[{value, color?, image?}]}]  (max 3 axes)
//   Product.media:   [{kind:'image'|'external', url, alt, variantTitle?}]
//                    ordered; first image is featured and mirrored to
//                    Product.image for cards/OG/JSON-LD back-compat.
//   Variant.optionValues: {"Size":"M","Colour":"Red"}; Variant.title stays
//                    the derived "M / Red" so orders/cart/search are unchanged.
// Legacy products (options='[]') derive axes from "A / B" variant titles at
// read time, so existing stores get a grouped picker with no migration.

export const MAX_OPTIONS = 3;
export const MAX_OPTION_VALUES = 50;
export const MAX_MEDIA = 50;

export type OptionValue = { value: string; color?: string; image?: string };
export type ProductOption = { name: string; values: OptionValue[] };
export type ProductMedia = {
  kind: 'image' | 'external';
  url: string;
  alt: string;
  variantTitle?: string;
};
export type VariantOptionLike = {
  id?: string; title: string; price: number; stock: number;
  sku?: string; barcode?: string; weightKg?: number; optionValues?: string | Record<string, string>;
  compareAt?: number | null; image?: string;
  trackStock?: boolean; backorder?: string; requiresShipping?: boolean;
  active?: boolean; isDefault?: boolean; position?: number;
};

const str = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
const isHex = (v: string) => /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(v);
/** Same allowlist spirit as product images: http(s) or same-origin upload. */
export const isSafeMediaUrl = (v: string) => {
  // Was a regex trio whose bare-path arm also matched '//evil.com/x'
  // (protocol-relative) and '/\\evil.com', and whose http(s) arm took
  // loopback/userinfo hosts — media bypassed isValidProductImageUrl and
  // the featured media URL is mirrored into Product.image. Parse instead:
  // internal path (not // or /\), or public http(s) without userinfo.
  if (!v || v.length > 2000 || /[\s<>"'\\\u0000-\u001f]/.test(v)) return false;
  if (v.startsWith('/')) return !v.startsWith('//');
  try {
    const u = new URL(v);
    const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
    const local = isNonPublicHost(h);
    return (u.protocol === 'https:' || u.protocol === 'http:') && !!h && !local && !u.username && !u.password;
  } catch { return false; }
};

function parseJson(v: unknown): unknown {
  if (Array.isArray(v) || (v && typeof v === 'object')) return v;
  try { return JSON.parse(String(v ?? '')); } catch { return null; }
}

/** Normalise seller-supplied options: ≤3 axes, deduped names/values,
 *  swatch colour must be hex, swatch image must be a safe URL. */
export function parseOptions(v: unknown): ProductOption[] {
  const raw = parseJson(v);
  if (!Array.isArray(raw)) return [];
  const out: ProductOption[] = []; const seenNames = new Set<string>();
  for (const axis of raw) {
    if (out.length >= MAX_OPTIONS) break;
    const name = str((axis as any)?.name, 50);
    if (!name || seenNames.has(name.toLowerCase())) continue;
    const rawValues = Array.isArray((axis as any)?.values) ? (axis as any).values : [];
    const values: OptionValue[] = []; const seen = new Set<string>();
    for (const rv of rawValues) {
      if (values.length >= MAX_OPTION_VALUES) break;
      const value = str(typeof rv === 'string' ? rv : rv?.value, 100);
      if (!value || seen.has(value.toLowerCase())) continue;
      seen.add(value.toLowerCase());
      const color = str((rv as any)?.color, 7);
      const image = str((rv as any)?.image, 1000);
      values.push({
        value,
        ...(isHex(color) ? { color } : {}),
        ...(image && isSafeMediaUrl(image) ? { image } : {}),
      });
    }
    if (values.length) { seenNames.add(name.toLowerCase()); out.push({ name, values }); }
  }
  return out;
}
export const normalizeOptions = (v: unknown): string => JSON.stringify(parseOptions(v));

/** YouTube/Vimeo only (C8). Returns provider+id, or null. */
export function parseExternalVideo(url: string): { provider: 'youtube' | 'vimeo'; id: string } | null {
  const u = str(url, 1000);
  const yt = u.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,20})/);
  if (yt) return { provider: 'youtube', id: yt[1] };
  const vm = u.match(/vimeo\.com\/(?:video\/)?(\d{5,15})/);
  if (vm) return { provider: 'vimeo', id: vm[1] };
  return null;
}
export const externalEmbedUrl = (url: string): string | null => {
  const v = parseExternalVideo(url);
  if (!v) return null;
  return v.provider === 'youtube'
    ? `https://www.youtube-nocookie.com/embed/${v.id}?rel=0`
    : `https://player.vimeo.com/video/${v.id}`;
};
export const externalThumbUrl = (url: string): string | null => {
  const v = parseExternalVideo(url);
  return v?.provider === 'youtube' ? `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg` : null;
};

/** Normalise media: ≤50, images need a safe URL, external must be a
 *  YouTube/Vimeo link, alt capped (empty = decorative, C3). */
export function parseMedia(v: unknown): ProductMedia[] {
  const raw = parseJson(v);
  if (!Array.isArray(raw)) return [];
  const out: ProductMedia[] = []; const seen = new Set<string>();
  for (const m of raw) {
    if (out.length >= MAX_MEDIA) break;
    const url = str((m as any)?.url, 1000);
    if (!url || seen.has(url)) continue;
    const kind = (m as any)?.kind === 'external' || parseExternalVideo(url) ? 'external' : 'image';
    if (kind === 'external' && !parseExternalVideo(url)) continue;
    if (kind === 'image' && !isSafeMediaUrl(url)) continue;
    seen.add(url);
    const variantTitle = str((m as any)?.variantTitle, 100);
    out.push({ kind, url, alt: str((m as any)?.alt, 200), ...(variantTitle ? { variantTitle } : {}) });
  }
  return out;
}
export const normalizeMedia = (v: unknown): string => JSON.stringify(parseMedia(v));

/** Gallery list for a product: stored media, else the legacy single image. */
export function mediaForProduct(p: { media?: unknown; image?: string | null; title?: string }): ProductMedia[] {
  const media = parseMedia(p.media);
  if (media.length) return media;
  return p.image ? [{ kind: 'image', url: p.image, alt: p.title || '' }] : [];
}
/** Featured image = first image media, else legacy Product.image. */
export const featuredImage = (p: { media?: unknown; image?: string | null }): string =>
  parseMedia(p.media).find((m) => m.kind === 'image')?.url || p.image || '';

export function parseOptionValues(v: unknown): Record<string, string> {
  const raw = parseJson(v);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(raw as Record<string, unknown>)) {
    const name = str(k, 50); const value = str(val, 100);
    if (name && value) out[name] = value;
  }
  return out;
}

/** Option values for a variant: stored JSON, else split its "A / B" title
 *  across the axes (legacy rows / textarea-created variants). */
export function optionValuesFor(
  variant: VariantOptionLike, options: ProductOption[],
): Record<string, string> {
  const stored = parseOptionValues(variant.optionValues);
  if (Object.keys(stored).length) return stored;
  if (!options.length) return {};
  const parts = variant.title.split('/').map((s) => s.trim());
  if (parts.length !== options.length) return {};
  const out: Record<string, string> = {};
  options.forEach((axis, i) => { out[axis.name] = parts[i]; });
  return out;
}

/** Axes for the picker: stored options, else derived from consistent
 *  "A / B" titles (≥2 variants, same part count, ≥1 axis varies). */
export function optionsForProduct(
  p: { options?: unknown }, variants: VariantOptionLike[],
): ProductOption[] {
  const stored = parseOptions(p.options);
  if (stored.length) return stored;
  const active = variants.filter((v) => !isOffValue(v.active) && v.title !== 'Default');
  if (active.length < 2) return [];
  const parts = active.map((v) => v.title.split('/').map((s) => s.trim()));
  const width = parts[0].length;
  if (width < 1 || width > MAX_OPTIONS || parts.some((x) => x.length !== width || x.some((y) => !y))) return [];
  const axes: ProductOption[] = [];
  for (let i = 0; i < width; i++) {
    const values = [...new Set(parts.map((x) => x[i]))];
    if (values.length < 2 && width > 1) continue;
    axes.push({ name: width === 1 ? 'Variant' : `Option ${i + 1}`, values: values.map((value) => ({ value })) });
  }
  return axes.length && axes.some((a) => a.values.length > 1) ? axes : [];
}

/** Cartesian combinations (B2), capped by the variant cap. */
export function generateCombinations(options: ProductOption[], cap = 200): Record<string, string>[] {
  let combos: Record<string, string>[] = [{}];
  for (const axis of options) {
    const next: Record<string, string>[] = [];
    for (const combo of combos) for (const v of axis.values) {
      next.push({ ...combo, [axis.name]: v.value });
      if (next.length >= cap) return next;
    }
    combos = next;
  }
  return combos.filter((c) => Object.keys(c).length);
}
export const combinationTitle = (combo: Record<string, string>, options: ProductOption[]): string =>
  options.map((a) => combo[a.name]).filter(Boolean).join(' / ') || 'Default';

/** Exact backorder allowlist. Unknown stored values ("allowed",
 *  "allowance", "no", "false") must never sell past stock: several
 *  decrement/cap paths used startsWith('allow') or !=='deny'. */
export const isBackorderAllowed=(v:unknown):boolean=>
  v==='allow'||v==='allow_notify';
export const normalizeBackorder=(v:unknown):string=>
  isBackorderAllowed(v)?String(v):'deny';
/** Purchasable now (B13/B14/B19): inactive never; untracked always;
 *  backorder allow/allow_notify sells past 0; otherwise needs stock. */
export function isPurchasable(v: VariantOptionLike, qty = 1): boolean {
  if (isOffValue(v.active)) return false;
  if (v.trackStock === false) return true;
  if (isBackorderAllowed(v.backorder)) return true;
  return v.stock >= qty;
}
/** Quantity cap for cart/UI: 99 when untracked/backorder, else stock. */
export const purchasableCap = (v: VariantOptionLike): number =>
  !isPurchasable(v) ? 0 : (v.trackStock === false || isBackorderAllowed(v.backorder) ? 99 : Math.min(99, v.stock));

/** Find the variant matching a (possibly partial) selection. */
export function findVariant<T extends VariantOptionLike>(
  variants: T[], options: ProductOption[], selection: Record<string, string>,
): T | undefined {
  return variants.find((v) => {
    if (isOffValue(v.active)) return false;
    const values = optionValuesFor(v, options);
    return options.every((a) => !selection[a.name] || values[a.name] === selection[a.name]);
  });
}

/** B24: is this value reachable + purchasable given the other selections?
 *  'unavailable' = no such combination; 'soldout' = exists, none purchasable. */
export function valueState(
  variants: VariantOptionLike[], options: ProductOption[],
  selection: Record<string, string>, axisName: string, value: string,
): 'available' | 'soldout' | 'unavailable' {
  const probe = { ...selection, [axisName]: value };
  let exists = false;
  for (const v of variants) {
    if (isOffValue(v.active)) continue;
    const values = optionValuesFor(v, options);
    if (!options.every((a) => !probe[a.name] || values[a.name] === probe[a.name])) continue;
    exists = true;
    if (isPurchasable(v)) return 'available';
  }
  return exists ? 'soldout' : 'unavailable';
}

/** Default selection (B16): seller-chosen default, else first purchasable. */
export function defaultVariant<T extends VariantOptionLike>(variants: T[]): T | undefined {
  const active = variants.filter((v) => !isOffValue(v.active));
  return active.find((v) => v.isDefault && isPurchasable(v))
    || active.find((v) => isPurchasable(v)) || active[0] || variants[0];
}
