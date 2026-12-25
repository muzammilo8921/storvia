// Packages, cartonization & delivery promise (parity §04 #44 packages,
// §10 shipping). Pure, dependency-free: saved box sizes in, parcels with
// real 3D placements + billable (dimensional) weight out, plus a business-
// day delivery-date promise. Callers persist boxes wherever they already
// keep settings; this module owns only the maths, so no plan gating.

export type PackageBox = {
  id: string; name: string;
  lengthCm: number; widthCm: number; heightCm: number;
  emptyWeightKg?: number; maxWeightKg?: number; isDefault?: boolean;
};

export type PackItem = {
  id?: string; title?: string;
  lengthCm: number; widthCm: number; heightCm: number;
  weightKg: number; quantity?: number;
};

export type Placement = {
  itemId: string; title: string;
  x: number; y: number; z: number;
  lengthCm: number; widthCm: number; heightCm: number; weightKg: number;
};

export type Parcel = {
  box: PackageBox; placements: Placement[];
  itemsWeightKg: number; actualWeightKg: number;
  dimensionalWeightKg: number; billableWeightKg: number;
  volumeUtilizationPercent: number;
};

const num = (v: unknown, fallback = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const round2 = (n: number) => Math.round(n * 100) / 100;
const EPS = 1e-6;

export const boxVolumeCm3 = (b: { lengthCm: number; widthCm: number; heightCm: number }) =>
  Math.max(0, num(b.lengthCm)) * Math.max(0, num(b.widthCm)) * Math.max(0, num(b.heightCm));

/** Carrier dimensional weight. Divisor 5000 = most couriers, 4000/6000 others. */
export function dimensionalWeightKg(
  dims: { lengthCm: number; widthCm: number; heightCm: number }, divisor = 5000,
): number {
  const d = divisor > 0 ? divisor : 5000;
  return round2(boxVolumeCm3(dims) / d);
}

export function billableWeightKg(actualKg: number, dims: PackageBox, divisor = 5000): number {
  return round2(Math.max(Math.max(0, num(actualKg)), dimensionalWeightKg(dims, divisor)));
}

/** All 6 axis-aligned rotations of a cuboid, deduplicated. */
export function rotations(l: number, w: number, h: number): [number, number, number][] {
  const all: [number, number, number][] = [
    [l, w, h], [l, h, w], [w, l, h], [w, h, l], [h, l, w], [h, w, l],
  ];
  const seen = new Set<string>();
  return all.filter((r) => {
    const key = r.join('x');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function fitsInBox(item: PackItem, box: PackageBox): boolean {
  return rotations(num(item.lengthCm), num(item.widthCm), num(item.heightCm))
    .some(([l, w, h]) => l <= box.lengthCm + EPS && w <= box.widthCm + EPS && h <= box.heightCm + EPS);
}

type Unit = Required<Pick<PackItem, 'lengthCm' | 'widthCm' | 'heightCm' | 'weightKg'>> & { id: string; title: string; seq: number };

function expand(items: PackItem[], cap = 500): Unit[] {
  const units: Unit[] = [];
  for (const [i, item] of items.entries()) {
    const qty = Math.min(500, Math.max(0, Math.floor(num(item.quantity, 1))));
    for (let q = 0; q < qty && units.length < cap; q++) {
      units.push({
        seq: units.length,
        id: String(item.id ?? `item-${i + 1}`), title: String(item.title ?? ''),
        lengthCm: Math.max(0, num(item.lengthCm)), widthCm: Math.max(0, num(item.widthCm)),
        heightCm: Math.max(0, num(item.heightCm)), weightKg: Math.max(0, num(item.weightKg)),
      });
    }
  }
  // Largest first: the classic first-fit-decreasing order packs far tighter.
  return units.sort((a, b) => boxVolumeCm3(b) - boxVolumeCm3(a));
}

const overlaps = (a: Placement, x: number, y: number, z: number, l: number, w: number, h: number) =>
  x < a.x + a.lengthCm - EPS && x + l > a.x + EPS &&
  y < a.y + a.widthCm - EPS && y + w > a.y + EPS &&
  z < a.z + a.heightCm - EPS && z + h > a.z + EPS;

/** Every legal placement of one unit given what is already in the box. */
function candidatePlacements(box: PackageBox, placements: Placement[], unit: Unit): Placement[] {
  const points: [number, number, number][] = [[0, 0, 0]];
  for (const p of placements) {
    points.push([p.x + p.lengthCm, p.y, p.z], [p.x, p.y + p.widthCm, p.z], [p.x, p.y, p.z + p.heightCm]);
  }
  points.sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0]);
  const rots = rotations(unit.lengthCm, unit.widthCm, unit.heightCm)
    .sort((a, b) => a[2] - b[2] || b[0] * b[1] - a[0] * a[1]); // flattest first
  const out: Placement[] = [];
  const seen = new Set<string>();
  for (const [x, y, z] of points) {
    for (const [l, w, h] of rots) {
      if (x + l > box.lengthCm + EPS || y + w > box.widthCm + EPS || z + h > box.heightCm + EPS) continue;
      if (placements.some((p) => overlaps(p, x, y, z, l, w, h))) continue;
      const key = `${x},${y},${z},${l},${w},${h}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        itemId: unit.id, title: unit.title, x: round2(x), y: round2(y), z: round2(z),
        lengthCm: l, widthCm: w, heightCm: h, weightKg: unit.weightKg,
      });
    }
  }
  return out;
}

/**
 * Fill one box from `units` (largest first). Greedy alone can strand units
 * (a flat first placement blocks the second), so this backtracks over
 * placement choices within a node budget and keeps the fullest result.
 * Returns indices into `units` that were placed.
 */
function packIntoBox(box: PackageBox, units: Unit[]): { placements: Placement[]; placed: number[]; weightKg: number } {
  let best: Placement[] = [];
  let bestPlaced: number[] = [];
  let nodes = 0;
  const budget = 4000;
  const weightOf = (placed: number[]) => placed.reduce((s, i) => s + units[i].weightKg, 0);
  const dfs = (idx: number, placements: Placement[], placed: number[]) => {
    if (placed.length > bestPlaced.length
      || (placed.length === bestPlaced.length && weightOf(placed) > weightOf(bestPlaced))) {
      best = [...placements]; bestPlaced = [...placed];
    }
    if (idx >= units.length || nodes++ > budget) return;
    // Upper bound cannot beat best: prune.
    if (placed.length + (units.length - idx) <= bestPlaced.length) return;
    const unit = units[idx];
    const fitsWeight = !box.maxWeightKg
      || weightOf(placed) + unit.weightKg + num(box.emptyWeightKg) <= box.maxWeightKg + EPS;
    if (fitsWeight) {
      for (const placement of candidatePlacements(box, placements, unit).slice(0, 12)) {
        placements.push(placement); placed.push(idx);
        dfs(idx + 1, placements, placed);
        placements.pop(); placed.pop();
        if (nodes > budget) return;
      }
    }
    dfs(idx + 1, placements, placed); // skip this unit, try smaller ones
  };
  dfs(0, [], []);
  return { placements: best, placed: bestPlaced, weightKg: weightOf(bestPlaced) };
}

export type PackResult = {
  parcels: Parcel[];
  unpackable: { id: string; title: string; reason: string }[];
  totalBillableWeightKg: number; totalActualWeightKg: number;
};

/**
 * Pack an order into saved boxes, choosing the best-filled box per parcel
 * (backtracking placement, largest units first).
 * Items fitting no box are reported, never silently dropped.
 */
export function packOrder(items: PackItem[], boxes: PackageBox[], opts: { divisor?: number } = {}): PackResult {
  const usable = boxes
    .filter((b) => b.lengthCm > 0 && b.widthCm > 0 && b.heightCm > 0)
    .sort((a, b) => boxVolumeCm3(a) - boxVolumeCm3(b));
  const unpackableRaw: (PackResult['unpackable'][number] & { seq: number })[] = [];
  let remaining: Unit[] = [];
  for (const unit of expand(items)) {
    if (unit.lengthCm <= 0 || unit.widthCm <= 0 || unit.heightCm <= 0) {
      unpackableRaw.push({ seq: unit.seq, id: unit.id, title: unit.title, reason: 'Missing dimensions' });
    } else remaining.push(unit);
  }
  const open: { box: PackageBox; placements: Placement[]; weightKg: number }[] = [];

  while (remaining.length) {
    const first = remaining[0];
    const candidates = usable.filter((b) => fitsInBox(first, b)
      && (!b.maxWeightKg || first.weightKg + num(b.emptyWeightKg) <= b.maxWeightKg + EPS));
    if (!candidates.length) {
      unpackableRaw.push({ seq: first.seq, id: first.id, title: first.title, reason: usable.length ? 'Fits no saved package' : 'No packages saved' });
      remaining = remaining.slice(1);
      continue;
    }
    // Choose the box with the best fill (packed volume / box volume);
    // ties go to the smaller box. The largest unit must be in the parcel.
    let chosen: { box: PackageBox; placements: Placement[]; placed: number[]; weightKg: number; fill: number } | null = null;
    for (const box of candidates) {
      const result = packIntoBox(box, remaining);
      if (!result.placed.includes(0)) continue;
      const packedVolume = result.placed.reduce((s, i) => s + boxVolumeCm3(remaining[i]), 0);
      const fill = packedVolume / boxVolumeCm3(box);
      if (!chosen || fill > chosen.fill + EPS) chosen = { box, ...result, fill };
      if (fill >= 0.999) break;
    }
    if (!chosen) { // defensive: candidates fit individually, so unreachable
      unpackableRaw.push({ seq: first.seq, id: first.id, title: first.title, reason: 'Fits no saved package' });
      remaining = remaining.slice(1);
      continue;
    }
    open.push({ box: chosen.box, placements: chosen.placements, weightKg: chosen.weightKg });
    const placedSet = new Set(chosen.placed);
    remaining = remaining.filter((_, i) => !placedSet.has(i));
  }

  const parcels: Parcel[] = open.map(({ box, placements, weightKg }) => {
    const actual = round2(weightKg + num(box.emptyWeightKg));
    const used = placements.reduce((s, p) => s + p.lengthCm * p.widthCm * p.heightCm, 0);
    return {
      box, placements,
      itemsWeightKg: round2(weightKg), actualWeightKg: actual,
      dimensionalWeightKg: dimensionalWeightKg(box, opts.divisor),
      billableWeightKg: billableWeightKg(actual, box, opts.divisor),
      volumeUtilizationPercent: boxVolumeCm3(box) > 0 ? round2((used / boxVolumeCm3(box)) * 100) : 0,
    };
  });
  const unpackable = unpackableRaw.sort((a, b) => a.seq - b.seq)
    .map(({ id, title, reason }) => ({ id, title, reason }));
  return {
    parcels, unpackable,
    totalBillableWeightKg: round2(parcels.reduce((s, p) => s + p.billableWeightKg, 0)),
    totalActualWeightKg: round2(parcels.reduce((s, p) => s + p.actualWeightKg, 0)),
  };
}

/** Sensible starter packages (seller edits/deletes; never forced). */
export const STARTER_PACKAGES: PackageBox[] = [
  { id: 'small', name: 'Small box', lengthCm: 25, widthCm: 20, heightCm: 10, emptyWeightKg: 0.15, isDefault: true },
  { id: 'medium', name: 'Medium box', lengthCm: 40, widthCm: 30, heightCm: 20, emptyWeightKg: 0.3 },
  { id: 'large', name: 'Large box', lengthCm: 60, widthCm: 45, heightCm: 40, emptyWeightKg: 0.6 },
  { id: 'mailer', name: 'Mailer bag', lengthCm: 35, widthCm: 25, heightCm: 5, emptyWeightKg: 0.05 },
];

export function validatePackages(input: unknown): { ok: true; packages: PackageBox[] } | { ok: false; error: string } {
  if (!Array.isArray(input)) return { ok: false, error: 'Packages must be a list.' };
  if (input.length > 50) return { ok: false, error: 'At most 50 packages.' };
  const packages: PackageBox[] = [];
  const names = new Set<string>();
  for (const [i, raw] of input.entries()) {
    const r = (raw ?? {}) as Record<string, unknown>;
    const name = String(r.name ?? '').trim().slice(0, 60);
    if (!name) return { ok: false, error: `Package ${i + 1} needs a name.` };
    if (names.has(name.toLowerCase())) return { ok: false, error: `Duplicate package name "${name}".` };
    names.add(name.toLowerCase());
    const dims = [num(r.lengthCm), num(r.widthCm), num(r.heightCm)];
    if (dims.some((d) => d <= 0 || d > 1000)) return { ok: false, error: `"${name}" dimensions must be 0–1000 cm.` };
    const empty = num(r.emptyWeightKg); const max = num(r.maxWeightKg);
    if (empty < 0 || empty > 1000 || max < 0 || max > 10000) return { ok: false, error: `"${name}" weight is out of range.` };
    packages.push({
      id: String(r.id ?? `pkg-${i + 1}`).slice(0, 64), name,
      lengthCm: dims[0], widthCm: dims[1], heightCm: dims[2],
      emptyWeightKg: empty, ...(max > 0 ? { maxWeightKg: max } : {}),
      ...(r.isDefault ? { isDefault: true } : {}),
    });
  }
  if (packages.filter((p) => p.isDefault).length > 1) return { ok: false, error: 'Only one default package.' };
  return { ok: true, packages };
}

// ---- Delivery promise ------------------------------------------------------

export type DeliveryPromiseInput = {
  orderedAt: string | Date;
  cutoffHour?: number;              // local hour after which processing starts next business day (default 16)
  processingBusinessDays?: number;  // default 1
  transitMinBusinessDays: number;
  transitMaxBusinessDays: number;
  holidays?: string[];              // ISO dates yyyy-mm-dd
  weekendDays?: number[];           // 0=Sun … 6=Sat, default [0] (many PK couriers work Sat)
};

const isoDate = (d: Date) => d.toISOString().slice(0, 10);

function addBusinessDays(start: Date, days: number, weekend: Set<number>, holidays: Set<string>): Date {
  const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()));
  let remaining = Math.max(0, Math.floor(days));
  while (remaining > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (!weekend.has(d.getUTCDay()) && !holidays.has(isoDate(d))) remaining--;
  }
  return d;
}

/** Ship date + earliest/latest delivery dates, honouring cutoff/weekend/holidays. */
export function deliveryPromise(input: DeliveryPromiseInput): {
  shipDate: string; earliestDate: string; latestDate: string; label: string;
} {
  const ordered = input.orderedAt instanceof Date ? input.orderedAt : new Date(input.orderedAt);
  const valid = Number.isFinite(ordered.getTime()) ? ordered : new Date();
  const weekend = new Set(input.weekendDays ?? [0]);
  const holidays = new Set(input.holidays ?? []);
  const cutoff = Math.min(23, Math.max(0, Math.floor(num(input.cutoffHour, 16))));
  const processing = Math.max(0, Math.floor(num(input.processingBusinessDays, 1)));
  const transitMin = Math.max(0, Math.floor(num(input.transitMinBusinessDays)));
  const transitMax = Math.max(transitMin, Math.floor(num(input.transitMaxBusinessDays, transitMin)));

  // Orders after cutoff, or on a non-business day, start processing next business day.
  let start = new Date(Date.UTC(valid.getUTCFullYear(), valid.getUTCMonth(), valid.getUTCDate()));
  if (valid.getUTCHours() >= cutoff || weekend.has(start.getUTCDay()) || holidays.has(isoDate(start))) {
    start = addBusinessDays(start, 1, weekend, holidays);
  }
  const ship = processing === 0 ? start : addBusinessDays(start, processing, weekend, holidays);
  const earliest = addBusinessDays(ship, transitMin, weekend, holidays);
  const latest = addBusinessDays(ship, transitMax, weekend, holidays);
  const fmt = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return {
    shipDate: isoDate(ship), earliestDate: isoDate(earliest), latestDate: isoDate(latest),
    label: isoDate(earliest) === isoDate(latest) ? fmt(earliest) : `${fmt(earliest)} – ${fmt(latest)}`,
  };
}
