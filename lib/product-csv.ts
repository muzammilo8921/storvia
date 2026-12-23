// Product CSV import/export: one column set both ways so an export can be
// edited in a spreadsheet and re-imported. Parser is RFC-4180-ish (quoted
// cells, doubled quotes, CRLF, BOM) — no dependency.

export const PRODUCT_CSV_COLUMNS = [
  'title', 'description', 'price', 'compareAt', 'stock', 'sku', 'status', 'featured', 'image', 'slug',
  'shortDescription', 'tags', 'vendor', 'productType', 'visibility', 'publishAt', 'descriptionHtml', 'seoTitle', 'seoDescription',
] as const;

export const PRODUCT_IMPORT_MAX_ROWS = 500;
export const PRODUCT_IMPORT_MAX_BYTES = 1_000_000;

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

export type ProductCsvRow = {
  title: string; description: string; price: number; compareAt: number | null;
  stock: number; sku: string; status: 'active' | 'draft' | 'archived'; featured: boolean;
  image: string; slug: string; shortDescription: string; tags: string;
  vendor: string; productType: string; visibility: string;
  publishAt: string | null; descriptionHtml: string; seoTitle: string; seoDescription: string;
};

/** Parse + validate import rows. Bad rows are reported, never silently dropped. */
export function parseProductCsv(text: string):
  | { ok: true; rows: ProductCsvRow[]; errors: string[] }
  | { ok: false; error: string } {
  const table = parseCsv(text);
  if (table.length < 2) return { ok: false, error: 'CSV needs a header row plus at least one product row.' };
  const header = table[0].map(h => h.trim().toLowerCase());
  const idx = (name: string) => header.indexOf(name.toLowerCase());
  // Shopify product export columns map onto Storvia columns (migration path).
  const shopify = idx('handle') !== -1 && idx('variant price') !== -1;
  const ALIAS: Record<string, string[]> = shopify ? {
    title: ['title'], description: ['body (html)'], price: ['variant price'],
    compareAt: ['variant compare at price'], stock: ['variant inventory qty'],
    sku: ['variant sku'], status: ['status'], image: ['image src'], slug: ['handle'],
    tags: ['tags'], vendor: ['vendor'], productType: ['type'],
    seoTitle: ['seo title'], seoDescription: ['seo description'],
  } : {};
  const col = (name: string) => {
    const direct = idx(name); if (direct !== -1) return direct;
    for (const a of ALIAS[name] || []) { const i = idx(a); if (i !== -1) return i; }
    return -1;
  };
  if (col('title') === -1 || col('price') === -1)
    return { ok: false, error: `CSV header must include title and price (Shopify product CSV also works). Columns: ${PRODUCT_CSV_COLUMNS.join(',')}` };
  if (table.length - 1 > PRODUCT_IMPORT_MAX_ROWS)
    return { ok: false, error: `Too many rows (${table.length - 1}). Maximum ${PRODUCT_IMPORT_MAX_ROWS} per import.` };
  const get = (r: string[], name: string) => {
    const i = col(name); return i === -1 ? '' : String(r[i] ?? '').trim();
  };
  const seenHandles = new Set<string>();
  const rows: ProductCsvRow[] = [], errors: string[] = [];
  for (let n = 1; n < table.length; n++) {
    const r = table[n], line = n + 1;
    if (shopify) {
      const handle = get(r, 'slug').toLowerCase();
      if (handle && seenHandles.has(handle)) continue; // extra variant/image row
      if (handle) seenHandles.add(handle);
    }
    const title = get(r, 'title').slice(0, 200);
    const price = Number(get(r, 'price'));
    if (!title) { errors.push(`Line ${line}: title is empty.`); continue; }
    if (!Number.isFinite(price) || price < 0) { errors.push(`Line ${line}: price must be 0 or more.`); continue; }
    const compareRaw = get(r, 'compareAt');
    const compareAt = compareRaw === '' ? null : Number(compareRaw);
    if (compareAt !== null && (!Number.isFinite(compareAt) || compareAt < 0)) {
      errors.push(`Line ${line}: compareAt must be 0 or more, or blank.`); continue;
    }
    const stockRaw = get(r, 'stock');
    const stock = stockRaw === '' ? 0 : Math.floor(Number(stockRaw));
    if (!Number.isFinite(stock) || stock < 0) { errors.push(`Line ${line}: stock must be 0 or more.`); continue; }
    const statusRaw = get(r, 'status').toLowerCase();
    if (statusRaw && !['active', 'draft', 'archived'].includes(statusRaw)) {
      errors.push(`Line ${line}: status must be active, draft or archived.`); continue;
    }
    const visibilityRaw = get(r, 'visibility').toLowerCase() || 'visible';
    if (!['visible', 'unlisted', 'hidden'].includes(visibilityRaw)) {
      errors.push(`Line ${line}: visibility must be visible, unlisted or hidden.`); continue;
    }
    const publishRaw = get(r, 'publishAt');
    const publishAt = publishRaw ? new Date(publishRaw) : null;
    if (publishAt && isNaN(publishAt.getTime())) {
      errors.push(`Line ${line}: publishAt is not a valid date.`); continue;
    }
    // Shopify Body (HTML) / our descriptionHtml keep rich text (sanitized on save).
    const rawHtml = get(r, 'descriptionHtml') || (shopify ? get(r, 'description') : '');
    rows.push({
      title, price, compareAt, stock,
      description: get(r, 'description').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 5000),
      sku: get(r, 'sku').slice(0, 100),
      status: (statusRaw || 'active') as ProductCsvRow['status'],
      featured: ['true', 'yes', '1'].includes(get(r, 'featured').toLowerCase()),
      image: get(r, 'image').slice(0, 2000),
      slug: get(r, 'slug').slice(0, 100),
      shortDescription: get(r, 'shortDescription').slice(0, 300),
      tags: get(r, 'tags').slice(0, 2000),
      vendor: get(r, 'vendor').slice(0, 100),
      productType: get(r, 'productType').slice(0, 100),
      visibility: visibilityRaw,
      publishAt: publishAt ? publishAt.toISOString() : null,
      descriptionHtml: rawHtml.slice(0, 20000),
      seoTitle: get(r, 'seoTitle').slice(0, 120), seoDescription: get(r, 'seoDescription').slice(0, 300),
    });
  }
  if (!rows.length) return { ok: false, error: errors[0] || 'No valid product rows found.' };
  return { ok: true, rows, errors };
}
