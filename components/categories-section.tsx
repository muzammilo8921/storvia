import Link from 'next/link';
import type {CSSProperties} from 'react';
import styles from './categories-section.module.css';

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
}: {
  title?: string;
  text?: string;
  storeSlug: string;
  collections: CategoryItem[];
  limit?: number;
  style?: CSSProperties;
}) {
  // Filter before applying the limit, so empty collections never use up
  // slots that non-empty ones further down the list could have filled.
  const items = (collections || []).filter(
    (c) => c && c.slug?.trim() && c.title?.trim() && (typeof c.count !== 'number' || c.count > 0),
  );
  const shown = limit && limit > 0 ? items.slice(0, limit) : items;
  if (!shown.length) return null;
  const heading = title?.trim();
  const sub = text?.trim();
  return (
    <section style={style} aria-label={heading || 'Categories'}>
      {heading ? <h2>{heading}</h2> : null}
      {sub ? <p className="muted">{sub}</p> : null}
      <div className={styles.grid}>
        {shown.map((c, i) => (
          <Link
            key={c.id}
            href={`/s/${storeSlug}/shop?collection=${encodeURIComponent(c.slug)}`}
            className={styles.card}
            style={{'--cat-delay': `${Math.min(i, 8) * 70}ms`} as CSSProperties}
            aria-label={
              typeof c.count === 'number'
                ? `${c.title}, ${c.count} ${c.count === 1 ? 'product' : 'products'}`
                : c.title
            }
          >
            {c.image?.trim() ? (
              <span className={styles.media}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={c.image.trim()} alt="" loading="lazy" />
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
                    {c.count} {c.count === 1 ? 'product' : 'products'}
                  </span>
                ) : null}
                <span className={styles.go} aria-hidden="true">
                  Shop now →
                </span>
              </span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
