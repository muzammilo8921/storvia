'use client';
// dec31-next142 adaa (reel micro-interaction 2): one pill glides
// between Settings tabs instead of the highlight teleporting.
// Shared by seller + owner Settings navs (both .set-nav/.set-link).
// The pill is measured from the real active link, so desktop rail,
// wrapped mobile chips and the collapsed active-only row all work;
// a filtered-out active tab hides it. First placement is instant
// (no slide from the corner); later moves spring ~300ms.
// prefers-reduced-motion: instant, no transition.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

type Box = { x: number; y: number; w: number; h: number };

export function useTabPill(
  navRef: React.RefObject<HTMLElement | null>,
  deps: unknown[],
) {
  const [box, setBox] = useState<Box | null>(null);
  const [ready, setReady] = useState(false);
  const [reduced, setReduced] = useState(false);
  const first = useRef(true);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const measure = () => {
      const el = nav.querySelector<HTMLElement>('.set-link.on');
      if (!el || el.offsetParent === null && getComputedStyle(el).display === 'none') {
        setBox(null); return;
      }
      const next = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
      setBox((prev) => (prev && prev.x === next.x && prev.y === next.y
        && prev.w === next.w && prev.h === next.h ? prev : next));
      if (first.current) {
        first.current = false;
        // Enable the spring only after the first placement paints.
        requestAnimationFrame(() => requestAnimationFrame(() => setReady(true)));
      }
    };
    measure();
    const raf = requestAnimationFrame(measure);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(nav);
    window.addEventListener('resize', measure);
    return () => { cancelAnimationFrame(raf); ro?.disconnect();
      window.removeEventListener('resize', measure); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  const pill = box ? (
    <span aria-hidden="true" data-tab-pill="" style={{
      position: 'absolute', left: 0, top: 0, width: box.w, height: box.h,
      transform: `translate(${box.x}px, ${box.y}px)`,
      borderRadius: 12, pointerEvents: 'none', zIndex: 0,
      background: 'linear-gradient(90deg,#bef264,#a3e635)',
      boxShadow: '0 4px 14px rgba(132,204,22,.35)',
      transition: ready && !reduced
        ? 'transform 300ms cubic-bezier(.34,1.4,.64,1), width 300ms cubic-bezier(.34,1.4,.64,1), height 300ms cubic-bezier(.34,1.4,.64,1)'
        : 'none',
    }} />
  ) : null;
  // Active link drops its own background once the pill carries it,
  // so there is never a double highlight mid-glide.
  const activeStyle: React.CSSProperties | undefined = box
    ? { position: 'relative', zIndex: 1, background: 'transparent', boxShadow: 'none' }
    : undefined;
  const linkStyle: React.CSSProperties = { position: 'relative', zIndex: 1 };
  return { pill, activeStyle, linkStyle };
}
