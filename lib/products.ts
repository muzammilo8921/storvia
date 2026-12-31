// Products CRUD helpers (complete100 #029). Pure/client-safe: no prisma import,
// so the dashboard component and any server route can share the same rules.
import { productImageError } from '@/lib/product-images';
import { parseOptions, parseMedia, normalizeOptions, normalizeMedia, type ProductOption, type ProductMedia } from '@/lib/product-options';
import { formatVariants as formatVariantLines, MAX_VARIANTS, barcodeError } from '@/lib/variants';
import { isOnValue } from '@/lib/validation'; // dec30-next83
import { matchPanelSearch } from '@/lib/text-fold'; // dec31-next119
export type { ProductOption, ProductMedia };
export type ProductVariant = { id?: string; title: string; price: number; stock: number; sku?: string; barcode?: string; weightKg?: number;
  compareAt?: number | null; image?: string; optionValues?: string; trackStock?: boolean;
  backorder?: string; requiresShipping?: boolean; active?: boolean; isDefault?: boolean; position?: number };
export const PRODUCT_STATUSES = ['active', 'draft', 'archived'] as const;
export const PRODUCT_VISIBILITIES = ['visible', 'unlisted', 'hidden'] as const;
export type ProductStatus = typeof PRODUCT_STATUSES[number];
export type ProductVisibility = typeof PRODUCT_VISIBILITIES[number];
/** Comma tags, normalised: trimmed, lowercased, deduped, capped. */
export function normalizeTags(v: unknown): string {
  const seen = new Set<string>(); const out: string[] = [];
  for (const t of String(v ?? '').split(',')) {
    const tag = t.trim().toLowerCase().slice(0, 50);
    if (tag && !seen.has(tag)) { seen.add(tag); out.push(tag); if (out.length >= 30) break; }
  }
  return out.join(', ');
}
export const parseTags = (v: unknown): string[] =>
  normalizeTags(v) ? normalizeTags(v).split(', ') : [];
/** Upsell/cross-sell product ids stored as a JSON string (same pattern as
 *  tags/apps); deduped, charset-checked, capped. Order = display order. */
export function parseIdList(v: unknown): string[] {
  let raw: unknown[] = [];
  if (Array.isArray(v)) raw = v;
  else { try { const p = JSON.parse(String(v ?? '[]')); if (Array.isArray(p)) raw = p; } catch { raw = String(v ?? '').split(','); } }
  const seen = new Set<string>(); const out: string[] = [];
  for (const x of raw) { const id = String(x).trim(); if (/^[A-Za-z0-9_-]{1,64}$/.test(id) && !seen.has(id)) { seen.add(id); out.push(id); if (out.length >= 12) break; } }
  return out;
}
export const normalizeIdList = (v: unknown, excludeId?: string): string =>
  JSON.stringify(parseIdList(v).filter((id) => id !== excludeId));
/** Plain text derived from rich HTML (search/SEO/CSV); server still sanitizes HTML. */
export function htmlToText(html: unknown): string {
  return String(html ?? '')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|li|h[1-6]|div)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
export const plainToHtml = (v: unknown): string => String(v ?? '').split(/\n{2,}/).map(x=>x.trim()).filter(Boolean)
  .map(x=>`<p>${x.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\n/g,'<br>')}</p>`).join('');
type LiveLike = { status?: string; visibility?: string; publishAt?: string | Date | null; memberOnly?: boolean };
/** Buyable by direct URL: active, publish time reached, not hidden. Unlisted counts. */
export function isProductLive(p: LiveLike, now = new Date()): boolean {
  // Unknown visibility ("private"/"hidden " corrupt) read as live by
  // direct URL. Absent/empty keeps legacy visible; only known
  // visible/unlisted are live, hidden/unknown are not.
  if (p.status !== 'active'
    || !(p.visibility === undefined || p.visibility === ''
      || p.visibility === 'visible' || p.visibility === 'unlisted')) return false;
  if (!p.publishAt) return true;
  const t = new Date(p.publishAt).getTime();
  return Number.isFinite(t) && t <= now.getTime();
}
/** Shown in shop/search/collections/sitemap: live + visible. */
export const isProductListed = (p: LiveLike, now = new Date()) =>
  isProductLive(p, now) && (p.visibility || 'visible') === 'visible' && !p.memberOnly;
/** Prisma where fragments — one place for storefront queries (A6/A7/A8). */
export const liveProductWhere = (now = new Date()): any => ({
  status: 'active', visibility: { in: ['visible', 'unlisted'] },
  OR: [{ publishAt: null }, { publishAt: { lte: now } }],
});
export const listedProductWhere = (now = new Date()): any => ({
  status: 'active', visibility: 'visible', memberOnly: false,
  OR: [{ publishAt: null }, { publishAt: { lte: now } }],
});
export type ProductLike = {
  id: string; title: string; slug?: string; description?: string; price: number;
  descriptionHtml?: string; shortDescription?: string; tags?: string;
  vendor?: string; productType?: string; seoTitle?: string; seoDescription?: string;
  upsellIds?: string; crossSellIds?: string; visibility?: string;
  publishAt?: string | Date | null;
  compareAt?: number | null; image?: string; stock: number; sku?: string;
  status: string; featured?: boolean; finalSale?: boolean; reviewsEnabled?: boolean; collectionId?: string | null;
  collection?: { id: string; title: string } | null; variants?: ProductVariant[];
  weightKg?: number; requiresShipping?: boolean; options?: string; media?: string;
  digitalFile?: { name: string; url: string; downloadLimit: number; expiryDays: number } | null;
  createdAt?: string;
};
export type ProductForm = {
  title: string; slug: string; description: string; descriptionHtml: string;
  shortDescription: string; tags: string; vendor: string; productType: string;
  seoTitle: string; seoDescription: string; upsellIds: string[]; crossSellIds: string[];
  visibility: ProductVisibility; publishAt: string;
  price: string; compareAt: string; image: string;
  stock: string; sku: string; status: ProductStatus; featured: boolean; finalSale: boolean; reviewsEnabled: boolean;
  weightKg: string; requiresShipping: boolean;
  digitalName: string; digitalUrl: string; digitalLimit: string; digitalExpiry: string;
  collectionId: string; variants: string; options: ProductOption[]; media: ProductMedia[];
};
/** datetime-local value (local time) from an ISO/Date publishAt. */
export function toLocalInput(v?: string | Date | null): string {
  if (!v) return '';
  const d = new Date(v); if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export const emptyProductForm = (): ProductForm => ({
  title: '', slug: '', description: '', descriptionHtml: '', shortDescription: '',
  tags: '', vendor: '', productType: '', seoTitle: '', seoDescription: '',
  upsellIds: [], crossSellIds: [], visibility: 'visible', publishAt: '',
  price: '', compareAt: '', image: '', stock: '0',
  sku: '', status: 'draft', featured: false, finalSale: false, reviewsEnabled: true, collectionId: '', variants: '',
  weightKg: '', requiresShipping: true, options: [], media: [],
  digitalName: '', digitalUrl: '', digitalLimit: '5', digitalExpiry: '0',
});
// dec30-next83: requiresShipping:' TRUE ' read false = digital/no
// shipping charge on the next form save; canonical on-spelling counts.
const formBool=(v:unknown,d:boolean)=>v===undefined||v===null||v===''?d
  :isOnValue(v);
export function productToForm(p: ProductLike): ProductForm {
  return {
    title: p.title || '', slug: p.slug || '', description: p.description || '',
    descriptionHtml: p.descriptionHtml || plainToHtml(p.description), shortDescription: p.shortDescription || '',
    tags: p.tags || '', vendor: p.vendor || '', productType: p.productType || '',
    seoTitle: p.seoTitle || '', seoDescription: p.seoDescription || '',
    upsellIds: parseIdList(p.upsellIds).filter((id) => id !== p.id),
    crossSellIds: parseIdList(p.crossSellIds).filter((id) => id !== p.id),
    visibility: (PRODUCT_VISIBILITIES as readonly string[]).includes(p.visibility || '')
      ? p.visibility as ProductVisibility
      : p.visibility === undefined ? 'visible' : 'hidden', // corrupt -> hidden, save must not resurrect
    publishAt: toLocalInput(p.publishAt),
    price: p.price == null ? '' : String(p.price),
    compareAt: p.compareAt == null ? '' : String(p.compareAt),
    image: p.image || '', stock: String(p.stock ?? 0), sku: p.sku || '',
    status: (PRODUCT_STATUSES as readonly string[]).includes(p.status)
      ? p.status as ProductStatus : 'draft', featured: formBool(p.featured,false), finalSale: formBool(p.finalSale,false), reviewsEnabled: formBool(p.reviewsEnabled,true),
    collectionId: p.collectionId || p.collection?.id || '',
    variants: formatVariants(p.variants),
    weightKg: p.weightKg ? String(p.weightKg) : '', requiresShipping: formBool(p.requiresShipping,true),
    digitalName: p.digitalFile?.name || '', digitalUrl: p.digitalFile?.url || '',
    digitalLimit: String(p.digitalFile?.downloadLimit ?? 5), digitalExpiry: String(p.digitalFile?.expiryDays ?? 0),
    options: parseOptions(p.options),
    // Legacy single image becomes the first gallery item so the editor shows it.
    media: parseMedia(p.media).length ? parseMedia(p.media)
      : (p.image ? [{ kind: 'image' as const, url: p.image, alt: p.title || '' }] : []),
  };
}
/** Variants are edited as `Title | Price | Stock | SKU | Weight | Compare-at |
 *  Image | Flags | Barcode`, one per line (same wire format the API parses). */
export function formatVariants(v?: ProductVariant[] | null): string {
  return formatVariantLines(v as any);
}
export function parseVariantLines(text: string): { variants: ProductVariant[]; error?: string } {
  const lines = (text || '').split('\n').map((s) => s.trim()).filter(Boolean);
  if (lines.length > MAX_VARIANTS) return { variants: [], error: `At most ${MAX_VARIANTS} variants per product.` };
  const variants: ProductVariant[] = [];
  const seenTitles = new Set<string>(), seenSkus = new Set<string>(), seenBarcodes = new Set<string>();
  for (const line of lines) {
    const [title, priceRaw, stockRaw, sku, weightRaw, compareRaw, imageRaw, flagsRaw, barcodeRaw] =
      line.split('|').map((s) => s.trim());
    if (!title) return { variants: [], error: `Variant line "${line}" needs a title.` };
    const price = priceRaw === '' || priceRaw == null ? NaN : Number(priceRaw);
    if (!Number.isFinite(price) || price < 0) return { variants: [], error: `Variant "${title}" needs a valid price (e.g. ${title} | 1499 | 20 | SKU-S).` };
    const stock = stockRaw === '' || stockRaw == null ? 0 : Number(stockRaw);
    if (!Number.isInteger(stock) || stock < 0) return { variants: [], error: `Variant "${title}" stock must be a whole number ≥ 0.` };
    const weightKg = weightRaw === '' || weightRaw == null ? 0 : Number(weightRaw);
    if (!Number.isFinite(weightKg) || weightKg < 0 || weightKg > 1000) return { variants: [], error: `Variant "${title}" weight must be 0–1000 kg.` };
    const compareAt = compareRaw === '' || compareRaw == null ? null : Number(compareRaw);
    if (compareAt != null && (!Number.isFinite(compareAt) || compareAt < 0)) return { variants: [], error: `Variant "${title}" compare-at must be a number ≥ 0.` };
    const imgErr = imageRaw ? productImageError(imageRaw) : null;
    if (imgErr) return { variants: [], error: `Variant "${title}" image: ${imgErr}` };
    const barcode = (barcodeRaw || '').trim();
    const bcErr = barcodeError(barcode);
    if (bcErr) return { variants: [], error: `Variant "${title}": ${bcErr}` };
    const tKey = title.toLowerCase();
    if (seenTitles.has(tKey)) return { variants: [], error: `Duplicate variant "${title}".` };
    seenTitles.add(tKey);
    if (sku && seenSkus.has(sku.toLowerCase()))
      return { variants: [], error: `Duplicate variant SKU "${sku}" on this product.` };
    if (sku) seenSkus.add(sku.toLowerCase());
    if (barcode && seenBarcodes.has(barcode.toLowerCase()))
      return { variants: [], error: `Duplicate barcode "${barcode}" on this product.` };
    if (barcode) seenBarcodes.add(barcode.toLowerCase());
    const flags = new Set((flagsRaw || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean));
    variants.push({ title: title.slice(0, 100), price, stock, sku: (sku || '').slice(0, 100),
      barcode, weightKg, compareAt, image: imageRaw || '',
      trackStock: !flags.has('notrack'),
      backorder: flags.has('backorder-notify') ? 'allow_notify' : flags.has('backorder') ? 'allow' : 'deny',
      requiresShipping: !flags.has('noship'), active: !flags.has('inactive'),
      isDefault: flags.has('default') });
  }
  return { variants };
}
export function validateProductForm(f: ProductForm): string | null {
  if (!f.title.trim()) return 'Title is required.';
  if (f.title.trim().length > 200) return 'Title must be 200 characters or less.';
  const price = Number(f.price);
  if (f.price.trim() === '' || !Number.isFinite(price) || price < 0) return 'Price must be a number ≥ 0.';
  if (f.compareAt.trim() !== '') {
    const c = Number(f.compareAt);
    if (!Number.isFinite(c) || c < 0) return 'Compare-at price must be a number ≥ 0.';
    if (c > 0 && c <= price) return 'Compare-at price should be higher than the price (or leave it empty).';
  }
  const stock = Number(f.stock);
  if (!Number.isInteger(stock) || stock < 0) return 'Stock must be a whole number ≥ 0.';
  const imgErr = productImageError(f.image); if (imgErr) return imgErr;
  if (f.slug.trim() && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(f.slug.trim().toLowerCase()))
    return 'URL slug can use lowercase letters, numbers and hyphens only.';
  if (f.shortDescription.trim().length > 300) return 'Short description must be 300 characters or less.';
  if (f.seoTitle.trim().length > 120) return 'SEO title must be 120 characters or less.';
  if (f.seoDescription.trim().length > 300) return 'SEO description must be 300 characters or less.';
  if (f.publishAt && isNaN(new Date(f.publishAt).getTime())) return 'Publish date is invalid.';
  if (f.weightKg.trim() !== '' && (!Number.isFinite(Number(f.weightKg)) || Number(f.weightKg) < 0 || Number(f.weightKg) > 1000)) return 'Weight must be 0–1000 kg.';
  if (f.digitalUrl.trim() && !/^https:\/\/[^\s]+$/.test(f.digitalUrl.trim()))
    return 'Download link must be a valid https:// URL (or leave empty for a physical product).';
  if (!Number.isInteger(Number(f.digitalLimit)) || Number(f.digitalLimit) < 0 || Number(f.digitalLimit) > 1000)
    return 'Download limit must be a whole number 0–1000 (0 = unlimited).';
  if (!Number.isInteger(Number(f.digitalExpiry)) || Number(f.digitalExpiry) < 0 || Number(f.digitalExpiry) > 3650)
    return 'Download expiry must be a whole number of days 0–3650 (0 = never).';
  if (f.options.length > 3) return 'At most 3 options (e.g. Size, Colour, Material).';
  for (const axis of f.options) {
    if (!axis.name.trim()) return 'Every option needs a name.';
    if (!axis.values.length) return `Option "${axis.name}" needs at least one value.`;
  }
  if (f.media.length > 50) return 'At most 50 photos/videos per product.';
  return parseVariantLines(f.variants).error || null;
}
/** Payload for POST /api/dashboard/[slug]/products and PATCH .../products/[id]. */
export function productPayload(f: ProductForm) {
  const descriptionHtml = f.descriptionHtml.trim() || plainToHtml(f.description);
  return {
    title: f.title.trim(), slug: f.slug.trim().toLowerCase(),
    description: htmlToText(descriptionHtml).slice(0, 5000),
    descriptionHtml, shortDescription: f.shortDescription.trim().slice(0, 300),
    tags: normalizeTags(f.tags), vendor: f.vendor.trim().slice(0, 100),
    productType: f.productType.trim().slice(0, 100),
    seoTitle: f.seoTitle.trim().slice(0, 120), seoDescription: f.seoDescription.trim().slice(0, 300),
    upsellIds: normalizeIdList(f.upsellIds), crossSellIds: normalizeIdList(f.crossSellIds),
    visibility: f.visibility,
    publishAt: f.publishAt ? new Date(f.publishAt).toISOString() : null,
    price: Number(f.price),
    compareAt: f.compareAt.trim() === '' ? null : Number(f.compareAt),
    image: f.image.trim(), stock: Math.floor(Number(f.stock)), sku: f.sku.trim(),
    status: f.status, featured: formBool(f.featured,false), finalSale: formBool(f.finalSale,false), reviewsEnabled: formBool(f.reviewsEnabled,true),
    collectionId: f.collectionId || null, variants: f.variants.trim(),
    weightKg: f.weightKg.trim() === '' ? 0 : Math.min(1000, Math.max(0, Number(f.weightKg) || 0)),
    requiresShipping: formBool(f.requiresShipping,true),
    options: normalizeOptions(f.options), media: normalizeMedia(f.media),
  };
}
/** Publish checklist (seller human POV): what a shopper needs before a
 * product goes live. Critical = warn/confirm before publishing. */
export function publishChecklist(f: ProductForm) {
  const price = Number(f.price);
  const variantStock = f.variants.trim()
    ? f.variants.split('\n').filter(Boolean).reduce((a, l) => a + (Number(l.split('|')[2]) || 0), 0)
    : null;
  const stock = variantStock ?? Number(f.stock);
  const publishAt = f.publishAt ? new Date(f.publishAt) : null;
  const scheduled = !!publishAt && publishAt.getTime() > Date.now();
  return [
    { key: 'title', label: 'Title added', ok: !!f.title.trim(), critical: true },
    { key: 'price', label: price > 0 ? `Price set (${price.toLocaleString()})` : 'Price is 0 — shoppers can order it free', ok: price > 0, critical: true },
    { key: 'photo', label: f.image.trim() || f.media.length ? 'Photo added' : 'No photo yet', ok: !!(f.image.trim() || f.media.length), critical: false },
    { key: 'stock', label: stock > 0 ? `Stock ${stock}${variantStock != null ? ' (all variants)' : ''}` : 'Stock is 0 — shows out of stock', ok: stock > 0, critical: false },
    { key: 'desc', label: f.descriptionHtml.trim() || f.shortDescription.trim() ? 'Description added' : 'No description yet', ok: !!(f.descriptionHtml.trim() || f.shortDescription.trim()), critical: false },
    { key: 'collection', label: f.collectionId ? 'In a collection' : 'Not in a collection (optional)', ok: !!f.collectionId, critical: false },
    { key: 'visibility', label: f.visibility === 'hidden' ? 'Hidden — shoppers cannot open it even when published'
        : f.visibility === 'unlisted' ? 'Unlisted — link only, not in shop/search' : 'Visible in shop + search',
      ok: f.visibility === 'visible', critical: f.visibility === 'hidden' },
    { key: 'schedule', label: scheduled ? `Scheduled — goes live ${publishAt!.toLocaleString()}, not now` : 'Publish time reached',
      ok: !scheduled, critical: false },
    { key: 'status', label: f.status === 'archived' ? 'In trash (archived) — restore to draft before publishing'
        : f.status === 'draft' ? 'Draft — hidden until you publish' : 'Published status',
      ok: f.status === 'active', critical: f.status === 'archived' },
  ];
}
export const LOW_STOCK = 5;
export function productStats(items: ProductLike[]) {
  return {
    total: items.length,
    active: items.filter((p) => p.status === 'active').length,
    draft: items.filter((p) => p.status === 'draft').length,
    archived: items.filter((p) => p.status === 'archived').length,
    featured: items.filter((p) => p.featured).length,
    // Stock alarms/value count live products only — draft/archived stock
    // is not sellable and must not inflate or alarm.
    outOfStock: items.filter((p) => p.status === 'active' && (p.stock ?? 0) <= 0).length,
    lowStock: items.filter((p) => p.status === 'active' && (p.stock ?? 0) > 0 && (p.stock ?? 0) <= LOW_STOCK).length,
    inventoryValue: items.filter((p) => p.status !== 'archived')
      .reduce((s, p) => s + (Number(p.price) || 0) * Math.max(0, p.stock || 0), 0),
  };
}
export type ProductFilter = { q: string; status: string; collectionId: string; stock: string; sort: string };
export function filterProducts(items: ProductLike[], f: ProductFilter): ProductLike[] {
  const out = items.filter((p) =>
    matchPanelSearch([p.title, p.sku, p.slug, p.collection?.title, p.tags, p.vendor, p.productType, p.shortDescription,
      ...(p.variants || []).flatMap((v) => [v.title, v.sku || '', v.barcode || ''])].join(' '), f.q) &&
    (f.status === 'all' || p.status === f.status) &&
    (f.collectionId === 'all' || (f.collectionId === 'none' ? !p.collectionId && !p.collection : (p.collectionId || p.collection?.id) === f.collectionId)) &&
    (f.stock === 'all' || (f.stock === 'out' ? p.stock <= 0 : f.stock === 'low' ? p.stock > 0 && p.stock <= LOW_STOCK : p.stock > LOW_STOCK)));
  const by: Record<string, (a: ProductLike, b: ProductLike) => number> = {
    newest: (a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')),
    title: (a, b) => a.title.localeCompare(b.title),
    'price-asc': (a, b) => a.price - b.price, 'price-desc': (a, b) => b.price - a.price,
    'stock-asc': (a, b) => a.stock - b.stock, 'stock-desc': (a, b) => b.stock - a.stock,
  };
  // dec30-next78: by['constructor'] is a function comparator (NaN order);
  // unknown sorts fall back to newest.
  return [...out].sort(Object.prototype.hasOwnProperty.call(by, f.sort) ? by[f.sort] : by.newest);
}
