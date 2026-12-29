'use client';
import styles from './checkout-estimated-total.module.css';
import {currencyExponent} from '@/lib/markets'; // dec29-next55 JPY/KWD exponent

/**
 * COD eligibility must match the server: lib/cod-settings checks the
 * DISCOUNTED subtotal (checkout route passes subtotal - discount).
 * The old client check used the pre-discount total, so a discount that
 * dropped the order below codMinOrder passed in the browser then failed
 * on submit, and one that brought it under codMaxOrder was blocked
 * in the browser even though the server would accept it.
 */
export function isCodBlocked({pay,subtotal,discount=0,codMinOrder=0,codMaxOrder=0}:{
  pay:string;subtotal:number;discount?:number;codMinOrder?:number;codMaxOrder?:number;
}):boolean{
  if(pay!=='cod')return false;
  const discounted=Math.max(0,(Number(subtotal)||0)-(Number(discount)||0));
  return (codMinOrder>0&&discounted<codMinOrder)||(codMaxOrder>0&&discounted>codMaxOrder);
}

/**
 * Estimated total row for the checkout order summary. The summary showed
 * subtotal / discount / COD fee but never added them up, so customers
 * placed the order without seeing even an estimate. Shipping and tax are
 * only known server-side at placement, so this is labelled an estimate
 * and says so plainly.
 *
 * giftApplied (r4-037): once GiftCardApply has previewed a card, the
 * summary shows a "Gift card −X" row, but this total ignored it — the
 * rows visibly did not add up. The preview's `applied` is already capped
 * at the amount due before the card (subtotal − discount + COD fee, the
 * totalDue CheckoutForm passes), mirroring the server, which subtracts
 * min(balance,total) from the final total. So subtract it here too,
 * floored at 0. If the card still has balance left, the server may also
 * put it toward shipping/tax — the note says the final total can differ.
 */
export function CheckoutEstimatedTotal({currency,subtotal,discount=0,codFee=0,giftApplied=0,loyalty=0,tip=0,giftWrap=0,taxAdded=0,payCod=false}:{
  currency:string;subtotal:number;discount?:number;codFee?:number;giftApplied?:number;
  loyalty?:number;tip?:number;giftWrap?:number;taxAdded?:number;payCod?:boolean;
}){
  const gift=Math.max(0,Number(giftApplied)||0);
  // dec28-next28: every row the summary prints must be in this sum —
  // loyalty/tip/wrap/tax rows showed above it but were left out, so the
  // estimate disagreed with the place-order button on the same screen.
  // All amounts arrive in the DISPLAY currency (caller converts).
  const estimate=Math.max(0,(Number(subtotal)||0)-(Number(discount)||0)
    -(Number(loyalty)||0)+(Number(codFee)||0)+(Number(tip)||0)
    +(Number(giftWrap)||0)+(Number(taxAdded)||0)-gift);
  return <div className={styles.wrap}>
    <p className={styles.row} aria-live="polite">
      <span>{payCod?'COD par dene wali takhmini rakam (estimated)':'Estimated total'}</span>
      <b key={estimate} className={styles.amount}>{/^(rs|pkr)$/i.test(String(currency||'').trim())?`Rs ${Math.round(estimate).toLocaleString()}`:`${currency} ${estimate.toLocaleString(undefined,{maximumFractionDigits:currencyExponent(currency)})}`}</b>
    </p>
    <p className={styles.note}>{gift>0
      ? 'Gift card is mein shamil hai. Delivery charges aur tax order par lag sakte hain — final kul rakam confirmation par saaf dikhegi, us se zyada kabhi na dein.'
      : 'Delivery charges aur tax order par lag sakte hain — final kul rakam confirmation par saaf dikhegi, us se zyada kabhi na dein.'}</p>
  </div>;
}
