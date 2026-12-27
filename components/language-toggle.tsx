'use client';
/**
 * EN/اردو toggle + useLocale hook (mounted in storefront header and
 * seller sidebar). Persists to localStorage + cookie (server layouts
 * read the cookie for SSR chrome), sets <html lang/dir> (Urdu = rtl),
 * broadcasts `storvia-locale-change` so mounted client components
 * re-render in place, and refreshes the route so server-rendered
 * chrome (header/footer/sidebar labels) switches too.
 *
 * `initialLocale` comes from the server (cookie / store default) so
 * SSR and hydration agree; `enabled` is the seller's published
 * languages — with one language the toggle renders nothing.
 */
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LOCALES, LOCALE_COOKIE, isLocale, localeDir, localeName, resolveLocale, t, type LabelKey, type Locale } from '@/lib/i18n';

const EVENT = 'storvia-locale-change';

function readLocale(): Locale | null {
  try {
    const v = localStorage.getItem(LOCALE_COOKIE);
    return isLocale(v) ? v : null;
  } catch { return null; }
}
function applyLocale(l: Locale) {
  document.documentElement.lang = l;
  document.documentElement.dir = localeDir(l);
}
export function setLocale(l: Locale) {
  try {
    localStorage.setItem(LOCALE_COOKIE, l);
    document.cookie = `${LOCALE_COOKIE}=${l};path=/;max-age=31536000;samesite=lax`;
  } catch { /* private mode: still apply for this page */ }
  applyLocale(l);
  window.dispatchEvent(new CustomEvent<Locale>(EVENT, { detail: l }));
}

/** Current locale + bound translator: const {locale, t} = useLocale(); t('orders') */
export function useLocale(initialLocale: Locale = 'en'):
  { locale: Locale; t: (key: LabelKey, vars?: Record<string, string | number>) => string } {
  const [locale, setState] = useState<Locale>(initialLocale);
  useEffect(() => {
    // A saved choice beats the server default (e.g. store default Urdu
    // but this shopper picked English on another store).
    const saved = readLocale();
    // Server layouts stamp the resolved locale on <html> via inline
    // script before hydration; trust it over the 'en' default so a
    // store whose default language is Urdu renders Urdu checkout too.
    const stamped = isLocale(document.documentElement.lang) ? document.documentElement.lang as Locale : null;
    const initial = saved ?? stamped ?? initialLocale;
    setState(initial); applyLocale(initial);
    const onChange = (e: Event) => setState((e as CustomEvent<Locale>).detail);
    window.addEventListener(EVENT, onChange);
    return () => window.removeEventListener(EVENT, onChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { locale, t: (key, vars) => t(key, locale, vars) };
}

export default function LanguageToggle({ initialLocale = 'en', enabled = ['en', 'ur-Latn', 'ur'], fg }:
  { initialLocale?: Locale; enabled?: Locale[]; fg?: string }) {
  const { locale } = useLocale(initialLocale);
  const router = useRouter();
  if (enabled.length < 2) return null;
  // Cycle in LOCALES order: English -> Roman Urdu -> اردو -> English,
  // skipping languages the seller has not published.
  const order = LOCALES.filter(l => enabled.includes(l));
  const next: Locale = order[(order.indexOf(locale) + 1) % order.length] ?? order[0];
  if (!next || next === locale) return null;
  return (
    <button
      type="button"
      lang={next}
      onClick={() => { setLocale(next); router.refresh(); }}
      aria-label={`Zuban badlein — ${localeName[next]} mein dekhein`}
      title={`Zuban badlein — ${localeName[next]}`}
      style={{
        padding: '8px 16px', borderRadius: 999, cursor: 'pointer', minHeight: 52, lineHeight: 1.7,
        border: '1px solid rgba(0,0,0,.18)', background: 'rgba(255,255,255,.6)',
        color: fg, backdropFilter: 'blur(8px)', fontSize: 13, fontWeight: 600,
        flex: 'none', whiteSpace: 'nowrap', overflow: 'visible',
        fontFamily: next === 'ur' ? "'Noto Nastaliq Urdu', serif" : undefined,
      }}
    >
      Zuban: {localeName[next]}
    </button>
  );
}

export { resolveLocale };
