// Full-export file builders (parity 14 F7 / 23): one zip holding a CSV per
// resource + store.json + manifest.json. Pure builders (rows in, files out)
// so the route only does auth, fetching and zipping. Formula-safe cells via
// csvCell, UTF-8 BOM per CSV so Excel opens Urdu names correctly.
import { csvCell } from './sanitize';
import { productsExportCsv } from './product-csv';
import { ordersExportCsv } from './order-csv';
import { sha256Hex } from './backup-manifest';

export type ExportFile = { name: string; content: string };
type Row = Record<string, any>;

// Bearer-money / session keys are secrets too: gift-card codes are spendable,
// checkoutKey is the idempotency key, paymentRef links a provider payment.
const SECRET_KEY = /(token|secret|password|passwd|api[_-]?key|private|credential|authorization|giftcardcode|checkoutkey|paymentref)/i;
export function stripSecrets(v: any): any {
  if (Array.isArray(v)) return v.map(stripSecrets);
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    const out: Record<string, any> = {};
    for (const [k, val] of Object.entries(v)) {
      if (SECRET_KEY.test(k)) continue;
      out[k] = stripSecrets(val);
    }
    return out;
  }
  return v;
}

const cellValue = (v: any): string => {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') return JSON.stringify(stripSecrets(v));
  return String(v);
};

/** Rows → CSV with an explicit column list (stable even when empty). */
export function rowsToCsv(rows: Row[], columns: string[]): string {
  const lines = [columns.map(csvCell).join(',')];
  for (const r of rows) lines.push(columns.map((c) => csvCell(cellValue(r[c]))).join(','));
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

export type ExportData = {
  store: Row;
  products: Row[]; collections: Row[]; orders: Row[]; customers: Row[];
  discounts: Row[]; pages: Row[]; posts: Row[]; subscribers: Row[]; reviews: Row[];
  /** resource → true when the fetch cap was hit (more rows exist). */
  truncated: Record<string, boolean>;
  caps: Record<string, number>;
};

const COLUMNS: Record<string, string[]> = {
  products: ['id', 'title', 'slug', 'description', 'price', 'compareAt', 'stock', 'sku', 'status', 'featured', 'image', 'collectionId', 'tags', 'vendor', 'productType', 'createdAt', 'updatedAt'],
  variants: ['id', 'productId', 'productTitle', 'title', 'price', 'stock', 'sku'],
  collections: ['id', 'title', 'slug', 'description', 'image', 'createdAt'],
  orders: ['id', 'number', 'name', 'email', 'phone', 'address', 'city', 'status', 'paymentMethod', 'paymentStatus', 'currency', 'marketCountry', 'subtotal', 'discount', 'shipping', 'tax', 'total', 'discountCode', 'note', 'createdAt', 'updatedAt'],
  'order-items': ['id', 'orderId', 'orderNumber', 'productId', 'title', 'variant', 'price', 'quantity', 'lineTotal'],
  customers: ['id', 'name', 'email', 'phone', 'address', 'city', 'tags', 'note', 'points', 'createdAt'],
  discounts: ['id', 'code', 'type', 'value', 'minOrder', 'usageLimit', 'usedCount', 'active', 'expiresAt', 'createdAt'],
  pages: ['id', 'title', 'slug', 'body', 'published', 'createdAt'],
  posts: ['id', 'title', 'slug', 'excerpt', 'body', 'image', 'published', 'createdAt'],
  subscribers: ['id', 'email', 'status', 'createdAt'],
  reviews: ['id', 'productId', 'authorName', 'authorEmail', 'rating', 'title', 'body', 'status', 'createdAt'],
};

/** Build every file in the export zip. Gift-card codes are bearer money and
 *  are deliberately excluded (noted in the manifest). */
export function buildExportFiles(data: ExportData, exportedAt = new Date()): ExportFile[] {
  const variants: Row[] = data.products.flatMap((p) =>
    (Array.isArray(p.variants) ? p.variants : []).map((v: Row) => ({ ...v, productTitle: p.title })));
  const orderItems: Row[] = data.orders.flatMap((o) =>
    (Array.isArray(o.items) ? o.items : []).map((i: Row) => ({
      ...i, orderNumber: o.number, lineTotal: Math.round(i.price * i.quantity * 100) / 100,
    })));
  const sets: Record<string, Row[]> = {
    products: data.products, variants, collections: data.collections,
    orders: data.orders, 'order-items': orderItems, customers: data.customers,
    discounts: data.discounts, pages: data.pages, posts: data.posts,
    subscribers: data.subscribers, reviews: data.reviews,
  };
  // products.csv / orders.csv use the re-importable migration format
  // (one row per variant / line item); the rest are plain table dumps.
  const collectionTitle = new Map(data.collections.map((c) => [c.id, c.title]));
  const files: ExportFile[] = Object.entries(sets).map(([name, rows]) => ({
    name: `${name}.csv`,
    content: name === 'products'
      ? productsExportCsv(rows.map((r) => ({ ...r, collection: r.collectionId ? { title: collectionTitle.get(r.collectionId) || '' } : null })))
      : name === 'orders' ? ordersExportCsv(rows)
      : rowsToCsv(rows, COLUMNS[name]),
  }));
  const counts = Object.fromEntries(Object.entries(sets).map(([k, v]) => [k, v.length]));
  const truncated = Object.entries(data.truncated).filter(([, v]) => v).map(([k]) => k);
  const storeJson = JSON.stringify(stripSecrets({
      exportedAt: exportedAt.toISOString(), store: data.store,
      products: data.products, collections: data.collections, orders: data.orders,
      customers: data.customers, discounts: data.discounts, pages: data.pages,
      posts: data.posts, subscribers: data.subscribers, reviews: data.reviews,
    }), null, 2);
  files.push({ name: 'store.json', content: storeJson });
  files.push({
    name: 'manifest.json',
    content: JSON.stringify({
      exportedAt: exportedAt.toISOString(),
      store: { name: data.store.name, slug: data.store.slug },
      counts, caps: data.caps, truncated,
      // SHA-256 of store.json exactly as written — verify before trusting a restore/import.
      storeJsonSha256: sha256Hex(storeJson),
      excluded: ['gift card codes (bearer money)', 'passwords, tokens and API keys'],
      note: truncated.length
        ? `Export hit the row cap for: ${truncated.join(', ')}. Those CSVs are partial (newest rows first where dated).`
        : 'Complete export — no row caps hit.',
    }, null, 2),
  });
  files.push({
    name: 'README.txt',
    content: [
      `Storvia full data export — ${data.store.name} (${data.store.slug})`,
      `Exported ${exportedAt.toISOString()}`,
      '',
      'products.csv                  catalogue, re-importable (one row per variant)',
      'variants.csv                  variant table dump',
      'orders.csv                    orders, re-importable (one row per line item)',
      'order-items.csv               line-item table dump',
      'customers.csv, collections.csv, discounts.csv, pages.csv, posts.csv,',
      'subscribers.csv, reviews.csv  the rest of the store',
      'store.json                    everything above as one JSON document',
      'manifest.json                 row counts, caps and anything truncated',
      '',
      'Gift-card codes and secrets are never exported.',
      truncated.length ? `WARNING: partial export, caps hit for ${truncated.join(', ')}.` : 'Complete export.',
    ].join('\n') + '\n',
  });
  return files;
}
