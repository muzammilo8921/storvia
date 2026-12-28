// Customer CSV import/export (FEATURE-PARITY §06 A15/A16).
// One column set both ways: an export can be edited and re-imported.
// Import upserts by email (per store); Shopify and WooCommerce customer
// exports also accepted (billing_* / user_email columns). Marketing-consent
// columns have no Storvia field and are reported as a preview warning.
// Reuses the RFC-4180-ish parser + formula-safe csvCell from existing code.
import { parseCsv, type CsvSource } from './product-csv';
import { csvCell } from './sanitize';
import { normalizeTags, builtinSegment } from './customer-segments';

export const CUSTOMER_CSV_COLUMNS = [
  'name', 'email', 'phone', 'address', 'city', 'tags', 'note',
  'orders', 'totalSpent', 'avgOrder', 'points', 'segment', 'lastOrderAt', 'joinedAt',
] as const;
export const CUSTOMER_IMPORT_MAX_ROWS = 2000;
export const CUSTOMER_IMPORT_MAX_BYTES = 2_000_000;

export type CustomerCsvRow = {
  name: string; email: string; phone: string; address: string; city: string;
  tags: string[]; note: string;
};

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Parse + validate. Bad rows reported with line numbers, never dropped silently.
 *  Duplicate emails in one file: last row wins (counted in `duplicates`). */
export function parseCustomerCsv(text: string):
  | { ok: true; rows: CustomerCsvRow[]; errors: string[]; duplicates: number;
      source: CsvSource; warnings: string[]; totalRows: number }
  | { ok: false; error: string } {
  if (new TextEncoder().encode(text).length > CUSTOMER_IMPORT_MAX_BYTES)
    return { ok: false, error: 'CSV file is too large (max 2 MB).' };
  const table = parseCsv(text);
  if (table.length < 2) return { ok: false, error: 'CSV needs a header row plus at least one customer row.' };
  const header = table[0].map((h) => h.trim().toLowerCase());
  const idx = (n: string) => header.indexOf(n.toLowerCase());
  // Shopify: First Name/Last Name/Email/Default Address *. WooCommerce:
  // user_email + billing_first_name/billing_phone/billing_address_1…
  const woo = idx('user_email') !== -1 || idx('billing_email') !== -1 || idx('billing_first_name') !== -1;
  const shopify = !woo && idx('first name') !== -1 && idx('email') !== -1;
  const source: CsvSource = woo ? 'woocommerce' : shopify ? 'shopify' : 'storvia';
  const warnings: string[] = [];
  if (['accepts email marketing', 'accepts sms marketing', 'email marketing: status'].some(c => idx(c) !== -1))
    warnings.push('Marketing-consent columns have no Storvia field yet and will not be imported — do not email these customers without their consent.');
  const col = (name: string, aliases: string[] = []) => {
    const direct = idx(name); if (direct !== -1) return direct;
    for (const a of aliases) { const i = idx(a); if (i !== -1) return i; }
    return -1;
  };
  if (col('email', ['user_email', 'billing_email']) === -1)
    return { ok: false, error: `CSV header must include email. Columns: ${CUSTOMER_CSV_COLUMNS.join(',')} (Shopify and WooCommerce customer CSV also work).` };
  if (table.length - 1 > CUSTOMER_IMPORT_MAX_ROWS)
    return { ok: false, error: `Too many rows (${table.length - 1}). Maximum ${CUSTOMER_IMPORT_MAX_ROWS} per import.` };
  const get = (r: string[], name: string, aliases: string[] = []) => {
    const i = col(name, aliases); return i === -1 ? '' : String(r[i] ?? '').trim();
  };
  const byEmail = new Map<string, CustomerCsvRow>();
  const errors: string[] = []; let duplicates = 0;
  for (let n = 1; n < table.length; n++) {
    const r = table[n], line = n + 1;
    const email = get(r, 'email', ['user_email', 'billing_email']).toLowerCase().trim().replace(/\.+$/,'');
    if (!EMAIL_RE.test(email)) { errors.push(`Line ${line}: invalid email "${email}".`); continue; }
    let name = get(r, 'name', ['display_name']);
    if (!name) name = [get(r, 'first name', ['first_name', 'billing_first_name']),
      get(r, 'last name', ['last_name', 'billing_last_name'])].filter(Boolean).join(' ');
    if (!name) name = email.split('@')[0];
    const row: CustomerCsvRow = {
      name: name.slice(0, 120), email,
      phone: get(r, 'phone', ['billing_phone']).slice(0, 40),
      address: [get(r, 'address', ['default address address1', 'billing_address_1']),
        get(r, 'default address address2', ['billing_address_2'])].filter(Boolean).join(', ').slice(0, 500),
      city: get(r, 'city', ['default address city', 'billing_city']).slice(0, 120),
      tags: normalizeTags(get(r, 'tags', ['customer_tags'])),
      note: get(r, 'note', ['description', 'customer_note']).slice(0, 2000),
    };
    const prev = byEmail.get(email);
    if (prev) {
      duplicates++;
      // Merge duplicates: later non-empty cells win, blanks never erase.
      byEmail.set(email, {
        name: row.name || prev.name, email,
        phone: row.phone || prev.phone, address: row.address || prev.address,
        city: row.city || prev.city, note: row.note || prev.note,
        tags: normalizeTags([...prev.tags, ...row.tags]),
      });
    } else byEmail.set(email, row);
  }
  const rows = [...byEmail.values()];
  if (!rows.length) return { ok: false, error: errors[0] || 'No valid customer rows found.' };
  return { ok: true, rows, errors, duplicates, source, warnings, totalRows: table.length - 1 };
}

export type CustomerExportRow = {
  name: string; email: string; phone: string; address: string; city: string;
  tags: string[]; note: string; points: number; createdAt: string;
  ordersCount: number; totalSpent: number; avgOrder: number; lastOrderAt: string | null;
};

/** Export CSV: formula-safe cells, BOM+CRLF for Excel (Urdu names). */
export function customersExportCsv(rows: CustomerExportRow[]): string {
  const lines = rows.map((c) => [
    c.name, c.email, c.phone, c.address, c.city, c.tags.join(', '), c.note,
    c.ordersCount, Number(c.totalSpent.toFixed(2)), Number(c.avgOrder.toFixed(2)),
    c.points, builtinSegment(c), c.lastOrderAt || '', c.createdAt,
  ].map(csvCell).join(','));
  return '\uFEFF' + [CUSTOMER_CSV_COLUMNS.join(','), ...lines].join('\r\n') + '\r\n';
}

/** Sample/template CSV the seller can download and fill. */
export const CUSTOMER_CSV_TEMPLATE =
  '\uFEFFname,email,phone,address,city,tags,note\r\n' +
  'Ayesha Khan,ayesha@example.com,03001234567,"House 1, Street 2",Lahore,"vip, wholesale",Prefers COD\r\n';
