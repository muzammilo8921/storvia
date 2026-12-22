# QA — Performance (owner login + 6 full themes)

Scope: `/owner-login`→`/owner`, `/s/[storeSlug]` themes
`minimal|bold|elegant|fresh|luxe|rose`. Budgets (mobile, Slow 4G,
Moto-class): LCP ≤2.5s, CLS ≤0.1, INP ≤200ms, JS ≤170kB gzip/route,
hero image ≤120kB, total images above fold ≤200kB. Fail = blocker.

## Current state found (verify, don't regress)
- `next.config.mjs`: `compress`, AVIF/WebP, `minimumCacheTTL:86400`,
  deviceSizes 360…1920, image cache headers — good; keep.
- BUT rendering uses raw `<img>`/`SafeImage` (`components/full-theme-home.tsx:37,58,72,77`,
  `components/product-card.tsx:9`, `app/s/[storeSlug]/page.tsx` sections),
  so `next/image` resizing/AVIF never runs. `public/themes/*.webp`
  total 468kB, `public/products/` 836kB (denim-jacket 129kB) served as-is.
- `app/layout.tsx` imports 11 global CSS files (`globals.css` 41kB +
  typography/responsive/animations/accessibility/light-glass-cards/
  light-tables/spacing/buttons-pill/hover-polish/optimize…) on EVERY
  route incl. `/owner-login` and storefronts. Storefront adds
  `storefront-home.css` (11kB) + `full-themes.css` (10kB).
- `app/s/[storeSlug]/page.tsx` + `layout.tsx`: `force-dynamic`,
  `getStore()` called in metadata+layout+page, products `take:24`
  (+ bound-collection query) though theme shows ≤8; pixels/trackers
  (`PixelScripts,FunnelTracker,TikTokPixelConnect`) render in layout.
- Animations in `full-themes.css`: `.ft-hero-img{animation:ft-zoom 14s
  infinite alternate}` (full-viewport scale = constant repaint),
  `.ft-marquee-track` infinite, `animation-timeline:view()` reveals,
  many `backdrop-filter:blur(8–18px)` (glass) — main mobile jank risk.

## Fixes — themes (`components/full-theme-home.tsx`, `full-themes.css`)
1. Hero is LCP: one image only, `fetchPriority="high"`, `loading="eager"`,
   explicit `width/height` (or `aspect-ratio` on `.ft-hero`), preload it:
   `<link rel="preload" as="image" href={/themes/${preset}.webp} fetchPriority="high"/>`
   in `app/s/[storeSlug]/page.tsx`. Banner reusing same `/themes/<key>.webp`
   (line 77) must NOT be a second download — reuse cache or use a
   `/products/*.webp`; never preload below-fold images.
2. All non-hero imgs: `loading="lazy" decoding="async" fetchPriority="low"`
   + fixed `aspect-ratio` boxes (`.ft-cat{aspect-ratio:4/5}` already;
   add same to product/banner/testimonial imgs) → CLS≈0. Cap featured
   to 8, categories to 6 in query/render; don't ship 24 products' HTML.
3. Prefer `next/image` for `/themes/*,/products/*` with
   `sizes="(max-width:640px) 100vw, 50vw"` (hero), `sizes="50vw"` cards;
   if `SafeImage` stays, add `srcSet` manually. No external image hosts.
4. Animation rules: animate only `transform/opacity`. Kill infinite
   `ft-zoom` on mobile / pause off-screen:
   `@media(max-width:640px){.ft-hero-img{animation:none}}` and
   `@media(prefers-reduced-motion:reduce){.ft-*{animation:none!important}}`
   (extend existing line ~119). Marquee: `will-change:transform` on
   track only, duplicate content `aria-hidden`, pause on hover/touch.
   Reveal: keep CSS `animation-timeline:view()` (zero JS) with
   `@supports` fallback visible-by-default — never JS IntersectionObserver
   per card, never hide content if JS/CSS timeline unsupported.
5. Glass budget: `backdrop-filter` only on header + hero CTA + cat label;
   ≤3 blurred layers visible at once, blur ≤12px mobile. Cards/testimonials
   use translucent `background` without blur. No blur + infinite animation
   on same element.
6. Fonts: `googleFontsHref` in `app/s/[storeSlug]/layout.tsx` — add
   `preconnect` to fonts.gstatic.com, `display=swap`, max 2 families/
   3 weights per theme; inline `<style>` theme vars stay (cheap).

## Fixes — owner login / dashboard
7. `/owner-login` (`app/owner-login/page.tsx`, `owner-login.css` 3.1kB,
   `components/owner-login-form.tsx`): must not load storefront/theme/
   dashboard CSS or charts. Audit route bundle; move panel-only CSS out
   of `app/layout.tsx` globals into `app/owner/layout.tsx` /
   `app/dashboard` imports. Target: login route JS ≤90kB gzip, no image
   >60kB, OTP step is same-page state (no extra route fetch).
8. `/owner` sidebar shell (`app/owner/layout.tsx`, `owner-sidebar.tsx`):
   prefetch sidebar links (`<Link prefetch>` default in prod), keep
   `app/owner/loading.tsx` skeleton matching layout (no CLS), charts
   (`owner-charts.tsx`) via `next/dynamic({ssr:false})` only on
   analytics/revenue pages, tables paginate (≤25 rows) — check
   `app/owner/users|stores|orders/page.tsx` row counts.
9. Auth latency: `getUser()`+redirect in owner-login page and
   `app/api/auth/owner-login/route.ts` — one DB lookup per check, no
   N+1, bcrypt cost ≤10, OTP send async (don't block verify response
   on SMTP). Non-owner reject must be as fast as success (no timing leak,
   no extra queries). Never cache authenticated `/owner*` HTML.

## Data / caching
10. Wrap `getStore` (`lib/store.ts`) in React `cache()` so metadata+
    layout+page = 1 query/request. Add `select:` to product/collection
    queries (id,title,price,image,slug,featured only).
11. Storefront: consider `revalidate=60` + tag invalidation on theme/
    product edit instead of `force-dynamic` everywhere; if kept dynamic,
    set `Cache-Control: private,no-store` only where cart/account data
    appears. Static assets: bump `/themes,/products` to
    `max-age=31536000,immutable` only if filenames are versioned on change.
12. Pixels/trackers: `next/script strategy="lazyOnload"` (or
    `afterInteractive` max), never in `<head>` blocking; verify no pixel
    loads on `/owner-login` or `/owner/*`.

## QA checklist (each theme × 360×740 + 412×915, and owner flow)
- [ ] Lighthouse mobile ×6 themes + `/owner-login` + `/owner`: record
      LCP/CLS/INP/TBT; LCP element = hero img (themes) / heading (login).
- [ ] Network: hero requested once, first; below-fold imgs lazy (scroll
      test); no `/themes/*.webp` for non-active presets; no bottom-pill
      menu DOM/CSS shipped.
- [ ] Scroll full page: 60fps, no long task >50ms from marquee/parallax;
      test with CPU 4× throttle; animations replay-free (no re-trigger jank).
- [ ] `prefers-reduced-motion` + JS disabled: all sections visible, usable.
- [ ] Owner: cold `/owner-login` → OTP → `/owner` sidebar TTI; wrong/
      non-owner login error <1s; repeat visit while authed redirects
      server-side with no login flash.
- [ ] Regression: `grep -R "backdrop-filter" app/s/[storeSlug]/full-themes.css`
      count ≤ agreed budget; bundle diff vs previous build attached to PR.
