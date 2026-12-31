// Customers list helpers (agent 39): pure, shared by the dashboard page + client list.
import { builtinSegment, BUILTIN_LABELS, type BuiltinSegment } from './customer-segments';
import { customersExportCsv } from './customer-csv';
import { matchPanelSearch } from './text-fold';
export type CustomerOrder = { id: string; number: string; status: string; total: number; createdAt: string };
export type CustomerRow = {
  id: string; name: string; email: string; phone: string; address: string; city: string;
  points: number; createdAt: string; tags: string[]; note: string;
  ordersCount: number; cancelledCount: number; totalSpent: number; avgOrder: number;
  firstOrderAt: string | null; lastOrderAt: string | null; products: string[];
  recentOrders: CustomerOrder[];
};
export type CustomerSegment = BuiltinSegment;
export type CustomerSort = 'recent' | 'spent' | 'orders' | 'name' | 'last-order' | 'points';
export const CUSTOMERS_PAGE_SIZE = 25;

export const customerSegment = builtinSegment;
export const SEGMENT_LABELS = BUILTIN_LABELS;

export function filterCustomers(rows: CustomerRow[], q: string, segment: CustomerSegment): CustomerRow[] {
  return rows.filter((c) => {
    if (segment !== 'all' && customerSegment(c) !== segment) return false;
    // dec31-next119: folded any-order + phone-trunk search (was raw
    // substring: "khan ahmed" / "0300…" hid the customer).
    return matchPanelSearch(
      [c.name, c.email, c.phone, c.city, c.address, ...(c.tags || [])].join(' '), q);
  });
}

export function sortCustomers(rows: CustomerRow[], sort: CustomerSort): CustomerRow[] {
  const by: Record<CustomerSort, (a: CustomerRow, b: CustomerRow) => number> = {
    recent: (a, b) => b.createdAt.localeCompare(a.createdAt),
    spent: (a, b) => b.totalSpent - a.totalSpent,
    orders: (a, b) => b.ordersCount - a.ordersCount || b.totalSpent - a.totalSpent,
    name: (a, b) => a.name.localeCompare(b.name),
    'last-order': (a, b) => (b.lastOrderAt || '').localeCompare(a.lastOrderAt || ''),
    points: (a, b) => b.points - a.points,
  };
  return [...rows].sort(Object.prototype.hasOwnProperty.call(by, sort) ? by[sort] : by.recent);
}

export function customersCsv(rows: CustomerRow[]): string {
  return customersExportCsv(rows.map((c) => ({ ...c, tags: c.tags || [], note: c.note || '' })));
}

export function initials(name: string): string {
  return (name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('') || '?';
}
