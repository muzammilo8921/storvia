// Inventory forecasting & reorder intelligence (parity §02 F6/F7/G8, §14 E8).
// Pure, dependency-free: callers join stock with units sold (any window) and
// get sell-through, days-of-cover, safety stock, reorder point, a pack/MOQ
// rounded suggested order quantity, ABC/XYZ class and dead/overstock flags.
// Nothing here reads the DB or gates by plan — every plan gets it.

export type ForecastStatus =
  | 'out_of_stock' | 'reorder_now' | 'watch' | 'healthy'
  | 'overstock' | 'dead_stock' | 'no_demand';

export type ForecastInput = {
  id: string;
  sku?: string;
  title?: string;
  supplier?: string;
  stock: number;                 // available on hand
  incoming?: number;             // on order / in transit, not yet sellable
  reserved?: number;             // committed to unfulfilled orders
  unitsSold: number;             // units sold inside periodDays
  periodDays?: number;           // default 30
  dailySales?: number[];         // oldest → newest; enables EWMA + sigma + XYZ
  price?: number;
  cost?: number;                 // unit cost; falls back to price, labelled
  leadTimeDays?: number;         // supplier lead time, default 7
  reviewPeriodDays?: number;     // days between orders, default 7
  serviceLevel?: number;         // 0.5–0.999, default 0.95
  packSize?: number;             // order in multiples of this
  moq?: number;                  // minimum order quantity
  lastSoldDaysAgo?: number;      // for dead-stock detection
};

export type ForecastRow = {
  id: string; sku: string; title: string; supplier: string;
  stock: number; incoming: number; reserved: number; available: number;
  dailyRate: number; sigmaDaily: number;
  sellThroughPercent: number | null;
  daysOfCover: number | null;          // null = no demand signal
  safetyStock: number; reorderPoint: number; targetStock: number;
  suggestedOrderQty: number;
  status: ForecastStatus;
  stockoutInDays: number | null;
  unitValue: number; valueIsCost: boolean; inventoryValue: number;
  annualizedTurnover: number | null;
  revenue: number;
  abc: 'A' | 'B' | 'C' | null;
  xyz: 'X' | 'Y' | 'Z' | null;
};

const num = (v: unknown, fallback = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Inverse standard-normal CDF (Acklam's approximation), for safety stock. */
export function zForServiceLevel(serviceLevel: number): number {
  const p = clamp(num(serviceLevel, 0.95), 0.5, 0.999);
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2,
    1.383577518672690e2, -3.066479806614716e1, 2.506628277459239e0];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2,
    6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838e0,
    -2.549732539343734e0, 4.374664141464968e0, 2.938163982698783e0];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996e0,
    3.754408661907416e0];
  const plow = 0.02425, phigh = 1 - plow;
  let q: number, r: number;
  if (p < plow) {
    q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > phigh) {
    q = Math.sqrt(-2 * Math.log(1 - p));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  q = p - 0.5; r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
    (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/** Exponentially-weighted daily rate (recent days count more) + std-dev. */
export function demandStats(input: ForecastInput): { dailyRate: number; sigmaDaily: number } {
  const series = (input.dailySales ?? []).map((v) => Math.max(0, num(v))).filter((v) => Number.isFinite(v));
  if (series.length >= 2) {
    const alpha = 0.3;
    let ewma = series[0];
    for (let i = 1; i < series.length; i++) ewma = alpha * series[i] + (1 - alpha) * ewma;
    const mean = series.reduce((s, v) => s + v, 0) / series.length;
    const variance = series.reduce((s, v) => s + (v - mean) ** 2, 0) / series.length;
    // Blend EWMA with plain mean so one spike cannot dominate the reorder.
    return { dailyRate: round2(0.6 * ewma + 0.4 * mean), sigmaDaily: round2(Math.sqrt(variance)) };
  }
  const period = clamp(num(input.periodDays, 30), 1, 3650);
  const rate = Math.max(0, num(input.unitsSold)) / period;
  // No daily series: Poisson assumption sigma ≈ sqrt(rate) is the honest default.
  return { dailyRate: round2(rate), sigmaDaily: round2(Math.sqrt(rate)) };
}

export function analyzeSku(input: ForecastInput): ForecastRow {
  const stock = Math.max(0, Math.floor(num(input.stock)));
  const incoming = Math.max(0, Math.floor(num(input.incoming)));
  const reserved = Math.max(0, Math.floor(num(input.reserved)));
  const available = Math.max(0, stock - reserved);
  const lead = clamp(num(input.leadTimeDays, 7), 0, 365);
  const review = clamp(num(input.reviewPeriodDays, 7), 0, 365);
  const { dailyRate, sigmaDaily } = demandStats(input);
  const sold = Math.max(0, num(input.unitsSold));

  const safetyStock = Math.ceil(zForServiceLevel(input.serviceLevel ?? 0.95) * sigmaDaily * Math.sqrt(Math.max(lead, 0)));
  const reorderPoint = Math.ceil(dailyRate * lead + safetyStock);
  const targetStock = Math.ceil(dailyRate * (lead + review) + safetyStock);
  const position = available + incoming; // inventory position: what will be sellable
  let suggested = Math.max(0, targetStock - position);
  if (suggested > 0) {
    const pack = Math.max(1, Math.floor(num(input.packSize, 1)));
    const moq = Math.max(0, Math.floor(num(input.moq)));
    suggested = Math.max(moq, Math.ceil(suggested / pack) * pack);
  }

  const daysOfCover = dailyRate > 0 ? round2(position / dailyRate) : null;
  const sellThroughPercent = sold + stock > 0 ? round2((sold / (sold + stock)) * 100) : null;
  const lastSold = input.lastSoldDaysAgo === undefined ? null : Math.max(0, num(input.lastSoldDaysAgo));

  let status: ForecastStatus;
  if (available <= 0 && dailyRate > 0) status = 'out_of_stock';
  else if (dailyRate <= 0 && stock > 0 && lastSold !== null && lastSold >= 90) status = 'dead_stock';
  else if (dailyRate <= 0) status = stock > 0 ? 'no_demand' : 'healthy';
  else if (position <= reorderPoint) status = 'reorder_now';
  else if (daysOfCover !== null && daysOfCover > 180) status = 'overstock';
  else if (daysOfCover !== null && daysOfCover <= lead + review) status = 'watch';
  else status = 'healthy';
  if (status !== 'out_of_stock' && status !== 'reorder_now') suggested = status === 'watch' ? suggested : 0;

  const hasCost = input.cost !== undefined && Number.isFinite(Number(input.cost)) && Number(input.cost) >= 0;
  const unitValue = hasCost ? num(input.cost) : Math.max(0, num(input.price));

  return {
    id: String(input.id), sku: String(input.sku ?? ''), title: String(input.title ?? ''),
    supplier: String(input.supplier ?? ''),
    stock, incoming, reserved, available, dailyRate, sigmaDaily,
    sellThroughPercent, daysOfCover, safetyStock, reorderPoint, targetStock,
    suggestedOrderQty: suggested, status,
    stockoutInDays: dailyRate > 0 ? round2(available / dailyRate) : null,
    unitValue, valueIsCost: hasCost, inventoryValue: round2(unitValue * stock),
    annualizedTurnover: stock > 0 && dailyRate > 0 ? round2((dailyRate * 365) / stock) : null,
    revenue: round2(sold * Math.max(0, num(input.price))),
    abc: null, xyz: xyzClass(input),
  };
}

/** XYZ by coefficient of variation of daily demand: X steady, Z erratic. */
export function xyzClass(input: ForecastInput): 'X' | 'Y' | 'Z' | null {
  const series = (input.dailySales ?? []).map((v) => Math.max(0, num(v)));
  if (series.length < 7) return null; // too little history to claim a class
  const mean = series.reduce((s, v) => s + v, 0) / series.length;
  if (mean <= 0) return 'Z';
  const sigma = Math.sqrt(series.reduce((s, v) => s + (v - mean) ** 2, 0) / series.length);
  const cv = sigma / mean;
  return cv < 0.5 ? 'X' : cv < 1 ? 'Y' : 'Z';
}

/** Full catalogue pass: per-SKU rows with ABC (revenue share 80/95) applied. */
export function forecastCatalogue(inputs: ForecastInput[]): ForecastRow[] {
  const rows = inputs.map(analyzeSku);
  const totalRevenue = rows.reduce((s, r) => s + r.revenue, 0);
  if (totalRevenue > 0) {
    let cumulative = 0;
    for (const row of [...rows].sort((a, b) => b.revenue - a.revenue)) {
      // Classify by share *before* this row, so the SKU that crosses the
      // 80% line is still an A (standard ABC practice), not demoted to B.
      const shareBefore = cumulative / totalRevenue;
      cumulative += row.revenue;
      row.abc = row.revenue <= 0 ? 'C' : shareBefore < 0.8 ? 'A' : shareBefore < 0.95 ? 'B' : 'C';
    }
  } else {
    for (const row of rows) row.abc = 'C';
  }
  return rows;
}

const URGENCY: Record<ForecastStatus, number> = {
  out_of_stock: 0, reorder_now: 1, watch: 2, dead_stock: 3,
  overstock: 4, no_demand: 5, healthy: 6,
};

/** Rows that need an order, most urgent first (draft-PO source, §02 F6). */
export function reorderList(rows: ForecastRow[]): ForecastRow[] {
  return rows
    .filter((r) => r.suggestedOrderQty > 0)
    .sort((a, b) => URGENCY[a.status] - URGENCY[b.status]
      || (a.stockoutInDays ?? Infinity) - (b.stockoutInDays ?? Infinity)
      || b.revenue - a.revenue);
}

/** Group a reorder list into one draft purchase order per supplier. */
export function draftPurchaseOrders(rows: ForecastRow[]): {
  supplier: string; lines: { id: string; sku: string; title: string; qty: number; unitCost: number | null; lineCost: number | null }[];
  units: number; estimatedCost: number | null;
}[] {
  const bySupplier = new Map<string, ForecastRow[]>();
  for (const row of reorderList(rows)) {
    const key = row.supplier.trim() || 'Unassigned supplier';
    bySupplier.set(key, [...(bySupplier.get(key) ?? []), row]);
  }
  return [...bySupplier.entries()].map(([supplier, lines]) => {
    const priced = lines.every((r) => r.valueIsCost);
    return {
      supplier,
      lines: lines.map((r) => ({
        id: r.id, sku: r.sku, title: r.title, qty: r.suggestedOrderQty,
        unitCost: r.valueIsCost ? r.unitValue : null,
        lineCost: r.valueIsCost ? round2(r.unitValue * r.suggestedOrderQty) : null,
      })),
      units: lines.reduce((s, r) => s + r.suggestedOrderQty, 0),
      estimatedCost: priced ? round2(lines.reduce((s, r) => s + r.unitValue * r.suggestedOrderQty, 0)) : null,
    };
  }).sort((a, b) => b.units - a.units);
}

export function forecastSummary(rows: ForecastRow[]) {
  const count = (s: ForecastStatus) => rows.filter((r) => r.status === s).length;
  return {
    skus: rows.length,
    outOfStock: count('out_of_stock'), reorderNow: count('reorder_now'),
    watch: count('watch'), healthy: count('healthy'),
    overstock: count('overstock'), deadStock: count('dead_stock'),
    inventoryValue: round2(rows.reduce((s, r) => s + r.inventoryValue, 0)),
    deadStockValue: round2(rows.filter((r) => r.status === 'dead_stock' || r.status === 'no_demand')
      .reduce((s, r) => s + r.inventoryValue, 0)),
    reorderUnits: reorderList(rows).reduce((s, r) => s + r.suggestedOrderQty, 0),
    abc: {
      A: rows.filter((r) => r.abc === 'A').length,
      B: rows.filter((r) => r.abc === 'B').length,
      C: rows.filter((r) => r.abc === 'C').length,
    },
  };
}
