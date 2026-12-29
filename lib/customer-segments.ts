// Customer segments/tags engine (FEATURE-PARITY §06 B1-B11, A7).
// Pure + shared by seller list, profile, CRM API and CSV export so one
// definition of "paid" and of every built-in segment exists everywhere
// (list previously said VIP while profile said At risk for the same person).
// Paid = not cancelled/refunded/returned.

import {parseStrictNumber} from './validation';
export const PAID_EXCLUDED = ['cancelled', 'refunded', 'returned', 'draft'] as const;
export const isPaidOrder = (status: string) => !(PAID_EXCLUDED as readonly string[]).includes(status);

export type CustomerFacts = {
  id: string; name: string; email: string; phone: string; city: string;
  tags: string[]; points: number; createdAt: string;
  ordersCount: number; totalSpent: number; avgOrder: number;
  firstOrderAt: string | null; lastOrderAt: string | null;
  products: string[]; // titles purchased (paid orders)
};

const DAY = 86_400_000;
const daysAgo = (iso: string | null, now: number) =>
  iso ? Math.max(0, Math.floor((now - new Date(iso).getTime()) / DAY)) : null;

/** Normalise tags: trim, collapse spaces, dedupe case-insensitively, cap. */
export function normalizeTags(input: unknown): string[] {
  const raw: string[] = Array.isArray(input)
    ? input.map(String)
    : String(input ?? '').split(/[,;|]/);
  const seen = new Set<string>(); const out: string[] = [];
  for (const t of raw) {
    const tag = t.trim().replace(/\s+/g, ' ').slice(0, 40);
    const key = tag.toLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key); out.push(tag);
    if (out.length >= 30) break;
  }
  return out;
}
export function parseTags(json: unknown): string[] {
  if (Array.isArray(json)) return normalizeTags(json);
  try { return normalizeTags(JSON.parse(String(json || '[]'))); } catch { return []; }
}

/** Built-in quick segments — single definition (fixes B1 inconsistency). */
export type BuiltinSegment = 'all' | 'new' | 'repeat' | 'vip' | 'at-risk' | 'no-orders';
export const BUILTIN_LABELS: Record<BuiltinSegment, string> = {
  all: 'All', new: 'New (1 order)', repeat: 'Repeat (2-4)', vip: 'VIP',
  'at-risk': 'At risk (90d+)', 'no-orders': 'No orders yet',
};
export function builtinSegment(
  c: { ordersCount: number; totalSpent: number; lastOrderAt?: string | null },
  now = Date.now(),
): Exclude<BuiltinSegment, 'all'> {
  if (c.ordersCount === 0) return 'no-orders';
  const idle = daysAgo(c.lastOrderAt ?? null, now);
  if (idle !== null && idle > 90 && c.ordersCount >= 2) return 'at-risk';
  if (c.ordersCount >= 5 || c.totalSpent >= 50000) return 'vip';
  if (c.ordersCount >= 2) return 'repeat';
  return 'new';
}

// ---- Saved dynamic segments -------------------------------------------------
export type SegmentField =
  | 'orders' | 'spent' | 'aov' | 'points' | 'lastOrderDaysAgo' | 'firstOrderDaysAgo'
  | 'daysSinceAdded' | 'tag' | 'city' | 'product' | 'name' | 'email';
export type SegmentOp = '>=' | '<=' | '>' | '<' | '=' | '!=' | 'contains' | 'not_contains';
export type SegmentRule = { field: SegmentField; op: SegmentOp; value: string };
export type SegmentDef = { match: 'all' | 'any'; rules: SegmentRule[] };

export const SEGMENT_FIELDS: { key: SegmentField; label: string; numeric: boolean }[] = [
  { key: 'orders', label: 'Order count', numeric: true },
  { key: 'spent', label: 'Total spent', numeric: true },
  { key: 'aov', label: 'Avg order value', numeric: true },
  { key: 'points', label: 'Loyalty points', numeric: true },
  { key: 'lastOrderDaysAgo', label: 'Days since last order', numeric: true },
  { key: 'firstOrderDaysAgo', label: 'Days since first order', numeric: true },
  { key: 'daysSinceAdded', label: 'Days since added', numeric: true },
  { key: 'tag', label: 'Tag', numeric: false },
  { key: 'city', label: 'City', numeric: false },
  { key: 'product', label: 'Product purchased', numeric: false },
  { key: 'name', label: 'Name', numeric: false },
  { key: 'email', label: 'Email', numeric: false },
];
export const SEGMENT_OPS: SegmentOp[] = ['>=', '<=', '>', '<', '=', '!=', 'contains', 'not_contains'];
export const SEGMENT_MAX_RULES = 10; // Shopify parity clause cap

/** Validate untrusted segment JSON. Returns null + reason via throw-free shape. */
export function parseSegmentDef(input: unknown): { ok: true; def: SegmentDef } | { ok: false; error: string } {
  let v: any = input;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return { ok: false, error: 'Segment rules are not valid JSON.' }; } }
  if (!v || typeof v !== 'object') return { ok: false, error: 'Segment rules are required.' };
  const match = v.match === 'any' ? 'any' : 'all';
  if (!Array.isArray(v.rules) || v.rules.length === 0) return { ok: false, error: 'Add at least one rule.' };
  if (v.rules.length > SEGMENT_MAX_RULES) return { ok: false, error: `Maximum ${SEGMENT_MAX_RULES} rules per segment.` };
  const rules: SegmentRule[] = [];
  for (const r of v.rules) {
    const field = SEGMENT_FIELDS.find((f) => f.key === r?.field);
    if (!field) return { ok: false, error: `Unknown segment field: ${String(r?.field ?? '')}` };
    if (!SEGMENT_OPS.includes(r?.op)) return { ok: false, error: `Unknown operator: ${String(r?.op ?? '')}` };
    const value = String(r?.value ?? '').trim().slice(0, 200);
    if (!value) return { ok: false, error: `Rule "${field.label}" needs a value.` };
    // next52: Number() accepted hex/exponent/Infinity-shaped values
    // ("0x10"=16, "1e3"=1000) as segment thresholds.
    if (field.numeric && parseStrictNumber(value) == null)
      return { ok: false, error: `Rule "${field.label}" needs a number.` };
    if (!field.numeric && ['>=', '<=', '>', '<'].includes(r.op))
      return { ok: false, error: `Rule "${field.label}" only supports =, !=, contains.` };
    rules.push({ field: field.key, op: r.op, value });
  }
  return { ok: true, def: { match, rules } };
}

function fieldValue(f: CustomerFacts, field: SegmentField, now: number): number | string | string[] | null {
  switch (field) {
    case 'orders': return f.ordersCount;
    case 'spent': return f.totalSpent;
    case 'aov': return f.avgOrder;
    case 'points': return f.points;
    case 'lastOrderDaysAgo': return daysAgo(f.lastOrderAt, now);
    case 'firstOrderDaysAgo': return daysAgo(f.firstOrderAt, now);
    case 'daysSinceAdded': return daysAgo(f.createdAt, now);
    case 'tag': return f.tags;
    case 'city': return f.city || '';
    case 'product': return f.products;
    case 'name': return f.name;
    case 'email': return f.email;
  }
}

export function matchRule(f: CustomerFacts, rule: SegmentRule, now = Date.now()): boolean {
  const actual = fieldValue(f, rule.field, now);
  if (actual === null) return false; // e.g. last-order rule, never ordered
  if (typeof actual === 'number') {
    // Corrupt stored threshold: NaN made '!=' true for every customer
    // (segment = everyone). Strict-parse; unparseable matches nobody.
    const v = parseStrictNumber(rule.value);
    if (v == null || !Number.isFinite(actual)) return false;
    switch (rule.op) {
      case '>=': return actual >= v; case '<=': return actual <= v;
      case '>': return actual > v; case '<': return actual < v;
      case '=': return actual === v; case '!=': return actual !== v;
      case 'contains': return String(actual).includes(rule.value);
      case 'not_contains': return !String(actual).includes(rule.value);
    }
  }
  const needle = rule.value.toLowerCase();
  const hay = Array.isArray(actual) ? actual.map((x) => x.toLowerCase()) : [String(actual).toLowerCase()];
  switch (rule.op) {
    case '=': return hay.some((h) => h === needle);
    case '!=': return !hay.some((h) => h === needle);
    case 'contains': return hay.some((h) => h.includes(needle));
    case 'not_contains': return !hay.some((h) => h.includes(needle));
    default: return false;
  }
}

export function evaluateSegment(def: SegmentDef, f: CustomerFacts, now = Date.now()): boolean {
  if (!def.rules.length) return false;
  return def.match === 'any'
    ? def.rules.some((r) => matchRule(f, r, now))
    : def.rules.every((r) => matchRule(f, r, now));
}

/** Segment templates (B8): one-tap starting points, editable after save. */
export const SEGMENT_TEMPLATES: { name: string; def: SegmentDef }[] = [
  { name: 'Repeat buyers', def: { match: 'all', rules: [{ field: 'orders', op: '>=', value: '2' }] } },
  { name: 'VIP spenders', def: { match: 'all', rules: [{ field: 'spent', op: '>=', value: '50000' }] } },
  { name: 'Inactive 90 days', def: { match: 'all', rules: [
    { field: 'orders', op: '>=', value: '1' }, { field: 'lastOrderDaysAgo', op: '>', value: '90' }] } },
  { name: 'No purchase yet', def: { match: 'all', rules: [{ field: 'orders', op: '=', value: '0' }] } },
  { name: 'New this month', def: { match: 'all', rules: [{ field: 'daysSinceAdded', op: '<=', value: '30' }] } },
];

/** RFM-lite group (B6): recency/frequency/monetary heuristic, no ML claims. */
export function rfmGroup(f: CustomerFacts, now = Date.now()): string {
  if (f.ordersCount === 0) return 'No orders';
  const idle = daysAgo(f.lastOrderAt, now) ?? 9999;
  if (f.ordersCount >= 5 && idle <= 90) return 'Champions';
  if (f.ordersCount >= 3 && idle <= 180) return 'Loyal';
  if (f.ordersCount === 1 && idle <= 30) return 'Promising / New';
  if (idle > 180) return 'Dormant';
  if (idle > 90) return 'At risk';
  return 'Regular';
}

export type SegmentStats = { count: number; revenue: number; avgSpent: number; avgOrders: number };
export function segmentStats(members: CustomerFacts[]): SegmentStats {
  const revenue = members.reduce((s, m) => s + m.totalSpent, 0);
  return {
    count: members.length, revenue,
    avgSpent: members.length ? revenue / members.length : 0,
    avgOrders: members.length ? members.reduce((s, m) => s + m.ordersCount, 0) / members.length : 0,
  };
}
