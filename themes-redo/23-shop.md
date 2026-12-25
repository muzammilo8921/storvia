# 23 — Shop / Collections: full-page theming spec

Agent 23/30, themes redo. Read-only inspection; this file is the only write.
No shared code, build, or push was touched.

## 1. Scope inspected

| Surface | Route | Implementation today |
|---|---|---|
| Shop (all products, search + filters) | `/s/[storeSlug]/shop` | `app/s/[storeSlug]/shop/page.tsx` → shared `components/catalog-page.tsx` (149 lines) + `shop/shop.module.css` |
| Collection detail | `/s/[storeSlug]/collections/[collectionSlug]` | thin page → same `CatalogPage` with `fixedCollectionSlug`; unknown slug 404s there |
| Collections index | `/s/[storeSlug]/collections` | `collections/page.tsx` (52 lines), own markup, **no module CSS** |
| Loading (all three) | `loading.tsx` ×3 | shared `StoreGridLoading` (`components/loading.tsx`) |
| Chrome / tokens | `app/s/[storeSlug]/layout.tsx` | wraps all three: announcement/countdown, `StoreHeader`, `<main class="container">` (28px top / 20px bottom), WhatsApp, `StoreFooter` |
| Shared parts inside catalog | — | `Breadcrumbs`, `TrustBadges compact`, `CustomSelect`, `ViewToggle` (`catalog-view.*`), `ProductCard` (+ `WishlistHeart`, `QuickView`), `Pagination`, `EmptyState`, `RecentlyViewed` |
| Theme definitions | `lib/themes.ts` | 6 presets: `minimal`, `bold`, `elegant`, `fresh`, `luxe`, `rose` (+ seller `custom`) |
| Theme CSS that reaches these pages | `app/globals.css` (via root `app/layout.tsx`) | `.theme-<preset>` rules for `.btn/.input/.pill/.product-card/.stars/.container` only |
| Theme CSS that does **not** reach these pages | `app/s/[storeSlug]/full-themes.css` (3,541 lines) | imported **only** by store home `page.tsx` and `components/shopify-theme-editor.tsx` |

Behaviour that theming must not change (all already working, keep byte-for-byte
semantics): legacy `?collection=` → 308 to canonical collection URL with filters
preserved; search/sort/price/tag/vendor/type/rating/sale/stock filters; grid/list
`?view=`; pagination `?page/per=`; corrected-query + did-you-mean; active-filter
chips + Clear all; empty states (no products / no match / no collections);
metadata, canonical, `noindex` when filtered, ItemList/Collection JSON-LD;
server-rendered links so first tap works without JS.

## 2. Diagnosis — why shop/collections don't feel like the theme

1. **The full theme stops at the homepage.** `full-themes.css` (hero, marquee,
   category tiles, section heads, per-preset `.ft-*` treatments) is imported by
   the home page only. Shop/collections inherit just the generic
   `.theme-<preset> .btn/.input/.product-card` rules from `globals.css`, so
   navigating Home → Shop visibly drops the theme's world (backdrop, shapes,
   type treatment, motion) and lands on a generic page with themed cards.
2. **Catalog chrome is hardcoded light-white-glass.** `shop.module.css`,
   `catalog-view.module.css`, and the module CSS of breadcrumbs / pagination /
   trust-badges / empty-state / quick-view hardcode `rgba(255,255,255,.65–.96)`
   surfaces, `#111827/#374151/#6b7280` text, and a violet focus ring
   `rgba(109,40,217,.45)`. On **Dark Luxe** (`background:#111111`) the sticky
   filter bar, pills, chips, collection banner, view toggle, pagination and
   empty state render as bright white slabs with dark text — the single worst
   break. On Elegant/Rose/Fresh they ignore ivory/blush/lime entirely.
3. **Inline `style={{background:t.accent}}` defeats preset buttons.**
   `catalog-page.tsx` sets it on the Search button, active collection/sale/stock
   pills; `catalog-view.tsx` and `pagination.tsx` do the same for the active
   toggle/page; `product-card.tsx` inlines accent price colour (some presets
   already fight back with `!important`, e.g. Bold/Elegant/Fresh price rules).
   Consequences: Elegant's outlined gold button becomes a solid gold block;
   Bold's yellow gets **white** `.pillOn`/button text (unreadable); Luxe gold
   gets white text; gradients, borders, hard shadows from `globals.css` are
   overridden by the inline background. Seller-custom accent is respected, but
   preset identity and contrast are not — `--sv-button-text` exists in layout
   and is never used here.
4. **Collections index has no identity of its own.** It reuses `.product-card` /
   `.product-body` verbatim (so Elegant arches it, Rose pads it, Minimal makes
   it transparent, Bold hard-shadows it — by accident, not design), inline
   `letterSpacing:-1` H1, muted count, accent "Shop collection →". No cover
   treatment, no hover/entrance spec, description truncates at 120 chars inline.
   It looks like a product grid that happens to contain collections.
5. **Collection detail banner is a thumbnail, not a hero.** `.colBanner` is a
   white-glass strip with a 96px (64px mobile) square thumb + title + text,
   duplicating the H1 directly above it. A collection with a cover image should
   open like the home hero; one without should not show an empty-feeling strip.
6. **Page head is unthemed.** H1 = inline `letterSpacing:-1` (wrong for Elegant/
   Luxe serif, Bold italic-uppercase, Rose italic), count line hardcoded grey,
   no kicker/rule/backdrop. `TrustBadges compact` sits between head and filters
   in its own hardcoded glass.
7. **Grid is generic.** `.grid4` = `auto-fit,minmax(220px,1fr)`, gap 20px;
   mobile forced 2-up `!important` in `app/optimize.css` with 150px (128px
   ≤380px) image height overriding every preset's image height/aspect. List
   view needs a doubled class (`.list.list`) to beat that `!important`.
   Card image heights are fixed px per preset (240–340px), so column count
   changes crop, not aspect.
8. **Motion is one-size.** `rise` keyframe + 55ms stagger (capped at item 11)
   for head/bar/pills/banner/items in every theme; no per-preset easing,
   no scroll reveal parity with home `.ft-reveal`; reduced-motion is handled
   (keep).
9. **Loading skeleton is unthemed** (`StoreGridLoading` shared, light) — first
   paint on Luxe flashes light before the dark page.
10. **Custom themes** (`preset:'custom'`, seller colours/fonts/radius/cardStyle)
    get layout tokens (`--sv-accent/-primary/-surface/-muted/-button-text/
    -radius`, `cardstyle-*`, `headerstyle-*`) but catalog CSS ignores all of
    them except inline accent — a custom dark store hits bug 2 exactly like Luxe.

## 3. Principle

Shop, collection detail, and collections index are **full theme pages**, same
world as home: same backdrop, surface, shape language, type treatment, button
language, and motion character as `full-themes.css` home sections — applied to
catalog anatomy. One shared catalog implementation stays (shop ≡ collection
detail); theming is a token + preset layer over it, never per-page forks.
Minimal text, no new copy blocks, no explanations under buttons.

## 4. Token contract (the fix everything hangs on)

Layout already emits on `.sv-storefront`: `--sv-radius`, `--sv-accent`,
`--sv-primary`, `--sv-surface`, `--sv-muted`, `--sv-button-text`, plus
`theme-<preset>`, `cardstyle-<style>`, `headerstyle-<style>` classes, inline
`background/color/fontFamily/fontSize`, and heading font/weight/size rules.
Add (layout, once) and consume everywhere in catalog:

```css
--sv-bg            /* = t.background */
--sv-text          /* = t.text */
--sv-heading-font / --sv-body-font
--sv-border        /* color-mix(in srgb, var(--sv-text) 12%, transparent) default;
                      presets override (gold hairline, 3px black, dashed lime…) */
--sv-surface-soft  /* color-mix(in srgb, var(--sv-surface) 72%, transparent) — glass */
--sv-on-accent     /* = t.buttonText; MUST be used wherever accent is a fill */
--sv-focus         /* accent-derived ring, ≥3:1 on bg */
--sv-shadow        /* preset shadow (soft / hard offset / gold glow / none) */
--sv-sticky-top    /* header height + 12px; filter bar sticks below header, not under it */
```

Rules:
- **No hardcoded hex/rgba-white in catalog CSS.** Every surface/text/border/
  shadow/focus colour resolves through tokens or a `.theme-<preset>` override.
  This alone fixes Luxe + custom-dark.
- **Delete inline accent backgrounds** in `catalog-page.tsx`,
  `catalog-view.tsx`, `pagination.tsx`, collections index, and price colour in
  `product-card.tsx`. Replace with classes (`.sv-btn-accent`, `.is-on`,
  `.sv-price`) styled by tokens + preset. Seller accent still flows via
  `--sv-accent`; preset button *language* (outline/gradient/hard-shadow/pill)
  survives; text on accent is always `--sv-on-accent` (fixes Bold yellow /
  Luxe gold white-text).
- Preset CSS may still hardcode its own palette (as `globals.css` does), but
  only inside `.theme-<preset>` selectors, and must set the tokens above so
  shared components inherit without knowing the preset.
- Radius: catalog surfaces use `var(--sv-radius)` (bar, banner, cards, chips
  may use pill/preset shape overrides — Bold square, Fresh leaf-corner, Rose
  round, Elegant arch imagery, Minimal 0–4px).

## 5. Anatomy spec (all three pages)

Order is fixed; only treatments change per preset (§6).

### 5.1 Page backdrop
Full-bleed theme backdrop behind `<main class="container">`, continuous with
home: Minimal plain white/hairline grid hint; Bold white + hazard/yellow
accent band; Elegant ivory + faint double-rule; Fresh seed-dot on
`#f7fee7`; Luxe near-black + gold hairline glow; Rose petal-blush gradient.
Implement as `.theme-<preset> .sv-catalog::before` (fixed/absolute, `z-index:-1`,
`pointer-events:none`) or on `.sv-storefront` scoped by a catalog wrapper class
— **not** by importing all of `full-themes.css` into layout (3,541 lines of
home-only `.ft-*` on every storefront page). Extract shared backdrop/token
rules into the catalog stylesheet (§8).

### 5.2 Head block
- Breadcrumbs: token colours (`--sv-muted` → `--sv-text` hover/current),
  preset separator (› default; Rose ♥-dot; Bold `/`; Elegant/Luxe thin rule
  spacing), 44px tap targets (today links are 32px min-height — raise).
- Kicker (optional, preset-driven, existing words only): store name or
  "Collections" in home `.ft-kicker` style (letterspaced uppercase; Rose
  italic serif instead; Bold italic 900). No new marketing copy.
- H1: heading font/weight/size from layout tokens; **remove inline
  `letterSpacing:-1`**; per-preset case/style (Bold uppercase italic,
  Elegant/Luxe letterspaced serif 600, Rose italic, Minimal uppercase
  tight, Fresh 800 rounded feel). Collection detail H1 = collection title;
  shop H1 = "Shop"; index H1 = "Collections" (unchanged words).
- Count line: `--sv-muted`, count number `--sv-text`; keep `aria-live`.
- Corrected-query notice: token surface/border, preset radius; not white glass.

### 5.3 Trust badges (compact)
Keep position/content; restyle to token surface + preset border/shadow;
icon chip uses accent at low mix with `--sv-on-accent`-safe glyph, not the
hardcoded lime gradient (today it is Fresh-green in every theme).

### 5.4 Sticky filter bar
The centrepiece control. Keep every field and the GET form semantics
(search, collection select [shop only], sort, min/max, tag/vendor/type/rating
when facets exist, per-page, Search button; hidden sale/stock/view inputs).
- Surface: `--sv-surface-soft` + blur where preset is glassy (Rose, Fresh,
  custom-light); solid `--sv-surface` + preset border/shadow where not
  (Bold 3px black + hard shadow, Minimal hairline flat, Elegant ivory +
  gold hairline, Luxe `#171717` + gold hairline). Sticky at `--sv-sticky-top`,
  z-index below header, above grid; shadow deepens when stuck (scroll-state
  class optional, CSS-only fallback fine).
- Inputs/selects: inherit preset `.input` language from `globals.css`
  (already themed) — but bar must not re-skin them white
  (`.bar :global(.input){background:rgba(255,255,255,.85)}` is deleted).
  `CustomSelect` menu (`.sv-select-menu`, portalled) must be token-styled too:
  surface, text, selected = accent + `--sv-on-accent`, focus ring `--sv-focus`.
  Verify portal inherits `.sv-storefront` tokens — if portalled to `body`,
  tokens must be re-declared on the menu from the same variables (known risk,
  test explicitly).
- Search button: preset `.btn` exactly as home CTA (`.ft-btn` parity), no
  inline accent. Full-width on mobile (keep current flex behaviour).
- Mobile: bar wraps to 2 rows max before grid (search full row; sort + Search
  second row; price/facets collapse behind the existing fields wrapping —
  no new JS disclosure unless it is server-link based). Inputs ≥44px, font
  ≥16px to prevent iOS zoom.

### 5.5 Collection pills + sale/stock toggles
Keep links/counts/`aria-current`. Restyle: inactive = token surface, preset
border, `--sv-text`; active = accent fill + `--sv-on-accent` + preset active
treatment (Bold: yellow fill, black text, 3px border, hard shadow, slight
skew; Elegant/Luxe: gold outline + tinted fill, letterspaced; Rose: pink
gradient pill + glow; Fresh: lime fill, leaf radius; Minimal: black fill,
square). Count badge: `color-mix` of current colour, never hardcoded grey.
Horizontal scroll row on mobile (no wrap to 3 rows), scroll-snap, edge fade,
44px targets (keep), first tap = navigation (keep server links).

### 5.6 Collection banner (detail; also when shop filtered by collection)
- With cover image: full-width hero band (home `.ft-banner` parity):
  image cover, preset shape (Elegant arch top, Bold bordered + hard shadow,
  Rose 34px + glass copy panel, Luxe gold hairline + dark shade, Fresh leaf
  corners, Minimal flat full-bleed), title + description over/after shade
  with guaranteed contrast, min-height ~240px desktop / 180px mobile.
  Do not repeat the H1 verbatim if banner shows title — banner carries
  description; H1 stays for SEO/a11y (visually merge: H1 inside banner).
- Without image: typographic band (backdrop pattern + title + description),
  no empty glass strip, no broken thumb.
- Description: clamp 3 lines with full text available (title attr / expand
  link only if already present — do not invent features; clamp is visual).

### 5.7 Active-filter chips + Clear all
Token surface/border, preset radius (Bold square/skew, others pill), × disc
`color-mix`, 44px targets (keep), Clear all = accent text with underline
offset, `--sv-focus` ring. Chips row label "Active filters:" in `--sv-muted`.

### 5.8 Toolbar row (view toggle + result count echo)
`ViewToggle` restyled to token surface; active segment = accent +
`--sv-on-accent` + preset shape (not hardcoded `#111827`). Keep `?view=`
links, `scroll={false}`, aria-current. Align toggle end / count start on
desktop; toggle full-width segmented on mobile.

### 5.9 Product grid + card
- Grid: explicit columns per breakpoint, not auto-fit drift:
  ≥1200px 4, 900–1199 3, 640–899 3 (2 if list), <640 2, list = 1.
  Gap per preset (Minimal 28/20, Bold 20, Elegant 26, Fresh 18, Luxe 20,
  Rose 18; mobile 12). Remove dependence on `optimize.css` `!important`
  for catalog (scope a `.sv-catalog .grid4` rule that wins by specificity/
  order in the new stylesheet; leave global rule for other pages).
- Card: reuse home card treatment per preset (already largely in
  `globals.css` `.theme-* .product-card` — keep, de-duplicate with
  `full-themes.css` home card rules so home/shop cards are identical).
  Image: `aspect-ratio` per preset (Minimal 4/5, Bold 1/1, Elegant 3/4 arch,
  Fresh 4/3, Luxe 4/5, Rose 4/3 inset) instead of fixed px heights;
  `object-fit:cover`; hover zoom only where home does it; sold-out `.pill`
  preset-styled (already), wishlist heart + quick-view trigger token
  surface (not white), quick-view dialog token surface/text (today
  `rgba(255,255,255,.96)` + `#111827` — breaks Luxe).
- Title/short-desc/rating/price: token text/muted; stars preset colour
  (already); price `.sv-price` (accent or preset price treatment — Bold
  yellow tag, Fresh lime leaf badge, Elegant italic gold, Luxe gold,
  Rose pink, Minimal black) with compare-at muted strikethrough; no inline
  colour, no `!important` needed once inline is gone.
- Entrance: stagger ≤12 items, preset easing/duration (Minimal slow fade-up,
  Bold snappy translate, Elegant slow fade, Fresh springy, Luxe slow fade +
  gold shimmer border optional, Rose soft rise); `prefers-reduced-motion`
  = none (keep). No layout shift: aspect-ratio reserves image space.
- List view: horizontal card, image 190px desktop / 118px mobile (keep
  proportions), same preset shapes; Elegant arch becomes left-arch;
  Bold shadow retained; text block token colours.

### 5.10 Pagination
Token surface/border, active = accent + `--sv-on-accent` + preset shape,
disabled muted, "Showing X–Y of Z" muted, 44px targets, focus ring token.
Keep href builder (filters preserved, page reset rules unchanged).

### 5.11 Empty states
`EmptyState` tokenised (surface, dashed preset border — Bold solid 3px,
Elegant gold hairline, Luxe gold dashed on dark), icon chip accent-mix,
title heading font, description muted, action = preset `.btn` / `.btn
secondary`. Did-you-mean link accent. Three variants unchanged in copy.

### 5.12 Recently viewed
Same grid/card spec as §5.9, section head = home `.ft-head` parity
(H2 preset style + optional View-all link), separated by preset rule.
Only when `recently` app on (unchanged).

### 5.13 Collections index (own identity)
- Head per §5.2. Grid = §5.9 columns (collections may go 3-up desktop for
  larger covers: ≥1200 3, 640–1199 2–3, <640 2; decide once, all presets).
- Collection card = **cover card**, not product card: new classes
  (`.sv-col-card`, `.sv-col-cover`, `.sv-col-body`) so product-card preset
  quirks don't leak. Cover = collection image or first product image
  (existing fallback) at preset aspect/shape (Elegant arch, Fresh leaf,
  Rose round, Bold bordered, Luxe gold hairline, Minimal flat), hover zoom
  parity with home `.ft-cat`; title heading font; count muted; description
  clamp 2 lines (CSS line-clamp, drop 120-char slice); CTA "Shop collection →"
  as preset text-link (accent, arrow slides on hover; Bold uppercase tag;
  Elegant/Luxe letterspaced small caps). Whole card is the link (keep),
  focus-visible ring token, entrance stagger like grid.
- Empty index: §5.11 with "Browse all products" action (unchanged).
- `noindex` collections stay excluded (unchanged); counts are live listed
  counts (unchanged).

### 5.14 Loading skeleton
`StoreGridLoading` tokenised: backdrop = `--sv-bg`, blocks =
`color-mix(text 8%)` shimmer, shapes = preset radius/aspect, head + bar +
grid silhouette matching §5 anatomy so no layout jump. No light flash on Luxe.

## 6. Per-preset treatment table

| Element | Minimal | Bold | Elegant | Fresh | Luxe | Rose |
|---|---|---|---|---|---|---|
| Backdrop | white, hairlines | white, yellow band | ivory, double rule | seed-dots `#f7fee7` | `#111`, gold glow | blush gradient |
| Head | uppercase, tight, black rule | italic 900 uppercase, yellow highlight | serif 600, gold rule, centred option | 800, leaf accent | serif, letterspaced, gold rule | italic serif, pink accent |
| Filter bar | flat, 1px `#e5e5e5`, square | white, 3px black, hard shadow, square | ivory, gold hairline, 2px | white glass, dashed lime, pill inputs | `#171717`, gold hairline, 2px | white glass, pink border, round |
| Active pill | black/white square | yellow/black, 3px, skew | gold tint, gold text | lime/white, leaf radius | gold tint, gold text | pink gradient/white, glow |
| Banner | flat full-bleed | 3px + hard shadow | arch top | leaf corners | gold hairline, dark shade | round + glass copy |
| Card | transparent, no border, 4/5 img | 3px, hard shadow→yellow hover, 1/1 | transparent, arch img, centred text | leaf radius, dotted stitch, tilt hover | `#171717`, gold border hover, 4/5 | white glass, 34px, inset img |
| Price | black 500 | yellow tag, skew | italic gold | lime leaf badge | gold | pink 700 |
| Motion | slow fade-up | snappy 150ms | slow fade 600ms | spring | slow fade | soft rise |
| Focus ring | black | black/yellow offset | gold | lime-dark | gold | pink |

Custom preset: token-only column (surface/border/shadow derived by mix from
seller colours, radius/cardStyle/headerStyle honoured, heading/body fonts
honoured, on-accent = seller buttonText). Must pass dark-custom test (§9).

## 7. Responsive, RTL, a11y

- Breakpoints: 1200 / 900 / 640 / 380. Container max-width per preset stays
  (1080–1180 in `globals.css`); catalog must not exceed it; safe-area padding
  on mobile (keep `optimize.css` container rule).
- Mobile first-tap: every pill/chip/toggle/pagination/breadcrumb/CTA ≥44px,
  `touch-action:manipulation`, no hover-only affordances, press feedback.
- Sticky bar must not cover content/anchors: `scroll-margin-top` already
  96px in layout — set from `--sv-sticky-top` + header; verify with
  announcement + countdown bars present.
- RTL/Urdu (`dir=rtl` from layout): use logical properties
  (`margin-inline`, `padding-inline`, `inset-inline`) in new CSS; pills row
  and pagination mirror; price/count numerals unchanged. Nastaliq heading
  line-height bump when `lang=ur`.
- Contrast: body/muted ≥4.5:1 on bg and surface; on-accent ≥4.5:1 (if seller
  accent+buttonText fails, still honour seller choice on fills but keep
  focus ring ≥3:1 — do not silently recolour brand); focus-visible everywhere,
  never `outline:none` without replacement.
- Semantics unchanged: one H1, banner H2, breadcrumbs nav, search form role,
  aria-current on pills/toggle/pagination, aria-live count, alt text as today.

## 8. Implementation shape (for the integrating agent)

1. New `app/s/[storeSlug]/catalog-theme.css` (global, `.sv-catalog` scoped):
   tokens consumption, anatomy §5, preset overrides §6. Import it in
   `components/catalog-page.tsx` and `collections/page.tsx` (or storefront
   layout if size allows — measure; do **not** import `full-themes.css`
   wholesale into layout). Extract only shared backdrop/head/card rules from
   `full-themes.css`; home keeps its file; de-duplicate card rules into one
   place imported by both.
2. Add `sv-catalog` wrapper class in `CatalogPage` root and collections index
   root; add `.sv-col-*` classes on index; banner H1 merge (§5.6).
3. Tokenise module CSS in place: `shop.module.css`, `catalog-view.module.css`,
   `breadcrumbs/pagination/trust-badges/empty-state/quick-view` module CSS —
   replace hardcoded colours with tokens (these components are used beyond
   catalog; tokenising is safe wherever `.sv-storefront` tokens exist, and
   must fall back gracefully outside it: `var(--sv-surface,#fff)` etc.).
4. Remove inline accent styles listed in §2.3; add `.sv-btn-accent/.is-on/
   .sv-price` classes. Keep `accent` props only where a component genuinely
   needs the value (ideally none after tokens).
5. Layout: emit `--sv-bg/-text/-border/-surface-soft/-on-accent/-focus/
   -shadow/-sticky-top` (§4). No other layout change.
6. No data/API/route/SEO changes. No new copy. No JS behaviour changes
   (form, links, view, pagination identical).

## 9. Acceptance QA (per preset × page, plus custom-dark)

Pages: shop, shop filtered (sale+tag+price), shop empty-search, collection
detail with/without cover, collections index, index empty, list view,
page 2. Presets: all 6 + one custom light + one custom dark.
Viewports: 1440, 1024, 768, 412, 360. Check:

- [ ] Home → Shop → Collection → Collections: same backdrop/shape/type world,
      no white-glass slabs on Luxe/custom-dark, no light skeleton flash.
- [ ] Active pill/toggle/page/Search: readable text (Bold yellow/black,
      Luxe gold/dark), preset button language intact, seller accent honoured
      on custom.
- [ ] Filter bar sticky under header (with announcement/countdown on),
      selects menu themed + readable, first tap works, filters/chips/clear/
      pagination preserve state exactly as before.
- [ ] Grid columns/aspect per §5.9, no crop jump, list view correct,
      wishlist/quick-view themed, sold-out/rating/price/compare-at correct.
- [ ] Collection banner hero (image) / typographic (no image); index cover
      cards distinct from product cards; counts/descriptions correct.
- [ ] Empty states + did-you-mean themed; recently-viewed matches grid.
- [ ] Keyboard: visible focus on every control; reduced-motion: no animation;
      RTL Urdu: mirrored pills/pagination, no overlap; 360px: no horizontal
      scroll, 44px targets, bar ≤2 rows.
- [ ] Regression: legacy `?collection=` redirect, 404 unknown collection,
      metadata/noindex/JSON-LD unchanged, build passes.

## 10. Out of scope

Search page (`/search`, duplicates catalog wiring — apply same tokenisation
in its own pass; do not fork styles), product detail, cart/checkout, theme
editor preview (must re-check preview after §8.1 import change), new filter
features, copy changes.
