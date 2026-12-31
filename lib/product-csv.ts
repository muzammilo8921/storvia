// Product CSV import/export/migration (FEATURE-PARITY §01 E1–E7).
// One Storvia column set both ways (one row per variant, extra image rows
// repeat the slug) so an export re-imports losslessly. Shopify and
// WooCommerce product exports are grouped by handle / parent SKU: every
// variant and image row is imported, never silently skipped — anything
// Storvia has no field for (cost, gift-card flag…) is reported
// as a preview warning instead. Parser is RFC-4180-ish, no dependency.
import { csvCell } from './sanitize';

export const PRODUCT_CSV_COLUMNS = [
  'title', 'description', 'price', 'compareAt', 'stock', 'sku', 'status', 'featured', 'image', 'slug',
  'shortDescription', 'tags', 'vendor', 'productType', 'visibility', 'publishAt', 'descriptionHtml',
  'seoTitle', 'seoDescription', 'collection', 'weightKg', 'requiresShipping',
  'variantTitle', 'variantPrice', 'variantCompareAt', 'variantStock', 'variantSku', 'variantImage',
  'variantWeightKg', 'trackStock', 'backorder', 'variantActive', 'variantDefault', 'variantBarcode',
  'option1Name', 'option1Value', 'option2Name', 'option2Value', 'option3Name', 'option3Value',
  'imageAlt', 'imagePosition',
] as const;

export const PRODUCT_IMPORT_MAX_ROWS = 2000;
export const PRODUCT_IMPORT_MAX_BYTES = 2_000_000;
export const PRODUCT_IMPORT_MAX_VARIANTS = 200;
export const PRODUCT_IMPORT_MAX_IMAGES = 50;

export function parseCsv(text: string): string[][] {
  const s = String(text || '').replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some(v => v.trim() !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some(v => v.trim() !== '')) rows.push(row);
  return rows;
}

export type CsvSource = 'storvia' | 'shopify' | 'woocommerce';
export type ProductCsvVariant = {
  title: string; price: number; compareAt: number | null; stock: number; sku: string;
  image: string; barcode: string; weightKg: number; trackStock: boolean; backorder: string;
  requiresShipping: boolean; active: boolean; isDefault: boolean; position: number;
  optionValues: Record<string, string>;
};
export type ProductCsvMedia = { kind: 'image'; url: string; alt: string; variantTitle?: string; position: number };
export type ProductCsvRow = {
  title: string; description: string; price: number; compareAt: number | null;
  stock: number; sku: string; status: 'active' | 'draft' | 'archived'; featured: boolean;
  image: string; slug: string; shortDescription: string; tags: string;
  vendor: string; productType: string; visibility: string;
  publishAt: string | null; descriptionHtml: string; seoTitle: string; seoDescription: string;
  collection: string; collections: string[]; weightKg: number; requiresShipping: boolean;
  variants: ProductCsvVariant[]; media: ProductCsvMedia[];
  options: { name: string; values: { value: string }[] }[];
  variantsExplicit: boolean;
  presentFields: string[];
};

const truthy = (v: string) => ['true', 'yes', '1', 'y'].includes(v.trim().toLowerCase());
const falsy = (v: string) => ['false', 'no', '0', 'n'].includes(v.trim().toLowerCase());
// Strict numeric cell: optional currency prefix/suffix + commas allowed,
// anything else is NaN (callers error). The old strip-everything version
// turned "abc" into Number('')===0 — a free product / zeroed stock — and
// "12abc34" into 1234.
const money = (v: string) => {
  const cleaned = String(v).trim().replace(/,/g, '')
    .replace(/^(?:rs\.?|pkr|usd|\$|€|£)\s*/i, '').replace(/\s*(?:rs\.?|pkr|usd)$/i, '');
  if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) return NaN;
  const n = Number(cleaned);
  // dec29-next60: overflow (Infinity) / underflow (nonzero -> 0 = free
  // product / zeroed order total) cells are corrupt, callers error.
  return Number.isFinite(n) && !(n === 0 && /[1-9]/.test(cleaned)) ? n : NaN;
};
const htmlText = (v: string) => v.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

export function parseProductCsv(text: string):
  | { ok: true; rows: ProductCsvRow[]; errors: string[]; warnings: string[]; source: CsvSource;
      totalRows: number; variantCount: number; imageCount: number }
  | { ok: false; error: string } {
  if (new TextEncoder().encode(text).length > PRODUCT_IMPORT_MAX_BYTES)
    return { ok: false, error: 'CSV is too large (max 2 MB).' };
  const table = parseCsv(text);
  if (table.length < 2) return { ok: false, error: 'CSV needs a header row plus at least one product row.' };
  if (table.length - 1 > PRODUCT_IMPORT_MAX_ROWS)
    return { ok: false, error: `Too many rows (${table.length - 1}). Maximum ${PRODUCT_IMPORT_MAX_ROWS} per import.` };
  const header = table[0].map(h => h.trim().toLowerCase());
  const idx = (name: string) => header.indexOf(name.toLowerCase());
  const has = (...names: string[]) => names.some(n => idx(n) !== -1);
  const source: CsvSource =
    idx('handle') !== -1 && has('variant price', 'option1 value') ? 'shopify'
    : has('regular price', 'attribute 1 name') && has('name', 'type') ? 'woocommerce'
    : 'storvia';
  const get = (r: string[], ...names: string[]) => {
    for (const n of names) { const i = idx(n); if (i !== -1) return String(r[i] ?? '').trim(); }
    return '';
  };
  const present = (...names: string[]) => has(...names);
  if (source === 'storvia' && (idx('title') === -1 || (idx('price') === -1 && idx('variantprice') === -1)))
    return { ok: false, error: `CSV header must include title and price (Shopify and WooCommerce product CSV also work). Columns: ${PRODUCT_CSV_COLUMNS.join(',')}` };
  if (source === 'woocommerce' && idx('name') === -1)
    return { ok: false, error: 'WooCommerce CSV needs a Name column.' };

  const errors: string[] = [], warnings: string[] = [];
  const warnOnce = new Set<string>();
  const warn = (key: string, msg: string) => { if (!warnOnce.has(key)) { warnOnce.add(key); warnings.push(msg); } };
  const unsupported: [string, string][] = source === 'shopify'
    ? [['cost per item', 'Cost per Item'], ['gift card', 'Gift Card flag'],
       ['variant tax code', 'Variant Tax Code'], ['variant hs code', 'HS Code']]
    : source === 'woocommerce'
    ? [['downloadable', 'Downloadable files'], ['download limit', 'Download limit'],
       ['upsells', 'Upsells (old IDs do not carry over)'], ['cross-sells', 'Cross-sells (old IDs do not carry over)'],
       ['purchase note', 'Purchase note']]
    : [];
  for (const [col, label] of unsupported)
    if (idx(col) !== -1 && table.slice(1).some(r => { const v = get(r, col); return v && v.toLowerCase() !== 'false' && v !== '0'; }))
      warn(col, `${label} has no Storvia field yet and will not be imported.`);

  type Draft = ProductCsvRow & { _key: string; _variantTitles: Set<string>; _variantSkus: Set<string>; _variantBarcodes: Set<string>; _variantRows: number };
  const byKey = new Map<string, Draft>();
  const order: Draft[] = [];
  const wooParents = new Map<string, Draft>();
  const newDraft = (key: string): Draft => {
    const d: Draft = {
      _key: key, _variantTitles: new Set(), _variantSkus: new Set(), _variantBarcodes: new Set(), _variantRows: 0,
      title: '', description: '', price: 0, compareAt: null, stock: 0, sku: '', status: 'active',
      featured: false, image: '', slug: '', shortDescription: '', tags: '', vendor: '', productType: '',
      visibility: 'visible', publishAt: null, descriptionHtml: '', seoTitle: '', seoDescription: '',
      collection: '', collections: [], weightKg: 0, requiresShipping: true,
      variants: [], media: [], options: [], variantsExplicit: false, presentFields: [],
    };
    byKey.set(key, d); order.push(d); return d;
  };
  const addMedia = (d: Draft, url: string, alt: string, position: number, variantTitle?: string) => {
    const u = url.trim().slice(0, 2000);
    if (!u || d.media.some(m => m.url === u)) return;
    if (d.media.length >= PRODUCT_IMPORT_MAX_IMAGES) {
      warn('media-cap', `Images beyond ${PRODUCT_IMPORT_MAX_IMAGES} per product are not imported.`); return;
    }
    d.media.push({ kind: 'image', url: u, alt: alt.slice(0, 200), position: position || d.media.length + 1,
      ...(variantTitle ? { variantTitle } : {}) });
  };
  const addVariant = (d: Draft, v: Omit<ProductCsvVariant, 'position'>, line: number) => {
    const title = (v.title || 'Default').slice(0, 100);
    if (d._variantTitles.has(title.toLowerCase())) {
      errors.push(`Line ${line}: duplicate variant "${title}" for "${d.title || d.slug}" — row skipped.`); return;
    }
    if (v.sku && d._variantSkus.has(v.sku.toLowerCase())) {
      errors.push(`Line ${line}: duplicate variant SKU "${v.sku}" for "${d.title || d.slug}" — row skipped.`); return;
    }
    if (v.barcode && d._variantBarcodes.has(v.barcode.toLowerCase())) {
      errors.push(`Line ${line}: duplicate variant barcode "${v.barcode}" for "${d.title || d.slug}" — row skipped.`); return;
    }
    if (d.variants.length >= PRODUCT_IMPORT_MAX_VARIANTS) {
      errors.push(`Line ${line}: "${d.title}" exceeds ${PRODUCT_IMPORT_MAX_VARIANTS} variants — row skipped.`); return;
    }
    d._variantTitles.add(title.toLowerCase());
    if (v.sku) d._variantSkus.add(v.sku.toLowerCase());
    if (v.barcode) d._variantBarcodes.add(v.barcode.toLowerCase());
    d.variants.push({ ...v, title, position: d.variants.length });
    for (const [name, value] of Object.entries(v.optionValues)) {
      let axis = d.options.find(o => o.name.toLowerCase() === name.toLowerCase());
      if (!axis) { if (d.options.length >= 3) continue; axis = { name, values: [] }; d.options.push(axis); }
      if (!axis.values.some(x => x.value.toLowerCase() === value.toLowerCase())) axis.values.push({ value });
    }
  };
  const variantNumbers = (line: number, priceRaw: string, compareRaw: string, stockRaw: string) => {
    const price = money(priceRaw);
    if (priceRaw === '' || !Number.isFinite(price) || price < 0) { errors.push(`Line ${line}: price must be 0 or more.`); return null; }
    const compareAt = compareRaw === '' ? null : money(compareRaw);
    if (compareAt !== null && (!Number.isFinite(compareAt) || compareAt < 0)) {
      errors.push(`Line ${line}: compare-at price must be 0 or more, or blank.`); return null;
    }
    const stock = stockRaw === '' ? 0 : money(stockRaw);
    if (!Number.isInteger(stock) || stock < 0 || stock > 1_000_000) { errors.push(`Line ${line}: stock must be a whole number between 0 and 1,000,000.`); return null; }
    if (price > 100_000_000) { errors.push(`Line ${line}: price is too large.`); return null; }
    return { price, compareAt, stock };
  };

  for (let n = 1; n < table.length; n++) {
    const r = table[n], line = n + 1;
    if (source === 'shopify') {
      const handle = get(r, 'handle').toLowerCase().slice(0, 100);
      if (!handle) { errors.push(`Line ${line}: Handle is empty.`); continue; }
      const d = byKey.get(handle) || newDraft(handle);
      const title = get(r, 'title');
      if (title && !d.title) {
        d.title = title.slice(0, 200); d.slug = handle;
        d.descriptionHtml = get(r, 'body (html)').slice(0, 20000);
        d.description = htmlText(d.descriptionHtml).slice(0, 5000);
        d.vendor = get(r, 'vendor').slice(0, 100);
        d.productType = get(r, 'type', 'product category').slice(0, 100);
        d.tags = get(r, 'tags').slice(0, 2000);
        d.seoTitle = get(r, 'seo title').slice(0, 120);
        d.seoDescription = get(r, 'seo description').slice(0, 300);
        const status = get(r, 'status').toLowerCase();
        // Unknown status / published=0|no read as active: an unpublished
        // Shopify product went live on import. Absent keeps legacy.
        d.status = status === 'archived' ? 'archived'
          : status === 'draft' || falsy(get(r, 'published'))
            || (status !== '' && status !== 'active') ? 'draft' : 'active';
        d.presentFields = ['title','description','descriptionHtml','vendor','productType','tags','seoTitle','seoDescription','status','slug'];
      }
      const imgPos = parseInt(get(r, 'image position'), 10);
      if (get(r, 'image src')) addMedia(d, get(r, 'image src'), get(r, 'image alt text'), Number.isFinite(imgPos) ? imgPos : 0);
      const optionValues: Record<string, string> = {};
      for (let i = 1; i <= 3; i++) {
        const name = get(r, `option${i} name`), value = get(r, `option${i} value`);
        if (value && value.toLowerCase() !== 'default title')
          optionValues[(name && name.toLowerCase() !== 'title' ? name : `Option ${i}`).slice(0, 50)] = value.slice(0, 100);
      }
      const priceRaw = get(r, 'variant price');
      if (priceRaw === '' && !get(r, 'variant sku')) continue; // image-only row
      d._variantRows++;
      const nums = variantNumbers(line, priceRaw, get(r, 'variant compare at price'), get(r, 'variant inventory qty'));
      if (!nums) continue;
      const grams = money(get(r, 'variant grams'));
      const variantTitle = Object.values(optionValues).join(' / ') || 'Default';
      d.variantsExplicit = true; d._variantRows++;
      addVariant(d, {
        title: variantTitle, ...nums, sku: get(r, 'variant sku').slice(0, 100),
        barcode: get(r, 'variant barcode').slice(0, 64),
        image: get(r, 'variant image').slice(0, 2000),
        weightKg: Number.isFinite(grams) && grams > 0 ? grams / 1000 : 0,
        trackStock: get(r, 'variant inventory tracker') !== '',
        backorder: get(r, 'variant inventory policy').toLowerCase() === 'continue' ? 'allow' : 'deny',
        requiresShipping: !falsy(get(r, 'variant requires shipping')),
        active: true, isDefault: d.variants.length === 0, optionValues,
      }, line);
      if (get(r, 'variant image')) addMedia(d, get(r, 'variant image'), d.title, 0, variantTitle);
    } else if (source === 'woocommerce') {
      const type = get(r, 'type').toLowerCase() || 'simple';
      const sku = get(r, 'sku').slice(0, 100);
      if (type === 'variation') {
        const parentRef = get(r, 'parent').replace(/^id:/i, '');
        const d = wooParents.get(parentRef.toLowerCase());
        if (!d) { errors.push(`Line ${line}: variation parent "${get(r, 'parent')}" not found above it — row skipped.`); continue; }
        const sale = get(r, 'sale price'), regular = get(r, 'regular price');
        const nums = variantNumbers(line, sale || regular, sale ? regular : '', get(r, 'stock'));
        if (!nums) continue;
        const optionValues: Record<string, string> = {};
        for (let i = 1; i <= 3; i++) {
          const name = get(r, `attribute ${i} name`), value = get(r, `attribute ${i} value(s)`);
          if (name && value) optionValues[name.slice(0, 50)] = value.split('|')[0].trim().slice(0, 100);
        }
        d.variantsExplicit = true; d._variantRows++;
        addVariant(d, {
          title: Object.values(optionValues).join(' / ') || get(r, 'name').slice(0, 100) || 'Default',
          ...nums, sku, barcode: get(r, 'gtin', 'barcode', '_barcode', 'meta: _barcode', 'meta: _gtin').slice(0, 64),
          image: (get(r, 'images').split(',')[0] || '').trim().slice(0, 2000),
          weightKg: Math.max(0, money(get(r, 'weight')) || 0),
          trackStock: !['no', '0'].includes(get(r, 'manage stock?').toLowerCase()),
          backorder: get(r, 'backorders allowed?').toLowerCase() === 'notify' ? 'allow_notify'
            : truthy(get(r, 'backorders allowed?')) ? 'allow' : 'deny',
          requiresShipping: get(r, 'virtual').toLowerCase() !== 'yes',
          active: true, isDefault: d.variants.length === 0, optionValues,
        }, line);
        continue;
      }
      const name = get(r, 'name');
      if (!name) { errors.push(`Line ${line}: Name is empty.`); continue; }
      if (['grouped', 'external'].includes(type))
        warn(`woo-${type}`, `WooCommerce ${type} products import as simple products (group/affiliate links do not carry over).`);
      const key = (sku || name).toLowerCase();
      if (byKey.has(key)) { errors.push(`Line ${line}: duplicate product "${name}" — row skipped.`); continue; }
      const d = newDraft(key);
      if (sku) wooParents.set(sku.toLowerCase(), d);
      const wooId = get(r, 'id'); if (wooId) wooParents.set(wooId.toLowerCase(), d);
      d.title = name.slice(0, 200);
      d.slug = get(r, 'slug').slice(0, 100);
      d.descriptionHtml = get(r, 'description').slice(0, 20000);
      d.description = htmlText(d.descriptionHtml).slice(0, 5000);
      d.shortDescription = htmlText(get(r, 'short description')).slice(0, 300);
      d.tags = get(r, 'tags').slice(0, 2000);
      d.vendor = get(r, 'brands', 'brand').slice(0, 100);
      const cats = get(r, 'categories').split(',').map(c => c.split('>').map(s => s.trim()).filter(Boolean).pop() || '').filter(Boolean);
      d.collections = [...new Set(cats)].slice(0, 10); d.collection = d.collections[0] || '';
      if (d.collections.length > 1)
        warn('woo-cats', 'A product keeps one collection in Storvia — the first WooCommerce category is assigned.');
      const published = get(r, 'published');
      // Unknown published value read as active; only known published
      // values (or absent legacy) go live, private (-1) stays draft.
      d.status = published === '' || truthy(published) ? 'active' : 'draft';
      const vis = get(r, 'visibility in catalog').toLowerCase();
      // Unknown visibility read as visible; absent/visible legacy only.
      d.visibility = vis === 'hidden' ? 'hidden' : vis === 'catalog' || vis === 'search' ? 'unlisted'
        : vis === '' || vis === 'visible' ? 'visible' : 'hidden';
      d.featured = truthy(get(r, 'is featured?'));
      d.weightKg = Math.max(0, money(get(r, 'weight')) || 0);
      if (d.weightKg) warn('woo-weight', 'WooCommerce weight is imported as kilograms — check the unit matches your old store.');
      d.requiresShipping = get(r, 'virtual').toLowerCase() !== 'yes';
      d.presentFields = ['title','description','descriptionHtml','shortDescription','tags','vendor','status','visibility','featured','collection','weightKg','requiresShipping'];
      for (const url of get(r, 'images').split(',').map(s => s.trim()).filter(Boolean)) addMedia(d, url, d.title, 0);
      for (let i = 1; i <= 3; i++) {
        const attrName = get(r, `attribute ${i} name`);
        if (!attrName || type !== 'variable') continue;
        const values = get(r, `attribute ${i} value(s)`).split('|').map(s => s.trim()).filter(Boolean);
        if (values.length && d.options.length < 3)
          d.options.push({ name: attrName.slice(0, 50), values: values.slice(0, 50).map(value => ({ value: value.slice(0, 100) })) });
      }
      if (type !== 'variable') {
        const sale = get(r, 'sale price'), regular = get(r, 'regular price');
        const nums = variantNumbers(line, sale || regular || '0', sale ? regular : '', get(r, 'stock'));
        if (!nums) { byKey.delete(key); order.splice(order.indexOf(d), 1); continue; }
        addVariant(d, {
          title: 'Default', ...nums, sku, barcode: get(r, 'gtin', 'barcode', '_barcode', 'meta: _barcode', 'meta: _gtin').slice(0, 64),
          image: d.media[0]?.url || '', weightKg: d.weightKg,
          trackStock: !['no', '0', 'false'].includes(get(r, 'manage stock?').toLowerCase()),
          backorder: truthy(get(r, 'backorders allowed?')) ? 'allow' : 'deny',
          requiresShipping: d.requiresShipping, active: true, isDefault: true, optionValues: {},
        }, line);
      }
    } else {
      const title = get(r, 'title');
      const slug = get(r, 'slug').slice(0, 100);
      const key = (slug || get(r, 'sku') || title).toLowerCase();
      if (!key) { errors.push(`Line ${line}: title is empty.`); continue; }
      let d = byKey.get(key);
      const isFirst = !d;
      if (!d) d = newDraft(key);
      if (isFirst || (title && !d.title)) {
        if (!title) { errors.push(`Line ${line}: title is empty.`); continue; }
        const statusRaw = get(r, 'status').toLowerCase();
        if (statusRaw && !['active', 'draft', 'archived'].includes(statusRaw)) {
          errors.push(`Line ${line}: status must be active, draft or archived.`); continue;
        }
        const visibilityRaw = get(r, 'visibility').toLowerCase() || 'visible';
        if (!['visible', 'unlisted', 'hidden'].includes(visibilityRaw)) {
          errors.push(`Line ${line}: visibility must be visible, unlisted or hidden.`); continue;
        }
        const publishRaw = get(r, 'publishat');
        const publishAt = publishRaw ? new Date(publishRaw) : null;
        if (publishAt && isNaN(publishAt.getTime())) {
          errors.push(`Line ${line}: publishAt is not a valid date.`); continue;
        }
        d.title = title.slice(0, 200); d.slug = slug;
        d.descriptionHtml = get(r, 'descriptionhtml').slice(0, 20000);
        d.description = (d.descriptionHtml ? htmlText(d.descriptionHtml) : get(r, 'description')).slice(0, 5000);
        d.shortDescription = get(r, 'shortdescription').slice(0, 300);
        d.tags = get(r, 'tags').slice(0, 2000);
        d.vendor = get(r, 'vendor').slice(0, 100);
        d.productType = get(r, 'producttype').slice(0, 100);
        d.seoTitle = get(r, 'seotitle').slice(0, 120);
        d.seoDescription = get(r, 'seodescription').slice(0, 300);
        d.status = (statusRaw || 'active') as ProductCsvRow['status'];
        d.featured = truthy(get(r, 'featured'));
        d.visibility = visibilityRaw;
        d.publishAt = publishAt ? publishAt.toISOString() : null;
        d.collection = get(r, 'collection').slice(0, 120);
        d.collections = d.collection ? [d.collection] : [];
        d.weightKg = Math.max(0, money(get(r, 'weightkg')) || 0);
        d.requiresShipping = get(r, 'requiresshipping') === '' ? true : truthy(get(r, 'requiresshipping'));
        const fieldCols: [string, string][] = [
          ['title','title'],['description','description'],['descriptionHtml','descriptionhtml'],
          ['shortDescription','shortdescription'],['tags','tags'],['vendor','vendor'],
          ['productType','producttype'],['seoTitle','seotitle'],['seoDescription','seodescription'],
          ['status','status'],['featured','featured'],['visibility','visibility'],
          ['publishAt','publishat'],['collection','collection'],['weightKg','weightkg'],
          ['requiresShipping','requiresshipping'],['slug','slug'],
        ];
        d.presentFields = fieldCols.filter(([, c]) => present(c)).map(([f]) => f);
      }
      const imgPos = parseInt(get(r, 'imageposition'), 10);
      if (get(r, 'image'))
        addMedia(d, get(r, 'image'), get(r, 'imagealt') || d.title, Number.isFinite(imgPos) ? imgPos : 0,
          get(r, 'varianttitle') || undefined);
      const hasVariantCols = present('varianttitle', 'variantsku', 'variantprice');
      const variantTitle = get(r, 'varianttitle');
      if (hasVariantCols && !variantTitle && !get(r, 'variantsku') && !get(r, 'variantbarcode') && get(r, 'variantprice') === '')
        continue; // image-only continuation row
      d._variantRows++; // a failed price/stock row must skip the product, not import it at Rs 0
      const nums = variantNumbers(line,
        get(r, 'variantprice') || get(r, 'price'),
        get(r, 'variantcompareat') || (hasVariantCols ? '' : get(r, 'compareat')),
        get(r, 'variantstock') || (hasVariantCols ? '' : get(r, 'stock')));
      if (!nums) continue;
      const optionValues: Record<string, string> = {};
      for (let i = 1; i <= 3; i++) {
        const name = get(r, `option${i}name`), value = get(r, `option${i}value`);
        if (name && value) optionValues[name.slice(0, 50)] = value.slice(0, 100);
      }
      if (hasVariantCols) d.variantsExplicit = true;
      const backorderRaw = get(r, 'backorder').toLowerCase();
      addVariant(d, {
        title: variantTitle || Object.values(optionValues).join(' / ') || 'Default',
        ...nums,
        sku: (get(r, 'variantsku') || (hasVariantCols ? '' : get(r, 'sku'))).slice(0, 100),
        barcode: get(r, 'variantbarcode', 'barcode').slice(0, 64),
        image: get(r, 'variantimage').slice(0, 2000) || get(r, 'image').slice(0, 2000),
        weightKg: Math.max(0, money(get(r, 'variantweightkg')) || 0),
        trackStock: get(r, 'trackstock') === '' ? true : truthy(get(r, 'trackstock')),
        backorder: ['allow', 'allow_notify'].includes(backorderRaw) ? backorderRaw : 'deny',
        requiresShipping: get(r, 'requiresshipping') === '' ? true : truthy(get(r, 'requiresshipping')),
        active: get(r, 'variantactive') === '' ? true : truthy(get(r, 'variantactive')),
        isDefault: truthy(get(r, 'variantdefault')) || d.variants.length === 0,
        optionValues,
      }, line);
    }
  }

  const rows: ProductCsvRow[] = [];
  for (const d of order) {
    if (!d.title) { errors.push(`"${d.slug || d._key}": no product title row found — skipped.`); continue; }
    if (!d.variants.length) {
      if (source === 'woocommerce' || d._variantRows > 0) {
        if (source === 'woocommerce' && !d._variantRows)
          errors.push(`"${d.title}": variable product with no variation rows — skipped.`);
        continue; // variant errors already reported per line
      }
      d.variants.push({ title: 'Default', price: 0, compareAt: null, stock: 0, sku: '', barcode: '', image: '',
        weightKg: 0, trackStock: true, backorder: 'deny', requiresShipping: true, active: true,
        isDefault: true, position: 0, optionValues: {} });
    }
    d.media.sort((a, b) => a.position - b.position);
    d.media.forEach((m, i) => { m.position = i + 1; });
    const active = d.variants.filter(v => v.active);
    const first = active[0] || d.variants[0];
    d.price = Math.min(...(active.length ? active : d.variants).map(v => v.price));
    d.compareAt = first.compareAt;
    d.stock = d.variants.filter(v => v.active && v.trackStock).reduce((s, v) => s + v.stock, 0);
    d.sku = first.sku;
    d.image = d.media[0]?.url || first.image || '';
    if (!d.weightKg) d.weightKg = first.weightKg || 0;
    const { _key, _variantTitles, _variantSkus, _variantBarcodes, _variantRows, ...row } = d;
    rows.push(row);
  }
  if (!rows.length) return { ok: false, error: errors[0] || 'No valid product rows found.' };
  return {
    ok: true, rows, errors, warnings, source, totalRows: table.length - 1,
    variantCount: rows.reduce((s, r) => s + r.variants.length, 0),
    imageCount: rows.reduce((s, r) => s + r.media.length, 0),
  };
}

/** Export: one row per variant (+ image-only rows for extra gallery images),
 *  formula-safe, BOM+CRLF. Re-importing this file reproduces the catalogue. */
export function productsExportCsv(products: any[]): string {
  const lines: string[] = [PRODUCT_CSV_COLUMNS.join(',')];
  for (const p of products) {
    let media: any[] = [];
    try { media = JSON.parse(p.media || '[]'); } catch { media = []; }
    media = media.filter(m => m && m.kind !== 'external' && m.url);
    if (!media.length && p.image) media = [{ url: p.image, alt: p.title || '' }];
    let options: any[] = [];
    try { options = JSON.parse(p.options || '[]'); } catch { options = []; }
    const variants = (Array.isArray(p.variants) && p.variants.length ? p.variants
      : [{ title: 'Default', price: p.price, compareAt: p.compareAt, stock: p.stock, sku: p.sku, image: p.image }])
      .slice().sort((a: any, b: any) => (a.position || 0) - (b.position || 0));
    const base = (image: any) => [
      p.title, p.description || '', p.price, p.compareAt ?? '', p.stock, p.sku || '', p.status,
      !!p.featured, image?.url || '', p.slug, p.shortDescription || '', p.tags || '', p.vendor || '',
      p.productType || '', p.visibility || 'visible',
      p.publishAt ? new Date(p.publishAt).toISOString() : '', p.descriptionHtml || '',
      p.seoTitle || '', p.seoDescription || '', p.collection?.title || '', p.weightKg || 0,
      p.requiresShipping !== false,
    ];
    variants.forEach((v: any, i: number) => {
      let ov: Record<string, string> = {};
      try { ov = JSON.parse(v.optionValues || '{}'); } catch { ov = {}; }
      const axes = options.length ? options.map((o: any) => o.name) : Object.keys(ov);
      const optCells: string[] = [];
      for (let a = 0; a < 3; a++) optCells.push(axes[a] || '', axes[a] ? ov[axes[a]] || '' : '');
      lines.push([...base(media[i] || media[0]), v.title, v.price, v.compareAt ?? '', v.stock, v.sku || '',
        v.image || '', v.weightKg || 0, v.trackStock !== false, v.backorder || 'deny',
        v.active !== false, !!v.isDefault, v.barcode || '', ...optCells,
        (media[i] || media[0])?.alt || '', media[i] ? i + 1 : (media.length ? 1 : ''),
      ].map(csvCell).join(','));
    });
    for (let i = variants.length; i < media.length; i++)
      lines.push([...base(media[i]), '', '', '', '', '', '', '', '', '', '', '',
        '', '', '', '', '', '', '', media[i].alt || '', i + 1].map(csvCell).join(','));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

export const PRODUCT_CSV_TEMPLATE =
  '\uFEFF' + PRODUCT_CSV_COLUMNS.join(',') + '\r\n' +
  ['Example shirt', 'Soft cotton', 1999, 2499, 10, 'SHIRT-M', 'active', false, '', 'example-shirt',
   '', 'cotton, summer', '', 'Shirts', 'visible', '', '', '', '', 'Clothing', 0.3, true,
   'M', 1999, 2499, 10, 'SHIRT-M', '', 0.3, true, 'deny', true, true, '5901234123457',
   'Size', 'M', '', '', '', '', 'Example shirt front', 1].map(csvCell).join(',') + '\r\n';
