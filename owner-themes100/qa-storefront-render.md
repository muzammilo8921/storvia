# QA — storefront render (6 full themes)

## Render path under test
- Route: `app/s/[storeSlug]/page.tsx` (`force-dynamic`) → `components/full-theme-home.tsx:FullThemeHome`
  + extra seller sections (types not in `covered={hero,featured,collections,products,newsletter,banner,slideshow}`).
- Chrome: `app/s/[storeSlug]/layout.tsx` wraps `.sv-storefront.theme-<preset>.cardstyle-*.headerstyle-*`
  (inline `--sv-accent/--sv-primary/--sv-surface/--sv-muted/--sv-radius`) + `StoreHeader`/`StoreFooter`
  from `components/store-chrome.tsx`, `AnnouncementBar`, optional `CountdownBar`/`WhatsAppButton`.
- Styles: `app/s/[storeSlug]/full-themes.css` (`.ft-*`, per-theme `.theme-<preset> .ft-*`) and
  `storefront-home.css`; presets defined in `lib/themes.ts` (`minimal,bold,elegant,fresh,luxe,rose`).
- Images must already exist: `public/themes/{minimal,bold,elegant,fresh,luxe,rose}.webp`,
  fallbacks `/products/{classic-t-shirt,wireless-headphones,ceramic-vase-set,vitamin-c-serum}.webp`.

## Matrix (run all, screenshot each)
For each of 6 presets × widths `360, 390, 768, 1280` on a seeded store `/s/<slug>`:
1. Exactly one each, in order: header, `.ft-hero`, `.ft-marquee`, categories `.ft-cats`,
   featured `.ft-grid`, `.ft-banner`, `.ft-quotes` (3), `.ft-news`, footer. No section empty/collapsed.
2. Distinct look: computed `--sv-accent`, `--sv-radius`, font, hero shade differ per preset;
   screenshot-diff adjacent themes (fail if only accent colour changed).
3. No bottom pill/fixed nav anywhere: no `position:fixed` bottom bar except optional WhatsApp
   button, which must not cover footer links or newsletter submit at 360px.
4. No horizontal scroll (`document.documentElement.scrollWidth <= innerWidth`), incl. marquee
   (`.ft-marquee{overflow:hidden}` + track `width:max-content`) and long store/product names.
5. Mobile: hero copy + both `.ft-btn` CTAs fully visible/tappable (≥44px), category/featured
   grids reflow at the `860px`/`420px` breakpoints in `full-themes.css`, header wraps, no overlap.

## Data-state cases (per at least minimal + luxe + rose)
- 0 products → featured falls back to 8 `.ft-cat-tall` tiles linking `/s/<slug>/shop` (not blank).
- 1 product, 8+ products (cap 8, featured-first), product with no image / broken image URL
  (`SafeImage` fallback, no broken-icon, no layout shift: fixed `aspect-ratio`).
- 0 collections → 4 `FALLBACK_CATS`; 1 and 5+ collections → capped 4, `?collection=<slug>` links work.
- Long store name + long `heroTitle/heroText`; missing hero fields → defaults render.
- Custom `theme.heroImage` (local path) honoured; missing file → falls back to `/themes/<preset>.webp`.
- Seller sections: enable testimonials + custom + faq → render once, after `.ft-home`.
  ⚠ Known risk: `testimonials` is NOT in `covered`, so an enabled testimonials section duplicates
  the built-in `.ft-quotes` — verify intended, else add `'testimonials'` to `covered` in `page.tsx`.
- Closed (`storeOpen:false`) and suspended stores still show their layout notice, not the theme.

## Animation / motion checks
- Scroll reveal: `.ft-reveal` uses `animation-timeline:view()` under `@supports`; in a browser
  without it, sections must still end fully visible (never stuck `opacity:0`) after load + scroll.
- Stagger: `.ft-cat/.ft-cell/.ft-quote` delay via `--i` (90/70/110ms) — visible cascade, no jank.
- Marquee loops seamlessly (two `.ft-marquee-set`, `translateX(-50%)`), pauses on hover.
- Hero parallax-lite zoom (`.ft-hero-img` `ft-zoom` 14s alternate) + hover lifts on cards/buttons;
  transform/opacity only, no CLS. `prefers-reduced-motion:reduce` disables all of the above.
- Keyboard: tab through header → CTAs → cards → newsletter → footer; visible focus ring each stop;
  marquee `aria-hidden`, star rating has `aria-label`, hero/banner `alt` sane, contrast AA
  (esp. `bold` black-on-`#ffd400`, `luxe` gold-on-`#111`, white hero copy over lightest theme image).

## Quick assertions (console on `/s/<slug>`, each preset)
```js
const q=s=>document.querySelectorAll(s).length;
console.assert(q('.ft-hero')===1&&q('.ft-banner')===1&&q('.ft-news')===1,'section count');
console.assert(q('.ft-cat')>=4&&q('.ft-quote')===3,'cats/quotes');
console.assert(!document.querySelector('[class*=bottom-nav],[class*=pill-nav]'),'no pill nav');
console.assert(document.documentElement.scrollWidth<=innerWidth,'no h-scroll');
[...document.images].forEach(i=>console.assert(i.complete&&i.naturalWidth>0,'img '+i.src));
```
Static greps before sign-off (no build needed for this QA pass):
```bash
grep -rn "position:fixed" app/s/\[storeSlug\] components/store-chrome.tsx   # pill-nav hunt
grep -c "theme-\(minimal\|bold\|elegant\|fresh\|luxe\|rose\)" app/s/\[storeSlug\]/full-themes.css
ls public/themes/   # exactly the 6 preset .webp files referenced by lib/themes.ts
```

## Pass criteria
All 24 matrix cells screenshot-clean, data-state cases above pass, no duplicate
hero/newsletter/testimonials, every image 200s from `public/`, animations smooth on a
mid-range Android at 390px, and switching preset in theme editor re-renders the same
complete page in the new look with zero content loss.
