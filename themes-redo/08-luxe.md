# Storvia Theme 08 — LUXE
## Italian Luxury House-Inspired Full-Page Theme Spec

> **Originality rule:** Inspired by the *mood* of Italian luxury fashion houses (Gucci-adjacent: maximalist elegance, equestrian hints, archival serif, deep green / burgundy / antique gold). **Do not copy** any brand name, logo, interlocking monogram, signature web stripe in exact brand colours/order, horsebit hardware drawing, bamboo-handle silhouette, or campaign imagery. All motifs below are abstract, geometric, and Storvia-original: diamond lattice, laurel sprig line-work, chain-link border, sunburst medallion. Merchant replaces all demo copy/images with their own.

---

## 1. Identity

| Field | Value |
|---|---|
| Theme id | `luxe` |
| Display name | Luxe — Italian Atelier |
| Category | Fashion / Luxury / Beauty / Jewellery / Leather goods |
| Mood | Opulent, editorial, maximalist-but-ordered, old-money-meets-runway |
| Best for | Premium fashion, bags, watches, perfume, bridal, high-ticket D2C |
| Not for | Discount / utility / grocery (contrast + density wrong) |
| Layout | Full-page, edge-to-edge sections, centred editorial columns, generous whitespace |
| Motion | Slow, cinematic: 600–900ms ease-out reveals, image scale 1.04→1, no bounce |
| Density | Low. One idea per viewport on hero/featured; product grids airy |

**Design principles**
1. Serif display type does the luxury signalling — never rely on logos/patterns.
2. Deep colour fields (emerald, burgundy, noir) alternate with warm ivory — rhythm, not rainbow.
3. Gold is a *line*, not a fill: 1px rules, borders, small caps labels.
4. Photography is large, cropped editorially, never thumbnail-small on marketing sections.
5. Everything squared or pill — no generic 12px rounded cards. Sharp corners = tailoring.

---

## 2. Design Tokens

```css
:root{
  /* Colour — original palette, not a brand palette copy */
  --lx-noir:#14110E;          /* near-black warm */
  --lx-emerald:#0E3B2E;       /* deep atelier green */
  --lx-emerald-2:#14532D;
  --lx-burgundy:#5C1A24;      /* oxblood */
  --lx-burgundy-2:#7A2434;
  --lx-gold:#B9975B;          /* antique gold — lines/labels only */
  --lx-gold-bright:#D4BC7A;
  --lx-ivory:#F6F1E7;         /* warm paper */
  --lx-ivory-2:#EFE6D4;
  --lx-blush:#E8D5C4;
  --lx-ink:#211D18;
  --lx-muted:#7A7264;
  --lx-line:rgba(185,151,91,.45);
  --lx-line-soft:rgba(33,29,24,.14);
  --lx-success:#1E6B4F; --lx-error:#9B2226;

  /* Type */
  --lx-display:"Playfair Display","Didot","Bodoni MT",Georgia,serif;
  --lx-serif:"Cormorant Garamond",Georgia,serif;      /* italic accents/quotes */
  --lx-sans:"Jost","Futura","Century Gothic",system-ui,sans-serif; /* geometric, letterspaced caps */

  /* Space / shape */
  --lx-max:1440px; --lx-pad:clamp(20px,5vw,72px);
  --lx-section:clamp(72px,10vw,140px);
  --lx-radius:0px;            /* sharp tailoring; pills only for buttons/badges */
  --lx-shadow:0 24px 60px rgba(20,17,14,.18);

  /* Motion */
  --lx-ease:cubic-bezier(.22,1,.36,1);
  --lx-dur:.75s;
}
@media (prefers-reduced-motion:reduce){
  *{animation:none!important;transition:none!important;scroll-behavior:auto!important}
}
```

**Typography scale**

| Role | Font | Size | Tracking / leading |
|---|---|---|---|
| Hero H1 | Display 500 | `clamp(44px,7.5vw,104px)` | `-0.01em / 1.02`, sentence case or ALL CAPS merchant choice |
| H2 section | Display 500 | `clamp(32px,4.5vw,60px)` | `0 / 1.08` |
| H3 / card title | Display 500 | `22–28px` | `0 / 1.2` |
| Eyebrow / label | Sans 500 caps | `11–12px` | `.32em`, gold or muted |
| Body | Sans 400 | `16–17px` | `.01em / 1.7` |
| Italic accent | Serif italic | `1.15em` of context | burgundy or gold |
| Price | Sans 500 | `15–17px` | `.08em` |
| Button | Sans 600 caps | `12px` | `.28em` |

Rule: italic serif word inside a display heading (e.g. *The* **Atelier** *Edit*) is the signature move — use once per section max.

---

## 3. Global Chrome

### Announcement bar
- Noir or burgundy field, ivory 11px letterspaced caps, centred, rotating messages (fade, 5s), dismissible, no marquee (marquee = discount energy).
- Copy slot: `Complimentary shipping over {threshold} · Extended returns`

### Header (sticky, transforms on scroll)
- **Top state (over hero):** transparent, ivory text, 3-column: left nav / centred wordmark / right icons (search, account, wishlist, bag with count pill).
- **Scrolled state:** ivory 92% + `backdrop-filter:blur(14px)`, ink text, 1px gold bottom rule, height 72→60px, transition `var(--lx-dur) var(--lx-ease)`.
- Wordmark: merchant name in display serif, letterspaced `.18em` caps, optional small diamond `◆` separator — never a copied monogram.
- Nav: sans caps 12px `.22em`; hover = gold underline grows centre-out; mega-menu on desktop: full-width ivory panel, 4 columns + featured image right, serif column heads.
- Mobile: hamburger left, wordmark centre, bag right; drawer from left, noir field, large serif links (28px), staggered fade-in, footer of drawer = account / currency / language.

### Footer
- Noir field, top gold double-rule (1px + 3px gap + 1px — atelier stationery cue).
- 4 columns: brand + newsletter / Shop / Maison (About, Journal, Stores) / Client care (Shipping, Returns, Care guide, Contact).
- Newsletter: underline-only email input, gold focus line, pill submit.
- Bottom row: payment marks (text/greyscale), copyright, currency selector. No “powered by” clutter above fold of footer.

### Cart drawer
- Right slide-over, ivory, serif “Your Bag (n)”, line items with 4:5 thumbs, qty stepper (hairline box), free-shipping progress = thin gold line filling.
- Upsell slot: “Complete the look” 2 mini items.
- Checkout button full-width noir pill; note “Taxes calculated at checkout” muted small.

---

## 4. Page Templates (full-page)

### 4.1 Home — section order (all reorderable/toggleable in editor)
1. **Hero — Cinematic** (100svh): full-bleed image/video, noir gradient bottom, eyebrow, H1 with italic word, 2 CTAs (solid ivory pill + ghost underline link), scroll cue (thin gold line animating). Optional split variant: 55/45 image / emerald panel.
2. **Marquee of values** — hairline top/bottom, serif italic phrases separated by `◆`: *Hand-finished ◆ Natural fibres ◆ Limited runs* (slow 40s, pause on hover).
3. **Collections triptych**: 3 tall 3:4 cards, image zoom on hover, label plate bottom-centre (ivory, serif), gold frame inset on hover (`box-shadow:inset 0 0 0 1px var(--lx-gold)` offset via pseudo-element).
4. **Featured products — “The Edit”**: heading row + “View all” underline link; grid 4/2/1 (desktop/tablet/mobile), product card spec §5.
5. **Editorial split**: burgundy field, big serif quote/statement left, portrait image right with offset gold frame; CTA underline.
6. **Shop the look / Hotspots**: lifestyle image, pulsing gold dots → popover mini-card (thumb, name, price, add).
7. **Craft / Heritage band**: ivory-2, 3 columns with line icons (laurel, needle, medallion — original line SVGs), serif heads, short copy.
8. **Best sellers carousel**: horizontal snap scroll, drag, progress hairline, arrows are thin circles.
9. **Journal / Stories**: 3 editorial cards, date eyebrow, serif title, “Read” link.
10. **Testimonials**: emerald field, centred large serif italic quote, name caps small, auto-rotate + dots as diamonds.
11. **Instagram / UGC strip**: 6 square tiles, hover reveals handle; heading `@merchant`.
12. **Newsletter — “La Liste”**: centred on ivory, serif H2, underline input, privacy microcopy.
13. Footer.

### 4.2 Collection page
- Editorial header: breadcrumb caps small, H1 serif, description max 60ch, optional full-width banner image behind title (noir overlay).
- Toolbar sticky under header: filters left (drawer on mobile, sidebar optional desktop), sort custom dropdown right, count muted.
- Filter UI: accordion groups, checkbox = gold square outline → filled diamond when checked; price range dual input; colour swatches = circles with gold ring when active; active chips = pill outline with ×.
- Grid 3–4 col desktop, 2 mobile, gap `clamp(16px,3vw,40px)`; load-more pill button (no infinite scroll — luxury = deliberate) + pagination fallback.
- Empty state: serif italic “Nothing here — yet.” + clear-filters link.

### 4.3 Product page (PDP)
- Breadcrumb; layout 58/42: gallery left (main 4:5, thumb rail vertical desktop / dots+swipe mobile, zoom on hover = scale 1.6 pan, badge slot), buy panel right sticky.
- Buy panel: eyebrow (collection), H1 serif 40px, price + compare-at strikethrough muted, rating stars gold small + review count link, short description, variant selectors:
  - Colour: swatch circles 36px, name label updates.
  - Size: hairline boxes, selected = noir fill ivory text, sold-out = diagonal strike, “Size guide” modal link.
- Qty + Add to Bag (noir pill full width) + Buy Now (ghost gold outline). Wishlist heart top-right of gallery.
- Trust row: 3 micro items (shipping / returns / authenticity) hairline separated.
- Accordions: Details & care / Materials / Shipping & returns — serif heads, plus→minus rotate.
- Sticky mobile buy bar appears after panel scrolls past: thumb, name, price, Add pill.
- Below: “Complete the look” (3), “You may also admire” carousel, reviews section (serif summary, gold stars, verified badge), recently viewed.

### 4.4 Cart page, Checkout styling, Account, Search, 404, Blog/Journal, About, Contact
- Cart page mirrors drawer + order note, gift-wrap toggle (gold switch), discount code underline input.
- Checkout: inherit tokens — ivory bg, noir pill primary, serif headings, gold focus rings; express checkout buttons above hairline “or”.
- Search: full-screen overlay from header, huge serif input “Search the maison…”, popular searches chips, live results grid.
- 404: noir field, giant serif “404”, italic line, pill CTA home.
- Journal article: centred 68ch column, drop cap serif first letter, pull-quote burgundy italic, related stories.
- About: alternating editorial splits, timeline with gold diamond markers.
- Contact / Stores: split form (underline inputs) + store cards with hours.

---

## 5. Component Specs

**Buttons**
```css
.lx-btn{display:inline-flex;align-items:center;gap:12px;padding:16px 36px;border-radius:999px;
 font:600 12px/1 var(--lx-sans);letter-spacing:.28em;text-transform:uppercase;cursor:pointer;
 transition:all .45s var(--lx-ease);border:1px solid transparent}
.lx-btn--noir{background:var(--lx-noir);color:var(--lx-ivory)}
.lx-btn--noir:hover{background:var(--lx-emerald);transform:translateY(-2px)}
.lx-btn--gold{background:transparent;color:var(--lx-ink);border-color:var(--lx-gold)}
.lx-btn--gold:hover{background:var(--lx-gold);color:#fff}
.lx-btn--ivory{background:var(--lx-ivory);color:var(--lx-noir)}
.lx-link{font:600 12px var(--lx-sans);letter-spacing:.24em;text-transform:uppercase;
 background:linear-gradient(currentColor,currentColor) left bottom/100% 1px no-repeat;padding-bottom:6px}
.lx-link:hover{background-size:0 1px} /* underline sweeps away, gold on hover */
```

**Product card**
- Image 4:5, ivory-2 placeholder, second image crossfade on hover (desktop), quick-add bar slides up over image bottom (noir 90%, ivory caps) — always visible on touch via “+” circle button.
- Badge: top-left small pill — `New` emerald, `Limited` burgundy, `-20%` gold/noir text. Never red sale shouting.
- Below: eyebrow category, serif name 19px, price row, colour dots (max 4 + `+n`), wishlist heart top-right fading in on hover.
- No card border/shadow at rest; hover lifts image only (`scale(1.04)`, 900ms).

**Inputs:** underline style on marketing forms; boxed hairline on checkout/account. Focus: gold border + label floats to eyebrow style. Error: burgundy text + shake-none (luxury never shakes).

**Badges/chips/dropdowns/modals/toasts:** pill or sharp; modal = ivory panel, gold hairline frame, serif title, backdrop noir 60% blur 4px; toast bottom-centre noir pill with gold diamond icon; dropdown = ivory, hairline, serif options 16px, hover ivory-2 (custom dropdowns per Storvia rule — no native `<select>` styling left default).

**Ornament set (original SVG line icons, 1.25px stroke, gold):** diamond `◆`, laurel sprig, sunburst medallion, chain-link divider, needle-and-thread, key, crown-outline (generic), star. Divider component: `— ◆ —` centred hairlines.

---

## 6. Core CSS (drop-in skeleton)

```css
*{box-sizing:border-box} html{scroll-behavior:smooth}
body{margin:0;background:var(--lx-ivory);color:var(--lx-ink);
 font:400 16.5px/1.7 var(--lx-sans);-webkit-font-smoothing:antialiased}
h1,h2,h3{font-family:var(--lx-display);font-weight:500;margin:0}
h1 em,h2 em{font-family:var(--lx-serif);font-style:italic;color:var(--lx-burgundy)}
img{display:block;max-width:100%}
.lx-wrap{max-width:var(--lx-max);margin-inline:auto;padding-inline:var(--lx-pad)}
.lx-section{padding-block:var(--lx-section)}
.lx-eyebrow{font:500 11.5px var(--lx-sans);letter-spacing:.34em;text-transform:uppercase;color:var(--lx-gold)}
.lx-section--emerald{background:var(--lx-emerald);color:var(--lx-ivory)}
.lx-section--burgundy{background:var(--lx-burgundy);color:var(--lx-ivory)}
.lx-section--noir{background:var(--lx-noir);color:var(--lx-ivory)}

/* Reveal on scroll (IntersectionObserver adds .in) */
.lx-reveal{opacity:0;transform:translateY(36px);transition:opacity var(--lx-dur) var(--lx-ease),transform var(--lx-dur) var(--lx-ease)}
.lx-reveal.in{opacity:1;transform:none}
.lx-reveal[data-delay="1"]{transition-delay:.12s}.lx-reveal[data-delay="2"]{transition-delay:.24s}

/* Header */
.lx-header{position:fixed;inset:0 0 auto;z-index:60;color:var(--lx-ivory);
 transition:background .5s,color .5s,box-shadow .5s}
.lx-header.scrolled{background:rgba(246,241,231,.93);backdrop-filter:blur(14px);
 color:var(--lx-ink);box-shadow:0 1px 0 var(--lx-line)}
.lx-header__in{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;
 height:76px;padding-inline:var(--lx-pad);max-width:var(--lx-max);margin-inline:auto}
.lx-wordmark{font:500 24px var(--lx-display);letter-spacing:.22em;text-transform:uppercase;text-align:center}
.lx-nav{display:flex;gap:34px}.lx-nav a{color:inherit;text-decoration:none;
 font:500 12px var(--lx-sans);letter-spacing:.22em;text-transform:uppercase;position:relative;padding:6px 0}
.lx-nav a::after{content:"";position:absolute;left:50%;bottom:0;width:0;height:1px;
 background:var(--lx-gold);transition:all .45s var(--lx-ease);transform:translateX(-50%)}
.lx-nav a:hover::after{width:100%}

/* Hero */
.lx-hero{position:relative;min-height:100svh;display:grid;align-items:end;color:var(--lx-ivory);overflow:hidden}
.lx-hero__media{position:absolute;inset:0}.lx-hero__media img{width:100%;height:100%;object-fit:cover;
 animation:lx-kenburns 14s var(--lx-ease) both}
@keyframes lx-kenburns{from{transform:scale(1.09)}to{transform:scale(1)}}
.lx-hero::after{content:"";position:absolute;inset:0;
 background:linear-gradient(180deg,rgba(20,17,14,.35),transparent 40%,rgba(20,17,14,.72))}
.lx-hero__content{position:relative;z-index:2;padding:0 var(--lx-pad) clamp(56px,9vh,110px);max-width:900px}
.lx-hero h1{font-size:clamp(44px,7.5vw,104px);line-height:1.02}
.lx-hero h1 em{color:var(--lx-gold-bright)}

/* Product grid + card */
.lx-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:clamp(28px,3.5vw,52px) clamp(16px,2.5vw,36px)}
.lx-card__media{position:relative;aspect-ratio:4/5;overflow:hidden;background:var(--lx-ivory-2)}
.lx-card__media img{width:100%;height:100%;object-fit:cover;transition:transform .9s var(--lx-ease),opacity .6s}
.lx-card:hover .lx-card__media img{transform:scale(1.045)}
.lx-card__img2{position:absolute;inset:0;opacity:0}.lx-card:hover .lx-card__img2{opacity:1}
.lx-card__quick{position:absolute;left:0;right:0;bottom:0;transform:translateY(100%);
 background:rgba(20,17,14,.92);color:var(--lx-ivory);text-align:center;padding:15px;
 font:600 11.5px var(--lx-sans);letter-spacing:.26em;text-transform:uppercase;transition:transform .5s var(--lx-ease)}
.lx-card:hover .lx-card__quick{transform:none}
.lx-badge{position:absolute;top:14px;left:14px;z-index:2;padding:6px 12px;border-radius:999px;
 font:600 10px var(--lx-sans);letter-spacing:.22em;text-transform:uppercase}
.lx-badge--new{background:var(--lx-emerald);color:var(--lx-ivory)}
.lx-badge--limited{background:var(--lx-burgundy);color:var(--lx-ivory)}
.lx-card__name{font:500 19px/1.3 var(--lx-display);margin-top:16px}
.lx-price{font:500 15px var(--lx-sans);letter-spacing:.08em}
.lx-price s{color:var(--lx-muted);margin-right:8px}

/* Editorial split + framed image */
.lx-split{display:grid;grid-template-columns:1fr 1fr;gap:clamp(32px,6vw,96px);align-items:center}
.lx-framed{position:relative}.lx-framed::after{content:"";position:absolute;inset:18px;
 border:1px solid var(--lx-gold);pointer-events:none}
.lx-framed--offset::before{content:"";position:absolute;inset:-18px auto auto -18px;width:100%;height:100%;
 border:1px solid var(--lx-line);z-index:-1}

/* Divider ornament */
.lx-divider{display:flex;align-items:center;gap:18px;color:var(--lx-gold)}
.lx-divider::before,.lx-divider::after{content:"";flex:1;height:1px;background:var(--lx-line)}

/* Forms */
.lx-input{width:100%;background:transparent;border:0;border-bottom:1px solid var(--lx-line-soft);
 padding:14px 2px;font:400 16px var(--lx-sans);color:inherit;outline:none;transition:border-color .4s}
.lx-input:focus{border-color:var(--lx-gold)}
.lx-input::placeholder{color:var(--lx-muted);letter-spacing:.04em}

/* Drawer / modal */
.lx-drawer{position:fixed;top:0;right:0;height:100dvh;width:min(430px,92vw);z-index:80;
 background:var(--lx-ivory);transform:translateX(105%);transition:transform .6s var(--lx-ease);
 display:flex;flex-direction:column;box-shadow:var(--lx-shadow)}
.lx-drawer.open{transform:none}
.lx-scrim{position:fixed;inset:0;background:rgba(20,17,14,.55);backdrop-filter:blur(3px);
 opacity:0;pointer-events:none;transition:opacity .45s;z-index:70}
.lx-scrim.show{opacity:1;pointer-events:auto}

/* Responsive */
@media(max-width:1024px){.lx-grid{grid-template-columns:repeat(3,1fr)}.lx-split{grid-template-columns:1fr}}
@media(max-width:720px){
  .lx-grid{grid-template-columns:repeat(2,1fr);gap:28px 14px}
  .lx-nav{display:none}.lx-header__in{grid-template-columns:auto 1fr auto;height:62px}
  .lx-wordmark{font-size:19px}.lx-card__quick{display:none} /* touch: + button instead */
  .lx-hero h1{font-size:clamp(38px,11vw,54px)}
}
```

---

## 7. Theme-Editor Settings Schema

```jsonc
{
  "id":"luxe","name":"Luxe — Italian Atelier","version":"1.0.0",
  "settings":[
    {"type":"color","id":"emerald","label":"Atelier green","default":"#0E3B2E"},
    {"type":"color","id":"burgundy","label":"Oxblood","default":"#5C1A24"},
    {"type":"color","id":"gold","label":"Antique gold (lines)","default":"#B9975B"},
    {"type":"color","id":"ivory","label":"Ivory background","default":"#F6F1E7"},
    {"type":"select","id":"hero_style","label":"Hero","options":["cinematic","split","centred"],"default":"cinematic"},
    {"type":"select","id":"heading_case","label":"Headings","options":["sentence","uppercase"],"default":"sentence"},
    {"type":"range","id":"grid_cols","label":"Product columns","min":3,"max":4,"default":4},
    {"type":"checkbox","id":"quick_add","label":"Quick add on hover","default":true},
    {"type":"checkbox","id":"second_image","label":"Second image on hover","default":true},
    {"type":"checkbox","id":"sticky_buy_bar","label":"Sticky mobile buy bar","default":true},
    {"type":"text","id":"announcement","label":"Announcement bar text"},
    {"type":"font","id":"display_font","label":"Display serif","default":"Playfair Display"}
  ],
  "sections":["hero","values-marquee","collections-triptych","featured-products",
    "editorial-split","shop-the-look","craft-band","best-sellers","journal",
    "testimonials","ugc-strip","newsletter","rich-text","image-banner","faq"]
}
```

Every section: eyebrow / heading (supports `<em>` italic word) / body / CTA label+link / colour scheme picker (ivory · emerald · burgundy · noir) / padding top-bottom / reveal toggle. No section ships with lorem ipsum — demo copy below.

---

## 8. Demo Content (original, replaceable)

- **Store:** `VELMARA` — tagline *“Tailored for the evening.”*
- **Hero:** eyebrow `Autumn Atelier · 2026` · H1 `Wear the *evening* well.` · CTAs `Shop the edit` / `Our story`
- **Collections:** The Tailoring Room · Leather & Line · After Dark
- **Products (generic, no brand names):** Sculpted Wool Coat — Rs 48,500 · Silk Column Dress — Rs 36,900 · Structured Tote in Tan — Rs 29,750 · Gold-Tone Chain Necklace — Rs 18,400 · Velvet Evening Blazer — Rs 42,000 · Pleated Midi Skirt — Rs 21,600 · Leather Loafers — Rs 24,900 · Noir Parfum 50ml — Rs 15,800. (Currency follows store market settings; never hardcode.)
- **Editorial quote:** *“Luxury is a line drawn well — and left alone.”*
- **Craft band:** Hand-finished seams · Natural fibres only · Numbered limited runs

Demo images: editorial fashion photography (merchant-licensed / stock), 4:5 product, 16:9 hero min 2400px, warm grade, no visible third-party logos.

---

## 9. Accessibility & Performance

- Contrast: ivory on emerald/burgundy/noir ≥ 7:1; gold `#B9975B` only for large text/lines, never body copy on ivory (use ink/muted).
- Focus visible: 2px gold outline offset 3px on all interactive elements; drawer/modal focus-trap + Esc close; skip-to-content link.
- Touch targets ≥ 44px; quick-add has touch equivalent; hover effects never gate content.
- Images: `srcset` 400/800/1200/1800, WebP/AVIF, lazy below fold, hero `fetchpriority=high`; fonts `display=swap`, preload display serif only.
- Reduced-motion honoured (§2); marquee/ken-burns disabled under it.
- Semantic landmarks, labelled icon buttons (`aria-label="Bag, 2 items"`), live region for cart-add toast.

## 10. Acceptance Checklist

- [ ] Header transparent→ivory-blur on scroll; mega-menu + mobile drawer work; bag count live.
- [ ] Home all 13 sections toggle/reorder; colour schemes switch per section.
- [ ] Collection filters/sort/chips/empty state; PDP variants, size guide, sticky bar, accordions.
- [ ] Cart drawer + page, gift wrap, discount, free-shipping gold progress.
- [ ] Search overlay, 404, journal, about, contact, account, checkout tokens applied.
- [ ] 360 / 390 / 768 / 1024 / 1440 widths: no overlap, no horizontal scroll, hero text never clipped.
- [ ] No copied brand assets: no monogram, no signature stripe, no horsebit/bamboo motif, no brand name anywhere.
- [ ] Lighthouse mobile ≥ 90 performance with demo images; CLS < 0.05 (aspect-ratios reserved).
