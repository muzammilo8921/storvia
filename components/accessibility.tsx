'use client';
/**
 * Storvia accessibility primitives (Agent 108).
 *
 *   <SkipLink/>                 first tab stop, jumps to #main-content
 *                               (mounted once in app/layout.tsx)
 *   <VisuallyHidden>…</…>       screen-reader-only text
 *   <LiveRegion message={…}/>   polite/assertive announcements
 *   announce('Saved')           imperative version of the above
 *   <Field label hint error>    wires label htmlFor + aria-describedby
 *                               + aria-invalid around one form control
 *   useReducedMotion()          boolean, live-updates with OS setting
 *
 * Styles live in app/accessibility.css (.sr-only, .sv-skip-link, …).
 */
import React, { useEffect, useId, useState } from 'react';
import { useLocale } from './language-toggle';

/** Bypass-blocks link (WCAG 2.4.1). Target is the wrapper in app/layout.tsx. */
export function SkipLink({ href = '#main-content', children }:
  { href?: string; children?: React.ReactNode }) {
  const { t } = useLocale();
  // next123 zohaib: #main-content wraps header+footer too, so the
  // default jump skipped nothing on pages with their own <main>
  // (docs/blog also had a second skip link tabbed right after).
  // Land on the page's <main> when there is one; href stays as the
  // no-JS fallback.
  const onClick = (e: React.MouseEvent) => {
    const main = document.querySelector('main');
    if (!main) return;
    e.preventDefault();
    if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
    main.focus({ preventScroll: true });
    main.scrollIntoView();
  };
  return <a className="sv-skip-link" href={href} onClick={onClick}>{children ?? t('skipToContent')}</a>;
}

export function VisuallyHidden({ children, as: Tag = 'span' }:
  { children: React.ReactNode; as?: 'span' | 'div' | 'p' }) {
  return <Tag className="sr-only">{children}</Tag>;
}

/* ---- Live announcements -------------------------------------------------
   One persistent region per politeness so screen readers reliably pick
   up changes (mounting a fresh aria-live node with text often misses). */
let politeEl: HTMLElement | null = null;
let assertiveEl: HTMLElement | null = null;
function region(assertive: boolean): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const cached = assertive ? assertiveEl : politeEl;
  if (cached && document.contains(cached)) return cached;
  const el = document.createElement('div');
  el.className = 'sr-only';
  el.setAttribute('aria-live', assertive ? 'assertive' : 'polite');
  el.setAttribute('aria-atomic', 'true');
  el.setAttribute('role', assertive ? 'alert' : 'status');
  document.body.appendChild(el);
  if (assertive) assertiveEl = el; else politeEl = el;
  return el;
}
/** Announce to screen readers without moving focus, e.g. after save/cart add. */
export function announce(message: string, opts?: { assertive?: boolean }) {
  const el = region(!!opts?.assertive);
  if (!el) return;
  el.textContent = '';
  // Clear-then-set on next frame so repeated identical messages re-announce.
  requestAnimationFrame(() => { el.textContent = message; });
}

/** Declarative live region: re-announces whenever `message` changes. */
export function LiveRegion({ message, assertive = false }:
  { message: string; assertive?: boolean }) {
  return (
    <div className="sr-only" aria-live={assertive ? 'assertive' : 'polite'}
      aria-atomic="true" role={assertive ? 'alert' : 'status'}>{message}</div>
  );
}

/* ---- Field: label + hint + error wiring ---------------------------------
   <Field label="Store name" hint="Shown to customers" error={err}>
 *   <input className="input" … />
 * </Field>
   Clones the single child control adding id, aria-describedby (hint and/or
   error) and aria-invalid when error is set. Existing child props win. */
export function Field({ label, hint, error, required, children }: {
  label: React.ReactNode; hint?: React.ReactNode; error?: string | null;
  required?: boolean; children: React.ReactElement<any>;
}) {
  const uid = useId().replace(/:/g, '');
  const id = (children.props as any).id || `sv-field-${uid}`;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId, (children.props as any)['aria-describedby']]
    .filter(Boolean).join(' ') || undefined;
  return (
    <div>
      <label htmlFor={id}>
        {label}{required && <span aria-hidden="true"> *</span>}
        {required && <VisuallyHidden> (required)</VisuallyHidden>}
      </label>
      {React.cloneElement(children, {
        id,
        'aria-describedby': describedBy,
        'aria-invalid': error ? true : (children.props as any)['aria-invalid'],
        required: required ?? (children.props as any).required,
      })}
      {hint && <p className="field-hint" id={hintId}>{hint}</p>}
      {error && <p className="field-error" id={errorId} role="alert">{error}</p>}
    </div>
  );
}

/** True when the user prefers reduced motion; updates if the OS setting flips. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const on = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}
