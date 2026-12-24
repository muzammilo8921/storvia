import Link from 'next/link';
import styles from './pricing-glass.module.css';
import type {HomePlan} from './home-client';

/**
 * Homepage pricing: big price on every card, everything included on
 * every plan (free = 1-month trial, then paid; only scale/support
 * differ). No fake checkout: signed-out visitors start the free month
 * (plan intent carried in ?plan=), signed-in sellers buy in
 * Settings → Billing (their store slug is unknown here, so the CTA goes
 * to /dashboard to pick their store). Prices are static text — never
 * count up through wrong amounts.
 */
const fmt=(n:number)=>`Rs ${Math.round(n).toLocaleString('en-PK')}`;
const displayName=(p:HomePlan)=>p.name.replace(/[-_]+/g,' ')
 .replace(/\b\w/g,c=>c.toUpperCase());
const clean=(x:string)=>x.replace(/\s*\(live\)/gi,'').trim();
const note=(p:HomePlan)=>{
 const slug=(p.slug||p.name).toLowerCase();
 if(p.price===0||slug==='free')return 'Free for 1 month. Everything included.';
 if(slug==='pro')return 'More scale. Priority support.';
 if(slug==='growth')return 'For growing stores.';
 return 'Everything included.';
};

export function PricingGlass({plans,user}:{plans:HomePlan[];user:boolean}){
 if(!plans.length){
  return <p className={styles.empty} data-reveal>
   Growth {fmt(1499)}/month · Pro {fmt(3499)}/month. Free for 1 month.{' '}
   <Link href="/signup">Start free month</Link></p>;
 }
 const items=plans.map(p=>[...new Set(p.items.map(clean).filter(Boolean))]);
 const features=[...new Map(items.flat()
  .map(f=>[f.toLowerCase(),f] as const)).values()];
 const has=(i:number,f:string)=>items[i]
  .some(x=>x.toLowerCase()===f.toLowerCase());
 const cta=(p:HomePlan)=>user
  ?{href:'/dashboard',label:p.price===0?'Open dashboard':`Buy ${displayName(p)}`}
  :{href:`/signup?plan=${encodeURIComponent((p.slug||p.name).toLowerCase())}`,
    label:'Start free month'};
 return <>
  <div className={styles.plans}>{plans.map((p,i)=>{
   const c=cta(p);
   return <article key={p.slug||p.name} data-reveal data-tilt
    className={`${styles.plan}${p.hot?` ${styles.hot}`:''}`}
    style={{'--d':`${i*120}ms`} as React.CSSProperties}>
    {p.hot&&<span className={styles.pop}>Recommended</span>}
    <h3>{displayName(p)}</h3>
    <div className={styles.price}>
     <span className={styles.priceVisual}>{fmt(p.price)}
      <small>{p.price===0?'/first month':'/month'}</small></span>
    </div>
    <p className={styles.note}>{note(p)}</p>
    <ul>{items[i].map(x=><li key={x}>
     <span className={styles.check} aria-hidden="true">✓</span>{x}</li>)}</ul>
    <Link className={`${styles.cta}${p.hot?'':` ${styles.ctaGhost}`}`}
     aria-label={user?(p.price===0?'Open your dashboard':`Buy ${displayName(p)}, ${fmt(p.price)} per month, in Settings, Billing`)
      :`Start free month, then ${displayName(p)} ${fmt(p.price)} per month`}
     href={c.href}>
     {c.label}<span className={styles.arrow} aria-hidden="true">→</span></Link>
   </article>;})}
  </div>
  {features.length>0&&plans.length>1&&
   <div className={styles.compare} data-reveal tabIndex={0} role="region"
    aria-label="Compare plans (scrollable table)">
   <table>
    <caption className="sr-only">Compare plans — everything included on every plan</caption>
    <thead><tr><th scope="col">Compare</th>
     {plans.map(p=><th key={p.slug||p.name} scope="col"
      className={p.hot?styles.hotCol:undefined}>{displayName(p)}</th>)}</tr></thead>
    <tbody>{features.map(f=><tr key={f}><th scope="row">{f}</th>
     {plans.map((p,i)=><td key={p.slug||p.name}
      className={p.hot?styles.hotCol:undefined}>
      <span className="sr-only">{has(i,f)?'Included':'Not included'}</span>
      {has(i,f)
       ?<span className={styles.yes} aria-hidden="true">✓</span>
       :<span className={styles.no} aria-hidden="true">—</span>}</td>)}</tr>)}
    </tbody>
    <tfoot>
     <tr><th scope="row">Price</th>
      {plans.map(p=><td key={p.slug||p.name} className={p.hot?styles.hotCol:undefined}>
       <span className={styles.footPrice}>{fmt(p.price)}/month</span>
      </td>)}</tr>
     <tr><th scope="row"><span className="sr-only">Start or buy a plan</span></th>
      {plans.map(p=>{const c=cta(p);return <td key={p.slug||p.name}
       className={p.hot?styles.hotCol:undefined}>
       <Link className={`${styles.footCta}${p.hot?'':` ${styles.footCtaGhost}`}`}
        href={c.href}>{c.label}</Link>
      </td>;})}</tr>
    </tfoot>
   </table>
   </div>}
  <p className={styles.micro}>No card needed to start. After your free month,{' '}
   <Link href={user?'/dashboard':'/login?next=/dashboard'}>buy a plan in Settings → Billing</Link>
   {' '}in your store dashboard.</p>
 </>;
}
