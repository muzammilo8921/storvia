import {jsonRoute} from '@/lib/api-error';
import {readJsonCapped} from '@/lib/capped-body';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { requireStore, logActivity } from '@/lib/auth';
import { isOwnerAdmin, assertStoreWritable, requireWritableStore } from '@/lib/tenant';
import { parseJSON, defaultSettings } from '@/lib/utils';
import { normalizeTags, parseTags } from '@/lib/customer-segments';
import { appendOrderTimeline } from '@/lib/order-detail';
import { bundleComponents, activatePurchases } from '@/lib/product-types-server';
import { awardOrderLoyaltyEarn } from '@/lib/loyalty';
import { emitWebhook, orderWebhookData, customerWebhookData } from '@/lib/webhooks-out';
import { sendPurchaseCapiForPaidOrder } from '@/lib/meta-pixel';
import { sendStoreTemplate } from '@/lib/email-templates';
import { notificationsFromSettings } from '@/lib/notifications-settings';
import { parseStrictNumber } from '@/lib/validation';
import { normalizeKind, isVirtualKind, isPreorder } from '@/lib/product-types';
import { resolveVariantByTitle } from '@/lib/variants'; // dec29-next67
import { COD_OUTCOMES, COD_CHANNELS, codOutcomeTag, orderEditBlock,
  recomputeOrderTotals, stockDeltas, type CodOutcome } from '@/lib/order-fulfilment';

// Orders parity actions that have no existing home (status changes, refunds,
// courier and abandoned recovery keep their own routes — not duplicated):
//  - note-add / tags-set: internal timeline note + seller tags on an order
//  - draft-create: seller draft order (status=draft, NO stock taken, prices
//    recomputed server-side from the catalog, like POS)
//  - draft-convert: draft -> pending, stock decremented conditionally in
//    one transaction (no oversell vs checkout/POS), timeline appended
//  - draft-delete: only drafts (real orders keep the existing DELETE route)
//  - cod-confirm: record a COD confirmation attempt (phone/WhatsApp/other);
//    confirmed moves pending->confirmed, failures tag the order for follow-up
//  - order-edit: owner/admin edit of contact/address + items/shipping/manual
//    discount before dispatch, stock delta + totals recomputed in one tx
// Notes/tags/COD: any store member (fulfilment). Draft/edit money: owner/admin.
export const dynamic = 'force-dynamic';
const err = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s });

const Body = z.object({ action: z.string().max(40) }).passthrough();
const DraftLine = z.object({
  productId: z.string().min(1).max(100),
  variantId: z.string().max(100).optional().nullable(),
  quantity: z.number().int().min(1).max(999),
});

async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireStore(slug);
  if (!ctx) return err('Not allowed', 403);
  const sid = ctx.store.id;
  const admin = isOwnerAdmin(ctx.role);
  const p = Body.safeParse(await readJsonCapped(req,1048576));
  if (!p.success) return err('Invalid request.');
  const d: any = p.data;
  const actor = ctx.user.email;

  const ownOrder = async (id: unknown) =>
    typeof id === 'string' ? prisma.order.findFirst({ where: { id, storeId: sid }, include: { items: true } }) : null;

  // Timeline/tags are read-modify-write JSON: an unconditional update
  // erased a concurrent note/tag/status entry (audit-trail loss, and a
  // staff note-add could wipe an admin's just-added entry). CAS on the
  // exact timeline+tags read, re-append over the fresh row, bounded.
  const casOrderFields = async (orderId: string,
    build: (fresh: any) => { data: any; extraWhere?: any }) => {
    for (let attempt = 0; attempt < 6; attempt++) {
      const fresh: any = await prisma.order.findFirst(
        { where: { id: orderId, storeId: sid } });
      if (!fresh) return null;
      const { data, extraWhere } = build(fresh);
      const r = await prisma.order.updateMany({
        where: { id: orderId, storeId: sid, timeline: fresh.timeline,
          tags: fresh.tags, ...(extraWhere || {}) } as any,
        data });
      if (r.count === 1) return fresh;
    }
    return 'conflict' as const;
  };

  try {
    switch (d.action) {
      case 'note-add': {
        const writable = assertStoreWritable(ctx.store as any, { fulfil: true });
        if (!writable.ok) return err(writable.error, writable.status);
        const order = await ownOrder(d.orderId);
        if (!order) return err('Order not found.', 404);
        const body = String(d.body || '').trim().slice(0, 2000);
        if (!body) return err('Write a note first.');
        const r = await casOrderFields(order.id, (fresh) => ({ data: {
          timeline: appendOrderTimeline(fresh.timeline, { kind: 'note', body, actor }) } as any }));
        if (!r) return err('Order not found.', 404);
        if (r === 'conflict') return err('Order changed just now. Refresh and try again.', 409);
        return NextResponse.json({ ok: true });
      }
      case 'tags-set': {
        const writable = assertStoreWritable(ctx.store as any, { fulfil: true });
        if (!writable.ok) return err(writable.error, writable.status);
        const order = await ownOrder(d.orderId);
        if (!order) return err('Order not found.', 404);
        const tags = normalizeTags(d.tags);
        const r = await casOrderFields(order.id, (fresh) => ({ data: {
          tags: JSON.stringify(tags),
          timeline: appendOrderTimeline(fresh.timeline,
            { kind: 'tag', body: tags.length ? `Tags: ${tags.join(', ')}` : 'Tags cleared', actor }) } as any }));
        if (!r) return err('Order not found.', 404);
        if (r === 'conflict') return err('Order changed just now. Refresh and try again.', 409);
        return NextResponse.json({ ok: true, tags });
      }
      case 'draft-create': {
        if (!admin) return err('Owner/admin only.', 403);
        const writable = assertStoreWritable(ctx.store as any);
        if (!writable.ok) return err(writable.error, writable.status);
        const linesIn = z.array(DraftLine).min(1).max(100).safeParse(d.items);
        if (!linesIn.success) return err('Add at least one product line.');
        const name = String(d.name || '').trim().slice(0, 120);
        const email = String(d.email || '').trim().toLowerCase().replace(/\.+$/,'').slice(0, 254); // trailing-dot = same mailbox, no split customer/block identity
        if (!name) return err('Customer name is required.');
        if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return err('Customer email looks invalid.');
        // Present-but-corrupt money (true/[]/'x') must not silently
        // become Rs1/Rs0 shipping or discount on a real order.
        if ((d.shipping !== undefined && parseStrictNumber(d.shipping) == null)
          || (d.discount !== undefined && parseStrictNumber(d.discount) == null))
          return err('Shipping and discount must be numbers.');
        const shipping = Math.max(0, Math.min(1_000_000, parseStrictNumber(d.shipping) ?? 0));
        const discountIn = Math.max(0, Math.min(100_000_000, parseStrictNumber(d.discount) ?? 0));
        // Merge duplicate lines; prices/titles come from the catalog only.
        const merged = new Map<string, { productId: string; variantId?: string | null; quantity: number }>();
        for (const i of linesIn.data) {
          const k = `${i.productId}:${i.variantId || ''}`;
          const m = merged.get(k);
          if (m) m.quantity = Math.min(999, m.quantity + i.quantity); else merged.set(k, { ...i });
        }
        const lines: any[] = [];
        for (const item of merged.values()) {
          const prod = await prisma.product.findFirst({
            where: { id: item.productId, storeId: sid, status: 'active' }, include: { variants: true } });
          if (!prod) return err('A product is unavailable.');
          const activeVariants = prod.variants.filter((v: any) => v.active !== false);
          if (!item.variantId && activeVariants.length > 1)
            return err(`Choose a variant for ${prod.title}.`);
          const variant = item.variantId
            ? activeVariants.find((v: any) => v.id === item.variantId) : activeVariants[0];
          if (item.variantId && !variant) return err('A product variant is unavailable.');
          lines.push({ productId: prod.id, variantId: variant?.id || null, title: prod.title,
            variant: prod.variants.length > 1 ? (variant?.title || '') : '', // dec29-next67: snapshot identity even when one variant is inactive
            price: variant ? variant.price : prod.price, quantity: item.quantity });
        }
        const subtotal = lines.reduce((s, l) => s + l.price * l.quantity, 0);
        const discount = Math.min(discountIn, subtotal + shipping);
        const total = Math.max(0, subtotal - discount + shipping);
        const settings = { ...defaultSettings, ...parseJSON<any>(ctx.store.settings, {}) };
        const tags = normalizeTags(d.tags);
        const number = 'DRAFT-' + Date.now().toString(36).toUpperCase()
          + randomBytes(3).toString('hex').toUpperCase();
        let draftNewCustomer:any=null; // dec31-next141
        const order = await prisma.$transaction(async (tx: any) => {
          let customerId: string | null = null;
          if (email) {
            // Locked existed-check (checkout lock key): the profile is
            // real and listed immediately, so first-seen emits
            // customer.created once; the draft order itself stays silent.
            if (String(process.env.DATABASE_URL || '').startsWith('postgres'))
              await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'customer:'+sid+':'+email}))`;
            const existed = await tx.customer.findUnique({
              where: { storeId_email: { storeId: sid, email } }, select: { id: true } });
            const customer = await tx.customer.upsert({
              where: { storeId_email: { storeId: sid, email } },
              update: { name, ...(d.phone ? { phone: String(d.phone).slice(0, 40) } : {}),
                ...(d.city ? { city: String(d.city).slice(0, 120) } : {}) },
              create: { storeId: sid, name, email, phone: String(d.phone || '').slice(0, 40),
                address: String(d.address || '').slice(0, 500), city: String(d.city || '').slice(0, 120) },
            });
            customerId = customer.id;
            draftNewCustomer=existed?null:customer;
          }
          return tx.order.create({ data: {
            storeId: sid, customerId, channel: 'draft', number, email, name,
            phone: String(d.phone || '').slice(0, 40),
            address: String(d.address || '').slice(0, 500),
            city: String(d.city || '').slice(0, 120),
            status: 'draft', paymentMethod: 'cod', paymentStatus: 'pending',
            currency: settings.currency || 'Rs', subtotal, discount, shipping, tax: 0, total,
            note: String(d.note || '').slice(0, 2000),
            tags: JSON.stringify(tags),
            timeline: appendOrderTimeline('[]',
              { kind: 'created', body: `Draft order created by ${actor}`, actor }),
            items: { create: lines.map((l) => ({ productId: l.productId, title: l.title,
              variant: l.variant, price: l.price, quantity: l.quantity })) },
          } as any });
        });
        if (draftNewCustomer) emitWebhook(sid, 'customer.created', customerWebhookData(draftNewCustomer)).catch(() => {});
        await logActivity(actor, 'order.draft.create', `${slug} ${number} total=${total}`);
        return NextResponse.json({ ok: true, data: { id: order.id, number, total } });
      }
      case 'draft-convert': {
        if (!admin) return err('Owner/admin only.', 403);
        // Creating a real order is not fulfilment: no fulfil bypass.
        const writable = assertStoreWritable(ctx.store as any);
        if (!writable.ok) return err(writable.error, writable.status);
        const order = await ownOrder(d.orderId);
        if (!order) return err('Order not found.', 404);
        if (order.status !== 'draft') return err('Only a draft order can be converted.', 409);
        // Take stock now (drafts never held it), conditionally per line so a
        // concurrent checkout/POS sale can never oversell. Variant matched by
        // title, same convention as the order PATCH restock path.
        const converted = await prisma.$transaction(async (tx: any) => {
          for (const item of order.items) {
            if (!item.productId) continue;
            const prod = await tx.product.findFirst({
              where: { id: item.productId, storeId: sid }, include: { variants: true } });
            if (!prod) throw new Error('GONE:' + item.title);
            // dec31-next136: re-gate status at sale time (draft-create/
            // POS/order-edit-new-line/exchange parity). A product
            // withdrawn/archived/drafted after the draft was made must
            // not convert into a live order; reactivate it first.
            if (prod.status !== 'active') throw new Error('WITHDRAWN:' + item.title);
            const variant :any = resolveVariantByTitle(prod.variants, item.variant); // dec29-next67
            if (variant && variant.active === false) throw new Error('GONE:' + item.title);
            // dec29-next67: unresolved title — fail closed, never take
            // stock from the mirror pool of the other variants.
            if (!variant && prod.variants.length && !isVirtualKind(normalizeKind((prod as any).kind))
              && normalizeKind((prod as any).kind) !== 'bundle') throw new Error('GONE:' + item.title);
            // Kind parity with checkout/POS: bundle stock is its
            // components, digital/membership never decrement, preorder
            // needs deposit+release recording (storefront), not a
            // plain pending conversion that takes stock early.
            const kind = normalizeKind((prod as any).kind);
            if (isPreorder(prod as any)) throw new Error('PREORDER:' + item.title);
            if (isVirtualKind(kind)) continue;
            if (kind === 'bundle') {
              const comps = await bundleComponents(sid, prod.id);
              if (!comps.length) throw new Error('GONE:' + item.title);
              for (const c of comps) {
                // dec31-next136: unavailable = withdrawn/deleted component
                // (stock:0 sentinel). POS pre-checks the sentinel; here the
                // conditional decrement below reads the component's REAL
                // stock, so without this a withdrawn component sold.
                if (c.unavailable) throw new Error('WITHDRAWN:' + item.title);
                if (!c.trackStock || (c.backorder==='allow'||c.backorder==='allow_notify')) continue;
                const need = c.qty * item.quantity;
                if (c.variantId) {
                  const r = await tx.variant.updateMany({ where: { id: c.variantId, stock: { gte: need } }, data: { stock: { decrement: need } } });
                  if (r.count === 0) throw new Error('STOCK:' + item.title);
                  const vars = await tx.variant.findMany({ where: { productId: c.componentProductId }, select: { stock: true, active: true, trackStock: true } });
                  await tx.product.update({ where: { id: c.componentProductId }, data: { stock: vars.filter((v: any) => v.active !== false && v.trackStock !== false).reduce((s2: number, v: any) => s2 + Math.max(0, v.stock), 0) } });
                } else {
                  const r = await tx.product.updateMany({ where: { id: c.componentProductId, stock: { gte: need } }, data: { stock: { decrement: need } } });
                  if (r.count === 0) throw new Error('STOCK:' + item.title);
                }
              }
              continue;
            }
            if (variant && variant.trackStock === false) {
              // Untracked: sells without stock movement (checkout parity).
            } else if (variant) {
              const backorder = (variant.backorder==='allow'||variant.backorder==='allow_notify');
              const r = await tx.variant.updateMany({
                where: { id: variant.id, ...(backorder ? {} : { stock: { gte: item.quantity } }) },
                data: { stock: { decrement: item.quantity } } });
              if (r.count === 0) throw new Error('STOCK:' + item.title);
              const vars = await tx.variant.findMany({ where: { productId: prod.id }, select: { stock: true, active: true, trackStock: true } });
              await tx.product.update({ where: { id: prod.id },
                data: { stock: vars.filter((v: any) => v.active !== false && v.trackStock !== false).reduce((s: number, v: any) => s + Math.max(0, v.stock), 0) } });
            } else {
              const r = await tx.product.updateMany({
                where: { id: prod.id, stock: { gte: item.quantity } },
                data: { stock: { decrement: item.quantity } } });
              if (r.count === 0) throw new Error('STOCK:' + item.title);
            }
          }
          const r = await tx.order.updateMany({
            where: { id: order.id, storeId: sid, status: 'draft' },
            data: { status: 'pending', channel: 'manual',
              timeline: appendOrderTimeline((order as any).timeline,
                { kind: 'status', body: 'Draft converted to order (pending)', actor }) } as any });
          if (r.count === 0) throw new Error('CONFLICT');
          return tx.order.findUnique({ where: { id: order.id } });
        });
        await logActivity(actor, 'order.draft.convert', `${slug} ${order.number}`);
        // dec31-next137: a converted draft is a real new order — it
        // previously emitted no order.created webhook (checkout/v1/
        // exchange parity), so integrations never saw manual sales.
        // After commit only: the in-tx CAS loser throws CONFLICT and
        // never reaches here, so a double-convert emits exactly once.
        emitWebhook(sid, 'order.created',
          orderWebhookData({ ...converted, items: order.items })).catch(() => {});
        return NextResponse.json({ ok: true, data: { id: converted.id, number: converted.number, status: 'pending' } });
      }
      case 'draft-delete': {
        if (!admin) return err('Owner/admin only.', 403);
        const writable = requireWritableStore(ctx.store as any, { suspendedOnly: true });
        if (!writable.ok) return NextResponse.json({ error: writable.error, code: writable.code }, { status: writable.status });
        const order = await ownOrder(d.orderId);
        if (!order) return err('Order not found.', 404);
        if (order.status !== 'draft') return err('Only a draft order can be deleted here.', 409);
        // Pin draft in the delete itself: a concurrent draft-convert
        // (stock taken, live order) must not be deleted by this stale read.
        const del = await prisma.order.deleteMany(
          { where: { id: order.id, storeId: sid, status: 'draft' } });
        if (!del.count) return err('Only a draft order can be deleted here.', 409);
        await logActivity(actor, 'order.draft.delete', `${slug} ${order.number}`);
        return NextResponse.json({ ok: true });
      }
      case 'cod-confirm': {
        const writable = assertStoreWritable(ctx.store as any, { fulfil: true });
        if (!writable.ok) return err(writable.error, writable.status);
        const order = await ownOrder(d.orderId);
        if (!order) return err('Order not found.', 404);
        if ((order.paymentMethod || 'cod') !== 'cod')
          return err('COD confirmation is only for cash-on-delivery orders.', 409);
        if (!['pending', 'confirmed'].includes(order.status))
          return err(`A ${order.status} order no longer needs COD confirmation.`, 409);
        const outcome = String(d.outcome || '') as CodOutcome;
        if (!(COD_OUTCOMES as readonly string[]).includes(outcome)) return err('Pick an outcome.');
        const channel = (COD_CHANNELS as readonly string[]).includes(String(d.channel))
          ? String(d.channel) : 'phone';
        const note = String(d.note || '').trim().slice(0, 500);
        const tag = codOutcomeTag(outcome);
        // CAS on status+timeline+tags (recomputed over the fresh row) so a
        // concurrent cancel/ship is never overwritten back to confirmed
        // and a concurrent note/tag entry is never erased/resurrected.
        let nextStatus = order.status;
        let fromStatus = order.status;
        const r = await casOrderFields(order.id, (fresh) => {
          // Re-check eligibility on the fresh row each retry: a cancel/
          // ship landing mid-CAS must win, not receive a COD entry.
          if ((fresh.paymentMethod || 'cod') !== 'cod'
            || !['pending', 'confirmed'].includes(fresh.status))
            throw new Error('COD_GONE');
          fromStatus = fresh.status;
          nextStatus = outcome === 'confirmed' ? 'confirmed' : fresh.status;
          const tags = tag
            ? normalizeTags([...parseTags(fresh.tags), tag])
            : parseTags(fresh.tags).filter((t: string) => !t.startsWith('cod-'));
          const attempt = appendOrderTimeline(fresh.timeline, {
            kind: 'cod-confirm',
            body: `COD ${outcome} via ${channel}${note ? ` — ${note}` : ''}`, actor });
          return { extraWhere: { status: fresh.status,
              paymentMethod: fresh.paymentMethod },
            data: { status: nextStatus, tags: JSON.stringify(tags),
              timeline: nextStatus !== fresh.status
                ? appendOrderTimeline(attempt, { kind: 'status',
                    body: 'Status pending -> confirmed (COD)', actor })
                : attempt } as any };
        });
        if (!r) return err('Order not found.', 404);
        if (r === 'conflict') return err('Order changed just now. Refresh and try again.', 409);
        await logActivity(actor, 'order.cod.confirm', `${slug} ${order.number} ${outcome} via ${channel}`);
        // dec31-next132: confirmed here is the same pending->confirmed
        // transition seller PATCH makes — it must not be a bare-status
        // side door. PATCH runs digital/membership/subscription
        // activation (paid:true for COD/bank), loyalty/CAPI retry,
        // order.updated webhook and the order_confirmation email; a
        // digital-only COD order confirmed by phone got none of those
        // and may never ship to trigger them later. Helpers are
        // idempotent/self-gated, so re-confirming an already-confirmed
        // order heals activation/email; the webhook fires only on the
        // actual transition. Failures warn, never silent.
        let warning = '';
        if (outcome === 'confirmed') {
          const transitioned = fromStatus === 'pending';
          const fail = async (label: string, fn: () => Promise<any>) => {
            try { await fn(); } catch (e: any) {
              warning = (warning ? warning + ' ' : '') + label;
              await logActivity(actor, 'order.activation_failed',
                `${slug} ${order.number} cod-confirm: ${e?.message || ''}`).catch(() => {});
            }
          };
          await fail('Digital/membership activation failed — save the order status again to retry.',
            () => activatePurchases(order.id, { paid: true, origin: new URL(req.url).origin }));
          await fail('Loyalty/CAPI update failed — save the order status again to retry.', async () => {
            await awardOrderLoyaltyEarn(order.id);
            await sendPurchaseCapiForPaidOrder(parseJSON<any>(ctx.store.settings, {}),
              { ...order, status: 'confirmed',
                productIds: (order.items || []).map((i: any) => i.productId).filter(Boolean) });
          });
          if (transitioned) emitWebhook(sid, 'order.updated',
            orderWebhookData({ ...order, status: 'confirmed' })).catch(() => {});
          if (order.email && notificationsFromSettings(ctx.store.settings).orderConfirmation)
            sendStoreTemplate(ctx.store as any, 'order_confirmation', order.email, {
              customer_name: order.name, order_number: order.number,
              order_total: `${order.currency || 'Rs'} ${order.total}`,
              payment_method: order.paymentMethod, tracking_info: '',
            }, { idempotencyKey: `order:${order.id}:status:confirmed` }).catch(() => {});
        }
        return NextResponse.json({ ok: true, data: { status: nextStatus, outcome },
          ...(warning ? { warning } : {}) });
      }
      case 'order-edit': {
        if (!admin) return err('Owner/admin only.', 403);
        // Money/contact/line edits are not fulfilment: no fulfil bypass.
        const writable = assertStoreWritable(ctx.store as any);
        if (!writable.ok) return err(writable.error, writable.status);
        const order = await ownOrder(d.orderId);
        if (!order) return err('Order not found.', 404);
        const block = orderEditBlock(order as any);
        if (block) return err(block, 409);
        const name = String(d.name ?? order.name).trim().slice(0, 120);
        const email = String(d.email ?? order.email).trim().toLowerCase().replace(/\.+$/,'').slice(0, 254);
        if (!name) return err('Customer name is required.');
        if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return err('Customer email looks invalid.');
        // Full line replacement: existing lines keep their snapshot price
        // (itemId), new lines are priced from the catalog only. Qty 0 drops.
        const EditLine = z.object({
          itemId: z.string().max(100).optional().nullable(),
          productId: z.string().max(100).optional().nullable(),
          variantId: z.string().max(100).optional().nullable(),
          quantity: z.number().int().min(0).max(999),
        });
        const linesIn = z.array(EditLine).min(1).max(100).safeParse(d.items);
        if (!linesIn.success) return err('Send the order lines to save.');
        const lines: any[] = [];
        for (const l of linesIn.data) {
          if (l.quantity === 0) continue;
          if (l.itemId) {
            const old = order.items.find((i: any) => i.id === l.itemId);
            if (!old) return err('An order line no longer exists. Refresh and try again.', 409);
            lines.push({ productId: old.productId, title: old.title, variant: old.variant,
              price: old.price, quantity: l.quantity });
          } else if (l.productId) {
            const prod = await prisma.product.findFirst({
              where: { id: l.productId, storeId: sid, status: 'active' }, include: { variants: true } });
            if (!prod) return err('A product is unavailable.');
            const activeVariants = prod.variants.filter((v: any) => v.active !== false);
            if (!l.variantId && activeVariants.length > 1)
              return err(`Choose a variant for ${prod.title}.`);
            const variant = l.variantId
              ? activeVariants.find((v: any) => v.id === l.variantId) : activeVariants[0];
            if (l.variantId && !variant) return err('A product variant is unavailable.');
            lines.push({ productId: prod.id, title: prod.title,
              variant: prod.variants.length > 1 ? (variant?.title || '') : '', // dec29-next67: snapshot identity even when one variant is inactive
              price: variant ? variant.price : prod.price, quantity: l.quantity });
          } else return err('Each line needs a product.');
        }
        if (!lines.length) return err('An order needs at least one line. Cancel it instead to remove everything.');
        // Merge duplicates (same product+variant) so stock deltas stay exact.
        const merged = new Map<string, any>();
        for (const l of lines) {
          const k = `${l.productId || l.title}\u0000${l.variant}`;
          const m = merged.get(k);
          if (m) m.quantity = Math.min(999, m.quantity + l.quantity); else merged.set(k, { ...l });
        }
        const newLines = [...merged.values()];
        if ((d.discount !== undefined && d.discount !== null && parseStrictNumber(d.discount) == null)
          || (d.shipping !== undefined && d.shipping !== null && parseStrictNumber(d.shipping) == null))
          return err('Shipping and discount must be numbers.');
        const totals = recomputeOrderTotals({ lines: newLines,
          discount: parseStrictNumber(d.discount ?? order.discount) ?? 0,
          shipping: parseStrictNumber(d.shipping ?? order.shipping) ?? 0,
          taxRate: (order as any).taxRate, taxInclusive: (order as any).taxInclusive });
        const deltas = order.status === 'draft' ? [] : stockDeltas(order.items as any, newLines);
        const summary = `Edited: ${order.items.length}→${newLines.length} lines, `
          + `total ${order.total}→${totals.total} ${order.currency}`;
        let editNewCustomer:any=null; // dec31-next141
        await prisma.$transaction(async (tx: any) => {
          // CAS on updatedAt+status first: a concurrent edit/status change
          // aborts before any stock moves.
          const r = await tx.order.updateMany({
            where: { id: order.id, storeId: sid, status: order.status, updatedAt: order.updatedAt },
            data: { name, email,
              phone: String(d.phone ?? order.phone).slice(0, 40),
              address: String(d.address ?? order.address).slice(0, 500),
              city: String(d.city ?? order.city).slice(0, 120),
              province: String(d.province ?? (order as any).province).slice(0, 120),
              postalCode: String(d.postalCode ?? (order as any).postalCode).slice(0, 20),
              note: String(d.note ?? order.note).slice(0, 2000),
              ...totals, promoDiscount: totals.discount,
              timeline: appendOrderTimeline((order as any).timeline,
                { kind: 'edit', body: summary, actor }) } as any });
          if (r.count === 0) throw new Error('CONFLICT');
          if (email && email !== String(order.email || '').toLowerCase()) {
            // Locked existed-check (checkout lock key): an edit onto a
            // first-seen email mints a real profile — emit once.
            if (String(process.env.DATABASE_URL || '').startsWith('postgres'))
              await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'customer:'+sid+':'+email}))`;
            const existed = await tx.customer.findUnique({
              where: { storeId_email: { storeId: sid, email } }, select: { id: true } });
            const customer = await tx.customer.upsert({
              where: { storeId_email: { storeId: sid, email } },
              update: { name },
              create: { storeId: sid, name, email,
                phone: String(d.phone ?? order.phone).slice(0, 40),
                address: String(d.address ?? order.address).slice(0, 500),
                city: String(d.city ?? order.city).slice(0, 120) },
            });
            editNewCustomer=existed?null:customer;
            await tx.order.update({ where: { id: order.id }, data: { customerId: customer.id } });
          } else if (!email && order.customerId) {
            await tx.order.update({ where: { id: order.id }, data: { customerId: null } });
          }
          for (const dl of deltas) {
            const prod = await tx.product.findFirst({
              where: { id: dl.productId, storeId: sid }, include: { variants: true } });
            // dec31-next136: removing units of a deleted/withdrawn line
            // restocks nothing and stays allowed, but ADDING units must
            // fail closed — was `continue`, selling phantom units of a
            // deleted product at the snapshot price, and taking stock
            // of a withdrawn product (no status gate on existing lines).
            if (!prod) { if (dl.delta > 0) throw new Error('GONE:' + dl.title); continue; }
            if (dl.delta > 0 && prod.status !== 'active') throw new Error('WITHDRAWN:' + dl.title);
            const variant :any = resolveVariantByTitle(prod.variants, dl.variant); // dec29-next67
            const kind = normalizeKind((prod as any).kind);
            if (isVirtualKind(kind) || isPreorder(prod as any)) {
              // No stock ever moved for these at sale time; an edit
              // must not invent a decrement/restock for them.
            } else if (kind === 'bundle') {
              const comps = await bundleComponents(sid, prod.id);
              for (const c of comps) {
                // dec31-next136: adding units of a bundle whose component
                // was withdrawn must block HERE — the conditional
                // decrement below reads real component stock, bypassing
                // the unavailable stock:0 sentinel POS pre-checks.
                if (dl.delta > 0 && c.unavailable) throw new Error('WITHDRAWN:' + dl.title);
                if (!c.trackStock || (c.unavailable && dl.delta < 0)) continue; // restock skips withdrawn components
                const need = c.qty * Math.abs(dl.delta);
                if (dl.delta > 0 && !(c.backorder==='allow'||c.backorder==='allow_notify')) {
                  const rr = c.variantId
                    ? await tx.variant.updateMany({ where: { id: c.variantId, stock: { gte: need } }, data: { stock: { decrement: need } } })
                    : await tx.product.updateMany({ where: { id: c.componentProductId, stock: { gte: need } }, data: { stock: { decrement: need } } });
                  if (rr.count === 0) throw new Error('STOCK:' + dl.title);
                } else if (c.variantId) {
                  await tx.variant.update({ where: { id: c.variantId }, data: { stock: { [dl.delta > 0 ? 'decrement' : 'increment']: need } } });
                } else {
                  await tx.product.update({ where: { id: c.componentProductId }, data: { stock: { [dl.delta > 0 ? 'decrement' : 'increment']: need } } });
                }
                if (c.variantId) {
                  const vars = await tx.variant.findMany({ where: { productId: c.componentProductId }, select: { stock: true, active: true, trackStock: true } });
                  await tx.product.update({ where: { id: c.componentProductId }, data: { stock: vars.filter((v: any) => v.active !== false && v.trackStock !== false).reduce((s2: number, v: any) => s2 + Math.max(0, v.stock), 0) } });
                }
              }
            } else if (variant && variant.trackStock === false) {
              // Untracked variant: no stock movement either way.
            } else if (!variant && prod.variants.length) {
              // dec29-next67: unresolved variant title — adding units
              // fails closed; removing units restocks nothing (mirror
              // must not inflate). Seller re-picks the variant line.
              if (dl.delta > 0) throw new Error('STOCK:' + dl.title);
            } else if (dl.delta > 0) {
              const backorder = variant && (variant.backorder==='allow'||variant.backorder==='allow_notify');
              const rr = variant
                ? await tx.variant.updateMany({ where: { id: variant.id,
                      ...(backorder ? {} : { stock: { gte: dl.delta } }) },
                    data: { stock: { decrement: dl.delta } } })
                : await tx.product.updateMany({ where: { id: prod.id, stock: { gte: dl.delta } },
                    data: { stock: { decrement: dl.delta } } });
              if (rr.count === 0) throw new Error('STOCK:' + dl.title);
            } else if (variant) {
              await tx.variant.update({ where: { id: variant.id },
                data: { stock: { increment: -dl.delta } } });
            } else {
              await tx.product.update({ where: { id: prod.id },
                data: { stock: { increment: -dl.delta } } });
            }
            if (variant && kind !== 'bundle' && !isVirtualKind(kind)) {
              const vars = await tx.variant.findMany({ where: { productId: prod.id }, select: { stock: true, active: true, trackStock: true } });
              await tx.product.update({ where: { id: prod.id },
                data: { stock: vars.filter((v: any) => v.active !== false && v.trackStock !== false).reduce((s: number, v: any) => s + Math.max(0, v.stock), 0) } });
            }
          }
          await tx.orderItem.deleteMany({ where: { orderId: order.id } });
          await tx.orderItem.createMany({ data: newLines.map((l) => ({
            orderId: order.id, productId: l.productId, title: l.title,
            variant: l.variant, price: l.price, quantity: l.quantity })) });
        });
        await logActivity(actor, 'order.edit', `${slug} ${order.number} ${summary}`);
        if (editNewCustomer) emitWebhook(sid, 'customer.created', customerWebhookData(editNewCustomer)).catch(() => {});
        // dec31-next138: an edit rewrites lines/total/discount/shipping/
        // contact — integrations subscribed to order.updated (seller
        // PATCH/courier/COD parity) kept the old total and lines.
        // After commit only (CAS loser throws CONFLICT, never emits);
        // drafts never reached integrations, so draft edits stay silent.
        if (order.status !== 'draft')
          emitWebhook(sid, 'order.updated',
            orderWebhookData({ ...order, name, email, city: String(d.city ?? order.city).slice(0, 120), ...totals, items: newLines })).catch(() => {});
        return NextResponse.json({ ok: true, data: { id: order.id, ...totals } });
      }
      default:
        return err('Unknown action.', 404);
    }
  } catch (e: any) {
    const m = String(e?.message || '');
    if (m.startsWith('STOCK:')) return err(`Not enough stock for ${m.slice(6)}. Nothing was changed.`, 409);
    if (m.startsWith('PREORDER:')) return err(`Pre-order line cannot be converted here: ${m.slice(9)}. Sell it through the storefront so deposit/release are recorded. Draft kept.`, 409);
    if (m.startsWith('GONE:')) return err(`Product no longer exists: ${m.slice(5)}. Nothing was changed.`, 409);
    if (m.startsWith('WITHDRAWN:')) return err(`Product is not active: ${m.slice(10)}. Reactivate it or remove the line. Nothing was changed.`, 409);
    if (m === 'CONFLICT') return err('Order changed just now. Refresh and try again.', 409);
    if (m === 'COD_GONE') return err('This order no longer needs COD confirmation.', 409);
    return err('Could not save. Please try again.', 500);
  }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
