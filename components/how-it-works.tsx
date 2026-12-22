import Link from 'next/link';
import styles from './how-it-works.module.css';

/* Intrinsic sizes (verified from public/) so the browser reserves each
   image's aspect ratio before the lazy file arrives — no layout shift. */
const STEPS = [
  ['/home-16.webp', 1280, 800, 'Name', 'Pick your store name, link and category.'],
  ['/home-15.webp', 1600, 900, 'Theme', 'Choose a theme, add products, preview live.'],
  ['/home-2.webp', 1600, 900, 'Live', 'Share your link and take COD orders.'],
] as const;

/** Homepage "How it works" — three ordered steps with a connecting path. */
export function HowItWorks({ cta, user }: { cta: string; user: boolean }) {
  return (
    <section id="how" aria-labelledby="how-title">
      <div className="sv-wrap">
        <div className="sv-center" data-reveal>
          <span className="sv-eyebrow"><i aria-hidden="true" />How</span>
          <h2 id="how-title">Live in <em>three steps</em></h2>
          <p className="sv-sub">Name it, dress it, share it. Orders come to you.</p>
        </div>
        <ol className={styles.steps}>
          {STEPS.map(([img, w, h, title, text], i) => (
            <li
              className={`sv-card ${styles.step}`}
              key={title}
              data-reveal
              data-tilt
              style={{ '--d': `${i * 130}ms` } as React.CSSProperties}
            >
              <span className={styles.media}>
                <img src={img} width={w} height={h} alt="" loading="lazy" decoding="async" />
              </span>
              <div className={styles.body}>
                <span className={styles.num} aria-hidden="true">{i + 1}</span>
                <h3><span className={styles.sr}>Step {i + 1}: </span>{title}</h3>
                <p>{text}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="sv-center" style={{ marginTop: 38 }} data-reveal>
          <Link className="sv-btn" href={cta}>
            {user ? 'Open dashboard' : 'Create my store'} <span aria-hidden="true">→</span>
          </Link>
        </p>
      </div>
    </section>
  );
}
