import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon } from './ui';
import { resolveEmptyState, type EmptyKind } from '@/lib/empty-states';
import styles from './empty-state.module.css';

/**
 * Shared empty state (complete100/096) — server-safe (no hooks), so it can
 * be dropped into server pages, client lists and table cells alike.
 *
 *   <EmptyState kind="orders" action={{ label: 'View store', href: url }} />
 *   <EmptyState kind="products" filtered={items.length > 0}
 *               action={{ label: 'Clear filters', onClick: clear }} />
 *
 * `filtered` switches to "no matches" copy (see lib/empty-states).
 * `compact` fits inside a card/table panel; `bare` drops the glass panel
 * when the parent already provides one. Extra content (e.g. a
 * did-you-mean link) goes in children, between copy and actions.
 */
export type EmptyAction =
  | { label: string; href: string; onClick?: never }
  | { label: string; onClick: () => void; href?: never };

const EXTRA_PATHS: Record<string, string> = {
  search: 'M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.3-4.3',
  heart: 'M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.6l-1-1a5.5 5.5 0 00-7.8 7.8l1 1L12 21.2l7.8-7.8 1-1a5.5 5.5 0 000-7.8z',
  inbox: 'M22 12h-6l-2 3h-4l-2-3H2M5.5 5.1L2 12v6a2 2 0 002 2h16a2 2 0 002-2v-6l-3.5-6.9A2 2 0 0016.7 4H7.3a2 2 0 00-1.8 1.1z',
};

function EmptyIcon({ name }: { name: string }) {
  const d = EXTRA_PATHS[name];
  if (!d) return <Icon name={name} size={26} />;
  return (
    <svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export function EmptyState({
  kind = 'generic', filtered: rawFiltered = false, title: rawTitle, description: rawDescription, icon: rawIcon,
  action, secondaryAction, compact: rawCompact = false, bare: rawBare = false, headingLevel = 3, children,
}: {
  kind?: EmptyKind | string;
  filtered?: boolean;
  title?: string;
  description?: string;
  icon?: string;
  action?: EmptyAction;
  secondaryAction?: EmptyAction;
  compact?: boolean;
  bare?: boolean;
  /** Heading tag for the title — use 2 when the empty state is the page's main section (default 3, inside panels). */
  headingLevel?: 2 | 3 | 4;
  children?: ReactNode;
}) {
  // dec30-next81: filtered:'false' = "No matches" jhoot; object title/label crash
  const s = resolveEmptyState(typeof kind==='string'?kind:'generic', {
    filtered: rawFiltered===true,
    title: typeof rawTitle==='string'?rawTitle:undefined,
    description: typeof rawDescription==='string'?rawDescription:undefined,
    icon: typeof rawIcon==='string'?rawIcon:undefined });
  const compact=rawCompact===true, bare=rawBare===true;
  // dec29-next77: javascript:/data: action href tappable link ban jata tha
  const safeHref = (h: unknown) => typeof h === 'string' && (/^(\/(?![/\\]))/.test(h.trim()) || /^https:\/\//i.test(h.trim()) || /^#/.test(h.trim())) ? h.trim() : '';
  const renderAction = (a: EmptyAction, primary: boolean) =>
    !a||typeof a.label!=='string'||!a.label.trim() ? null :
    a.href && safeHref(a.href) ? (
      <Link key={a.label} className={primary ? 'btn' : 'btn secondary'} href={safeHref(a.href)}>{a.label}</Link>
    ) : a.href ? null : (
      <button key={a.label} type="button" className={primary ? 'btn' : 'btn secondary'} onClick={a.onClick}>{a.label}</button>
    );
  return (
    <div role="status" className={`${styles.wrap}${compact ? ` ${styles.compact}` : ''}${bare ? ` ${styles.bare}` : ''}`}>
      <div className={styles.icon} aria-hidden="true"><EmptyIcon name={s.icon} /></div>
      {headingLevel === 2 ? <h2 className={styles.title}>{s.title}</h2> : headingLevel === 4 ? <h4 className={styles.title}>{s.title}</h4> : <h3 className={styles.title}>{s.title}</h3>}
      <p className={styles.desc}>{s.description}</p>
      {children}
      {(action || secondaryAction) && (
        <div className={styles.actions}>
          {action && renderAction(action, true)}
          {secondaryAction && renderAction(secondaryAction, false)}
        </div>
      )}
    </div>
  );
}
