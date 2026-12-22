'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import styles from './pricing-glass.module.css';
import type {HomePlan} from './home-client';

/**
 * Homepage pricing (r1-003) — drop-in replacement for `Pricing` in
 * home-client.tsx: same props, same live DB plans, same amounts
 * (yearly = monthly x 12, no invented discount), same CTAs.
 * Adds: sliding monthly/yearly pill, animated price count between
 * periods, staggered scroll-reveal, auto-fit grid (any plan count),
 * sticky compare-table header/first column with highlighted hot plan.
 */
const fmt=(n:number)=>`Rs ${Math.round(n).toLocaleString('en-PK')}`;

/** Tweens between billing amounts; instant under prefers-reduced-motion. */
function AnimatedPrice({value}:{value:number}){
 const [shown,setShown]=useState(value);
 const from=useRef(value);
 useEffect(()=>{
  const start=from.current;
  if(start===value){setShown(value);return;}
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){
   from.current=value;setShown(value);return;
  }
  // Accumulate frame time (capped at 50ms/frame) instead of wall-clock
  // elapsed, same as AnimatedCounter (r3-049): rAF pauses in a hidden
  // tab while performance.now() keeps running, so toggling
  // Monthly/Yearly then switching tabs made the price teleport to the
  // final amount on return instead of finishing its tween.
  let raf=0,elapsed=0,last=0;const dur=650;
  const tick=(t:number)=>{
   if(last)elapsed+=Math.min(50,t-last);
   last=t;
   const p=Math.min(1,elapsed/dur),e=1-Math.pow(1-p,3);
   const v=start+(value-start)*e;from.current=v;setShown(v);
   if(p<1)raf=requestAnimationFrame(tick);else from.current=value;
  };
  raf=requestAnimationFrame(tick);
  return ()=>cancelAnimationFrame(raf);
 },[value]);
 return <>{fmt(shown)}</>;
}

export function PricingGlass({plans,user}:{plans:HomePlan[];user:boolean}){
 const [yearly,setYearly]=useState(false);
 const [diffOnly,setDiffOnly]=useState(false);
 if(!plans.length){
  return <p className={styles.empty} data-reveal>
   Plans are being updated — <Link href="/signup">start free</Link> and we will
   help you pick the right one.</p>;
 }
 // Honesty: "Everything in Growth" is an inheritance note, not a feature.
 // Expand it for the compare table so a higher plan is never shown as
 // missing the features it claims to include (and the lower plan is never
 // shown as missing "Everything in <itself>"). Cards keep the owner's
 // original wording; only the table uses the expanded set. An
 // "Everything in X" naming no current plan is dropped from the table
 // rather than printed as a checkmark we cannot substantiate.
 const byName=new Map(plans.map(p=>[p.name.trim().toLowerCase(),p]));
 const effective=(p:HomePlan,seen=new Set<string>()):string[]=>{
  const out:string[]=[];
  for(const item of p.items){
   const m=/^everything in (.+)$/i.exec(item.trim());
   const parent=m?byName.get(m[1].trim().toLowerCase()):undefined;
   if(parent&&parent!==p&&!seen.has(parent.name)){
    seen.add(parent.name);
    out.push(...effective(parent,seen));
   }else if(!m)out.push(item);
  }
  return out;
 };
 const effItems=plans.map(p=>effective(p));
 // Case-insensitive row dedupe: "COD checkout" vs "cod checkout" is one row.
 const features=[...new Map(effItems.flat()
  .map(f=>[f.trim().toLowerCase(),f] as const)).values()];
 const has=(i:number,f:string)=>effItems[i]
  .some(x=>x.trim().toLowerCase()===f.trim().toLowerCase());
 // Rows that actually separate the plans (included in some, not all) —
 // powers the "Only differences" filter so visitors can spot what an
 // upgrade buys without scanning rows every plan already shares.
 const differing=features.filter(f=>{
  const n=plans.filter((_,i)=>has(i,f)).length;
  return n>0&&n<plans.length;
 });
 const visibleFeatures=diffOnly&&differing.length?differing:features;
 // Billing-period toggle only means something when a plan actually
 // charges: with every plan free (owner can set that in /owner/plans)
 // "Monthly/Yearly" + "Pay month to month" would be dead controls
 // promising a payment that does not exist. Cards/compare stay as-is.
 const hasPaid=plans.some(p=>p.price>0);
 return <>
  {hasPaid&&<>
  <div className={`${styles.toggle}${yearly?` ${styles.yearly}`:''}`}
   role="group" aria-label="Billing period">
   <button type="button" className={!yearly?styles.on:''} aria-pressed={!yearly}
    onClick={()=>setYearly(false)}>Monthly</button>
   <button type="button" className={yearly?styles.on:''} aria-pressed={yearly}
    onClick={()=>setYearly(true)}>Yearly</button>
  </div>
  <p className={styles.hint} aria-live="polite">
   {yearly?<><b>One payment a year.</b> Same plan, billed yearly.</>
          :<><b>Pay month to month.</b> Upgrade or switch any time.</>}
  </p>
  </>}
  <div className={styles.plans}>{plans.map((p,i)=>{
   const amount=p.price===0?0:(yearly?p.price*12:p.price);
   return <article key={p.name} data-reveal data-tilt
    className={`${styles.plan}${p.hot?` ${styles.hot}`:''}`}
    style={{'--d':`${i*120}ms`} as React.CSSProperties}>
    {/* Neutral label: `hot` is positional (2nd plan, set in app/page.tsx),
        not popularity data, so never claim it is the "most loved". */}
    {p.hot&&<span className={styles.pop}>Recommended</span>}
    <h3>{p.name}</h3>
    <div className={styles.price}>
     {/* SR gets the settled amount once; the tweening digits are visual only,
         so toggling Monthly/Yearly never churns intermediate values. */}
     <span className="sr-only">{p.price===0?'Free'
      :`${fmt(amount)} per ${yearly?'year':'month'}`}</span>
     <span className={styles.priceVisual} aria-hidden="true">
      {p.price===0?'Free':<AnimatedPrice value={amount}/>}
      {p.price>0&&<small>/{yearly?'year':'month'}</small>}
     </span>
    </div>
    <p className={styles.note}>{p.price===0?'Free forever. Start selling today.'
     :yearly?`That is ${fmt(p.price)}/month, billed once a year.`
     :'Per month. Upgrade when you grow.'}</p>
    <ul>{[...new Set(p.items)].map(x=><li key={x}>
     <span className={styles.check} aria-hidden="true">✓</span>{x}</li>)}</ul>
    <Link className={`${styles.cta}${p.hot?'':` ${styles.ctaGhost}`}`}
     aria-label={p.price===0?`Start free with ${p.name}`
      :`Choose ${p.name}, ${fmt(amount)} per ${yearly?'year':'month'}`}
     href={user?'/dashboard':'/signup'}>
     {p.price===0?'Start free':`Choose ${p.name}`}
     <span className={styles.arrow} aria-hidden="true">→</span></Link>
   </article>;})}
  </div>
  {features.length>0&&<>
   <div className={styles.compareBar}>
    <p aria-live="polite">Showing {visibleFeatures.length} of {features.length}{' '}
     features{differing.length>0&&plans.length>1
      ?` · ${differing.length} differ${differing.length===1?'s':''} between plans`
      :''}</p>
    {differing.length>0&&plans.length>1&&
     <button type="button" aria-pressed={diffOnly}
      className={`${styles.diffToggle}${diffOnly?` ${styles.diffOn}`:''}`}
      onClick={()=>setDiffOnly(v=>!v)}>
      {diffOnly?'Show all features':'Only differences'}</button>}
   </div>
   <div className={styles.compare} data-reveal
   tabIndex={0} role="region" aria-label="Compare plan features (scrollable table)">
   <table>
    <caption className="sr-only">Compare plan features</caption>
    <thead><tr><th scope="col">Compare</th>
     {plans.map(p=><th key={p.name} scope="col"
      className={p.hot?styles.hotCol:undefined}>{p.name}</th>)}</tr></thead>
    <tbody>{visibleFeatures.map(f=><tr key={f}><th scope="row">{f}</th>
     {plans.map((p,i)=><td key={p.name} className={p.hot?styles.hotCol:undefined}
      aria-label={`${p.name}: ${has(i,f)?'included':'not included'}`}>
      {has(i,f)
       ?<span className={styles.yes} aria-hidden="true">✓</span>
       :<span className={styles.no} aria-hidden="true">—</span>}</td>)}</tr>)}
    </tbody>
    {/* Footer repeats price + CTA so the decision row is reachable at the
        end of a long comparison without scrolling back to the cards.
        Amounts follow the same Monthly/Yearly toggle (yearly = x12, no
        invented discount); settled text, not the card tween. */}
    <tfoot>
     <tr><th scope="row">Price</th>
      {plans.map(p=><td key={p.name} className={p.hot?styles.hotCol:undefined}>
       <span className={styles.footPrice}>{p.price===0?'Free'
        :`${fmt(yearly?p.price*12:p.price)}/${yearly?'year':'month'}`}</span>
      </td>)}</tr>
     <tr><th scope="row"><span className="sr-only">Choose a plan</span></th>
      {plans.map(p=><td key={p.name} className={p.hot?styles.hotCol:undefined}>
       <Link className={`${styles.footCta}${p.hot?'':` ${styles.footCtaGhost}`}`}
        aria-label={p.price===0?`Start free with ${p.name}`
         :`Choose ${p.name}, ${fmt(yearly?p.price*12:p.price)} per ${yearly?'year':'month'}`}
        href={user?'/dashboard':'/signup'}>
        {p.price===0?'Start free':`Choose ${p.name}`}</Link>
      </td>)}</tr>
    </tfoot>
   </table>
   </div></>}
  <p className={styles.micro}>Prices in PKR, from our live plans. Questions about a plan?{' '}
   <Link href="/support">Talk to us</Link>.</p>
 </>;
}
