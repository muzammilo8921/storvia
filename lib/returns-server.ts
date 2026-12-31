// Returns/refunds/exchanges service — transactional, tenant-scoped.
// Every mutation: caller checks requireStore + role + assertStoreWritable
// ({fulfil:true} so refunds work after trial expiry, all plans, no gate).
import { randomBytes } from 'node:crypto';
import { prisma } from './prisma';
import { logActivity } from './auth';
import { parseJSON } from './utils';
import { generateGiftCode, giftCurrencyCode } from './gift-cards';
import { sendStoreTemplate } from './email-templates';
import { sendMail } from './mailer';
import { escapeHtml } from './utils';
import { notificationsFromSettings } from './notifications-settings';
import { providerRefund } from './payment-refunds';
import { emitWebhook, orderWebhookData, refundWebhookData, returnWebhookData } from './webhooks-out';
import { isPublicHttpUrl, isSafeInternalPath } from './url-guard';
import { maskedActorIdentity } from './whatsapp-otp-shared'; // dec31-next118: reserved phone-only actor masked
import { resolveVariantByTitle } from './variants'; // dec29-next67
import { normalizeKind, isVirtualKind, isPreorder } from './product-types'; // dec31-next135
import {
  allocatePaid, canTransition, caseNumber, computeRefund, cumulativeCheck,
  exchangeDifference, giftSplit, isReasonCode, orderStateAfterRefund,
  paidMinorOf, collectedMinorOf, refundableQty, refundNumber, returnSettingsFromStore,
  refundIdempotencyBases, refundIdempotencyWhere, refundIdempotencyMatch,
  toMajor, toMinor, windowCheck,
} from './returns';

const db: any = prisma;
export class ReturnError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}
const err = (m: string, s = 400) => { throw new ReturnError(m, s); };

export async function loadOrder(storeId: string, orderId: string, client: any = db) {
  const order = await client.order.findFirst({
    where: { id: orderId, storeId },
    include: { items: true, returnCases: { include: { lines: true } }, refunds: { orderBy: { createdAt: 'desc' } } },
  });
  if (!order) err('Order not found.', 404);
  return order;
}

/** Refundable qty + paid allocation per order item (for UI + validation). */
export function orderReturnables(order: any) {
  const alloc = allocatePaid(order.items, order);
  return order.items.map((item: any, i: number) => {
    const prior = (order.returnCases || []).flatMap((c: any) =>
      (c.lines || []).filter((l: any) => l.orderItemId === item.id)
        .map((l: any) => ({ status: c.status, qtyRequested: l.qtyRequested })));
    return { item, unitPaidMinor: alloc[i].unitPaidMinor, linePaidMinor: alloc[i].linePaidMinor,
      refundableQty: refundableQty(item.quantity, prior) };
  });
}

async function resyncStockMirror(tx: any, productId: string) {
  const vars = await tx.variant.findMany({ where: { productId }, select: { stock: true, active: true, trackStock: true } });
  if (vars.length) await tx.product.update({ where: { id: productId },
    data: { stock: vars.filter((v: any) => v.active !== false && v.trackStock !== false).reduce((s: number, v: any) => s + Math.max(0, v.stock), 0) } });
}

// dec31-next135: kind parity with checkout/POS/draft-convert/PATCH-cancel
// (moveOrderStock). This restock + the exchange decrement below were the
// last stock writers with no kind check: a digital/membership return
// restocked phantom sellable stock, a bundle return/exchange moved the
// bundle's own mirror instead of its components (components oversold /
// never came back), an untracked variant inflated on return and blocked
// an exchange at stock 0, backorder-allow blocked at 0, and a preorder
// exchange took stock early with no deposit/reservation recorded.
async function restockLine(tx: any, storeId: string, productId: string | null, variantTitle: string, qty: number) {
  if (!productId || qty <= 0) return;
  const prod = await tx.product.findFirst({ where: { id: productId, storeId }, include: { variants: true } });
  if (!prod) return;
  const kind = normalizeKind((prod as any).kind);
  // Digital/membership/preorder never decremented at sale: nothing to give back.
  if (isVirtualKind(kind) || isPreorder(prod)) return;
  if (kind === 'bundle') {
    const { bundleComponents } = await import('./product-types-server');
    for (const c of await bundleComponents(storeId, prod.id)) {
      // Withdrawn components were never taken (moveOrderStock parity).
      if (!c.trackStock || c.unavailable) continue;
      const need = c.qty * qty;
      if (c.variantId) {
        await tx.variant.update({ where: { id: c.variantId }, data: { stock: { increment: need } } });
        await resyncStockMirror(tx, c.componentProductId);
      } else {
        await tx.product.update({ where: { id: c.componentProductId }, data: { stock: { increment: need } } });
      }
    }
    return;
  }
  const variant :any = resolveVariantByTitle(prod.variants, variantTitle); // dec29-next67
  if (variant) {
    if (variant.trackStock === false) return; // untracked: sale took nothing
    await tx.variant.update({ where: { id: variant.id }, data: { stock: { increment: qty } } });
    await resyncStockMirror(tx, prod.id);
  } else if (!prod.variants.length) {
    await tx.product.update({ where: { id: prod.id }, data: { stock: { increment: qty } } });
  } // dec29-next67: unresolved variant title — never inflate the mirror
}

/** Take replacement stock for an exchange settle (dec31-next135, same
 *  kind parity as restockLine). Throws ReturnError 409 on short stock /
 *  withdrawn replacement / preorder; virtual + untracked take nothing. */
async function takeExchangeStock(tx: any, storeId: string, prod: any, variant: any, qty: number) {
  const kind = normalizeKind((prod as any).kind);
  if (isPreorder(prod))
    err(`Pre-order replacement cannot be exchanged here: ${prod.title}. Sell it through the storefront so deposit/release are recorded.`, 409);
  if (isVirtualKind(kind)) return;
  if (kind === 'bundle') {
    const { bundleComponents } = await import('./product-types-server');
    const comps = await bundleComponents(storeId, prod.id);
    if (!comps.length) err(`${prod.title} bundle has no contents yet.`, 409);
    for (const c of comps) {
      if (!c.trackStock || c.unavailable) {
        // A withdrawn component blocks a new sale of the bundle
        // (checkout parity); untracked components take nothing.
        if (c.unavailable) err(`Replacement product is unavailable: ${prod.title}.`, 409);
        continue;
      }
      const need = c.qty * qty;
      const backorder = c.backorder === 'allow' || c.backorder === 'allow_notify';
      if (c.variantId) {
        const r = await tx.variant.updateMany({
          where: { id: c.variantId, ...(backorder ? {} : { stock: { gte: need } }) },
          data: { stock: { decrement: need } } });
        if (r.count === 0) err(`Not enough stock for ${prod.title}.`, 409);
        await resyncStockMirror(tx, c.componentProductId);
      } else {
        const r = await tx.product.updateMany({
          where: { id: c.componentProductId, ...(backorder ? {} : { stock: { gte: need } }) },
          data: { stock: { decrement: need } } });
        if (r.count === 0) err(`Not enough stock for ${prod.title}.`, 409);
      }
    }
    return;
  }
  if (variant) {
    if (variant.trackStock === false) return; // untracked sells without stock movement
    const backorder = variant.backorder === 'allow' || variant.backorder === 'allow_notify';
    const r = await tx.variant.updateMany({
      where: { id: variant.id, ...(backorder ? {} : { stock: { gte: qty } }) },
      data: { stock: { decrement: qty } } });
    if (r.count === 0) err(`Not enough stock for ${prod.title}.`, 409);
    await resyncStockMirror(tx, prod.id);
  } else {
    const r = await tx.product.updateMany({ where: { id: prod.id, stock: { gte: qty } },
      data: { stock: { decrement: qty } } });
    if (r.count === 0) err(`Not enough stock for ${prod.title}.`, 409);
  }
}

function mail(store: any, key: any, order: any, vars: Record<string, string> = {}) {
  if (!order?.email) return;
  sendStoreTemplate(store, key, order.email, {
    customer_name: order.name || '', order_number: order.number,
    order_total: `${order.currency || 'Rs'} ${order.total}`,
    payment_method: order.paymentMethod || '', ...vars,
  }).catch(() => {});
}

export type CaseLineInput = { orderItemId: string; qty: number;
  exchangeProductId?: string; exchangeVariant?: string; exchangeQty?: number };

export async function createReturnCase(args: {
  store: any; orderId: string; createdBy: 'customer' | 'seller';
  kind: string; outcome: string; reasonCode?: string; reasonNote?: string;
  photoUrl?: string; lines: CaseLineInput[]; returnTracking?: string;
}) {
  const { store } = args;
  const settings = returnSettingsFromStore(store.settings);
  if (!settings.enabled && args.createdBy === 'customer') err('Returns are not available at this store.');
  if (!settings.selfServe && args.createdBy === 'customer') err('Please contact the store to arrange a return.');
  const kind = ['return', 'exchange', 'refund_only', 'cancel_request'].includes(args.kind) ? args.kind : 'return';
  let outcome = ['refund', 'store_credit', 'exchange', 'replacement'].includes(args.outcome) ? args.outcome : 'refund';
  if (kind === 'exchange') outcome = 'exchange';
  if (outcome === 'store_credit' && !settings.storeCreditEnabled && args.createdBy === 'customer')
    err('Store credit is not available. Choose a refund instead.');
  if ((kind === 'exchange' || outcome === 'exchange') && !settings.exchangeEnabled && args.createdBy === 'customer')
    err('Exchanges are not available at this store.');
  // dec29-next71: refundableQty was read, then the case created with no
  // lock/tx — two concurrent customer requests for the last returnable
  // unit both created cases (double restock / double exchange
  // replacement; the refund-money cap stops neither). Serialize per
  // order and re-read inside the tx, like transfer receive already did.
  let order: any;
  const created = await db.$transaction(async (tx: any) => {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'return-create:' + args.orderId}))`;
  order = await loadOrder(store.id, args.orderId, tx);
  if (order.status === 'draft')
    err('This is a draft order — convert or delete it instead of refunding.', 409);
  if (['cancelled'].includes(order.status)) err('This order is cancelled.');
  if (kind === 'cancel_request' && !['pending', 'confirmed', 'processing', 'ready_for_pickup'].includes(order.status)) // dec29-next54: pickup tayyar, mila nahi — cancel ho sakta hai
    err('This order has already shipped — request a return instead.');
  if ((kind === 'return' || kind === 'exchange')
    && !['shipped', 'delivered', 'partially_refunded'].includes(order.status))
    err('Only shipped or delivered orders can be returned.');
  if (args.createdBy === 'customer' && (kind === 'return' || kind === 'exchange')) {
    const w = windowCheck({ windowDays: settings.windowDays,
      deliveredAt: order.deliveredAt, createdAt: order.createdAt });
    if (!w.ok) err(w.error!);
  }
  if (!Array.isArray(args.lines) || !args.lines.length) err('Choose at least one item.');
  const returnables = orderReturnables(order);
  const byId = new Map<string, any>(returnables.map((r: any) => [r.item.id, r] as [string,any]));
  // Final-sale check (customer requests; seller can override their own rule).
  const productIds = [...new Set(args.lines.map(l => byId.get(l.orderItemId)?.item.productId).filter(Boolean))];
  const products = productIds.length
    ? await tx.product.findMany({ where: { id: { in: productIds }, storeId: store.id } }) : [];
  const prodById = new Map<string, any>(products.map((p: any) => [p.id, p]));

  const mergedLines = new Map<string, CaseLineInput>();
  for (const l of args.lines.slice(0, 50)) {
    const prev = mergedLines.get(l.orderItemId);
    if (prev && !l.exchangeProductId && !prev.exchangeProductId)
      prev.qty = Math.floor(Number(prev.qty) || 0) + Math.floor(Number(l.qty) || 0);
    else if (prev) err('Send each order item once per return request.');
    else mergedLines.set(l.orderItemId, { ...l });
  }
  const linesData: any[] = [];
  for (const l of mergedLines.values()) {
    const r:any = byId.get(l.orderItemId);
    if (!r) err('An item on this request is not on the order.');
    const qty = Math.floor(Number(l.qty) || 0);
    if (qty < 1) continue;
    if (qty > r.refundableQty)
      err(`Only ${r.refundableQty} × ${r.item.title} can still be returned.`);
    if (args.createdBy === 'customer' && r.item.productId) {
      const p: any = prodById.get(r.item.productId);
      if (p && (p.finalSale || (p.collectionId && settings.finalSaleCollectionIds.includes(p.collectionId))))
        err(`${r.item.title} is final sale and cannot be returned.`);
    }
    let ex: any = { exchangeProductId: '', exchangeVariant: '', exchangeQty: 0, exchangeUnitMinor: 0 };
    if (l.exchangeProductId && kind !== 'exchange' && outcome !== 'exchange' && outcome !== 'replacement')
      err('A replacement item needs an exchange request.');
    if (l.exchangeProductId) {
      const ep = await tx.product.findFirst({
        where: { id: l.exchangeProductId, storeId: store.id, status: 'active' },
        include: { variants: true } });
      if (!ep) err('Replacement product is unavailable.');
      const ev = l.exchangeVariant
        ? ep.variants.find((v: any) => v.title === l.exchangeVariant) : ep.variants[0];
      if (l.exchangeVariant && !ev) err('Replacement variant is unavailable.');
      // dec29-next65: a customer exchange replaces what they return —
      // exchangeQty was capped only at 999, so returning 1 item could
      // mint a 999-unit replacement order (balance due on paper, stock
      // decremented at settle). Seller-created cases keep the override
      // (their own rule, same as final-sale above).
      const wantExchangeQty = Math.floor(Number(l.exchangeQty) || qty);
      if (args.createdBy === 'customer' && wantExchangeQty > qty)
        err('Exchange quantity cannot be more than the quantity you are returning.');
      ex = { exchangeProductId: ep.id, exchangeVariant: ev && ep.variants.length > 1 ? ev.title : (l.exchangeVariant || ''),
        exchangeQty: Math.min(999, Math.max(1, wantExchangeQty)),
        exchangeUnitMinor: toMinor(ev ? ev.price : ep.price, order.currency || 'PKR') };
    }
    linesData.push({ orderItemId: r.item.id, productId: r.item.productId,
      title: r.item.title, variant: r.item.variant || '', qtyRequested: qty,
      unitPaidMinor: r.unitPaidMinor, ...ex });
  }
  if (!linesData.length) err('Choose at least one item with a quantity.');
  if ((kind === 'exchange' || outcome === 'exchange') && !linesData.some(l => l.exchangeProductId))
    err('Choose a replacement item for the exchange.');

  return tx.returnCase.create({
    data: {
      storeId: store.id, orderId: order.id, number: caseNumber(), kind, outcome,
      status: args.createdBy === 'seller' ? 'approved' : 'requested',
      reasonCode: isReasonCode(args.reasonCode) ? args.reasonCode : 'other',
      reasonNote: String(args.reasonNote || '').slice(0, 500),
      // Public https (or same-site path) only: the seller taps this
      // customer-supplied link, so http/protocol-relative ('//', '/\\')
      // is a phishing downgrade and loopback/userinfo probes/phishes.
      photoUrl: (() => { const v = String(args.photoUrl || '').trim().slice(0, 500);
        return isPublicHttpUrl(v, { httpsOnly: true }) || isSafeInternalPath(v) ? v : ''; })(),
      customerEmail: order.email, customerPhone: order.phone || '',
      instructions: settings.instructions,
      returnTracking: String(args.returnTracking || '').slice(0, 100),
      createdBy: args.createdBy,
      decidedAt: args.createdBy === 'seller' ? new Date() : null,
      lines: { create: linesData },
    },
    include: { lines: true },
  });
  });
  emitWebhook(store.id, args.createdBy === 'customer' ? 'return.requested' : 'return.updated',
    returnWebhookData(created, order.number)).catch(() => {});
  await logActivity(args.createdBy === 'seller' ? 'seller' : order.email,
    `return.${kind}.created`, `${store.slug} ${order.number} case=${created.number}`);
  if (args.createdBy === 'customer') {
    mail(store, 'return_requested', order, { return_number: created.number });
    const notif = notificationsFromSettings(store.settings);
    if (notif.sellerEmail)
      sendMail(notif.sellerEmail, `New return request ${created.number} — ${store.name}`,
        escapeHtml(`Order ${order.number}: ${kind} request ${created.number} from ${order.email}. Open Returns in your dashboard.`)).catch(() => {});
  }
  return created;
}

export async function decideCase(args: { store: any; caseId: string;
  action: 'approve' | 'decline'; instructions?: string; declineReason?: string; actor: string }) {
  const c = await db.returnCase.findFirst({ where: { id: args.caseId, storeId: args.store.id },
    include: { lines: true, order: true } });
  if (!c) err('Return not found.', 404);
  const to = args.action === 'approve' ? 'approved' : 'declined';
  // dec29-next71: re-deciding the same outcome is an idempotent replay,
  // not a second decision — it re-mailed the customer every time.
  if (c.status === to) return c;
  if (!canTransition(c.status, to)) err(`This return is already ${c.status}.`, 409);
  // dec29-next71: CAS on the status read — concurrent approve+decline
  // both landed (last writer won, both mails sent). One winner only.
  const claimed = await db.returnCase.updateMany({
    where: { id: c.id, status: c.status }, data: {
    status: to, decidedAt: new Date(),
    instructions: args.action === 'approve'
      ? String(args.instructions || c.instructions || '').slice(0, 1000) : c.instructions,
    declineReason: args.action === 'decline' ? String(args.declineReason || '').slice(0, 500) : '',
  } });
  if (!claimed.count) err('This return was just decided. Refresh.', 409);
  const updated = await db.returnCase.findFirst({ where: { id: c.id }, include: { lines: true } });
  // next149: approve/decline was silent to return.updated subscribers
  // (only staff creation emitted it). CAS winner only; replay returned above.
  emitWebhook(args.store.id, 'return.updated', returnWebhookData(updated, c.order?.number)).catch(() => {});
  await logActivity(args.actor, `return.${to}`, `${args.store.slug} ${c.number}`);
  mail(args.store, to === 'approved' ? 'return_approved' : 'return_declined', c.order,
    { return_number: c.number, return_instructions: updated.instructions || updated.declineReason || '' });
  return updated;
}

export async function receiveCase(args: { store: any; caseId: string; actor: string;
  lines: { lineId: string; qtyReceived: number; qtyRestock: number; qtyDamaged: number }[];
  returnTracking?: string }) {
  const c = await db.returnCase.findFirst({ where: { id: args.caseId, storeId: args.store.id },
    include: { lines: true, order: true } });
  if (!c) err('Return not found.', 404);
  if (!['approved', 'in_transit', 'received', 'inspected'].includes(c.status))
    err(`Items cannot be received while this return is ${c.status}.`, 409);
  const { updated, changed } = await db.$transaction(async (tx: any) => {
    // dec29-next71: serialize receives per case and re-read status
    // inside — the snapshot delta double-restocked on duplicate lineId
    // entries and on concurrent receives, and a receive racing a
    // settle resurrected a completed case back to 'inspected'.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'return-receive:' + c.id}))`;
    const freshCase = await tx.returnCase.findFirst({ where: { id: c.id, storeId: args.store.id } });
    if (!freshCase || !['approved', 'in_transit', 'received', 'inspected'].includes(freshCase.status))
      err(`Items cannot be received while this return is ${freshCase?.status || 'gone'}.`, 409);
    const freshLines = await tx.returnLine.findMany({ where: { caseId: c.id } });
    // Duplicate lineId entries: last wins, applied once (transfer
    // receive's wanted-Map shape), never a second delta off the snapshot.
    const inputs = [...new Map(args.lines.slice(0, 50).map(l => [l.lineId, l])).values()];
    let changed = freshCase.status !== 'inspected';
    for (const input of inputs) {
      const line = freshLines.find((l: any) => l.id === input.lineId);
      if (!line) err('A line on this return was not found.');
      const qtyReceived = Math.min(line.qtyRequested, Math.max(0, Math.floor(Number(input.qtyReceived) || 0)));
      const qtyDamaged = Math.min(qtyReceived, Math.max(0, Math.floor(Number(input.qtyDamaged) || 0)));
      const qtyRestock = Math.min(qtyReceived - qtyDamaged, Math.max(0, Math.floor(Number(input.qtyRestock) || 0)));
      // Restock only the newly-restocked delta — partial processing and
      // repeat receives can never double-restock.
      const delta = Math.max(0, qtyRestock - (line.restockedQty || 0));
      if (delta > 0) await restockLine(tx, args.store.id, line.productId, line.variant, delta);
      if (qtyReceived !== (line.qtyReceived || 0) || qtyDamaged !== (line.qtyDamaged || 0)
        || qtyRestock !== (line.qtyRestock || 0)) changed = true;
      await tx.returnLine.update({ where: { id: line.id }, data: {
        qtyReceived, qtyDamaged, qtyRestock,
        restockedQty: Math.max(line.restockedQty || 0, qtyRestock) } });
      line.qtyReceived = qtyReceived; line.qtyDamaged = qtyDamaged;
      line.qtyRestock = qtyRestock;
      line.restockedQty = Math.max(line.restockedQty || 0, qtyRestock);
    }
    // CAS: a settle completing mid-receive wins — roll back the restock
    // instead of resurrecting the completed case to 'inspected'.
    const claimed = await tx.returnCase.updateMany({
      where: { id: c.id, status: { in: ['approved', 'in_transit', 'received', 'inspected'] } },
      data: {
      status: 'inspected', receivedAt: freshCase.receivedAt || new Date(),
      returnTracking: String(args.returnTracking || freshCase.returnTracking || '').slice(0, 100),
    } });
    if (!claimed.count) err('This return was just settled. Refresh.', 409);
    return { updated: await tx.returnCase.findFirst({ where: { id: c.id }, include: { lines: true } }), changed };
  });
  // next149: receive/inspect transition (or qty change) was silent.
  if (changed) emitWebhook(args.store.id, 'return.updated', returnWebhookData(updated, c.order?.number)).catch(() => {});
  try { const { notifyBackInStockSafe } = await import('./back-in-stock');
    for (const l of updated.lines) if (l.productId && l.qtyRestock > 0) await notifyBackInStockSafe(l.productId); } catch {}
  await logActivity(args.actor, 'return.received', `${args.store.slug} ${c.number}`);
  mail(args.store, 'return_received', c.order, { return_number: c.number });
  return updated;
}

/** Reserve refundedMinor inside tx; throws when the cumulative cap breaks. */
async function reserveRefund(tx: any, order: any, amountMinor: number) {
  const paid = collectedMinorOf(order);
  if(paid<=0)err('Payment not collected yet — cancel the order instead of refunding.',409);
  const check = cumulativeCheck(paid, order.refundedMinor || 0, amountMinor);
  if (!check.ok)
    err(amountMinor <= 0 ? 'Refund amount must be more than 0.'
      : `Refund exceeds the remaining paid amount (${toMajor(check.remainingMinor, order.currency)} ${order.currency}).`);
  const r = await tx.order.updateMany({
    where: { id: order.id, refundedMinor: { lte: paid - amountMinor } },
    data: { refundedMinor: { increment: amountMinor },
      ...(order.paidMinor > 0 ? {} : { paidMinor: paid }) },
  });
  if (r.count === 0) err('Another refund was just recorded. Refresh and try again.', 409);
  return paid;
}

async function applyOrderRefundState(tx: any, orderId: string) {
  const order = await tx.order.findUnique({ where: { id: orderId },
    include: { items: true, returnCases: { include: { lines: true } } } });
  const paid = paidMinorOf(order);
  const totalQty = order.items.reduce((s: number, i: any) => s + i.quantity, 0);
  const returnedQty = order.returnCases
    .filter((c: any) => c.status === 'completed')
    .flatMap((c: any) => c.lines)
    .reduce((s: number, l: any) => s + Math.max(l.qtyReceived || 0, 0), 0);
  const state = orderStateAfterRefund({ status: order.status,
    paymentStatus: order.paymentStatus, paidMinor: paid,
    refundedMinor: order.refundedMinor || 0,
    allLinesReturned: totalQty > 0 && returnedQty >= totalQty });
  // Discount usage restored once, only on full refund (cancel path parity).
  let discountRestored = order.discountRestored;
  if (state.paymentStatus === 'refunded' && order.discountCode && !order.discountRestored) {
    await tx.discount.updateMany({ where: { storeId: order.storeId, code: order.discountCode, usedCount: { gt: 0 } },
      data: { usedCount: { decrement: 1 } } });
    discountRestored = true;
  }
  await tx.order.update({ where: { id: orderId }, data: { ...state, discountRestored } });
  return { ...order, ...state };
}

/** Full refund revokes digital purchases (grants/subscriptions/
 *  memberships/preorders), like cancellation already did — before
 *  this, a fully-refunded buyer kept downloading / stayed a member.
 *  Partial refunds never revoke. Idempotent (revokePurchases legs are
 *  conditional), so mark-paid / provider-confirm / ledger-retry can
 *  all re-run it; a failure throws instead of reporting clean success
 *  (the refund row is already recorded — retrying the same action
 *  re-runs the revoke). Dynamic import avoids a module cycle. */
export async function revokeIfFullyRefunded(orderId: string) {
  const order = await db.order.findUnique({ where: { id: orderId },
    select: { paymentStatus: true, status: true } });
  if (!order || order.paymentStatus !== 'refunded') return;
  const { revokePurchases } = await import('./product-types-server');
  await revokePurchases(orderId);
}

export async function settleCase(args: { store: any; caseId: string; actor: string;
  method?: string; includeShipping?: boolean; includeTax?: boolean;
  restockingFeePercent?: number; returnShippingFeeMinor?: number;
  amountOverrideMinor?: number | null; storeCreditMinor?: number;
  idempotencyKey?: string; note?: string }) {
  const store = args.store;
  const settings = returnSettingsFromStore(store.settings);
  const c = await db.returnCase.findFirst({ where: { id: args.caseId, storeId: store.id },
    include: { lines: true, order: { include: { items: true } }, refunds: true } });
  if (!c) err('Return not found.', 404);
  if (c.status === 'completed') return { case: c, refunds: c.refunds, duplicate: true };
  if (['requested', 'declined', 'cancelled'].includes(c.status))
    err(`This return is ${c.status} — approve it before settling.`, 409);
  const order = c.order;
  const needsReceipt = ['return', 'exchange'].includes(c.kind);
  if (needsReceipt && !['received', 'inspected'].includes(c.status))
    err('Receive the items before refunding — restock and refund happen on receipt.', 409);

  // Value of what came back (received qty; refund_only/cancel = requested).
  const valueLines = c.lines.map((l: any) => ({
    unitPaidMinor: l.unitPaidMinor,
    qty: needsReceipt ? (l.qtyReceived || 0) : l.qtyRequested }));
  const returnedMinor = valueLines.reduce((s: number, l: any) => s + l.unitPaidMinor * l.qty, 0);

  // --- Exchange: replacement order + difference either way ---
  if (c.kind === 'exchange' || c.outcome === 'exchange' || c.outcome === 'replacement') {
    // dec29-next65: legacy/corrupt customer cases (created before the
    // create-time cap) settle at most what was received back per line;
    // seller-created cases keep their deliberate quantities.
    const effExchangeQty = (l: any) => c.createdBy === 'customer'
      ? Math.min(Math.max(0, l.exchangeQty || 0), needsReceipt ? (l.qtyReceived || 0) : (l.qtyRequested || 0))
      : Math.max(0, l.exchangeQty || 0);
    const replacementMinor = c.lines.reduce((s: number, l: any) =>
      s + (l.exchangeUnitMinor || 0) * effExchangeQty(l), 0);
    const { balanceDueMinor, refundDueMinor } = exchangeDifference(returnedMinor, replacementMinor);
    // dec31-next133: the returned-goods credit is prepaid value, not a
    // promo discount. Recording it as plain discount + paidMinor=
    // balanceDue made allocatePaid value a later return of the
    // replacement at balance-only (or 0 when fully covered), capped
    // refunds below what the customer had paid, and let a cancel trap
    // the credit. Checkout convention: paidMinor = full covered value
    // (total+gift+loyalty); giftCardMinor marks the prepaid portion
    // allocatePaid counts as paid (no gift code/amount: no card exists,
    // so refund/cancel legs pay it as cash, never "restore" a phantom).
    const creditMinor = Math.min(returnedMinor, replacementMinor);
    if (refundDueMinor > 0 && !cumulativeCheck(paidMinorOf(order), order.refundedMinor || 0, refundDueMinor).ok)
      err('Exchange refund exceeds the remaining paid amount.');
    const result = await db.$transaction(async (tx: any) => {
      const claimed = await tx.returnCase.updateMany({
        where: { id: c.id, status: { in: ['approved', 'in_transit', 'received', 'inspected'] } },
        data: { status: 'completed', completedAt: new Date(), balanceDueMinor } });
      if (claimed.count === 0) err('This return was just settled. Refresh.', 409);
      // Replacement order: stock decremented conditionally (no oversell).
      const items: any[] = [];
      for (const l of c.lines.filter((x: any) => x.exchangeProductId)) {
        if (effExchangeQty(l) < 1) continue; // nothing received back on this line: no replacement unit
        const prod = await tx.product.findFirst({ where: { id: l.exchangeProductId, storeId: store.id },
          include: { variants: true } });
        if (!prod) err('Replacement product is unavailable.');
        // dec31-next135: create-time required status active, settle did
        // not re-check — a product withdrawn (or variant deactivated)
        // after the case was created still settled as a replacement.
        if (prod.status !== 'active') err('Replacement product is unavailable.', 409);
        const variant :any = resolveVariantByTitle(prod.variants, l.exchangeVariant); // dec29-next67
        // dec29-next67: exchange variant renamed/deleted since the case
        // was created — fail closed instead of decrementing the mirror
        // pool (other variants' stock) and minting the replacement.
        if (!variant && prod.variants.length) err('Replacement variant is unavailable.', 409);
        if (variant && variant.active === false) err('Replacement variant is unavailable.', 409);
        const qty = Math.max(1, effExchangeQty(l) || 1); // dec29-next65: legacy customer cap, see above
        await takeExchangeStock(tx, store.id, prod, variant, qty);
        items.push({ productId: prod.id, title: prod.title,
          variant: l.exchangeVariant || '', price: toMajor(l.exchangeUnitMinor, order.currency), quantity: qty });
      }
      const number = 'SV-' + Date.now().toString(36).toUpperCase() + randomBytes(3).toString('hex').toUpperCase();
      const replacement = await tx.order.create({ data: {
        storeId: store.id, customerId: order.customerId, number, channel: 'exchange',
        email: order.email, name: order.name, phone: order.phone,
        address: order.address, city: order.city, status: 'confirmed',
        paymentMethod: order.paymentMethod,
        paymentStatus: balanceDueMinor > 0 ? 'pending' : 'paid',
        currency: order.currency, marketCountry: order.marketCountry || '',
        subtotal: toMajor(replacementMinor, order.currency),
        discount: toMajor(creditMinor, order.currency),
        shipping: 0, tax: 0, total: toMajor(balanceDueMinor, order.currency),
        paidMinor: replacementMinor, giftCardMinor: creditMinor,
        timeline: JSON.stringify([{ id: `exchange-${randomBytes(6).toString('hex')}`,
          kind: 'exchange', actor: args.actor, at: new Date().toISOString(),
          body: `Exchange replacement for ${order.number} · case ${c.number} · credit ${toMajor(creditMinor, order.currency)} ${order.currency}${balanceDueMinor > 0 ? ` · balance due ${toMajor(balanceDueMinor, order.currency)} ${order.currency}` : ''}` }]),
        note: `[Exchange for ${order.number} · case ${c.number}${balanceDueMinor > 0 ? ` · balance due ${toMajor(balanceDueMinor, order.currency)} ${order.currency}` : ''}]`,
        items: { create: items },
      } });
      await tx.returnCase.update({ where: { id: c.id }, data: { replacementOrderId: replacement.id } });
      return { replacement, items };    
    });
    let refunds: any[] = [];
    if (refundDueMinor > 0)
      refunds = await createRefundLedger({ store, order, returnCase: c, actor: args.actor,
        amountMinor: refundDueMinor, method: args.method, reason: c.reasonNote || 'Exchange difference',
        reasonCode: c.reasonCode, itemsMinor: returnedMinor,
        idempotencyKey: `${args.idempotencyKey || 'case:' + c.id}:exdiff`, note: args.note });
    await db.$transaction(async (tx: any) => { await applyOrderRefundState(tx, order.id); });
    await logActivity(args.actor, 'return.exchange.settled',
      `${store.slug} ${c.number} replacement=${result.replacement.number} due=${balanceDueMinor} refund=${refundDueMinor}`);
    // dec31-next133: a confirmed replacement is a real new order — it
    // previously emitted no order.created webhook and never activated
    // digital/membership lines (a digital exchange granted nothing).
    // Fully covered, or COD/bank confirmed (PATCH policy), activates
    // now; online balance-due activates on payment/forward transition.
    emitWebhook(store.id, 'order.created',
      orderWebhookData({ ...result.replacement, items: result.items })).catch(() => {});
    let warning = '';
    try {
      const { activatePurchases } = await import('./product-types-server');
      await activatePurchases(result.replacement.id, {
        paid: balanceDueMinor === 0
          || ['cod', 'bank_transfer'].includes(order.paymentMethod || 'cod') });
    } catch (e: any) {
      warning = 'Replacement saved, but digital/membership activation failed — save the replacement order status again to retry.';
      await logActivity(args.actor, 'return.exchange.activation_failed',
        `${store.slug} ${c.number} ${result.replacement.number}: ${e?.message || ''}`).catch(() => {});
    }
    mail(store, 'return_received', order, { return_number: c.number,
      return_instructions: `Replacement order ${result.replacement.number} is confirmed.${balanceDueMinor > 0 ? ` Balance due: ${order.currency} ${toMajor(balanceDueMinor, order.currency)}.` : ''}` });
    const done = await db.returnCase.findUnique({ where: { id: c.id }, include: { lines: true, refunds: true } });
    emitWebhook(store.id, 'return.updated', returnWebhookData(done, order.number)).catch(() => {}); // next149
    return { case: done, refunds, replacementOrder: result.replacement,
      ...(warning ? { warning } : {}) };
  }

  // --- Cancel request: cancel + restock + refund prepaid amount ---
  if (c.kind === 'cancel_request') {
    const prepaidCheck = ['paid', 'partially_refunded'].includes(order.paymentStatus);
    const dueCheck = paidMinorOf(order) - (order.refundedMinor || 0);
    if (prepaidCheck && dueCheck > 0
      && !cumulativeCheck(paidMinorOf(order), order.refundedMinor || 0, dueCheck).ok)
      err('Refund exceeds the remaining paid amount.');
    await db.$transaction(async (tx: any) => {
      const claimed = await tx.returnCase.updateMany({
        where: { id: c.id, status: { in: ['approved', 'in_transit'] } },
        data: { status: 'completed', completedAt: new Date() } });
      if (claimed.count === 0) err('This request was just settled. Refresh.', 409);
      const fresh = await tx.order.findUnique({ where: { id: order.id }, include: { items: true } });
      if (!['pending', 'confirmed', 'processing', 'ready_for_pickup'].includes(fresh.status))
        err('This order has already shipped — it cannot be cancelled now.', 409);
      await tx.order.update({ where: { id: order.id }, data: { status: 'cancelled' } });
      for (const item of fresh.items)
        await restockLine(tx, store.id, item.productId, item.variant, item.quantity);
    });
    const prepaid = ['paid', 'partially_refunded'].includes(order.paymentStatus);
    let refunds: any[] = [];
    const due = paidMinorOf(order) - (order.refundedMinor || 0);
    if (prepaid && due > 0)
      refunds = await createRefundLedger({ store, order, returnCase: c, actor: args.actor,
        amountMinor: due, method: args.method, reason: c.reasonNote || 'Order cancelled',
        reasonCode: c.reasonCode, itemsMinor: returnedMinor,
        idempotencyKey: args.idempotencyKey || 'case:' + c.id, note: args.note });
    // Cancelled here must revoke like PATCH-cancel does: an unpaid (or
    // partially prepaid) cancel created no full refund, so the
    // refund-triggered revoke above never fired and downloads stayed.
    const { revokePurchases } = await import('./product-types-server');
    await revokePurchases(order.id);
    await logActivity(args.actor, 'return.cancel.settled', `${store.slug} ${c.number}`);
    mail(store, 'order_cancelled', order, {});
    const done = await db.returnCase.findUnique({ where: { id: c.id }, include: { lines: true, refunds: true } });
    emitWebhook(store.id, 'return.updated', returnWebhookData(done, order.number)).catch(() => {}); // next149
    return { case: done, refunds };
  }

  // --- Refund / store credit (split allowed) ---
  const shippingMinor = args.includeShipping ? toMinor(order.shipping, order.currency) : 0;
  const taxMinor = args.includeTax ? toMinor(order.tax, order.currency) : 0;
  const calc = computeRefund({ lines: valueLines, shippingMinor, taxMinor,
    restockingFeePercent: args.restockingFeePercent ?? settings.restockingFeePercent,
    returnShippingFeeMinor: args.returnShippingFeeMinor
      ?? (settings.returnShippingPayer === 'flat' ? settings.returnShippingFeeMinor : 0),
    amountOverrideMinor: args.amountOverrideMinor ?? null });
  if (calc.amountMinor <= 0) err('Refund amount is 0 after fees — check quantities and fees.');
  const creditMinor = c.outcome === 'store_credit'
    ? calc.amountMinor
    : Math.min(calc.amountMinor, Math.max(0, Math.floor(args.storeCreditMinor || 0)));
  const { amountMinor: _calcAmount, ...calcParts } = calc;
  const refunds: any[] = [];
  if (creditMinor > 0)
    refunds.push(...await createRefundLedger({ store, order, returnCase: c, actor: args.actor,
      amountMinor: creditMinor, method: 'store_credit', reason: c.reasonNote,
      reasonCode: c.reasonCode, ...calcParts,
      idempotencyKey: `${args.idempotencyKey || 'case:' + c.id}:credit`, note: args.note }));
  if (calc.amountMinor - creditMinor > 0)
    refunds.push(...await createRefundLedger({ store, order, returnCase: c, actor: args.actor,
      amountMinor: calc.amountMinor - creditMinor, method: args.method,
      reason: c.reasonNote, reasonCode: c.reasonCode, ...calcParts,
      idempotencyKey: args.idempotencyKey || 'case:' + c.id, note: args.note }));
  const done = await db.$transaction(async (tx: any) => {
    // next149: CAS like the exchange/cancel branches — unconditional
    // update let a concurrent settle re-complete (and would double-emit).
    const claimedDone = await tx.returnCase.updateMany({
      where: { id: c.id, status: { in: ['approved', 'in_transit', 'received', 'inspected'] } },
      data: { status: 'completed', completedAt: new Date() } });
    if (!claimedDone.count) err('This return was just settled. Refresh.', 409);
    await applyOrderRefundState(tx, order.id);
    return tx.returnCase.findUnique({ where: { id: c.id }, include: { lines: true, refunds: true } });
  });
  emitWebhook(store.id, 'return.updated', returnWebhookData(done, order.number)).catch(() => {}); // next149
  await revokeIfFullyRefunded(order.id);
  await logActivity(args.actor, 'return.settled',
    `${store.slug} ${c.number} amount=${calc.amountMinor} ${order.currency}`);
  return { case: done, refunds };
}

/** Ledger rows for one refund amount: gift portion first (restored to the
 *  original gift card, paid), remainder by chosen method. Provider refunds
 *  stay processing until the provider/webhook confirms; COD/bank/wallet
 *  stay pending until mark-paid; store credit issues a gift card (paid). */
export async function createRefundLedger(args: {
  store: any; order: any; returnCase?: any; actor: string; amountMinor: number;
  method?: string; reason?: string; reasonCode?: string; itemsMinor?: number;
  shippingMinor?: number; taxMinor?: number; restockingFeeMinor?: number;
  returnShippingFeeMinor?: number; idempotencyKey?: string; note?: string;
}) {
  const { store, order } = args;
  if (order.status === 'draft')
    err('This is a draft order — convert or delete it instead of refunding.', 409);
  if (order.status === 'cancelled') err('This order is cancelled.', 409);
  const settings = returnSettingsFromStore(store.settings);
  const keyBase = String(args.idempotencyKey || `${order.id}:${Date.now()}:${randomBytes(4).toString('hex')}`).slice(0, 120);
  // dec30-next105: prior-row lookup pinned to this store+order and to
  // internal suffixes only. The old global prefix lookup returned other
  // stores' refunds (incl. paid store-credit codes) to any seller admin
  // supplying a short prefix key like "case". New rows store the
  // namespaced base so a planted key in another store cannot collide
  // on the global unique index either.
  const bases = refundIdempotencyBases(store.id, order.id, keyBase);
  const existing = (await db.refund.findMany({
    where: refundIdempotencyWhere(store.id, order.id, bases) }))
    .filter((r: any) => refundIdempotencyMatch(String(r.idempotencyKey || ''), bases));
  const live = existing.filter((r: any) => !['failed', 'cancelled'].includes(r.status));
  const liveSum = live.reduce((sum: number, r: any) => sum + r.amountMinor, 0);
  if (live.length && args.idempotencyKey && liveSum >= args.amountMinor) {
    await revokeIfFullyRefunded(order.id); return live; }
  // Partial ledger (e.g. gift leg paid, provider leg failed): resume only
  // the remainder under a retry key — never double-pay the settled part.
  const amountMinor = args.amountMinor - (args.idempotencyKey ? liveSum : 0);
  const key = existing.length ? `${bases[0]}:retry${existing.length}` : bases[0];

  const fresh = await db.order.findUnique({ where: { id: order.id } });
  if(amountMinor>collectedMinorOf(fresh)-(fresh.refundedMinor||0))err('Payment not collected yet — cancel the order instead of refunding.',409);
  const giftTotalMinor = (fresh.giftCardMinor || 0)
    || toMinor(Number(fresh.giftCardAmount) || 0, order.currency || 'PKR');
  const { giftMinor, restMinor } = giftSplit(amountMinor,
    giftTotalMinor, fresh.giftRefundedMinor || 0);
  const rows: any[] = [];

  const makeRow = async (amountMinor: number, method: string, suffix: string,
    extra: Record<string, any> = {}, onTx?: (tx: any) => Promise<void>) => {
    const row = await db.$transaction(async (tx: any) => {
      const o = await tx.order.findUnique({ where: { id: order.id } });
      await reserveRefund(tx, o, amountMinor);
      if (onTx) await onTx(tx);
      return tx.refund.create({ data: {
        storeId: store.id, orderId: order.id,
        returnCaseId: args.returnCase?.id || null, number: refundNumber(),
        amountMinor, currency: order.currency || 'PKR', method,
        status: extra.status || 'pending', provider: extra.provider || '',
        providerRef: extra.providerRef || '',
        idempotencyKey: `${key}${suffix}`,
        reason: String(args.reason || '').slice(0, 500),
        reasonCode: isReasonCode(args.reasonCode) ? args.reasonCode : 'other',
        itemsMinor: args.itemsMinor || 0, shippingMinor: args.shippingMinor || 0,
        taxMinor: args.taxMinor || 0,
        restockingFeeMinor: args.restockingFeeMinor || 0,
        returnShippingFeeMinor: args.returnShippingFeeMinor || 0,
        giftCardMinor: extra.giftCardMinor || 0,
        storeCreditCode: extra.storeCreditCode || '',
        actorEmail: maskedActorIdentity(args.actor), note: String(args.note || '').slice(0, 500),
        paidAt: extra.status === 'paid' ? new Date() : null,
      } });
    });
    rows.push(row);
    return row;
  };

  if (giftMinor > 0 && fresh.giftCardCode) {
    await makeRow(giftMinor, 'gift_card', ':gift', { status: 'paid', giftCardMinor: giftMinor },
      async (tx: any) => {
        // dec29-next74: restore in CARD-balance units, split per card.
        // The old code incremented the FIRST card by the order-currency
        // amount: a $100 base card spent Rs28,000 in a PKR market was
        // refund-restored +28,000 balance units (manufacture by the
        // exchange rate, repeatable buy/refund), and multi-card orders
        // consolidated every card's share onto the first bearer code.
        // orderGiftCards.baseAmount is the exact debit snapshot (the
        // cancel/reactivate paths already restore from it); restore the
        // same proportion of it as giftMinor is of the gift total.
        const restore = async (card: any, back: number) => {
          if (!card || !(back > 0)) return;
          const restored = await tx.giftCard.update({ where: { id: card.id },
            data: { balance: { increment: back } } });
          await tx.giftCardLedger.create({ data: { storeId: store.id, giftCardId: card.id,
            orderId: order.id, delta: back,
            balanceAfter: restored.balance, reason: 'refund', note: 'Gift portion restored on refund' } });
          // No .catch(() => {}): a swallowed ledger write committed the
          // balance restore with no audit row; failure rolls the tx back.
        };
        const ogRows = await tx.orderGiftCard.findMany({ where: { orderId: order.id } })
          .catch(() => []);
        if (ogRows.length) {
          let remaining = giftMinor;
          // Skip the share already refunded on earlier partial refunds:
          // walk rows in order consuming giftRefundedMinor first.
          let skip = Math.max(0, Math.floor(fresh.giftRefundedMinor || 0));
          for (const og of ogRows) {
            const ogMinor = toMinor(Number(og.amount) || 0, order.currency || 'PKR');
            if (ogMinor <= 0) continue;
            const skipped = Math.min(skip, ogMinor); skip -= skipped;
            const part = Math.min(ogMinor - skipped, remaining);
            if (part <= 0) continue;
            remaining -= part;
            const fullBack = Number(og.baseAmount) > 0 ? Number(og.baseAmount) : Number(og.amount) || 0;
            const back = Math.round(fullBack * (part / ogMinor) * 100) / 100;
            const card = og.giftCardId
              ? await tx.giftCard.findFirst({ where: { id: og.giftCardId, storeId: store.id } })
              : await tx.giftCard.findFirst({ where: { storeId: store.id, code: og.code } });
            await restore(card, back);
            if (remaining <= 0) break;
          }
        } else {
          // Legacy order (no baseAmount snapshot): same-currency card
          // restores the order amount; a cross-currency card has no
          // known rate, so cap the restore at its issued initial —
          // never manufacture past what was issued.
          const card = await tx.giftCard.findFirst({ where: { storeId: store.id, code: fresh.giftCardCode } });
          if (card) {
            let back = toMajor(giftMinor, order.currency);
            const cardCur = giftCurrencyCode(card.currency);
            if (cardCur && cardCur !== giftCurrencyCode(order.currency) && Number(card.initial) > 0)
              back = Math.min(back, Math.max(0, Number(card.initial) - Math.max(0, Number(card.balance) || 0)));
            await restore(card, Math.round(back * 100) / 100);
          }
        }
        await tx.order.update({ where: { id: order.id },
          data: { giftRefundedMinor: { increment: giftMinor } } });
      });
  } else if (giftMinor > 0) {
    // Gift portion known but card code missing (legacy): fall through to rest.
  }
  const rest = giftMinor > 0 && fresh.giftCardCode ? restMinor : amountMinor;
  if (rest <= 0) { await afterRefund(store, order, rows); return rows; }

  let method = ['provider', 'cod_payout', 'bank', 'wallet', 'store_credit', 'manual']
    .includes(String(args.method)) ? String(args.method) : '';
  if (!method)
    method = order.paymentMethod === 'cod' ? 'cod_payout'
      : order.paymentMethod === 'bank_transfer' ? 'bank'
      : ['stripe', 'safepay', 'payfast', 'jazzcash', 'easypaisa', 'raast'].includes(order.paymentMethod)
        ? 'provider' : 'manual';

  if (method === 'store_credit') {
    let code = generateGiftCode();
    for (let i = 0; i < 5; i++) {
      const clash = await db.giftCard.findFirst({ where: { storeId: store.id, code } });
      if (!clash) break; code = generateGiftCode();
    }
    const expiresAt = settings.storeCreditExpiryDays > 0
      ? new Date(Date.now() + settings.storeCreditExpiryDays * 86400000) : null;
    const row = await makeRow(rest, 'store_credit', '', { status: 'paid', storeCreditCode: code },
      async (tx: any) => { const card = await tx.giftCard.create({ data: { storeId: store.id, code,
        balance: toMajor(rest, order.currency), initial: toMajor(rest, order.currency),
        currency: order.currency || '', recipientEmail: order.email, expiresAt } });
        await tx.giftCardLedger.create({ data: { storeId: store.id, giftCardId: card.id,
          orderId: order.id, delta: toMajor(rest, order.currency),
          balanceAfter: card.balance, reason: 'refund', note: 'Store credit issued' } }); });
    mail(store, 'store_credit_issued', order,
      { refund_amount: `${order.currency} ${toMajor(rest, order.currency)}`, store_credit_code: code });
    await afterRefund(store, order, rows);
    return rows;
  }

  if (method === 'provider') {
    const row = await makeRow(rest, 'provider', '',
      { status: 'processing', provider: order.paymentMethod });
    const res = await providerRefund({ storeId: store.id, provider: order.paymentMethod,
      paymentRef: fresh.paymentRef || '', amountMinor: rest, currency: order.currency,
      idempotencyKey: row.idempotencyKey, reason: args.reason || '',
      storeSlug: store.slug, orderNumber: order.number });
    if (res.ok) {
      const updated = await db.refund.update({ where: { id: row.id }, data: {
        providerRef: res.providerRef, status: res.status,
        paidAt: res.status === 'paid' ? new Date() : null } });
      rows[rows.length - 1] = updated;
      if (res.status === 'paid') mail(store, 'refund_issued', order,
        { refund_amount: `${order.currency} ${toMajor(rest, order.currency)}` });
    } else if (res.manual) {
      // Honest fallback: payout obligation the seller sends themselves.
      const updated = await db.refund.update({ where: { id: row.id }, data: {
        method: order.paymentMethod === 'cod' ? 'cod_payout' : 'manual',
        status: 'pending', note: [row.note, res.error].filter(Boolean).join(' ') } });
      rows[rows.length - 1] = updated;
    } else {
      await releaseRefund(row.id, 'failed', res.error);
      err(res.error, 502);
    }
    await afterRefund(store, order, rows);
    return rows;
  }

  // COD / bank / wallet / manual: pending payout obligation.
  await makeRow(rest, method, '', { status: 'pending' });
  await afterRefund(store, order, rows);
  return rows;
}

async function afterRefund(store: any, order: any, rows: any[]) {
  await db.$transaction(async (tx: any) => { await applyOrderRefundState(tx, order.id); });
  await revokeIfFullyRefunded(order.id);
  emitWebhook(store.id, 'order.refunded', { orderId: order.id, orderNumber: order.number,
    refunds: rows.map(r => ({ id: r.id, number: r.number, amountMinor: r.amountMinor,
      currency: r.currency, method: r.method, status: r.status })) }).catch(() => {});
  // dec31-next148: refund.created/paid were advertised + subscribable but
  // emitted nowhere. afterRefund runs once per ledger creation with only
  // the newly created rows (idempotent replay returns earlier), so this
  // is exactly-once per row; born-paid rows (gift/store-credit/provider
  // instant) also get refund.paid here, later payouts at their CAS doors.
  for (const r of rows) {
    emitWebhook(store.id, 'refund.created', refundWebhookData(r, order.number)).catch(() => {});
    if (r.status === 'paid')
      emitWebhook(store.id, 'refund.paid', refundWebhookData(r, order.number)).catch(() => {});
  }
  await logActivity(rows[0]?.actorEmail || 'seller', 'order.refund',
    `${store.slug} ${order.number} amount=${rows.reduce((s, r) => s + r.amountMinor, 0)} ${order.currency} methods=${rows.map(r => r.method + ':' + r.status).join(',')}`);
}

/** Release a reserved refund (provider failure / seller cancels payout). */
export async function releaseRefund(refundId: string, status: 'failed' | 'cancelled', note = '') {
  return db.$transaction(async (tx: any) => {
    const row = await tx.refund.findUnique({ where: { id: refundId } });
    if (!row || ['paid', 'failed', 'cancelled'].includes(row.status)) return row;
    const claimed = await tx.refund.updateMany({
      where: { id: refundId, status: { in: ['pending', 'processing'] } },
      data: { status, note: [row.note, note].filter(Boolean).join(' ').slice(0, 500) } });
    if (claimed.count === 0) return tx.refund.findUnique({ where: { id: refundId } });
    const updated = await tx.refund.findUnique({ where: { id: refundId } });
    await tx.order.updateMany({ where: { id: row.orderId, refundedMinor: { gte: row.amountMinor } },
      data: { refundedMinor: { decrement: row.amountMinor } } });
    if (row.method === 'gift_card' && row.giftCardMinor > 0)
      await tx.order.updateMany({ where: { id: row.orderId, giftRefundedMinor: { gte: row.giftCardMinor } },
        data: { giftRefundedMinor: { decrement: row.giftCardMinor } } });
    await applyOrderRefundState(tx, row.orderId);
    return updated;
  });
}

export async function markRefundPaid(args: { store: any; refundId: string;
  actor: string; note?: string }) {
  const row = await db.refund.findFirst({ where: { id: args.refundId, storeId: args.store.id },
    include: { order: true } });
  if (!row) err('Refund not found.', 404);
  if (row.status === 'paid') return row;
  if (row.method === 'provider' && row.status === 'processing')
    err('Provider refunds are confirmed by the provider — they cannot be marked paid manually.', 409);
  if (row.status !== 'pending') err(`This refund is ${row.status}.`, 409);
  if(collectedMinorOf(row.order)<=0)err('Payment was never collected for this order — this payout cannot be paid.',409);
  const claimed = await db.refund.updateMany({ where: { id: row.id, status: 'pending' }, data: {
    status: 'paid', paidAt: new Date(),
    note: [row.note, String(args.note || '').slice(0, 300)].filter(Boolean).join(' ') } });
  if (claimed.count === 0) return db.refund.findUnique({ where: { id: row.id } });
  const updated = await db.refund.findUnique({ where: { id: row.id } });
  await revokeIfFullyRefunded(row.orderId);
  // dec31-next148: CAS winner only (already-paid/replay returned above).
  emitWebhook(args.store.id, 'refund.paid', refundWebhookData(updated, row.order?.number)).catch(() => {});
  await logActivity(args.actor, 'refund.paid', `${args.store.slug} ${row.number} ${row.amountMinor}`);
  mail(args.store, 'refund_issued', row.order,
    { refund_amount: `${row.currency} ${toMajor(row.amountMinor, row.currency)}` });
  return updated;
}

/** Webhook confirmation for provider refunds (signed by caller route).
 *  The providerRef is not always a refund id: Safepay's tracker names the
 *  original payment, so several partial refunds share one ref. Selection
 *  must therefore be by ref + provider + amount/currency + live status,
 *  and exactly one row may match — picking findFirst's arbitrary row
 *  confirmed (or amount-mismatched) the wrong refund. The paid flip is a
 *  CAS on pending/processing: the old unconditional update resurrected
 *  cancelled/failed refunds and raced releaseRefund's decrement. */
export async function confirmProviderRefund(args: { storeId: string; providerRef: string;
  status: 'paid' | 'failed'; amountMinor?: number; provider?: string; currency?: string }) {
  const rows = await db.refund.findMany({
    where: { storeId: args.storeId, providerRef: args.providerRef, method: 'provider' },
    include: { order: true, store: true }, orderBy: { createdAt: 'asc' }, take: 26 });
  if (rows.length > 25) return null; // truncated set: never guess
  const scoped = rows.filter((r: any) =>
    !args.provider || !r.provider || r.provider === args.provider);
  if (!scoped.length) return null;
  const live = scoped.filter((r: any) => ['pending', 'processing'].includes(r.status));
  if (!live.length) {
    // Replay against a terminal row: no-op, report it. A paid event for a
    // cancelled refund stays cancelled.
    return scoped.find((r: any) => r.status === args.status) || scoped[0];
  }
  const matching = live.filter((r: any) =>
    (args.amountMinor == null || r.amountMinor === args.amountMinor)
    && (!args.currency || String(r.currency || '').toUpperCase() === args.currency.toUpperCase()));
  if (matching.length !== 1) {
    // 0 = amount/currency mismatch, >1 = ambiguous shared tracker.
    // Confirm nothing; return a live row so the caller logs the mismatch
    // with the expected amount instead of acking a silent success.
    return live[0];
  }
  const row = matching[0];
  if (args.status === 'failed') return releaseRefund(row.id, 'failed', 'Provider reported failure.');
  const claimed = await db.refund.updateMany({
    where: { id: row.id, status: { in: ['pending', 'processing'] }, amountMinor: row.amountMinor },
    data: { status: 'paid', paidAt: new Date() } });
  if (claimed.count === 0) return db.refund.findUnique({ where: { id: row.id }, include: { order: true, store: true } });
  const updated = await db.refund.findUnique({ where: { id: row.id }, include: { order: true, store: true } });
  await revokeIfFullyRefunded(row.orderId);
  // dec31-next148: CAS winner only (terminal replay returned above).
  emitWebhook(row.storeId, 'refund.paid', refundWebhookData(updated, row.order?.number)).catch(() => {});
  mail(row.store, 'refund_issued', row.order,
    { refund_amount: `${row.currency} ${toMajor(row.amountMinor, row.currency)}` });
  return updated;
}
