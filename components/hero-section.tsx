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

export function HeroSection({ section, theme, storeSlug }: { section: any; theme: any; storeSlug: string }) {
  const s = section || {};
  const set = (s.settings && typeof s.settings === 'object') ? s.settings : {};
  const shop = `/s/${storeSlug}/shop`;
  const isHero = s.type === 'hero';
  const rawTitle = (s.title && s.title !== 'Hero' && s.title !== 'Banner') ? s.title : (theme.heroTitle || s.title || '');
  const title = !rawTitle || rawTitle === 'Welcome' || rawTitle === 'Welcome to our store' ? 'Hamari dukaan mein khush aamdeed' : rawTitle;
  const rawText = s.text || (isHero ? theme.heroText : '');
  const text = rawText === 'Quality products, honest prices.' || rawText === 'Quality products, honest prices, fast delivery.' ? 'Achhi cheezein, sahi qeematein, tez delivery.' : rawText;
  const image = s.image || theme.heroImage || '';
  const align = ['left', 'center', 'right'].includes(set.align) ? set.align : undefined;
  const overlay = Math.min(90, Math.max(0, Number(set.overlay) || 0));
  // Exact platform default (incl. stored) reads Roman for the shopper;
  // a seller's own wording is never rewritten.
  const rawBtn = String(set.buttonText || '').trim();
  const btnText = !rawBtn || rawBtn === 'Shop now' ? 'Abhi shopping karein' : rawBtn;
  const secText = String(set.secondaryText || '').trim();

  return (
    <section
      className="store-hero"
      style={{
        marginBottom: 44, maxWidth: '100%', overflow: 'hidden',
        minHeight: HEIGHTS[set.height] || (isHero ? undefined : '300px'),
        ...(image ? {} : { background: `linear-gradient(120deg, ${theme.primary || '#111827'}, ${theme.accent || '#6d28d9'})` }),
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
        {set.eyebrow && (
          <span style={{ display: 'inline-block', fontSize: 12, fontWeight: 800, letterSpacing: '.22em', textTransform: 'uppercase', padding: '6px 14px', borderRadius: 999, border: '1px solid rgba(255,255,255,.55)', background: 'rgba(0,0,0,.25)', marginBottom: 16 }}>
            {set.eyebrow}
          </span>
        )}
        <h1 style={{ overflowWrap: 'break-word' }}>{title}</h1>
        {text && <p style={{ fontSize: 18, maxWidth: 'min(560px, 100%)', overflowWrap: 'break-word', ...(align === 'center' ? { marginLeft: 'auto', marginRight: 'auto' } : {}) }}>{text}</p>}
        {(set.hideButton !== '1' || secText) && (
          <div className="row" style={{ gap: 12, flexWrap: 'wrap', ...(align === 'center' ? { justifyContent: 'center' } : align === 'right' ? { justifyContent: 'flex-end' } : {}) }}>
            {set.hideButton !== '1' && <Link className="btn" href={safeHref(set.buttonLink, shop)} style={{ background: theme.accent }}>{btnText}</Link>}
            {secText && <Link className="btn secondary" href={safeHref(set.secondaryLink, shop)}>{secText}</Link>}
          </div>
        )}
      </div>
    </section>
  );
}
