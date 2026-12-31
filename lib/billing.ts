import {isLoopbackHost} from './url-guard'; // shared loopback set incl. mapped IPv6 ::ffff:7f00:1 (inline sets missed it)
/**
 * Storvia plan billing — provider-agnostic core.
 *
 * Rules enforced here:
 * - Hosted checkout only. Card data never touches Storvia.
 * - Client sends planId only. Server maps plan -> price. Amounts in
 *   minor units with explicit currency.
 * - Plan state changes ONLY from verified webhooks or owner manual
 *   verification — never from a browser redirect.
 * - Webhooks: signature verified by provider adapter, idempotent via
 *   WebhookEvent unique (provider, providerEventId).
 * - Owner provider: Stripe subscription ONLY (supported-country entity;
 *   Stripe does not onboard Pakistan-registered businesses — never claim
 *   otherwise). Legacy safepay/payfast/bank_transfer payment rows may
 *   still exist in the DB and be owner-rejected, but they can never be
 *   verified into a plan, and no new owner checkout, connection or
 *   webhook is accepted for them.
 *
 * This file is the core logic with injected dependencies (db, provider
 * adapters) so it drops into the existing app without guessing its ORM
 * helpers. Wire `deps` to Prisma + provider SDKs in the route files.
 */

import { onPaymentVerified, onPaymentFailed, onCancel, trialEndsAt, type PlanRecord } from "./plan-state";
import { PLAN_PRICES, type PlanId } from "./plan-catalogue";
export { PLAN_PRICES, type PlanId };

/** Plan-billing providers (owner). Distinct from lib/markets ProviderId
 *  (seller checkout methods) — do not merge the two. */
/** Legacy ids kept for historical Payment rows only. New owner billing is
 *  Stripe-only; routes/adapters must reject every other provider. */
export type BillingProviderId = "safepay" | "payfast" | "stripe" | "bank_transfer";
export const OWNER_BILLING_PROVIDER = "stripe" as const;

export interface CheckoutSession {
  /** Provider-hosted checkout URL to redirect the seller to ('' if form). */
  url: string;
  providerRef: string;
  /** Ref webhook events bind against when it differs from the checkout
   *  session id (Stripe subscription id: renewals arrive as invoice.paid
   *  for the same subscription, each invoice its own payment ref). */
  bindingRef?: string;
  /** PayFast-style hosted checkout: browser form-posts these fields. */
  form?: { action: string; fields: Record<string, string> };
}

export interface ProviderAdapter {
  id: BillingProviderId;
  /** Create a hosted subscription checkout for exactly this amount/currency. */
  createCheckout(args: {
    storeId: string;
    planId: PlanId;
    amountMinor: number;
    currency: string;
    successUrl: string;
    cancelUrl: string;
    email?: string;
    phone?: string;
  }): Promise<CheckoutSession>;
  /**
   * Verify webhook signature and normalize the event.
   * Return null for events we ignore. Throw on bad signature.
   */
  parseWebhook(args: {
    rawBody: string;
    headers: Record<string, string | undefined>;
  }): Promise<NormalizedPaymentEvent | null>;
  /** Best-effort expire a just-created session (binding save failed, so a
   *  payment on it could never be credited). */
  expireCheckout?(session: CheckoutSession): Promise<void>;
}

export interface NormalizedPaymentEvent {
  providerEventId: string;
  type: "payment.verified" | "payment.failed" | "payment.refunded" | "payment.cancelled" | "payment.bound";
  storeId: string;
  planId: PlanId;
  providerRef: string;
  /** Session-binding ref when providerRef is a per-cycle invoice id. */
  bindingRef?: string;
  amountMinor: number;
  currency: string;
  /** For refunds: true if the full payment was returned. */
  refundFull?: boolean;
  /** Secondary provider id (Stripe payment_intent) for refund matching. */
  altRef?: string;
  /** Refunds only: amountMinor is the CUMULATIVE refunded total so far
   *  (Stripe charge.amount_refunded), not this event's delta. */
  refundCumulative?: boolean;
}

export interface BillingDeps {
  /**
   * Webhook idempotency with retry: claim must be ATOMIC (unique insert)
   * so concurrent duplicate deliveries can't both proceed. Returns
   * "new" first time, "duplicate"
   * if already DONE, "retry" if a previous attempt failed (status/attempts
   * in schema). A failed handler must never be blocked as duplicate.
   */
  recordWebhookEvent(
    provider: BillingProviderId,
    event: NormalizedPaymentEvent,
  ): Promise<"new" | "duplicate" | "retry">;
  markWebhookDone(provider: BillingProviderId, providerEventId: string): Promise<void>;
  markWebhookFailed(provider: BillingProviderId, providerEventId: string): Promise<void>;
  getPlanRecord(storeId: string): Promise<PlanRecord>;
  /** planId null = keep existing plan (e.g. failed payment must not
   *  overwrite the plan of an active store). */
  savePlanRecord(storeId: string, rec: PlanRecord, planId: PlanId | null): Promise<void>;
  /**
   * ONE transaction: Payment + Invoice + plan record update together.
   * Must itself be idempotent on (provider, providerRef): if marking the
   * webhook done fails after applying, a retry replay must not double-apply.
   * A crash must never leave money recorded with no plan, or plan with
   * no invoice.
   */
  applyVerifiedPayment(args: {
    storeId: string;
    planId: PlanId;
    provider: BillingProviderId;
    providerRef: string;
    amountMinor: number;
    currency: string;
    periodStartsAt: Date;
    periodEndsAt: Date;
    planRecord: PlanRecord;
    altRef?: string;
  }): Promise<void>;
  /** Record a refund delta against the original payment (cumulative cap
   *  already validated by the core). Status: refunded / partially_refunded.
   *  Plan state is NOT auto-changed — owner decides. */
  recordRefund(args: {
    provider: BillingProviderId;
    providerRef: string;
    amountMinor: number;
    refundFull: boolean;
  }): Promise<void>;
  /** Bind a server-created checkout session to store+plan. Webhook events
   *  are only trusted if providerRef matches a session WE created —
   *  valid signature alone does not prove the metadata is ours. */
  saveCheckoutSession(args: { provider: BillingProviderId; providerRef: string; storeId: string; planId: PlanId }): Promise<void>;
  findCheckoutSession(provider: BillingProviderId, providerRef: string): Promise<{ storeId: string; planId: PlanId } | null>;
  /** Original payment lookup for refund validation, including cumulative
   *  refundedMinor so several partial refunds cannot exceed the original. Refund providerRef
   *  may be the original payment reference, not the checkout session
   *  reference — adapters must map it to the original payment. */
  findPaymentByProviderRef(provider: BillingProviderId, providerRef: string): Promise<{ storeId: string; planId: PlanId; amountMinor: number; currency: string; refundedMinor: number } | null>;
  audit(action: string, storeId: string, detail: Record<string, unknown>): Promise<void>;
}

/** Start plan checkout. Seller picks plan; server decides everything else. */
export async function startPlanCheckout(args: {
  adapter: ProviderAdapter;
  deps: BillingDeps;
  storeId: string;
  /** Validated store slug, for the return URL only. */
  storeSlug: string;
  planId: PlanId;
  /** From server config only. Never raw client input (open redirects). */
  appBaseUrl: string;
  email?: string;
  phone?: string;
}): Promise<CheckoutSession> {
  // dec30-next78: PLAN_PRICES['constructor'] is truthy (the Object
  // constructor), so an unknown plan passed the gate with undefined
  // amount/currency. Own catalogue entries only.
  const price = Object.prototype.hasOwnProperty.call(PLAN_PRICES, args.planId) ? PLAN_PRICES[args.planId] : undefined;
  if (!price) throw new Error("Unknown plan");
  if (args.adapter.id !== OWNER_BILLING_PROVIDER)
    throw new Error("Owner billing is Stripe only.");
  if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(args.storeSlug)) throw new Error("Invalid store");
  const base = new URL(args.appBaseUrl);
  // Production billing return URLs are https-only: a missing APP_URL made
  // siteUrl() fall back to http://localhost:3000, minting a payable Stripe
  // session whose success/cancel URLs stranded the paying seller on
  // localhost. Localhost stays allowed for local dev only; userinfo in
  // the configured origin is never legitimate.
  // URL hostname keeps IPv6 brackets ('[::1]'), and loopback is the
  // whole 127/8 + *.localhost — the old '::1'/127.0.0.1 list let
  // https://[::1] mint a payable session stranded on the seller.
  // Trailing dot (https://localhost.) is the same loopback host and
  // dodged the exact/suffix checks; 0/8 strands like 0.0.0.0.
  const host = base.hostname.toLowerCase().replace(/\.+$/, "");
  const localHost = isLoopbackHost(host);
  const localDev = localHost && process.env.NODE_ENV !== "production";
  // https://localhost in production also strands the paying seller:
  // local hosts are dev-only regardless of scheme. Canonical origin
  // only: a nonstandard port (:8443) in production sends the paying
  // seller to a non-canonical origin (URL normalises :443 away).
  if ((base.protocol !== "https:" && !localDev) || (localHost && !localDev)
    || (!localDev && base.port !== "") || base.username || base.password) {
    throw new Error("Invalid app base URL");
  }
  const session = await args.adapter.createCheckout({
    storeId: args.storeId,
    planId: args.planId,
    amountMinor: price.amountMinor,
    currency: price.currency,
    successUrl: new URL(`/dashboard/${args.storeSlug}/settings/billing?paid=confirming`, base).toString(),
    cancelUrl: new URL(`/dashboard/${args.storeSlug}/settings/billing?paid=cancelled`, base).toString(),
    email: args.email,
    phone: args.phone,
  });
  if (!session.providerRef || (!session.url && !session.form)) throw new Error("Provider returned no checkout session");
  try {
    await args.deps.saveCheckoutSession({
      provider: args.adapter.id,
      providerRef: session.bindingRef || session.providerRef,
      storeId: args.storeId,
      planId: args.planId,
    });
  } catch (err) {
    // Unbound session could take money we can never credit: expire it.
    await args.adapter.expireCheckout?.(session).catch(() => {});
    throw err;
  }
  return session;
}

/**
 * Handle a provider webhook. Safe to call repeatedly with the same event:
 * duplicates are recorded once and ignored after.
 */
export async function handlePaymentWebhook(args: {
  adapter: ProviderAdapter;
  deps: BillingDeps;
  rawBody: string;
  headers: Record<string, string | undefined>;
  now?: Date;
}): Promise<{ handled: boolean; duplicate?: boolean }> {
  if (args.adapter.id !== OWNER_BILLING_PROVIDER)
    throw new Error("Owner billing is Stripe only.");
  const event = await args.adapter.parseWebhook({ rawBody: args.rawBody, headers: args.headers });
  if (!event) return { handled: false };
  // Refunds may omit store/plan metadata (adopted from the original
  // payment below); every other event must carry both.
  if (!event.providerEventId || !event.providerRef ||
      (event.type !== "payment.refunded" && (!event.storeId || !event.planId)) ||
      !Number.isInteger(event.amountMinor) || event.amountMinor < 0 ||
      (event.type === "payment.refunded" && event.amountMinor === 0)) {
    await args.deps.audit("payment.invalid_event", event.storeId || "", { provider: args.adapter.id });
    return { handled: false };
  }

  // Subscription binding: checkout.session.completed (subscription mode)
  // records subscription -> store/plan. It grants nothing; invoice.paid
  // is the only granting event, so session+invoice cannot double-grant.
  if (event.type === "payment.bound") {
    const session = await args.deps.findCheckoutSession(args.adapter.id, event.providerRef);
    if (!session || session.storeId !== event.storeId || session.planId !== event.planId || !event.bindingRef) {
      await args.deps.audit("payment.session_mismatch", event.storeId, {
        provider: args.adapter.id, providerRef: event.providerRef });
      return { handled: false };
    }
    const seenBound = await args.deps.recordWebhookEvent(args.adapter.id, event);
    if (seenBound === "duplicate") return { handled: true, duplicate: true };
    try {
      await args.deps.saveCheckoutSession({ provider: args.adapter.id,
        providerRef: event.bindingRef, storeId: event.storeId, planId: event.planId });
      await args.deps.markWebhookDone(args.adapter.id, event.providerEventId);
      return { handled: true };
    } catch (err) {
      await args.deps.markWebhookFailed(args.adapter.id, event.providerEventId);
      throw err;
    }
  }

  // Amount/currency must match the catalogue price for a VERIFIED payment.
  // A wrong-amount verified event is never applied — audited for the owner.
  // Failed/cancelled events carry no trustworthy amount (Stripe reports 0
  // or the amount due) and must still apply, or a decline would be lost.
  const expected = Object.prototype.hasOwnProperty.call(PLAN_PRICES, event.planId) ? PLAN_PRICES[event.planId] : undefined;
  const isRefund = event.type === "payment.refunded";
  if (event.type === "payment.verified" &&
      (!expected || event.amountMinor !== expected.amountMinor || event.currency !== expected.currency)) {
    await args.deps.audit("payment.amount_mismatch", event.storeId, {
      provider: args.adapter.id,
      providerRef: event.providerRef,
      planId: event.planId,
    });
    return { handled: false };
  }

  // Session binding: event metadata is only trusted if it matches a
  // checkout session this server created for that store and plan.
  const refundBound = isRefund
    ? await args.deps.findPaymentByProviderRef(args.adapter.id, event.providerRef) : null;
  const bound = isRefund ? refundBound
    : await args.deps.findCheckoutSession(args.adapter.id, event.bindingRef || event.providerRef);
  // Refund events (Stripe charge.refunded) may carry no store/plan
  // metadata: adopt them from the original payment they refund. The
  // signature + original-payment match is the proof, not the metadata.
  if (isRefund && refundBound) {
    if (!event.storeId) event.storeId = refundBound.storeId;
    if (!event.planId) event.planId = refundBound.planId;
  }
  // Cumulative events (Stripe) report the running total: convert to a
  // delta. A replayed/older cumulative total yields delta <= 0 = no-op.
  const refundDelta = isRefund && refundBound
    ? (event.refundCumulative
        ? event.amountMinor - refundBound.refundedMinor
        : event.amountMinor)
    : 0;
  const refundTooBig = refundBound !== null &&
    (refundDelta < 0 ||
     refundBound.refundedMinor + refundDelta > refundBound.amountMinor ||
     event.currency !== refundBound.currency);
  if (!bound || bound.storeId !== event.storeId || bound.planId !== event.planId || refundTooBig) {
    await args.deps.audit("payment.session_mismatch", event.storeId, {
      provider: args.adapter.id,
      providerRef: event.providerRef,
    });
    // invoice.paid can arrive before checkout.session.completed has
    // recorded the subscription binding. Throwing (webhook route -> 500)
    // makes the provider retry instead of dropping a real payment; the
    // event is not claimed yet, so the retry reprocesses cleanly.
    if (!bound && !isRefund && event.bindingRef && event.storeId && event.planId)
      throw new Error("Subscription binding pending");
    return { handled: false };
  }

  const seen = await args.deps.recordWebhookEvent(args.adapter.id, event);
  if (seen === "duplicate") return { handled: true, duplicate: true };

  try {
    if (isRefund && refundBound)
      event.refundFull = refundBound.refundedMinor + refundDelta >= refundBound.amountMinor;
    return await applyEvent(args, event,
      // Verified events reach here only with a catalogue price (mismatch
      // returned above); other event types never read expected.
      ((Object.prototype.hasOwnProperty.call(PLAN_PRICES, event.planId) ? PLAN_PRICES[event.planId] : undefined) ?? expected) as (typeof PLAN_PRICES)[PlanId], refundDelta);
  } catch (err) {
    await args.deps.markWebhookFailed(args.adapter.id, event.providerEventId);
    throw err;
  }
}

async function applyEvent(
  args: Parameters<typeof handlePaymentWebhook>[0],
  event: NormalizedPaymentEvent,
  expected: (typeof PLAN_PRICES)[PlanId],
  refundDelta = 0,
): Promise<{ handled: boolean; duplicate?: boolean }> {

  const now = args.now ?? new Date();
  const rec = await args.deps.getPlanRecord(event.storeId);

  if (event.type === "payment.verified") {
    // Early renewal extends from the later of now and current period /
    // trial end, so paying early never loses paid or trial days.
    const currentEnd = rec.currentPeriodEndsAt ?? trialEndsAt(rec);
    const periodStartsAt = currentEnd && currentEnd > now ? currentEnd : now;
    const periodEndsAt = new Date(periodStartsAt.getTime() + expected.periodDays * 24 * 60 * 60 * 1000);
    await args.deps.applyVerifiedPayment({
      storeId: event.storeId,
      planId: event.planId,
      provider: args.adapter.id,
      providerRef: event.providerRef,
      amountMinor: event.amountMinor,
      currency: event.currency,
      periodStartsAt,
      periodEndsAt,
      planRecord: onPaymentVerified(rec, periodEndsAt),
      altRef: event.altRef,
    });
    await args.deps.audit("payment.verified", event.storeId, { provider: args.adapter.id, planId: event.planId });
  } else if (event.type === "payment.cancelled") {
    // Subscription ended: stays live until period end, then grace->paused.
    await args.deps.savePlanRecord(event.storeId, onCancel(rec), null);
    await args.deps.audit("payment.cancelled", event.storeId, { provider: args.adapter.id, planId: event.planId });
  } else if (event.type === "payment.failed") {
    // planId null: a failed payment never overwrites an active store's plan.
    await args.deps.savePlanRecord(event.storeId, onPaymentFailed(rec), null);
    await args.deps.audit("payment.failed", event.storeId, { provider: args.adapter.id, planId: event.planId });
  } else if (event.type === "payment.refunded") {
    // Refund recorded on the payment + invoice stays as issued; owner
    // decides plan adjustment. Never auto-pause a store from a refund
    // event alone without an owner action. Delta 0 = replayed cumulative
    // total, already recorded.
    if (refundDelta > 0) {
      await args.deps.recordRefund({
        provider: args.adapter.id,
        providerRef: event.providerRef,
        amountMinor: refundDelta,
        refundFull: event.refundFull ?? false,
      });
    }
    await args.deps.audit("payment.refunded", event.storeId, {
      provider: args.adapter.id,
      planId: event.planId,
      refundFull: event.refundFull ?? false,
      amountMinor: refundDelta,
    });
  }

  await args.deps.markWebhookDone(args.adapter.id, event.providerEventId);
  return { handled: true };
}
