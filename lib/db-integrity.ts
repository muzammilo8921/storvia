/**
 * Database schema integrity (Agent 100).
 *
 * Why this exists: prisma/schema.prisma declares 24 models, but the live
 * SQLite file (prisma/dev.db) was missing SupportTicket/SupportMessage
 * (added by a parallel agent, `prisma db push` never re-run) — every query
 * against those models would throw "table does not exist" at runtime while
 * the build still passed. There is also no migrations/ folder, so drift is
 * otherwise invisible. This module makes drift + data corruption detectable
 * in one read-only audit, and provides the guards Prisma/SQLite cannot
 * express (cross-store references, non-negative money/stock, rating range).
 *
 * Dependency-free on purpose: the caller passes the Prisma client
 * (`import {prisma} from './prisma'`), so this file never creates a second
 * client and can be unit-tested with a fake. All SQL below is fixed strings
 * with no interpolated input.
 *
 * Usage (owner panel / health route / cron):
 *   import {prisma} from '@/lib/prisma';
 *   import {auditDatabaseIntegrity} from '@/lib/db-integrity';
 *   const report = await auditDatabaseIntegrity(prisma);
 *   if (!report.ok) console.error(report.errors);
 *
 * CLI: `node scripts/db-integrity-check.mjs` (exit 1 on errors).
 */

import {ownerEmail} from './owner-role';
export const OWNER_EMAIL = ownerEmail(); // env-only, '' when unset

/** Every model in prisma/schema.prisma — keep in sync when adding a model. */
export const EXPECTED_TABLES = [
  'User', 'OtpCode', 'Store', 'Staff', 'Collection', 'Product', 'Variant',
  'Customer', 'Order', 'OrderItem', 'Discount', 'GiftCard', 'Subscriber',
  'Page', 'BlogPost', 'Review', 'Plan', 'Announcement', 'ActivityLog',
  'PlatformSetting', 'AbandonedCart', 'SupportTicket', 'SupportMessage',
  'StockAlert', 'StoreTheme', 'ThemeSnapshot', 'SavedSection',
] as const;

/**
 * Every scalar column in prisma/schema.prisma with its SQLite type — keep in
 * sync when adding a field. Table-name checks alone miss the common drift:
 * a field added to the schema (e.g. User.tokenVersion, Customer.points)
 * without re-running `prisma db push` leaves the table present but every
 * query selecting that column throwing at runtime, audit still green.
 */
export const EXPECTED_COLUMNS: Record<string, readonly (readonly [string, string])[]> = {
  User: [['id', 'TEXT'], ['email', 'TEXT'], ['name', 'TEXT'], ['passwordHash', 'TEXT'], ['emailVerifiedAt', 'DATETIME'], ['role', 'TEXT'], ['status', 'TEXT'], ['tokenVersion', 'INTEGER'], ['createdAt', 'DATETIME'], ['updatedAt', 'DATETIME']],
  OtpCode: [['id', 'TEXT'], ['email', 'TEXT'], ['codeHash', 'TEXT'], ['purpose', 'TEXT'], ['expiresAt', 'DATETIME'], ['attempts', 'INTEGER'], ['usedAt', 'DATETIME'], ['createdAt', 'DATETIME']],
  Store: [['id', 'TEXT'], ['ownerId', 'TEXT'], ['name', 'TEXT'], ['slug', 'TEXT'], ['category', 'TEXT'], ['description', 'TEXT'], ['theme', 'TEXT'], ['sections', 'TEXT'], ['settings', 'TEXT'], ['status', 'TEXT'], ['plan', 'TEXT'], ['apps', 'TEXT'], ['createdAt', 'DATETIME'], ['updatedAt', 'DATETIME']],
  Staff: [['id', 'TEXT'], ['storeId', 'TEXT'], ['userId', 'TEXT'], ['email', 'TEXT'], ['role', 'TEXT'], ['status', 'TEXT'], ['createdAt', 'DATETIME']],
  Collection: [['id', 'TEXT'], ['storeId', 'TEXT'], ['title', 'TEXT'], ['slug', 'TEXT'], ['description', 'TEXT'], ['image', 'TEXT'], ['createdAt', 'DATETIME']],
  Product: [['id', 'TEXT'], ['storeId', 'TEXT'], ['collectionId', 'TEXT'], ['title', 'TEXT'], ['slug', 'TEXT'], ['description', 'TEXT'], ['price', 'REAL'], ['compareAt', 'REAL'], ['image', 'TEXT'], ['stock', 'INTEGER'], ['sku', 'TEXT'], ['status', 'TEXT'], ['featured', 'BOOLEAN'], ['createdAt', 'DATETIME'], ['updatedAt', 'DATETIME']],
  Variant: [['id', 'TEXT'], ['productId', 'TEXT'], ['title', 'TEXT'], ['price', 'REAL'], ['stock', 'INTEGER'], ['sku', 'TEXT']],
  Customer: [['id', 'TEXT'], ['storeId', 'TEXT'], ['name', 'TEXT'], ['email', 'TEXT'], ['phone', 'TEXT'], ['address', 'TEXT'], ['city', 'TEXT'], ['points', 'INTEGER'], ['createdAt', 'DATETIME']],
  Order: [['id', 'TEXT'], ['storeId', 'TEXT'], ['customerId', 'TEXT'], ['number', 'TEXT'], ['email', 'TEXT'], ['name', 'TEXT'], ['phone', 'TEXT'], ['address', 'TEXT'], ['city', 'TEXT'], ['status', 'TEXT'], ['paymentMethod', 'TEXT'], ['subtotal', 'REAL'], ['discount', 'REAL'], ['shipping', 'REAL'], ['tax', 'REAL'], ['total', 'REAL'], ['discountCode', 'TEXT'], ['giftCardCode', 'TEXT'], ['note', 'TEXT'], ['createdAt', 'DATETIME'], ['updatedAt', 'DATETIME']],
  OrderItem: [['id', 'TEXT'], ['orderId', 'TEXT'], ['productId', 'TEXT'], ['title', 'TEXT'], ['variant', 'TEXT'], ['price', 'REAL'], ['quantity', 'INTEGER']],
  Discount: [['id', 'TEXT'], ['storeId', 'TEXT'], ['code', 'TEXT'], ['type', 'TEXT'], ['value', 'REAL'], ['minOrder', 'REAL'], ['usageLimit', 'INTEGER'], ['usedCount', 'INTEGER'], ['active', 'BOOLEAN'], ['expiresAt', 'DATETIME'], ['createdAt', 'DATETIME']],
  GiftCard: [['id', 'TEXT'], ['storeId', 'TEXT'], ['code', 'TEXT'], ['balance', 'REAL'], ['initial', 'REAL'], ['active', 'BOOLEAN'], ['expiresAt', 'DATETIME'], ['createdAt', 'DATETIME']],
  Subscriber: [['id', 'TEXT'], ['storeId', 'TEXT'], ['email', 'TEXT'], ['status', 'TEXT'], ['createdAt', 'DATETIME']],
  Page: [['id', 'TEXT'], ['storeId', 'TEXT'], ['title', 'TEXT'], ['slug', 'TEXT'], ['body', 'TEXT'], ['published', 'BOOLEAN'], ['createdAt', 'DATETIME']],
  BlogPost: [['id', 'TEXT'], ['storeId', 'TEXT'], ['title', 'TEXT'], ['slug', 'TEXT'], ['excerpt', 'TEXT'], ['body', 'TEXT'], ['image', 'TEXT'], ['published', 'BOOLEAN'], ['createdAt', 'DATETIME']],
  Review: [['id', 'TEXT'], ['storeId', 'TEXT'], ['productId', 'TEXT'], ['authorName', 'TEXT'], ['authorEmail', 'TEXT'], ['rating', 'INTEGER'], ['title', 'TEXT'], ['body', 'TEXT'], ['status', 'TEXT'], ['createdAt', 'DATETIME']],
  Plan: [['id', 'TEXT'], ['name', 'TEXT'], ['price', 'REAL'], ['productLimit', 'INTEGER'], ['features', 'TEXT'], ['active', 'BOOLEAN'], ['createdAt', 'DATETIME']],
  Announcement: [['id', 'TEXT'], ['title', 'TEXT'], ['body', 'TEXT'], ['active', 'BOOLEAN'], ['createdAt', 'DATETIME']],
  ActivityLog: [['id', 'TEXT'], ['actor', 'TEXT'], ['action', 'TEXT'], ['detail', 'TEXT'], ['createdAt', 'DATETIME']],
  PlatformSetting: [['id', 'TEXT'], ['key', 'TEXT'], ['value', 'TEXT'], ['updatedAt', 'DATETIME']],
  AbandonedCart: [['id', 'TEXT'], ['storeId', 'TEXT'], ['email', 'TEXT'], ['cart', 'TEXT'], ['total', 'REAL'], ['recovered', 'BOOLEAN'], ['emailedAt', 'DATETIME'], ['createdAt', 'DATETIME'], ['updatedAt', 'DATETIME']],
  SupportTicket: [['id', 'TEXT'], ['userId', 'TEXT'], ['userEmail', 'TEXT'], ['userName', 'TEXT'], ['storeId', 'TEXT'], ['storeSlug', 'TEXT'], ['subject', 'TEXT'], ['category', 'TEXT'], ['priority', 'TEXT'], ['status', 'TEXT'], ['assignedTo', 'TEXT'], ['internalNote', 'TEXT'], ['lastReplyAt', 'DATETIME'], ['createdAt', 'DATETIME'], ['updatedAt', 'DATETIME']],
  SupportMessage: [['id', 'TEXT'], ['ticketId', 'TEXT'], ['authorId', 'TEXT'], ['authorEmail', 'TEXT'], ['authorRole', 'TEXT'], ['body', 'TEXT'], ['internal', 'BOOLEAN'], ['createdAt', 'DATETIME']],
  StockAlert: [['id', 'TEXT'], ['storeId', 'TEXT'], ['productId', 'TEXT'], ['email', 'TEXT'], ['status', 'TEXT'], ['createdAt', 'DATETIME'], ['notifiedAt', 'DATETIME']],
};

export class IntegrityError extends Error {
  readonly code = 'DB_INTEGRITY';
  constructor(message: string) {
    super(message);
    this.name = 'IntegrityError';
  }
}

type RawClient = {
  $queryRawUnsafe: <T = unknown>(sql: string) => Promise<T>;
};

export type IntegrityFinding = {check: string; detail: string; count?: number};
export type IntegrityReport = {
  ok: boolean;
  checkedAt: string;
  errors: IntegrityFinding[];
  warnings: IntegrityFinding[];
  tables: Record<string, number | null>; // row count, null = table missing
};

/* ------------------------------------------------------------------ */
/* Pure guards — use at write sites where Prisma has no constraint.    */
/* ------------------------------------------------------------------ */

export const normalizeEmail = (v?: string | null) => String(v || '').trim().toLowerCase();
export const normalizeSlug = (v?: string | null) =>
  String(v || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
export const normalizeCode = (v?: string | null) => String(v || '').trim().toUpperCase();

/**
 * Cross-store guard. Several relations only carry a bare id (Product ->
 * Collection, Review -> Product, Order -> Customer, OrderItem -> Product,
 * StockAlert -> Product), so nothing stops a row in store A pointing at a
 * row in store B. Call this after loading the referenced row, before write:
 *   const col = await prisma.collection.findUnique({where:{id}});
 *   assertSameStore(col?.storeId, store.id, 'Collection');
 */
export function assertSameStore(
  entityStoreId: string | null | undefined,
  storeId: string,
  label = 'Record',
): void {
  if (!entityStoreId) throw new IntegrityError(`${label} not found.`);
  if (entityStoreId !== storeId)
    throw new IntegrityError(`${label} belongs to a different store.`);
}

export function assertMoney(value: number, label = 'Amount'): number {
  if (!Number.isFinite(value) || value < 0)
    throw new IntegrityError(`${label} must be a non-negative number.`);
  return Math.round(value * 100) / 100; // money is Float in schema; pin to cents
}

export function assertStock(value: number, label = 'Stock'): number {
  if (!Number.isInteger(value) || value < 0)
    throw new IntegrityError(`${label} must be a non-negative whole number.`);
  return value;
}

export function assertRating(value: number): number {
  if (!Number.isInteger(value) || value < 1 || value > 5)
    throw new IntegrityError('Rating must be a whole number from 1 to 5.');
  return value;
}

/** Order.total must equal subtotal - discount + shipping + tax (to the cent). */
export function assertOrderTotals(o: {
  subtotal: number; discount: number; shipping: number; tax: number; total: number;
}): void {
  for (const [k, v] of Object.entries(o)) assertMoney(v, `Order ${k}`);
  const expected = Math.round((o.subtotal - o.discount + o.shipping + o.tax) * 100) / 100;
  if (Math.abs(expected - o.total) > 0.011)
    throw new IntegrityError(`Order total ${o.total} does not match computed ${expected}.`);
}

/* ------------------------------------------------------------------ */
/* Read-only audit. Never writes, never throws on a missing table —    */
/* drift is reported as a finding so one audit shows every problem.   */
/* ------------------------------------------------------------------ */

type CountRow = {n: number | bigint};

export async function auditDatabaseIntegrity(db: RawClient): Promise<IntegrityReport> {
  const errors: IntegrityFinding[] = [];
  const warnings: IntegrityFinding[] = [];
  const tables: Record<string, number | null> = {};
  const err = (check: string, detail: string, count?: number) =>
    errors.push({check, detail, count});
  const warn = (check: string, detail: string, count?: number) =>
    warnings.push({check, detail, count});

  const present = new Set<string>();
  try {
    const rows = await db.$queryRawUnsafe<{name: string}[]>(
      `SELECT name FROM sqlite_master WHERE type='table'`,
    );
    for (const r of rows) present.add(r.name);
  } catch (e) {
    err('connect', `Cannot read sqlite_master: ${(e as Error).message}`);
    return {ok: false, checkedAt: new Date().toISOString(), errors, warnings, tables};
  }

  for (const t of EXPECTED_TABLES) {
    if (!present.has(t)) {
      tables[t] = null;
      err('schema-drift', `Table "${t}" is in schema.prisma but missing in the database — run: npx prisma generate && npx prisma db push`);
    }
  }
  for (const t of present) {
    if (!t.startsWith('sqlite_') && !(EXPECTED_TABLES as readonly string[]).includes(t))
      warn('schema-drift', `Table "${t}" exists in the database but not in schema.prisma`);
  }

  // Column-level drift: missing column = error (queries selecting it throw),
  // extra column / type mismatch = warning (SQLite affinity is forgiving,
  // but it means schema and database were pushed from different revisions).
  // Table names come only from EXPECTED_COLUMNS keys — fixed strings.
  for (const t of EXPECTED_TABLES) {
    if (!present.has(t)) continue; // missing table already reported above
    try {
      const rows = await db.$queryRawUnsafe<{name: string; type: string}[]>(
        `PRAGMA table_info("${t}")`,
      );
      const actual = new Map(rows.map((r) => [r.name, String(r.type || '').toUpperCase()]));
      for (const [col, type] of EXPECTED_COLUMNS[t]) {
        if (!actual.has(col))
          err('schema-drift', `Column "${t}.${col}" is in schema.prisma but missing in the database — run: npx prisma generate && npx prisma db push`);
        else if (actual.get(col) !== type)
          warn('schema-drift', `Column "${t}.${col}" type is ${actual.get(col) || '(none)'} in the database, expected ${type}`);
      }
      const expected = new Set(EXPECTED_COLUMNS[t].map(([c]) => c));
      for (const col of actual.keys())
        if (!expected.has(col))
          warn('schema-drift', `Column "${t}.${col}" exists in the database but not in schema.prisma`);
    } catch (e) {
      err('schema-drift', `Cannot read columns of "${t}": ${(e as Error).message}`);
    }
  }

  // SQLite's own checks.
  try {
    const ic = await db.$queryRawUnsafe<Record<string, string>[]>(
      `PRAGMA integrity_check`,
    );
    const verdict = ic.map((r) => Object.values(r)[0]).join(', ');
    if (verdict !== 'ok') err('integrity_check', verdict);
  } catch (e) {
    err('integrity_check', (e as Error).message);
  }
  try {
    const fk = await db.$queryRawUnsafe<unknown[]>(`PRAGMA foreign_key_check`);
    if (fk.length) err('foreign_key_check', `${fk.length} row(s) violate a foreign key`, fk.length);
  } catch (e) {
    err('foreign_key_check', (e as Error).message);
  }

  const count = async (check: string, sql: string, needs: string[], level: 'err' | 'warn', detail: string) => {
    if (needs.some((t) => !present.has(t))) return; // drift already reported
    try {
      const rows = await db.$queryRawUnsafe<CountRow[]>(sql);
      const n = Number(rows[0]?.n ?? 0);
      if (n > 0) (level === 'err' ? err : warn)(check, detail, n);
    } catch (e) {
      err(check, `check failed: ${(e as Error).message}`);
    }
  };

  // Row counts (also proves each table is queryable).
  for (const t of EXPECTED_TABLES) {
    if (!present.has(t)) continue;
    try {
      const rows = await db.$queryRawUnsafe<CountRow[]>(`SELECT COUNT(*) AS n FROM "${t}"`);
      tables[t] = Number(rows[0]?.n ?? 0);
    } catch {
      tables[t] = null;
      err('schema-drift', `Table "${t}" exists but is not queryable`);
    }
  }

  // Cross-store references (no DB constraint can express these today).
  await count('cross-store', `SELECT COUNT(*) AS n FROM Product p JOIN Collection c ON c.id=p.collectionId WHERE c.storeId<>p.storeId`, ['Product', 'Collection'], 'err', 'Product(s) point at a collection from another store');
  await count('cross-store', `SELECT COUNT(*) AS n FROM Review r JOIN Product p ON p.id=r.productId WHERE p.storeId<>r.storeId`, ['Review', 'Product'], 'err', 'Review(s) point at a product from another store');
  await count('cross-store', `SELECT COUNT(*) AS n FROM StockAlert s JOIN Product p ON p.id=s.productId WHERE p.storeId<>s.storeId`, ['StockAlert', 'Product'], 'err', 'StockAlert(s) point at a product from another store');
  await count('cross-store', `SELECT COUNT(*) AS n FROM "Order" o JOIN Customer c ON c.id=o.customerId WHERE c.storeId<>o.storeId`, ['Order', 'Customer'], 'err', 'Order(s) point at a customer from another store');
  await count('cross-store', `SELECT COUNT(*) AS n FROM OrderItem i JOIN "Order" o ON o.id=i.orderId JOIN Product p ON p.id=i.productId WHERE p.storeId<>o.storeId`, ['OrderItem', 'Order', 'Product'], 'err', 'OrderItem(s) point at a product from another store');

  // Bare-id columns with no relation at all in the schema.
  await count('orphan', `SELECT COUNT(*) AS n FROM AbandonedCart a LEFT JOIN Store s ON s.id=a.storeId WHERE s.id IS NULL`, ['AbandonedCart', 'Store'], 'err', 'AbandonedCart row(s) reference a deleted/missing store (no FK in schema)');
  await count('orphan', `SELECT COUNT(*) AS n FROM SupportTicket t LEFT JOIN User u ON u.id=t.userId WHERE u.id IS NULL`, ['SupportTicket', 'User'], 'err', 'SupportTicket row(s) reference a missing user (no FK in schema)');
  await count('orphan', `SELECT COUNT(*) AS n FROM SupportTicket t LEFT JOIN Store s ON s.id=t.storeId WHERE t.storeId IS NOT NULL AND s.id IS NULL`, ['SupportTicket', 'Store'], 'err', 'SupportTicket row(s) reference a missing store (no FK in schema)');

  // Value ranges Prisma/SQLite do not enforce.
  await count('range', `SELECT COUNT(*) AS n FROM Product WHERE price<0 OR stock<0 OR (compareAt IS NOT NULL AND compareAt<0)`, ['Product'], 'err', 'Product(s) with negative price/stock');
  await count('range', `SELECT COUNT(*) AS n FROM Variant WHERE price<0 OR stock<0`, ['Variant'], 'err', 'Variant(s) with negative price/stock');
  await count('range', `SELECT COUNT(*) AS n FROM Review WHERE rating<1 OR rating>5`, ['Review'], 'err', 'Review(s) with rating outside 1-5');
  await count('range', `SELECT COUNT(*) AS n FROM GiftCard WHERE balance<0 OR initial<0 OR balance>initial`, ['GiftCard'], 'err', 'GiftCard(s) with negative balance or balance above initial');
  await count('range', `SELECT COUNT(*) AS n FROM Discount WHERE value<0 OR usedCount<0 OR (usageLimit IS NOT NULL AND usedCount>usageLimit)`, ['Discount'], 'err', 'Discount(s) over their usage limit or negative');
  await count('range', `SELECT COUNT(*) AS n FROM OrderItem WHERE quantity<1 OR price<0`, ['OrderItem'], 'err', 'OrderItem(s) with quantity < 1 or negative price');
  await count('order-totals', `SELECT COUNT(*) AS n FROM "Order" WHERE ABS(total-(subtotal-discount+shipping+tax))>0.011 OR total<0`, ['Order'], 'err', 'Order(s) whose total != subtotal-discount+shipping+tax');
  // Remaining non-negative fields the checks above did not cover: a negative
  // points balance / plan price / percent-over-100 silently corrupts loyalty
  // redemption, billing display and checkout math respectively.
  await count('range', `SELECT COUNT(*) AS n FROM Customer WHERE points<0`, ['Customer'], 'err', 'Customer(s) with negative loyalty points');
  await count('range', `SELECT COUNT(*) AS n FROM Plan WHERE price<0 OR productLimit<0`, ['Plan'], 'err', 'Plan(s) with negative price or product limit');
  await count('range', `SELECT COUNT(*) AS n FROM Discount WHERE (type='percent' AND value>100) OR (minOrder IS NOT NULL AND minOrder<0)`, ['Discount'], 'err', 'Discount(s) over 100% or with a negative minimum order');
  await count('range', `SELECT COUNT(*) AS n FROM "Order" WHERE subtotal<0 OR discount<0 OR shipping<0 OR tax<0`, ['Order'], 'err', 'Order(s) with a negative subtotal/discount/shipping/tax component');
  await count('range', `SELECT COUNT(*) AS n FROM AbandonedCart WHERE total<0`, ['AbandonedCart'], 'err', 'AbandonedCart row(s) with a negative total');
  await count('range', `SELECT COUNT(*) AS n FROM User WHERE tokenVersion<0`, ['User'], 'err', 'User(s) with a negative tokenVersion (session invalidation broken)');
  await count('range', `SELECT COUNT(*) AS n FROM OtpCode WHERE attempts<0`, ['OtpCode'], 'err', 'OtpCode row(s) with negative attempts');

  // Status vocabularies are bare strings in the schema; a typo'd status
  // ('deliverd') makes the row invisible to every status filter/tab without
  // erroring anywhere. Warning, not error: legacy values (e.g. order
  // 'refunded', referenced by analytics filters but not ORDER_STATUSES) may
  // legitimately exist in old rows. Sets mirror the code constants:
  // ORDER_STATUSES (lib/orders-list.ts), PRODUCT_STATUSES, TICKET_STATUSES,
  // review approve/hold/hide, subscriber subscribe/unsubscribe, StockAlert
  // pending|notified (schema comment).
  const statusVocab: [table: string, values: string[], label: string][] = [
    ['Order', ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled', 'refunded'], 'order'],
    ['Product', ['active', 'draft', 'archived'], 'product'],
    ['Review', ['approved', 'pending', 'hidden'], 'review'],
    ['Subscriber', ['subscribed', 'unsubscribed'], 'subscriber'],
    ['SupportTicket', ['open', 'pending', 'resolved', 'closed'], 'support ticket'],
    ['StockAlert', ['pending', 'notified'], 'stock alert'],
    ['Staff', ['invited', 'active', 'suspended', 'inactive'], 'staff'],
  ];
  for (const [table, values, label] of statusVocab)
    await count(
      'status-vocab',
      `SELECT COUNT(*) AS n FROM "${table}" WHERE status NOT IN (${values.map((v) => `'${v}'`).join(',')})`,
      [table],
      'warn',
      `${label} row(s) with a status outside {${values.join(', ')}} — invisible to status filters`,
    );

  // AbandonedCart.cart is JSON-in-String like the Store fields checked
  // below; parseCartItems silently falls back to [] on bad JSON, so a
  // corrupt cart looks like an empty one and recovery emails go out wrong.
  if (present.has('AbandonedCart')) {
    try {
      const rows = await db.$queryRawUnsafe<{cart: string}[]>(
        `SELECT cart FROM AbandonedCart`,
      );
      let bad = 0;
      for (const r of rows) {
        try { if (!Array.isArray(JSON.parse(r.cart || '[]'))) bad++; }
        catch { bad++; }
      }
      if (bad) err('json', `${bad} AbandonedCart cart field(s) do not parse as a JSON array`, bad);
    } catch (e) {
      err('json', (e as Error).message);
    }
  }

  // Case-insensitive duplicates: SQLite unique indexes are case-sensitive,
  // so 'A@x.com' and 'a@x.com' can both exist unless writes normalize.
  await count('duplicate', `SELECT COUNT(*) AS n FROM (SELECT lower(email) e FROM User GROUP BY e HAVING COUNT(*)>1)`, ['User'], 'err', 'Duplicate user email(s) differing only by case');
  await count('duplicate', `SELECT COUNT(*) AS n FROM (SELECT lower(slug) s FROM Store GROUP BY s HAVING COUNT(*)>1)`, ['Store'], 'err', 'Duplicate store slug(s) differing only by case');
  await count('duplicate', `SELECT COUNT(*) AS n FROM (SELECT storeId, lower(code) c FROM Discount GROUP BY storeId,c HAVING COUNT(*)>1)`, ['Discount'], 'err', 'Duplicate discount code(s) in a store differing only by case');
  // @@unique([storeId,email]) cannot stop platform subscribers: NULLs are
  // distinct in SQLite, so storeId IS NULL rows duplicate freely.
  await count('duplicate', `SELECT COUNT(*) AS n FROM (SELECT lower(email) e FROM Subscriber WHERE storeId IS NULL GROUP BY e HAVING COUNT(*)>1)`, ['Subscriber'], 'err', 'Duplicate platform subscriber email(s) (NULL storeId bypasses the unique index)');
  // Every remaining @@unique([scope, value]) pair in schema.prisma has the
  // same case-sensitivity hole: 'SAVE10'/'save10' gift cards, colliding
  // product/page slugs and duplicate customer/staff emails all pass the
  // SQLite index unless the write path normalizes. Fixed table/column
  // names only — nothing here is interpolated from input.
  const scopedUniques: [table: string, scope: string, value: string, label: string][] = [
    ['Staff', 'storeId', 'email', 'staff email(s) in a store'],
    ['Collection', 'storeId', 'slug', 'collection slug(s) in a store'],
    ['Product', 'storeId', 'slug', 'product slug(s) in a store'],
    ['Customer', 'storeId', 'email', 'customer email(s) in a store'],
    ['GiftCard', 'storeId', 'code', 'gift card code(s) in a store'],
    ['Subscriber', 'storeId', 'email', 'subscriber email(s) in a store'],
    ['Page', 'storeId', 'slug', 'page slug(s) in a store'],
    ['BlogPost', 'storeId', 'slug', 'blog post slug(s) in a store'],
    ['AbandonedCart', 'storeId', 'email', 'abandoned-cart email(s) in a store'],
    ['StockAlert', 'productId', 'email', 'stock-alert email(s) for a product'],
  ];
  for (const [table, scope, value, label] of scopedUniques)
    await count(
      'duplicate',
      `SELECT COUNT(*) AS n FROM (SELECT ${scope}, lower(${value}) v FROM "${table}" WHERE ${scope} IS NOT NULL GROUP BY ${scope},v HAVING COUNT(*)>1)`,
      [table],
      'err',
      `Duplicate ${label} differing only by case`,
    );

  // Configured owner (OWNER_EMAIL env) must be OWNER whenever the account
  // exists. ownerEmail() validates the address, so interpolation is safe.
  if (present.has('User')) {
    if (!OWNER_EMAIL) warn('owner', 'OWNER_EMAIL is not set — owner login/setup are disabled (fail closed)');
    else try {
      const rows = await db.$queryRawUnsafe<{role: string; status: string}[]>(
        `SELECT role, status FROM User WHERE lower(email)='${OWNER_EMAIL}'`,
      );
      if (rows.length > 1) err('owner', `${rows.length} accounts exist for the configured owner email`, rows.length);
      else if (rows.length === 1 && rows[0].role !== 'OWNER')
        err('owner', `Configured owner account exists but role is "${rows[0].role}", not OWNER (complete the bootstrap setup or fix the row)`);
      else if (rows.length === 0)
        warn('owner', 'Configured owner account does not exist yet — run the one-time bootstrap setup');
    } catch (e) {
      err('owner', (e as Error).message);
    }
  }

  // Store.plan is a bare string, not a relation to Plan.
  await count('plan', `SELECT COUNT(*) AS n FROM Store s WHERE NOT EXISTS (SELECT 1 FROM Plan p WHERE lower(p.name)=lower(s.plan)) AND EXISTS (SELECT 1 FROM Plan)`, ['Store', 'Plan'], 'warn', 'Store(s) on a plan name with no matching Plan row');

  // JSON-in-String columns must at least parse.
  if (present.has('Store')) {
    try {
      const rows = await db.$queryRawUnsafe<{id: string; theme: string; sections: string; settings: string; apps: string}[]>(
        `SELECT id, theme, sections, settings, apps FROM Store`,
      );
      let bad = 0;
      for (const r of rows)
        for (const f of ['theme', 'sections', 'settings', 'apps'] as const) {
          try { JSON.parse(r[f] || (f === 'sections' || f === 'apps' ? '[]' : '{}')); }
          catch { bad++; }
        }
      if (bad) err('json', `${bad} Store JSON field(s) (theme/sections/settings/apps) do not parse`, bad);
    } catch (e) {
      err('json', (e as Error).message);
    }
  }

  return {
    ok: errors.length === 0,
    checkedAt: new Date().toISOString(),
    errors,
    warnings,
    tables,
  };
}
