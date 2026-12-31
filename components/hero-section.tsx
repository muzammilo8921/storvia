import Link from 'next/link';
import {SafeImage} from './safe-image';
import {isPublicHttpUrl,isSafeInternalPath} from '@/lib/url-guard';

/**
 * Storefront hero section (also used for banner/slideshow sections).
 * Keeps the `.store-hero` class so every theme preset (minimal/bold/elegant/
 * fresh/luxe/rose) keeps its distinct hero look from globals.css, while
 * per-section settings add real merchant control:
 *   settings.eyebrow        small badge line above the title
 *   settings.buttonText     primary CTA label   (default "Shop now")
 *   settings.buttonLink     primary CTA href    (default /s/<slug>/shop)
 *   settings.secondaryText  optional second CTA label
 *   settings.secondaryLink  optional second CTA href
 *   settings.align          left | center | right
 *   settings.height         small | medium | large | full
 *   settings.overlay        0–90 extra dark overlay % over the image
 *   settings.hideButton     "1" hides the primary CTA
 * Section `image` overrides the theme heroImage; with no image at all a
 * primary→accent gradient is used so the hero never renders blank.
 * Settings persist via the existing sections API (settings: record of strings).
 */
const HEIGHTS: Record<string, string> = { small: '300px', medium: '420px', large: '560px', full: 'calc(100vh - 120px)' };

function safeHref(href: string | undefined, fallback: string): string {
  const h = String(href || '').trim();
  if (!h) return fallback;
  // dec28-next36 (security residual): legacy stored loopback/userinfo
  // https passed the prefix test — public https only, else fallback.
  if (isSafeInternalPath(h)) return h;
  if (isPublicHttpUrl(h,{httpsOnly:true})) return h;
  return fallback;
}

export function HeroSection({ section, theme: rawTheme, storeSlug, preview }: { section: any; theme: any; storeSlug: string; preview?: boolean }) {
  // dec29-next75: corrupt section/theme (title/eyebrow object) poora
  // storefront home gira deta tha; hideButton:true par button phir bhi tha.
  const s = (section && typeof section === 'object' && !Array.isArray(section)) ? section : {};
  const theme = (rawTheme && typeof rawTheme === 'object' && !Array.isArray(rawTheme)) ? rawTheme : {};
  const txt = (v: any) => typeof v === 'string' ? v : '';
  const set = (s.settings && typeof s.settings === 'object' && !Array.isArray(s.settings)) ? s.settings : {};
  const hideButton = set.hideButton === true || set.hideButton === 1
    || (typeof set.hideButton === 'string' && ['1', 'true', 'yes', 'on'].includes(set.hideButton.trim().toLowerCase()));
  const shop = `/s/${encodeURIComponent(typeof storeSlug === 'string' ? storeSlug : '')}/shop`; // dec30-next83: slug raw href mein tha
  const safeColor = (v: any, fb: string) => typeof v === 'string' && /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%]+\)|[a-z]{3,20})$/i.test(v.trim()) ? v.trim() : fb; // dec30-next83: primary url(evil)/object gradient mein lagta tha
  const isHero = s.type === 'hero';
  const rawTitle = (txt(s.title) && s.title !== 'Hero' && s.title !== 'Banner') ? txt(s.title) : (txt(theme.heroTitle) || txt(s.title) || '');
  const title = !rawTitle || rawTitle === 'Welcome' || rawTitle === 'Welcome to our store' ? 'Hamari dukaan mein khush aamdeed' : rawTitle;
  const rawText = txt(s.text) || (isHero ? txt(theme.heroText) : '');
  const text = rawText === 'Quality products, honest prices.' || rawText === 'Quality products, honest prices, fast delivery.' ? 'Achhi cheezein, sahi qeematein, tez delivery.' : rawText;
  const image = txt(s.image) || txt(theme.heroImage) || '';
  const align = ['left', 'center', 'right'].includes(set.align) ? set.align : undefined;
  const overlay = Math.min(90, Math.max(0, Number(set.overlay) || 0));
  // Exact platform default (incl. stored) reads Roman for the shopper;
  // a seller's own wording is never rewritten.
  const rawBtn = txt(set.buttonText).trim();
  const btnText = !rawBtn || rawBtn === 'Shop now' ? 'Abhi shopping karein' : rawBtn;
  const secText = txt(set.secondaryText).trim();

  return (
    <section
      className="store-hero"
      style={{
        marginBottom: 48, maxWidth: '100%', overflow: 'hidden',
        minHeight: HEIGHTS[set.height] || (isHero ? undefined : '300px'),
        ...(image ? {} : { background: `linear-gradient(120deg, ${safeColor(theme.primary, '#111827')}, ${safeColor(theme.accent, '#6d28d9')})` }),
        ...(align ? { justifyContent: align === 'center' ? 'center' : align === 'right' ? 'flex-end' : 'flex-start' } : {}),
      }}
    >
      {/* Decorative background (title is the <h1> below): empty alt avoids a
          duplicate screen-reader announcement. The hero image is usually the
          LCP element, so fetch it first; banner/slideshow reuse stays low. */}
      {image && <SafeImage className="bg" src={image} fallback="/themes/minimal.webp" alt="" loading="eager" decoding="async" sizes="100vw" fetchPriority={isHero ? 'high' : 'low'} style={{ objectPosition: 'center' }} />}
      <div className="shade" />
      {overlay > 0 && <div style={{ position: 'absolute', inset: 0, background: `rgba(0,0,0,${overlay / 100})` }} />}
      <div className="content" style={align ? { textAlign: align as any, ...(align === 'center' ? { marginLeft: 'auto', marginRight: 'auto' } : {}) } : undefined}>
        {txt(set.eyebrow) && (
          <span style={{ display: 'inline-block', fontSize: 13, fontWeight: 800, letterSpacing: '.22em', textTransform: 'uppercase', padding: '8px 16px', borderRadius: 999, border: '1px solid rgba(255,255,255,.55)', background: 'rgba(0,0,0,.25)', marginBottom: 16 }}>
            {txt(set.eyebrow)}
          </span>
        )}
        <h1 style={{ overflowWrap: 'break-word' }}>{title}</h1>
        {text && <p style={{ fontSize: 16, maxWidth: 'min(560px, 100%)', overflowWrap: 'break-word', ...(align === 'center' ? { marginLeft: 'auto', marginRight: 'auto' } : {}) }}>{text}</p>}
        {(!hideButton || secText) && (
          <div className="row" style={{ gap: 16, flexWrap: 'wrap', ...(align === 'center' ? { justifyContent: 'center' } : align === 'right' ? { justifyContent: 'flex-end' } : {}) }}>
            {/* Customize preview: inert CTAs like every other section
                button — live links here were focusable dead ends
                (editor capture swallows the click) with a shopper
                URL on hover/right-click (next139 probe). */}
            {!hideButton && (preview
              ? <span className="btn" data-preview-link style={{ background: safeColor(theme.accent, '#6d28d9') }}>{btnText.slice(0, 80)}</span>
              : <Link className="btn" href={safeHref(set.buttonLink, shop)} style={{ background: safeColor(theme.accent, '#6d28d9') }}>{btnText.slice(0, 80)}</Link>)}
            {secText && (preview
              ? <span className="btn secondary" data-preview-link>{secText.slice(0, 80)}</span>
              : <Link className="btn secondary" href={safeHref(set.secondaryLink, shop)}>{secText.slice(0, 80)}</Link>)}
          </div>
        )}
      </div>
    </section>
  );
}
