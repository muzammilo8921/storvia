/**
 * Storvia plan catalogue — THE single source of truth for sellable plans.
 *
 * Homepage cards, seller billing, owner plan assignment, DB Plan seed rows
 * and the amount actually charged must all derive from this file. A Plan
 * row in the database is only a mirror (id/features display); editing its
 * price there must never change what a seller is shown or charged, and a
 * plan that is not listed here cannot be sold or assigned.
 *
 * Pure module (no DB, no imports) so client and server can both use it.
 */
export type PlanId = "growth" | "pro";

export interface PlanCatalogueEntry {
  id: PlanId;
  label: string;
  /** Server-owned price. Never accept amount/currency from the client. */
  amountMinor: number;
  currency: string;
  periodDays: number;
  features: string;
}

export const PLAN_CATALOGUE: Record<PlanId, PlanCatalogueEntry> = {
  growth: {
    id: "growth",
    label: "Growth",
    amountMinor: 149900, // Rs 1,499
    currency: "PKR",
    periodDays: 30,
    features: "Everything included. For growing stores.",
  },
  pro: {
    id: "pro",
    label: "Pro",
    amountMinor: 349900, // Rs 3,499
    currency: "PKR",
    periodDays: 30,
    features: "Everything included.",
  },
};

export const PLAN_IDS = Object.keys(PLAN_CATALOGUE) as PlanId[];

export const isPlanId = (v: unknown): v is PlanId =>
  typeof v === "string" && Object.prototype.hasOwnProperty.call(PLAN_CATALOGUE, v);

/** Price map shape billing code has always used, derived — never re-typed. */
export const PLAN_PRICES: Record<PlanId, { amountMinor: number; currency: string; periodDays: number }> =
  Object.fromEntries(
    PLAN_IDS.map((id) => {
      const p = PLAN_CATALOGUE[id];
      return [id, { amountMinor: p.amountMinor, currency: p.currency, periodDays: p.periodDays }];
    }),
  ) as Record<PlanId, { amountMinor: number; currency: string; periodDays: number }>;

/** DB Plan seed/mirror rows, derived from the catalogue. */
export const cataloguePlanRows = () =>
  PLAN_IDS.map((id) => {
    const p = PLAN_CATALOGUE[id];
    return {
      name: p.id,
      price: p.amountMinor / 100,
      productLimit: 0, // 0 = unlimited, never gated (everything included)
      features: p.features,
    };
  });
