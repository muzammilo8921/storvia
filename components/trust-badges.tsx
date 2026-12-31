import Link from 'next/link';
import styles from './trust-badges.module.css';
import {isPublicHttpUrl,isSafeInternalPath} from '@/lib/url-guard'; // dec30-next84

/**
 * Trust badges (improve100 r3-095). Light white frosted glass, server
 * component, no client JS. Reusable on checkout / cart / product.
 *
 * Honesty rule (same as r2-102): a payment badge renders ONLY when the
 * store actually enabled that method in settings; unknown (prop omitted)
 * = no claim at all. No "secure checkout", returns or support promises
 * the platform cannot back — checkout collects no card details, and
 * order tracking exists at /s/[slug]/track, so those two are factual.
 */
const icon = {
  cash: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2.5" y="6" width="19" height="12" rx="2.5" /><circle cx="12" cy="12" r="2.8" />
      <path d="M6 9.5h.01M18 14.5h.01" />
    </svg>
  ),
  bank: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 9.5 12 4l9 5.5" /><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8" /><path d="M3 20.5h18" />
    </svg>
  ),
  lock: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="5" y="10.5" width="14" height="9.5" rx="2.5" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
      <path d="M12 14.5v2" />
    </svg>
  ),
  track: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 21s-6.5-5.2-6.5-10.2A6.5 6.5 0 0 1 12 4.3a6.5 6.5 0 0 1 6.5 6.5C18.5 15.8 12 21 12 21Z" />
      <circle cx="12" cy="10.8" r="2.3" />
    </svg>
  ),
};

export function TrustBadges({codEnabled, bankTransferEnabled, trackHref, compact: rawCompact}: {
  codEnabled?: boolean;
  bankTransferEnabled?: boolean;
  /** e.g. `/s/${slug}/track` — renders a real link badge when given. */
  trackHref?: string;
  compact?: boolean;
}) {
  const compact=rawCompact===true; // dec30-next84: compact:'false' sub-line chhupa deta tha
  const badges: {key: string; icon: React.ReactNode; title: string; sub: string; href?: string}[] = [];
  // Compact pill hides the Roman sub-line, so its title itself must be Roman
  // (a bare English "Bank transfer" tells a COD shopper nothing).
  if (codEnabled===true) badges.push({key: 'cod', icon: icon.cash, title: compact ? 'COD — paisay baad mein dein' : 'Cash on Delivery (COD)', sub: 'Parcel / pickup / store confirm par cash dein'}); // dec29-next50: pickup/digital cart par parcel ka waada nahi
  if (bankTransferEnabled===true) badges.push({key: 'bank', icon: icon.bank, title: compact ? 'Bank se pay karein' : 'Bank transfer (bank se bhejein)', sub: 'Apne bank app se pay karein'});
  badges.push({key: 'nocard', icon: icon.lock, title: 'Is page par card number nahi', sub: 'Card payment chunein to agli secure screen par hoga — yahan card number kabhi na likhein'}); // dec29-next68: online card wale store par "card details nahi chahiyein" jhoot tha
  const safeTrack=typeof trackHref==='string'&&(isSafeInternalPath(trackHref.trim())||isPublicHttpUrl(trackHref.trim()))?trackHref.trim():undefined; // dec30-next84: /\\evil aur user:pass@evil tappable thay
  if (safeTrack) badges.push({key: 'track', icon: icon.track, title: 'Order track karein', sub: 'Order ke baad yahan halat dekhein', href: safeTrack});
  if (!badges.length) return null;
  return (
    <ul className={`${styles.row}${compact ? ` ${styles.compact}` : ''}`} aria-label="Payment aur order ki maloomat">
      {badges.map((b, i) => {
        const inner = (
          <>
            <span className={styles.icon}>{b.icon}</span>
            <span className={styles.text}><b>{b.title}</b>{!compact && <small>{b.sub}</small>}</span>
          </>
        );
        return (
          <li key={b.key} className={styles.badge} style={{animationDelay: `${0.08 + i * 0.09}s`}}>
            {b.href ? <Link href={b.href} className={styles.link}>{inner}</Link> : inner}
          </li>
        );
      })}
    </ul>
  );
}
