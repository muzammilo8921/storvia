// Returns/refunds/exchanges service — transactional, tenant-scoped.
// Every mutation: caller checks requireStore + role + assertStoreWritable
// ({fulfil:true} so refunds work after trial expiry, all plans, no gate).
import { randomBytes } from 'node:crypto';
import { prisma } from './prisma';
import { logActivity } from './auth';
import { parseJSON } from './utils';
import { generateGiftCode } from './gift-cards';
import { sendStoreTemplate } from './email-templates';
import { sendMail } from './mailer';
import { escapeHtml } from './utils';
import { notificationsFromSettings } from './notifications-settings';
import { providerRefund } from './payment-refunds';
import { emitWebhook } from './webhooks-out';
import { isPublicHttpUrl, isSafeInternalPath } from './url-guard';
import {
  allocatePaid, canTransition, caseNumber, computeRefund, cumulativeCheck,
  exchangeDifference, giftSplit, isReasonCode, orderStateAfterRefund,
  paidMinorOf, collectedMinorOf, refundableQty, refundNumber, returnSettingsFromStore,
  toMajor, toMinor, windowCheck,
} from './returns';

const db: any = prisma;
export class ReturnError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}
const err = (m: string, s = 400) => { throw new ReturnError(m, s); };

export async function loadOrder(storeId: string, orderId: string) {
  const order = await db.order.findFirst({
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

async function restockLine(tx: any, storeId: string, productId: string | null, variantTitle: string, qty: number) {
  if (!productId || qty <= 0) return;
  const prod = await tx.product.findFirst({ where: { id: productId, storeId }, include: { variants: true } });
  if (!prod) return;
  const variant = prod.variants.find((v: any) => v.title === variantTitle)
    || (prod.variants.length === 1 ? prod.variants[0] : null);
  if (variant) {
    await tx.variant.update({ where: { id: variant.id }, data: { stock: { increment: qty } } });
    const vars = await tx.variant.findMany({ where: { productId: prod.id }, select: { stock: true, active: true, trackStock: true } });
    await tx.product.update({ where: { id: prod.id },
      data: { stock: vars.filter((v: any) => v.active !== false && v.trackStock !== false).reduce((s: number, v: any) => s + Math.max(0, v.stock), 0) } });
  } else {
    await tx.product.update({ where: { id: prod.id }, data: { stock: { increment: qty } } });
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
  const order = await loadOrder(store.id, args.orderId);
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
    ? await db.product.findMany({ where: { id: { in: productIds }, storeId: store.id } }) : [];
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
      const ep = await db.product.findFirst({
        where: { id: l.exchangeProductId, storeId: store.id, status: 'active' },
        include: { variants: true } });
      if (!ep) err('Replacement product is unavailable.');
      const ev = l.exchangeVariant
        ? ep.variants.find((v: any) => v.title === l.exchangeVariant) : ep.variants[0];
      if (l.exchangeVariant && !ev) err('Replacement variant is unavailable.');
      ex = { exchangeProductId: ep.id, exchangeVariant: ev && ep.variants.length > 1 ? ev.title : (l.exchangeVariant || ''),
        exchangeQty: Math.min(999, Math.max(1, Math.floor(Number(l.exchangeQty) || qty))),
        exchangeUnitMinor: toMinor(ev ? ev.price : ep.price, order.currency || 'PKR') };
    }
    linesData.push({ orderItemId: r.item.id, productId: r.item.productId,
      title: r.item.title, variant: r.item.variant || '', qtyRequested: qty,
      unitPaidMinor: r.unitPaidMinor, ...ex });
  }
  if (!linesData.length) err('Choose at least one item with a quantity.');
  if ((kind === 'exchange' || outcome === 'exchange') && !linesData.some(l => l.exchangeProductId))
    err('Choose a replacement item for the exchange.');

  const created = await db.returnCase.create({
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
  emitWebhook(store.id, args.createdBy === 'customer' ? 'return.requested' : 'return.updated',
    { id: created.id, number: created.number, kind, status: created.status, orderNumber: order.number }).catch(() => {});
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
  if (!canTransition(c.status, to)) err(`This return is already ${c.status}.`, 409);
  const updated = await db.returnCase.update({ where: { id: c.id }, data: {
    status: to, decidedAt: new Date(),
    instructions: args.action === 'approve'
      ? String(args.instructions || c.instructions || '').slice(0, 1000) : c.instructions,
    declineReason: args.action === 'decline' ? String(args.declineReason || '').slice(0, 500) : '',
  }, include: { lines: true } });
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
  const updated = await db.$transaction(async (tx: any) => {
    const freshLines = await tx.returnLine.findMany({ where: { caseId: c.id } });
    for (const input of args.lines.slice(0, 50)) {
      const line = freshLines.find((l: any) => l.id === input.lineId);
      if (!line) err('A line on this return was not found.');
      const qtyReceived = Math.min(line.qtyRequested, Math.max(0, Math.floor(Number(input.qtyReceived) || 0)));
      const qtyDamaged = Math.min(qtyReceived, Math.max(0, Math.floor(Number(input.qtyDamaged) || 0)));
      const qtyRestock = Math.min(qtyReceived - qtyDamaged, Math.max(0, Math.floor(Number(input.qtyRestock) || 0)));
      // Restock only the newly-restocked delta — partial processing and
      // repeat receives can never double-restock.
      const delta = Math.max(0, qtyRestock - (line.restockedQty || 0));
      if (delta > 0) await restockLine(tx, args.store.id, line.productId, line.variant, delta);
      await tx.returnLine.update({ where: { id: line.id }, data: {
        qtyReceived, qtyDamaged, qtyRestock,
        restockedQty: Math.max(line.restockedQty || 0, qtyRestock) } });
    }
    return tx.returnCase.update({ where: { id: c.id }, data: {
      status: 'inspected', receivedAt: c.receivedAt || new Date(),
      returnTracking: String(args.returnTracking || c.returnTracking || '').slice(0, 100),
    }, include: { lines: true } });
  });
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
    const replacementMinor = c.lines.reduce((s: number, l: any) =>
      s + (l.exchangeUnitMinor || 0) * (l.exchangeQty || 0), 0);
    const { balanceDueMinor, refundDueMinor } = exchangeDifference(returnedMinor, replacementMinor);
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
        const prod = await tx.product.findFirst({ where: { id: l.exchangeProductId, storeId: store.id },
          include: { variants: true } });
        if (!prod) err('Replacement product is unavailable.');
        const variant = prod.variants.find((v: any) => v.title === l.exchangeVariant)
          || (prod.variants.length === 1 ? prod.variants[0] : null);
        const qty = Math.max(1, l.exchangeQty || 1);
        if (variant) {
          const r = await tx.variant.updateMany({ where: { id: variant.id, stock: { gte: qty } },
            data: { stock: { decrement: qty } } });
          if (r.count === 0) err(`Not enough stock for ${prod.title}.`, 409);
          const vars = await tx.variant.findMany({ where: { productId: prod.id }, select: { stock: true, active: true, trackStock: true } });
          await tx.product.update({ where: { id: prod.id },
            data: { stock: vars.filter((v: any) => v.active !== false && v.trackStock !== false).reduce((s: number, v: any) => s + Math.max(0, v.stock), 0) } });
        } else {
          const r = await tx.product.updateMany({ where: { id: prod.id, stock: { gte: qty } },
            data: { stock: { decrement: qty } } });
          if (r.count === 0) err(`Not enough stock for ${prod.title}.`, 409);
        }
        items.push({ productId: prod.id, title: prod.title,
          variant: l.exchangeVariant || '', price: toMajor(l.exchangeUnitMinor, order.currency), quantity: qty });
      }
      const number = 'SV-' + Date.now().toString(36).toUpperCase() + randomBytes(3).toString('hex').toUpperCase();
      const replacement = await tx.order.create({ data: {
        storeId: store.id, customerId: order.customerId, number,
        email: order.email, name: order.name, phone: order.phone,
        address: order.address, city: order.city, status: 'confirmed',
        paymentMethod: order.paymentMethod,
        paymentStatus: balanceDueMinor > 0 ? 'pending' : 'paid',
        currency: order.currency, marketCountry: order.marketCountry || '',
        subtotal: toMajor(replacementMinor, order.currency),
        discount: toMajor(Math.min(returnedMinor, replacementMinor), order.currency),
        shipping: 0, tax: 0, total: toMajor(balanceDueMinor, order.currency),
        paidMinor: balanceDueMinor,
        note: `[Exchange for ${order.number} · case ${c.number}${balanceDueMinor > 0 ? ` · balance due ${toMajor(balanceDueMinor, order.currency)} ${order.currency}` : ''}]`,
        items: { create: items },
      } });
      await tx.returnCase.update({ where: { id: c.id }, data: { replacementOrderId: replacement.id } });
      return { replacement };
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
    mail(store, 'return_received', order, { return_number: c.number,
      return_instructions: `Replacement order ${result.replacement.number} is confirmed.${balanceDueMinor > 0 ? ` Balance due: ${order.currency} ${toMajor(balanceDueMinor, order.currency)}.` : ''}` });
    const done = await db.returnCase.findUnique({ where: { id: c.id }, include: { lines: true, refunds: true } });
    return { case: done, refunds, replacementOrder: result.replacement };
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
    await tx.returnCase.update({ where: { id: c.id },
      data: { status: 'completed', completedAt: new Date() } });
    await applyOrderRefundState(tx, order.id);
    return tx.returnCase.findUnique({ where: { id: c.id }, include: { lines: true, refunds: true } });
  });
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
  const existing = await db.refund.findMany({ where: { OR: [
    { idempotencyKey: keyBase }, { idempotencyKey: { startsWith: `${keyBase}:` } }] } });
  const live = existing.filter((r: any) => !['failed', 'cancelled'].includes(r.status));
  const liveSum = live.reduce((sum: number, r: any) => sum + r.amountMinor, 0);
  if (live.length && args.idempotencyKey && liveSum >= args.amountMinor) {
    await revokeIfFullyRefunded(order.id); return live; }
  // Partial ledger (e.g. gift leg paid, provider leg failed): resume only
  // the remainder under a retry key — never double-pay the settled part.
  const amountMinor = args.amountMinor - (args.idempotencyKey ? liveSum : 0);
  const key = existing.length ? `${keyBase}:retry${existing.length}` : keyBase;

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
        actorEmail: args.actor, note: String(args.note || '').slice(0, 500),
        paidAt: extra.status === 'paid' ? new Date() : null,
      } });
    });
    rows.push(row);
    return row;
  };

  if (giftMinor > 0 && fresh.giftCardCode) {
    await makeRow(giftMinor, 'gift_card', ':gift', { status: 'paid', giftCardMinor: giftMinor },
      async (tx: any) => {
        const card = await tx.giftCard.findFirst({ where: { storeId: store.id, code: fresh.giftCardCode } });
        if (card) {
          const restored = await tx.giftCard.update({ where: { id: card.id },
            data: { balance: { increment: toMajor(giftMinor, order.currency) } } });
          await tx.giftCardLedger.create({ data: { storeId: store.id, giftCardId: card.id,
            orderId: order.id, delta: toMajor(giftMinor, order.currency),
            balanceAfter: restored.balance, reason: 'refund', note: 'Gift portion restored on refund' } });
          // No .catch(() => {}): a swallowed ledger write committed the
          // balance restore with no audit row; failure rolls the tx back.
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
  mail(row.store, 'refund_issued', row.order,
    { refund_amount: `${row.currency} ${toMajor(row.amountMinor, row.currency)}` });
  return updated;
}
