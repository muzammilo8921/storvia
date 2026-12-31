/**
 * Storvia plan state machine — free month, grace, pause, restore.
 *
 * Model (owner decision, 2026-12-23):
 * - Every feature is included on every plan. No feature gates.
 * - Free month: full platform for 30 days from store creation, no card.
 * - After the free month a paid plan is required.
 * - 7-day grace after expiry/failed payment: store keeps selling.
 * - After grace, unpaid: storefront paused, dashboard read-only + export.
 * - Data kept 90 days after pause. Paying restores everything instantly.
 * - A store NEVER pauses while a payment is pending verification.
 *
 * This module is pure (no DB, no imports) so it can be unit-tested and
 * used identically in API routes, middleware, and UI. Server code must
 * call `getPlanAccess` on every request that reads/writes store data —
 * hiding UI is not enforcement.
 */

export type PlanStatus =
  | "trialing" // inside free month
  | "active" // paid and current
  | "past_due" // payment failed / trial ended, inside grace
  | "paused" // grace over, unpaid: storefront paused, read-only dashboard
  | "cancelled"; // cancelled, active until period end, then paused path

export interface PlanRecord {
  status: PlanStatus;
  /** When the free month started (store creation). */
  trialStartedAt: Date | null;
  /** End of current paid period, if any. */
  currentPeriodEndsAt: Date | null;
  /** True while a manual/provider payment awaits verification. */
  paymentPending: boolean;
  /** When paymentPending was set. Pending protection expires after
   *  MAX_PENDING_DAYS so a fake "I've paid" is not free forever. */
  paymentPendingSince: Date | null;
  /** When the store entered paused state, for the 90-day data clock. */
  pausedAt: Date | null;
}

export const TRIAL_DAYS = 30;
export const GRACE_DAYS = 7;
export const DATA_RETENTION_DAYS = 90;
export const MAX_PENDING_DAYS = 7;
export const REMINDER_DAYS_BEFORE = [7, 3, 1] as const;

const DAY_MS = 24 * 60 * 60 * 1000;

// String/Date only (next51): currentPeriodEndsAt:[iso] manufactured a
// paid period (new Date([iso]) parses), true/[] the epoch.
const asDate = (v: unknown): Date | null => {
  if (!v) return null;
  if (!(v instanceof Date) && typeof v !== 'string') return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isFinite(d.getTime()) ? d : null;
};
export function trialEndsAt(rec: PlanRecord): Date | null {
  const start = asDate(rec?.trialStartedAt);
  if (!start) return null;
  return new Date(start.getTime() + TRIAL_DAYS * DAY_MS);
}

/** The moment the store stops being fully live if unpaid. */
export function liveUntil(rec: PlanRecord): Date | null {
  if (rec.status === "trialing") return trialEndsAt(rec);
  if (rec.status === "active" || rec.status === "cancelled" || rec.status === "past_due") {
    // Grace runs from when the paid period (or trial) actually ended,
    // never from "now" — otherwise every check would restart grace.
    // Legacy paid rows with no period end fall back to the trial end
    // (store creation + 30d) so grace is still capped, never infinite.
    return asDate(rec.currentPeriodEndsAt) ?? trialEndsAt(rec);
  }
  return null;
}

export type AccessLevel = "full" | "grace" | "paused";

export interface PlanAccess {
  level: AccessLevel;
  /** Storefront visible and taking orders. */
  storefrontLive: boolean;
  /** Seller can edit products/settings. */
  canEdit: boolean;
  /** Seller can view/export data and fulfil existing orders. */
  canExportAndFulfil: boolean;
  /** Whole days left of trial/paid period (null if not applicable). */
  daysLeft: number | null;
  /** Whole days left of grace (null if not in grace). */
  graceDaysLeft: number | null;
  /** Short, honest, minimal copy for dashboard chip/banner. Null = show nothing. */
  banner: string | null;
  /** True on reminder days (7/3/1 days left) — send email + banner.
   *  Also true every grace day: reminder job MUST dedupe by store+day. */
  reminderDue: boolean;
  /** True when trial/period dates are both missing: backfill failed.
   *  Access fails toward the seller, but audit this as a data error. */
  dataError: boolean;
}

export function getPlanAccess(recIn: PlanRecord, now: Date = new Date()): PlanAccess {
  // Dates may arrive as strings/invalid values from JSON rows; normalise
  // once so no .getTime() below can throw on the storefront path.
  const rec: PlanRecord = { ...recIn,
    trialStartedAt: asDate(recIn?.trialStartedAt),
    currentPeriodEndsAt: asDate(recIn?.currentPeriodEndsAt),
    paymentPendingSince: asDate(recIn?.paymentPendingSince),
    pausedAt: asDate(recIn?.pausedAt) };
  const until = liveUntil(rec);

  // Still inside trial / paid period. past_due here = a renewal attempt
  // failed early; the paid period itself has not ended, so stay full.
  if (rec.status !== "paused" && until && now < until) {
    const daysLeft = daysBetween(now, until);
    if (rec.status === "trialing") {
      return {
        ...full(daysLeft, `Free month: ${daysLeft} ${daysLeft === 1 ? "day" : "days"} left`),
        reminderDue: (REMINDER_DAYS_BEFORE as readonly number[]).includes(daysLeft),
      };
    }
    return full(daysLeft, rec.status === "cancelled"
      ? "Plan ends soon. Renew to keep your store live."
      : rec.status === "past_due"
        /* No update-card door exists (hosted pay 409s "already
           subscribed"), so "Update payment" was a dead end. Say
           what is true + where help is. */
        ? "Payment failed. Your store stays Live until the paid period ends — ask support about paying."
        : null);
  }

  // Trial/period ended or payment failed. Grace clock runs from `until`.
  // No date at all is a data error: grace must NOT restart from "now" on
  // every check (that was infinite grace), so the store is paused until a
  // payment/owner action stamps real dates.
  if (until === null) {
    return {
      level: "paused",
      storefrontLive: false,
      canEdit: false,
      canExportAndFulfil: true,
      daysLeft: 0,
      graceDaysLeft: 0,
      banner: "Store paused. Choose a plan to go live again. Your data is safe.",
      reminderDue: false,
      dataError: true,
    };
  }
  const graceEnd = new Date(until.getTime() + GRACE_DAYS * DAY_MS);

  // Never pause while payment verification is pending — but pending
  // protection is capped twice: MAX_PENDING_DAYS from the claim, and never
  // beyond graceEnd + MAX_PENDING_DAYS. A claim first filed long after
  // grace ended therefore cannot resurrect a paused store, and repeated
  // claims cannot stack protection.
  const pendingProtects =
    rec.paymentPending &&
    rec.paymentPendingSince !== null &&
    // Claim must have been filed while grace was still live; a claim
    // first filed after pause never resurrects the store (owner
    // verification of a real payment is what restores it).
    rec.paymentPendingSince.getTime() < graceEnd.getTime() &&
    now.getTime() <
      Math.min(
        rec.paymentPendingSince.getTime() + MAX_PENDING_DAYS * DAY_MS,
        graceEnd.getTime() + MAX_PENDING_DAYS * DAY_MS,
      );
  // paymentPending with null since is a data error: protection does not
  // apply (fail secure). Backfill must stamp the real claim time, not now.
  // Already paused: grace must not restart from `now` on every check.
  // Only a pending payment temporarily restores selling.
  if (pendingProtects || (rec.status !== "paused" && now < graceEnd)) {
    const graceDaysLeft = Math.max(0, daysBetween(now,
      pendingProtects && rec.paymentPendingSince
        ? new Date(Math.min(
            rec.paymentPendingSince.getTime() + MAX_PENDING_DAYS * DAY_MS,
            graceEnd.getTime() + MAX_PENDING_DAYS * DAY_MS))
        : graceEnd));
    return {
      level: "grace",
      storefrontLive: true,
      canEdit: true,
      canExportAndFulfil: true,
      daysLeft: 0,
      graceDaysLeft,
      banner: pendingProtects
        ? "Payment received. Confirming… your store stays live."
        /* Grace also follows a paid period (cancelled / past_due):
           "Free month ended" told a paying seller their trial had
           just ended. Name what actually ended. */
        : rec.status === "trialing"
          ? "Free month ended. Choose a plan to keep your store live."
          : "Paid period ended. Pay a plan to keep your store live.",
      reminderDue: true,
      dataError: until === null || (rec.paymentPending && rec.paymentPendingSince === null),
    };
  }

  // Grace over, unpaid: paused but never destroyed.
  return {
    level: "paused",
    storefrontLive: false,
    canEdit: false,
    canExportAndFulfil: true,
    daysLeft: 0,
    graceDaysLeft: 0,
    banner: "Store paused. Choose a plan to go live again. Your data is safe.",
    reminderDue: false,
    dataError: until === null || (rec.paymentPending && rec.paymentPendingSince === null),
  };
}

function full(daysLeft: number, banner: string | null): PlanAccess {
  return {
    level: "full",
    storefrontLive: true,
    canEdit: true,
    canExportAndFulfil: true,
    daysLeft,
    graceDaysLeft: null,
    banner,
    reminderDue: false,
    dataError: false,
  };
}

function daysBetween(from: Date, to: Date): number {
  return Math.ceil((to.getTime() - from.getTime()) / DAY_MS);
}

/** Date after which paused-store data may be deleted (with final warning first). */
export function dataDeletionDate(rec: PlanRecord): Date | null {
  if (!rec.pausedAt) return null;
  return new Date(rec.pausedAt.getTime() + DATA_RETENTION_DAYS * DAY_MS);
}

/**
 * Transitions. Call these from verified webhook handlers / owner actions
 * only — never from a browser redirect or client-supplied status.
 */
export function onPaymentVerified(rec: PlanRecord, periodEndsAt: Date): PlanRecord {
  return {
    ...rec,
    status: "active",
    currentPeriodEndsAt: periodEndsAt,
    paymentPending: false,
    paymentPendingSince: null,
    pausedAt: null,
  };
}

export function onPaymentFailed(rec: PlanRecord, now: Date = new Date()): PlanRecord {
  // A failed/expired checkout attempt while trial or paid time remains
  // must not downgrade the store to past_due (or restart any clock): the
  // existing live-until date still governs, then normal grace applies.
  const until = liveUntil(rec);
  if (until && now < until && rec.status !== "paused") {
    return { ...rec, paymentPending: false, paymentPendingSince: null };
  }
  return { ...rec, status: "past_due", paymentPending: false, paymentPendingSince: null };
}

export function onPaymentPending(rec: PlanRecord, now: Date = new Date()): PlanRecord {
  // Keep the original pending start on repeat clicks so the age limit
  // cannot be reset by pressing "I've paid" again.
  return {
    ...rec,
    paymentPending: true,
    paymentPendingSince: rec.paymentPending && rec.paymentPendingSince ? rec.paymentPendingSince : now,
  };
}

/**
 * Call after computing access on any request/job: stamps pausedAt the
 * first time a store enters paused so the 90-day data clock starts.
 * Returns the record to persist, or null if nothing changed.
 */
export function stampPausedIfNeeded(rec: PlanRecord, access: PlanAccess, now: Date = new Date()): PlanRecord | null {
  if (access.level === "paused" && (rec.pausedAt === null || rec.status !== "paused")) {
    return { ...rec, status: "paused", pausedAt: rec.pausedAt ?? now };
  }
  return null;
}

export function onCancel(rec: PlanRecord): PlanRecord {
  // Stays live until currentPeriodEndsAt, then grace -> paused path.
  return { ...rec, status: "cancelled" };
}

/** Build a PlanRecord from a Store row (new trial/billing fields).
 *  Legacy stores (plan "free", no trialStartedAt) fall back to createdAt;
 *  backfill trialStartedAt before enforcing pause on existing stores. */
export function planRecordFromStore(store: {
  plan?: string | null; planStatus?: string | null;
  trialStartedAt?: Date | string | null; currentPeriodEndsAt?: Date | string | null;
  paymentPending?: boolean | null; paymentPendingSince?: Date | string | null;
  pausedAt?: Date | string | null; createdAt?: Date | string | null;
}): PlanRecord {
  const date = (v: Date | string | null | undefined) => asDate(v);
  const known: PlanStatus[] = ["trialing", "active", "past_due", "paused", "cancelled"];
  // " PAUSED " fell through to the plan fallback (growth -> active/full).
  // Normalise trim/case; a present-but-unknown status fails closed
  // (paused), only an absent one keeps the legacy plan fallback.
  const rawStatus = typeof store.planStatus === 'string'
    ? store.planStatus.trim().toLowerCase() : '';
  // dec30-next83: present-but-corrupt planStatus (true/[]/0/{}/blank
  // string) fell through to the plan fallback = active/full. Only an
  // absent/null/'' status keeps the legacy fallback; plan spelling
  // canonicalised too (" Growth " read trialing).
  const statusPresent = store.planStatus !== undefined
    && store.planStatus !== null && store.planStatus !== '';
  const plan = typeof store.plan === 'string' ? store.plan.trim().toLowerCase() : '';
  const status: PlanStatus = known.includes(rawStatus as PlanStatus)
    ? (rawStatus as PlanStatus)
    : statusPresent ? "paused"
    : plan === "growth" || plan === "pro" ? "active" : "trialing";
  return {
    status,
    trialStartedAt: date(store.trialStartedAt) ?? date(store.createdAt),
    currentPeriodEndsAt: date(store.currentPeriodEndsAt),
    // !!'false' granted pending protection + "Payment received" banner.
    paymentPending: store.paymentPending === true,
    paymentPendingSince: date(store.paymentPendingSince),
    pausedAt: date(store.pausedAt),
  };
}
