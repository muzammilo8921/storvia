# 28 — Theme performance: images, CSS, zero layout shift, full-bleed hero loading

Scope: storefront themes only (`minimal/bold/elegant/fresh/luxe/rose` + merchant
customisation of them). Spec for the integrator; no code changed by this agent.
Stack facts it builds on: Next 15 / React 19, Vercel, merchant images rendered as
plain `<img>` (`next.config.mjs` deliberately has `remotePatterns: []` so
`/_next/image` can never be used as an SSRF proxy — **keep that**; optimisation
must happen at upload time or via `srcset`, not via the Next image optimizer).

## 1. Budgets (acceptance gates, p75 field / lab equivalent)

| Metric | Gate | Stretch |
|---|---|---|
| LCP (Moto G-class, Slow 4G, cold cache) | ≤ 2.5 s | ≤ 1.8 s |
| CLS (whole session, incl. font swap + late images) | ≤ 0.05 | 0.00–0.02 |
| INP | ≤ 200 ms | ≤ 150 ms |
| Hero image transferred (mobile / desktop) | ≤ 120 KB / ≤ 200 KB | ≤ 80 / ≤ 140 KB |
| Above-the-fold transfer (HTML+CSS+fonts+hero+logo) | ≤ 400 KB | ≤ 300 KB |
| Storefront CSS, gzipped, per page | ≤ 45 KB total | ≤ 30 KB |
| Critical (render-blocking) CSS | ≤ 15 KB gz | ≤ 10 KB gz |
| Webfonts | ≤ 2 families, ≤ 4 files, ≤ 90 KB total | system/1 family |
| `fetchpriority="high"` images per page | exactly 1 (the LCP image) | — |
| Infinite animations running above the fold | ≤ 1, transform/opacity only | 0 on mobile |

Fail the round if any preset, with a merchant hero, breaks LCP/CLS on
360×740 or 390×844 throttled. Desktop-only passes do not count.

## 2. Current state (measured in repo, 24 Dec 2026) — what to fix

Good already, keep: preset hero WebPs are 47–122 KB; most below-fold images are
`loading="lazy" decoding="async"`; category tiles reserve `aspect-ratio: 4/5`
with absolute-filled images; product cards carry `width/height` (800×600);
`HeroSection` (section-based hero) sets `fetchPriority="high"`; `compress: true`.

Problems, in impact order:

1. **CSS weight.** `app/s/[storeSlug]/full-themes.css` is **203 KB / 3,541 lines
   containing all six themes**, imported on every storefront home (and by the
   theme editor). A shopper on `minimal` downloads/parses bold+elegant+fresh+
   luxe+rose too. On top, `app/layout.tsx` imports 14 global sheets
   (~132 KB uncompressed: globals, typography, responsive, animations,
   accessibility, rtl, light-glass-cards, light-tables, spacing, buttons-pill,
   hover-polish, optimize, ui-fix, ui-arrange) on **every** route, so a
   storefront also pays for dashboard table/glass/UI-fix CSS. Storefront home
   CSS ≈ 347 KB uncompressed before minify/gzip. This is render-blocking and
   delays first paint of the hero text — likely the single biggest LCP cost
   after the hero image itself.
2. **Full-theme hero is not prioritised.** `components/full-theme-home.tsx`
   renders the hero `SafeImage` with `loading="eager"` but **no
   `fetchPriority="high"`, no preload, no `srcset/sizes`, no width/height**.
   It competes with the header logo (eager by default in `store-chrome.tsx`),
   the Google Fonts stylesheet, pixel scripts and every other eager resource.
   The section hero (`hero-section.tsx`) does this right; the full-theme home
   — the default shopper view — does not.
3. **Hero is not full-bleed.** `.ft-hero` sits inside `<main class="container">`
   (`max-width:1180px; padding:0 20px`, `paddingTop:28`), `min-height:
   min(72vh,620px)`, rounded corners. On desktop the "hero" is a card floating
   in margins; on mobile it is inset 14–20 px each side.
4. **`vh` sizing.** `72vh`/`66vh` (`.ft-hero`), `calc(100vh - 120px)`
   (`hero-section.tsx` height `full`), `minHeight:'100vh'` (storefront layout).
   Mobile browser chrome showing/hiding resizes `vh` → hero jumps, content
   below shifts (CLS + visible jank while scrolling).
5. **No responsive variants.** One file serves 360 px phones and 1920 px
   desktops. Merchant uploads are verified (`lib/image-verify.ts`, ≤40 MP) but
   never resized/transcoded (no `sharp` in deps) and their dimensions are not
   persisted, so a merchant can ship a 4 MB, 6000 px hero and every shopper
   pays for it. `data:` URLs are allowed in custom sections (base64 = +33%,
   uncacheable, unpreloadable).
6. **Reveal animation on the LCP block.** `.ft-hero` has class `ft-reveal`
   (`animation: ft-up .9s … both`, from `opacity:0; translateY(34px)`, plus
   scroll-driven `animation-timeline: view()` where supported) and the hero
   image runs an infinite 14 s `ft-zoom` scale. Starting the LCP element at
   `opacity:0` postpones its paint; continuously scaling a full-viewport
   image forces large repaints on low-end phones.
7. **Fonts swap late.** Google Fonts `<link rel=stylesheet>` is emitted inside
   the body `<div>` in `app/s/[storeSlug]/layout.tsx`, with no `preconnect`,
   `display=swap`, up to 2 families × 3 weights. Text paints in fallback,
   then reflows when the real font lands — classic CLS, worst on the hero
   headline. Urdu adds a second stylesheet the same way.
8. **Dimensionless images outside the full-theme home.** Blog hero
   (`blog/[postSlug]`: `width:100%`, no height/aspect), several
   `section-renderer.tsx` / `storefront-apps.tsx` / `categories-section.tsx` /
   `featured-collection.tsx` images, and the header logo
   (`width:header.logoWidth; maxHeight:56`, no reserved height) can all push
   content when they load or when `SafeImage` swaps to a fallback of a
   different ratio.
9. **Paint-expensive decoration.** 36 `backdrop-filter` rules in
   `full-themes.css` (glass pills/cards/badges, several above the fold),
   109 `@keyframes`, large soft `box-shadow`s, hover transitions on
   `box-shadow`. Each blurred layer over a moving hero image is a full-area
   repaint per frame on cheap GPUs.
10. **Caching.** `/themes/*` and images get `max-age=86400,
    stale-while-revalidate=604800` — fine, but filenames are unhashed so they
    can never be `immutable`; repeat visits revalidate. The mid-page banner
    reuses `/themes/<preset>.webp` (same URL as the hero — cache hit, but a
    second full-size decode/paint of the same bitmap).

## 3. Full-bleed hero: geometry (no shift, ever)

Structure (preferred): render the hero **outside** `.container`. In
`app/s/[storeSlug]/layout.tsx` / `page.tsx`, the home's first section gets a
full-width slot; everything after it stays in the container. If restructuring
is too invasive for this round, the breakout fallback is:

```css
.sv-storefront{overflow-x:clip} /* clip, not hidden: keeps position:sticky working */
.ft-hero{width:100vw;margin-inline:calc(50% - 50vw);border-radius:0}
```

`margin-inline` keeps it correct in RTL (Urdu). Never `width:100vw` without
the breakout margin, and never let it create a horizontal scrollbar
(`100vw` includes the classic scrollbar width on desktop).

Height — reserve it in CSS before any image byte arrives; the image is
absolutely filled (`position:absolute; inset:0; object-fit:cover`) so its
intrinsic size can never affect layout:

```css
.ft-hero{
  position:relative; isolation:isolate; overflow:hidden;
  min-height:min(88vh, 760px);          /* fallback */
  min-height:min(88svh, 760px);         /* svh: stable while URL bar moves */
  background:linear-gradient(120deg,var(--sv-primary),var(--sv-accent));
}
@media (max-width:640px){ .ft-hero{min-height:min(82svh,640px)} }
```

Rules:
- `svh`, never `dvh` for hero height (`dvh` resizes during scroll = shift),
  never bare `vh` without the `svh` override after it.
- If the hero must end exactly at the fold under the header, compute from
  server-known tokens, not JS measurement:
  `min-height:calc(100svh - var(--sv-chrome-h))` where `--sv-chrome-h` =
  announcement + header height, emitted inline by the layout. That requires
  announcement bar and header to have **fixed, tokenised heights** (see §6);
  if announcement text can wrap to two lines, cap it with line-clamp or drop
  the exact-fold requirement and use the `88svh` form. Do not measure with JS
  and set height after mount — that is a guaranteed shift.
- Two sanctioned variants: (a) full-bleed width, below the header (default,
  safe); (b) full-viewport with header overlaid transparently — only if the
  header space is reserved by the hero's own padding-top token and contrast
  over arbitrary merchant photos is guaranteed by the shade gradient. Variant
  (b) must not change header height on scroll (no shrink-on-scroll header
  above a hero; if shrink exists, it must be transform/overlay, not flow).
- Copy block: absolutely positioned or flex-end inside the reserved hero;
  headline uses `clamp()` sizing and a reserved `min-height` for
  kicker+headline+sub+CTA stack so a long merchant title or font swap grows
  *into* reserved space, not into the page. CTA row height fixed; buttons
  never wrap to a second line after fonts load (allow wrap from first paint
  or set `flex-wrap` + reserved two-line height on mobile).
- Shade/overlay is a CSS gradient layer (paints instantly, zero bytes) —
  text must be readable over the gradient/placeholder colour **before** the
  photo arrives, so first paint is already the final layout.
- Placeholder: hero background = theme primary→accent gradient (already the
  no-image fallback in `hero-section.tsx`) or the image's stored dominant
  colour. No spinner, no shimmer over the hero, no blur-up that changes
  geometry (a tiny inline LQIP is allowed only as a `background-image` under
  the real `<img>`, same box).

## 4. Full-bleed hero: loading (make it the LCP winner)

Exactly one prioritised image per page: whichever image is first above the
fold (full-theme hero, else first hero/banner section, else first product/
category tile). Everything else is `loading="lazy" fetchPriority="low"`.

For the hero `<img>` (server-rendered, early in the DOM — it must be in the
initial HTML, never client-fetched or behind hydration):

```html
<link rel="preload" as="image" fetchpriority="high"
      imagesrcset="hero-768.webp 768w, hero-1200.webp 1200w, hero-1920.webp 1920w"
      imagesizes="100vw">
<img src="hero-1200.webp"
     srcset="hero-480.webp 480w, hero-768.webp 768w, hero-1200.webp 1200w, hero-1920.webp 1920w"
     sizes="100vw" width="1920" height="1080" alt=""
     loading="eager" fetchpriority="high" decoding="async"
     style="object-position:50% 50%">
```

- Emit the preload from the server component that knows the hero URL
  (React 19 hoists `<link rel="preload">`; or `ReactDOM.preload()`), with
  `imagesrcset/imagesizes` identical to the `<img>` so the browser preloads
  the exact candidate it will use — a mismatched preload downloads twice.
- Merchant remote hero (https URL, no variants): still preload that URL +
  `fetchpriority="high"`, and add `<link rel="preconnect" href="<origin>">`
  for its origin only. Do not preconnect to origins not used above the fold.
- Art direction: `<picture>` with a mobile crop (`media="(max-width:640px)"`,
  3:4 or 4:5 crop) and desktop crop (16:9 / 21:9). A landscape 1920×1080
  cover-cropped into a portrait phone throws away most pixels and bytes;
  the mobile crop is where the ≤120 KB budget is won. Merchant focal point
  (`object-position` from theme settings, default `50% 50%`) applies to both.
- No reveal/opacity animation on the hero section or image; copy may animate
  `transform` only, ≤600 ms, and must be at final position if JS/CSS
  animations are disabled. Remove `ft-reveal` from `.ft-hero`.
- Kill the infinite `ft-zoom` on mobile and under
  `prefers-reduced-motion`; if kept on desktop, scale ≤1.05, `transform`
  only, and pause when off-screen (`animation-play-state` via
  IntersectionObserver or scroll-driven timeline) — a permanently repainting
  full-screen image also drains battery and competes with scrolling.
- Header logo: small, but it is discovered before the hero. Give it explicit
  `width/height`, `fetchPriority="low"` (it is ~2–4 KB at 96 px WebP; it must
  not outrank the hero). Announcement/countdown bars: server-rendered final
  height, no client mount-in.
- Pixels/analytics (Meta/TikTok/GA/GTM in layout): `strategy="lazyOnload"` /
  idle-callback injection, never render-blocking, never before the hero
  preload in `<head>`. They must not insert DOM above the fold (banners,
  chat widgets are `position:fixed` overlays or nothing).
- If there is **no** hero image (gradient hero), promote the first
  below-hero image (first category/product) to eager+high instead; if the
  headline is the LCP element, prioritise the heading font (preload woff2)
  and nothing else.

## 5. Images everywhere else

Variant pipeline (the real fix for merchant media): at upload, generate and
store renditions + metadata. Add `sharp` (server-only) or use the platform's
image CDN; keep the SSRF rule — renditions are made from bytes the server
already accepted, never by fetching arbitrary URLs at request time.

- Renditions: widths 320/480/768/1080/1440/1920 (cap at intrinsic width,
  never upscale), AVIF + WebP, quality ~70–80 (hero) / 75 (product).
  Strip EXIF, bake in orientation, keep ICC. Store `width`, `height`,
  dominant colour, and rendition URLs on the media record
  (`lib/image-verify.ts` already parses dimensions — persist them).
- Upload caps with a clear editor message: hero ≤ 8 MB / ≤ 6000 px long edge
  accepted but always re-encoded; warn in the editor when the *served*
  mobile hero would exceed 200 KB. Reject `data:` URLs for hero/product/
  category images (migrate existing ones to stored files); custom-section
  HTML images get the same treatment or a hard size cap.
- Existing remote-URL images (no renditions possible): editor probes
  `naturalWidth/Height` client-side at save time and stores them; rendering
  always uses an aspect-ratio box (below) so even unknown ratios cannot shift.
- Every `<img>` gets `width`+`height` attributes **and** CSS
  `aspect-ratio` on its slot; `display:block` (kills inline baseline gap);
  `object-fit:cover` for photographic slots, `contain` only inside a fixed
  box (logos). Fallback swap (`SafeImage`) must land in the identical box —
  the box is defined by the slot, never by the image.
- `SafeImage` is a client component, so every image on the page hydrates.
  Split it: a server-rendered plain `<img>` for the normal path (correct
  `srcset/sizes/loading/fetchPriority` passed through), with error-fallback
  handled by one tiny delegated `error` listener (capture phase) installed
  once per page that swaps `src` to the placeholder. Keep the client
  component only where interactivity truly needs it (gallery). This removes
  per-image hydration cost on grids of 8–48 products.
- Slot table (sizes must match the real grid breakpoints — update together):

| Slot | Aspect box | `sizes` | Loading |
|---|---|---|---|
| Hero (full-bleed) | reserved `svh` height | `100vw` | eager + high + preload |
| Banner / slideshow (1st slide) | 21:9 desktop, 4:3 mobile | `100vw` | lazy + low (eager+high only if it *is* the top section) |
| Category tile | 4/5 (keep) | `(max-width:640px) 50vw, 25vw` | lazy + low |
| Product card | 4/3 or 1/1 — pick one per theme, fixed | `(max-width:640px) 50vw, (max-width:1024px) 33vw, 300px` | lazy + low; first row eager+low only when no hero image |
| Product gallery main | 1/1 | `(max-width:900px) 100vw, 560px` | eager + high on product page (it is the LCP there), thumbs lazy |
| Collection banner | 21:9 / 16:9 mobile | `100vw` | eager + high on collection page |
| Blog hero | 16/9 | `(max-width:900px) 100vw, 860px` | eager + high on post page |
| Logo | fixed height box (e.g. 40 px), width auto | — (single 2× file) | eager + low |
| Avatar/quote/brand logos | fixed px box | — | lazy + low |

- Slideshows/carousels: only slide 1 in initial HTML priority path; other
  slides `loading="lazy"` and not preloaded; container height fixed by
  aspect box so slide change never resizes; autoplay transform-only.
- Video hero (if a theme offers it): poster image is the LCP (preload it as
  above), `<video muted playsinline preload="none">` swapped in after load,
  never autoplay-with-sound, respect `prefers-reduced-motion` and Save-Data
  (poster only). No video file in the critical path.
- `content-visibility:auto; contain-intrinsic-size:auto <est-height>` on
  below-fold sections (categories, featured, testimonials, newsletter) to
  skip off-screen layout/paint — with honest intrinsic-size estimates per
  section or it trades paint savings for scrollbar CLS. Verify anchor links
  and find-in-page still land correctly.
- Cache: content-hashed rendition/asset filenames →
  `Cache-Control: public, max-age=31536000, immutable`. Keep the current
  1-day+SWR only for unhashed legacy `/themes/*.webp`; version those
  (`/themes/minimal.v2.webp`) when they change.

## 6. No layout shift — the full checklist

CLS budget is spent by five things; close all five:

1. **Images/media** — §5 boxes everywhere, including editor/custom sections:
   sanitizer (`lib/sanitize.ts`) injects `width/height` or wraps merchant
   `<img>` in an aspect box; iframes/embeds get aspect boxes too
   (`storefront-home.css` already caps embedded media — give them ratios).
2. **Fonts** — `preconnect` to `fonts.googleapis.com` + `fonts.gstatic.com`
   (crossorigin) in `<head>`, stylesheet in `<head>` not body; or self-host
   the preset families via `next/font` (subset latin + latin-ext, `display:
   swap`, automatic fallback metric overrides). Either way add metric-matched
   fallbacks (`size-adjust`, `ascent-override` etc. via `@font-face` for the
   fallback stack) so swap ≈ no reflow. Max 2 families / 3 weights actually
   used (audit: heading weight token vs loaded weights). Urdu font only when
   locale is Urdu (already true — keep), with its own reserved line-height
   (Nastaliq is tall; hero copy min-height must use the Urdu metrics when
   `dir=rtl`). Never `font-display:block`/FOIT on hero text.
3. **Late chrome** — announcement bar, countdown, preview banner, cookie/
   consent, WhatsApp button, cart badge: server-rendered at final size or
   `position:fixed` overlay. Cart count badge has fixed min-width; header
   height is a token (`--sv-header-h`) that does not change when the logo,
   menu, market/currency selector or search icon hydrate. Mobile menu button
   space reserved even before JS. Scrollbar: `scrollbar-gutter:stable` on
   `html` so overlay-open/scroll-lock does not shift the page sideways.
4. **Text** — product titles line-clamped to a fixed line count with reserved
   height; price/compare-at/badge rows reserve their line even when absent
   (empty slot keeps height); ratings row fixed height; buttons fixed height
   token; skeleton loaders, if used, are pixel-identical geometry to the
   loaded content (same aspect boxes, same line counts) — a differently
   sized skeleton is just CLS with extra steps.
5. **Animation** — `transform`/`opacity` only. Banned in themes:
   animating `width/height/top/left/margin/padding/font-size`, `transition:
   all`, hover states that change border-width/padding (use `box-shadow:
   inset` or outline instead), marquee that changes track width after fonts
   load (duplicate content width must be font-independent or reserved),
   reveal-on-scroll that starts elements at a different *layout* position
   (translate is fine; it does not count as shift, but the element must not
   be `display:none`/collapsed before reveal).

Also: `overflow-x:clip` on the storefront root; long unbroken merchant words
`overflow-wrap:anywhere` in hero/cards; `text-wrap:balance` on headlines is
allowed only if it does not change line count on font swap (test it).

## 7. CSS performance

- **Split by audience and by theme.** Root layout keeps only truly global CSS
  (reset/tokens/base). Dashboard-only sheets (light-tables, light-glass-cards,
  ui-fix, ui-arrange, auth-glass…) move to the dashboard/owner layouts;
  storefront gets base + storefront-home + **one** theme sheet. Target:
  shopper downloads their theme only — split `full-themes.css` into
  `themes/base.css` + `themes/<preset>.css` and import/link the active preset
  server-side (conditional `<link>` with hashed filename, or per-preset CSS
  module selected in the layout). The theme editor may load all six; shoppers
  must not. Expected saving: ~150 KB uncompressed on every storefront home.
- **Critical CSS:** inline the hero/header/container/typography rules needed
  for first paint (≤15 KB gz) in `<head>`; the rest of the theme sheet loads
  normally (Next will still block on it — so the real lever is total size,
  §1 budget, not async-CSS hacks that cause FOUC/CLS). No `@import` chains.
- **Selector hygiene:** scope under `.theme-<preset>` (already the pattern);
  avoid universal `*` transitions/animations, deep descendant chains
  (>3 levels), and `:has()` in hot paths (grids/cards) — `:has` on large DOMs
  invalidates broadly. Prefer classes over element+class compounds.
- **Paint budget:** `backdrop-filter` ≤2 layers above the fold, none over the
  animated hero on mobile (use translucent solid + border instead — visually
  near-identical at pill size); large `filter:blur()` only on small elements;
  big soft shadows static (never transitioned); `will-change` only on the
  element about to animate, removed after (never blanket-applied to cards);
  `contain:layout paint` on cards/sections; `isolation:isolate` on hero
  (already) and other stacking contexts instead of z-index escalation.
- **Motion:** one easing/duration token set; respect
  `prefers-reduced-motion: reduce` globally (kill zoom/marquee/float/reveal,
  keep instant state changes) and `prefers-reduced-data` where supported.
  Marquee: `transform:translateX(-50%)` on a duplicated track (already),
  pause off-screen and on hover (already), `aria-hidden` duplicate (already).
- **Tokens over duplication:** theme differences should be custom-property
  values (`--sv-radius`, colours, fonts — partly done in layout) plus a small
  per-theme override sheet, not six near-complete copies of every component.
  This is what makes the per-theme split small and keeps the editor preview
  honest.
- Minify + gzip/brotli are handled by Next/Vercel — verify brotli is actually
  served for CSS on the live domain; budgets in §1 are gzipped equivalents.

## 8. Priority order for the integrator

**P0 (this round, shopper-visible):**
1. Hero: full-bleed geometry + `svh` + gradient placeholder + remove
   `ft-reveal`/mobile `ft-zoom` from hero (§3).
2. Hero: `fetchPriority="high"` + matching preload + `srcset/sizes=100vw`
   (preset renditions 480/768/1200/1920 generated once for the six preset
   heroes + mobile crops); logo `fetchPriority="low"` with fixed box (§4).
3. Split CSS: one theme sheet per storefront; dashboard CSS out of root
   layout (§7). Verify editor still previews all six.
4. Aspect boxes + dimensions on every dimensionless image (§2.8, §5 table);
   header/announcement/countdown fixed token heights (§6.3).
5. Fonts: preconnect + head stylesheet (or `next/font`), metric-matched
   fallback (§6.2).

**P1:** upload rendition pipeline + persisted dimensions/dominant colour;
server `SafeImage` + delegated error fallback; `content-visibility` on
below-fold sections; hashed immutable caching; pixels deferred to idle;
backdrop-filter/paint audit per theme.

**P2:** AVIF renditions, focal-point picker in editor, Save-Data variant
selection, video-hero poster pattern, field CLS/LCP beaconing per theme
(report by preset so a heavy theme is visible in data).

## 9. Verification (how "done" is proved)

- Lighthouse (mobile preset, Slow 4G, Moto G Power) on: each of 6 presets,
  merchant-photo hero, gradient/no-image hero, long Urdu title, 8-product and
  0-product home. Record LCP element (must be hero image or headline, never
  a late banner), CLS, total CSS/hero bytes vs §1.
- CLS stress: delay hero image 3 s (throttle/block) and delay webfont 2 s;
  screenshot geometry before/after must be pixel-identical outside the image
  box itself. Repeat with announcement+countdown on, cart badge 0→9→99,
  logo swapped for a tall/wide merchant logo, broken hero URL (fallback).
- Playwright `PerformanceObserver('layout-shift')` sum asserted ≤0.02 lab on
  home/shop/product/collection at 360×740, 390×844, 1440×900; scroll to
  bottom and back (catches `content-visibility`, sticky, marquee, lazy
  images) — CLS counted for the whole session, not just load.
- Network waterfall check: hero preload is the first image request, exactly
  one `fetchpriority=high`, no duplicate download of the hero (preload/img
  candidate match), no dashboard CSS on storefront, only one theme sheet.
- Real-device spot check on a low-end Android (the owner's phone class):
  scroll smoothness over hero + glass pills, URL-bar show/hide does not
  resize the hero, no horizontal scrollbar in LTR or RTL.

Out of scope here: JS bundle splitting beyond the `SafeImage`/pixels notes,
SSR/DB latency of `getStore`, and checkout performance — flag separately if
LCP is TTFB-bound after P0 (measure TTFB vs resource-load split first).
