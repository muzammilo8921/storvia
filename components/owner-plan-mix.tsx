import styles from './owner-plan-mix.module.css';

export type PlanMixItem = {name: string; price: number; stores: number; active: boolean};

const COLORS = ['#7dd3fc', '#a78bfa', '#f9a8d4', '#6ee7b7', '#fcd34d', '#93c5fd', '#fca5a5'];

/** Light white-glass plan distribution for Owner → Plans: animated share bar,
 *  per-plan store share + MRR contribution, most-popular badge. Server-safe. */
export function OwnerPlanMix({plans, formatMoney, orphanStores = 0}: {plans: PlanMixItem[]; formatMoney: (n: number) => string; orphanStores?: number}) {
  const totalStores = plans.reduce((s, p) => s + p.stores, 0);
  // Deactivating a plan only hides it from the homepage; stores already on it
  // still pay, so MRR counts every plan (matching the KPI cards on the page).
  const mrr = plans.reduce((s, p) => s + p.price * p.stores, 0);
  const top = plans.reduce<PlanMixItem | null>((best, p) => (p.stores > 0 && (!best || p.stores > best.stores) ? p : best), null);
  const pct = (n: number) => (totalStores ? Math.round((n / totalStores) * 100) : 0);

  return (
    <section className={styles.wrap} aria-label="Plan distribution">
      <div className={styles.head}>
        <div>
          <h2>Plan mix</h2>
          <p className={styles.sub}>Where stores sit today, and what each plan contributes.</p>
        </div>
        <p className={styles.sub}>{totalStores} stores{orphanStores > 0 ? ` (+${orphanStores} on unmatched plan names)` : ''} · {formatMoney(mrr)}/mo expected MRR</p>
      </div>

      {totalStores === 0 ? (
        <p className={styles.empty}>{orphanStores > 0 ? 'No stores are on a matching plan yet — reassign the unmatched stores below and their split will appear here.' : 'No stores yet — once stores sign up, their plan split will appear here live.'}</p>
      ) : (
        <>
          <div className={styles.bar} role="img" aria-label={plans.map(p => `${p.name} ${pct(p.stores)}%`).join(', ')}>
            {plans.map((p, i) => p.stores > 0 && (
              <div key={p.name} className={styles.seg} title={`${p.name}: ${p.stores} stores (${pct(p.stores)}%)`}
                style={{width: `${(p.stores / totalStores) * 100}%`, background: COLORS[i % COLORS.length], animationDelay: `${i * 110}ms`, opacity: p.active ? 1 : 0.45}} />
            ))}
          </div>
          <div className={styles.rows}>
            {plans.map((p, i) => (
              <div key={p.name} className={styles.row}>
                {top?.name === p.name && <span className={styles.badge}>MOST POPULAR</span>}
                <span className={styles.dot} style={{background: COLORS[i % COLORS.length]}} />
                <span className={styles.name}>{p.name}</span>
                <div className={styles.meta}>
                  {p.stores} store{p.stores === 1 ? '' : 's'} · {pct(p.stores)}% of stores<br />
                  {p.price === 0 ? 'Free plan' : `${formatMoney(p.price * p.stores)}/mo contribution`}
                  {!p.active && (p.stores > 0 && p.price > 0 ? ' · inactive — still billed' : ' · inactive')}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
