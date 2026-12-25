# Storvia Theme 05 — BOLD / Athletic Performance

> **Direction:** Nike-*inspired* athletic energy — oversized type, high-contrast black/white, volt accent, full-bleed action imagery, product-first grids, pill CTAs.
> **Not a copy:** No swoosh or any third-party logo, no trademarked slogans/taglines, no copied copy, imagery, product names, or trade dress. All names, copy, and marks below are original placeholders for the seller's own brand. Seller replaces logo, photos, and text with their own assets.

---

## 1. Theme Identity

| Attribute | Spec |
|---|---|
| Theme name (internal) | `bold-athletic` |
| Display name | **Bold** |
| Best for | Sportswear, sneakers, streetwear, fitness gear, outdoor/performance, youth fashion |
| Mood | Loud, fast, confident, minimal words, maximum product |
| Layout type | Full-page, edge-to-edge, no boxed container on hero/editorial; contained grid for products |
| Density | Low text, huge headlines, generous white space between blocks, tight product cards |
| Corners | Sharp images/cards (0–4px), pill buttons (999px) — the contrast is the signature |
| Motion | Fast, snappy, directional (slide/wipe), never bouncy or soft |

### Core principles
1. **Type is the graphic.** Headlines at 48–120px, uppercase, tight leading, often overlapping imagery.
2. **Black / white / one volt.** 90% monochrome; accent used sparingly for price, badges, hover, sale.
3. **Product on light grey.** Cards sit on `#F5F5F5` so shoes/apparel pop without borders or shadows.
4. **One idea per section.** Hero = one drop. Grid = one category. Editorial = one story. No clutter, no explanations under buttons.
5. **Everything tappable, thumb-first.** Min 48px targets, sticky add-to-cart on mobile product page.

---

## 2. Design Tokens

```css
:root{
  /* Color */
  --bold-black:#111111;
  --bold-white:#FFFFFF;
  --bold-grey-100:#F5F5F5;   /* product card / section fill */
  --bold-grey-200:#E5E5E5;   /* dividers, disabled */
  --bold-grey-500:#757575;   /* secondary text */
  --bold-grey-700:#393939;
  --bold-volt:#D4FF3F;       /* accent — seller-customisable */
  --bold-red:#D43D2A;        /* sale / error only */
  --bold-green:#12805C;      /* in-stock / success only */

  /* Type */
  --bold-font-display:"Archivo","Inter Tight",system-ui,sans-serif; /* condensed grotesque feel; seller may swap */
  --bold-font-body:"Inter",system-ui,-apple-system,"Segoe UI",sans-serif;

  /* Space — 4pt scale */
  --s-1:4px; --s-2:8px; --s-3:12px; --s-4:16px; --s-6:24px;
  --s-8:32px; --s-12:48px; --s-16:64px; --s-24:96px;

  /* Shape / motion */
  --r-card:4px; --r-pill:999px;
  --ease-out:cubic-bezier(.22,1,.36,1);
  --dur-fast:160ms; --dur-med:320ms; --dur-slow:640ms;

  /* Layout */
  --page-pad:clamp(16px,4vw,48px);
  --max:1440px;
  --header-h:64px;
}
```

**Seller settings (theme editor):** accent color, logo, announcement text, hero image/video + headline + CTA link, featured collection, category tiles (3), editorial image/text, newsletter toggle. Fonts and black/white base stay fixed to protect the look.

### Typography scale

| Role | Size | Weight | Case / spacing | Line-height |
|---|---|---|---|---|
| Hero display | `clamp(48px,9vw,120px)` | 800–900 | UPPERCASE, `-0.02em` | `0.92` |
| Section headline | `clamp(32px,5vw,56px)` | 800 | UPPERCASE, `-0.01em` | `0.98` |
| Card / product title | 16px | 600 | Sentence | `1.3` |
| Body | 16px | 400 | Sentence | `1.55` |
| Eyebrow / label | 12–13px | 700 | UPPERCASE, `0.08em` | `1.2` |
| Price | 16px | 600 | — | `1.3` |
| Button | 15–16px | 600 | Sentence (not uppercase) | `1` |

Rule: headlines shout, buttons speak normally. Never uppercase body copy.

---

## 3. Page Structure — Homepage (full-page order)

1. **Announcement bar** — black strip, white 12px text, rotating messages (free shipping / returns / new drop), pause on hover/focus.
2. **Header** — white, sticky; logo left, nav centre (New, Men, Women, Kids, Sale in red), search/account/cart icons right with count badge in volt. On scroll: shrink to 56px + hairline border. Mobile: hamburger left, logo centre, cart right.
3. **Hero (full-bleed)** — 88–100svh image/video, dark gradient bottom-left, eyebrow ("New Season"), 2-line display headline, one sub-line max, pill CTA pair (primary white-on-black or black-on-white; secondary outline). Optional diagonal volt slash graphic (original CSS shape, not a logo).
4. **Marquee strip** — black band, scrolling original words separated by `•` (e.g. "RUN • TRAIN • COMPETE • REPEAT"). CSS animation, respects `prefers-reduced-motion`.
5. **Category tiles** — 3 large portrait tiles (4:5), image + bottom-left label + arrow chip; hover: image scale 1.04, chip fills volt.
6. **Featured drop / product rail** — section headline + "Shop all" link; horizontal scroll-snap rail on mobile, 4-col grid desktop. Product cards per §5.
7. **Editorial split** — 50/50 image + black panel, huge headline, short copy, pill CTA. Alternate side per use.
8. **Tech / benefits row** — 3–4 columns, simple line icon, bold label, one-line text (breathable, lightweight, durable, easy returns). No paragraph walls.
9. **Collection banner** — full-bleed image, centred headline + CTA, parallax-lite (transform on scroll, disabled on reduced motion).
10. **Best sellers grid** — 4-col (2-col mobile), filter chips above (All / Shoes / Apparel / Accessories) filtering in place.
11. **Community strip** — 4–6 square UGC-style images, handle label on hover; seller-supplied images only.
12. **Newsletter** — black section, display headline, email input + pill button inline, one privacy line.
13. **Footer** — black, 4 link columns + logo, payment icons, locale/currency selector, legal line. No personal email addresses in footer.

### Other templates
- **Collection page:** breadcrumb, huge category title, sticky filter/sort bar (chips + sort dropdown), product grid, empty state with CTA, load-more button (no infinite scroll jank).
- **Product page:** left gallery (main + thumbnails, swipe on mobile, zoom on hover desktop), right buy panel: eyebrow category, title, price (+ compare-at struck in red), rating stars, colour swatches (ring on selected), size grid (unavailable = struck + disabled), quantity, full-width pill Add to Cart (black), outline Buy Now, delivery/returns accordions, sticky bottom bar on mobile (price + Add). Below: "Complete the look" rail, details/specs table, reviews.
- **Cart drawer:** slides from right, line items with thumb/size/qty stepper/remove, free-shipping progress bar (volt fill), subtotal, checkout pill, "or continue shopping" link. Focus-trapped, Esc closes.
- **Search:** full-width overlay, large input, popular chips, live product results grid.
- **Auth / account / checkout:** inherit tokens; single column, pill primary buttons, 48px inputs, clear error text under fields. Checkout stays provider-hosted where applicable — theme styles only the handoff.
- **404 / empty states:** display headline ("OFF TRACK."), one line, pill CTA home.

---

## 4. Components — CSS

```css
*{box-sizing:border-box}
body{margin:0;font-family:var(--bold-font-body);color:var(--bold-black);background:var(--bold-white);-webkit-font-smoothing:antialiased}
img{max-width:100%;display:block}
a{color:inherit;text-decoration:none}
:focus-visible{outline:3px solid var(--bold-volt);outline-offset:2px}

/* Buttons */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;
  min-height:48px;padding:0 28px;border-radius:var(--r-pill);border:1px solid var(--bold-black);
  font:600 16px/1 var(--bold-font-body);cursor:pointer;
  transition:background var(--dur-fast),color var(--dur-fast),transform var(--dur-fast)}
.btn--primary{background:var(--bold-black);color:var(--bold-white)}
.btn--primary:hover{background:var(--bold-grey-700)}
.btn--light{background:var(--bold-white);color:var(--bold-black);border-color:var(--bold-white)}
.btn--light:hover{background:var(--bold-grey-200)}
.btn--outline{background:transparent;color:var(--bold-black)}
.btn--outline:hover{background:var(--bold-black);color:var(--bold-white)}
.btn:active{transform:scale(.98)}
.btn[disabled]{background:var(--bold-grey-200);border-color:var(--bold-grey-200);color:var(--bold-grey-500);cursor:not-allowed}

/* Header */
.announce{background:var(--bold-black);color:#fff;text-align:center;font-size:12px;font-weight:600;letter-spacing:.04em;padding:8px 16px}
.header{position:sticky;top:0;z-index:50;height:var(--header-h);display:flex;align-items:center;gap:24px;
  padding:0 var(--page-pad);background:rgba(255,255,255,.92);backdrop-filter:blur(12px);border-bottom:1px solid transparent}
.header.is-scrolled{border-bottom-color:var(--bold-grey-200)}
.nav{display:flex;gap:28px;margin-inline:auto;font-weight:600;font-size:15px}
.nav a{padding:8px 0;border-bottom:2px solid transparent}
.nav a:hover{border-bottom-color:var(--bold-black)}
.nav a.is-sale{color:var(--bold-red)}
.icon-btn{position:relative;width:44px;height:44px;display:grid;place-items:center;border:0;background:none;border-radius:50%;cursor:pointer}
.icon-btn:hover{background:var(--bold-grey-100)}
.cart-count{position:absolute;top:2px;right:2px;min-width:18px;height:18px;padding:0 5px;border-radius:999px;
  background:var(--bold-volt);color:var(--bold-black);font-size:11px;font-weight:800;display:grid;place-items:center}

/* Hero */
.hero{position:relative;min-height:92svh;display:flex;align-items:flex-end;overflow:hidden;background:var(--bold-black);color:#fff}
.hero__media{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.hero::after{content:"";position:absolute;inset:0;background:linear-gradient(200deg,transparent 40%,rgba(0,0,0,.72))}
.hero__content{position:relative;z-index:1;padding:var(--s-16) var(--page-pad);max-width:820px}
.eyebrow{font-size:13px;font-weight:700;letter-spacing:.08em;text-transform:uppercase}
.display{font-family:var(--bold-font-display);font-weight:900;text-transform:uppercase;
  font-size:clamp(48px,9vw,120px);line-height:.92;letter-spacing:-.02em;margin:12px 0 16px}
.hero__sub{font-size:18px;line-height:1.5;max-width:52ch;margin:0 0 28px}
.hero__ctas{display:flex;flex-wrap:wrap;gap:12px}
/* original diagonal accent slash */
.hero__slash{position:absolute;right:-40px;top:12%;width:180px;height:14px;background:var(--bold-volt);
  transform:rotate(-24deg);z-index:1}

/* Marquee */
.marquee{background:var(--bold-black);color:#fff;overflow:hidden;padding:14px 0}
.marquee__track{display:flex;gap:48px;width:max-content;white-space:nowrap;
  font-family:var(--bold-font-display);font-weight:800;text-transform:uppercase;font-size:20px;
  animation:bold-marquee 22s linear infinite}
@keyframes bold-marquee{to{transform:translateX(-50%)}}

/* Sections */
.section{padding:var(--s-16) var(--page-pad);max-width:var(--max);margin-inline:auto}
.section__head{display:flex;align-items:end;justify-content:space-between;gap:16px;margin-bottom:28px}
.section__title{font-family:var(--bold-font-display);font-weight:800;text-transform:uppercase;
  font-size:clamp(32px,5vw,56px);line-height:.98;margin:0}
.link-arrow{font-weight:600;border-bottom:2px solid var(--bold-black);padding-bottom:2px;white-space:nowrap}

/* Category tiles */
.tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
.tile{position:relative;aspect-ratio:4/5;overflow:hidden;border-radius:var(--r-card);background:var(--bold-grey-100)}
.tile img{width:100%;height:100%;object-fit:cover;transition:transform var(--dur-slow) var(--ease-out)}
.tile:hover img{transform:scale(1.04)}
.tile__label{position:absolute;left:20px;bottom:20px;display:inline-flex;align-items:center;gap:8px;
  background:#fff;color:var(--bold-black);font-weight:600;padding:10px 18px;border-radius:var(--r-pill)}
.tile:hover .tile__label{background:var(--bold-volt)}

/* Product card */
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}
.card{background:#fff}
.card__media{position:relative;aspect-ratio:1/1;background:var(--bold-grey-100);border-radius:var(--r-card);overflow:hidden}
.card__media img{width:100%;height:100%;object-fit:cover;transition:transform var(--dur-med) var(--ease-out)}
.card:hover .card__media img{transform:scale(1.03)}
.badge{position:absolute;top:12px;left:12px;background:#fff;font-size:12px;font-weight:700;
  padding:4px 10px;border-radius:var(--r-pill)}
.badge--sale{background:var(--bold-volt)}
.card__quick{position:absolute;left:12px;right:12px;bottom:12px;opacity:0;transform:translateY(8px);
  transition:opacity var(--dur-fast),transform var(--dur-fast)}
.card:hover .card__quick,.card:focus-within .card__quick{opacity:1;transform:none}
.card__body{padding:14px 4px 0}
.card__title{font-weight:600;font-size:16px;margin:0}
.card__meta{color:var(--bold-grey-500);font-size:14px;margin:2px 0 6px}
.price{font-weight:600}
.price s{color:var(--bold-grey-500);font-weight:400;margin-right:8px}
.price .is-sale{color:var(--bold-red)}

/* Filter chips */
.chips{display:flex;gap:8px;flex-wrap:wrap}
.chip{min-height:40px;padding:0 18px;border:1px solid var(--bold-grey-200);border-radius:var(--r-pill);
  background:#fff;font-weight:600;cursor:pointer}
.chip:hover{border-color:var(--bold-black)}
.chip[aria-pressed="true"]{background:var(--bold-black);color:#fff;border-color:var(--bold-black)}

/* Editorial split */
.split{display:grid;grid-template-columns:1fr 1fr;min-height:560px}
.split__media img{width:100%;height:100%;object-fit:cover}
.split__panel{background:var(--bold-black);color:#fff;display:flex;flex-direction:column;justify-content:center;
  padding:var(--s-16) var(--page-pad)}
.split__panel .btn{align-self:flex-start;margin-top:24px}

/* Benefits */
.benefits{display:grid;grid-template-columns:repeat(4,1fr);gap:24px;text-align:left}
.benefit h3{font-size:16px;margin:12px 0 4px}
.benefit p{color:var(--bold-grey-500);margin:0;font-size:14px;line-height:1.5}

/* Newsletter + footer */
.newsletter{background:var(--bold-black);color:#fff;text-align:center;padding:var(--s-24) var(--page-pad)}
.newsletter form{display:flex;gap:8px;justify-content:center;max-width:520px;margin:28px auto 0}
.input{min-height:52px;padding:0 20px;border:1px solid var(--bold-grey-200);border-radius:var(--r-pill);
  font:400 16px var(--bold-font-body);width:100%;background:#fff;color:var(--bold-black)}
.newsletter .input{border-color:transparent}
.footer{background:var(--bold-black);color:#fff;padding:var(--s-16) var(--page-pad) var(--s-8)}
.footer__grid{display:grid;grid-template-columns:2fr repeat(4,1fr);gap:32px;max-width:var(--max);margin-inline:auto}
.footer h4{font-size:13px;letter-spacing:.08em;text-transform:uppercase;margin:0 0 16px}
.footer a{display:block;color:#C7C7C7;padding:5px 0;font-size:14px}
.footer a:hover{color:#fff}

/* Product page */
.pdp{display:grid;grid-template-columns:1.15fr 1fr;gap:48px;max-width:var(--max);margin-inline:auto;padding:32px var(--page-pad) 64px}
.pdp__gallery{position:relative;background:var(--bold-grey-100);border-radius:var(--r-card);overflow:hidden}
.pdp__title{font-family:var(--bold-font-display);font-size:clamp(28px,3.5vw,40px);font-weight:800;line-height:1.05;margin:8px 0}
.swatches{display:flex;gap:10px}
.swatch{width:40px;height:40px;border-radius:50%;border:1px solid var(--bold-grey-200);cursor:pointer;padding:3px;background:#fff}
.swatch[aria-checked="true"]{border-color:var(--bold-black);box-shadow:inset 0 0 0 2px #fff}
.sizes{display:grid;grid-template-columns:repeat(5,1fr);gap:8px}
.size{min-height:48px;border:1px solid var(--bold-grey-200);border-radius:8px;background:#fff;font-weight:600;cursor:pointer}
.size:hover{border-color:var(--bold-black)}
.size[aria-checked="true"]{background:var(--bold-black);color:#fff;border-color:var(--bold-black)}
.size[disabled]{color:var(--bold-grey-500);background:var(--bold-grey-100);text-decoration:line-through;cursor:not-allowed}
.pdp__sticky{position:fixed;left:0;right:0;bottom:0;z-index:40;display:none;gap:12px;align-items:center;
  padding:12px 16px calc(12px + env(safe-area-inset-bottom));background:rgba(255,255,255,.95);
  backdrop-filter:blur(12px);border-top:1px solid var(--bold-grey-200)}

/* Cart drawer */
.drawer{position:fixed;top:0;right:0;bottom:0;width:min(420px,92vw);background:#fff;z-index:80;
  transform:translateX(100%);transition:transform var(--dur-med) var(--ease-out);
  display:flex;flex-direction:column;box-shadow:-16px 0 48px rgba(0,0,0,.18)}
.drawer.is-open{transform:none}
.ship-bar{height:6px;border-radius:999px;background:var(--bold-grey-200);overflow:hidden}
.ship-bar i{display:block;height:100%;background:var(--bold-volt);transition:width var(--dur-med) var(--ease-out)}
.scrim{position:fixed;inset:0;background:rgba(17,17,17,.48);z-index:70;opacity:0;pointer-events:none;transition:opacity var(--dur-med)}
.scrim.is-open{opacity:1;pointer-events:auto}
```

---

## 5. Product Card Rules

- Square (1:1) image on `#F5F5F5`; apparel may use 4:5 — one ratio per grid, never mixed.
- Badge top-left only: `New`, `Best Seller`, or `-20%` (volt). One badge max.
- Quick-add pill appears on hover (desktop) / always-visible small `+` button (touch). Quick-add with variants opens size sheet, never silently adds wrong size.
- Title 1 line ellipsis, meta = category or colour count, price row last. No star row on cards (keeps grid clean); rating lives on PDP.
- Sold out: image at 55% opacity + `Sold out` badge; card still links to PDP.

## 6. Responsive Behaviour

| Breakpoint | Changes |
|---|---|
| `≤1024px` | Grid 3 cols; split stacks image-top; footer 2 cols; nav condenses |
| `≤768px` | Grid/tiles 2 cols; hero `min-height:78svh`, display `clamp` floor 44px; benefits 2 cols; newsletter form stacks; PDP single column, gallery swipe + dots, sticky buy bar shows; header hamburger |
| `≤480px` | Tiles 1 col (16:10 crop) or keep 2 for shoes; sizes 4 cols; section padding 48px vertical |

```css
@media (max-width:1024px){
  .grid{grid-template-columns:repeat(3,1fr)}
  .split{grid-template-columns:1fr;min-height:0}
  .footer__grid{grid-template-columns:1fr 1fr}
}
@media (max-width:768px){
  .nav{display:none}
  .grid,.tiles{grid-template-columns:repeat(2,1fr)}
  .benefits{grid-template-columns:repeat(2,1fr)}
  .pdp{grid-template-columns:1fr;gap:24px;padding-top:16px}
  .pdp__sticky{display:flex}
  .hero{min-height:78svh}
  .newsletter form{flex-direction:column}
  .card__quick{opacity:1;transform:none} /* touch: always visible */
}
@media (prefers-reduced-motion:reduce){
  *,*::before,*::after{animation-duration:.01ms!important;transition-duration:.01ms!important;scroll-behavior:auto!important}
  .marquee__track{animation:none}
}
```

## 7. Motion Spec

- **Entrance:** sections fade + translateY(16px→0), 480ms `--ease-out`, staggered 60ms per card, trigger at 15% visibility, once only.
- **Hero:** headline lines clip-reveal upward on load; media slow scale 1.06→1 over 1200ms.
- **Hover:** image scale only (no card lift/shadow — flat is the look); buttons darken, never grow.
- **Drawer/search:** slide/fade 320ms; page scroll locked while open.
- No auto-playing carousels, no bouncing, no parallax on mobile.

## 8. Imagery Direction (seller guidance shown in editor)

- Action over studio: mid-stride, jumping, training — subject cropped boldly, negative space top-left for headline.
- Hero ≥ 2400×1350, tiles ≥ 1200×1500, products ≥ 1200×1200 on light grey/white, consistent crop per category.
- Colour grade: high contrast, true blacks, skin tones natural. Avoid competitor logos visible in photos.
- Alt text required for hero/tile/product images; decorative slash/marquee `aria-hidden`.

## 9. Accessibility & Quality Bar

- Contrast: body text `#111` on white; grey-500 only for ≥14px secondary text; volt never used for text on white (fills/badges with black text only).
- All interactive elements keyboard reachable, visible volt focus ring, drawer/search focus-trapped with Esc to close.
- Touch targets ≥44px (buttons 48px); size/swatch use radio semantics with labels.
- Images lazy-loaded below fold, `srcset` for hero/grid; hero media preloaded; no layout shift (fixed aspect ratios everywhere).
- Works with JS off for browsing/product links; JS enhances drawer, filters, quick-add.

## 10. Original Copy Placeholders (seller edits)

- Hero eyebrow: `New Season Drop` · Headline: `MOVE LOUD.` · Sub: `Built for training days and every day after.` · CTA: `Shop the drop`
- Marquee: `RUN • TRAIN • COMPETE • REPEAT`
- Tiles: `Shoes` / `Apparel` / `Accessories`
- Editorial: `NO SHORTCUTS.` + `Gear that keeps up when the session gets hard.`
- Newsletter: `GET THE DROP FIRST.` + `New releases and member offers. No spam.`

*All placeholder copy is original to this spec. Sellers must use their own brand name, logo, photography, and wording; do not add third-party logos, slogans, or product names.*
