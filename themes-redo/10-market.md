# Storvia Theme 10 — Market (Marketplace)

> Daraz / Amazon-**inspired** in structure and density only. Original name, palette, type, icons, copy, and layout details. Do not copy logos, trade dress, exact colour blocking, button shapes, or proprietary UI patterns verbatim. No "Daraz", "Amazon", "Prime", "Buy Now" clone branding in shipped UI — use seller's own store name/logo and generic labels below.

**Purpose:** A full-page, high-density marketplace theme for sellers with large catalogues (electronics, home, fashion, grocery, general store) who need search-first discovery, fast scanning, price/deal clarity, and trust signals — without looking cluttered or cheap.

**Design principle:** Dense but clean = many products per viewport, strict grid, one accent, lots of white, small consistent type, no decorative gradients/shadows except functional elevation. Every pixel earns its place: price, rating, delivery, discount.

---

## 1. Identity

| Token | Value |
|---|---|
| Theme id | `market` |
| Display name | Market |
| Tagline (picker) | Search-first. Deals up front. |
| Best for | 100+ SKUs, multi-category, discount / COD / fast-delivery sellers |
| Not for | Single-product, luxury minimal, portfolio |
| Density | Compact (default) / Comfortable toggle in editor |
| Radius | 8px cards, 6px inputs/buttons, 999px pills/chips only |
| Elevation | `0 1px 2px rgba(16,24,40,.06)` resting; hover `0 4px 16px rgba(16,24,40,.10)` |
| Motion | 160ms ease-out; no bounce, no parallax, respect `prefers-reduced-motion` |

### Palette — original, not Daraz orange / Amazon navy-yellow clone

Avoid Daraz `#F57224` orange header and Amazon `#131921 / #FFD814` navy/yellow pairing. Market uses deep teal + warm amber on off-white — marketplace energy, distinct identity.

```css
:root{
  --mkt-bg:#F4F6F5;            /* page */
  --mkt-surface:#FFFFFF;
  --mkt-surface-2:#EEF2F0;
  --mkt-ink:#14201D;           /* primary text */
  --mkt-ink-2:#475650;         /* secondary */
  --mkt-ink-3:#7A8A84;         /* meta */
  --mkt-line:#E2E8E5;
  --mkt-brand:#0B5C4D;         /* header / primary — deep teal */
  --mkt-brand-ink:#FFFFFF;
  --mkt-brand-soft:#E3F0EB;
  --mkt-accent:#E8A317;        /* deal / CTA highlight — amber, sparing */
  --mkt-accent-ink:#1D1600;
  --mkt-deal:#C81E3A;          /* price cut / % off only */
  --mkt-deal-soft:#FDECEF;
  --mkt-ok:#137547;            /* in stock, free delivery */
  --mkt-star:#E8A317;
  --mkt-focus:#0B5C4D;
  --mkt-header-h:60px;
  --mkt-subnav-h:40px;
  --mkt-max:1320px;
  --mkt-gutter:16px;
  --mkt-card-pad:12px;
  --mkt-radius:8px;
  --mkt-font:"Inter",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
}
@media (prefers-color-scheme:dark){
  /* Optional dark variant — editor toggle, not auto-forced on storefront */
  .mkt[data-theme="dark"]{
    --mkt-bg:#0E1513;--mkt-surface:#16201D;--mkt-surface-2:#1C2925;
    --mkt-ink:#EDF3F0;--mkt-ink-2:#B7C4BE;--mkt-ink-3:#84968E;--mkt-line:#263631;
    --mkt-brand:#0E6B59;--mkt-brand-soft:#17332C;--mkt-deal-soft:#3A1620;
  }
}
```

Seller customisation (editor): brand colour (header), accent colour, logo, announcement text, currency, density. Guardrail: auto-check contrast ≥4.5:1 for header text / CTA text; warn, don't silently ship unreadable.

### Typography — small, scannable

```css
.mkt{font-family:var(--mkt-font);color:var(--mkt-ink);background:var(--mkt-bg);
  font-size:14px;line-height:1.45;-webkit-font-smoothing:antialiased}
.mkt h1{font-size:22px;line-height:1.2;font-weight:750;letter-spacing:-.01em}
.mkt h2{font-size:17px;line-height:1.25;font-weight:720}   /* section heads */
.mkt h3{font-size:14px;font-weight:650}
.mkt .price{font-size:17px;font-weight:780;letter-spacing:-.01em;font-variant-numeric:tabular-nums}
.mkt .price--lg{font-size:26px}
.mkt .meta{font-size:12px;color:var(--mkt-ink-2)}
.mkt .meta--xs{font-size:11px;color:var(--mkt-ink-3)}
/* Title clamp — never push card height */
.mkt .clamp-2{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
```

No display/serif fonts. Numbers tabular everywhere prices/counts appear.

---

## 2. Page Map (full-page theme — every route themed)

| Route | Template | Key blocks |
|---|---|---|
| `/` | Home | Header, category rail, hero carousel + side promos, deal strip, category tiles, product rails, banner, best-sellers grid, trust strip, footer |
| `/collections/:slug`, `/search?q=` | Listing | Breadcrumb, filter sidebar / drawer, sort bar, dense grid, pagination / load-more |
| `/products/:slug` | Product | Gallery + thumbs, buy box, variants, delivery estimate, seller box, specs, reviews, Q&A, related rail, sticky mobile buy bar |
| `/cart` | Cart | Line items, qty steppers, free-shipping progress, coupon, summary, checkout CTA |
| `/checkout` | Checkout | Use Storvia checkout; theme header/footer slim, no distractions |
| `/account/*` | Account | Orders, addresses, wishlist — same header, left nav |
| `/pages/:slug`, blog | Content | Narrow 760px column inside market shell |
| 404 / empty search | Empty | Search suggestions, popular categories, product rail |

All pages share header/footer except checkout (slim). No bottom mobile menu bar (per owner direction) — mobile nav = header icons + hamburger drawer + sticky buy bar on PDP only.

---

## 3. Header (sticky, search-first)

Structure (desktop ≥1024px):

```
[Announcement bar — optional, 32px, brand-soft, centred, dismissible]
[Logo] [Deliver to ▾] [ Search: category ▾ | input.............. | 🔍 ] [Account] [Orders] [Wishlist ♡n] [Cart 🛒n]
[☰ All categories] [Electronics] [Fashion] [Home] [Beauty] [Grocery] … [Today's deals] [Sell / Help — right]
```

- Sticky: main row only on scroll; announcement + subnav scroll away. Add shadow on stuck.
- Search is the hero: flex-grow, min 420px desktop, white pill-in-rect (6px radius), category select left inside, amber search button right (icon + "Search" ≥1280px, icon-only below).
- Live suggestions dropdown: recent, trending terms, product mini-rows (thumb, title, price). Keyboard: ↑↓ Enter Esc, `aria-expanded`, listbox roles.
- Deliver-to: opens location modal (city / postcode) → drives delivery estimate + shipping copy site-wide. Store in cookie/localStorage.
- Cart/wishlist counts: amber badge, updates without reload, `aria-live="polite"`.
- Subnav: horizontal scroll on overflow, no wrap, fade edge; "Today's deals" in `--mkt-deal`, rest ink on surface (not a second coloured bar — keeps it distinct from Amazon).

Mobile (<768px):
```
[☰] [Logo]            [Account] [Cart n]
[ Search input.................... 🔍 ]   ← full-width second row, sticky with header
[Chips scroll: Deals · Electronics · Fashion · Home …]
```
Search row stays visible — marketplace shoppers search, don't browse menus.

```css
.mkt-header{position:sticky;top:0;z-index:60;background:var(--mkt-brand);color:var(--mkt-brand-ink)}
.mkt-header__row{max-width:var(--mkt-max);margin:auto;display:flex;align-items:center;
  gap:14px;padding:10px var(--mkt-gutter);min-height:var(--mkt-header-h)}
.mkt-search{flex:1;display:flex;background:#fff;border-radius:6px;overflow:hidden;
  outline:2px solid transparent;outline-offset:2px}
.mkt-search:focus-within{outline-color:var(--mkt-accent)}
.mkt-search select{border:0;background:var(--mkt-surface-2);font-size:12px;padding:0 8px;max-width:132px}
.mkt-search input{flex:1;border:0;padding:11px 12px;font-size:14px;color:var(--mkt-ink);min-width:0}
.mkt-search button{background:var(--mkt-accent);color:var(--mkt-accent-ink);border:0;
  padding:0 18px;font-weight:700;cursor:pointer}
.mkt-subnav{background:var(--mkt-surface);border-bottom:1px solid var(--mkt-line)}
.mkt-subnav__row{max-width:var(--mkt-max);margin:auto;display:flex;gap:4px;overflow-x:auto;
  padding:0 var(--mkt-gutter);scrollbar-width:none}
.mkt-subnav a{white-space:nowrap;padding:10px 10px;font-size:13px;font-weight:600;color:var(--mkt-ink-2);text-decoration:none}
.mkt-subnav a:hover,.mkt-subnav a[aria-current]{color:var(--mkt-brand);box-shadow:inset 0 -2px var(--mkt-brand)}
@media(max-width:767px){
  .mkt-header__row{flex-wrap:wrap;gap:8px;padding-block:8px}
  .mkt-search{order:3;flex-basis:100%}
  .mkt-search select{display:none} /* category via drawer/filters on mobile */
  .mkt-hide-mobile{display:none!important}
}
```

---

## 4. Home Layout

Max width 1320px, 16px gutters (12px mobile). Sections spaced 20px desktop / 14px mobile. Every section = white card panel on `--mkt-bg` OR full-bleed strip; alternate to create rhythm without colour noise.

### 4.1 Hero zone
Grid: `2fr 1fr` desktop (carousel + 2 stacked promo cards), stacked mobile.
- Carousel: 21:9 desktop / 16:10 mobile, autoplay 5s, pause on hover/focus, dots + arrows, swipe. Slide = image + headline + CTA; text left on scrim, never baked into image only (a11y + translation).
- Side promos: e.g. "Free delivery over Rs 2,000", "COD available" — icon, 2 lines, link. Seller-editable.
- Category rail (left of hero ≥1280px, optional): vertical list with icons, hover flyout. Below 1280px becomes tile row under hero.

### 4.2 Category tiles
8–12 tiles, grid `repeat(auto-fill,minmax(104px,1fr))`, image 1:1 rounded, label 12px centred, hover lift. No tile = no section (hide if seller has <4 categories).

### 4.3 Deal strip ("Today's deals")
Header row: title + countdown timer (real end time from promotion, not fake evergreen) + "See all →". Horizontal scroll rail of deal cards with progress bar ("Sold: 68%") only when stock data is real. Timer `aria-label` updates per minute, not per second.

### 4.4 Product rails + grids
Rails: horizontal scroll-snap, peek next card, arrow buttons desktop. Grids: see §6. Rail titles seller-editable ("Best sellers", "New arrivals", "Under Rs 999", category name). "See all" links to collection.

### 4.5 Trust strip
4 items, icon + bold line + meta: Fast delivery · Cash on delivery · Easy returns (state real window) · Secure checkout. Only show claims the seller enabled in settings — never hard-code promises.

### 4.6 Footer
4 columns (Shop / Help / About / Contact+social) + payment icons row + copyright + policy links. Brand-ink background (`#0E2A24` tint of brand) or surface with top border — editor choice, default surface to stay light/clean. Newsletter input only if seller enabled it.

---

## 5. Product Card (the core unit — get this right)

Anatomy, top→bottom, fixed rhythm so rows align:
1. Image 1:1, `object-fit:cover`, lazy, skeleton shimmer; badge top-left (`-32%` deal-soft/deal text, or `New`, `Best seller` — max 1); wishlist heart top-right (44px touch target, filled when saved).
2. Brand / store line (11px, ink-3, optional).
3. Title, 2-line clamp, 13.5px, weight 550.
4. Rating row: stars (partial fill), `4.6 (1,240)` — hide entirely if 0 reviews, never fake.
5. Price row: current price (deal colour only if discounted), compare-at struck, `-32%`.
6. Delivery line: `Free delivery` (ok) or `+ Rs 199 delivery` · `Arrives Thu` if estimate known.
7. Add button: full-width, brand-soft bg / brand text; on hover/focus solid brand. `Add to cart` / `Choose options` (variants) / `Out of stock` disabled. Quick-add must not navigate.

```css
.mkt-grid{display:grid;gap:12px;grid-template-columns:repeat(2,1fr)}
@media(min-width:640px){.mkt-grid{grid-template-columns:repeat(3,1fr)}}
@media(min-width:900px){.mkt-grid{grid-template-columns:repeat(4,1fr)}}
@media(min-width:1200px){.mkt-grid{grid-template-columns:repeat(5,1fr)}}
/* Listing page with sidebar: 4 cols ≥1200, 3 ≥900 (see §7) */
.mkt-card{background:var(--mkt-surface);border:1px solid var(--mkt-line);
  border-radius:var(--mkt-radius);overflow:hidden;display:flex;flex-direction:column;
  transition:box-shadow .16s ease-out,transform .16s ease-out}
.mkt-card:hover{box-shadow:0 4px 16px rgba(16,24,40,.10)}
.mkt-card__media{position:relative;aspect-ratio:1;background:var(--mkt-surface-2)}
.mkt-card__media img{width:100%;height:100%;object-fit:cover;display:block}
.mkt-badge{position:absolute;top:8px;left:8px;background:var(--mkt-deal-soft);color:var(--mkt-deal);
  font-size:11px;font-weight:750;padding:3px 7px;border-radius:999px}
.mkt-card__body{padding:var(--mkt-card-pad);display:flex;flex-direction:column;gap:5px;flex:1}
.mkt-card__add{margin-top:auto;width:100%;padding:9px;border:0;border-radius:6px;cursor:pointer;
  background:var(--mkt-brand-soft);color:var(--mkt-brand);font-weight:700;font-size:13px}
.mkt-card__add:hover{background:var(--mkt-brand);color:#fff}
.mkt-card__add:disabled{background:var(--mkt-surface-2);color:var(--mkt-ink-3);cursor:not-allowed}
.mkt-rail{display:grid;grid-auto-flow:column;grid-auto-columns:min(220px,44vw);
  gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;padding-bottom:6px;scrollbar-width:none}
.mkt-rail>*{scroll-snap-align:start}
@media(prefers-reduced-motion:reduce){.mkt *{transition:none!important;scroll-behavior:auto!important}}
```

Density toggle: Comfortable = gap 16px, pad 16px, 4 cols max desktop; Compact (default above).

---

## 6. Listing / Search Results

- Layout: sidebar 240px + results, gap 20px; sidebar collapses to drawer <900px ("Filters" button with active-count badge).
- Filters: category tree, price range (min/max inputs + preset chips), rating (4★ & up), brand checkboxes with counts, availability, free-delivery / COD toggles, attributes per category. Applied filters = removable chips above grid; "Clear all".
- Sort bar: result count (`1,248 results for "earbuds"`), sort select (Relevance, Price ↑, Price ↓, Rating, Newest, Best selling), grid/list toggle (list = horizontal cards, desktop only).
- Pagination: numbered + prev/next desktop; "Load more" mobile. Preserve filters/sort in URL query (shareable, back-button safe).
- Empty state: illustration-free, plain: "No results for X" + spelling suggestion + popular categories + best-sellers rail. Never a blank page.
- Sponsored/featured products, if ever added: labelled "Featured" visibly. No dark patterns.

```css
.mkt-listing{display:grid;gap:20px;max-width:var(--mkt-max);margin:auto;padding:16px var(--mkt-gutter)}
@media(min-width:900px){.mkt-listing{grid-template-columns:240px 1fr}
  .mkt-listing .mkt-grid{grid-template-columns:repeat(3,1fr)}}
@media(min-width:1200px){.mkt-listing .mkt-grid{grid-template-columns:repeat(4,1fr)}}
.mkt-filters{background:var(--mkt-surface);border:1px solid var(--mkt-line);
  border-radius:var(--mkt-radius);padding:16px;align-self:start;position:sticky;top:calc(var(--mkt-header-h) + 16px)}
.mkt-chip{display:inline-flex;gap:6px;align-items:center;background:var(--mkt-brand-soft);
  color:var(--mkt-brand);border-radius:999px;padding:4px 10px;font-size:12px;font-weight:650}
```

---

## 7. Product Page (PDP)

Desktop 3-column: gallery `minmax(320px,5fr)` · details `6fr` · buy box `300px`. Tablet: gallery+details, buy box below details. Mobile: stacked + sticky bottom buy bar.

- **Gallery:** main 1:1, thumb rail (vertical desktop / horizontal mobile), zoom on hover (desktop) / pinch (mobile), video thumb if present, badge overlay. Keyboard navigable.
- **Details:** breadcrumb, title (20px), rating + review count + answered-questions link, price block (price-lg, compare-at, % off, tax note "Inclusive of tax" if true), variant selectors (swatches for colour, pills for size, disabled = struck + tooltip), key features bullets (max 5), delivery estimate by location, returns line.
- **Buy box (sticky):** price, stock status (`In stock` ok / `Only 3 left` deal — real data only), qty stepper, **Add to cart** (brand solid), **Buy now** (amber) — generic labels, seller can rename Buy now → "Order now" for COD markets. Seller box: store name, rating, "Chat / Ask a question" if enabled, ships-from, COD badge if enabled.
- **Below fold:** description, specifications table (zebra rows), reviews (summary bars 5→1, sort, verified badge, photos), Q&A, related rail, recently-viewed rail.
- **Sticky mobile bar:** price + Add / Buy now, appears after buy box scrolls out, safe-area padding, hides when footer/checkout in view. This is PDP-only, not a global bottom menu.

```css
.mkt-pdp{display:grid;gap:20px;max-width:var(--mkt-max);margin:auto;padding:16px var(--mkt-gutter)}
@media(min-width:1024px){.mkt-pdp{grid-template-columns:minmax(320px,5fr) 6fr 300px;align-items:start}}
.mkt-buybox{background:var(--mkt-surface);border:1px solid var(--mkt-line);
  border-radius:var(--mkt-radius);padding:16px;position:sticky;top:calc(var(--mkt-header-h) + 16px);
  display:flex;flex-direction:column;gap:10px}
.mkt-btn{padding:12px 16px;border-radius:6px;border:0;font-weight:750;font-size:14px;cursor:pointer;width:100%}
.mkt-btn--primary{background:var(--mkt-brand);color:#fff}
.mkt-btn--accent{background:var(--mkt-accent);color:var(--mkt-accent-ink)}
.mkt-btn:focus-visible,.mkt a:focus-visible,.mkt input:focus-visible{
  outline:2px solid var(--mkt-focus);outline-offset:2px}
.mkt-stickybar{position:fixed;left:0;right:0;bottom:0;z-index:55;background:var(--mkt-surface);
  border-top:1px solid var(--mkt-line);padding:10px 12px calc(10px + env(safe-area-inset-bottom));
  display:flex;gap:10px;align-items:center}
@media(min-width:1024px){.mkt-stickybar{display:none}}
```

---

## 8. Cart

Two-column desktop (items 2fr / summary 1fr sticky), stacked mobile with sticky checkout bar.
- Free-shipping progress: "Add Rs 450 more for free delivery" + bar (only if threshold set).
- Line item: 88px thumb, title clamp-2, variant meta, unit price, qty stepper, line total, Remove / Save for later.
- Coupon field + applied state; summary: subtotal, delivery, discount, total (price-lg); checkout CTA amber; payment/COD icons; "Secure checkout" note.
- Empty cart: message + Continue shopping + best-sellers rail. Cart drawer (mini-cart) on add: slide-over right, same line-item component, Checkout / View cart.

---

## 9. Components & States (build once, reuse)

Buttons (primary/accent/ghost/danger, sm/md/lg, loading spinner, disabled), inputs/selects/checkbox/radio (custom, 18px, brand check), qty stepper, stars, badges, chips, skeleton cards (match card geometry — no layout shift), toast ("Added to cart" + View cart), modal, drawer, accordion (filters/mobile), tooltip, pagination, breadcrumbs, alert banners (info/warn/error).

States required for every data block: loading (skeleton), empty, error (retry), success. Focus-visible on all interactive; touch targets ≥40px (44px icon buttons); contrast AA; `alt` from product title; skip-to-content link.

Performance: images `srcset` (400/800w cards, 800/1200w PDP), `loading=lazy` below fold, hero `fetchpriority=high`, no webfont >2 weights (400/650/780 via variable font), CSS ≤ ~35kb gz for theme, CLS <0.1 (fixed aspect ratios), LCP target hero/search <2.5s on mid Android.

---

## 10. Editor Settings (Storvia theme editor)

```
Brand colour · Accent colour · Logo (light/dark) · Announcement text/on-off
Density: Compact | Comfortable · Dark variant on/off
Hero slides (image, headline, sub, CTA, link) · Side promos (2)
Category tiles source: Auto | Manual · Deal strip on/off + promotion picker
Home rails: add/remove/reorder (collection, title, count 8–20)
Trust strip claims (toggles tied to store settings: COD, returns days, free-shipping threshold)
Footer columns + payment icons · Buy-now label · Show brand line on cards on/off
```

Defaults must look complete with zero configuration using seller's real products/categories — no demo products, no placeholder prices. If a section has no data, it hides.

---

## 11. Responsive Summary

| Breakpoint | Grid | Header | Listing | PDP |
|---|---|---|---|---|
| <640 | 2 cols | Stacked search | Drawer filters | Stacked + sticky bar |
| 640–899 | 3 cols | Stacked search | Drawer filters | 2-col, buy below |
| 900–1199 | 4 cols (3 w/ sidebar) | Single row | Sidebar | 2-col + buy below |
| ≥1200 | 5 cols (4 w/ sidebar) | Single row + subnav | Sidebar | 3-col sticky buy box |

Test widths: 360, 390, 412, 768, 1024, 1320. No horizontal scroll except intentional rails/subnav/chips.

---

## 12. Acceptance Checklist

- [ ] Search visible without scrolling on every page (mobile included); suggestions keyboard-accessible
- [ ] Card rows align: title clamp, price/delivery/add pinned; 2 cols at 360px, no overflow
- [ ] Discount %, ratings, stock, countdown, delivery dates all from real data or hidden
- [ ] Filters + sort in URL; back button restores state; empty search is useful
- [ ] PDP sticky buy box desktop / sticky bar mobile; variants disable correctly
- [ ] Cart drawer + page totals match; free-shipping bar only when threshold set
- [ ] No copied branding/palette/layout trade dress; seller logo/name everywhere
- [ ] AA contrast, focus visible, reduced-motion, 40px+ targets, skeletons = no CLS
- [ ] Zero-config home looks finished with real catalogue; empty sections hide
- [ ] No global bottom menu; checkout slim header/footer
