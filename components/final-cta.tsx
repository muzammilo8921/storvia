import Link from 'next/link';
import styles from './final-cta.module.css';

/**
 * Homepage final CTA (r2-103) — drop-in replacement for the inline
 * FINAL CTA block in app/page.tsx: same copy, same links
 * (signed-in -> /dashboard, signed-out -> /signup + /login),
 * same light white-glass panel over /home-89.webp, same lime
 * .sv-btn texture. Adds: labelled section for screen readers,
 * eyebrow pill matching the other homepage sections, slow
 * Ken Burns drift on the backdrop, arrow slide on hover/focus,
 * intrinsic image size (no layout shift), mobile padding that
 * no longer depends on home-mobile.css. Scroll reveal still
 * comes from HomeFx via data-reveal; all motion is disabled
 * under prefers-reduced-motion (module + home.css rules).
 */
export function FinalCta({user}:{user:boolean}){
 return <section className={styles.section} aria-labelledby="sv-final-title">
  <div className="sv-wrap">
   <div className={styles.panel} data-reveal>
    <img className={styles.bg} src="/home-89.webp" alt="" aria-hidden="true"
     width={1600} height={686} loading="lazy" decoding="async" fetchPriority="low"/>
    <div className={styles.inner}>
     <span className="sv-eyebrow"><i aria-hidden="true"/>Get started</span>
     <h2 id="sv-final-title">Your store is <em>waiting</em></h2>
     <p className={`sv-sub ${styles.sub}`}>Everything you need to sell online, in one calm light-glass dashboard.</p>
     <div className={styles.ctas}>
      <Link className={`sv-btn ${styles.primary}`} href={user?'/dashboard':'/signup'}>
       {user?'Open dashboard':'Create my store'}{' '}
       <span className={styles.arrow} aria-hidden="true">→</span>
      </Link>
      {user
       ?<Link className="sv-btn ghost" href="#themes">Explore themes</Link>
       :<Link className="sv-btn ghost" href="/login">Login</Link>}
     </div>
     <ul className={styles.reassure}>
      {['Free for 1 month','No card needed','Yours from day one'].map(t=>
       <li key={t}><span aria-hidden="true">✓</span>{t}</li>)}
     </ul>
    </div>
   </div>
  </div>
 </section>;
}
