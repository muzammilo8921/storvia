# 09 — Rose
## Storvia Theme Redo · Beauty / Skincare / Makeup

> **Inspiration, not imitation:** Soft, editorial beauty-commerce in the spirit of modern direct-to-consumer skincare brands (e.g. Glossier's *category* language: pale pink, airy white space, close-crop skin/product photography, lowercase-friendly sans, pill buttons). **No copied assets, copy, logo, product names, layout screenshots, or trade dress.** All tokens, components, and CSS below are original for Storvia sellers.

---

## 1. Theme Identity

| Field | Value |
|---|---|
| Slug | `rose` |
| Display name | Rose |
| Category | Beauty, skincare, makeup, fragrance, self-care |
| Best for | 4–60 SKUs, routine/bundle selling, shade variants, subscriptions |
| Mood | Dewy, calm, clinical-but-warm, editorial, uncluttered |
| Density | Low — generous whitespace, one idea per viewport |
| Corner language | Soft: 16–24px cards, full-pill buttons/badges |
| Motion | Slow fade + 8px rise, 240–420ms, `ease-out`; no bounce, no parallax on mobile |
| Imagery | Full-bleed soft daylight, skin texture, product on seamless pale background, hands holding product, bathroom-shelf flat lays. No heavy filters, no stock "spa stones" clichés |
| Voice in demo copy | Short, lowercase-leaning headings, plain benefits. Seller-editable; never claim medical results |

**Non-goals:** Dark mode as default, neon gradients, dense mega-menu, auto-playing hero video with sound, before/after sliders with medical claims, countdown timers.

---

## 2. Design Tokens

### 2.1 Color

```css
:root{
  /* Rose palette — original */
  --rose-50:#FFF7F8;
  --rose-100:#FDECEF;
  --rose-200:#F9D8DE;
  --rose-300:#F2B8C4;
  --rose-400:#E58AA0;
  --rose-500:#D45D7E;   /* primary accent — check contrast on white for large text only */
  --rose-600:#B93F63;   /* primary button bg (white text = AA) */
  --rose-700:#97304F;

  --ink:#2B2124;        /* warm near-black, never pure #000 */
  --ink-2:#6B5A60;      /* secondary text */
  --ink-3:#9A888E;      /* captions / placeholders */
  --line:#F0DDE1;       /* hairlines */
  --surface:#FFFFFF;
  --surface-2:#FFF7F8;  /* alt section */
  --surface-3:#FDECEF;  /* tinted card / badge */

  --success:#2E7D5B;
  --warning:#9A6B12;
  --error:#B42318;
  --focus:#B93F63;

  --shadow-sm:0 1px 2px rgba(151,48,79,.06),0 4px 16px rgba(151,48,79,.06);
  --shadow-md:0 8px 32px rgba(151,48,79,.10);
  --shadow-lg:0 20px 56px rgba(151,48,79,.14);
}
```

Rules:
- Page background alternates `--surface` / `--surface-2` by section; never two tinted sections in a row.
- `--rose-500` is for large headings, icons, prices' sale accent, rating stars — **not** body text (contrast).
- Body text `--ink` on white / `--rose-50`; secondary `--ink-2`. Both AA at 16px.
- Sale badge: `--rose-600` bg, white text. "New" badge: `--ink` bg, white text. "Bestseller": `--surface-3` bg, `--rose-700` text.
- Shade swatches are product data, never theme colors; always pair swatch with text label.

### 2.2 Typography

Use system-available / Storvia-loaded stack; no proprietary brand font.

```css
:root{
  --font-display:"Instrument Serif",Georgia,serif; /* optional editorial accent, headings only */
  --font-sans:"Inter",-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
  --text-xs:12px; --text-sm:14px; --text-base:16px; --text-lg:18px;
  --text-xl:22px; --text-2xl:30px; --text-3xl:40px; --text-4xl:56px;
  --leading-tight:1.08; --leading-snug:1.25; --leading-body:1.6;
  --tracking-tight:-.02em; --tracking-wide:.12em;
}
```

- H1: `--font-sans`, 40px mobile / 56px desktop, weight 600, `--tracking-tight`, sentence case. Optional italic serif word inside H1 (`--font-display`, italic) for one accent word — seller toggle, default on for hero only.
- H2: 30/40px, weight 600. H3: 22px. Eyebrow: 12px, uppercase, `--tracking-wide`, `--rose-600`, weight 600.
- Body: 16px / 1.6, `--ink-2` for paragraphs, `--ink` for product names/prices.
- Prices: tabular numbers (`font-variant-numeric:tabular-nums`), weight 600.
- Buttons/labels: 14–15px, weight 600, sentence case (not all-caps).

### 2.3 Spacing, Radius, Layout

```css
:root{
  --space-1:4px; --space-2:8px; --space-3:12px; --space-4:16px;
  --space-5:24px; --space-6:32px; --space-7:48px; --space-8:72px; --space-9:104px;
  --radius-sm:10px; --radius-md:16px; --radius-lg:24px; --radius-xl:32px; --radius-pill:999px;
  --container:1280px; --container-narrow:760px;
  --gutter:20px; /* mobile */ 
}
@media(min-width:768px){:root{--gutter:40px}}
@media(min-width:1200px){:root{--gutter:64px}}
```

- Section padding: 64px mobile / 104px desktop vertical.
- Product grid gap: 16px mobile / 24px desktop.
- Max content width 1280px; text blocks max 65ch; PDP description max 760px.

### 2.4 Breakpoints

`360` small phone · `640` large phone · `768` tablet · `1024` laptop · `1280` desktop. Design mobile-first; sticky buy bar only `<768px` on PDP.

---

## 3. Global Chrome

### 3.1 Announcement bar
- Height 36px, `--ink` bg, white 13px text, centered, one message + optional link. Rotates max 3 messages, pause on hover/focus, dismissible (session). No marquee.

### 3.2 Header
- Sticky, white/92% + `backdrop-filter:blur(12px)`, bottom hairline `--line` on scroll only.
- Layout: left nav (desktop) / hamburger (mobile) · center logo · right search, account, bag with count pill (`--rose-600`).
- Height 64px mobile / 72px desktop. Logo max-height 28px; text logo = store name, 20px weight 700 tracking-tight.
- Nav links 15px `--ink`, hover `--rose-600` + 2px underline offset 6px. Dropdown: white card `--radius-lg`, `--shadow-md`, 2-col with one featured image tile; opens on hover (desktop) + click, Esc closes, focus trap not needed for menu but return focus.
- Search: expanding overlay panel under header (not full-screen on desktop; full-screen sheet on mobile), popular searches chips, product results with thumb + price, empty state copy seller-editable.
- Mobile drawer: left, 88vw max 360px, `--rose-50` header area, large 18px links, footer with account/help/currency if enabled.

### 3.3 Footer
- `--rose-50` bg, top hairline. 4 cols desktop (Shop / Help / Company / Newsletter), accordion on mobile.
- Newsletter: pill input + pill button inline; consent text 12px `--ink-3`; success replaces form inline, no popup.
- Bottom row: © store, payment icons (grayscale, 24px), policy links, "Powered by Storvia" if plan requires.
- Social icons: 20px line icons in 40px circles, hover fill `--surface-3`.

### 3.4 Cart drawer
- Right sheet, 100vw mobile / 440px desktop, `--radius-xl` left corners on desktop.
- Free-shipping progress bar (`--rose-300` track, `--rose-600` fill) with remaining-amount text; hide if threshold unset.
- Line items: 80px thumb `--radius-md`, name, shade/size, qty stepper pill, remove text-button, line price.
- Upsell: one "complete your routine" horizontal mini-card row, max 3, add button pill outline.
- Footer sticky: subtotal, shipping/taxes note, checkout pill button full-width, "or continue shopping" text link. Empty state: illustration-free, soft circle icon + CTA to shop all.

### 3.5 Toasts / feedback
- Bottom-center mobile / bottom-right desktop, `--ink` bg, white text, `--radius-pill`, 3.5s, action link optional ("View bag"). `role="status"`.

---

## 4. Page Templates (full-page theme)

Every template is a full page, not a section snippet. Each lists: purpose, section order, seller settings, empty/edge states.

### 4.1 Home (`/`)
1. **Hero** — split or full-bleed. Default: full-bleed image (min-height 78vh desktop / 62vh mobile), content card bottom-left: eyebrow, H1 with optional serif accent word, subcopy ≤140 chars, primary pill CTA + secondary text link. Mobile: image top 52vh, content below on `--rose-50` (never text over faces). Settings: image, focal point, heading, copy, 2 CTAs, alignment, overlay strength.
2. **Trust strip** — 3–4 items (shipping, returns, cruelty-free/vegan if seller asserts, secure checkout), icon + 14px label, hairline top/bottom. Only show claims seller enables.
3. **Shop by concern / category** — 4–6 pill-image tiles (Cleansers, Serums, Moisturizers, SPF, Makeup, Sets), `--radius-lg`, label below. Horizontal scroll-snap on mobile with visible peek.
4. **Bestsellers grid** — heading + "shop all" link, 4 products desktop / 2 mobile (see §5.1 card). Collection picker setting.
5. **Routine builder teaser** — 3 steps (Cleanse → Treat → Moisturize) numbered in rose circles, image right, CTA to routine/collection page. Steps seller-editable.
6. **Editorial split** — image + story copy, alternating direction; pull-quote optional.
7. **Ingredient / benefit band** — `--surface-2`, 3 cols: ingredient name, plain-language benefit, % if seller provides. No disease claims.
8. **Reviews** — average rating, 3 review cards (stars, title, body, name, verified badge if real), link to product/all reviews. Hide if no reviews.
9. **UGC / gallery** — 6 square images, hover shows handle if provided; link optional. Alt text required in editor.
10. **Newsletter** — centered narrow, heading, pill form.
11. Footer.

### 4.2 Collection (`/collections/:handle`)
- Header: breadcrumb, H1, description (collapsible >3 lines mobile), product count.
- Toolbar sticky under header: Filter button (mobile sheet / desktop left rail 260px), sort select (pill), view toggle optional.
- Filters: category, concern, skin type, price range, shade family, availability, rating. Active filter chips removable; "clear all". Facet counts; disabled zero-results options.
- Grid: 2 cols mobile, 3 tablet, 4 desktop. Infinite scroll **off** by default; paginate or "load more" button (SEO + footer access).
- Empty state: message + clear filters + bestsellers row.
- Collection banner image optional, 32vh, text below image on mobile.

### 4.3 Product Detail (`/products/:handle`) — core template
Layout desktop: 55% gallery / 45% buy column, gap 48px, buy column sticky top 96px. Mobile: gallery carousel → buy block → accordions → related.

- **Gallery:** main image `--radius-xl`, aspect 4:5, thumbnails vertical (desktop) / dots+thumb strip (mobile), swipe, pinch-zoom or click lightbox, video thumb with play badge, shade-change swaps image if variant media mapped. Badges top-left.
- **Buy column:** breadcrumb, eyebrow (category), H1 32–40px, rating stars + review count anchor link, price block (sale price `--rose-600`, compare-at strikethrough `--ink-3`, save % pill), short benefit line, size selector (pills with price-per-unit if set), **shade selector** (swatch circles 36px, selected ring `--ink` 2px + offset, name label updates, out-of-stock diagonal slash + aria-disabled), quantity stepper, Add to bag (full-width pill, `--rose-600`), Buy now (outline pill) if enabled, subscription option card (radio: one-time / subscribe & save X%, frequency select) if seller enables.
- **Assurance row:** shipping estimate, returns window, authenticity — icon + text, seller-set values only.
- **Accordions:** How to use · Ingredients (INCI, mono-ish small text, allergen note) · Shipping & returns · FAQ (product-level). One open at a time mobile.
- **Sticky mobile buy bar:** thumb, name truncated, price, Add button; appears after buy column scrolls out; safe-area padding.
- **Below fold:** benefit icons row (3–4), routine pairing ("pairs well with" 2–3 mini cards + add-all bundle price), ingredient spotlight split, reviews section (summary bars, filter by rating, write review if enabled, photos), recently viewed, related products grid.
- **States:** sold out (button disabled "Sold out", notify-me email field if enabled), low stock ("Only a few left" only if inventory threshold seller-set — no fake urgency), variant unavailable combination handling, preorder badge + ship date if set.

### 4.4 Cart (`/cart`)
Full-page fallback for drawer: line items table→cards mobile, order note, discount code field, gift wrap toggle if enabled, estimated shipping calculator (country/postal), subtotal, checkout CTA, continue shopping, cross-sell row. Empty state as drawer.

### 4.5 Checkout
Use Storvia checkout; theme supplies tokens only: white bg, `--rose-600` primary button pill, `--radius-md` inputs, focus ring `--focus`, order summary on `--rose-50`. No custom checkout steps, no stored card fields in theme.

### 4.6 Search (`/search`)
Query heading, result count, product grid + article/page results separated, filter/sort reuse collection toolbar, no-results state with popular searches + bestsellers.

### 4.7 About / Story (`/pages/about`)
Editorial: hero image, narrow text column, founder split, values 3-col, timeline optional, CTA to shop. Serif accent headings allowed here.

### 4.8 Routine / Quiz landing (`/pages/routine`) — optional
Step cards or simple 3-question quiz (skin type, concern, budget) → recommended collection link. Client-side only, no health diagnosis language, disclaimer line. If quiz app not installed, section hides gracefully.

### 4.9 Blog index + Article
Index: featured post wide card + 3-col grid, category chips. Article: narrow 760px, hero image `--radius-xl`, meta, prose styles, product embed card inline, related posts, share links.

### 4.10 Contact / FAQ / Policies
Contact: form (name, email, order #, message), response-time note, store contact details if seller publishes. FAQ: accordion groups + search filter. Policies: narrow prose, last-updated date, table of contents anchors desktop.

### 4.11 Account (login, register, orders, addresses)
Centered card max 440px on `--rose-50`, pill inputs/buttons, order list cards with status pill, reorder button, address book grid. Guest checkout never blocked by account prompts.

### 4.12 404
Soft `--rose-50`, large serif "404", plain copy, search field, bestsellers row, home CTA.

---

## 5. Components

### 5.1 Product card
```
[ image 4:5, radius-lg, badge top-left, wishlist heart top-right ]
[ eyebrow/category 12px ]  [ rating ★ 4.8 (212) ]
[ name 16px semibold, 2-line clamp ]
[ benefit line 14px ink-2, 1-line clamp ]
[ shade dots (max 5 + "+3") ]
[ price  + compare-at ]        [ + Add pill ]
```
- Hover (pointer only): image scale 1.03 400ms, quick-add bar slides up; focus-within reveals same. Quick-add opens variant picker popover if variants exist — never adds wrong shade silently.
- Entire image + name link to PDP; Add button separate, `aria-label="Add {name} to bag"`.
- Sold-out card: image 70% opacity, "Sold out" pill, Add replaced by "Notify me" if enabled.

### 5.2 Buttons
```css
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;
  min-height:48px;padding:12px 28px;border-radius:var(--radius-pill);
  font:600 15px/1 var(--font-sans);border:1px solid transparent;cursor:pointer;
  transition:background .2s,transform .15s,box-shadow .2s}
.btn:active{transform:scale(.98)}
.btn-primary{background:var(--rose-600);color:#fff}
.btn-primary:hover{background:var(--rose-700);box-shadow:var(--shadow-md)}
.btn-secondary{background:#fff;color:var(--ink);border-color:var(--line)}
.btn-secondary:hover{border-color:var(--rose-300);background:var(--rose-50)}
.btn-ghost{background:transparent;color:var(--rose-700);text-decoration:underline;text-underline-offset:4px}
.btn[disabled]{opacity:.45;cursor:not-allowed;box-shadow:none}
.btn:focus-visible,input:focus-visible,select:focus-visible,a:focus-visible{
  outline:2px solid var(--focus);outline-offset:2px}
```

### 5.3 Inputs & selectors
```css
.field label{font:600 14px var(--font-sans);color:var(--ink);display:block;margin-bottom:6px}
.input,.select{width:100%;min-height:48px;padding:12px 16px;border:1px solid var(--line);
  border-radius:var(--radius-pill);background:#fff;font:400 16px var(--font-sans);color:var(--ink)}
.input::placeholder{color:var(--ink-3)}
.input:focus{border-color:var(--rose-400);outline:2px solid var(--rose-200);outline-offset:0}
.input[aria-invalid="true"]{border-color:var(--error)}
.field-error{color:var(--error);font-size:14px;margin-top:6px}
```
Textarea uses `--radius-md` (pill looks wrong multi-line). Checkboxes/radios: 20px, accent `--rose-600`, label 15px, whole row tappable ≥44px.

### 5.4 Badges, stars, chips
```css
.badge{padding:5px 10px;border-radius:var(--radius-pill);font:600 12px var(--font-sans)}
.badge-sale{background:var(--rose-600);color:#fff}
.badge-new{background:var(--ink);color:#fff}
.badge-soft{background:var(--surface-3);color:var(--rose-700)}
.chip{padding:8px 14px;border:1px solid var(--line);border-radius:var(--radius-pill);background:#fff}
.chip[aria-pressed="true"]{background:var(--ink);color:#fff;border-color:var(--ink)}
.stars{color:var(--rose-500);letter-spacing:2px} /* ★ characters or SVG; include sr-only rating text */
```

### 5.5 Accordion, modal, drawer
- Accordion: button full-width, 18px semibold, plus/minus icon rotates, panel `grid-template-rows` animation 280ms, `aria-expanded`, region labelled.
- Modal (quick view, size/shade guide, lightbox): overlay `rgba(43,33,36,.48)`, panel white `--radius-xl`, max 880px, close button 44px, Esc + overlay click close, focus trap + return focus, body scroll lock.
- Drawers: slide 320ms `cubic-bezier(.32,.72,0,1)`, same focus rules.

### 5.6 Skeleton / loading
Rose-tinted shimmer blocks matching card geometry; `prefers-reduced-motion` → static `--rose-100`. Never spinner-only full page.

---

## 6. Core CSS Skeleton

Reference implementation for the builder — adapt class names to Storvia conventions, keep tokens.

```css
*{box-sizing:border-box}
html{scroll-behavior:smooth}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}
  *,*::before,*::after{animation-duration:.01ms!important;transition-duration:.01ms!important}}
body{margin:0;font:400 16px/var(--leading-body) var(--font-sans);color:var(--ink);background:#fff;
  -webkit-font-smoothing:antialiased}
img{max-width:100%;display:block}
.container{max-width:var(--container);margin-inline:auto;padding-inline:var(--gutter)}
.section{padding-block:64px}
@media(min-width:768px){.section{padding-block:var(--space-9)}}
.section-alt{background:var(--surface-2)}
.eyebrow{font:600 12px var(--font-sans);letter-spacing:var(--tracking-wide);
  text-transform:uppercase;color:var(--rose-600);margin:0 0 12px}
h1,h2,h3{line-height:var(--leading-tight);letter-spacing:var(--tracking-tight);margin:0 0 16px;font-weight:600}
h1{font-size:40px} h2{font-size:30px} h3{font-size:22px}
@media(min-width:768px){h1{font-size:56px}h2{font-size:40px}}
.accent-serif{font-family:var(--font-display);font-style:italic;font-weight:400;letter-spacing:0}
.lead{font-size:18px;color:var(--ink-2);max-width:55ch}
.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}

/* Header */
.header{position:sticky;top:0;z-index:50;background:rgba(255,255,255,.92);
  backdrop-filter:blur(12px);border-bottom:1px solid transparent}
.header.is-scrolled{border-bottom-color:var(--line)}
.header-inner{display:flex;align-items:center;justify-content:space-between;height:64px;gap:16px}
@media(min-width:768px){.header-inner{height:72px}}
.nav{display:none;gap:28px}
@media(min-width:1024px){.nav{display:flex}}
.nav a{color:var(--ink);text-decoration:none;font-size:15px;font-weight:500}
.nav a:hover{color:var(--rose-600)}

/* Hero */
.hero{background:var(--rose-50)}
.hero-media{aspect-ratio:4/3;object-fit:cover;width:100%}
@media(min-width:1024px){.hero-grid{display:grid;grid-template-columns:1fr 1fr;align-items:center}
  .hero-media{aspect-ratio:auto;height:min(84vh,820px)}}
.hero-copy{padding:40px var(--gutter) 56px}
.hero-actions{display:flex;flex-wrap:wrap;gap:12px;margin-top:28px}

/* Product grid + card */
.grid-products{display:grid;grid-template-columns:repeat(2,1fr);gap:20px 16px}
@media(min-width:768px){.grid-products{grid-template-columns:repeat(3,1fr);gap:32px 24px}}
@media(min-width:1200px){.grid-products{grid-template-columns:repeat(4,1fr)}}
.card{position:relative}
.card-media{position:relative;border-radius:var(--radius-lg);overflow:hidden;background:var(--rose-50)}
.card-media img{aspect-ratio:4/5;object-fit:cover;width:100%;transition:transform .4s ease}
@media(hover:hover){.card:hover .card-media img{transform:scale(1.03)}}
.card-badges{position:absolute;top:12px;left:12px;display:flex;gap:6px;flex-wrap:wrap}
.card-body{padding:14px 2px 0}
.card-name{font-weight:600;font-size:16px;line-height:1.3;margin:4px 0}
.card-benefit{color:var(--ink-2);font-size:14px;margin:0 0 8px}
.price{font-weight:600;font-variant-numeric:tabular-nums}
.price-compare{color:var(--ink-3);text-decoration:line-through;font-weight:400;margin-left:8px}
.price-sale{color:var(--rose-600)}
.shade-dots{display:flex;gap:6px;margin:8px 0}
.shade-dot{width:16px;height:16px;border-radius:50%;border:1px solid rgba(43,33,36,.15)}

/* PDP */
@media(min-width:1024px){.pdp{display:grid;grid-template-columns:55fr 45fr;gap:48px;align-items:start}
  .pdp-buy{position:sticky;top:96px}}
.pdp-gallery img{border-radius:var(--radius-xl);aspect-ratio:4/5;object-fit:cover;width:100%}
.swatches{display:flex;flex-wrap:wrap;gap:10px}
.swatch{width:36px;height:36px;border-radius:50%;border:1px solid rgba(43,33,36,.15);
  cursor:pointer;padding:0;position:relative}
.swatch[aria-checked="true"]{box-shadow:0 0 0 2px #fff,0 0 0 4px var(--ink)}
.swatch[disabled]{opacity:.35;cursor:not-allowed}
.size-pills{display:flex;flex-wrap:wrap;gap:8px}
.size-pill{padding:10px 18px;border:1px solid var(--line);border-radius:var(--radius-pill);
  background:#fff;font:600 14px var(--font-sans);cursor:pointer;min-height:44px}
.size-pill[aria-checked="true"]{background:var(--ink);color:#fff;border-color:var(--ink)}
.sticky-buy{position:fixed;inset-inline:0;bottom:0;z-index:40;background:rgba(255,255,255,.95);
  backdrop-filter:blur(10px);border-top:1px solid var(--line);
  padding:10px 16px calc(10px + env(safe-area-inset-bottom));
  display:flex;align-items:center;gap:12px;transform:translateY(110%);transition:transform .3s}
.sticky-buy.is-visible{transform:none}
@media(min-width:768px){.sticky-buy{display:none}}

/* Reveal on scroll (JS adds .is-in; content visible without JS) */
.reveal{opacity:1}
.js .reveal{opacity:0;transform:translateY(8px);transition:opacity .42s ease,transform .42s ease}
.js .reveal.is-in{opacity:1;transform:none}
```

---

## 7. Seller Settings (theme editor)

**Global:** logo, favicon, announcement messages, header menu, footer menus, social links, newsletter provider, currency/language selectors on/off, accent shade (Rose / deeper Plum / softer Blush presets that remap `--rose-600/700` only — contrast rechecked per preset), serif accent on/off, card quick-add on/off, wishlist on/off.
**Home sections:** reorder/hide each §4.1 section; per-section image, copy, CTA, collection picker, product count (4/8).
**Product:** gallery style (thumbs/dots), sticky buy bar on/off, subscription block on/off, pairs-well-with collection, reviews on/off, ingredient accordion default open/closed.
**Collection:** filters enabled list, default sort, products per page, banner.
**Guardrails in editor:** alt-text prompt on image upload, heading length hints, contrast warning if seller picks custom accent, claim toggles (vegan/cruelty-free/dermatologist-tested) default **off** until seller asserts.

---

## 8. Demo Content (original, replaceable)

- Hero eyebrow: `skincare, simplified` · H1: `skin that feels like *you*, only calmer` · Sub: `Gentle daily essentials made for real routines — no 10-step shelf required.` · CTA: `Shop bestsellers` / `Build your routine`
- Categories: Cleansers · Serums · Moisturizers · SPF · Makeup · Sets
- Demo products (fictional): Cloud Milk Cleanser — Rs 2,450 · Dewdrop Vitamin C Serum — Rs 3,890 · Petal Whip Moisturizer — Rs 3,150 · Sheer Tint SPF 30 — Rs 2,780 (4 shades) · Rosewater Mist — Rs 1,650 · Overnight Lip Mask — Rs 1,290. Currency follows store settings; demo prices are placeholders.
- Routine steps: `01 cleanse — melt the day off` · `02 treat — target what matters` · `03 moisturize — seal it in`
- Review demo names/quotes must be marked demo in editor and removed when real reviews exist; never present fabricated reviews as real on a live store.

---

## 9. Accessibility & Performance

- WCAG 2.2 AA: contrast per §2.1, focus-visible everywhere, touch targets ≥44px, labels on all inputs/swatches (`role="radiogroup"` + `aria-checked`), rating text alternative, skip-to-content link, heading order, `aria-live` for cart count + toast.
- Keyboard: menu, drawer, modal, gallery, filters fully operable; Esc closes overlays; no hover-only actions.
- Images: responsive `srcset`, hero `fetchpriority="high"` + preload, below-fold lazy, width/height set (CLS < 0.1), WebP/AVIF, max hero ~200KB.
- JS budget: theme JS deferred, no framework required; cart drawer + variant picker + filters are progressive enhancement — add-to-cart and variant selection work without JS via form post.
- Fonts: `font-display:swap`, subset, preload sans 400/600 only; serif accent optional and lazy.
- Reduced motion + reduced transparency respected; no autoplay motion >5s without pause.

## 10. SEO / Structured Data
Semantic landmarks, one H1 per page, product/collection meta from seller fields, `Product` + `Offer` + `AggregateRating` (only with real reviews), `BreadcrumbList`, canonical + hreflang via platform, descriptive image filenames/alt, OG image = hero/product image.

## 11. QA Checklist (builder)
- [ ] 360 / 390 / 768 / 1024 / 1440 widths: no overlap, no horizontal scroll, sticky bar safe-area
- [ ] Shade + size variant matrix incl. sold-out combo; price/compare-at/subscription math
- [ ] Cart drawer, free-shipping bar, discount, empty states
- [ ] Filters + sort + pagination preserve state; zero-result state
- [ ] Keyboard-only pass: header, drawer, PDP selectors, checkout entry
- [ ] Contrast check on all three accent presets; focus visible on pink surfaces
- [ ] No-JS pass: browse, variant select, add to cart, checkout
- [ ] Demo claims/reviews flagged; no copied brand assets, names, or copy anywhere
- [ ] Lighthouse mobile: Performance ≥90 with demo images, Accessibility ≥95

## 12. File Map (suggested)
```
themes/rose/
  theme.json            tokens + presets + settings schema
  templates/ home collection product cart search page blog article account 404
  sections/  announcement header hero trust categories bestsellers routine
             editorial ingredients reviews gallery newsletter footer
  snippets/  product-card price rating swatches accordion drawer-cart toast
  assets/    rose.css rose.js (deferred)
```
