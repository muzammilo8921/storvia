import Link from 'next/link';
import type {CSSProperties} from 'react';
import styles from './categories-section.module.css';
import {SafeImage} from './safe-image';

export type CategoryItem = {
  id: string;
  title: string;
  slug: string;
  description?: string | null;
  image?: string | null;
  /** Real product count (e.g. Prisma `_count.products`); omitted = no badge. */
  count?: number;
};

/**
 * Storefront "categories" (collections) section.
 * Light white frosted-glass cards with hover lift + image zoom.
 * Renders nothing when the store has no categories, instead of an
 * empty heading + blank grid. Collections known to have zero active
 * products are hidden too (matching the shop page's collection pills):
 * a "0 products" card only leads shoppers to a dead end. Collections
 * whose count was not supplied still render, for older callers.
 */
export function CategoriesSection({
  title,
  text,
  storeSlug,
  collections,
  limit,
  style,
  preview,
}: {
  title?: string;
  text?: string;
  storeSlug: string;
  collections: CategoryItem[];
  limit?: number;
  style?: CSSProperties;
  preview?: boolean;
}) {
  // Filter before applying the limit, so empty collections never use up
  // slots that non-empty ones further down the list could have filled.
  // dec29-next71: corrupt rows crashed (title:123), a NaN count hid a
  // real category, 2.5/Infinity counts printed verbatim, and duplicate
  // slugs rendered the same card twice. NaN/unknown count = show with
  // no badge (same as omitted); only a real integer count may print,
  // and a known 0 still hides.
  const seenSlug = new Set<string>();
  const items = (Array.isArray(collections) ? collections : [])
    .filter((c) => c && typeof c.slug === 'string' && c.slug.trim()
      && typeof c.title === 'string' && c.title.trim()
      && !(typeof c.count === 'number' && Number.isFinite(c.count) && Math.floor(c.count) <= 0)
      && !seenSlug.has(c.slug.trim()) && (seenSlug.add(c.slug.trim()), true))
    .map((c) => ({...c, slug: c.slug.trim(), title: c.title.trim().slice(0,120), // dec30-next84: be-had lamba title/desc page phaila deta tha
      count: typeof c.count === 'number' && Number.isFinite(c.count) && c.count > 0
        ? Math.floor(c.count) : undefined,
      description: typeof c.description === 'string' ? c.description.slice(0,240) : null,
      image: typeof c.image === 'string' ? c.image : null}));
  const lim = Number(limit);
  const shown = Number.isFinite(lim) && lim > 0 ? items.slice(0, Math.floor(lim)) : items;
  if (!shown.length) return null;
  const heading = typeof title === 'string' ? title.trim().slice(0,120) : '';
  const sub = typeof text === 'string' ? text.trim().slice(0,240) : '';
  return (
    <section className="sv-cat-sec" style={style} aria-label={heading || 'Cheezon ki categories'}>
      {heading ? <h2>{heading}</h2> : null}
      {sub ? <p className="muted">{sub}</p> : null}
      <div className={styles.grid}>
        {shown.map((c, i) => {
          const inner = (<>
            {c.image?.trim() ? (
              <span className={styles.media}>
                <SafeImage src={c.image.trim()} alt="" loading="lazy" />
              </span>
            ) : (
              <span className={`${styles.media} ${styles.placeholder}`} aria-hidden="true">
                {c.title.trim().charAt(0).toUpperCase()}
              </span>
            )}
            <span className={styles.body}>
              <b>{c.title}</b>
              {c.description?.trim() ? <span className={styles.desc}>{c.description.trim()}</span> : null}
              <span className={styles.meta}>
                {typeof c.count === 'number' ? (
                  <span className={styles.count}>
                    {c.count} {c.count===1?'cheez':'cheezein'}
                  </span>
                ) : null}
                <span className={styles.go} aria-hidden="true">
                  Dekhein →
                </span>
              </span>
            </span>
          </>);
          const cardStyle={'--cat-delay': `${Math.min(i, 8) * 70}ms`} as CSSProperties;
          /* Customize preview: inert card, same look — a live
             collection link was a focusable dead end there
             (next139 probe). Live shoppers keep the link. */
          return preview
            ? <div key={c.slug} data-preview-link className={styles.card} style={cardStyle}>{inner}</div>
            : <Link key={c.slug} // dec30-next84: object/dohra id key crash
                href={`/s/${encodeURIComponent(typeof storeSlug==='string'?storeSlug:'')}/collections/${encodeURIComponent(c.slug)}`} // dec30-next80
                className={styles.card} style={cardStyle}
                aria-label={typeof c.count === 'number'
                  ? `${c.title}, ${c.count} ${c.count===1?'cheez':'cheezein'} — dekhein`
                  : c.title}>{inner}</Link>;
        })}
      </div>
    </section>
  );
}
