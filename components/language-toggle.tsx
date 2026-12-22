'use client';
/**
 * Agent 109 — minimal EN/اردو toggle + useLocale hook.
 * Persists to localStorage + cookie (so server pages can read it later),
 * sets <html lang/dir> (Urdu = rtl), and broadcasts `storvia-locale`
 * so any mounted component using useLocale() re-renders in place.
 * Drop <LanguageToggle/> into a sidebar/header; no other wiring needed.
 */
import { useEffect, useState } from 'react';
import { LOCALE_COOKIE, localeDir, localeName, resolveLocale, t, type LabelKey, type Locale } from '@/lib/i18n';

const EVENT = 'storvia-locale-change';

function readLocale(): Locale {
  try { return resolveLocale(localStorage.getItem(LOCALE_COOKIE)); } catch { return 'en'; }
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
export function useLocale(): { locale: Locale; t: (key: LabelKey) => string } {
  const [locale, setState] = useState<Locale>('en');
  useEffect(() => {
    const initial = readLocale();
    setState(initial); applyLocale(initial);
    const onChange = (e: Event) => setState((e as CustomEvent<Locale>).detail);
    window.addEventListener(EVENT, onChange);
    return () => window.removeEventListener(EVENT, onChange);
  }, []);
  return { locale, t: (key) => t(key, locale) };
}

export default function LanguageToggle() {
  const { locale } = useLocale();
  const next: Locale = locale === 'en' ? 'ur' : 'en';
  return (
    <button
      type="button"
      onClick={() => setLocale(next)}
      aria-label={`Switch language to ${localeName[next]}`}
      title={localeName[next]}
      style={{
        padding: '6px 12px', borderRadius: 999, cursor: 'pointer',
        border: '1px solid rgba(0,0,0,.15)', background: 'rgba(255,255,255,.6)',
        backdropFilter: 'blur(8px)', fontSize: 13, fontWeight: 600,
      }}
    >
      {locale === 'en' ? 'اردو' : 'English'}
    </button>
  );
}
