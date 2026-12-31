// Seller management for digital / bundles / subscriptions / preorders /
import {logEvent} from '@/lib/observability'; // dec31-next143
// memberships. Owner/admin only (money + private delivery links).
import {NextResponse} from 'next/server';
import {readJsonCapped} from '@/lib/capped-body';
import {z} from 'zod';
import {prisma} from '@/lib/prisma';
import {requireStore, logActivity} from '@/lib/auth';
import {isOwnerAdmin, assertStoreWritable} from '@/lib/tenant';
import {sameOriginOk} from '@/lib/auth-guard';
import {PRODUCT_KINDS, INTERVALS, clampPercent, isHttpsUrl, normalizeKind} from '@/lib/product-types';
import {activatePurchases, bundleStock, runProductTypeSweeps} from '@/lib/product-types-server';
import {jsonRoute} from '@/lib/api-error';
import {parseStrictDate,parseStrictNumber} from '@/lib/validation';
import {emitWebhook,productWebhookData} from '@/lib/webhooks-out'; // dec31-next142

const db = prisma as any;
const err = (m: string, s = 400) => NextResponse.json({error: m}, {status: s});
async function ctx(slug: string) {
  const c = await requireStore(slug);
  if (!c || !isOwnerAdmin(c.role)) return null;
  return c;
}
async function GETHandler(_req: Request, {params}: {params: Promise<{slug: string}>}) {
  const {slug} = await params;
  const c = await ctx(slug); if (!c) return err('Not allowed', 403);
  const sid = c.store.id;
  const [products, assets, bundleItems, plans, subs, membershipPlans, memberships, preorders, grants] =
    await Promise.all([
      prisma.product.findMany({where: {storeId: sid}, orderBy: {title: 'asc'},
        select: {id: true, title: true, price: true, stock: true, status: true, kind: true,
          memberOnly: true, membershipPlanId: true, digitalDelivery: true,
          preorderReleaseAt: true, preorderDepositPercent: true,
          variants: {select: {id: true, title: true, price: true, stock: true}}, take: 5000} as any}),
      db.digitalAsset.findMany({where: {storeId: sid}, orderBy: {position: 'asc'}, take: 5000}).catch(() => []),
      db.bundleItem.findMany({where: {storeId: sid}, orderBy: {position: 'asc'}, take: 5000}).catch(() => []),
      db.sellingPlan.findMany({where: {storeId: sid}, orderBy: {position: 'asc'}, take: 5000}).catch(() => []),
      db.customerSubscription.findMany({where: {storeId: sid}, orderBy: {createdAt: 'desc'}, take: 200}).catch(() => []),
      db.membershipPlan.findMany({where: {storeId: sid}, orderBy: {position: 'asc'}, take: 5000}).catch(() => []),
      db.membership.findMany({where: {storeId: sid}, orderBy: {createdAt: 'desc'}, take: 200}).catch(() => []),
      db.preorderReservation.findMany({where: {storeId: sid}, orderBy: {releaseAt: 'asc'}, take: 200}).catch(() => []),
      db.downloadGrant.findMany({where: {storeId: sid}, orderBy: {createdAt: 'desc'}, take: 100,
        select: {id: true, email: true, productId: true, downloadsLeft: true, expiresAt: true, revokedAt: true, lastDownloadAt: true, createdAt: true}}).catch(() => []),
    ]);
  const bundleAvailability: Record<string, number | null> = {};
  for (const p of products as any[]) if (normalizeKind(p.kind) === 'bundle')
    bundleAvailability[p.id] = (await bundleStock(sid, p.id)).available;
  // tokenHash is manage-link revocation state: never ship it, even to admins.
  const subsDto = (subs as any[]).map((s: any) => { const { tokenHash, ...rest } = s; return rest; });
  return NextResponse.json({products, assets, bundleItems, plans, subscriptions: subsDto,
    membershipPlans, memberships, preorders, grants, bundleAvailability});
}

const S = z.object({action: z.string().max(40)}).passthrough();
async function POSTHandler(req: Request, {params}: {params: Promise<{slug: string}>}) {
  const {slug} = await params;
  if (!sameOriginOk(req)) return err('Bad origin', 403);
  const c = await ctx(slug); if (!c) return err('Not allowed', 403);
  const writable = assertStoreWritable(c.store as any);
  if (!writable.ok) return err(writable.error, writable.status);
  const p = S.safeParse(await readJsonCapped(req,1048576));
  if (!p.success) return err('Bad request');
  const d: any = p.data; const sid = c.store.id;
  const product = async (id: string) => prisma.product.findFirst({where: {id: String(id || ''), storeId: sid}});
  try {
    switch (d.action) {
      case 'set-kind': {
        const prod = await product(d.productId); if (!prod) return err('Product not found', 404);
        const kind = normalizeKind(d.kind);
        if (!(PRODUCT_KINDS as readonly string[]).includes(String(d.kind))) return err('Bad kind');
        if (kind === 'membership' && d.membershipPlanId &&
            !await db.membershipPlan.findFirst({where: {id: String(d.membershipPlanId), storeId: sid}}))
          return err('Membership plan not found');
        // new Date(true|[]) is the epoch: a corrupt release date
        // released the preorder instantly instead of rejecting.
        const releaseAt = d.preorderReleaseAt ? parseStrictDate(d.preorderReleaseAt) : null;
        if (d.preorderReleaseAt && !releaseAt) return err('Bad release date');
        // Corrupt present values were coerced into money doors:
        // preorderDepositPercent:"x"/true persisted 0%/1% charged now
        // (read path fails closed, this writer manufactured it),
        // memberOnly:"false" persisted members-only ON.
        if (d.memberOnly!==undefined&&![true,false,'true','false',1,0,'1','0'].includes(d.memberOnly))
          return err('Members-only must be on or off');
        if (d.digitalDelivery!==undefined&&!['immediate','on_payment'].includes(d.digitalDelivery))
          return err('Bad digital delivery setting');
        if (d.preorderDepositPercent!==''&&d.preorderDepositPercent!=null
            &&parseStrictNumber(d.preorderDepositPercent)==null)
          return err('Preorder deposit must be a percent (0-100)');
        const updated = await prisma.product.update({where: {id: prod.id}, data: {
          kind, memberOnly: d.memberOnly===true||d.memberOnly==='true'||d.memberOnly===1||d.memberOnly==='1',
          membershipPlanId: kind === 'membership' ? String(d.membershipPlanId || '') : '',
          digitalDelivery: d.digitalDelivery === 'immediate' ? 'immediate' : 'on_payment',
          preorderReleaseAt: releaseAt,
          preorderDepositPercent: d.preorderDepositPercent === '' || d.preorderDepositPercent == null
            ? null : Math.min(100, Math.max(0, Math.floor(Number(d.preorderDepositPercent) || 0))),
          ...(kind === 'digital' || kind === 'membership' ? {requiresShipping: false} : {}),
        } as any});
        await logActivity(c.user.email, 'product.kind', `${slug} ${prod.title} ${kind}`);
        // next142: kind/memberOnly/preorder flip is a product update —
        // subscribers (fulfilment/catalogue) were never told.
        emitWebhook(sid,'product.updated',productWebhookData(updated)).catch(()=>{});
        return NextResponse.json({ok: true, product: updated});
      }
      case 'add-asset': {
        const prod = await product(d.productId); if (!prod) return err('Product not found', 404);
        if (!String(d.name || '').trim()) return err('File name required');
        if (!isHttpsUrl(d.url)) return err('Delivery link must be an https URL');
        // "x" -> Math.max(1,NaN)=NaN persisted/errored; a limit the
        // seller typed must never silently become unlimited/NaN.
        for (const k of ['downloadLimit','expiryDays'])
          if (d[k]!==undefined&&d[k]!==''&&d[k]!==null
              &&(parseStrictNumber(d[k])==null||parseStrictNumber(d[k])!<0))
            return err('Download limit / expiry must be numbers (0 or more)');
        // dec29-next67: a variant scope must name a variant OF THIS
        // product — an orphan/other-product id was a corrupt scope that
        // the grant path read as unscoped for unknown-variant orders.
        if (String(d.variantId || '') && !await prisma.variant.findFirst(
            {where: {id: String(d.variantId), productId: prod.id}, select: {id: true}}))
          return err('That variant is not on this product.');
        const asset = await db.digitalAsset.create({data: {storeId: sid, productId: prod.id,
          variantId: String(d.variantId || ''), name: String(d.name).trim().slice(0, 200),
          url: String(d.url).trim().slice(0, 2000),
          downloadLimit: d.downloadLimit ? Math.max(1, Math.floor(Number(d.downloadLimit))) : null,
          expiryDays: d.expiryDays ? Math.max(1, Math.floor(Number(d.expiryDays))) : null}});
        return NextResponse.json({ok: true, asset});
      }
      case 'delete-asset': {
        await db.digitalAsset.deleteMany({where: {id: String(d.id || ''), storeId: sid}});
        return NextResponse.json({ok: true});
      }
      case 'add-bundle-item': {
        const bundle = await product(d.bundleProductId);
        const comp = await product(d.componentProductId);
        if (!bundle || !comp) return err('Product not found', 404);
        if (bundle.id === comp.id) return err('A bundle cannot contain itself');
        if (normalizeKind((comp as any).kind) === 'bundle') return err('Nested bundles are not supported');
        if (d.qty!==undefined&&d.qty!==''&&d.qty!==null&&parseStrictNumber(d.qty)==null)
          return err('Bundle quantity must be a number');
        const item = await db.bundleItem.upsert({
          where: {bundleProductId_componentProductId_componentVariantId: {
            bundleProductId: bundle.id, componentProductId: comp.id,
            componentVariantId: String(d.componentVariantId || '')}},
          update: {qty: Math.min(99, Math.max(1, Math.floor(Number(d.qty) || 1)))},
          create: {storeId: sid, bundleProductId: bundle.id, componentProductId: comp.id,
            componentVariantId: String(d.componentVariantId || ''),
            qty: Math.min(99, Math.max(1, Math.floor(Number(d.qty) || 1)))}});
        return NextResponse.json({ok: true, item});
      }
      case 'delete-bundle-item': {
        await db.bundleItem.deleteMany({where: {id: String(d.id || ''), storeId: sid}});
        return NextResponse.json({ok: true});
      }
      case 'add-plan': {
        const prod = await product(d.productId); if (!prod) return err('Product not found', 404);
        if (!(INTERVALS as readonly string[]).includes(String(d.interval))) return err('Bad interval');
        for (const k of ['intervalCount','trialDays','minCycles','maxCycles'])
          if (d[k]!==undefined&&d[k]!==''&&d[k]!==null
              &&(parseStrictNumber(d[k])==null||parseStrictNumber(d[k])!<0))
            return err('Plan numbers must be 0 or more');
        const plan = await db.sellingPlan.create({data: {storeId: sid, productId: prod.id,
          variantId: String(d.variantId || ''), name: String(d.name || '').trim().slice(0, 120),
          interval: String(d.interval), intervalCount: Math.min(24, Math.max(1, Math.floor(Number(d.intervalCount) || 1))),
          discountPercent: clampPercent(d.discountPercent, 90),
          trialDays: Math.min(90, Math.max(0, Math.floor(Number(d.trialDays) || 0))),
          minCycles: Math.min(100, Math.max(0, Math.floor(Number(d.minCycles) || 0))),
          maxCycles: d.maxCycles ? Math.max(1, Math.floor(Number(d.maxCycles))) : null}});
        return NextResponse.json({ok: true, plan});
      }
      case 'delete-plan': {
        await db.sellingPlan.updateMany({where: {id: String(d.id || ''), storeId: sid}, data: {active: false}});
        return NextResponse.json({ok: true});
      }
      case 'add-membership-plan': {
        if (!String(d.name || '').trim()) return err('Plan name required');
        if (!(INTERVALS as readonly string[]).includes(String(d.interval || 'month'))) return err('Bad interval');
        // price:"x"/true persisted a free/Rs1 membership plan granting
        // member discounts; corrupt intervalCount renewed monthly.
        if (parseStrictNumber(d.price)==null||parseStrictNumber(d.price)!<0)
          return err('Membership price must be a number (0 or more)');
        if (d.intervalCount!==undefined&&d.intervalCount!==''&&d.intervalCount!==null
            &&(parseStrictNumber(d.intervalCount)==null||parseStrictNumber(d.intervalCount)!<1))
          return err('Interval count must be 1 or more');
        const plan = await db.membershipPlan.create({data: {storeId: sid,
          name: String(d.name).trim().slice(0, 120),
          description: String(d.description || '').trim().slice(0, 500),
          price: Math.max(0, Number(d.price) || 0), interval: String(d.interval || 'month'),
          intervalCount: Math.min(24, Math.max(1, Math.floor(Number(d.intervalCount) || 1))),
          discountPercent: clampPercent(d.discountPercent, 90)}});
        return NextResponse.json({ok: true, plan});
      }
      case 'delete-membership-plan': {
        await db.membershipPlan.updateMany({where: {id: String(d.id || ''), storeId: sid}, data: {active: false}});
        return NextResponse.json({ok: true});
      }
      case 'subscription': { // pause | resume | cancel | skip
        const sub = await db.customerSubscription.findFirst({where: {id: String(d.id || ''), storeId: sid}});
        if (!sub) return err('Subscription not found', 404);
        const {addInterval} = await import('@/lib/product-types');
        // Transition allowlist (seller variant: resume also clears an
        // on_hold the seller has fixed; never resurrect cancelled/
        // expired, never activate pending_payment without payment).
        const live = ['active', 'trialing'].includes(sub.status);
        const allowed = d.op === 'pause' ? (live || sub.status === 'paused')
          : d.op === 'resume' ? (live || ['paused', 'on_hold'].includes(sub.status))
          : d.op === 'skip' ? live
          : d.op === 'cancel' ? !['cancelled', 'expired'].includes(sub.status)
          : false;
        if (!allowed) return err('Bad operation for this subscription status', 400);
        const data: any = d.op === 'pause' ? {status: 'paused'}
          // dec29-next69: resume never moves nextRenewalAt (overdue push
          // manufactured a free cycle, evading maxCycles/cancel-at-end);
          // an overdue resumed/on_hold sub is due for the sweep instead.
          : d.op === 'resume' ? {status: sub.status === 'trialing' ? 'trialing' : 'active'}
          : d.op === 'skip' ? {nextRenewalAt: addInterval(sub.nextRenewalAt, sub.interval, sub.intervalCount)}
          : {status: 'cancelled', cancelReason: String(d.reason || 'seller').slice(0, 200)};
        // CAS on the state read: concurrent double-submit wins once.
        const r = await db.customerSubscription.updateMany({
          where: {id: sub.id, status: sub.status, nextRenewalAt: sub.nextRenewalAt}, data});
        if (!r.count) return err('Subscription just changed. Reload and try again.', 409);
        const updated = await db.customerSubscription.findUnique({where: {id: sub.id}});
        await logActivity(c.user.email, 'subscription.' + d.op, `${slug} ${sub.email} ${sub.id}`);
        // Same DTO as GET: tokenHash never ships, even to admins.
        const {tokenHash: _th, ...subDto} = updated || {};
        return NextResponse.json({ok: true, subscription: subDto});
      }
      case 'membership': { // cancel | extend handled by purchase; seller cancel only
        if (d.op !== 'cancel') return err('Bad operation');
        const r = await db.membership.updateMany({where: {id: String(d.id || ''), storeId: sid, status: {not: 'cancelled'}}, data: {status: 'cancelled'}});
        if (!r.count) return err('Membership not found or already cancelled', 409);
        return NextResponse.json({ok: true});
      }
      case 'preorder': {
        if (!['fulfilled', 'cancelled'].includes(String(d.op))) return err('Bad operation');
        // dec30-next107: read the reservation first so a fulfilment
        // can activate the held digital/membership/subscription
        // entitlement for exactly this order+product (balance
        // collected = seller's fulfilment signal).
        const reservation = await db.preorderReservation.findFirst(
          {where: {id: String(d.id || ''), storeId: sid, status: {in: ['reserved', 'released']}},
           select: {id: true, orderId: true, productId: true}});
        if (!reservation) return err('Pre-order not found or already finished', 409);
        // Terminal states are terminal: a cancelled reservation must not
        // flip to fulfilled (or back) — pin the live statuses.
        const r = await db.preorderReservation.updateMany(
          {where: {id: reservation.id, storeId: sid, status: {in: ['reserved', 'released']}}, data: {status: String(d.op)}});
        if (!r.count) return err('Pre-order not found or already finished', 409);
        if (d.op === 'fulfilled' && reservation.orderId) {
          try {
            await activatePurchases(reservation.orderId,
              {paid: true, origin: new URL(req.url).origin,
               preorderFulfilledProductId: reservation.productId});
          } catch (e: any) {
            logEvent('error','product_types.preorder_activation_failed',{message:String(e?.message||e)});
            return err('Pre-order fulfilled, but download/membership activation failed. Save the order status again to retry.', 500);
          }
        }
        return NextResponse.json({ok: true});
      }
      case 'revoke-grant': {
        await db.downloadGrant.updateMany({where: {id: String(d.id || ''), storeId: sid, revokedAt: null},
          data: {revokedAt: new Date()}});
        return NextResponse.json({ok: true});
      }
      case 'run-sweeps': {
        // Scoped to THIS store (unscoped sweep is cron/owner only) and
        // capped: each call does renewal/stock/mail work.
        const {sharedRateLimited} = await import('@/lib/auth-guard');
        if (await sharedRateLimited(null, 'run-sweeps', sid, 10, 3600_000))
          return err('Too many renewal runs. Try again later.', 429);
        const origin = new URL(req.url).origin;
        return NextResponse.json({ok: true, ...(await runProductTypeSweeps(50, origin, sid))});
      }
      default: return err('Unknown action');
    }
  } catch (e: any) {
    logEvent('error','product_types.failed',{message:e instanceof Error?e.message:String(e)});
    return err('Could not complete that action.', 500);
  }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
