// Collections helpers (complete100 #033). Pure, unit-testable logic for the
// dedicated collections CRUD UI. Server remains source of truth: writes go to
// /api/dashboard/[slug]/collections[/id] (slug auto-derived + de-duplicated
// server-side) and product assignment to PATCH .../products/[id] {collectionId}
// (Product.collectionId is single-valued in prisma/schema.prisma).
import { isValidProductImageUrl } from './product-images';

export type CollectionLike = {
  id: string; title: string; slug: string; description?: string; image?: string;
  seoTitle?: string; seoDescription?: string; ogImage?: string; noindex?: boolean;
  createdAt?: string; _count?: { products: number }; productCount?: number;
};
export type AssignableProduct = {
  id: string; title: string; status?: string; collectionId?: string | null;
  collection?: { id: string; title: string } | null;
};
export type CollectionForm = { title: string; description: string; image: string; productIds: string[];
  slug: string; seoTitle: string; seoDescription: string; ogImage: string; noindex: boolean };

export const emptyCollectionForm = (): CollectionForm => ({ title: '', description: '', image: '', productIds: [],
  slug: '', seoTitle: '', seoDescription: '', ogImage: '', noindex: false });
export const collectionToForm = (c: CollectionLike, products: AssignableProduct[]): CollectionForm => ({
  title: c.title || '', description: c.description || '', image: c.image || '',
  slug: c.slug || '', seoTitle: c.seoTitle || '', seoDescription: c.seoDescription || '',
  ogImage: c.ogImage || '', noindex: !!c.noindex,
  productIds: products.filter((p) => p.collectionId === c.id).map((p) => p.id),
});
export const productCountOf = (c: CollectionLike) => c._count?.products ?? c.productCount ?? 0;

/** Mirrors server slugify (lib/utils) so the UI can preview the storefront slug. */
export const previewSlug = (title: string) =>
  title.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'collection';

export function validateCollectionForm(f: CollectionForm): string {
  const t = f.title.trim();
  if (!t) return 'Title is required.';
  if (t.length > 120) return 'Title must be 120 characters or less.';
  if (f.description.length > 5000) return 'Description is too long (max 5000 characters).';
  const img = f.image.trim();
  // Mirror the server guard exactly: the old prefix regex passed
  // //evil, https://localhost and https://trusted@evil in the form,
  // then the server rejected the save the UI had just called valid.
  if (img && !isValidProductImageUrl(img)) return 'Image must be an uploaded file, an http(s) image URL, or a path starting with /.';
  if (img.length > 2000) return 'Image URL is too long.';
  const og = f.ogImage.trim();
  if (og && !isValidProductImageUrl(og)) return 'Social image must be an uploaded file, an http(s) image URL, or a path starting with /.';
  return '';
}
export const collectionPayload = (f: CollectionForm) => ({
  title: f.title.trim(), description: f.description.trim(), image: f.image.trim(),
  slug: f.slug.trim(), seoTitle: f.seoTitle.trim(), seoDescription: f.seoDescription.trim(),
  ogImage: f.ogImage.trim(), noindex: f.noindex,
});

/** Diff for assignment sync: ids to move INTO collectionId, ids to clear (null). */
export function assignmentDiff(selected: string[], products: AssignableProduct[], collectionId: string | null) {
  const sel = new Set(selected);
  const assign = products.filter((p) => sel.has(p.id) && p.collectionId !== collectionId).map((p) => p.id);
  const unassign = collectionId
    ? products.filter((p) => !sel.has(p.id) && p.collectionId === collectionId).map((p) => p.id)
    : [];
  return { assign, unassign };
}

export function filterCollections(items: CollectionLike[], q: string, sort: string, only: string) {
  const needle = q.trim().toLowerCase();
  let out = items.filter((c) =>
    (!needle || `${c.title} ${c.slug} ${c.description || ''}`.toLowerCase().includes(needle)) &&
    (only === 'all' || (only === 'empty' ? productCountOf(c) === 0 : productCountOf(c) > 0)));
  out = [...out].sort((a, b) =>
    sort === 'title' ? a.title.localeCompare(b.title)
    : sort === 'products-desc' ? productCountOf(b) - productCountOf(a)
    : sort === 'products-asc' ? productCountOf(a) - productCountOf(b)
    : String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  return out;
}
export const collectionStats = (items: CollectionLike[], products: AssignableProduct[]) => ({
  total: items.length,
  empty: items.filter((c) => productCountOf(c) === 0).length,
  assigned: products.filter((p) => p.collectionId).length,
  unassigned: products.filter((p) => !p.collectionId).length,
});
