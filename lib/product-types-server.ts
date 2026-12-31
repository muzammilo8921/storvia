// Server engine for product types: digital grants, bundle stock,
// subscriptions (manual/COD renewal — never claimed auto-charge),
// memberships and preorder reservations. All queries store-scoped;
// new tables are plain-id (see schema) so ownership is enforced here.
import {createHash, randomBytes} from 'node:crypto';
import {prisma} from './prisma';
import {sendMail} from './mailer';
import {escapeHtml} from './utils';
import {addInterval, bundleAvailability, intervalLabel, isHttpsUrl, isPreorder, normalizeKind, preorderEntitlementHeld, round2} from './product-types';
import {siteUrl} from './site-url';
import {isLoopbackHost} from './url-guard'; // shared loopback set incl. mapped IPv6 ::ffff:7f00:1 (inline sets missed it)
import {ensureSchemaOnce} from './schema-lock';
import {canonicalEmailIdentity, emailCandidateWhere, sameEmailIdentity} from './email-identity';
import {resolveVariantByTitle} from './variants'; // dec29-next67
import {findCandidate} from './candidate-scan'; // dec29-next68
import {isProductLive} from './products'; // dec30-next93 lifecycle gate
import {validateDomain, PLATFORM_DOMAIN} from './store-domains'; // dec30-next101 token-link origin binding
import {emitWebhook, orderWebhookData} from './webhooks-out'; // dec31-next137

/** Origin for emailed token links (download/subscription/track). Callers
 *  pass raw NEXT_PUBLIC_SITE_URL, the request origin, or a webhook
 *  request origin — none canonicalised: a configured value with a path
 *  or userinfo, an http downgrade, or a production loopback host
 *  (127/8, *.localhost, [::1]) rode verbatim into bearer-token links.
 *  Keep a legitimate custom-domain origin (checkout on the store's own
 *  domain), strip it to scheme+host, upgrade http in production, and
 *  fall back to the canonical siteUrl() for anything unusable.
 *  dec30-next101: the host must also BELONG to this store/platform —
 *  payment success/IPN origin was bound that way (next92) but emailed
 *  download/subscription-manage tokens accepted any public host, so
 *  reaching the app via another tenant's verified domain, a store
 *  subdomain or a preview/attached host minted buyer token links on
 *  that foreign host. Allowed: canonical platform host (+www twin),
 *  this store's verified/live custom domain (+www twin, revalidated
 *  like payment origin), this store's slug subdomain. No store known
 *  = canonical platform host only. Dev loopback stays for test sends. */
export function safeEmailOrigin(raw?: string, store?: any): string {
  const fallback = siteUrl();
  if (!raw) return fallback;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return fallback;
    if (u.username || u.password) return fallback;
    // Trailing dot (https://localhost.) dodged exact/suffix checks;
    // 0/8 strands token links like 0.0.0.0.
    const host = u.hostname.toLowerCase().replace(/\.+$/,'');
    const loopback = isLoopbackHost(host);
    if (process.env.NODE_ENV === 'production' && loopback) return fallback;
    // Nonstandard prod port = non-canonical token-link origin (siteUrl
    // canonicalises the same shape); dev localhost ports untouched.
    if (process.env.NODE_ENV === 'production' && u.port) return fallback;
    if (!(process.env.NODE_ENV !== 'production' && loopback)) {
      const allowed = new Set<string>();
      const addHost = (h: string) => {
        const c = String(h || '').toLowerCase().replace(/\.+$/, '');
        if (!c) return;
        allowed.add(c);
        allowed.add(c.startsWith('www.') ? c.slice(4) : 'www.' + c);
      };
      try { addHost(new URL(fallback).hostname); } catch {}
      addHost(PLATFORM_DOMAIN);
      const slug = String(store?.slug || '').trim().toLowerCase();
      if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))
        allowed.add(`${slug}.${PLATFORM_DOMAIN}`);
      let settings: any = store?.settings;
      if (typeof settings === 'string') {
        try { settings = JSON.parse(settings); } catch { settings = null; }
      }
      const cd = String(settings?.customDomain || '').trim().toLowerCase().replace(/\.+$/, '');
      if (cd && validateDomain(cd).ok
        && ['verified', 'live'].includes(String(settings?.domainStatus || '')))
        addHost(cd);
      if (!allowed.has(host)) return fallback;
    }
    if (process.env.NODE_ENV === 'production' && u.protocol === 'http:') u.protocol = 'https:';
    u.hostname = host; // canonical: no trailing-dot spelling in links
    return u.origin;
  } catch { return fallback; }
}

const db = prisma as any;
export const hashToken = (t: string) => createHash('sha256').update(String(t)).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');
const mail = (to: string, subject: string, body: string, storeId?: string) =>
  sendMail(to, subject, `<div style="font-family:system-ui,sans-serif;line-height:1.6">${escapeHtml(body).replace(/\n/g, '<br>')}</div>`, body, {storeId}).catch(() => null);

/** Bundle components enriched with live stock/title for availability + UI. */
export async function bundleComponents(storeId: string, bundleProductId: string) {
  // No .catch(() => []): checkout/POS/reservation stock checks read []
  // as 'no components', selling the bundle with no component stock
  // check/decrement on a DB error. Throw; callers surface/retry.
  const items = await db.bundleItem.findMany({where: {storeId, bundleProductId}, orderBy: {position: 'asc'}});
  const out: any[] = [];
  for (const it of items) {
    const prod = await prisma.product.findFirst({where: {id: it.componentProductId, storeId}, include: {variants: true}});
    const variant = prod && it.componentVariantId
      ? prod.variants.find((v: any) => v.id === it.componentVariantId)
      : prod && prod.variants.length === 1 ? prod.variants[0] : null;
    // A deleted / draft / archived component, a deleted or inactive
    // chosen variant, or a corrupt qty must not silently drop out of
    // the bundle: the bundle kept selling (and decrementing only the
    // remaining components) after the seller withdrew that item.
    // Keep the row as tracked stock 0 so availability reads 0 and every
    // sell-side stock check blocks; restock paths skip `unavailable`
    // (nothing was taken for it at sale time).
    const unavailable = !prod || prod.status !== 'active'
      || (!!it.componentVariantId && (!variant || (variant as any).active === false))
      || !(Number(it.qty) > 0);
    if (unavailable) {
      out.push({...it, title: prod?.title || 'Unavailable item', variantTitle: '',
        variantId: '', stock: 0, trackStock: true, backorder: 'deny',
        price: prod?.price || 0, kind: normalizeKind((prod as any)?.kind),
        memberOnly: !!(prod as any)?.memberOnly, unavailable: true, live: false});
      continue;
    }
    // dec30-next93: lifecycle flag for sell/display gates. Status alone
    // let a HIDDEN or SCHEDULED (future publishAt) component sell inside
    // a public bundle and leak its title, though direct buy refuses it
    // (isProductLive). `unavailable` stays the withdrawn/stock meaning
    // restock paths rely on; `live:false` blocks new sales only, so a
    // component hidden AFTER a sale still restocks. Unlisted stays live
    // (bundle-only items are a legit pattern).
    out.push({...it, title: prod.title, variantTitle: variant && prod.variants.length > 1 ? variant.title : '',
      variantId: variant?.id || '', stock: variant ? variant.stock : prod.stock,
      trackStock: variant ? (variant as any).trackStock !== false : true,
      backorder: variant ? String((variant as any).backorder || 'deny') : 'deny',
      price: variant ? variant.price : prod.price, kind: normalizeKind((prod as any).kind),
      memberOnly: !!(prod as any).memberOnly, unavailable: false, live: isProductLive(prod as any)});
  }
  return out;
}
export async function bundleStock(storeId: string, bundleProductId: string) {
  const comps = await bundleComponents(storeId, bundleProductId);
  return {components: comps, available: bundleAvailability(comps)};
}
/** dec28-next34: batch-attach derived bundle availability to product
 *  rows (bundleAvailable) for discovery surfaces — two queries total,
 *  mirroring bundleComponents' variant/stock/backorder resolution.
 *  Non-bundle rows untouched; failures leave rows as-is (legacy stock). */
export async function attachBundleAvailability(storeId: string, rows: any[]) {
  const bundles = (rows || []).filter(r => r && normalizeKind(r.kind) === 'bundle');
  if (!bundles.length) return rows;
  try {
    const items = await db.bundleItem.findMany({
      where: {storeId, bundleProductId: {in: Array.from(new Set<string>(bundles.map(b => String(b.id))))}},
      orderBy: {position: 'asc'}});
    const compIds: string[] = Array.from(new Set<string>(items.map((i: any) => String(i.componentProductId))));
    const prods = compIds.length ? await prisma.product.findMany({
      where: {id: {in: compIds}, storeId},
      select: {id: true, stock: true, status: true, visibility: true, publishAt: true, variants: {select: {id: true, stock: true, trackStock: true, backorder: true, active: true}}}}) : [];
    const byId = new Map(prods.map(p => [p.id, p]));
    for (const b of bundles) {
      const comps = items.filter((i: any) => i.bundleProductId === b.id).map((i: any) => {
        const prod: any = byId.get(i.componentProductId);
        const variant = prod && i.componentVariantId
          ? prod.variants.find((v: any) => v.id === i.componentVariantId)
          : prod && prod.variants.length === 1 ? prod.variants[0] : null;
        // Same unavailable rule as bundleComponents: a missing/withdrawn
        // component makes the bundle unavailable, never invisible.
        // dec30-next93: hidden/scheduled component too (discovery must
        // not promise a bundle checkout now refuses).
        if (!prod || !isProductLive(prod) || !(Number(i.qty) > 0)
          || (i.componentVariantId && (!variant || variant.active === false)))
          return {qty: Math.max(1, Number(i.qty) || 1), stock: 0, trackStock: true, backorder: 'deny'};
        return {qty: i.qty, stock: variant ? variant.stock : prod.stock,
          trackStock: variant ? variant.trackStock !== false : true,
          backorder: variant ? String(variant.backorder || 'deny') : 'deny'};
      });
      b.bundleAvailable = bundleAvailability(comps);
    }
  } catch { /* discovery must not 500 on bundle lookup */ }
  return rows;
}

/** Identity spelling for email-keyed grants/memberships/subscriptions:
 *  trim + lower + trailing-dot domain stripped (a@gmail.com. is the
 *  same mailbox — POS/import order emails kept the dot while checkout
 *  stripped it, splitting one member into two identities). */
const normEmail = (e: unknown) => String(e || '').trim().toLowerCase().replace(/\.+$/, '');

/** Best active membership (highest member discount) for an email. */
export async function activeMembership(storeId: string, email: string) {
  const norm = normEmail(email);
  const rows = await db.membership.findMany({
    // Legacy rows may carry the dotted spelling; match both.
    where: {storeId, email: {in: norm ? [norm, norm + '.'] : []}, status: 'active', endsAt: {gt: new Date()}},
  }).catch(() => []);
  let best: any = null;
  for (const m of rows) {
    const plan = await db.membershipPlan.findFirst({where: {id: m.planId, storeId}});
    if (plan && (!best || plan.discountPercent > best.plan.discountPercent)) best = {membership: m, plan};
  }
  return best;
}

/** Selling-plan free-trial claim (dec29-next66): one trial per
 *  canonical mailbox + product + store, ever. Trial lines priced 0 on
 *  every checkout with no prior-trial check, so the same mailbox (or
 *  a Gmail alias spelling) re-ordered the trial free forever — qty up
 *  to the per-item cap, cancel not even needed, and a membership-kind
 *  trial stacked free intervals via total<=0 activation. Durable
 *  claim (MembershipActivation pattern, self-healing DDL); legacy
 *  trial subscriptions backfilled + still scanned by canonical
 *  identity, since SQL cannot canonicalise alias spellings. A
 *  cancelled/refunded trial order keeps the claim (benefit consumed);
 *  only a checkout whose online payment session never started
 *  releases it (releaseSellingPlanTrialClaims). */
const ensureSellingPlanTrialClaim = () => ensureSchemaOnce('selling-plan-trial', [
  `CREATE TABLE IF NOT EXISTS "SellingPlanTrialClaim" (
    "id" TEXT NOT NULL PRIMARY KEY, "storeId" TEXT NOT NULL,
    "productId" TEXT NOT NULL, "planId" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL, "orderId" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "SellingPlanTrialClaim_store_product_email_key"
    ON "SellingPlanTrialClaim"("storeId","productId","email")`,
  `INSERT INTO "SellingPlanTrialClaim" ("id","storeId","productId","planId","email","orderId")
    SELECT md5(random()::text || clock_timestamp()::text || "id"), "storeId", "productId", "planId",
      lower(trim("email")), "lastOrderId"
    FROM "CustomerSubscription" WHERE "trialEndsAt" IS NOT NULL
    ON CONFLICT ("storeId","productId","email") DO NOTHING`,
]);

/** Has this mailbox already consumed the free trial for this product?
 *  Claim table first, then legacy trial subscriptions (alias spellings
 *  fetched as candidates, decided by canonical identity). Throws on
 *  DB failure — checkout must fail closed, never price a trial blind. */
export async function sellingPlanTrialUsed(storeId: string, productId: string, email: string): Promise<boolean> {
  const canon = canonicalEmailIdentity(email);
  if (!canon || !canon.includes('@')) return true; // no mailbox = no trial
  await ensureSellingPlanTrialClaim();
  const rows: any[] = await db.$queryRawUnsafe(
    `SELECT "orderId" FROM "SellingPlanTrialClaim" WHERE "storeId"=$1 AND "productId"=$2 AND "email"=$3`,
    storeId, productId, canon);
  if (rows.length) return true;
  // dec29-next68: paged — take:200 truncation manufactured a fresh
  // trial. Truncated scan = trial treated as used (fail closed).
  const legacy = await findCandidate((skip, take) => db.customerSubscription.findMany({
    where: {storeId, productId, trialEndsAt: {not: null},
      OR: emailCandidateWhere(email)},
    select: {email: true}, orderBy: {id: 'asc'}, skip, take}),
    (s: any) => sameEmailIdentity(s.email, email));
  return !!legacy.row || legacy.truncated;
}

/** Atomically claim the trial (client = prisma or checkout tx, so the
 *  claim commits/rolls back with the order). True when this order
 *  holds the claim (fresh insert, or the same order re-claiming);
 *  false when another order already consumed it. */
export async function claimSellingPlanTrial(client: any, args: {
  storeId: string; productId: string; planId: string; email: string; orderId: string;
}): Promise<boolean> {
  const canon = canonicalEmailIdentity(args.email);
  if (!canon || !canon.includes('@')) return false;
  await ensureSellingPlanTrialClaim();
  const inserted: any[] = await client.$queryRawUnsafe(
    `INSERT INTO "SellingPlanTrialClaim" ("id","storeId","productId","planId","email","orderId")
     VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT ("storeId","productId","email") DO NOTHING RETURNING "id"`,
    randomBytes(16).toString('hex'), args.storeId, args.productId, args.planId, canon, args.orderId);
  if (inserted.length) {
    // Legacy trial subscription (pre-claim, alias spelling the SQL
    // backfill could not canonicalise): the claim row now marks the
    // benefit used, but THIS order does not get a second trial.
    const legacy = await findCandidate((skip, take) => client.customerSubscription.findMany({
      where: {storeId: args.storeId, productId: args.productId, trialEndsAt: {not: null},
        OR: emailCandidateWhere(args.email)},
      select: {email: true, lastOrderId: true}, orderBy: {id: 'asc'}, skip, take}),
      (s: any) => s.lastOrderId !== args.orderId && sameEmailIdentity(s.email, args.email));
    return !legacy.row && !legacy.truncated;
  }
  const rows: any[] = await client.$queryRawUnsafe(
    `SELECT "orderId" FROM "SellingPlanTrialClaim" WHERE "storeId"=$1 AND "productId"=$2 AND "email"=$3`,
    args.storeId, args.productId, canon);
  return !!rows.length && rows[0].orderId === args.orderId && !!args.orderId;
}

/** Online payment session never started: the order is dead, so its
 *  trial claim must not burn the mailbox's one trial. */
export async function releaseSellingPlanTrialClaims(orderId: string) {
  if (!orderId) return;
  await ensureSellingPlanTrialClaim();
  await db.$executeRawUnsafe(
    `DELETE FROM "SellingPlanTrialClaim" WHERE "orderId"=$1`, orderId);
}

/** Checkout-time records: subscriptions + preorder reservations.
 *  Grants/membership activation happen in activatePurchases once paid
 *  (or immediately for digitalDelivery='immediate' / free orders). */
export async function recordCheckoutPurchases(args: {
  store: any; order: any; lines: any[]; paid: boolean; origin: string; currency: string;
}) {
  const {store, order, lines, paid} = args;
  const origin = safeEmailOrigin(args.origin, store); // dec30-next101
  const email = normEmail(order.email);
  for (const l of lines) {
    if (l.sellingPlanId && l.plan) {
      const exists = await db.customerSubscription.findFirst({where: {storeId: store.id, lastOrderId: order.id, planId: l.plan.id}});
      if (!exists) {
        const token = newToken();
        // dec29-next66: trial only when checkout priced it as a trial
        // (trialApplied) AND this order holds the one-time claim.
        // Checkout claims inside its tx; claiming here too covers any
        // other caller — a repeat mailbox gets a paid subscription
        // (cyclesDone 1), never a second free trial.
        let trialDays = Math.max(0, Math.floor(l.plan.trialDays || 0));
        if (trialDays > 0 && (l.trialApplied === false
          || !(await claimSellingPlanTrial(db, {storeId: store.id, productId: l.productId,
            planId: l.plan.id, email, orderId: order.id}))))
          trialDays = 0;
        const now = new Date();
        const sub = await db.customerSubscription.create({data: {
          storeId: store.id, customerId: order.customerId || '', email,
          productId: l.productId, variantId: l.variantId || '', planId: l.plan.id,
          quantity: l.quantity, unitPrice: l.planUnitPrice ?? l.price, currency: args.currency,
          // dec30-next107: a preorder balance still outstanding means
          // only the deposit was charged — the subscription stays
          // pending until the seller fulfils the reservation, even
          // when the deposit itself is paid / the total reads 0.
          status: (l.preorder && (l.preorder.balance || 0) > 0)
            || (!paid && order.paymentStatus === 'awaiting_payment') ? 'pending_payment'
            : trialDays > 0 ? 'trialing' : 'active',
          cyclesDone: trialDays > 0 ? 0 : 1, minCycles: l.plan.minCycles || 0,
          maxCycles: l.plan.maxCycles ?? null, interval: l.plan.interval,
          intervalCount: l.plan.intervalCount,
          trialEndsAt: trialDays > 0 ? new Date(now.getTime() + trialDays * 86400_000) : null,
          nextRenewalAt: trialDays > 0 ? new Date(now.getTime() + trialDays * 86400_000)
            : addInterval(now, l.plan.interval, l.plan.intervalCount),
          tokenHash: hashToken(token), lastOrderId: order.id,
        }});
        await mail(email, `Your subscription — ${store.name}`,
          `${l.title}: ${intervalLabel(l.plan.interval, l.plan.intervalCount)}${trialDays ? `, free trial ${trialDays} days` : ''}.\n` +
          `Each cycle creates an order you pay for with the store's payment methods (no automatic card charge).\n` +
          `Pause, skip or cancel: ${origin}/s/${store.slug}/subscriptions?token=${token}\nSubscription: ${sub.id}`, store.id);
      }
    }
    if (l.preorder) {
      await db.preorderReservation.create({data: {
        storeId: store.id, orderId: order.id, productId: l.productId, email,
        releaseAt: new Date(l.preorder.releaseAt), depositPaid: round2(l.price * l.quantity),
        balanceDue: round2((l.preorder.balance || 0) * l.quantity), currency: args.currency,
      }}).catch(() => null); // unique order+product+email = idempotent
    }
  }
  await activatePurchases(order.id, {paid, origin});
}

/** Membership activation ledger: one extension per (order, plan), ever.
 *  The old guard was only `existing.orderId !== order.id`, so with two
 *  membership orders A then B, replaying A (status bounce
 *  delivered->shipped->delivered, webhook redelivery, staff fulfilment
 *  re-save) extended endsAt again — alternating A/B minted free
 *  intervals forever. Claim + extension commit in ONE transaction;
 *  the claim stores the endsAt it granted so a cancelled-then-
 *  reactivated order restores exactly that, never a fresh interval.
 *  Self-healing DDL (support-tickets pattern); legacy memberships are
 *  backfilled from their recorded orderId so their replay is claimed. */
const ensureMembershipActivation = () => ensureSchemaOnce('membership-activation', [
  `CREATE TABLE IF NOT EXISTS "MembershipActivation" (
    "id" TEXT NOT NULL PRIMARY KEY, "storeId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL, "planId" TEXT NOT NULL, "email" TEXT NOT NULL,
    "endsAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "MembershipActivation_order_plan_key"
    ON "MembershipActivation"("orderId","planId")`,
  `INSERT INTO "MembershipActivation" ("id","storeId","orderId","planId","email","endsAt")
    SELECT md5(random()::text || clock_timestamp()::text || "id"), "storeId", "orderId", "planId", "email", "endsAt"
    FROM "Membership" WHERE "orderId" <> '' ON CONFLICT ("orderId","planId") DO NOTHING`,
]);

/** Extend (first activation) or restore (replay after revoke) a
 *  membership for this order+plan. Returns the granted endsAt when a
 *  NEW interval was granted (caller mails), else null. Throws on DB
 *  failure — never extend unclaimed. */
async function activateMembership(args: {
  storeId: string; orderId: string; customerId: string; email: string;
  plan: { id: string; interval: string; intervalCount: number };
}): Promise<Date | null> {
  await ensureMembershipActivation();
  const { storeId, orderId, email, plan } = args;
  return prisma.$transaction(async (tx: any) => {
    const claimed: any[] = await tx.$queryRawUnsafe(
      `INSERT INTO "MembershipActivation" ("id","storeId","orderId","planId","email")
       VALUES ($1,$2,$3,$4,$5) ON CONFLICT ("orderId","planId") DO NOTHING RETURNING "id"`,
      randomBytes(16).toString('hex'), storeId, orderId, plan.id, email);
    const existing = await tx.membership.findUnique({
      where: { storeId_email_planId: { storeId, email, planId: plan.id } } });
    if (!claimed.length) {
      // Replay: never extend. Restore only a revoked/missing membership
      // to the endsAt this order originally granted (cancel->reactivate).
      if (existing && existing.status === 'active') return null;
      const rows: any[] = await tx.$queryRawUnsafe(
        `SELECT "endsAt" FROM "MembershipActivation" WHERE "orderId"=$1 AND "planId"=$2`,
        orderId, plan.id);
      const granted = rows[0]?.endsAt ? new Date(rows[0].endsAt) : null;
      if (!granted || granted <= new Date()) return null;
      await tx.membership.upsert({
        where: { storeId_email_planId: { storeId, email, planId: plan.id } },
        update: { status: 'active', endsAt: granted, orderId, customerId: args.customerId },
        create: { storeId, customerId: args.customerId, email, planId: plan.id,
          status: 'active', startsAt: new Date(), endsAt: granted, orderId },
      });
      return null; // restored, not a new grant: no "active until" mail
    }
    const base = existing && existing.status === 'active' && existing.endsAt > new Date()
      ? existing.endsAt : new Date();
    const endsAt = addInterval(base, plan.interval, plan.intervalCount);
    await tx.membership.upsert({
      where: { storeId_email_planId: { storeId, email, planId: plan.id } },
      update: { status: 'active', endsAt, orderId, customerId: args.customerId },
      create: { storeId, customerId: args.customerId, email, planId: plan.id,
        status: 'active', startsAt: new Date(), endsAt, orderId },
    });
    await tx.$executeRawUnsafe(
      `UPDATE "MembershipActivation" SET "endsAt"=$1 WHERE "orderId"=$2 AND "planId"=$3`,
      endsAt, orderId, plan.id);
    return endsAt;
  });
}

/** Paid-order activation (webhook / seller confirms / COD delivered):
 *  issue download grants, start/extend memberships, activate pending
 *  subscriptions. Idempotent — safe to call on every status change. */
export async function activatePurchases(orderId: string, opts: {paid: boolean; origin?: string;
  /** dec30-next107: seller fulfilled this product's preorder
   *  reservation (balance collected) — only that product's held
   *  entitlement may activate before its release date. */
  preorderFulfilledProductId?: string}) {
  const order = await prisma.order.findUnique({where: {id: orderId}, include: {items: true}});
  if (!order || ['cancelled', 'refunded', 'returned'].includes(order.status)) return {grants: 0};
  const store = await prisma.store.findUnique({where: {id: order.storeId}});
  if (!store) return {grants: 0};
  const origin = safeEmailOrigin(opts.origin || process.env.NEXT_PUBLIC_SITE_URL || '', store); // dec30-next101
  const email = normEmail(order.email);
  let grants = 0;
  for (const item of order.items) {
    if (!item.productId) continue;
    const prod: any = await prisma.product.findFirst({where: {id: item.productId, storeId: store.id}, include: {variants: true}});
    if (!prod) continue;
    const kind = normalizeKind(prod.kind);
    // dec30-next107: deposit-paid / zero-total / immediate must not
    // deliver a preorder whose balance is still outstanding — the
    // buyer paid the deposit only, not the product. Held until the
    // release date passes or the seller fulfils the reservation.
    const held = preorderEntitlementHeld(prod)
      && opts.preorderFulfilledProductId !== prod.id;
    const deliverNow = !held
      && (opts.paid || prod.digitalDelivery === 'immediate' || order.total <= 0);
    if (kind === 'digital' && deliverNow) {
      // dec29-next67: unknown variant identity grants only UNSCOPED
      // assets — the old `asset.variantId && variant && mismatch` skip
      // granted every variant's files when the title no longer resolved
      // (renamed/deleted variant, legacy '' on a multi-variant product).
      const variant :any = resolveVariantByTitle(prod.variants, item.variant);
      // No silent catches: []/null on DB error meant a paid order got
      // no grants while webhook/seller-confirm reported success (and
      // the webhook never retried). Throw — callers warn/retry, grant
      // creation is idempotent via the unique order+asset key.
      const assets = await db.digitalAsset.findMany({where: {storeId: store.id, productId: prod.id, active: true}, orderBy: {position: 'asc'}});
      const single = await db.digitalFile.findFirst({where: {storeId: store.id, productId: prod.id}});
      if (single && !assets.some((a: any) => a.url === single.url))
        assets.push({id: single.id, variantId: '', name: single.name || prod.title,
          downloadLimit: single.downloadLimit > 0 ? single.downloadLimit : null,
          expiryDays: single.expiryDays > 0 ? single.expiryDays : null});
      for (const asset of assets) {
        if (asset.variantId && asset.variantId !== variant?.id) continue; // dec29-next67
        const token = newToken();
        try {
          await db.downloadGrant.create({data: {
            storeId: store.id, customerId: order.customerId || null,
            orderId: order.id, orderItemId: item.id, assetId: asset.id,
            productId: prod.id, email, tokenHash: hashToken(token),
            downloadsLeft: asset.downloadLimit ?? null,
            expiresAt: asset.expiryDays ? new Date(Date.now() + asset.expiryDays * 86400_000) : null,
          }});
          grants++;
          await mail(email, `Your download: ${asset.name} — ${store.name}`,
            `Thanks for order ${order.number}.\nDownload ${asset.name}: ${origin}/api/s/${store.slug}/download/${token}\n` +
            `${asset.downloadLimit ? `Downloads allowed: ${asset.downloadLimit}. ` : ''}${asset.expiryDays ? `Link expires in ${asset.expiryDays} days.` : ''}`,
            store.id);
        } catch (e: any) {
          // Only the unique order+asset race is 'already granted'; any
          // other DB failure must throw so the webhook retries / the
          // seller sees the activation warning instead of a paid
          // customer silently receiving nothing.
          if (e?.code !== 'P2002') throw e;
        }
      }
    }
    if (kind === 'membership' && prod.membershipPlanId && deliverNow) {
      const plan = await db.membershipPlan.findFirst({where: {id: prod.membershipPlanId, storeId: store.id}});
      if (plan) {
        // Ledger-claimed extension (see activateMembership): replaying
        // this order after a later renewal must not extend again.
        const endsAt = await activateMembership({
          storeId: store.id, orderId: order.id, customerId: order.customerId || '',
          email, plan });
        if (endsAt) await mail(email, `Membership active — ${store.name}`,
          `${plan.name} is active until ${endsAt.toISOString().slice(0, 10)}.` +
          `${plan.discountPercent ? `\nMember discount: ${plan.discountPercent}% at checkout.` : ''}`, store.id);
      }
    }
  }
  if (opts.paid) {
    const pending = await db.customerSubscription.findMany({
      where: {storeId: store.id, lastOrderId: order.id, status: 'pending_payment'}}); // throw, not []: paid subs must not stay pending_payment silently
    for (const sub of pending) {
      // dec30-next107: deposit payment alone must not start a
      // balance-outstanding preorder subscription either.
      if (opts.preorderFulfilledProductId !== sub.productId) {
        const subProd: any = await prisma.product.findFirst(
          {where: {id: sub.productId, storeId: store.id},
           select: {preorderReleaseAt: true, preorderDepositPercent: true}});
        if (subProd && preorderEntitlementHeld(subProd)) continue;
      }
      const plan = await db.sellingPlan.findFirst({where: {id: sub.planId, storeId: store.id}});
      const trialDays = Math.max(0, Math.floor(plan?.trialDays || 0));
      // dec29-next69: pin pending_payment — the unconditional update by
      // id resurrected a sub cancelled between the find and this write.
      await db.customerSubscription.updateMany({where: {id: sub.id, status: 'pending_payment'}, data: {
        status: trialDays > 0 ? 'trialing' : 'active',
        ...(trialDays > 0 ? {trialEndsAt: new Date(Date.now() + trialDays * 86400_000),
          nextRenewalAt: new Date(Date.now() + trialDays * 86400_000)} : {}),
      }});
    }
  }
  return {grants};
}

/** Cancelled/refunded order: revoke its grants, subscriptions,
 *  memberships and preorder reservations. */
export async function revokePurchases(orderId: string) {
  const order = await prisma.order.findUnique({where: {id: orderId}});
  if (!order) return;
  // Attempt every revoke, but never swallow: a failed leg left a
  // cancelled/refunded order downloading / subscribed / member while
  // the caller reported plain success. Throw after all legs so the
  // caller can warn + retry (each leg is idempotent).
  const failures: string[] = [];
  const leg = async (name: string, run: () => Promise<unknown>) => {
    try { await run(); } catch (e: any) {
      failures.push(name);
      console.error('[revokePurchases]', name, 'failed for order', orderId, e?.code || '',
        e instanceof Error ? e.message : e);
    }
  };
  await leg('downloadGrants', () => db.downloadGrant.updateMany(
    {where: {orderId, revokedAt: null}, data: {revokedAt: new Date()}}));
  // Account-library grants predate orderId stamping (orderId=''): revoke
  // by the order's item ids too, or a cancelled order kept downloading.
  let itemIds: string[] = [];
  await leg('orderItems', async () => {
    itemIds = (await db.orderItem.findMany({where: {orderId}, select: {id: true}, take: 1000}))
      .map((x: any) => x.id);
  });
  if (itemIds.length) await leg('itemGrants', () => db.downloadGrant.updateMany(
    {where: {orderItemId: {in: itemIds}, revokedAt: null}, data: {revokedAt: new Date()}}));
  await leg('subscriptions', () => db.customerSubscription.updateMany(
    {where: {storeId: order.storeId, lastOrderId: orderId,
      // dec29-next69: on_hold was missed — a refunded order left a
      // resumable sub behind (seller resume revived it).
      status: {in: ['pending_payment', 'trialing', 'active', 'paused', 'on_hold']}}, data: {status: 'cancelled'}}));
  await leg('memberships', () => db.membership.updateMany(
    {where: {storeId: order.storeId, orderId, status: 'active'}, data: {status: 'cancelled'}}));
  // dec29-next69: released was missed — a refunded order kept a live
  // balance-due reservation the seller could still fulfil against.
  await leg('preorders', () => db.preorderReservation.updateMany(
    {where: {orderId, status: {in: ['reserved', 'released']}}, data: {status: 'cancelled'}}));
  if (failures.length)
    throw new Error(`Revoke incomplete (${failures.join(', ')}). Retry by saving the status again.`);
}

/** Atomic download claim: one conditional update, so parallel clicks
 *  cannot exceed the limit. Returns the asset URL or null (uniform). */
export async function claimDownload(storeId: string, token: string) {
  const grant = await db.downloadGrant.findUnique({where: {tokenHash: hashToken(token)}}).catch(() => null);
  if (!grant || grant.storeId !== storeId || grant.revokedAt) return null;
  if (grant.expiresAt && grant.expiresAt < new Date()) return null;
  const digitalAsset = await db.digitalAsset.findFirst({where: {id: grant.assetId, storeId, active: true}});
  const asset = digitalAsset
    || await db.digitalFile.findFirst({where: {id: grant.assetId, storeId}}).catch(() => null);
  if (!asset) return null;
  const isFile = !digitalAsset; // dec31-next122: DigitalFile also serves via account library
  // https only, no loopback/userinfo (legacy rows predate the create
  // gate), checked before the claim consumes a download.
  if (!isHttpsUrl(asset.url)) return null;
  // Expiry pinned in the claim itself: the read-check above races a
  // grant expiring (or being shortened) before the decrement lands.
  const notExpired = {OR: [{expiresAt: null}, {expiresAt: {gt: new Date()}}]};
  // dec31-next122: a DigitalFile's limit is ONE budget across the
  // emailed token and the account library (separate grant rows:
  // assetId=file.id vs assetId=''). Each path counted only itself, so
  // the seller's limit was silently 2x. Claim under the same advisory
  // lock as claimAccountDownload and total both counters.
  if (isFile && grant.downloadsLeft != null) {
    return prisma.$transaction(async (tx: any) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'download-claim:' + grant.orderItemId + ':' + grant.assetId}))`;
      const [fresh, accountGrant] = await Promise.all([
        tx.downloadGrant.findUnique({where: {id: grant.id}}),
        tx.downloadGrant.findFirst({where: {orderItemId: grant.orderItemId, assetId: ''}}),
      ]);
      if (!fresh || fresh.revokedAt || fresh.downloadsLeft == null || fresh.downloadsLeft <= 0
        || (fresh.expiresAt && fresh.expiresAt <= new Date())) return null;
      const limit = Number(asset.downloadLimit) || 0;
      const totalUsed = fresh.downloadsUsed + (accountGrant?.downloadsUsed || 0);
      if (limit > 0 && totalUsed >= limit) return null;
      const r = await tx.downloadGrant.updateMany({
        where: {id: grant.id, revokedAt: null, downloadsLeft: {gt: 0}, ...notExpired},
        data: {downloadsLeft: {decrement: 1}, downloadsUsed: {increment: 1}, lastDownloadAt: new Date()}});
      return r.count ? {url: asset.url, name: asset.name} : null;
    });
  }
  if (grant.downloadsLeft != null) {
    const r = await db.downloadGrant.updateMany({
      where: {id: grant.id, revokedAt: null, downloadsLeft: {gt: 0}, ...notExpired},
      data: {downloadsLeft: {decrement: 1}, downloadsUsed: {increment: 1}, lastDownloadAt: new Date()}});
    if (r.count === 0) return null;
  } else {
    // Conditional: a revoke landing after the read must win.
    const r = await db.downloadGrant.updateMany({
      where: {id: grant.id, revokedAt: null, ...notExpired},
      data: {downloadsUsed: {increment: 1}, lastDownloadAt: new Date()}});
    if (r.count === 0) return null;
  }
  return {url: asset.url, name: asset.name};
}

/** dec31-next122: account-library claim for a DigitalFile, sharing ONE
 * limit budget with the emailed-token grant (see claimDownload).
 * Advisory lock per order item + file serialises both paths; the
 * total is account downloadsUsed + token downloadsUsed. Expiry and
 * delivery eligibility are the caller's checks (downloadState /
 * downloadDeliveryAllowed); revocation of either row blocks. */
export async function claimAccountDownload(args: {
  storeId: string; customerId: string; productId: string;
  orderItemId: string; orderId: string; email: string;
  file: {id: string; downloadLimit: number};
}): Promise<'ok' | 'revoked' | 'limit'> {
  return prisma.$transaction(async (tx: any) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'download-claim:' + args.orderItemId + ':' + args.file.id}))`;
    const tokenGrant = await tx.downloadGrant.findFirst(
      {where: {orderItemId: args.orderItemId, assetId: args.file.id}});
    const accountGrant = await tx.downloadGrant.upsert({
      where: {orderItemId_assetId: {orderItemId: args.orderItemId, assetId: ''}},
      update: {},
      create: {storeId: args.storeId, customerId: args.customerId,
        productId: args.productId, orderItemId: args.orderItemId,
        orderId: args.orderId, email: args.email}});
    if (accountGrant.revokedAt || tokenGrant?.revokedAt) return 'revoked' as const;
    const limit = Number(args.file.downloadLimit) || 0;
    const totalUsed = accountGrant.downloadsUsed + (tokenGrant?.downloadsUsed || 0);
    if (limit > 0 && totalUsed >= limit) return 'limit' as const;
    const r = await tx.downloadGrant.updateMany({
      where: {id: accountGrant.id, revokedAt: null},
      data: {downloadsUsed: {increment: 1}, lastDownloadAt: new Date()}});
    return r.count ? 'ok' as const : 'revoked' as const;
  });
}

/** Renewal + preorder-release + membership-expiry sweep (cron + dashboard
 *  "run now"). Manual renewal: creates a pending order per cycle; the
 *  buyer pays by COD/bank/online link — no auto-charge is claimed. */
export async function runProductTypeSweeps(limit = 50, origin = '', storeId?: string, deadlineMs = 50_000) { // batch64
  const rawOrigin = origin; // dec30-next101: bound per store below
  // storeId set = seller dashboard "run now": ONLY that store. Unscoped
  // is cron/owner only — a store admin must never trigger renewal
  // orders/mail/expiry in other tenants.
  const scope = storeId ? {storeId} : {};
  const now = new Date();
  let renewed = 0, skippedStock = 0, released = 0, expiredMemberships = 0, failed = 0, remaining = 0;
  const deadline = Date.now() + Math.min(300_000, Math.max(1_000, deadlineMs));
  const due = await db.customerSubscription.findMany({
    where: {...scope, status: {in: ['active', 'trialing']}, nextRenewalAt: {lte: now}},
    orderBy: {nextRenewalAt: 'asc'}, take: limit})
    // List failure is NOT "nothing due": cron recorded ok while
    // renewals/preorders/memberships never ran (media-gc class).
    .catch((e: any) => { failed++; console.error('[subscriptions] renewal list failed:', e?.code || '', e instanceof Error ? e.message : e); return []; });
  for (let subi = 0; subi < due.length; subi++) { const sub = due[subi];
    if (Date.now() > deadline) { remaining = due.length - subi;
      console.error('[subscriptions] deadline exceeded:', remaining, 'renewal(s) not reached'); break; }
    if (sub.cancelAtPeriodEnd) {
      await db.customerSubscription.updateMany({where: {id: sub.id, status: sub.status, nextRenewalAt: sub.nextRenewalAt}, data: {status: 'cancelled'}});
      continue;
    }
    if (sub.maxCycles && sub.cyclesDone >= sub.maxCycles) {
      await db.customerSubscription.updateMany({where: {id: sub.id, status: sub.status, nextRenewalAt: sub.nextRenewalAt}, data: {status: 'expired'}});
      continue;
    }
    const store = await prisma.store.findUnique({where: {id: sub.storeId}});
    const prod: any = await prisma.product.findFirst({where: {id: sub.productId, storeId: sub.storeId}, include: {variants: true}});
    const kind = prod ? normalizeKind(prod.kind) : 'physical';
    const variant = prod ? (sub.variantId
      ? prod.variants.find((v: any) => v.id === sub.variantId) : prod.variants[0]) : undefined;
    const comps = prod && kind === 'bundle' ? await bundleComponents(sub.storeId, prod.id) : [];
    // dec30-next93: renewal is a new sale, so it re-runs the lifecycle
    // gate direct checkout runs. Status alone renewed hidden/scheduled/
    // corrupt-visibility and memberOnly (non-member) products, inactive
    // variants, and deleted variants (fell back to product stock +
    // variant-less order); a bundle with a withdrawn/hidden component
    // stock-retried + mailed daily instead of holding. Hold (seller
    // resume exists), never order/stock/mail. Unlisted still renews.
    const variantGone = !!prod && (sub.variantId
      ? (!variant || variant.active === false)
      : (prod.variants.length > 1 || (!!variant && variant.active === false)));
    const memberBlocked = !!prod?.memberOnly
      && !(await activeMembership(sub.storeId, sub.email).catch(() => null));
    // Suspended/closed store: no renewal order, stock move or mail.
    if (!store || store.status !== 'active' || !prod || !isProductLive(prod)
      || variantGone || memberBlocked
      || comps.some((c: any) => c.unavailable || c.live === false)) {
      await db.customerSubscription.updateMany({where: {id: sub.id, status: sub.status, nextRenewalAt: sub.nextRenewalAt}, data: {status: 'on_hold'}})
        .catch((e: any) => { failed++; console.error('[subscriptions] on-hold stamp failed:', sub.id, e?.code || '', e instanceof Error ? e.message : e); });
      continue;
    }
    const cycle = sub.cyclesDone + 1;
    const number = 'SV-' + Date.now().toString(36).toUpperCase() + randomBytes(3).toString('hex').toUpperCase();
    const last = sub.lastOrderId ? await prisma.order.findUnique({where: {id: sub.lastOrderId}}) : null;
    try {
      const order = await prisma.$transaction(async (tx: any) => {
        await tx.subscriptionRenewal.create({data: {storeId: sub.storeId, subscriptionId: sub.id, cycle}});
        // Stock: physical tracked lines + bundle components, conditional.
        const dec = async (productId: string, variantId: string, qty: number, title: string) => {
          if (variantId) {
            const r = await tx.variant.updateMany({where: {id: variantId, stock: {gte: qty}}, data: {stock: {decrement: qty}}});
            if (r.count === 0) throw new Error('STOCK:' + title);
          } else {
            const r = await tx.product.updateMany({where: {id: productId, stock: {gte: qty}}, data: {stock: {decrement: qty}}});
            if (r.count === 0) throw new Error('STOCK:' + title);
          }
        };
        if (kind === 'bundle') {
          for (const c of comps) if (c.trackStock && !(c.backorder==='allow'||c.backorder==='allow_notify'))
            await dec(c.componentProductId, c.variantId, c.qty * sub.quantity, c.title);
        } else if (kind === 'physical' && !isPreorder(prod) && (!variant || (variant as any).trackStock !== false)
            && !(variant && ((variant as any).backorder==='allow'||(variant as any).backorder==='allow_notify'))) {
          await dec(prod.id, variant?.id || '', sub.quantity, prod.title);
        }
        const total = round2(sub.unitPrice * sub.quantity);
        const created = await tx.order.create({data: {
          storeId: sub.storeId, customerId: sub.customerId || last?.customerId || null,
          channel: 'subscription', number, email: sub.email, name: last?.name || sub.email,
          phone: last?.phone || '', address: last?.address || '', city: last?.city || '',
          status: 'pending', paymentMethod: last?.paymentMethod || 'cod', paymentStatus: 'pending',
          currency: sub.currency, subtotal: total, total,
          shippingMethod: kind === 'physical' || kind === 'bundle' ? 'ship' : 'none',
          note: `Subscription renewal cycle ${cycle}`,
          items: {create: [{productId: prod.id, title: prod.title,
            variant: prod.variants.length > 1 ? (variant?.title || '') : '',
            price: sub.unitPrice, quantity: sub.quantity}]},
        }});
        await tx.subscriptionRenewal.updateMany({where: {subscriptionId: sub.id, cycle}, data: {orderId: created.id}});
        let next = addInterval(sub.nextRenewalAt, sub.interval, sub.intervalCount);
        while (next <= now) next = addInterval(next, sub.interval, sub.intervalCount); // catch-up: one order
        // CAS: a cancel/pause landing mid-sweep wins — roll back the
        // renewal order + stock instead of resurrecting the sub.
        const cas = await tx.customerSubscription.updateMany({
          where: {id: sub.id, status: sub.status, nextRenewalAt: sub.nextRenewalAt}, data: {
          cyclesDone: cycle, status: 'active', trialEndsAt: null, nextRenewalAt: next,
          lastOrderId: created.id,
          ...(sub.maxCycles && cycle >= sub.maxCycles ? {status: 'expired'} : {}),
        }});
        if (!cas.count) throw new Error('RACE:sub-changed');
        return created;
      });
      renewed++;
      // dec31-next137: a renewal cycle is a real new order — it
      // previously emitted no order.created webhook (checkout/v1/
      // exchange parity), so integrations never saw renewal revenue.
      // After commit only: the cycle-claim P2002 / CAS loser throws
      // inside the tx and never reaches here (emit exactly once).
      emitWebhook(sub.storeId, 'order.created', orderWebhookData({
        ...order, items: [{productId: prod.id, title: prod.title,
          variant: prod.variants.length > 1 ? (variant?.title || '') : '',
          price: sub.unitPrice, quantity: sub.quantity}]})).catch(() => {});
      await mail(sub.email, `Subscription renewal ${order.number} — ${store.name}`,
        `${prod.title} renewal order ${order.number}: ${sub.currency} ${order.total}. ` +
        `Pay with the store's payment methods${last?.paymentMethod === 'cod' || !last ? ' (cash on delivery)' : ''}.` +
        `${rawOrigin ? `\nTrack: ${safeEmailOrigin(rawOrigin, store)}/s/${store.slug}/track` : ''}`, store.id);
    } catch (e: any) {
      if (String(e?.message || '').startsWith('STOCK:')) {
        skippedStock++;
        await db.customerSubscription.updateMany({where: {id: sub.id, status: sub.status, nextRenewalAt: sub.nextRenewalAt},
          data: {nextRenewalAt: new Date(now.getTime() + 86400_000)}})
          .catch((e: any) => { failed++; console.error('[subscriptions] stock-retry stamp failed:', sub.id, e?.code || '', e instanceof Error ? e.message : e); });
        await mail(sub.email, `Subscription delayed — ${store.name}`,
          `${prod.title} is out of stock; your renewal will retry tomorrow. No charge was made.`, store.id);
      } else if (e?.code !== 'P2002') {
        // P2002 = another sweep already claimed this cycle: no-op.
        // Anything else (DB/tx failure) was swallowed and the cron
        // recorded ok while this renewal never happened.
        failed++;
        console.error('[subscriptions] renewal failed:', sub.id, e?.code || '', e instanceof Error ? e.message : e);
      }
    }
  }
  const preorders = await db.preorderReservation.findMany({
    where: {...scope, status: 'reserved', releaseAt: {lte: now}}, take: limit})
    .catch((e: any) => { failed++; console.error('[subscriptions] preorder list failed:', e?.code || '', e instanceof Error ? e.message : e); return []; });
  for (const r of preorders) {
    const store = await prisma.store.findUnique({where: {id: r.storeId}});
    const prod = await prisma.product.findFirst({where: {id: r.productId, storeId: r.storeId}});
    if (!store || store.status !== 'active') continue; // suspended: hold, don't release/mail
    // dec30-next93: archived/deleted product must not release + mail
    // "balance due" for a withdrawn item. Hold reserved (seller can
    // refund/cancel); hidden-after-sellout still releases (deposit paid).
    if (!prod || prod.status !== 'active') continue;
    // Pin reserved: a seller cancel landing mid-sweep must not be
    // overwritten to released (and mailed as released).
    const rel = await db.preorderReservation.updateMany(
      {where: {id: r.id, status: 'reserved'}, data: {status: 'released', notifiedAt: now}});
    if (!rel.count) continue;
    released++;
    if (store) await mail(r.email, `Pre-order released — ${store.name}`,
      `${prod?.title || 'Your pre-order'} is released.${r.balanceDue > 0 ? ` Balance due: ${r.currency} ${r.balanceDue}.` : ''} The store will fulfil your order now.`,
      store.id);
  }
  const exp = await db.membership.updateMany({
    where: {...scope, status: 'active', endsAt: {lte: now}}, data: {status: 'expired'}})
    .catch((e: any) => { failed++; console.error('[subscriptions] membership expiry failed:', e?.code || '', e instanceof Error ? e.message : e); return {count: 0}; });
  expiredMemberships = exp.count || 0;
  return {renewed, skippedStock, released, expiredMemberships, failed, remaining, deadlineExceeded: remaining > 0};
}
