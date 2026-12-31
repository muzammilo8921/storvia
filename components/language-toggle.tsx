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
  // dec29-next66: alag try — localStorage band (private mode) par cookie
  // bhi ruk jati thi, refresh par zuban wapas purani ho jati thi.
  try { localStorage.setItem(LOCALE_COOKIE, l); } catch { /* cookie phir bhi */ }
  try { document.cookie = `${LOCALE_COOKIE}=${l};path=/;max-age=31536000;samesite=lax`; } catch { /* is page par lag gayi hai */ }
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
    const initial = saved ?? stamped ?? (isLocale(initialLocale) ? initialLocale : 'en'); // dec30-next79: garbage initial cookie mein ja kar refresh loop banata tha
    setState(initial); applyLocale(initial);
    const onChange = (e: Event) => setState((e as CustomEvent<Locale>).detail);
    window.addEventListener(EVENT, onChange);
    return () => window.removeEventListener(EVENT, onChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { locale, t: (key, vars) => t(key, locale, vars) };
}

export default function LanguageToggle({ initialLocale: rawInitial = 'en', enabled = ['en', 'ur-Latn', 'ur'], fg: rawFg }:
  { initialLocale?: Locale; enabled?: Locale[]; fg?: string }) {
  const fg = typeof rawFg === 'string' ? rawFg : undefined;
  // dec30-next79: enabled object page gira deta tha; garbage initial par
  // koi zuban pressed nahi thi aur clamp refresh loop chalata tha.
  const enabledList = Array.isArray(enabled) ? enabled.filter(isLocale) : [];
  const order = LOCALES.filter(l => enabledList.includes(l));
  const initialLocale: Locale = isLocale(rawInitial) && order.includes(rawInitial) ? rawInitial : (order[0] ?? 'en');
  const { locale } = useLocale(initialLocale);
  const router = useRouter();
  // A choice saved on another store must not leak into a store that does
  // not publish that language: client chrome (checkout) would render a
  // language the seller turned off while SSR header/footer stayed on the
  // store default. Clamp back to the server-resolved locale once.
  useEffect(() => {
    if (order.length && !order.includes(locale)) { setLocale(initialLocale); router.refresh(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale]);
  if (order.length < 2) return null;
  const current = order.includes(locale) ? locale : initialLocale;
  // All published languages visible at once, current one pressed: the old
  // single cycling button labelled the NEXT language ("Zuban: Roman Urdu"
  // while the page was English), so shoppers could not tell which zuban
  // was on, and Roman -> English took two taps through اردو. One tap now.
  const short: Record<Locale, string> = { en: 'English', 'ur-Latn': 'Roman Urdu', ur: 'اردو' };
  return (
    <span role="group" aria-label="Zuban chunein / Choose language"
      style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 4, maxWidth: '100%' }}>
      {order.map(l => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={l === current}
          aria-label={`${localeName[l]}${l === current ? ' — abhi yehi zuban hai' : ' mein dekhein'}`}
          title={localeName[l]}
          onClick={() => { if (l !== current) { setLocale(l); router.refresh(); } }}
          style={{
            padding: '8px 12px', borderRadius: 999, cursor: 'pointer', minHeight: 52, lineHeight: 1.7,
            border: l === current ? '2px solid currentColor' : '1px solid rgba(0,0,0,.18)',
            background: l === current ? 'rgba(255,255,255,.92)' : 'rgba(255,255,255,.45)',
            color: fg, backdropFilter: 'blur(8px)', fontSize: l === 'ur' ? 17 : 13,
            fontWeight: l === current ? 800 : 600,
            flex: 'none', whiteSpace: 'nowrap', overflow: 'visible',
            fontFamily: l === 'ur' ? "'Noto Nastaliq Urdu', serif" : undefined,
          }}
        >
          {short[l]}
        </button>
      ))}
    </span>
  );
}

export { resolveLocale };
