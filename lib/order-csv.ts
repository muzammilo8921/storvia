// Order CSV import/export/migration (FEATURE-PARITY §03 #11, §01 E1/E2).
// Storvia export = one row per line item, order fields repeated, so it
// re-imports losslessly. Shopify order exports and WooCommerce order
// exports (core/plugin column names) group by order number/name; every
// line-item row becomes an item. Import never decrements stock unless
// the seller explicitly asks (route option) — migrated orders are history.
import { parseCsv, type CsvSource } from './product-csv';
import { csvCell } from './sanitize';

export const ORDER_CSV_COLUMNS = [
  'number', 'name', 'email', 'phone', 'address', 'city', 'province', 'postalCode',
  'status', 'paymentMethod', 'paymentStatus', 'currency', 'channel', 'tags',
  'subtotal', 'discount', 'shipping', 'tax', 'total', 'discountCode', 'note', 'createdAt',
  'itemTitle', 'itemVariant', 'itemSku', 'itemPrice', 'itemQuantity',
] as const;
export const ORDER_IMPORT_MAX_ROWS = 5000;
export const ORDER_IMPORT_MAX_BYTES = 2_000_000;

export type OrderCsvItem = { title: string; variant: string; sku: string; price: number; quantity: number };
export type OrderCsvRow = {
  number: string; name: string; email: string; phone: string; address: string;
  city: string; province: string; postalCode: string; status: string;
  paymentMethod: string; paymentStatus: string; currency: string; tags: string[];
  subtotal: number; discount: number; shipping: number; tax: number; total: number;
  discountCode: string; note: string; createdAt: string | null; items: OrderCsvItem[];
};

// Strict numeric cell (same rule as product-csv): optional currency
// prefix/suffix + commas allowed, anything else is NaN. The old
// strip-everything version turned "12abc34" into 1234 and "1e5" into 15.
const money = (v: string) => {
  const cleaned = String(v).trim().replace(/,/g, '')
    .replace(/^(?:rs\.?|pkr|usd|\$|€|£)\s*/i, '').replace(/\s*(?:rs\.?|pkr|usd)$/i, '');
  if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) return NaN;
  const n = Number(cleaned);
  // dec29-next60: overflow (Infinity) / underflow (nonzero -> 0 = free
  // product / zeroed order total) cells are corrupt, callers error.
  return Number.isFinite(n) && !(n === 0 && /[1-9]/.test(cleaned)) ? n : NaN;
};
// Strict whole quantity: parseInt("2abc")===2 / parseInt("2.9")===2 must
// not silently become a stock-moving quantity.
const qtyInt = (v: string) => { const s = String(v).trim();
  if (!/^\d+$/.test(s)) return NaN;
  const n = parseInt(s, 10); return Number.isFinite(n) ? n : NaN; }; // dec29-next60 overflow
export const ORDER_IMPORT_MAX_ITEMS_PER_ORDER = 500;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const ORDER_IMPORT_STATUSES = ['pending', 'confirmed', 'ready_for_pickup', 'shipped',
  'delivered', 'cancelled', 'refunded', 'returned', 'partially_refunded'] as const;

export function parseOrderCsv(text: string):
  | { ok: true; rows: OrderCsvRow[]; errors: string[]; warnings: string[]; source: CsvSource;
      totalRows: number; itemCount: number; grandTotal: number;
      /** Extra file rows whose order number was already seen (line-item
          rows, or a duplicated order): merged into the first occurrence,
          never imported as a second order. */
      mergedDuplicateRows: number }
  | { ok: false; error: string } {
  if (new TextEncoder().encode(text).length > ORDER_IMPORT_MAX_BYTES)
    return { ok: false, error: 'CSV is too large (max 2 MB).' };
  const table = parseCsv(text);
  if (table.length < 2) return { ok: false, error: 'CSV needs a header row plus at least one order row.' };
  if (table.length - 1 > ORDER_IMPORT_MAX_ROWS)
    return { ok: false, error: `Too many rows (${table.length - 1}). Maximum ${ORDER_IMPORT_MAX_ROWS} per import.` };
  const header = table[0].map(h => h.trim().toLowerCase());
  const idx = (name: string) => header.indexOf(name.toLowerCase());
  const has = (...names: string[]) => names.some(n => idx(n) !== -1);
  const source: CsvSource =
    has('lineitem name', 'financial status') && has('name') ? 'shopify'
    : has('order_number', 'billing_email', 'order_id') ? 'woocommerce'
    : 'storvia';
  const get = (r: string[], ...names: string[]) => {
    for (const n of names) { const i = idx(n); if (i !== -1) return String(r[i] ?? '').trim(); }
    return '';
  };
  if (source === 'storvia' && !has('number', 'email'))
    return { ok: false, error: `CSV header must include number and email (Shopify and WooCommerce order CSV also work). Columns: ${ORDER_CSV_COLUMNS.join(',')}` };

  const errors: string[] = [], warnings: string[] = [];
  const warnOnce = new Set<string>();
  const warn = (key: string, msg: string) => { if (!warnOnce.has(key)) { warnOnce.add(key); warnings.push(msg); } };
  if (source === 'shopify' && has('lineitem requires shipping', 'tax 1 value'))
    warn('shopify-tax', 'Per-line tax/shipping flags are folded into the order tax/shipping totals.');
  if (source === 'woocommerce' && has('coupon_items', 'fee_items', 'shipping_items'))
    warn('woo-items', 'Coupon/fee/shipping item detail is folded into discount/shipping totals.');

  const byNumber = new Map<string, OrderCsvRow>();
  const order: OrderCsvRow[] = [];
  let mergedDuplicateRows = 0;

  for (let n = 1; n < table.length; n++) {
    const r = table[n], line = n + 1;
    let f: Partial<OrderCsvRow> & { number: string } = { number: '' };
    let item: OrderCsvItem | null = null;
    const num = (label: string, raw: string) => {
      if (raw === '') return 0;
      const v = money(raw);
      if (!Number.isFinite(v) || v < 0 || v > 100_000_000) { errors.push(`Line ${line}: ${label} must be between 0 and 100,000,000.`); return NaN; }
      return Math.round(v * 100) / 100;
    };

    if (source === 'shopify') {
      const number = get(r, 'name').replace(/^#/, '').slice(0, 60);
      if (!number) { errors.push(`Line ${line}: order Name is empty.`); continue; }
      const financial = get(r, 'financial status').toLowerCase();
      const fulfilment = get(r, 'fulfillment status').toLowerCase();
      const cancelled = get(r, 'cancelled at') !== '';
      f = {
        number,
        name: (get(r, 'shipping name') || get(r, 'billing name')).slice(0, 120),
        email: get(r, 'email').toLowerCase().trim().replace(/\.+$/,'').slice(0, 254),
        phone: (get(r, 'shipping phone') || get(r, 'billing phone') || get(r, 'phone')).slice(0, 40),
        address: [get(r, 'shipping street') || get(r, 'billing street'),
          get(r, 'shipping address2') || get(r, 'billing address2')].filter(Boolean).join(', ').slice(0, 500),
        city: (get(r, 'shipping city') || get(r, 'billing city')).slice(0, 120),
        province: (get(r, 'shipping province') || get(r, 'billing province')).slice(0, 120),
        postalCode: (get(r, 'shipping zip') || get(r, 'billing zip')).slice(0, 30),
        status: cancelled ? 'cancelled' : financial === 'refunded' ? 'refunded'
          : financial === 'partially_refunded' ? 'partially_refunded'
          : fulfilment === 'fulfilled' ? 'shipped'
          : financial === 'paid' ? 'confirmed' : 'pending',
        paymentStatus: financial === 'paid' ? 'paid' : financial === 'refunded' ? 'refunded'
          : financial === 'partially_refunded' ? 'partially_refunded'
          : financial === 'voided' ? 'voided' : 'pending',
        paymentMethod: (get(r, 'payment method', 'gateway') || 'imported').slice(0, 60),
        currency: (get(r, 'currency') || 'PKR').slice(0, 10),
        tags: get(r, 'tags').split(',').map(s => s.trim().slice(0, 50)).filter(Boolean).slice(0, 20),
        subtotal: num('Subtotal', get(r, 'subtotal')), discount: num('Discount Amount', get(r, 'discount amount')),
        shipping: num('Shipping', get(r, 'shipping')), tax: num('Taxes', get(r, 'taxes')),
        total: num('Total', get(r, 'total')), discountCode: get(r, 'discount code').slice(0, 60),
        note: get(r, 'notes', 'note attributes').slice(0, 2000),
        createdAt: get(r, 'created at') || null,
      };
      const qty = qtyInt(get(r, 'lineitem quantity'));
      if (get(r, 'lineitem name')) {
        const price = num('Lineitem price', get(r, 'lineitem price'));
        if (Number.isNaN(price)) continue;
        item = { title: get(r, 'lineitem name').slice(0, 200), variant: get(r, 'lineitem variant').slice(0, 100),
          sku: get(r, 'lineitem sku').slice(0, 100), price,
          quantity: Number.isFinite(qty) && qty > 0 ? Math.min(qty, 100000) : 1 };
      }
    } else if (source === 'woocommerce') {
      const number = get(r, 'order_number', 'order_id').replace(/^#/, '').slice(0, 60);
      if (!number) { errors.push(`Line ${line}: order_number is empty.`); continue; }
      const rawStatus = get(r, 'status', 'order_status').toLowerCase().replace(/^wc-/, '');
      const statusMap: Record<string, string> = {
        completed: 'delivered', processing: 'confirmed', 'on-hold': 'pending', pending: 'pending',
        cancelled: 'cancelled', refunded: 'refunded', failed: 'cancelled', shipped: 'shipped',
        'checkout-draft': 'pending',
      };
      if (rawStatus === 'trash') { errors.push(`Line ${line}: trashed WooCommerce order skipped.`); continue; }
      if (rawStatus && !statusMap[rawStatus]) warn('woo-status', `Unknown WooCommerce status "${rawStatus}" imports as pending.`);
      const name = [get(r, 'billing_first_name'), get(r, 'billing_last_name')].filter(Boolean).join(' ')
        || [get(r, 'shipping_first_name'), get(r, 'shipping_last_name')].filter(Boolean).join(' ');
      f = {
        number, name: name.slice(0, 120),
        email: get(r, 'billing_email', 'customer_email', 'email').toLowerCase().trim().replace(/\.+$/,'').slice(0, 254),
        phone: get(r, 'billing_phone', 'phone').slice(0, 40),
        address: [get(r, 'billing_address_1') || get(r, 'shipping_address_1'),
          get(r, 'billing_address_2') || get(r, 'shipping_address_2')].filter(Boolean).join(', ').slice(0, 500),
        city: (get(r, 'billing_city') || get(r, 'shipping_city')).slice(0, 120),
        province: (get(r, 'billing_state') || get(r, 'shipping_state')).slice(0, 120),
        postalCode: (get(r, 'billing_postcode') || get(r, 'shipping_postcode')).slice(0, 30),
        status: statusMap[rawStatus] || 'pending',
        paymentStatus: ['completed', 'processing'].includes(rawStatus) ? 'paid'
          : rawStatus === 'refunded' ? 'refunded' : 'pending',
        paymentMethod: (get(r, 'payment_method_title', 'payment_method') || 'imported').slice(0, 60),
        currency: (get(r, 'order_currency', 'currency') || 'PKR').slice(0, 10),
        tags: [],
        subtotal: num('order_subtotal', get(r, 'order_subtotal', 'cart_subtotal')),
        discount: num('cart_discount', get(r, 'cart_discount', 'discount_total', 'order_discount')),
        shipping: num('order_shipping', get(r, 'order_shipping', 'shipping_total')),
        tax: num('order_tax', get(r, 'order_tax', 'tax_total')),
        total: num('order_total', get(r, 'order_total', 'total')),
        discountCode: get(r, 'coupon_codes', 'discount_code').slice(0, 60),
        note: get(r, 'customer_note', 'order_notes', 'note').slice(0, 2000),
        createdAt: get(r, 'order_date', 'date_created', 'created_at') || null,
      };
      // Item shapes: explicit item_* columns, or the plugin line_items blob
      // "name:X|quantity:2|total:100;name:Y|quantity:1|total:50".
      if (get(r, 'item_name', 'product_name', 'line_item_name')) {
        const price = num('item price', get(r, 'item_price', 'product_price', 'line_item_price'));
        const qty = qtyInt(get(r, 'item_quantity', 'quantity', 'line_item_quantity'));
        if (Number.isNaN(price)) continue;
        item = { title: get(r, 'item_name', 'product_name', 'line_item_name').slice(0, 200),
          variant: get(r, 'item_variant', 'variation').slice(0, 100),
          sku: get(r, 'item_sku', 'sku').slice(0, 100), price,
          quantity: Number.isFinite(qty) && qty > 0 ? Math.min(qty, 100000) : 1 };
      } else if (get(r, 'line_items')) {
        const existing = byNumber.get(number.toLowerCase());
        const target = existing || (f as OrderCsvRow);
        const parsedItems: OrderCsvItem[] = [];
        for (const seg of get(r, 'line_items').split(';').map(s => s.trim()).filter(Boolean)) {
          if (parsedItems.length >= ORDER_IMPORT_MAX_ITEMS_PER_ORDER) {
            warn('items-cap', `Orders keep at most ${ORDER_IMPORT_MAX_ITEMS_PER_ORDER} line items — extra items were not imported.`);
            break;
          }
          const kv: Record<string, string> = {};
          for (const part of seg.split('|')) {
            const i = part.indexOf(':');
            if (i > 0) kv[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim();
          }
          // Strict qty/price: a negative quantity here would turn the
          // route's conditional stock decrement into a stock INCREMENT.
          const rawQty = qtyInt(kv.quantity || '1');
          const qty = Number.isFinite(rawQty) && rawQty > 0 ? Math.min(rawQty, 100000) : 1;
          const total = money(kv.total || kv.subtotal || '');
          const price = Number.isFinite(total) && total >= 0
            ? Math.min(100_000_000, Math.round((total / qty) * 100) / 100) : 0;
          parsedItems.push({ title: (kv.name || 'Item').slice(0, 200), variant: '',
            sku: (kv.sku || '').slice(0, 100), price, quantity: qty });
        }
        if (existing) {
          mergedDuplicateRows++;
          if ((f.email && existing.email && f.email !== existing.email)
              || (f.total && existing.total && f.total !== existing.total))
            warn(`dup-${number.toLowerCase()}`,
              `Order ${existing.number}: repeated rows in the file disagree (email/total) — first row kept, items merged, no second order created.`);
          existing.items.push(...parsedItems.slice(0,
            Math.max(0, ORDER_IMPORT_MAX_ITEMS_PER_ORDER - existing.items.length))); continue;
        }
        (f as OrderCsvRow).items = parsedItems;
      }
    } else {
      const number = get(r, 'number').replace(/^#/, '').slice(0, 60);
      if (!number) { errors.push(`Line ${line}: number is empty.`); continue; }
      const status = get(r, 'status').toLowerCase() || 'pending';
      if (!(ORDER_IMPORT_STATUSES as readonly string[]).includes(status)) {
        errors.push(`Line ${line}: status must be one of ${ORDER_IMPORT_STATUSES.join(', ')}.`); continue;
      }
      const paymentStatusRaw = (get(r, 'paymentstatus') || 'pending').toLowerCase();
      const paymentStatus = ['paid', 'pending', 'refunded', 'partially_refunded', 'voided', 'failed']
        .includes(paymentStatusRaw) ? paymentStatusRaw : 'pending';
      if (paymentStatus !== paymentStatusRaw)
        warn('payment-status', `Unknown paymentStatus "${paymentStatusRaw.slice(0, 30)}" imports as pending.`);
      f = {
        number, name: get(r, 'name').slice(0, 120), email: get(r, 'email').toLowerCase().trim().replace(/\.+$/,'').slice(0, 254),
        phone: get(r, 'phone').slice(0, 40), address: get(r, 'address').slice(0, 500),
        city: get(r, 'city').slice(0, 120), province: get(r, 'province').slice(0, 120),
        postalCode: get(r, 'postalcode').slice(0, 30), status,
        paymentMethod: (get(r, 'paymentmethod') || 'cod').slice(0, 60),
        paymentStatus,
        currency: (get(r, 'currency') || 'PKR').slice(0, 10),
        tags: get(r, 'tags').split(/[;,]/).map(s => s.trim().slice(0, 50)).filter(Boolean).slice(0, 20),
        subtotal: num('subtotal', get(r, 'subtotal')), discount: num('discount', get(r, 'discount')),
        shipping: num('shipping', get(r, 'shipping')), tax: num('tax', get(r, 'tax')),
        total: num('total', get(r, 'total')), discountCode: get(r, 'discountcode').slice(0, 60),
        note: get(r, 'note').slice(0, 2000), createdAt: get(r, 'createdat') || null,
      };
      if (get(r, 'itemtitle')) {
        const price = num('itemPrice', get(r, 'itemprice'));
        const qty = qtyInt(get(r, 'itemquantity'));
        if (Number.isNaN(price)) continue;
        if (get(r, 'itemquantity') && (!Number.isFinite(qty) || qty <= 0)) {
          errors.push(`Line ${line}: itemQuantity must be 1 or more.`); continue;
        }
        item = { title: get(r, 'itemtitle').slice(0, 200), variant: get(r, 'itemvariant').slice(0, 100),
          sku: get(r, 'itemsku').slice(0, 100), price,
          quantity: Number.isFinite(qty) && qty > 0 ? Math.min(qty, 100000) : 1 };
      }
    }

    if ([f.subtotal, f.discount, f.shipping, f.tax, f.total].some(v => Number.isNaN(v))) continue;
    const key = f.number.toLowerCase();
    const existing = byNumber.get(key);
    if (existing) {
      // Repeated number = another line-item row (normal) or a duplicated
      // order in the file: merge items into the first occurrence only.
      // If the repeated header disagrees, the first row wins and we say so.
      mergedDuplicateRows++;
      if ((f.email && existing.email && f.email !== existing.email)
          || (f.total && existing.total && f.total !== existing.total)
          || (f.status && existing.status && f.status !== existing.status)
          || (f.paymentStatus && existing.paymentStatus && f.paymentStatus !== existing.paymentStatus)
          || (f.currency && existing.currency && f.currency !== existing.currency))
        warn(`dup-${key}`,
          `Order ${existing.number}: repeated rows in the file disagree (email/total/status) — first row kept, items merged, no second order created.`);
      if (item && existing.items.length < ORDER_IMPORT_MAX_ITEMS_PER_ORDER) existing.items.push(item);
      else if (item) warn('items-cap', `Orders keep at most ${ORDER_IMPORT_MAX_ITEMS_PER_ORDER} line items — extra items were not imported.`);
      continue;
    }
    if (!EMAIL_RE.test(f.email || '')) {
      errors.push(`Line ${line}: order ${f.number} has an invalid email "${f.email || ''}".`); continue;
    }
    let createdAt: string | null = null;
    if (f.createdAt) {
      const d = new Date(f.createdAt);
      if (isNaN(d.getTime())) warn('bad-date', `Some order dates could not be read and import as today (e.g. order ${f.number}).`);
      // Future-dated history would distort analytics/delivered dates.
      else if (d.getTime() > Date.now() + 86400_000)
        warn('future-date', `Some order dates are in the future and import as today (e.g. order ${f.number}).`);
      else createdAt = d.toISOString();
    }
    const row: OrderCsvRow = {
      number: f.number, name: f.name || (f.email || '').split('@')[0], email: f.email || '',
      phone: f.phone || '', address: f.address || '', city: f.city || '',
      province: f.province || '', postalCode: f.postalCode || '', status: f.status || 'pending',
      paymentMethod: f.paymentMethod || 'imported', paymentStatus: f.paymentStatus || 'pending',
      currency: f.currency || 'PKR', tags: f.tags || [],
      subtotal: f.subtotal || 0, discount: f.discount || 0, shipping: f.shipping || 0,
      tax: f.tax || 0, total: f.total || 0, discountCode: f.discountCode || '',
      note: f.note || '', createdAt, items: (f as OrderCsvRow).items || [],
    };
    if (item) row.items.push(item);
    byNumber.set(key, row); order.push(row);
  }

  for (const row of order) {
    const itemsTotal = row.items.reduce((s, i) => s + i.price * i.quantity, 0);
    if (!row.subtotal && itemsTotal) row.subtotal = Math.round(itemsTotal * 100) / 100;
    const computed = Math.round((row.subtotal - row.discount + row.shipping + row.tax) * 100) / 100;
    if (!row.total && computed > 0) row.total = computed;
    else if (row.total && computed > 0 && Math.abs(row.total - computed) > 0.51)
      warnings.push(`Order ${row.number}: total ${row.total} differs from subtotal-discount+shipping+tax (${computed}) — the file total is kept.`);
    if (!row.items.length)
      warnings.push(`Order ${row.number} has no line items in the file — it imports as totals-only history.`);
  }
  if (!order.length) return { ok: false, error: errors[0] || 'No valid order rows found.' };
  return {
    ok: true, rows: order, errors, warnings: warnings.slice(0, 30), source,
    totalRows: table.length - 1, mergedDuplicateRows,
    itemCount: order.reduce((s, r) => s + r.items.length, 0),
    grandTotal: Math.round(order.reduce((s, r) => s + r.total, 0) * 100) / 100,
  };
}

/** Export: one row per line item (totals-only orders get one item-less row). */
export function ordersExportCsv(orders: any[]): string {
  const lines: string[] = [ORDER_CSV_COLUMNS.join(',')];
  for (const o of orders) {
    let tags: string[] = [];
    try { tags = JSON.parse(o.tags || '[]'); } catch { tags = []; }
    const base = [o.number, o.name, o.email, o.phone || '', o.address || '', o.city || '',
      o.province || '', o.postalCode || '', o.status, o.paymentMethod, o.paymentStatus || 'pending',
      o.currency || 'PKR', o.channel || 'online', Array.isArray(tags) ? tags.join('; ') : '',
      o.subtotal, o.discount, o.shipping, o.tax, o.total, o.discountCode || '', o.note || '',
      o.createdAt ? new Date(o.createdAt).toISOString() : ''];
    const items = Array.isArray(o.items) && o.items.length ? o.items : [null];
    for (const i of items)
      lines.push([...base, i?.title || '', i?.variant || '', i?.sku || '', i ? i.price : '', i ? i.quantity : '']
        .map(csvCell).join(','));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

export const ORDER_CSV_TEMPLATE =
  '\uFEFF' + ORDER_CSV_COLUMNS.join(',') + '\r\n' +
  ['1001', 'Ayesha Khan', 'ayesha@example.com', '03001234567', 'House 1, Street 2', 'Lahore', 'Punjab', '54000',
   'delivered', 'cod', 'paid', 'PKR', 'import', '', 1999, 0, 250, 0, 2249, '', '', '2026-01-15T10:00:00Z',
   'Example shirt', 'M', 'SHIRT-M', 1999, 1].map(csvCell).join(',') + '\r\n';
