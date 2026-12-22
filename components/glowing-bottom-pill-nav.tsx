'use client';
/**
 * GlowingBottomPillNav — ARC-style floating glass pill navigation (Agent 91).
 * Fixed bottom-centre, light white frosted glass + lime glow (matching the
 * homepage top nav), sliding active indicator.
 * Hidden on merchant storefronts (/s/*) and auth screens so it never
 * intrudes on a store's own branding or checkout/auth flows.
 * Integration: render once in app/layout.tsx inside <body>.
 */
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import styles from './glowing-bottom-pill-nav.module.css';

type Item = {href: string; label: string; match: (p: string) => boolean; hash?: string; icon: React.ReactNode};

const I = ({d}: {d: string}) => (
  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

const ITEMS: Item[] = [
  {href: '/', label: 'Home', match: p => p === '/', icon: <I d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z" />},
  {href: '/dashboard', label: 'My Stores', match: p => p.startsWith('/dashboard'), icon: <I d="M4 7l1.5-3h13L20 7M4 7v13h16V7M4 7h16M9 20v-6h6v6" />},
  {href: '/#pricing', label: 'Pricing', match: () => false, hash: '#pricing', icon: <I d="M12 2v20M17 6.5c-.8-1.2-2.6-2-5-2-3 0-5 1.6-5 3.7 0 5 10 2.6 10 7.1 0 2.1-2 3.7-5 3.7-2.4 0-4.2-.8-5-2" />},
  {href: '/docs', label: 'Docs', match: p => p.startsWith('/docs'), icon: <I d="M6 2h9l5 5v15H6zM14 2v6h6M9 13h6M9 17h6" />},
  {href: '/owner', label: 'Owner', match: p => p.startsWith('/owner'), icon: <I d="M12 3l2.5 5.5L20 9.3l-4 4 1 5.7-5-2.7-5 2.7 1-5.7-4-4 5.5-.8z" />},
];

const HIDDEN = [/^\/s\//, /^\/login/, /^\/signup/, /^\/forgot-password/, /^\/onboarding/, /^\/dashboard\/[^/]+\/theme(\/|$)/]; // fullscreen theme editor: pill overlapped its preview

export default function GlowingBottomPillNav() {
  const pathname = usePathname() || '/';
  const hidden = HIDDEN.some(r => r.test(pathname));
  const navRef = useRef<HTMLElement>(null);
  const [thumb, setThumb] = useState<{x: number; w: number} | null>(null);
  // Anchor items (Pricing -> /#pricing) share pathname '/' with Home, so the
  // hash decides which one is active; without this Pricing could never light
  // up and the thumb stayed on Home after tapping it.
  const [hash, setHash] = useState('');
  useEffect(() => {
    const sync = () => setHash(window.location.hash);
    sync();
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => { window.removeEventListener('hashchange', sync); window.removeEventListener('popstate', sync); };
  }, [pathname]);
  // Scrollspy for the one anchor item: manually scrolling the homepage into
  // #pricing lights Pricing (and scrolling back out relights Home), matching
  // the top nav's ScrollSpy instead of following the URL hash alone. `null`
  // means "no scroll verdict yet" — the hash decides (direct /#pricing load,
  // optimistic tap) until the observer reports; taps reset it to null so the
  // optimistic state holds during the smooth scroll, then the observer's
  // crossing takes over. Reading band mirrors scroll-spy.tsx's 42% line.
  const [pricingInView, setPricingInView] = useState<boolean | null>(null);
  useEffect(() => {
    if (pathname !== '/' || typeof IntersectionObserver === 'undefined') return;
    const section = document.getElementById('pricing');
    if (!section) return;
    const io = new IntersectionObserver(
      es => setPricingInView(es[0].isIntersecting),
      {rootMargin: '-40% 0px -55% 0px'},
    );
    io.observe(section);
    return () => { io.disconnect(); setPricingInView(null); };
  }, [pathname]);
  const pricingIdx = ITEMS.findIndex(i => i.hash === '#pricing');
  const hashIdx = pathname === '/' ? ITEMS.findIndex(i => i.hash && i.hash === hash) : -1;
  const activeIdx = pathname === '/' && pricingInView !== null
    ? (pricingInView ? pricingIdx : ITEMS.findIndex(i => i.match(pathname)))
    : hashIdx >= 0 ? hashIdx : ITEMS.findIndex(i => i.match(pathname));

  // Reserve scroll room so the floating pill never covers footer content.
  useEffect(() => {
    if (hidden) return;
    const prev = document.body.style.paddingBottom;
    document.body.style.paddingBottom = '104px';
    return () => { document.body.style.paddingBottom = prev; };
  }, [hidden]);

  // Slide the glowing thumb under the active item. Re-measure when the
  // active item changes (incl. hash), when the pill itself resizes (mobile
  // shows only the active label, so widths shift), and once webfonts land.
  useLayoutEffect(() => {
    const measure = () => {
      const el = navRef.current?.querySelector<HTMLElement>('[data-active="true"]');
      setThumb(el ? {x: el.offsetLeft, w: el.offsetWidth} : null);
    };
    measure();
    window.addEventListener('resize', measure);
    const ro = typeof ResizeObserver !== 'undefined' && navRef.current
      ? new ResizeObserver(measure) : null;
    if (ro && navRef.current) ro.observe(navRef.current);
    let cancelled = false;
    document.fonts?.ready.then(() => { if (!cancelled) measure(); }).catch(() => {});
    return () => { cancelled = true; window.removeEventListener('resize', measure); ro?.disconnect(); };
  }, [pathname, hidden, activeIdx]);

  if (hidden) return null;
  return (
    <nav ref={navRef} className={styles.pill} aria-label="Storvia">
      {thumb && <span className={styles.thumb} style={{transform: `translateX(${thumb.x}px)`, width: thumb.w}} aria-hidden="true" />}
      {ITEMS.map((item, i) => (
        <Link key={item.href} href={item.href} data-active={i === activeIdx || undefined}
          onClick={() => { setHash(item.hash ?? ''); setPricingInView(null); }}
          aria-label={item.label}
          aria-current={i === activeIdx ? 'page' : undefined}
          className={`${styles.item} ${i === activeIdx ? styles.active : ''}`}>
          {item.icon}<span className={styles.label}>{item.label}</span>
        </Link>
      ))}
    </nav>
  );
}
