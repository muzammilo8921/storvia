// Full-export file builders (parity 14 F7 / 23): one zip holding a CSV per
// resource + store.json + manifest.json. Pure builders (rows in, files out)
// so the route only does auth, fetching and zipping. Formula-safe cells via
// csvCell, UTF-8 BOM per CSV so Excel opens Urdu names correctly.
import { csvCell } from './sanitize';
import { productsExportCsv } from './product-csv';
import { ordersExportCsv } from './order-csv';
import { sha256Hex } from './backup-manifest';
import { isOffValue } from './validation';
import { publicMessage } from './support-public';

export type ExportFile = { name: string; content: string };
type Row = Record<string, any>;

// Bearer-money / session keys are secrets too: gift-card codes are spendable,
// checkoutKey is the idempotency key, paymentRef links a provider payment.
// Shape aligned with lib/store-settings isSecretSettingsKey (next25):
// bearer/otp/securedKey/hashKey/integritySalt/passphrase/databaseUrl
// rode into the export zip while the settings payload stripped them.
// Depth-capped + proto keys dropped, same as the settings walker: a
// deeply nested imported blob recursed until stack overflow.
const SECRET_KEY = /(^key$|token|secret|password|passwd|passphrase|pass|session|jwt|iban|api[-_]?key|private|credential|authorization|bearer|otp|giftcardcode|storecreditcode|checkoutkey|paymentref|securedkey|hashkey|keyhash|codehash|codeenc|salt|signing|accesskey|encryptionkey|connectionstring|databaseurl|dsn)/i;
// next40: batch63 settings shapes (pin/cvv/cardNumber, bank* except the
// shopper-visible bankDetails/bankTransferEnabled, slugHistory) were
// stripped from the settings payload but rode into this output.
const isSecretKey=(k:string)=>k==='slugHistory'
 ||/(^|[^a-z])(pin|cvv|cvc)([^a-z]|$)|Pin(?![a-z])|pinCode|cardNumber|cardNo$/i.test(k)
 ||(/^bank/i.test(k)&&k!=='bankDetails'&&k!=='bankTransferEnabled')
 ||SECRET_KEY.test(k)
 ||/oauth|cookie(?!Consent)/i.test(k)||/[Pp]wd(?![a-z])|PWD|[Aa]uth(?=[A-Z0-9_-]|$)|AUTH/.test(k)
 ||/certificate|signature/i.test(k) // batch65 cert/signature/hash/auth/pwd, aligned with store-settings
 ||/(^|[^a-z])(cert|sig|hash|auth|pwd)([^a-z]|$)|Cert(?![a-z])|Sig(?![a-z])|Hash(?![a-z])|Auth(?![a-z])|Pwd(?![a-z])/.test(k);
export function stripSecrets(v: any, depth = 0): any {
  if (Array.isArray(v)) return depth >= 12 ? null : v.map((x) => stripSecrets(x, depth + 1));
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    if (depth >= 12) return null;
    const out: Record<string, any> = {};
    for (const [k, val] of Object.entries(v)) {
      if (isSecretKey(k) || k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      out[k] = stripSecrets(val, depth + 1);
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

/** Optional extra resources. The export route should fetch and pass these
 *  (store-scoped, capped like the core sets); anything not passed is listed
 *  in manifest.json `excluded` with a reason instead of being silently
 *  omitted. Menus/shipping/domains/wishlist are also derived below from
 *  store.theme/settings/customers when not passed explicitly. */
export type ExportExtras = Partial<Record<
  'redirects' | 'giftCards' | 'giftCardLedger' | 'loyaltyLedger' |
  'supportTickets' | 'supportMessages' | 'menus' | 'shippingZones' |
  'domains' | 'wishlist', Row[]>>;

export type ExportData = {
  store: Row;
  products: Row[]; collections: Row[]; orders: Row[]; customers: Row[];
  discounts: Row[]; pages: Row[]; posts: Row[]; subscribers: Row[]; reviews: Row[];
  extras?: ExportExtras;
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
  customers: ['id', 'name', 'email', 'phone', 'address', 'city', 'tags', 'note', 'points', 'status', 'wishlist', 'createdAt'],
  discounts: ['id', 'code', 'type', 'value', 'minOrder', 'usageLimit', 'usedCount', 'active', 'expiresAt', 'createdAt'],
  pages: ['id', 'title', 'slug', 'body', 'published', 'createdAt'],
  posts: ['id', 'title', 'slug', 'excerpt', 'body', 'image', 'published', 'createdAt'],
  subscribers: ['id', 'email', 'status', 'createdAt'],
  reviews: ['id', 'productId', 'authorName', 'authorEmail', 'rating', 'title', 'body', 'status', 'createdAt'],
  // Extras. Gift cards deliberately have NO code column (bearer money);
  // support tickets have no internalNote and messages no internal rows.
  redirects: ['id', 'fromPath', 'toPath', 'statusCode', 'hits', 'lastHitAt', 'createdAt'],
  'gift-cards': ['id', 'balance', 'initial', 'currency', 'recipientEmail', 'recipientName', 'active', 'expiresAt', 'createdAt'],
  'gift-card-ledger': ['id', 'giftCardId', 'orderId', 'delta', 'balanceAfter', 'reason', 'createdAt'],
  'loyalty-ledger': ['id', 'customerId', 'orderId', 'delta', 'balanceAfter', 'reason', 'createdAt'],
  'support-tickets': ['id', 'userEmail', 'userName', 'subject', 'category', 'priority', 'status', 'createdAt', 'updatedAt'],
  'support-messages': ['id', 'ticketId', 'authorEmail', 'authorRole', 'body', 'createdAt'],
  menus: ['id', 'name', 'location', 'items'],
  'shipping-zones': ['id', 'name', 'countries', 'rates', 'active'],
  domains: ['domain', 'status'],
  wishlist: ['customerId', 'customerEmail', 'productId', 'savedPrice', 'addedAt'],
};

const EXTRA_FILES: Record<string, string> = {
  redirects: 'redirects', giftCards: 'gift-cards', giftCardLedger: 'gift-card-ledger',
  loyaltyLedger: 'loyalty-ledger', supportTickets: 'support-tickets',
  supportMessages: 'support-messages', menus: 'menus',
  shippingZones: 'shipping-zones', domains: 'domains', wishlist: 'wishlist',
};

/** Strip fields that must never leave in an export even when the route
 *  passes whole rows: gift-card codes, platform-internal support notes. */
function sanitizeExtra(name: string, rows: Row[]): Row[] {
  if (name === 'giftCards')
    return rows.map(({code, ...r}) => r);
  if (name === 'supportTickets')
    return rows.map(({internalNote, assignedTo, userId, ...r}) => r);
  if (name === 'supportMessages')
    // dec31-next120: owner replies carried the platform owner's
    // login email in authorEmail — same DTO as the thread endpoint.
    return rows.filter((r) => r.internal !== true)
      .map((r) => publicMessage(r, false));
  return rows;
}

const asArray = (v: any): Row[] => (Array.isArray(v) ? v : []);
const asObject = (v: any): Row =>
  v && typeof v === 'object' && !Array.isArray(v) ? v
  : (() => { try { const p = JSON.parse(String(v || '{}')); return p && typeof p === 'object' ? p : {}; } catch { return {}; } })();

/** Derive what already rides along in store.theme/settings/customers so a
 *  route that only fetches the core sets still exports menus, shipping,
 *  domains and wishlists as named, countable sections. */
function derivedExtras(data: ExportData): ExportExtras {
  const theme = asObject(data.store.theme);
  const settings = asObject(data.store.settings);
  const out: ExportExtras = {};
  const menus = asArray(theme.menus);
  if (menus.length) out.menus = menus.map((m: Row, i: number) => ({
    id: m.id || `menu-${i + 1}`, name: m.name || m.title || '', location: m.location || '',
    items: m.items ?? m.links ?? [],
  }));
  const zones = asArray(settings.shippingZones);
  if (zones.length) out.shippingZones = zones.map((z: Row, i: number) => ({
    id: z.id || `zone-${i + 1}`, name: z.name || '', countries: z.countries ?? [],
    rates: z.rates ?? [], active: !isOffValue(z.active), // " FALSE " zone exported active
  }));
  if (settings.customDomain)
    out.domains = [{domain: String(settings.customDomain), status: String(settings.domainStatus || 'pending')}];
  const wishlist: Row[] = [];
  for (const c of data.customers) {
    let items: any[] = [];
    try { items = Array.isArray(c.wishlist) ? c.wishlist : JSON.parse(String(c.wishlist || '[]')); } catch { items = []; }
    for (const it of asArray(items)) wishlist.push({
      customerId: c.id, customerEmail: c.email,
      productId: it.productId || it.id || '', savedPrice: it.savedPrice ?? it.price ?? '',
      addedAt: it.addedAt || '',
    });
  }
  if (wishlist.length) out.wishlist = wishlist;
  return out;
}

/** Build every file in the export zip. Gift-card codes are bearer money and
 *  are deliberately excluded (noted in the manifest). */
export function buildExportFiles(data: ExportData, exportedAt = new Date()): ExportFile[] {
  const variants: Row[] = data.products.flatMap((p) =>
    (Array.isArray(p.variants) ? p.variants : []).map((v: Row) => ({ ...v, productTitle: p.title })));
  const orderItems: Row[] = data.orders.flatMap((o) =>
    (Array.isArray(o.items) ? o.items : []).map((i: Row) => ({
      ...i, orderNumber: o.number, lineTotal: Math.round(i.price * i.quantity * 100) / 100,
    })));
  const extras: ExportExtras = {...derivedExtras(data), ...(data.extras || {})};
  const extraSets: Record<string, Row[]> = {};
  for (const [name, file] of Object.entries(EXTRA_FILES))
    if (extras[name as keyof ExportExtras])
      extraSets[file] = sanitizeExtra(name, extras[name as keyof ExportExtras]!);
  const sets: Record<string, Row[]> = {
    products: data.products, variants, collections: data.collections,
    orders: data.orders, 'order-items': orderItems, customers: data.customers,
    discounts: data.discounts, pages: data.pages, posts: data.posts,
    subscribers: data.subscribers, reviews: data.reviews, ...extraSets,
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
  // Honest manifest: every known resource is either in `included` (with its
  // file) or in `excluded` with the reason — never silently missing.
  const included = [
    ...Object.keys(sets).map((k) => `${k}.csv`),
    'store.json (store, theme, sections, settings, apps + all sets above)',
  ];
  const excluded: string[] = [
    'gift card codes (bearer money — balances/ledger exported without codes)',
    'passwords, tokens, API keys, payment/webhook/email credentials, domain verification token',
    'platform-internal support notes and internal support messages',
    'staff accounts and customer login/session data',
  ];
  for (const name of Object.keys(EXTRA_FILES))
    if (!extras[name as keyof ExportExtras])
      excluded.push(`${name} (not fetched by the export route for this export)`);
  const storeJson = JSON.stringify(stripSecrets({
      exportedAt: exportedAt.toISOString(), store: data.store,
      products: data.products, collections: data.collections, orders: data.orders,
      customers: data.customers, discounts: data.discounts, pages: data.pages,
      posts: data.posts, subscribers: data.subscribers, reviews: data.reviews,
      ...Object.fromEntries(Object.entries(extraSets).map(([file, rows]) => [
        Object.keys(EXTRA_FILES).find((n) => EXTRA_FILES[n] === file), rows,
      ])),
    }), null, 2);
  files.push({ name: 'store.json', content: storeJson });
  files.push({
    name: 'manifest.json',
    content: JSON.stringify({
      exportedAt: exportedAt.toISOString(),
      store: { name: data.store.name, slug: data.store.slug },
      counts, caps: data.caps, truncated, included, excluded,
      // SHA-256 of store.json exactly as written — verify before trusting a restore/import.
      storeJsonSha256: sha256Hex(storeJson),
      note: truncated.length
        ? `Export hit the row cap for: ${truncated.join(', ')}. Those CSVs are partial (newest rows first where dated).`
        : excluded.some((e) => e.includes('not fetched'))
          ? 'No row caps hit, but some resources were not fetched — see excluded.'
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
      'subscribers.csv, reviews.csv  the rest of the core store data',
      ...(Object.keys(extraSets).length
        ? [`${Object.keys(extraSets).map((k) => `${k}.csv`).join(', ')}`]
        : []),
      'store.json                    store + theme/sections/settings/apps and',
      '                              everything above as one JSON document',
      'manifest.json                 row counts, caps, included/excluded lists',
      '',
      'Gift-card codes, internal support notes and secrets are never exported.',
      ...excluded.filter((e) => e.includes('not fetched'))
        .map((e) => `Not included: ${e}`),
      truncated.length ? `WARNING: partial export, caps hit for ${truncated.join(', ')}.` : 'No row caps hit.',
    ].join('\n') + '\n',
  });
  return files;
}
