import styles from './home-features.module.css';

/**
 * Homepage "Features" bento (r3-002) — drop-in replacement for the
 * inline FEATURES block in app/page.tsx. Same section id, heading,
 * copy, card order, classes (.sv-bento/.sv-card/.big/.wide), sprite
 * icons, reveal stagger and tilt hooks, so home.css +
 * features-polish.css (grid fill, shine, "Included" pill) apply
 * unchanged. What is new: each card's one-line summary is backed by
 * a short chip list naming the included pieces (taken from that
 * same summary text — no new claims), so the widened Products /
 * Analytics / Secure cards no longer sit mostly empty, and the
 * section is labelled for screen readers. Light white glass and
 * lime accents only; chips are plain content (visible on touch,
 * no hover needed), motion off under prefers-reduced-motion.
 */
const FEATURES: [string, string, string[]][] = [
  ['Products', 'Variants, stock, collections, search.', ['Variants', 'Stock', 'Collections', 'Search']],
  ['Orders', 'COD checkout, tracking, fulfilment.', ['COD checkout', 'Tracking', 'Fulfilment']],
  ['Themes', 'Colors, fonts, sections. Live preview.', ['Colors & fonts', 'Sections', 'Live preview']],
  ['Discounts', 'Codes, gift cards, offers.', ['Codes', 'Gift cards', 'Offers']],
  ['Newsletter', 'Subscribers and campaigns, built in.', ['Subscribers', 'Campaigns', 'Built in']],
  ['Analytics', 'Sales, orders, top products.', ['Sales', 'Orders', 'Top products']],
  ['Customers', 'Profiles, history, staff roles.', ['Profiles', 'History', 'Staff roles']],
  ['Secure', 'Email OTP. Hashed passwords.', ['Email OTP', 'Hashed passwords']],
];

const sprite = (i: number, cols: number) => ({
  backgroundPosition: `${(i % cols) * (100 / (cols - 1))}% ${Math.floor(i / cols) * 100}%`,
});
const d = (ms: number) => ({ '--d': `${ms}ms` } as React.CSSProperties);

export function HomeFeatures() {
  return (
    <section id="features" aria-labelledby="features-title">
      <div className="sv-wrap">
        <div className="sv-center" data-reveal>
          <span className="sv-eyebrow"><i aria-hidden="true" />Features</span>
          <h2 id="features-title">Everything, <em>built in</em></h2>
          <p className="sv-sub">No plugins. No patchwork. Just your store, ready.</p>
        </div>
        <div className="sv-bento">
          <article className="sv-card big" data-reveal data-tilt>
            <img
              src="/home-9.webp"
              alt="Frosted glass Storvia dashboard with a lime sales chart"
              width={1200}
              height={900}
              loading="lazy"
              decoding="async"
            />
            <div className="cap">
              <h3>Your dashboard, in glass</h3>
              <p>Products, orders and sales in one calm, light panel — on laptop or phone.</p>
            </div>
          </article>
          {FEATURES.map(([title, text, chips], i) => (
            <article
              className={`sv-card${i === 5 ? ' wide' : ''}`}
              key={title}
              data-reveal
              data-tilt
              style={d((i % 4) * 100)}
            >
              <div className={`sv-ico ${styles.ico}`} style={sprite(i, 4)} aria-hidden="true" />
              <h3>{title}</h3>
              <p>{text}</p>
              {/* Chips restate the summary above, so hide the duplicate
                  from screen readers (they still read it once, in <p>). */}
              <ul className={styles.chips} aria-hidden="true">
                {chips.map((chip) => (
                  <li key={chip}><span aria-hidden="true">✓</span>{chip}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
