const fmt=(n:number,currency:string)=>/^(rs|pkr)$/i.test(String(currency||'').trim())?`Rs ${Math.round(Number(n||0)).toLocaleString()}`:`${currency} ${Number(n||0).toLocaleString(undefined,{maximumFractionDigits:2})}`;
import styles from './product-glass-panel.module.css';

/**
 * Product page glass panel (improve100 r1-035).
 * Light white glass only. Server component, no client JS.
 * Shows live stock state, real savings vs compare-at price, and
 * checkout trust chips — none of which the product page surfaced before
 * (stock was only implicit in the buy button, discount % was never shown).
 * Honesty (r2-102): payment chips render ONLY for methods the store
 * actually enabled (codEnabled / bankTransferEnabled from store settings);
 * unknown = no claim. No "secure checkout"/support promises the platform
 * cannot back — checkout takes no card details, and that is all we say.
 */
export function ProductGlassPanel({stock,price,compareAt,currency='Rs',codEnabled,bankTransferEnabled,availabilityLabel}:{
  stock:number; price:number; compareAt?:number|null; currency?:string;
  codEnabled?:boolean; bankTransferEnabled?:boolean; availabilityLabel?:string;
}){
  const out=stock<=0;
  const save=compareAt&&compareAt>price?compareAt-price:0;
  const pct=save?Math.round((save/compareAt!)*100):0;
  const state=out?'out':'in';
  // Availability only — exact stock counts are seller-private.
  const label=out?'Stock khatam hai (sold out)':(availabilityLabel||'Stock mein hai');
  return (
    <section className={styles.panel} aria-label="Availability and checkout information">
      <div className={`${styles.stock} ${styles[state]}`} role="status">
        <span className={styles.dot} aria-hidden="true"/>
        <span>{label}</span>
        {pct>0&&<span className={styles.save}>Bachat {pct}% · {fmt(save,currency)} kam</span>}
      </div>
      <ul className={styles.chips}>
        {codEnabled&&<li>Cash on delivery — paisay parcel milne par</li>}
        {bankTransferEnabled&&<li>Bank transfer bhi chalega</li>}
      </ul>
    </section>
  );
}
