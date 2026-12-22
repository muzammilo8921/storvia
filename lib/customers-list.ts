// Customers list helpers (agent 39): pure, shared by the dashboard page + client list.
import { csvCell } from './sanitize';
export type CustomerOrder = { id: string; number: string; status: string; total: number; createdAt: string };
export type CustomerRow = {
  id: string; name: string; email: string; phone: string; address: string; city: string;
  points: number; createdAt: string;
  ordersCount: number; cancelledCount: number; totalSpent: number; avgOrder: number;
  lastOrderAt: string | null; recentOrders: CustomerOrder[];
};
export type CustomerSegment = 'all' | 'new' | 'repeat' | 'vip' | 'no-orders';
export type CustomerSort = 'recent' | 'spent' | 'orders' | 'name' | 'last-order' | 'points';
export const CUSTOMERS_PAGE_SIZE = 25;

/** VIP = 5+ paid orders or top-tier spend; repeat = 2-4; new = exactly 1. */
export function customerSegment(c: Pick<CustomerRow, 'ordersCount' | 'totalSpent'>): Exclude<CustomerSegment, 'all'> {
  if (c.ordersCount === 0) return 'no-orders';
  if (c.ordersCount >= 5 || c.totalSpent >= 50000) return 'vip';
  if (c.ordersCount >= 2) return 'repeat';
  return 'new';
}
export const SEGMENT_LABELS: Record<CustomerSegment, string> = {
  all: 'All', new: 'New (1 order)', repeat: 'Repeat (2-4)', vip: 'VIP', 'no-orders': 'No orders yet',
};

export function filterCustomers(rows: CustomerRow[], q: string, segment: CustomerSegment): CustomerRow[] {
  const needle = q.trim().toLowerCase();
  return rows.filter((c) => {
    if (segment !== 'all' && customerSegment(c) !== segment) return false;
    if (!needle) return true;
    return [c.name, c.email, c.phone, c.city, c.address].some((v) => (v || '').toLowerCase().includes(needle));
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
  return [...rows].sort(by[sort] || by.recent);
}

export function customersCsv(rows: CustomerRow[]): string {
  // csvCell (not a local quote-only escaper): name/address are shopper-typed
  // free text, so a value like "=HYPERLINK(...)" or "+2+2" must be neutralised
  // or Excel/Sheets would run it as a formula when the seller opens the file —
  // every other Storvia export already goes through csvCell. Money goes as
  // real numbers (rounded to 2dp) so spreadsheet totals stay numeric.
  const head = 'name,email,phone,city,address,orders,totalSpent,avgOrder,points,segment,lastOrderAt,joinedAt';
  const lines = rows.map((c) => [c.name, c.email, c.phone, c.city, c.address, c.ordersCount,
    Number(c.totalSpent.toFixed(2)), Number(c.avgOrder.toFixed(2)), c.points, customerSegment(c),
    c.lastOrderAt || '', c.createdAt].map(csvCell).join(','));
  // BOM so Excel reads Urdu/non-ASCII names as UTF-8 instead of mojibake.
  return '\uFEFF' + [head, ...lines].join('\r\n') + '\r\n';
}

export function initials(name: string): string {
  return (name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('') || '?';
}
