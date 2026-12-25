# 03 — Zero Theme: Product Cards, Grid, Prices, Badges, Quick Actions, Shop & Product Pages

Agent 3/30 (themes redo). Spec only — no shared code edited by this document.
Implementer applies this under the `.theme-zero` scope (same convention as
`.theme-minimal` in `app/s/[storeSlug]/full-themes.css`) and a `zero` preset
entry beside the existing presets in `lib/themes.ts`. Reuse existing data and
components — `ProductCard` (`components/product-card.tsx`), `QuickView`,
`WishlistHeart`, `ProductGallery`, `AddToCart`, `StickyBuyBar`,
`ReviewsSection`, `BackInStockForm` — restyle, do not fork their logic.

---

## 1. What "Zero" means

Zero = zero decoration. The product is the design.

- **Zero** gradients, shadows (except focus ring), glass/blur, patterns, blobs,
  scallops, stickers, emoji, decorative shapes.
- **Zero** radius: every corner square (`border-radius: 0`), including image,
  buttons, badges, inputs, gallery thumbs. Only exception: wishlist heart icon
  itself (icon glyph, not a pill container).
- **Zero** extra words: no explanation text under buttons, no "Shop now and
  save big today!" filler. Labels are one or two words.
- Monochrome: white ground, near-black ink, hairline rules do all separation.
  One accent only, used for exactly three things: sale price, active
  filter/variant state, focus ring. If accent appears anywhere else, remove it.
- Type does the hierarchy: size + weight + letterspaced uppercase micro-labels,
  never color blocks.
- Motion: one 160ms ease on hover/press, image scale max 1.03. Nothing
  bounces, floats, or loops. `prefers-reduced-motion` kills all of it.

### Tokens (define once on `.theme-zero`)

```css
.theme-zero{
  --z-bg:#ffffff;          /* page + card ground */
  --z-ink:#0a0a0a;         /* primary text, buttons */
  --z-soft:#5c5c5c;        /* secondary text (≥4.5:1 on white) */
  --z-faint:#8a8a8a;       /* compare-at price, meta only — never body text */
  --z-line:#e4e4e4;        /* hairlines, card borders */
  --z-line-strong:#0a0a0a; /* active/selected border */
  --z-accent:#c8102e;      /* sale price + active state + focus ONLY */
  --z-img-bg:#f4f4f4;      /* image placeholder ground */
  --z-font:Inter,system-ui,-apple-system,"Segoe UI",sans-serif;
  --z-gap:20px;            /* grid gap desktop */
  --z-gap-m:12px;          /* grid gap mobile */
  --z-pad:16px;            /* card body padding */
  --z-tap:44px;            /* minimum touch target */
}
```

Seller accent override: if the store theme sets a custom accent, map it to
`--z-accent` only. Background/text stay monochrome regardless — that is the
theme. Dark variant is out of scope for Zero; do not auto-invert.

Typography scale (product surfaces):

| Role | Size / weight | Treatment |
|---|---|---|
| Page H1 (Shop, collection) | clamp(28px, 4vw, 40px) / 800 | letter-spacing:-.02em, sentence case |
| Product title (PDP) | clamp(24px, 3vw, 34px) / 800 | letter-spacing:-.02em |
| Card title | 15px / 600 | 2-line clamp |
| Price (card) | 15px / 700 | tabular-nums |
| Price (PDP) | 26px / 800 | tabular-nums |
| Micro-label (badge, vendor, filter label) | 11px / 700 | uppercase, letter-spacing:.12em |
| Body / description | 15px / 400, line-height 1.6 | color `--z-ink` at 88% or `--z-soft` for secondary |
| Meta (rating count, SKU, stock) | 13px / 400 | `--z-soft` |

All prices: `font-variant-numeric: tabular-nums` so columns never jitter.

---

## 2. Product card

### 2.1 Anatomy (top → bottom, nothing else)

```
┌─────────────────────────────┐
│ [BADGE]            [♡]      │  ← badge top-left, wishlist top-right, over image
│                             │
│         IMAGE 4:5           │  ← square corners, --z-img-bg behind
│                             │
│ [ Quick view ]              │  ← desktop: slides up on hover/focus-within
├─────────────────────────────┤  ← hairline
│ VENDOR (micro-label, opt.)  │
│ Title (max 2 lines)         │
│ ★★★★☆ 4.6 (23)   (opt.)     │
│ Rs 1,499  Rs 1,999  −25%    │  ← price row, always last, always present
└─────────────────────────────┘
```

Rules:

- Card = white, `1px solid var(--z-line)`, square, no shadow, no lift on
  hover. Hover feedback is image scale 1.03 + border darkening to
  `color-mix(in srgb, var(--z-ink) 35%, var(--z-line))`. That is all.
- Whole card is one link to `/s/{slug}/product/{slug||id}` (existing
  behaviour). Wishlist and Quick view are separate buttons **outside/above**
  the link in z-order and must not trigger navigation. Never nest a `<button>`
  inside the `<a>`.
- Image: `aspect-ratio: 4/5`, `object-fit: cover`, `width:100%`, lazy +
  async decode (existing `SafeImage`). Reserve the aspect box before load —
  zero layout shift. No image → `--z-img-bg` block with the product initial in
  `--z-faint`, 28px/700, centered. Never a broken-image icon, never a stock
  photo substitute.
- Second-image-on-hover: only if the product has ≥2 images; crossfade 160ms.
  Touch devices: never (no hover state to leave). Do not preload the second
  image until first hover/focus on desktop.
- Title: 2-line clamp (`-webkit-line-clamp:2`), min-height reserved for
  2 lines so price rows align across a grid row. Full title in `title`
  attribute + accessible name.
- Short description: **not on the card** in Zero (zero clutter). It lives on
  PDP/quick view. Vendor micro-label only if `vendor` set; omit the row
  entirely otherwise (no empty spacer).
- Rating row only if `count > 0`: stars in `--z-ink` (not gold — monochrome),
  `4.6 (23)` in `--z-soft`. No rating → no row, no "No reviews yet".
- Card body padding `--z-pad`; rows separated by 4–6px, price row pushed to
  bottom (`margin-top:auto`) so prices align in a row of uneven titles.
- Sold-out card: image `filter:grayscale(1); opacity:.55`, title/price stay
  full ink (still readable, still linkable to PDP for back-in-stock), badge
  reads SOLD OUT (see §4), quick-add disabled/hidden, quick view still works.

### 2.2 Card states

| State | Treatment |
|---|---|
| Default | hairline border, white |
| Hover (fine pointer only) | border darkens, image 1.03, quick-action bar reveals |
| Focus-visible (link or buttons) | `outline:2px solid var(--z-accent); outline-offset:2px` |
| Pressed (touch) | `background:#fafafa` on body, no scale (scale on a full card feels broken) |
| Sold out | grayscale image, SOLD OUT badge, no quick-add |
| Loading (skeleton) | `--z-img-bg` blocks, square, no shimmer gradient — pulse opacity 1→.6, 1.2s; reduced-motion: static |

---

## 3. Grid

Used identically on shop, collection, search, home featured/related/upsell/
cross-sell/recently-viewed — one grid component, one set of numbers.

| Viewport | Columns | Gap | Page side padding |
|---|---|---|---|
| ≥1280px | 4 | 20px | 32px (container max 1280px, centered) |
| 1024–1279px | 4 | 20px | 24px |
| 768–1023px | 3 | 16px | 20px |
| 480–767px | 2 | 12px | 16px |
| <480px (incl. 360/390/412) | 2 | 12px | 16px |

- **Never 1 column for products**, even at 320px: 2 columns, title 14px.
  One-column product lists read as a feed, not a shop.
- `display:grid; grid-template-columns:repeat(N,minmax(0,1fr))` — `minmax(0,…)`
  is mandatory so long titles/prices cannot blow out the track.
- Rows equal height per row (`align-items:stretch`, card `height:100%`,
  price row pinned to bottom). No masonry.
- Section heading above grid: H2 20px/800 + optional "View all →" text link
  right-aligned on the same baseline. No subheading paragraph.
- Entrance: none per-card stagger in Zero (zero decoration). Content is just
  there. (Skeleton → content swap is the only transition.)

---

## 4. Prices

Single source: existing `money(amount, currency)` formatting. Never hand-format,
never hardcode "Rs"/"$" — currency comes from the store/market.

- **Regular**: `Rs 1,499` — `--z-ink`, 700 (card) / 800 (PDP).
- **On sale** (`compareAt > price`, strictly greater — equal/lower compare-at
  renders nothing): sale price in `--z-accent`, then compare-at struck through
  in `--z-faint` 400, then discount `−25%` in `--z-accent` 700, same line,
  8px gaps, baseline-aligned, wrap allowed but never orphan the % alone:
  `flex-wrap:wrap` with price+compare grouped.
  - Percent = `round((1 − price/compareAt) × 100)`. Show only if ≥5%
    (a "−2%" badge cheapens the theme); the struck compare-at still shows.
  - Never show both a % in the price row **and** a % badge on the image.
    Zero picks the price row. Image badge says SALE (see §5).
- **Variant price range** (`variantPriceRange`, min < max): `Rs 1,499 – Rs 2,499`
  in ink; on PDP the price updates to the exact variant price on selection.
  On the card, if range + sale both apply, show range in ink and compare-at
  struck only when compare-at > max; otherwise omit compare-at on card
  (PDP shows exact per-variant numbers). Never print a misleading discount.
- **Free / zero price**: `Free` in ink. Never `Rs 0`.
- **Tax/shipping note**: PDP only, one 13px `--z-soft` line under price if the
  store settings require it ("Tax included. Shipping calculated at checkout.")
  — data-driven, not decorative. Never on cards.
- Long currencies (e.g. `KSh 12,500.00`): price row wraps, card does not
  overflow; `overflow-wrap:anywhere` on price row as last resort.
- Unit price (per kg/ml) if product data provides it: 13px `--z-soft` after
  price, in parentheses. Omit row if absent.

---

## 5. Badges

One badge slot, top-left over image, inset 10px. **Maximum one badge per
card.** Priority order — first match wins:

1. **SOLD OUT** — not buyable (`isPurchasable` false for all variants / stock 0)
2. **SALE** — `compareAt > price`
3. **NEW** — created within last 30 days
4. **BESTSELLER / tag badge** — only from an explicit product tag the seller
   set (e.g. `badge:bestseller`); never auto-invented, never from sales counts
   the theme cannot verify.

Style — identical box for every badge, only fill changes:

```css
.z-badge{position:absolute;top:10px;left:10px;z-index:2;
  padding:5px 8px;font:700 11px/1 var(--z-font);
  letter-spacing:.12em;text-transform:uppercase;border-radius:0;
  background:var(--z-ink);color:#fff}
.z-badge--sale{background:var(--z-accent);color:#fff}
.z-badge--soldout{background:#fff;color:var(--z-ink);
  box-shadow:inset 0 0 0 1px var(--z-ink)}
.z-badge--new{background:#fff;color:var(--z-ink);
  box-shadow:inset 0 0 0 1px var(--z-line)}
```

- No pill badges, no rotated ribbons, no starburst, no emoji in badges.
- Badge text is plain uppercase words: `SALE`, `NEW`, `SOLD OUT`. No "−25%
  OFF TODAY!!" — percent lives in the price row (§4).
- Badge must not cover the wishlist heart (opposite corner) and must remain
  legible over any image: solid fill always, never translucent.
- PDP: same badge, same position on the gallery main image. Variant sold out
  ≠ product sold out: PDP badge follows product-level buyability; per-variant
  state is shown on the variant selector (§8).

---

## 6. Quick actions

Three possible actions, fixed positions, identical on every card. Render only
those the store's apps/settings enable (existing gates: `wishlist` app,
`quickView` prop) — a disabled feature leaves **no empty slot**.

| Action | Position | Desktop | Mobile / touch |
|---|---|---|---|
| Wishlist heart | top-right over image | always visible | always visible |
| Quick view | bar across image bottom | reveal on hover / focus-within | small square button bottom-right of image, always visible |
| Quick add | same bar, right half | reveal with quick view | **not on card** — PDP/quick-view only |

Why no quick-add on mobile cards: variant products would add the wrong
variant on first tap, and a full-width bar eats image height in a 2-col grid.
Mobile path is tap card → PDP, or quick-view button → sheet with variants.
Desktop quick-add only for single-variant, in-stock products; variant
products get "Choose options" which opens quick view instead. Label is
exactly `Add` / `Choose options` / `Quick view`. No icons-only mystery meat
except the heart (universally read) — heart gets `aria-label` + pressed state.

Specs:

- Wishlist: 44×44px hit area (visual glyph 20px), white square backing
  (`background:#fff; border:1px solid var(--z-line)`) so it reads over any
  photo; active = filled `--z-accent` heart, inactive = ink outline.
  Toggle is instant optimistic, no toast needed; `aria-pressed` reflects state.
- Desktop action bar: absolute, image bottom, full width, height 44px, two
  equal halves split by hairline, `background:rgba(255,255,255,.96)`,
  ink uppercase 12px/700 letterspaced labels; hover half inverts to ink bg /
  white text. Reveal: `transform:translateY(100%) → 0`, 160ms ease-out, on
  `:hover` and `:focus-within` (keyboard users must reach it). Also reveal on
  `:focus-visible` of either button even without hover.
- Mobile quick-view button: 44×44px white square, hairline border,
  bottom-right inset 10px, eye/expand glyph 18px ink, `aria-label="Quick view
  {title}"`. First tap opens it — no double-tap, no long-press anywhere.
- Quick view surface (existing `QuickView`): square-corner panel, white,
  hairline border, no shadow (overlay dim `rgba(10,10,10,.5)` provides the
  separation). Contains image left / details right on desktop, stacked sheet
  on mobile; title, price row (same rules §4), variant selector, quantity,
  Add to cart, "View full details →" link. Close = ✕ top-right 44×44 + Esc +
  backdrop tap. Focus trapped while open, returns to the invoking button.
- Add-to-cart feedback: button label flips to `Added ✓` for 1.6s (ink bg),
  cart count in header increments; no fly-to-cart animation, no confetti.
  Failure (stock race): label `Sold out`, badge appears on card, no alert box.
- All quick actions: `touch-action:manipulation`,
  `-webkit-tap-highlight-color:transparent`, `:active` state visible
  (background `#f0f0f0` or invert) — press feedback must not depend on hover.

---

## 7. Shop page (`/s/{slug}/shop`, collections, search)

Same layout for shop, collection, tag, vendor, search results — one template.

```
SHOP                                    ← H1, left aligned
128 products                            ← 13px soft count, under H1
─────────────────────────────────────   ← hairline
[Search…        ] [Sort: Newest ▾]      ← toolbar row
All  Shoes  Shirts  Sale  In stock      ← filter pills row (scroll-x mobile)
Active: Sale ✕   Size: L ✕   Clear all  ← chips, only when filters active
┌────┐ ┌────┐ ┌────┐ ┌────┐
│grid│ │    │ │    │ │    │             ← §3 grid
└────┘ └────┘ └────┘ └────┘
        [ Load more ]                   ← or pagination, see below
```

- Header: H1 + count only. Collection page adds collection description
  (max 2 lines visible, plain text) and **no** banner image hero — Zero has
  no decorative banner; if the collection has an image, it appears as a
  64×64 square thumb left of the title, nothing larger.
- Toolbar: sticky under site header on scroll (`position:sticky; top:<header
  height>; background:var(--z-bg); border-bottom:1px solid var(--z-line);
  z-index:20`). Flat white — no glass/blur (overrides the current
  `shop.module.css` glass bar under `.theme-zero`).
  - Search input: square, 1px `--z-line`, 44px tall, focus border ink.
  - Sort: native `<select>` styled square (keeps mobile OS picker, first-tap
    reliable); options from existing sort set (newest, price ↑, price ↓,
    title, rating). Custom dropdowns are banned in Zero — they are the #1
    source of "opens in the wrong place" bugs.
  - Filter pills (collection / sale / in-stock / tag / vendor / type /
    rating / price range — existing query params `q, collection, sale, stock,
    tag, vendor, type, rating, min, max, sort, page`): square chips, 44px
    min-height, hairline border, ink text; active = ink fill, white text.
    Count inside pill in `--z-soft` (white at 70% when active). One row,
    `overflow-x:auto` with hidden scrollbar on mobile, wraps on desktop.
  - Price filter: min/max number inputs + `Apply` square button, in the
    toolbar or a "Filters" disclosure — never a dual-thumb slider (fiddly on
    touch, zero value).
  - Mobile: toolbar collapses to search full-width row, then
    `[Filters] [Sort ▾]` half/half row; Filters opens a full-height sheet
    (square, white) with all filter groups + `Show N products` ink button
    pinned at bottom. Applying filters updates URL params (existing behaviour)
    so back button and sharing work.
- Active-filter chips: square, `#f4f4f4` fill, label + ✕ (44px target
  including padding), `Clear all` text link underlined. Chips row absent
  entirely when no filters — no empty band.
- Results count updates with filters: `128 products` / `12 of 128 products`.
  Corrected-search notice (existing `.corrected`) restyled flat: hairline
  box, 14px, no fill.
- Empty state: centered, one line `No products found.` + `Clear filters`
  ink button. No illustration, no emoji, no "Oops!".
- Pagination: `Load more` square outline button centered (appends grid,
  preserves scroll + URL `page` param) **or** numbered pagination if that is
  what the route already does — restyle only: square 44px cells, active =
  ink fill. Never infinite scroll without a button (footer must be reachable).
- Grid entrance: none. Filter change: grid swaps instantly; keep toolbar and
  scroll position stable (no jump to top unless page number changed).

---

## 8. Product page (`/s/{slug}/product/{id}`)

```
Home / Collection / Title               ← breadcrumb, 13px soft, links ink on hover
┌──────────────────┬──────────────────┐
│                  │ VENDOR           │
│   GALLERY 4:5    │ Title            │
│   [badge]        │ ★★★★☆ 4.6 (23)   │
│                  │ Rs 1,499  Rs 1,999 −25%
│  [thumb][thumb]  │ ──────────────── │
│                  │ Size             │
│                  │ [S][M][L][XL]    │
│                  │ Quantity [− 1 +] │
│                  │ [ Add to cart  ] │
│                  │ [ Buy now      ] │
│                  │ ♡ Wishlist   Share│
│                  │ ──────────────── │
│                  │ Description…     │
└──────────────────┴──────────────────┘
Reviews · Related products (grid §3)
```

- Layout desktop ≥1024px: two columns 55/45, gap 48px, info column
  `position:sticky; top:<header+24px>` while gallery scrolls (only when
  gallery is taller). Below 1024px: single column, gallery first.
- Gallery (existing `ProductGallery`): main image 4:5 square corners on
  `--z-img-bg`; badge top-left (§5). Thumbs: 72×72 square, hairline border,
  active thumb border ink 2px (inset shadow), row under main image,
  scroll-x if >5. Mobile: swipeable main image with square dot indicators
  (6px squares, active ink, inactive `--z-line`) + thumb row optional.
  Tap main image → fullscreen viewer, white ground, ✕ 44px, pinch-zoom
  allowed. Video/3D media keeps its slot in thumb order with ▶ glyph overlay.
  No image → initial-letter placeholder as on card, thumbs hidden.
- Info column order (omit any row whose data is absent — no placeholders):
  1. Vendor micro-label (links to `/shop?vendor=…`)
  2. Title H1
  3. Rating stars + `4.6 · 23 reviews` anchor link to `#reviews` (only if
     reviews on and count > 0)
  4. Price row (§4, PDP sizes) + tax/shipping note if configured
  5. Short description, 15px, max ~3 lines (full description lower, §below)
  6. Hairline
  7. Variant selectors (existing `optionsForProduct`): group label micro-
     uppercase + selected value in ink (`Size — L`); options as square
     buttons min 44×44, padding 0 16px, hairline border; selected = ink fill
     white text; sold-out option = `--z-faint` text + diagonal strike
     (`background:linear-gradient(to top right, transparent calc(50% - 1px),
     var(--z-faint), transparent calc(50% + 1px))`) but still tappable to
     see back-in-stock; color options = 36px square swatch + name tooltip/
     aria-label, selected ring ink offset 2px. Selecting a variant updates
     price, image (if variant image), stock line, and URL if route supports it.
  8. Stock line, 13px: `In stock` (ink) / `Only 3 left` (accent, only when
     1–5 and stock tracking on) / `Sold out` (accent). No green/amber dots —
     monochrome + accent only.
  9. Quantity stepper: square, `[−] [1] [+]`, each cell 44×44 hairline,
     input centered tabular-nums, min 1, max stock; disabled − at 1.
  10. **Add to cart**: full-width, 52px, ink fill, white uppercase 13px/700
      letterspaced. Hover: `#262626`. Pressed: scale .99. Loading: label
      `Adding…`, disabled, no spinner graphic. Added: `Added ✓` 1.6s.
      Sold out: disabled, `#f4f4f4` fill, `--z-faint` text, label `Sold out`,
      and `BackInStockForm` (if app on) directly below, flat-styled.
  11. **Buy now** (if enabled): full-width 52px, white, 1px ink border, ink
      text. Never accent-filled — accent is not a button color in Zero.
  12. Wishlist + Share row: two text buttons with glyphs, 44px tall,
      hairline top border. Loyalty points pill (existing) restyled as plain
      13px soft text line, not a pill.
  13. Trust/payment row: only real configured items (COD, bank transfer,
      delivery estimate from store settings) as 13px lines with 16px ink
      glyphs. No fake badges, no invented guarantees.
- Below fold, full container width, hairline-separated sections, H2 20px/800:
  Description (rich text, 15px/1.7, max-width 720px) → Specs table (existing
  options/vendor/type/weight rows: label soft 13px, value ink, hairline row
  rules, no zebra fill) → Tags as square chips linking to `/shop?tag=…` →
  Reviews (`ReviewsSection`, stars ink, square inputs/buttons) → Related /
  upsell / cross-sell / recently-viewed grids (§3, max 4 shown, heading +
  no subtext). Accordions only if content is long; default open on desktop,
  first section open on mobile; chevron is a plain `+`/`−` glyph.
- Sticky buy bar (existing `StickyBuyBar`, `quickbuy` app): mobile only,
  appears after main Add-to-cart scrolls out of view; flat white, top
  hairline, thumb 48×48 square + title 1-line + price + `Add` ink button
  44px. Respects `env(safe-area-inset-bottom)`. Desktop: never (info column
  is already sticky). Hidden when quick-view sheet or cart drawer is open.

---

## 9. Mobile CSS specs (the contract)

Breakpoints: `≤1023px` PDP stacks; `≤767px` shop toolbar collapses;
`≤479px` type trims. Test widths: **320, 360, 390, 412** — all must pass
with zero horizontal scroll (`overflow-x:hidden` on page is a bug-mask, not
a fix; find the overflowing element instead).

Hard rules:

- Every tappable ≥44×44px, ≥8px apart. First tap always works: no
  hover-to-reveal on touch, no double-tap targets, `touch-action:manipulation`
  on all interactive elements.
- Inputs `font-size:16px` minimum (prevents iOS focus zoom).
- Nothing fixed/sticky may cover content: sticky toolbar + sticky buy bar
  get matching `scroll-margin-top` on anchored sections (`#reviews` etc.)
  and body bottom padding equal to buy-bar height when it is visible.
- Safe areas: `padding-bottom:env(safe-area-inset-bottom)` on sticky bar and
  filter sheet footer.
- Images: `max-width:100%; height:auto` inside aspect boxes; `srcset` via
  existing `SafeImage` — card image request ≤800w, PDP main ≤1200w.
- Long words/titles/currency: `overflow-wrap:break-word` on titles,
  `min-width:0` on every grid/flex child that holds text.

Reference CSS (implementer: place in `full-themes.css` under `.theme-zero`,
adapt class names to existing markup — `.product-card`, `.product-body`,
`.grid`, `.pill`, `.btn`, `.input`):

```css
/* ===== Zero: products ===== */
.theme-zero .product-card{position:relative;display:flex;flex-direction:column;
  height:100%;background:var(--z-bg);border:1px solid var(--z-line);
  border-radius:0;box-shadow:none;overflow:hidden}
.theme-zero .product-card img{width:100%;aspect-ratio:4/5;object-fit:cover;
  display:block;background:var(--z-img-bg);border-radius:0;
  transition:transform .16s ease-out}
@media(hover:hover) and (pointer:fine){
  .theme-zero .product-card:hover{border-color:#bdbdbd}
  .theme-zero .product-card:hover img{transform:scale(1.03)}
}
.theme-zero .product-body{display:flex;flex-direction:column;gap:4px;
  flex:1;padding:var(--z-pad);border-top:1px solid var(--z-line)}
.theme-zero .product-body b{font-size:15px;font-weight:600;line-height:1.35;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;
  overflow:hidden;min-height:2.7em}
.theme-zero .z-price{margin-top:auto;padding-top:8px;display:flex;flex-wrap:wrap;
  align-items:baseline;gap:8px;font-variant-numeric:tabular-nums}
.theme-zero .z-price b{font-size:15px;font-weight:700;color:var(--z-ink)}
.theme-zero .z-price .z-sale{color:var(--z-accent)}
.theme-zero .z-price s{color:var(--z-faint);font-size:13px}
.theme-zero .z-price .z-off{color:var(--z-accent);font-weight:700;font-size:13px}
.theme-zero .stars{color:var(--z-ink);letter-spacing:1px}

/* grid */
.theme-zero .grid{display:grid;gap:var(--z-gap);
  grid-template-columns:repeat(4,minmax(0,1fr))}
@media(max-width:1023px){.theme-zero .grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}}
@media(max-width:767px){.theme-zero .grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--z-gap-m)}}

/* quick actions */
.theme-zero .z-quick{position:absolute;left:0;right:0;bottom:0;height:44px;
  display:flex;background:rgba(255,255,255,.96);border-top:1px solid var(--z-line);
  transform:translateY(100%);transition:transform .16s ease-out;z-index:3}
.theme-zero .product-card:hover .z-quick,
.theme-zero .product-card:focus-within .z-quick{transform:none}
.theme-zero .z-quick button{flex:1;min-height:44px;background:none;border:0;
  font:700 12px var(--z-font);letter-spacing:.1em;text-transform:uppercase;
  color:var(--z-ink);cursor:pointer;touch-action:manipulation;
  -webkit-tap-highlight-color:transparent}
.theme-zero .z-quick button+button{border-left:1px solid var(--z-line)}
.theme-zero .z-quick button:hover{background:var(--z-ink);color:#fff}
@media(hover:none){
  .theme-zero .z-quick{display:none}              /* no hover bar on touch */
  .theme-zero .z-qv-btn{position:absolute;right:10px;bottom:10px;z-index:3;
    width:44px;height:44px;display:grid;place-items:center;background:#fff;
    border:1px solid var(--z-line);border-radius:0;color:var(--z-ink)}
}
@media(hover:hover){.theme-zero .z-qv-btn{display:none}}

/* shop toolbar + pills */
.theme-zero .z-toolbar{position:sticky;top:var(--header-h,64px);z-index:20;
  background:var(--z-bg);border-bottom:1px solid var(--z-line);
  padding:12px 0;display:flex;gap:12px;flex-wrap:wrap}
.theme-zero .pill{border-radius:0;border:1px solid var(--z-line);background:#fff;
  color:var(--z-ink);min-height:44px;padding:0 16px;display:inline-flex;
  align-items:center;gap:8px;font-size:14px;font-weight:600;
  touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.theme-zero .pill[aria-current="true"]{background:var(--z-ink);color:#fff;
  border-color:var(--z-ink);box-shadow:none}
.theme-zero .input,.theme-zero select.input{border-radius:0;min-height:44px;
  border:1px solid var(--z-line);font-size:16px;background:#fff}
.theme-zero .input:focus{border-color:var(--z-ink);outline:none;
  box-shadow:0 0 0 2px var(--z-bg),0 0 0 4px var(--z-accent)}

/* PDP */
.theme-zero .z-pdp{display:grid;grid-template-columns:55fr 45fr;gap:48px;
  align-items:start}
.theme-zero .z-pdp-info{position:sticky;top:calc(var(--header-h,64px) + 24px)}
.theme-zero .z-variant{min-width:44px;min-height:44px;padding:0 16px;
  border:1px solid var(--z-line);background:#fff;border-radius:0;
  font:600 14px var(--z-font);color:var(--z-ink);cursor:pointer;
  touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.theme-zero .z-variant[aria-checked="true"]{background:var(--z-ink);color:#fff;
  border-color:var(--z-ink)}
.theme-zero .btn{border-radius:0;min-height:52px;background:var(--z-ink);
  color:#fff;font:700 13px var(--z-font);letter-spacing:.12em;
  text-transform:uppercase;box-shadow:none;touch-action:manipulation}
.theme-zero .btn:active{transform:scale(.99)}
.theme-zero .btn:disabled{background:#f4f4f4;color:var(--z-faint)}
@media(max-width:1023px){
  .theme-zero .z-pdp{grid-template-columns:minmax(0,1fr);gap:24px}
  .theme-zero .z-pdp-info{position:static}
}
@media(max-width:767px){
  .theme-zero{--z-pad:12px}
  .theme-zero .product-body b{font-size:14px}
  .theme-zero .z-price b{font-size:14px}
  .theme-zero .z-badge{top:8px;left:8px;padding:4px 6px;font-size:10px}
}
@media(prefers-reduced-motion:reduce){
  .theme-zero .product-card img,.theme-zero .z-quick{transition:none}
  .theme-zero .product-card:hover img{transform:none}
  .theme-zero .btn:active{transform:none}
}
```

Note: `--header-h` must be the real rendered header height variable the
storefront already exposes (or set it in the Zero header spec) — sticky
offsets guessed in px will overlap the header on some store configs.

---

## 10. Accessibility & correctness checklist

- [ ] Contrast: ink/white, soft/white, white/accent, white/ink all ≥4.5:1
      (accent `#c8102e` on white ≈ 5.9:1 ✓; if seller accent fails, darken
      it for text use — never ship pale sale prices).
- [ ] Sale is never color-only: struck compare-at + % text carry the meaning.
- [ ] Sold-out variant strike is decorative; state also in `aria-label`
      ("Size L, sold out") and stock line text.
- [ ] Card link accessible name = title + price (+ "Sold out" when applicable);
      wishlist/quick-view buttons labelled with product title.
- [ ] Focus order: card link → wishlist → quick view; focus ring visible on
      image-backed buttons (accent outline + white offset).
- [ ] Quick view / filter sheet: focus trap, Esc closes, focus returns.
- [ ] `compareAt ≤ price` → no strike, no %, no SALE badge.
- [ ] Rating 0 / reviews off → no stars row anywhere (card, PDP, quick view).
- [ ] Variant range + sale: card never shows a discount % it cannot prove (§4).
- [ ] No image, 1 image, 10 images, video-first media: card + PDP hold layout,
      zero CLS (aspect boxes reserved).
- [ ] Title 120 chars, vendor 40 chars, price 7 digits, RTL store name:
      grid intact at 320px, no overflow, price row wraps cleanly.
- [ ] Unlisted/hidden/scheduled/archived products never render as cards
      (existing `isProductListed` guard — keep it).
- [ ] 360 / 390 / 412 / 768 / 1024 / 1280 screenshots: 2/2/2/3/4/4 columns,
      prices aligned per row, badges single, hearts clear of badges.
- [ ] Touch: every action works on first tap; nothing requires hover;
      sticky bar never covers Add-to-cart or footer links.
- [ ] Reduced motion: no scale, no slide, no pulse.
- [ ] Zero audit: search rendered page for border-radius >0, box-shadow
      (except focus/badge inset), gradients (except sold-out strike),
      accent used outside sale/active/focus. Any hit = defect.

## 11. Out of scope for this spec

Header/nav, hero, footer, cart drawer, checkout, theme picker/preview image,
preset registration in `lib/themes.ts` (name it `Zero`, desc: "Zero
decoration: white, ink, hairlines, square corners — the product is the
design."), and any data-model change. Zero needs **no new product fields**;
badge NEW derives from `createdAt`, BESTSELLER from an existing tag.
