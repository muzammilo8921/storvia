import {currencyExponent} from '@/lib/markets'; // dec29-next56 JPY/KWD exponent
const fmt=(n:number,currency:string)=>/^(rs|pkr)$/i.test(String(currency||'').trim())?`Rs ${Math.round(Number(n||0)).toLocaleString('en-PK')}`:`${currency} ${Number(n||0).toLocaleString('en-PK',{maximumFractionDigits:currencyExponent(currency)})}`; // dec30-next104: phone language qeemat/tareekh ke digits badal deti thi (Rs 120.000 / Arabic digits), receipt se mismatch + hydration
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
export function ProductGlassPanel({stock,price,compareAt,currency:rawCurrency='Rs',codEnabled,bankTransferEnabled,availabilityLabel:rawLabel}:{
  stock:number; price:number; compareAt?:number|null; currency?:string;
  codEnabled?:boolean; bankTransferEnabled?:boolean; availabilityLabel?:string;
}){
  const currency=typeof rawCurrency==='string'&&rawCurrency.trim()?rawCurrency.trim():'Rs'; // dec30-next81
  const availabilityLabel=typeof rawLabel==='string'&&rawLabel.trim()?rawLabel.trim():undefined;
  const out=!(typeof stock==='number'&&stock>0);
  const sanePrice=typeof price==='number'&&Number.isFinite(price)&&price>=0?price:null;
  const saneCompare=typeof compareAt==='number'&&Number.isFinite(compareAt)&&compareAt>0?compareAt:null;
  const save=!out&&sanePrice!==null&&saneCompare&&saneCompare>sanePrice?saneCompare-sanePrice:0; // dec29-next77: negative qeemat par Bachat 150%, NaN/object par Rs NaN
  const pct=save&&saneCompare?Math.min(100,Math.round((save/saneCompare)*100)):0;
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
        {codEnabled===true&&<li>Cash on delivery — paisay parcel milne par</li>}
        {bankTransferEnabled===true&&<li>Bank transfer bhi chalega</li>}
      </ul>
    </section>
  );
}
