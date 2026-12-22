// Products CRUD helpers (complete100 #029). Pure/client-safe: no prisma import,
// so the dashboard component and any server route can share the same rules.
import { productImageError } from '@/lib/product-images';
export type ProductVariant = { id?: string; title: string; price: number; stock: number; sku?: string };
export type ProductLike = {
  id: string; title: string; slug?: string; description?: string; price: number;
  compareAt?: number | null; image?: string; stock: number; sku?: string;
  status: string; featured?: boolean; collectionId?: string | null;
  collection?: { id: string; title: string } | null; variants?: ProductVariant[];
  createdAt?: string;
};
export type ProductForm = {
  title: string; description: string; price: string; compareAt: string; image: string;
  stock: string; sku: string; status: 'active' | 'draft'; featured: boolean;
  collectionId: string; variants: string;
};
export const emptyProductForm = (): ProductForm => ({
  title: '', description: '', price: '', compareAt: '', image: '', stock: '0',
  sku: '', status: 'active', featured: false, collectionId: '', variants: '',
});
export function productToForm(p: ProductLike): ProductForm {
  return {
    title: p.title || '', description: p.description || '',
    price: p.price == null ? '' : String(p.price),
    compareAt: p.compareAt == null ? '' : String(p.compareAt),
    image: p.image || '', stock: String(p.stock ?? 0), sku: p.sku || '',
    status: p.status === 'draft' ? 'draft' : 'active', featured: !!p.featured,
    collectionId: p.collectionId || p.collection?.id || '',
    variants: formatVariants(p.variants),
  };
}
/** Variants are edited as `Title | Price | Stock | SKU`, one per line (same wire format the API parses). */
export function formatVariants(v?: ProductVariant[] | null): string {
  if (!v?.length) return '';
  // A lone auto-created "Default" variant is noise in the editor; hiding it means
  // the server recreates it from price/stock on save, which is equivalent.
  if (v.length === 1 && v[0].title === 'Default') return '';
  return v.map((x) => `${x.title} | ${x.price} | ${x.stock} | ${x.sku || ''}`).join('\n');
}
export function parseVariantLines(text: string): { variants: ProductVariant[]; error?: string } {
  const lines = (text || '').split('\n').map((s) => s.trim()).filter(Boolean);
  if (lines.length > 50) return { variants: [], error: 'At most 50 variants per product.' };
  const variants: ProductVariant[] = [];
  for (const line of lines) {
    const [title, priceRaw, stockRaw, sku] = line.split('|').map((s) => s.trim());
    if (!title) return { variants: [], error: `Variant line "${line}" needs a title.` };
    const price = priceRaw === '' || priceRaw == null ? NaN : Number(priceRaw);
    if (!Number.isFinite(price) || price < 0) return { variants: [], error: `Variant "${title}" needs a valid price (e.g. ${title} | 1499 | 20 | SKU-S).` };
    const stock = stockRaw === '' || stockRaw == null ? 0 : Number(stockRaw);
    if (!Number.isInteger(stock) || stock < 0) return { variants: [], error: `Variant "${title}" stock must be a whole number ≥ 0.` };
    variants.push({ title: title.slice(0, 100), price, stock, sku: (sku || '').slice(0, 100) });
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
  return parseVariantLines(f.variants).error || null;
}
/** Payload for POST /api/dashboard/[slug]/products and PATCH .../products/[id]. */
export function productPayload(f: ProductForm) {
  return {
    title: f.title.trim(), description: f.description.trim(),
    price: Number(f.price),
    compareAt: f.compareAt.trim() === '' ? null : Number(f.compareAt),
    image: f.image.trim(), stock: Math.floor(Number(f.stock)), sku: f.sku.trim(),
    status: f.status, featured: !!f.featured,
    collectionId: f.collectionId || null, variants: f.variants.trim(),
  };
}
export const LOW_STOCK = 5;
export function productStats(items: ProductLike[]) {
  return {
    total: items.length,
    active: items.filter((p) => p.status === 'active').length,
    draft: items.filter((p) => p.status !== 'active').length,
    featured: items.filter((p) => p.featured).length,
    outOfStock: items.filter((p) => (p.stock ?? 0) <= 0).length,
    lowStock: items.filter((p) => (p.stock ?? 0) > 0 && (p.stock ?? 0) <= LOW_STOCK).length,
    inventoryValue: items.reduce((s, p) => s + (Number(p.price) || 0) * Math.max(0, p.stock || 0), 0),
  };
}
export type ProductFilter = { q: string; status: string; collectionId: string; stock: string; sort: string };
export function filterProducts(items: ProductLike[], f: ProductFilter): ProductLike[] {
  const q = f.q.trim().toLowerCase();
  const out = items.filter((p) =>
    (!q || [p.title, p.sku, p.slug, p.collection?.title].some((v) => (v || '').toLowerCase().includes(q))) &&
    (f.status === 'all' || p.status === f.status) &&
    (f.collectionId === 'all' || (f.collectionId === 'none' ? !p.collectionId && !p.collection : (p.collectionId || p.collection?.id) === f.collectionId)) &&
    (f.stock === 'all' || (f.stock === 'out' ? p.stock <= 0 : f.stock === 'low' ? p.stock > 0 && p.stock <= LOW_STOCK : p.stock > LOW_STOCK)));
  const by: Record<string, (a: ProductLike, b: ProductLike) => number> = {
    newest: (a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')),
    title: (a, b) => a.title.localeCompare(b.title),
    'price-asc': (a, b) => a.price - b.price, 'price-desc': (a, b) => b.price - a.price,
    'stock-asc': (a, b) => a.stock - b.stock, 'stock-desc': (a, b) => b.stock - a.stock,
  };
  return [...out].sort(by[f.sort] || by.newest);
}
