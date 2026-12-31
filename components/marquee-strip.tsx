// r2-097 marquee strip: replaces the inline homepage marquee in app/page.tsx.
// Fixes vs the inline version: exact seamless loop (each copy carries its
// trailing gap, so translateX(-50%) lands precisely), -webkit- mask for
// Safari/iOS edge fade, and the duplicated copy is aria-hidden so screen
// readers hear each category once. Pure server component, no JS shipped.
// r3-089: trims/dedupes categories (duplicate labels previously collided as
// React keys and repeated for screen readers), renders nothing for an empty
// list instead of a labelled empty region, and derives the loop duration
// from total label length so scroll speed stays constant (~same px/s) when
// categories are added/removed — calibrated to the old fixed 30s for the
// current 10 categories (136 label chars x 0.22 = 29.9s).
// r4-089: a short category list would make one group narrower than the
// 1180px homepage wrap, leaving a blank gap before the loop wraps — repeat
// the list inside each group until it is wide enough (extra copies
// aria-hidden, duration scaled so speed is unchanged; today's 10 categories
// already exceed the width, so repeats=1 and nothing changes visually).
// Also role="group" so the aria-label is actually announced.
import type { CSSProperties } from 'react';
import s from './marquee-strip.module.css';

export function MarqueeStrip({ cats }: { cats: string[] }) {
  const seen = new Set<string>();
  const clean = cats
    .map((c) => c.trim())
    .filter((c) => {
      const k = c.toLowerCase();
      if (!c || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  if (!clean.length) return null;
  const chars = clean.reduce((n, c) => n + c.length + ' stores'.length, 0);
  // Estimated group width: ~8.5px per bold char + 62px pill padding/gap.
  const repeats = Math.max(1, Math.ceil(1200 / (chars * 8.5 + clean.length * 62)));
  const seconds = Math.max(14, chars * repeats * 0.22);
  const items = Array.from({ length: repeats }, () => clean).flat();
  const group = (hidden: boolean) => (
    <ul className={s.group} aria-hidden={hidden || undefined}>
      {items.map((c, i) => (
        <li key={`${c}-${i}`} className={s.pill} aria-hidden={i >= clean.length || undefined}>
          {c} stores
        </li>
      ))}
    </ul>
  );
  return (
    <div
      className={s.marquee+' sv-marquee'}
      role="group"
      aria-label="Store categories you can sell"
      style={{ '--marquee-duration': `${seconds.toFixed(2)}s` } as CSSProperties}
    >
      <div className={s.track}>
        {group(false)}
        {group(true)}
      </div>
    </div>
  );
}
