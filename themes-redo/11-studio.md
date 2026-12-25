# Storvia Theme 11 — Studio
## IKEA-inspired home / studio full-page theme — specification & CSS

> Original Storvia theme. Inspired by the *general principles* of large flat-pack home retailers — bright rooms, functional clarity, modular grids, honest price-forward cards — **not** a copy of any retailer's layout, branding, copy, icons, product names, photography, or trade dress. Do not use IKEA name, logo, blue/yellow brand lockup, product names, or imagery in the shipped theme.

---

## 1. Theme identity

| Field | Value |
|---|---|
| Slug | `studio` |
| Display name | Studio |
| Category | Home, furniture, decor, studio / small-space living |
| Best for | Furniture, homeware, lighting, storage, textiles, kitchen, workspace, kids' rooms |
| Mood | Bright, practical, cheerful, uncluttered, room-first |
| Density | Medium-high product density, generous white space around rooms |
| Corners | Mostly square / small radius (4–8px). Functional, not luxury-soft. |
| Shadows | Almost none. Borders and flat colour blocks do the separation. |
| Photography | Full-bleed lived-in room scenes, flat-lay on white, detail crops. No dark moody grading. |

**One-line promise for theme picker:** “Show whole rooms, clear prices, and clever small-space ideas — so shoppers buy the set, not just the chair.”

### Design principles
1. **Room before product.** Every major section answers “what room / what problem?”
2. **Price is content.** Price, compare-at, unit/bundle note and stock state are never hidden behind hover.
3. **Modular = shoppable.** Grids, rails and bundle cards use repeatable modules a seller can reorder.
4. **Flat and fast.** No glassmorphism, no heavy gradients, no parallax. Colour blocks + 1px rules.
5. **Plain language.** Short labels: Shop by room, Under Rs 5,000, Complete the room, Delivery & assembly.
6. **Small-space intelligence.** Dimensions, “fits in 2 × 3 m”, storage litres, fold/stack badges are first-class.

---

## 2. Design tokens

Distinct from source inspiration: warm off-white base, deep teal-ink text, marigold (not retail yellow) CTA, clay + sage room accents. Avoid pure IKEA blue `#0058A3` / yellow `#FFDB00` pairing.

```css
:root{
  /* Colour */
  --studio-bg:#FFFCF7;            /* warm paper */
  --studio-surface:#FFFFFF;
  --studio-surface-2:#F4EFE6;     /* linen block */
  --studio-surface-3:#E9EFEA;     /* sage tint */
  --studio-ink:#17201E;           /* teal-ink */
  --studio-ink-2:#4B5854;
  --studio-muted:#7A8681;
  --studio-line:#E3DDD2;
  --studio-line-strong:#CFC6B4;
  --studio-accent:#0E6B5C;        /* deep teal — links, active states */
  --studio-accent-hover:#0A5548;
  --studio-cta:#E9A426;           /* marigold — primary buy actions only */
  --studio-cta-ink:#1C1606;
  --studio-cta-hover:#D8941A;
  --studio-clay:#C96F4A;          /* sale / warm accent */
  --studio-sage:#7FA08A;
  --studio-sky:#DCE9E6;
  --studio-sale:#B42318;
  --studio-success:#16794C;
  --studio-warning:#9A6700;
  --studio-focus:#0E6B5C;

  /* Type */
  --studio-font:"Inter",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
  --studio-font-display:"Inter",system-ui,sans-serif; /* same family, weight does work */
  --studio-fs-xs:.75rem; --studio-fs-sm:.875rem; --studio-fs-base:1rem;
  --studio-fs-lg:1.125rem; --studio-fs-xl:1.375rem;
  --studio-fs-2xl:1.75rem; --studio-fs-3xl:2.25rem; --studio-fs-4xl:3rem;
  --studio-lh-tight:1.08; --studio-lh:1.5;

  /* Space / shape */
  --studio-max:1440px;
  --studio-gutter:clamp(16px,4vw,56px);
  --studio-section-y:clamp(40px,6vw,88px);
  --studio-radius:6px; --studio-radius-lg:10px; --studio-radius-pill:999px;
  --studio-border:1px solid var(--studio-line);
  --studio-shadow-pop:0 12px 32px rgba(23,32,30,.14); /* drawers/menus only */

  /* Motion */
  --studio-ease:cubic-bezier(.22,.61,.36,1);
  --studio-dur:180ms;
}
@media (prefers-reduced-motion:reduce){
  :root{--studio-dur:0ms}
}
```

### Typography rules
- Headings: weight 750–800, tight leading, sentence case (never ALL-CAPS headlines).
- Eyebrows/labels: 12px, weight 700, letter-spacing `.08em`, uppercase, `--studio-accent`.
- Price: weight 800, tabular numbers (`font-variant-numeric:tabular-nums`), largest element on card after image.
- Body: 16px / 1.5, max line length 68ch in editorial blocks.
- Buttons: 15px, weight 700, sentence case.

---

## 3. Global chrome

### 3.1 Announcement bar
Single line, teal background, white text, rotating messages (max 3, seller-editable), pause on hover/focus. Example content types only: delivery threshold, assembly offer, returns window. No countdown timers by default.

### 3.2 Header (sticky)
```
[☰ Menu] [Logo]   Search…………………   Stores/Help   Account   ♡ Wishlist   🛒 Cart (n)
          Living  Bedroom  Kitchen  Workspace  Storage  Lighting  Textiles  Sale
```
- Row 1: logo left, **search is the hero control** (flex-grow, 48px, pill or 6px radius, placeholder “Search sofas, lamps, storage…” with seller-editable suggestions), icon actions right with text labels on ≥1024px.
- Row 2 (desktop): room/category nav, plain text links, active = 3px marigold underline. “Sale” in clay/red, last item.
- Mobile: hamburger + logo + search icon + cart; search expands to full-width row under header; category nav becomes horizontal scroll chips.
- Mega-menu (desktop, on nav hover/click): full-width white panel, 4 columns — Shop by room / By type / By budget / Ideas — plus one room image tile right. Keyboard accessible, Esc closes, focus returns to trigger.
- Cart count badge: marigold circle, ink text. Wishlist count only if >0.

### 3.3 Footer
4–5 columns on linen block: Shop by room, Help (delivery, assembly, returns, spare parts), About, Contact/store info, newsletter signup (inline input + button, one-line privacy note). Bottom row: payment marks, policies, copyright, currency/language selectors if enabled. No giant logo watermark.

### 3.4 Cart drawer (right, 420px max)
Line items with thumbnail, dimensions/variant, qty stepper, remove; free-delivery progress bar (“Rs X away from free delivery”); subtotal, delivery estimate note, marigold checkout button, “or continue shopping” text link. Empty state: simple line illustration + “Shop by room” button. Focus-trapped, Esc closes.

### 3.5 Search overlay / predictive results
Grouped: Products (thumb + price), Rooms/Collections, Ideas/articles. Recent searches for returning shoppers. “No results” state suggests rooms + popular searches, never a dead end.

---

## 4. Homepage — full-page section stack

Seller can reorder/hide sections 2–10; hero and footer fixed. Each section: eyebrow (optional), H2, optional “View all →”, content.

### 4.1 Hero — room scene (not product cutout)
- Full-bleed room photograph, 21:9 desktop / 4:5 mobile crop, text panel bottom-left on white card (not text over busy photo) OR split 55/45 image/text on linen.
- Content: eyebrow (“Small spaces, sorted”), H1 ≤ 7 words, one supporting line, primary CTA (marigold pill) + secondary text link.
- **Shoppable hotspots (optional, seller-toggled):** numbered dots on furniture in photo; tap opens mini-card (thumb, name, price, Add). Max 5 hotspots. Dots 28px, white with ink number, pulse once on load only.
- Trust strip directly under hero: 4 items with simple line icons — Delivery, Assembly help, Easy returns, Secure payment. Seller-editable text.

### 4.2 Shop by room
Grid of room tiles: Living room, Bedroom, Kitchen, Bathroom, Workspace, Kids, Hallway, Outdoor (seller picks 4–8).
- Tile: photo 4:3, room name + item count / “from Rs X” below, whole tile is link, hover = image scale 1.03 + name underline.
- Desktop 4 cols, tablet 3, mobile 2 (never 1 — rooms must scan fast).

### 4.3 Price-led rail — “Under Rs 5,000” (threshold seller-set)
Horizontal scroll rail of compact product cards (§5.1) with prev/next arrows desktop, snap scroll mobile. Heading includes threshold; “View all” goes to filtered collection. This is the signature Studio section — keep it above the fold on scroll.

### 4.4 Complete-the-room bundle
Split block: room photo left (with hotspots), checklist right — each line: checkbox, thumb, name, price; running total updates; “Add selected to cart” marigold button; bundle saving line if discount configured (“Save Rs X vs buying separately”). Pre-checked defaults seller-set.

### 4.5 Category / type grid
Icon-or-photo tiles: Sofas, Beds, Tables, Storage, Lighting, Rugs, Curtains, Plants & pots. 8 tiles, 4×2 desktop, 4 cols mobile with smaller labels. Flat sage/linen alternating backgrounds if no photo.

### 4.6 Idea / inspiration editorial
3 article cards (photo, tag chip e.g. “Studio flat”, title, read time) → blog/ideas pages. Or one wide editorial split: “A 28 m² studio that sleeps, works and hosts” with room-plan diagram image. Keep copy short, practical, measurement-led.

### 4.7 New arrivals / bestsellers tabs
Tab switch (New | Bestselling | Back in stock) over product grid 4 cols. Tabs are text + underline, no pill clutter. Grid reuses product card; no layout shift on switch (reserve min-height).

### 4.8 Services strip
3–4 flat colour cards: Delivery & assembly, Room planning help, Spare parts & care, Returns. Icon, title, one line, link. Backgrounds rotate linen / sage tint / sky / white-with-border.

### 4.9 Reviews / homes UGC (optional)
Photo cards from customers with room tag + star row + short quote. Only render if seller has ≥3 reviews; hide section entirely otherwise (no fake placeholders in live store).

### 4.10 Newsletter block
Linen block, H2 + one line + email input + button. Incentive text seller-set. Success/error inline, no modal.

---

## 5. Components

### 5.1 Product card (core component — used everywhere)
```
┌─────────────────────┐
│ [badge]        [♡]  │  image 1:1 or 4:3, white/room bg
│                     │
├─────────────────────┤
│ NAME (bold, 1 line) │  e.g. seller product name
│ Short descriptor    │  2 lines max, muted
│ ★★★★☆ (128)         │  only if reviews exist
│ Rs 12,999  Rs 15,999│  price 20px/800, compare-at struck muted
│ or 4 × Rs 3,250     │  instalment note if enabled
│ ● ● ○  +3 colours   │  swatches max 4 + overflow
│ [ Add to cart ]     │  full-width, appears always on touch,
└─────────────────────┘  on hover/focus on desktop
```
- Badges (max 2, top-left, flat rectangles): `New`, `Sale −20%`, `Bestseller`, `Folds flat`, `Stackable`, `Low stock`. Sale badge clay bg; others ink or teal bg, white text, 11px/700 uppercase.
- Wishlist heart top-right, white circle, fills clay when active.
- Whole image + name link to PDP; Add button is separate (no nested interactive elements).
- Variant quick-add: if >1 variant, button reads “Choose options” → opens quick-view sheet with swatches/size + Add.
- Out of stock: image 60% opacity, badge `Out of stock`, button disabled “Notify me” if feature on.
- Card has no shadow; hover = border darkens + image swaps to room/detail shot if provided.

### 5.2 Buttons
```css
.studio-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;
  min-height:48px;padding:0 24px;border-radius:var(--studio-radius-pill);
  font:700 15px/1 var(--studio-font);border:1px solid transparent;cursor:pointer;
  transition:background var(--studio-dur) var(--studio-ease),border-color var(--studio-dur)}
.studio-btn--primary{background:var(--studio-cta);color:var(--studio-cta-ink)}
.studio-btn--primary:hover{background:var(--studio-cta-hover)}
.studio-btn--secondary{background:var(--studio-ink);color:#fff}
.studio-btn--secondary:hover{background:var(--studio-accent-hover)}
.studio-btn--ghost{background:transparent;color:var(--studio-ink);border-color:var(--studio-line-strong)}
.studio-btn--ghost:hover{border-color:var(--studio-ink)}
.studio-btn:focus-visible{outline:3px solid var(--studio-focus);outline-offset:2px}
.studio-btn[disabled]{opacity:.45;cursor:not-allowed}
```
Marigold = buy/commit actions only (Add, Checkout, Add bundle). Ink = navigate/secondary commit. Never two marigold buttons in one viewport block.

### 5.3 Chips & filters
Pill chips, white bg, 1px border; active = ink bg white text. Used for room, budget, material, size filters and mobile nav.

### 5.4 Price block
```css
.studio-price{font:800 20px/1.1 var(--studio-font);font-variant-numeric:tabular-nums;color:var(--studio-ink)}
.studio-price--sale{color:var(--studio-sale)}
.studio-price__was{font-size:14px;font-weight:500;color:var(--studio-muted);text-decoration:line-through}
.studio-price__note{display:block;font-size:12px;font-weight:500;color:var(--studio-ink-2)}
```
Always show currency code/symbol per store settings; never hard-code “Rs” in theme code — examples here only.

### 5.5 Badges, swatches, steppers, accordions
- Swatch: 20px circle, 1px ring, selected = 2px ink ring + offset; always paired with text label on PDP (colour alone is not accessible).
- Qty stepper: bordered pill, − / value / +, 44px touch targets.
- Accordions (PDP details, FAQ, footer mobile): plus/minus icon, 56px row, border-bottom only.

---

## 6. Collection / category page
- Header: breadcrumb, H1 (room/category), one-line intro, room hero image optional (wide, short crop).
- Toolbar (sticky under header on scroll): result count, sort dropdown (Featured, Price ↑, Price ↓, Newest, Rating), filter button (mobile) / filter sidebar (desktop ≥1024px, 260px).
- Filters: Room, Type, Price range (slider + inputs), Colour swatches, Material, Size/width, Availability, “Folds/stackable” toggles. Active filters as removable chips above grid; “Clear all”.
- Grid: 4 cols desktop / 3 tablet / 2 mobile, 16–24px gap. Card = §5.1.
- Empty state: message + clear-filters button + popular rooms tiles.
- Pagination: “Load more” button + count (“Showing 24 of 86”) preferred over numbered pages; keep URL params for shareable filtered views.
- Budget quick-chips row under H1: Under 2k / 5k / 10k / 25k (seller thresholds).

## 7. Product page (PDP)
Layout desktop: gallery 58% left (sticky), buy column 42% right. Mobile: gallery, then buy block, sticky bottom add-to-cart bar appears after buy block scrolls off.

- **Gallery:** main image 4:3/1:1, thumbnail column/rail (room shot, white-bg, detail, dimensions diagram, lifestyle), zoom on click (lightbox), badge overlay, wishlist button. Video/360 only if seller uploads.
- **Buy column:** breadcrumb-lite (Room / Type), name H1, descriptor, rating + review count link, price block (§5.4) + instalment note, variant selectors (colour swatches with name, size as bordered boxes with dimensions), stock state (“In stock — ships in 2–4 days” / low-stock count if enabled), qty + Add to cart (marigold, full width) + Buy now (ghost) if enabled, delivery/assembly/returns mini-rows with icons, SKU + dimensions summary line.
- **Dimensions & fit block (signature):** table W × D × H, weight, package size, “Fits through a 70 cm door” style notes seller-entered; simple line-diagram image slot.
- **Accordions:** Product details, Materials & care, Delivery & assembly, Returns.
- **Complete the room:** bundle checklist (§4.4) with this product pre-checked.
- **You may also need:** rail of 4–8 related (same room first).
- **Reviews:** summary bars + list + write-review if enabled; hide if none.
- Recently viewed rail (local, max 8) above footer.

## 8. Other pages
- **Cart page:** table-like rows desktop / stacked mobile, delivery estimator (postcode/city), promo code, order summary card sticky right, trust row.
- **Checkout:** use Storvia checkout; theme supplies logo, colours, button style only — do not restyle fields beyond tokens.
- **Search results:** same as collection with query in H1, grouped suggestions when zero results.
- **Ideas/blog:** card grid + article template with room-product embeds (mini product rows inside article).
- **About / services / contact:** editorial split blocks, services cards (§4.8), store info + map embed slot, contact form with labelled fields.
- **Account / orders / wishlist:** plain tables/cards on white, ink buttons, status chips (sage=delivered, marigold=processing, clay=cancelled).
- **404:** friendly line, search box, shop-by-room tiles. No dead end.

---

## 9. Layout CSS (core)

```css
*{box-sizing:border-box}
body{margin:0;background:var(--studio-bg);color:var(--studio-ink);
  font:400 var(--studio-fs-base)/var(--studio-lh) var(--studio-font);
  -webkit-font-smoothing:antialiased}
.studio-wrap{max-width:var(--studio-max);margin-inline:auto;padding-inline:var(--studio-gutter)}
.studio-section{padding-block:var(--studio-section-y)}
.studio-section--linen{background:var(--studio-surface-2)}
.studio-section--sage{background:var(--studio-surface-3)}
.studio-h2{font-size:clamp(24px,3vw,36px);font-weight:800;line-height:var(--studio-lh-tight);margin:0 0 8px}
.studio-eyebrow{font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--studio-accent)}
.studio-section-head{display:flex;align-items:end;justify-content:space-between;gap:16px;margin-bottom:28px}
.studio-viewall{font-weight:700;color:var(--studio-accent);text-decoration:none;white-space:nowrap}
.studio-viewall:hover{text-decoration:underline}

/* Header */
.studio-header{position:sticky;top:0;z-index:60;background:var(--studio-surface);border-bottom:var(--studio-border)}
.studio-header__row{display:flex;align-items:center;gap:20px;min-height:72px}
.studio-search{flex:1;display:flex;align-items:center;gap:10px;height:48px;padding:0 16px;
  background:var(--studio-surface-2);border:1px solid transparent;border-radius:var(--studio-radius-pill)}
.studio-search:focus-within{background:#fff;border-color:var(--studio-ink)}
.studio-search input{flex:1;border:0;background:none;font:inherit;outline:none}
.studio-nav{display:flex;gap:28px;overflow-x:auto;scrollbar-width:none}
.studio-nav a{padding:12px 0;font-weight:600;color:var(--studio-ink);text-decoration:none;
  border-bottom:3px solid transparent;white-space:nowrap}
.studio-nav a:hover,.studio-nav a[aria-current]{border-color:var(--studio-cta)}
.studio-nav a.is-sale{color:var(--studio-sale)}

/* Hero */
.studio-hero{position:relative}
.studio-hero__media{aspect-ratio:21/9;object-fit:cover;width:100%;display:block}
.studio-hero__card{position:absolute;left:var(--studio-gutter);bottom:32px;max-width:480px;
  background:var(--studio-surface);padding:32px;border-radius:var(--studio-radius-lg)}
.studio-hero h1{font-size:clamp(32px,4.5vw,52px);font-weight:800;line-height:var(--studio-lh-tight);margin:8px 0 12px}
.studio-hotspot{position:absolute;width:28px;height:28px;border-radius:50%;border:2px solid #fff;
  background:var(--studio-ink);color:#fff;font:700 13px/1 var(--studio-font);cursor:pointer;
  display:grid;place-items:center;box-shadow:0 2px 8px rgba(0,0,0,.25)}
.studio-hotspot:hover{background:var(--studio-accent)}

/* Room tiles */
.studio-rooms{display:grid;grid-template-columns:repeat(4,1fr);gap:20px}
.studio-room{text-decoration:none;color:inherit}
.studio-room img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:var(--studio-radius);display:block;
  transition:transform var(--studio-dur) var(--studio-ease)}
.studio-room:hover img{transform:scale(1.03)}
.studio-room__name{font-weight:750;margin-top:10px}
.studio-room__meta{font-size:var(--studio-fs-sm);color:var(--studio-ink-2)}

/* Product grid + card */
.studio-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:28px 20px}
.studio-card{background:var(--studio-surface);border:var(--studio-border);border-radius:var(--studio-radius);
  overflow:hidden;display:flex;flex-direction:column}
.studio-card:hover{border-color:var(--studio-line-strong)}
.studio-card__media{position:relative;aspect-ratio:1;background:var(--studio-surface-2)}
.studio-card__media img{width:100%;height:100%;object-fit:cover;display:block}
.studio-badge{position:absolute;top:10px;left:10px;padding:4px 8px;border-radius:3px;
  background:var(--studio-ink);color:#fff;font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase}
.studio-badge--sale{background:var(--studio-clay)}
.studio-card__body{padding:14px 14px 16px;display:flex;flex-direction:column;gap:4px;flex:1}
.studio-card__name{font-weight:750;line-height:1.25}
.studio-card__desc{font-size:var(--studio-fs-sm);color:var(--studio-ink-2);
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.studio-card__foot{margin-top:auto;padding-top:10px;display:grid;gap:10px}
.studio-rail{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(220px,1fr);
  gap:16px;overflow-x:auto;scroll-snap-type:x mandatory;padding-bottom:8px}
.studio-rail>*{scroll-snap-align:start}

/* Bundle */
.studio-bundle{display:grid;grid-template-columns:1.15fr 1fr;gap:32px;align-items:start}
.studio-bundle__row{display:flex;align-items:center;gap:12px;padding:12px 0;border-bottom:var(--studio-border)}
.studio-bundle__row img{width:56px;height:56px;object-fit:cover;border-radius:var(--studio-radius)}
.studio-bundle__total{display:flex;justify-content:space-between;font-weight:800;font-size:var(--studio-fs-lg);padding:16px 0}

/* Collection with filters */
.studio-collection{display:grid;grid-template-columns:260px 1fr;gap:36px;align-items:start}
.studio-filters{position:sticky;top:132px}
.studio-chip{display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:0 14px;
  border:1px solid var(--studio-line-strong);border-radius:var(--studio-radius-pill);
  background:#fff;font-weight:600;font-size:var(--studio-fs-sm);cursor:pointer}
.studio-chip[aria-pressed="true"]{background:var(--studio-ink);color:#fff;border-color:var(--studio-ink)}

/* PDP */
.studio-pdp{display:grid;grid-template-columns:58% 1fr;gap:clamp(24px,4vw,64px);align-items:start}
.studio-pdp__gallery{position:sticky;top:132px}
.studio-pdp__main{aspect-ratio:4/3;object-fit:cover;width:100%;border-radius:var(--studio-radius-lg);display:block}
.studio-thumbs{display:flex;gap:10px;margin-top:10px;overflow-x:auto}
.studio-thumbs button{width:72px;height:72px;padding:0;border:2px solid transparent;border-radius:var(--studio-radius);overflow:hidden;background:none;cursor:pointer}
.studio-thumbs button[aria-current="true"]{border-color:var(--studio-ink)}
.studio-thumbs img{width:100%;height:100%;object-fit:cover;display:block}
.studio-swatch{width:28px;height:28px;border-radius:50%;border:1px solid var(--studio-line-strong);cursor:pointer;padding:0}
.studio-swatch[aria-checked="true"]{outline:2px solid var(--studio-ink);outline-offset:2px}
.studio-sizebox{min-height:48px;padding:8px 14px;border:1px solid var(--studio-line-strong);
  border-radius:var(--studio-radius);background:#fff;font-weight:600;cursor:pointer;text-align:left}
.studio-sizebox[aria-checked="true"]{border-color:var(--studio-ink);box-shadow:inset 0 0 0 1px var(--studio-ink)}
.studio-dims{width:100%;border-collapse:collapse;font-size:var(--studio-fs-sm)}
.studio-dims th,.studio-dims td{padding:10px 0;border-bottom:var(--studio-border);text-align:left}
.studio-dims th{color:var(--studio-ink-2);font-weight:600;width:45%}

/* Drawer */
.studio-drawer{position:fixed;inset:0 0 0 auto;width:min(420px,92vw);background:#fff;z-index:80;
  box-shadow:var(--studio-shadow-pop);display:flex;flex-direction:column;
  transform:translateX(100%);transition:transform 240ms var(--studio-ease)}
.studio-drawer.is-open{transform:none}
.studio-scrim{position:fixed;inset:0;background:rgba(23,32,30,.45);z-index:79}

/* Footer */
.studio-footer{background:var(--studio-surface-2);margin-top:var(--studio-section-y)}
.studio-footer__grid{display:grid;grid-template-columns:repeat(5,1fr);gap:32px;padding-block:56px 40px}
.studio-footer a{color:var(--studio-ink-2);text-decoration:none}
.studio-footer a:hover{color:var(--studio-ink);text-decoration:underline}

/* Responsive */
@media (max-width:1100px){
  .studio-grid{grid-template-columns:repeat(3,1fr)}
  .studio-rooms{grid-template-columns:repeat(3,1fr)}
  .studio-footer__grid{grid-template-columns:repeat(3,1fr)}
}
@media (max-width:860px){
  .studio-collection{grid-template-columns:1fr}
  .studio-filters{display:none} /* replaced by filter drawer */
  .studio-pdp{grid-template-columns:1fr}
  .studio-pdp__gallery{position:static}
  .studio-bundle{grid-template-columns:1fr}
  .studio-hero__media{aspect-ratio:4/5}
  .studio-hero__card{position:static;max-width:none;border-radius:0;padding:24px var(--studio-gutter)}
}
@media (max-width:640px){
  .studio-grid{grid-template-columns:repeat(2,1fr);gap:20px 12px}
  .studio-rooms{grid-template-columns:repeat(2,1fr);gap:14px}
  .studio-rail{grid-auto-columns:46vw}
  .studio-footer__grid{grid-template-columns:repeat(2,1fr)}
  .studio-price{font-size:17px}
  .studio-card__body{padding:10px}
}
```

### Sticky mobile buy bar (PDP)
Fixed bottom bar, white, top border: price left, Add button right (marigold, min 48px). Hidden when buy column or footer in view; respects `env(safe-area-inset-bottom)`.

---

## 10. Seller settings (theme editor)

| Setting | Type | Default |
|---|---|---|
| Accent colour | colour | `#0E6B5C` |
| CTA colour | colour | `#E9A426` |
| Background tone | select: Warm paper / Pure white / Linen | Warm paper |
| Corner style | select: Square / Soft (6px) / Round (12px) | Soft |
| Card image ratio | select: 1:1 / 4:3 / 3:4 | 1:1 |
| Products per row (desktop) | 3 / 4 / 5 | 4 |
| Show ratings on cards | toggle | On (only if reviews exist) |
| Show instalment note | toggle + divisor/label | Off |
| Budget rail threshold + label | number + text | 5000 / “Under …” |
| Hero hotspots | toggle + per-hotspot product/position | Off |
| Announcement messages | repeater (≤3) | 1 |
| Nav rooms | collection picker (≤8) | — |
| Trust strip items | repeater icon+text (≤4) | Delivery/Assembly/Returns/Payment |
| Free-delivery threshold | number (cart progress) | Off |
| Fonts | select: Inter / System / Rounded sans | Inter |

All colours must pass contrast checks in editor: warn if CTA text < 4.5:1, block publish if body text < 4.5:1.

## 11. Demo content guidance (theme preview only)
Fictional seller “Studio Living Co.”, rooms: Living, Bedroom, Kitchen, Workspace, Storage, Kids. 24 demo products with invented names (e.g. “Alder 2-Seat Sofa”, “Fold-Away Desk”), prices across budget bands, 2 bundles, 3 idea articles. Demo data must be clearly removable in one click and never mixed into a real seller's catalogue. Photography: licensed/stock room scenes or generated interiors; no retailer imagery.

## 12. Accessibility & performance
- WCAG 2.2 AA: focus-visible outlines everywhere, 44px min touch targets, labels on all inputs, alt text required in editor for hero/room images, colour never the only signal (sale/stock/swatches have text).
- Keyboard: mega-menu, drawers, lightbox, filters fully operable; skip-to-content link.
- Images: responsive `srcset`, lazy-load below fold, hero preloaded, explicit aspect ratios (CLS < 0.1).
- No webfont blocking: `font-display:swap`; system-font option = zero font payload.
- Motion: transform/opacity only, ≤240ms, honours `prefers-reduced-motion`.

## 13. Acceptance checklist
- [ ] Homepage renders all §4 sections with demo data; each can be hidden/reordered.
- [ ] Product card shows price/compare-at/badges/swatches/stock correctly in grid, rail, search, bundle.
- [ ] Collection filters + sort + budget chips work and are shareable via URL.
- [ ] PDP: variants update price/stock/image, dimensions table, bundle total math, sticky mobile bar.
- [ ] Cart drawer: qty, remove, free-delivery progress, focus trap, Esc.
- [ ] 360px / 768px / 1440px layouts match §9 breakpoints; no horizontal scroll.
- [ ] No third-party retailer name, logo, product names, copy or imagery anywhere.
- [ ] Lighthouse (demo store): Performance ≥ 90 mobile, Accessibility ≥ 95.
