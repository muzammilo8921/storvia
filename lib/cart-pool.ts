/** dec28-next39: ek hi stock pool — bundle, us ke components alag se,
 *  aur ek-dafa/subscription lines sab ek hi component stock se aate
 *  hain. Pehle cart API bundle lines ko pool se bahar rakhta tha:
 *  bundle ×2 (component stock 4 pura) + wahi component alag ×4 dono
 *  cart mein pass ho jate, checkout transaction aakhir mein reject
 *  karta — Roman ne pura form bhar liya hota tha.
 *  Server: makeStockPool() har line ki consumption (per-unit × qty)
 *  ek shared remaining se kaat-ta hai. Client: poolUse (bucketed cap,
 *  exact stock sirf jab line-cap ≤5 ho — next27 bucketing) steppers /
 *  add / undo ko wahi pool dikhata hai. Pure module, dono taraf. */
export type PoolUse = {key: string; per: number; cap: number};
export type PoolSpec = {key: string; per: number; stock: number};
type PoolLine = {quantity: number; maxQuantity?: number; poolUse?: PoolUse[]; productId?: string; variantId?: string};

/** Same component do rows mein ho to per jama kar dein. */
export function mergeSpecs(specs: PoolSpec[]): PoolSpec[] {
  const by = new Map<string, PoolSpec>();
  for (const s of specs) {
    if (!s.key || !(s.per > 0)) continue;
    const old = by.get(s.key);
    if (old) old.per += s.per;
    else by.set(s.key, {key: s.key, per: s.per, stock: Math.max(0, Math.floor(s.stock) || 0)});
  }
  return [...by.values()];
}

/** Server-side shared remaining. take() = is line ko kitni qty mil
 *  sakti hai (want se zyada kabhi nahi); 0 = pool khatam. */
export function makeStockPool() {
  const left = new Map<string, number>();
  return {
    take(specs: PoolSpec[], want: number): number {
      const merged = mergeSpecs(specs);
      let qty = Math.max(0, Math.floor(want) || 0);
      for (const s of merged) {
        if (!left.has(s.key)) left.set(s.key, s.stock);
        qty = Math.min(qty, Math.floor(left.get(s.key)! / s.per));
      }
      if (qty > 0) for (const s of merged) left.set(s.key, left.get(s.key)! - s.per * qty);
      return qty;
    },
  };
}

/** Client ko bhejne wala poolUse: cap bucketed — exact component
 *  stock sirf tab jab is line ka cap ≤5 ho (shopper ko "sirf itne
 *  bache" wahi dikhta hai), warna per×99 (stepper 99 par rukta hai,
 *  server clamp asal truth hai). */
export function bucketPoolUse(specs: PoolSpec[]): PoolUse[] {
  return mergeSpecs(specs).map(s => ({
    key: s.key, per: s.per,
    cap: Math.floor(s.stock / s.per) <= 5 ? s.stock : s.per * 99,
  }));
}

/** localStorage se aaya poolUse saaf karein (purani/tampered cart). */
export function cleanPoolUse(raw: unknown): PoolUse[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: PoolUse[] = [];
  for (const u of raw.slice(0, 20)) {
    if (!u || typeof u.key !== 'string' || !u.key || u.key.length > 220) continue;
    const per = Math.floor(Number(u.per)), cap = Math.floor(Number(u.cap));
    if (!(per >= 1 && per <= 99) || !(cap >= 0 && cap <= 99 * 99)) continue;
    out.push({key: u.key, per, cap});
  }
  return out.length ? out : undefined;
}

/** Is line ki asal had: apna maxQuantity aur har pool mein doosri
 *  lines ke baad bacha hua hissa, jo kam ho. */
export function poolCapFor<T extends PoolLine>(items: T[], line: T): number {
  let cap = line.maxQuantity || 99;
  // Stale lines without poolUse (pre-next39 cart, wishlist adder):
  // same product+variant plan lines still share the pool (next38).
  if (line.productId) {
    const other = items.filter(n => n !== line && n.productId === line.productId
      && (n.variantId || '') === (line.variantId || '')).reduce((a, n) => a + n.quantity, 0);
    if (other) cap = Math.min(cap, cap - other);
  }
  for (const u of line.poolUse || []) {
    let other = 0;
    for (const n of items) {
      if (n === line) continue;
      for (const v of n.poolUse || []) if (v.key === u.key) other += v.per * n.quantity;
    }
    cap = Math.min(cap, Math.floor(Math.max(0, u.cap - other) / u.per));
  }
  return Math.max(0, cap);
}

/** Stepper had: mojooda quantity se neeche zabardasti nahi (stale
 *  over-full cart server revalidation par clamp hota hai, notice ke
 *  saath) — lekin + aage nahi badhega. */
export function poolEffMax<T extends PoolLine>(items: T[], line: T): number {
  return Math.max(line.quantity, poolCapFor(items, line));
}

/** Koi doosri line isi pool se kha rahi hai? (Roman wajah ke liye) */
export function poolShared<T extends PoolLine>(items: T[], line: T): boolean {
  const keys = new Set((line.poolUse || []).map(u => u.key));
  if (!keys.size) return false;
  return items.some(n => n !== line && (n.poolUse || []).some(u => keys.has(u.key)));
}

/** Add-time had: cap − same-variant doosri lines, aur cart mein pehle
 *  se maujood bundle lines jo is component ka pool kha rahi hain
 *  (ownKey) / found line ke apne pools. Bundle pehli dafa add ho to
 *  us ke components client ko maloom nahi — server clamp truth hai. */
export function addLimitFor<T extends PoolLine>(
  items: T[], found: T | undefined, cap: number, ownKey: string | null, otherQty: number,
): number {
  let limit = Math.max(0, cap - otherQty);
  const pools = new Map<string, {per: number; cap: number}>();
  for (const u of found?.poolUse || []) pools.set(u.key, {per: u.per, cap: u.cap});
  if (ownKey && !pools.has(ownKey)) {
    const u = items.flatMap(i => i.poolUse || []).find(u => u.key === ownKey);
    if (u) pools.set(ownKey, {per: 1, cap: u.cap});
  }
  for (const [key, pl] of pools) {
    const otherUse = items.filter(i => i !== found)
      .reduce((a, i) => a + (i.poolUse || []).filter(u => u.key === key)
        .reduce((b, u) => b + u.per * i.quantity, 0), 0);
    limit = Math.min(limit, Math.max(0, Math.floor((pl.cap - otherUse) / pl.per)));
  }
  return limit;
}
