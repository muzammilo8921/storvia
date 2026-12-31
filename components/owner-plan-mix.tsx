import styles from './owner-plan-mix.module.css';

export type PlanMixItem = {name: string; price: number | null; stores: number; active: boolean};

const COLORS = ['#7dd3fc', '#a78bfa', '#f9a8d4', '#6ee7b7', '#fcd34d', '#93c5fd', '#fca5a5'];

/** Light white-glass plan distribution for Owner → Plans: animated share bar,
 *  per-plan store share + MRR contribution, most-popular badge. Server-safe. */
export function OwnerPlanMix({plans: plansRaw, formatMoney, orphanStores: orphanRaw = 0}: {plans: PlanMixItem[]; formatMoney: (n: number) => string; orphanStores?: number}) {
  /* Unknown price (null/Infinity) arrived as 0 and read "Free plan"
     for Pro (next50 residual, next51 probe); corrupt rows/counts
     printed raw. Normalise: text name (first per name), whole
     stores, finite price or null = unknown, real active flag. */
  const txt=(v:any,fb='')=>typeof v==='string'?v
    :typeof v==='number'&&Number.isFinite(v)?String(v):fb;
  /* Corrupt counts/prices printed "1e+21 stores / Rs Infinity/mo"
     as fact (next59 probe) — implausible values are unknown. */
  const count=(v:any)=>typeof v!=='boolean'&&v!=null&&v!==''&&Number.isFinite(Number(v))
    ?Math.min(10000000,Math.max(0,Math.round(Number(v)))):0;
  const seen=new Set<string>();
  const plans=(Array.isArray(plansRaw)?plansRaw:[])
    .filter((p:any)=>p&&typeof p==='object'&&txt(p.name).trim()
      &&!seen.has(txt(p.name).trim().toLowerCase())
      &&!!seen.add(txt(p.name).trim().toLowerCase()))
    .map((p:any)=>({name:txt(p.name).trim().slice(0,80),
      price:typeof p.price!=='boolean'&&p.price!=null&&p.price!==''&&Number.isFinite(Number(p.price))&&Number(p.price)>=0&&Number(p.price)<=10000000?Number(p.price):null,
      stores:count(p.stores),
      active:p.active===true||p.active===1||(typeof p.active==='string'&&['true','1'].includes(p.active.trim().toLowerCase()))}));
  const orphanStores=count(orphanRaw);
  /* 20 capped rows summed to "200000002 stores" in the mix head
     while the KPI above capped at 10,000,000 (next74 probe). */
  const totalStores = Math.min(10000000, plans.reduce((s, p) => s + p.stores, 0));
  // Deactivating a plan only hides it from the homepage; stores already on it
  // still pay, so MRR counts every plan (matching the KPI cards on the page).
  const mrr = plans.reduce((s, p) => s + (p.price ?? 0) * p.stores, 0);
  /* A plan with stores but unknown price silently counted as Rs 0,
     so "Rs 4,497/mo expected MRR" read as the whole truth while
     Pro's 2 stores contributed nothing (next59 probe). */
  /* Product of capped price x capped stores read Rs 100 trillion
     MRR as fact (next73 probe, plans-view twin). */
  const mrrUnknown = plans.some(p => p.stores > 0 && p.price == null)
    || !Number.isFinite(mrr) || mrr > 10000000000;
  const top = plans.reduce<PlanMixItem | null>((best, p) => (p.stores > 0 && (!best || p.stores > best.stores) ? p : best), null);
  // Shares divide by the real sum, not the capped display total:
  // 30 capped plans each read "100% of stores" with 100%-wide bar
  // segments stacked past the bar (next83 probe).
  const shareTotal = plans.reduce((s, p) => s + p.stores, 0);
  const pct = (n: number) => (shareTotal ? Math.round((n / shareTotal) * 100) : 0);
  // A long plan list rendered as an unbounded row wall; totals/MRR
  // still count every plan, rows show the first 20 + a remainder.
  const shownPlans = plans.slice(0, 20);
  const restStores = plans.slice(20).reduce((s, p) => s + p.stores, 0);

  return (
    <section className={styles.wrap} aria-label="Plan distribution">
      <div className={styles.head}>
        <div>
          <h2>Plan mix</h2>
          <p className={styles.sub}>Where stores sit today, and what each plan contributes.</p>
        </div>
        <p className={styles.sub}>{totalStores} stores{orphanStores > 0 ? ` (+${orphanStores} on unmatched plan names)` : ''} · {mrrUnknown ? 'MRR unknown — plan data could not be loaded' : `${formatMoney(mrr)}/mo expected MRR`}</p>
      </div>

      {totalStores === 0 ? (
        <p className={styles.empty}>{orphanStores > 0 ? 'No stores are on a matching plan yet — reassign the unmatched stores below and their split will appear here.' : 'No stores yet — once stores sign up, their plan split will appear here live.'}</p>
      ) : (
        <>
          <div className={styles.bar} role="img" aria-label={shownPlans.map(p => `${p.name} ${pct(p.stores)}%`).join(', ') + (restStores > 0 ? `, other plans ${pct(restStores)}%` : '')}>
            {shownPlans.map((p, i) => p.stores > 0 && (
              <div key={p.name} className={styles.seg} title={`${p.name}: ${p.stores} stores (${pct(p.stores)}%)`}
                style={{width: `${shareTotal ? (p.stores / shareTotal) * 100 : 0}%`, background: COLORS[i % COLORS.length], animationDelay: `${i * 110}ms`, opacity: p.active ? 1 : 0.45}} />
            ))}
            {restStores > 0 && (
              <div className={styles.seg} title={`Other plans: ${restStores} stores (${pct(restStores)}%)`}
                style={{width: `${shareTotal ? (restStores / shareTotal) * 100 : 0}%`, background: '#cbd5e1'}} />
            )}
          </div>
          <div className={styles.rows}>
            {shownPlans.map((p, i) => (
              <div key={p.name} className={styles.row}>
                {top?.name === p.name && <span className={styles.badge}>MOST POPULAR</span>}
                <span className={styles.dot} style={{background: COLORS[i % COLORS.length]}} />
                <span className={styles.name}>{p.name}</span>
                <div className={styles.meta}>
                  {p.stores} store{p.stores === 1 ? '' : 's'} · {pct(p.stores)}% of stores<br />
                  {p.price == null ? 'Price unknown' : p.price === 0 ? 'Free plan' : p.price * p.stores > 10000000000 ? 'Contribution unknown' : `${formatMoney(p.price * p.stores)}/mo contribution`}
                  {!p.active && (p.stores > 0 && (p.price ?? 0) > 0 ? ' · inactive — still billed' : ' · inactive')}
                </div>
              </div>
            ))}
            {plans.length > shownPlans.length && (
              <p className={styles.sub}>+{plans.length - shownPlans.length} more plans · {restStores} stores — counted in the totals above.</p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
