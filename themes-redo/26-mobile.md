# Storvia Themes Redo — 26. Mobile-Perfect Rules

> Scope: storefront themes only. Design/implementation spec for 360px, 390px, and 412px viewports. No desktop-first shrinking — mobile is designed first, then scaled up.

## 1. Non-negotiables

1. **No horizontal scroll, ever.** At 360 / 390 / 412, `document.documentElement.scrollWidth <= innerWidth`. No element may exceed the viewport: no fixed widths > 328px, no negative margins pulling content off-screen, no `100vw` inside padded containers (use `100%`; `100vw` includes scrollbar width on some browsers).
2. **Nothing important is hover-only.** Quick-add, second image, menu, filters, zoom — all must work by tap. Hover states are enhancement only.
3. **Everything tappable is ≥ 44×44px** (see §7). If the visual icon is 20px, the hit area is still 44px via padding / pseudo-element.
4. **Text never touches the screen edge.** Minimum side padding 16px at every width.
5. **Content is readable without zoom:** body ≥ 14px (prefer 15–16px), inputs ≥ 16px (prevents iOS auto-zoom on focus), captions/badges ≥ 11px.
6. **First screen must sell:** announcement bar + header + hero headline + primary CTA visible without scrolling at 360×640 (shortest common height), or headline + CTA at minimum with hero image starting.
7. **Safe areas respected:** `env(safe-area-inset-*)` on sticky header, drawers, sticky add-to-cart, and any fixed element. Viewport meta: `width=device-width, initial-scale=1, viewport-fit=cover`.
8. **No layout shift:** every image/media block has a reserved aspect-ratio before load; fonts use `font-display: swap` with a metric-close fallback.

## 2. Breakpoints & the three test widths

Design and QA at exactly these widths; treat them as the contract, not samples.

| Width | Typical devices | Side padding | Content width | Grid gap |
|---|---|---|---|---|
| **360px** | Galaxy S / A series, many Androids | 16px | 328px | 12px |
| **390px** | iPhone 12–16 (standard) | 16px | 358px | 12–14px |
| **412px** | Pixel, Galaxy large, iPhone Plus-class CSS width | 20px | 372px | 14–16px |

Rules:

- **One mobile breakpoint range: `≤ 767px`.** Do not create separate layouts for 360 vs 390 vs 412 — use fluid sizing (below) so all three are perfect from one codebase. The three widths are QA checkpoints, not breakpoints.
- Optional micro-adjustment only at `≤ 374px` (360-class): reduce hero title one step, tighten gaps. Never hide content at 360 that shows at 412.
- Use fluid type/spacing with `clamp()` so 390 sits naturally between 360 and 412:
  - Hero H1: `clamp(30px, 9vw, 40px)` → ~32px @360, ~35px @390, ~37px @412.
  - Section H2: `clamp(22px, 6.5vw, 28px)`.
  - Body: 15px fixed (16px for long-form/PDP description).
  - Section vertical padding: `clamp(40px, 12vw, 56px)`.
- Container: `width: 100%; padding-inline: 16px;` stepping to `20px` at `≥ 400px`. Max-width caps only apply ≥ 768px.
- Heights: use `dvh`/`svh`, never bare `100vh` for hero/drawers (mobile browser chrome collapses and jumps). Fallback order: `height: 100vh; height: 100dvh;`

## 3. Navigation (header, menu, search, cart)

### 3.1 Header

- **Sticky top header, compact:** 56px tall (64px max). Announcement bar above it (32–36px, one line, truncates with ellipsis — never wraps to two lines, never pushes hero down unpredictably; if rotating messages, fixed height so no shift).
- Layout at all three widths: `[☰ menu 44px] [logo center or left, max-width 140px, max-height 32px] [search 44px] [cart 44px + count badge]`. Account icon only if it fits without crowding at 360 — otherwise it lives inside the drawer. Never shrink tap targets to fit more icons.
- Logo: `object-fit: contain`, never stretched, never wider than 40% of viewport (144px @360). Long store names: truncate, don't wrap to two lines.
- Header background: solid or glass with backdrop-blur **plus** a fallback solid color; text/icons must stay legible over any hero image scrolling beneath. Add a hairline bottom border or shadow once scrolled.
- Cart count badge: ≥ 18px circle, positioned inside the 44px hit area, number never clipped.

### 3.2 Menu drawer (primary nav)

- Hamburger opens a **left drawer, width `min(86vw, 340px)`** — at 360 that's ~310px, leaving a visible scrim strip to tap-close. Full-height `100dvh`, own scroll (`overscroll-behavior: contain`), body scroll locked behind it.
- Close button 44×44, top-right of drawer, always visible (sticky drawer header).
- Nav links: full-width rows, **min-height 52px**, 16px text, chevron for submenus. Submenus expand inline (accordion) or slide to a second panel with a clear 44px back row — pick one pattern per theme, consistently.
- Drawer footer: account / sign-in, currency/language selectors (full-width 48px rows), social icons 44px each. Nothing crammed side-by-side at 360.
- Scrim tap closes; swipe-to-close optional, never required. Escape/hardware-back behavior where platform allows.
- **No bottom navigation bar.** (Rejected for Storvia; also steals hero space.) Primary actions live in header + drawer + in-page CTAs.

### 3.3 Search

- Search icon opens either a full-width overlay panel under the header or a full-screen takeover (`100dvh`). Input full-width, height 48px, font-size 16px, clear (×) button 44px inside.
- Predictive results: rows ≥ 56px with 48px thumbnail; popular searches as wrap-able chips ≥ 36px tall (44px preferred). Keyboard opening must not hide the input or the first results — panel scrolls independently.
- "View all results" is a full-width 48px button pinned at panel bottom (safe-area padded).

### 3.4 Cart drawer

- Right drawer, width `min(92vw, 400px)` (331px @360). Line items: 72–80px thumb, title 2-line clamp, variant text 13px, quantity stepper with **44×44 − / + buttons**, remove as a 44px tap target (text link alone is too small — pad it).
- Checkout button: full-width, 52px, sticky at drawer bottom with safe-area padding; subtotal row above it, never overlapped by the button.
- Empty state: centered message + full-width "Continue shopping" button. Free-shipping progress bar full-width, label wraps cleanly at 360.

## 4. Hero

- **One hero pattern per theme, mobile-composed — not a cropped desktop banner.** Image focal point set per theme (`object-position`) so the subject survives 360px cropping; provide a mobile-specific image source (`<picture>` / `srcset`) when the desktop crop would cut the subject.
- Height: `min(78svh, 620px)` max; minimum ~480px. At 360×640 the headline + CTA must be visible; if copy is long, hero grows — text is never clipped or overlapped by the next section.
- Copy block: side padding matches container (16/16/20px), max ~5 lines total (eyebrow 1, H1 ≤ 3 lines, subtext ≤ 2 lines, then CTA). H1 `clamp(30px, 9vw, 40px)`, line-height 1.08–1.15, letter-spacing tight but never negative enough to collide at 360.
- **CTAs stack full-width** (primary, then secondary) when two are present; single CTA may be full-width or auto with min-width 200px. Button height 52px, font 15–16px semibold. Side-by-side buttons only if each keeps ≥ 44px height and labels fit at 360 without truncation — default is stacked.
- Contrast: gradient scrim behind copy (bottom-up or full overlay) guaranteeing ≥ 4.5:1 for text over any merchant image; never rely on the photo being dark. If theme is light/editorial, copy sits below the image on solid background instead — also fine, and safer for merchant uploads.
- Slideshow heroes: swipeable with scroll-snap, dots ≥ 24px hit area (8px visual dot + padding), auto-advance pauses on touch/interaction, no slide requires hover. Keep ≤ 3 slides recommended; each slide's CTA reachable without waiting for rotation.
- Video hero: muted, playsinline, poster image reserved (no shift), pause when off-screen, respects `prefers-reduced-motion` (show poster). Never block headline/CTA behind video load.
- Trust strip under hero (shipping/returns/secure): 2×2 grid or horizontal scroll-snap row at 360; never 4 cramped columns with 10px text. Minimum text 12px, icons 20px.

## 5. Grids & product cards

### 5.1 Product grid

- **2 columns at all three widths** (360 / 390 / 412). Never 3 (cards too narrow for title + price), never 1 for collection grids (wastes the screen; 1-col only for editorial lookbook rows).
- Column math: @360 → (328 − 12) / 2 = **158px** cards; @390 → (358 − 12) / 2 = **173px**; @412 → (372 − 16) / 2 = **178px**. Card internals must be designed at 158px and breathe at 178px.
- Gap: 12px column / 20–24px row @360–390; 16px / 24px @412. Use CSS grid `grid-template-columns: repeat(2, minmax(0, 1fr))` — `minmax(0,…)` prevents long titles blowing out the column.
- Collection toolbar (sort/filter): sticky under header optional; filter opens a drawer (same pattern as menu) or bottom sheet; active-filter chips wrap, each chip ≥ 36px tall with 44px remove hit area. Result count never overlaps controls at 360 — stack toolbar into two rows if needed.

### 5.2 Product card

- Image: fixed aspect-ratio per theme (4:5 preferred, 1:1 or 3:4 allowed), `object-fit: cover`, reserved space, lazy-loaded below the fold, `srcset` so 360 doesn't download desktop images.
- Badges (Sale / New / Sold out): top-left, 11–12px, max-width 70% of card, truncate — never cover the whole image at 158px wide.
- Title: 14px, 2-line clamp with ellipsis, min-height reserved for 2 lines so prices align across the row. Vendor/eyebrow optional 11px uppercase, 1 line.
- Price: 14–15px, compare-at price struck through beside or below — at 158px, stack if both don't fit; never shrink below 13px, never overflow.
- Swatches: ≥ 28px visual with 44px hit area via padding, max 4 + "+n"; tapping a swatch changes image/variant without navigating.
- Quick-add: full-width button under price (44px tall) **or** a 44×44 "+" button on the image corner. Never hover-reveal. If variant selection is required, quick-add opens a bottom sheet — it must not silently add the wrong variant.
- Whole image + title tappable to PDP; inner buttons (swatch, quick-add, wishlist) stop propagation and have their own 44px targets with ≥ 8px clearance from each other.
- Sold-out state: image desaturated/overlay + badge + disabled button still 44px; card remains tappable to PDP.

### 5.3 Other grids

- **Collection/category tiles:** 2 columns (same math as products) or horizontal scroll-snap rail with peek (next tile visible ~24–32px) to signal scrollability. Tile label inside or below, ≥ 14px, never clipped.
- **Featured collection rail:** horizontal scroll-snap, card width ~62–68vw @360 (≈225–245px) so one full card + peek of next shows; hide scrollbar, add progress dots/bar optional. No auto-scroll.
- **Image-with-text / editorial:** stack vertically (image first or text first per theme), full content width, image aspect 4:3 or 1:1, CTA full-width. Never side-by-side columns below 768px.
- **Testimonials:** 1 card per view, swipeable snap rail or stacked; stars ≥ 16px, quote 15–16px, author 13px. No tiny 3-across.
- **Logo/press strip:** wrap 2–3 per row or scroll rail; logos max-height 28px, grayscale, generous gaps — never squeezed to fit one row at 360.
- **Instagram/UGC grid:** 3 columns allowed only here (square thumbs, no text): @360 → ~104px tiles, gap 4–8px. Tap opens post/lightbox with 44px close.
- **Footer:** single column; link groups become accordions (52px rows, chevron) or simple stacked lists with 44px link rows. Newsletter input + button stacked full-width (input 52px, 16px font). Payment icons wrap. Copyright 12–13px. No multi-column footer at mobile widths.

## 6. PDP, cart page & checkout-adjacent

- **Gallery:** full-bleed or container-width swipeable snap carousel, aspect 4:5 or 1:1, dots/thumbnail strip below (thumbs ≥ 56px). Pinch-zoom or tap-to-zoom lightbox with 44px close; zoom never required to buy.
- **Buy block order:** title (24–28px) → price → variant selectors → quantity + add-to-cart → trust points → accordions (details/shipping/returns, 52px rows).
- Variant pills: min-height 44px, min-width 44px, padding-inline 16px, wrap with 8px gaps; selected state obvious without color alone (border weight/check). Dropdown variant selectors: native `<select>` styled, height 52px, 16px font — custom dropdowns must match this size and never open off-screen at 360 (panel max-width = content width, anchored within viewport).
- **Sticky add-to-cart bar** (optional per theme): appears after main ATC scrolls out; height 64px + safe-area; shows price + ATC button ≥ 48px; must not cover footer links permanently — it hides near footer or is dismissible. It is a buy bar, not a nav bar.
- Quantity stepper: 44×44 buttons, input center 48px wide, 16px font.
- Cart page: line items stack (thumb left 80px, details right), summary full-width below, checkout button 52px full-width, discount input + apply stacked or input flex + 48px button that fits @360.
- Forms (account, contact, newsletter, address): single column, labels above inputs, input height 52px, 16px font, error text 13px under field, submit full-width 52px. Two-up fields (first/last name, city/postal) only if each stays ≥ 140px wide @360 — otherwise stack.

## 7. Tap targets & touch rules

| Element | Minimum hit area | Notes |
|---|---|---|
| Primary / secondary buttons | Full-width × 52px | Hero, ATC, checkout, forms |
| Header icons (menu/search/cart) | 44×44 | Icon glyph 20–24px centered |
| Nav drawer rows | Full-width × 52px | Whole row tappable |
| Footer / accordion rows | Full-width × 48–52px | Whole row tappable |
| Quantity − / + | 44×44 each | No exceptions |
| Swatches / variant pills | 44px tall (pills), 44px hit (swatches) | Visual may be smaller, hit may not |
| Carousel dots | 24×24 hit, 8px visual | Plus swipe always works |
| Close (×) buttons | 44×44 | Drawers, modals, lightbox, search |
| Chips (filters, search terms) | 36px tall min, 44px preferred | Remove × gets 44px hit |
| Inline text links in paragraphs | — | Allowed smaller, but line-height ≥ 1.5; standalone links (footer, "View all") get padded 44px rows |

- **Spacing between adjacent targets: ≥ 8px** edge-to-edge (12px preferred for icon clusters).
- Tap feedback: `:active` state (opacity/scale/background) within 100ms; no 300ms delay (`touch-action: manipulation` on interactive elements).
- No double-tap-to-zoom traps on buttons/carousels; page zoom itself remains enabled (never `user-scalable=no` — accessibility).
- Swipeable rails: `scroll-snap-type: x mandatory` (or proximity for long rails), `-webkit-overflow-scrolling: touch`, snap padding = container padding so first/last cards align with page margin.
- Modals/sheets: bottom sheet preferred on mobile (full-width, top radius 16–20px, drag handle visual, 44px close); centered modal max-width `calc(100vw - 32px)`. Backdrop tap closes. Focus trapped; content scrolls inside, page behind doesn't.

## 8. Typography & content rules

- Scale: H1 30–40 (clamp), H2 22–28, H3 18–20, body 15–16, small 13, caption/badge 11–12. Nothing below 11px anywhere.
- Line-height: headings 1.1–1.2, body 1.55–1.65. Measure: full content width is fine at these sizes; cap paragraph width only ≥ 768px.
- Long words / URLs / SKUs: `overflow-wrap: anywhere` on titles, descriptions, footer text — a single long word must never cause horizontal scroll at 360.
- Truncation: card titles 2 lines, announcement 1 line, drawer store name 1 line — always ellipsis, never mid-word hard clip without ellipsis, never overlap price/badge.
- Numbers: prices, counts use tabular figures where available so grids don't jitter.
- Uppercase eyebrows/labels: letter-spacing 0.08–0.12em, size ≥ 11px; at 360 check they don't wrap awkwardly — allow wrap to 2 lines rather than shrinking.

## 9. Performance on mobile

- Hero image: ≤ ~150KB mobile variant, `fetchpriority="high"`, preloaded; below-fold images lazy + async decoding. Correct `srcset`/`sizes` (`sizes="(max-width: 767px) 50vw"` for grid cards, `100vw` for hero/gallery).
- No render-blocking heavy JS for first paint: header, hero, first grid render server-side / statically; drawers and quick-add hydrate after.
- Animations: transform/opacity only, ≤ 300ms for UI, respect `prefers-reduced-motion`. Reveal-on-scroll must never leave content invisible if JS fails — default state is visible, animation enhances.
- Fonts: ≤ 2 families, subset, `swap`. Icons: inline SVG sprite, not an icon font.

## 10. QA checklist (run at 360, 390, AND 412)

For each width, on a real device or faithful emulator (plus one real Android + one real iPhone before sign-off):

- [ ] No horizontal scroll on home, collection, PDP, cart, search, account, footer.
- [ ] Header: logo + 3 icons fit, all 44px, cart badge unclipped; announcement bar one line.
- [ ] Drawer opens/closes (button, scrim), scrolls internally, submenus work, footer links reachable.
- [ ] Hero: headline ≤ 3 lines, subtext ≤ 2, CTA(s) fully visible and tappable, text contrast over image, subject not cropped out.
- [ ] Product grid: 2 cols, prices aligned, 2-line titles don't push buttons unevenly, badges/swatches/quick-add all tappable without mis-taps.
- [ ] Rails swipe with snap + peek; dots tappable; nothing requires hover.
- [ ] PDP: gallery swipe/zoom, variant pills wrap cleanly, sticky ATC (if any) doesn't cover content, accordions open.
- [ ] Cart drawer + page: steppers 44px, checkout sticky and unobscured, safe-area padding on notched devices.
- [ ] Forms: focus doesn't zoom (16px inputs), keyboard doesn't hide submit, errors readable.
- [ ] Footer accordions, newsletter stacked, payment icons wrap.
- [ ] Landscape / rotation doesn't break drawers or hero (spot-check).
- [ ] Slow 4G: hero + first grid paint fast, no layout shift, images reserve space.
- [ ] Reduced-motion and 200% text zoom: layout survives, targets still reachable.

**Sign-off rule:** a theme is not "mobile done" until it passes at 360 first. If it works at 360, 390 and 412 are breathing room — if it only works at 412, it doesn't work.
