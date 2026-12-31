// Server-side CRM helpers (FEATURE-PARITY §06): one facts loader for the
// customers list, segment preview/export and profile timeline, so counts
// can never disagree between screens. Store-scoped throughout.
import { prisma } from './prisma';
import { parseTags, isPaidOrder, type CustomerFacts } from './customer-segments';
import type { CustomerExportRow } from './customer-csv';
import { maskedActorIdentity } from './whatsapp-otp-shared'; // dec31-next118: reserved phone-only actor masked

export type CrmCustomer = CustomerFacts & {
  address: string; note: string; cancelledCount: number;
  recentOrders: { id: string; number: string; status: string; total: number; createdAt: string }[];
};

/** All customers of a store with paid-order facts (orders linked by
 *  customerId, falling back to email for older/unlinked orders). */
export async function loadCrmCustomers(storeId: string): Promise<CrmCustomer[]> {
  const [customers, orders] = await Promise.all([
    prisma.customer.findMany({ where: { storeId }, orderBy: { createdAt: 'desc' } }),
    prisma.order.findMany({
      where: { storeId },
      select: { id: true, number: true, status: true, total: true, createdAt: true, customerId: true, email: true, items: { select: { title: true } } },
      orderBy: { createdAt: 'desc' },
    }),
  ]);
  const byCustomer = new Map<string, typeof orders>();
  const byEmail = new Map(customers.map((c) => [c.email.toLowerCase(), c.id]));
  for (const o of orders) {
    const cid = o.customerId || byEmail.get((o.email || '').toLowerCase());
    if (!cid) continue;
    const list = byCustomer.get(cid) || []; list.push(o); byCustomer.set(cid, list);
  }
  return customers.map((c) => {
    const mine = byCustomer.get(c.id) || [];
    const paid = mine.filter((o) => isPaidOrder(o.status));
    const totalSpent = paid.reduce((s, o) => s + o.total, 0);
    const products = [...new Set(paid.flatMap((o) => o.items.map((i) => i.title)))];
    return {
      id: c.id, name: c.name, email: c.email, phone: c.phone, city: c.city,
      address: c.address, note: (c as any).note ?? '', tags: parseTags((c as any).tags),
      points: c.points ?? 0, createdAt: c.createdAt.toISOString(),
      ordersCount: paid.length, cancelledCount: mine.length - paid.length,
      totalSpent, avgOrder: paid.length ? totalSpent / paid.length : 0,
      firstOrderAt: paid.length ? paid[paid.length - 1].createdAt.toISOString() : null,
      lastOrderAt: paid[0]?.createdAt.toISOString() ?? null,
      products,
      recentOrders: mine.slice(0, 10).map((o) => ({
        id: o.id, number: o.number, status: o.status, total: o.total, createdAt: o.createdAt.toISOString(),
      })),
    };
  });
}

export const toExportRow = (c: CrmCustomer): CustomerExportRow => ({
  name: c.name, email: c.email, phone: c.phone, address: c.address, city: c.city,
  tags: c.tags, note: c.note, points: c.points, createdAt: c.createdAt,
  ordersCount: c.ordersCount, totalSpent: c.totalSpent, avgOrder: c.avgOrder,
  lastOrderAt: c.lastOrderAt,
});

/** Timeline event; never throws into the caller's main mutation. */
export async function logCustomerEvent(storeId: string, customerId: string, type: string, body: string, actor = '') {
  try {
    await prisma.customerEvent.create({
      data: { storeId, customerId, type, body: body.slice(0, 2000), actor: maskedActorIdentity(actor).slice(0, 200) },
    });
  } catch { /* timeline is best-effort, the mutation itself already succeeded */ }
}

/** Address book for a customer; lazily seeds a default from the legacy
 *  single address/city so existing customers see their address, once. */
/** Serialize every address-book mutation for one customer (account page,
 *  CRM, checkout remember-address, lazy seed). Without it, parallel adds
 *  blew the 20 cap, two defaults coexisted, and syncDefaultAddress could
 *  resurrect a just-replaced default into Customer.address/city. */
export async function addressBookTx<T>(customerId: string, fn: (tx: any) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx: any) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'address-book:' + customerId}))`;
    return fn(tx);
  });
}

export async function listAddresses(customer: { id: string; name: string; phone: string; address: string; city: string }) {
  let rows = await prisma.customerAddress.findMany({
    where: { customerId: customer.id }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
  });
  if (!rows.length && (customer.address || customer.city)) {
    // Seed under the lock with a re-check: parallel first reads each
    // seeded their own duplicate default.
    rows = await addressBookTx(customer.id, async (tx) => {
      const again = await tx.customerAddress.findMany({
        where: { customerId: customer.id }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      });
      if (again.length) return again;
      const seeded = await tx.customerAddress.create({
        data: { customerId: customer.id, label: 'Home', name: customer.name, phone: customer.phone,
          line: customer.address, city: customer.city, isDefault: true },
      });
      return [seeded];
    });
  }
  return rows;
}

/** Keep legacy Customer.address/city/phone = default address, so checkout
 *  prefill and every older screen keep working unchanged. */
export async function syncDefaultAddress(customerId: string, db: any = prisma) {
  const def = await db.customerAddress.findFirst({
    where: { customerId }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
  });
  if (def) {
    await db.customer.update({
      where: { id: customerId },
      data: { address: def.line, city: def.city, ...(def.phone ? { phone: def.phone } : {}) },
    });
  }
  return def;
}
