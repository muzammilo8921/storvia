# Storvia Theme 04 — Minimal

> Apple-inspired minimalism, not a copy. No Apple logos, product names,
> marketing copy, proprietary fonts, icons, or layouts reproduced.
> Original Storvia theme: quiet surfaces, generous whitespace, one
> clear action per view, product photography doing the talking.

## 1. Identity

| Field | Value |
|---|---|
| Theme ID | `minimal` |
| Name (seller-facing) | Minimal |
| Tagline | Less, but better arranged. |
| Best for | Electronics accessories, skincare, watches, home goods, premium basics, single-hero-product stores |
| Not for | Dense catalogues (500+ SKUs with filters on every page), discount / bazaar-style stores, highly decorative fashion |
| Mood | Calm, precise, confident. Nothing shouts. |
| Density | Low. One idea per screen section. |
| Default mode | Light. Dark variant is a seller toggle, not a separate theme. |

Design principles (in priority order):

1. **Whitespace is the decoration.** No gradients-as-ornament, no
   patterned backgrounds, no drop shadows for flair. Separation comes
   from space first, hairline borders second, surface tint last.
2. **One accent, used sparingly.** Accent appears only on the primary
   action, links, focus rings, and the selected state. If everything
   is blue, nothing is.
3. **Type carries hierarchy.** Size + weight + grey level, not colour
   or boxes, distinguish headline / body / caption.
4. **Product is the hero.** Chrome (header, buttons, cards) recedes;
   imagery is large, centred, on a neutral ground.
5. **Motion is invisible.** Short fades and 8–16px rises. No bounce,
   no parallax theatrics, nothing that delays a tap.

## 2. Design Tokens

Seller-editable tokens are marked ⚙. Everything else is fixed so the
theme cannot be broken into clutter.

### 2.1 Colour — Light (default)

```css
--mn-bg:            #ffffff;   /* page */
--mn-surface:       #f5f5f7;   /* section / card ground */
--mn-surface-2:     #e8e8ed;   /* pressed / inset */
--mn-text:          #1d1d1f;   /* primary */
--mn-text-2:        #6e6e73;   /* secondary / captions */
--mn-text-3:        #86868b;   /* tertiary / placeholders, large text only */
--mn-hairline:      #d2d2d7;   /* 1px borders, dividers */
--mn-accent:        #0066cc;   /* ⚙ primary action + links */
--mn-accent-hover:  #0077ed;
--mn-on-accent:     #ffffff;
--mn-success:       #008a2e;
--mn-warning:       #b25000;
--mn-danger:        #d70015;
--mn-focus:         #0071e3;   /* 3px focus ring, offset 2px */
--mn-scrim:         rgb(0 0 0 / 0.32);
--mn-header-bg:     rgb(251 251 253 / 0.82);  /* + backdrop blur */
```

Accent presets offered to sellers (all pass AA on white for text ≥14px
bold / ≥18px, and as button ground with white text):
`#0066cc` blue · `#1d1d1f` black · `#0a7d4f` green · `#7d3c98` purple ·
`#c2185b` pink · `#b25000` burnt orange. Custom hex allowed; editor
warns (does not block) if contrast vs `--mn-on-accent` < 4.5:1.

### 2.2 Colour — Dark (seller toggle `color_mode: light | dark | auto`)

```css
--mn-bg:            #000000;
--mn-surface:       #161617;
--mn-surface-2:     #1d1d1f;
--mn-text:          #f5f5f7;
--mn-text-2:        #a1a1a6;
--mn-text-3:        #86868b;
--mn-hairline:      #424245;
--mn-accent:        #2997ff;   /* lightened for dark ground */
--mn-accent-hover:  #53a9ff;
--mn-on-accent:     #ffffff;
--mn-header-bg:     rgb(22 22 23 / 0.82);
```

`auto` = `prefers-color-scheme`. Product imagery grounds stay
`--mn-surface` in both modes so white-background product photos do
not glow against black; seller can set image ground to transparent.

### 2.3 Typography

System stack only — no webfont download, instant render, native feel
on every device. This is an inspiration-level choice, not a copy of
any proprietary typeface.

```css
--mn-font: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto,
           "Helvetica Neue", Arial, sans-serif;
--mn-font-mono: ui-monospace, "SF Mono", "Cascadia Mono", Consolas,
                monospace; /* prices in tables, order numbers only */
```

| Role | Size / line-height | Weight | Tracking | Use |
|---|---|---|---|---|
| Display | clamp(40px, 6vw, 64px) / 1.05 | 600 | -0.02em | Hero headline, 1 per page |
| H1 | clamp(32px, 4.5vw, 48px) / 1.08 | 600 | -0.018em | Page title |
| H2 | clamp(28px, 3.5vw, 40px) / 1.1 | 600 | -0.015em | Section headline |
| H3 | 21px / 1.19 | 600 | -0.01em | Card / subsection title |
| Body large | 19px / 1.47 | 400 | -0.01em | Hero subhead, product intro |
| Body | 17px / 1.47 | 400 | -0.01em | Default text |
| Body small | 14px / 1.43 | 400 | -0.005em | Nav, buttons, card meta |
| Caption | 12px / 1.33 | 400 | 0 | Footnotes, legal, timestamps |
| Eyebrow | 12px / 1.33 | 600 | 0.06em, uppercase | Section kicker, `--mn-text-2` |

Rules: never italic for emphasis (use weight 600); links in body copy
are accent-coloured, underline on hover only; prices are body weight
600, never accent-coloured; max line length 68ch for prose, 28ch for
display headlines (force the short, stacked look).

### 2.4 Spacing, radius, elevation

```css
--mn-space-1: 4px;  --mn-space-2: 8px;   --mn-space-3: 12px;
--mn-space-4: 16px; --mn-space-5: 24px;  --mn-space-6: 32px;
--mn-space-7: 48px; --mn-space-8: 64px;  --mn-space-9: 96px;
--mn-space-10: 128px;

--mn-radius-s: 8px;    /* inputs, chips */
--mn-radius-m: 12px;   /* small cards, menus */
--mn-radius-l: 18px;   /* product / feature cards */
--mn-radius-xl: 28px;  /* hero media, large tiles */
--mn-radius-pill: 980px;

--mn-shadow-card: 0 4px 24px rgb(0 0 0 / 0.08);   /* hover only */
--mn-shadow-menu: 0 12px 40px rgb(0 0 0 / 0.16);
--mn-shadow-modal: 0 24px 64px rgb(0 0 0 / 0.24);
```

Section vertical padding: `clamp(64px, 10vw, 128px)`.
Content max width: 1024px (prose/product), 1280px (grids/hero media).
Page gutter: 22px mobile, 40px ≥768px.

### 2.5 Motion

```css
--mn-ease: cubic-bezier(0.28, 0.11, 0.32, 1);
--mn-dur-fast: 160ms;  /* hover, press */
--mn-dur: 320ms;       /* menus, accordions, cart drawer */
--mn-dur-slow: 640ms;  /* section reveal */
```

Reveal: opacity 0→1 + translateY(16px→0), staggered 60ms per child,
triggered once at 15% visibility. `prefers-reduced-motion: reduce`
disables all transforms; opacity cross-fade ≤120ms only. No
auto-playing carousels; no scroll-jacking; header never animates
except its background blur strengthening after 8px scroll.

## 3. Global Chrome

### 3.1 Announcement bar (optional, off by default)
Single line, 12px, `--mn-surface` ground, centred, dismissible,
max 90 characters enforced in editor. No marquee, no countdown.

### 3.2 Header
- Height 48px desktop / 52px mobile. Sticky, `--mn-header-bg` +
  `backdrop-filter: saturate(180%) blur(20px)`, hairline bottom border
  appears only after scroll.
- Layout: logo left (text wordmark 17px/600 or image ≤28px tall) ·
  nav centre (14px, `--mn-text`, hover → `--mn-text-2` inverse: rest
  at 0.92 opacity, hover 1.0 — pick one, default opacity) · actions
  right: search, account, bag with count badge (accent pill, 11px).
- Max 6 nav items; overflow goes to a "More" menu. Dropdowns: white /
  `--mn-surface` panel, radius-l, shadow-menu, 8px offset, items
  14px with 10px vertical padding, one optional featured image column.
- Mobile: logo left, search + bag right, hamburger opens full-screen
  sheet (not a side drawer): nav 28px/600 stacked, hairline dividers,
  account + currency/language at bottom, close ✕ top-right. Body
  scroll locked while open.
- No mega-menu imagery walls, no top utility strip, no phone number
  in header (footer only).

### 3.3 Footer
- `--mn-surface` ground, 12px `--mn-text-2` throughout.
- Top: breadcrumb-ish store path (optional). Then 4–5 link columns
  (Shop / Help / Company / Legal), column titles 12px/600 `--mn-text`.
  Mobile: columns become accordions with + / − affordance.
- Hairline divider, then: "More ways to shop" line (seller's email /
  WhatsApp / store locator link), second divider, copyright left,
  legal links centre, country/currency selector right.
- Payment icons: monochrome, 24px, single row, no colour badges.
- Newsletter lives in its own section above the footer, never inside
  the footer columns.

### 3.4 Search
Icon opens a full-width overlay under the header (desktop) / full
screen (mobile): large input (28px, no border, hairline underline),
"Popular" quick links, live results as compact rows (48px thumb,
name, price). Esc / ✕ closes, focus trapped, returns focus to icon.

### 3.5 Cart drawer
Right sheet, 400px max (100vw mobile), radius-l on inner corners
desktop. Line items: 72px thumb on `--mn-surface`, name 14px/600,
variant caption, qty stepper (pill, hairline), price right. Free-
shipping progress: 4px track, accent fill, caption text — only if
seller set a threshold. Subtotal row, taxes/shipping caption
("Shipping and taxes calculated at checkout"), primary pill button
"Check Out", secondary text link "View bag". Empty state: bag glyph,
"Your bag is empty.", accent link "Continue shopping". No upsell
carousel inside the drawer (one optional "Pairs well with" row,
off by default, max 2 items).

## 4. Components

### 4.1 Buttons
```css
.mn-btn {            /* primary */
  display:inline-flex; align-items:center; justify-content:center;
  gap:8px; padding:12px 24px; border-radius:var(--mn-radius-pill);
  background:var(--mn-accent); color:var(--mn-on-accent);
  font:600 15px/1 var(--mn-font); border:0; cursor:pointer;
  transition:background var(--mn-dur-fast) var(--mn-ease),
             transform var(--mn-dur-fast) var(--mn-ease);
}
.mn-btn:hover  { background:var(--mn-accent-hover); }
.mn-btn:active { transform:scale(0.98); }
.mn-btn:focus-visible { outline:3px solid var(--mn-focus); outline-offset:2px; }
.mn-btn[disabled] { background:var(--mn-surface-2); color:var(--mn-text-3);
                    cursor:not-allowed; transform:none; }

.mn-btn--secondary { background:transparent; color:var(--mn-accent);
                     box-shadow:inset 0 0 0 1px var(--mn-accent); }
.mn-btn--secondary:hover { background:var(--mn-accent); color:var(--mn-on-accent); }

.mn-btn--ghost { background:transparent; color:var(--mn-accent); padding:8px 12px; }
.mn-btn--large { padding:16px 32px; font-size:17px; }  /* hero / PDP buy */
.mn-btn--block { width:100%; }
```
Text link with chevron ("Learn more ›") is the tertiary action;
chevron is a `›` glyph that translates 2px on hover. Minimum touch
target 44×44px everywhere, including icon buttons.

### 4.2 Product card
- Ground `--mn-surface`, radius-l, padding 24px, no border, no shadow
  at rest. Hover (pointer devices only): shadow-card + image
  scale(1.02) over 480ms. Whole card is one link; quick-add is a
  separate button that appears on hover / always on touch.
- Image: 1:1, `object-fit: contain` on the surface ground (product
  floats), seller can switch to `cover` per collection.
- Order inside card: eyebrow (badge: "New" in `--mn-warning` text —
  text only, no pill) → name 17px/600 → one-line descriptor
  `--mn-text-2` 14px (truncated) → colour dots (12px, hairline ring,
  max 5 + "+2") → price row (600; compare-at struck in `--mn-text-2`;
  "From" prefix when variants differ) → text link "Buy ›" or pill
  quick-add. No star ratings on cards (PDP only), no % -off badges.
- Sold out: image at 0.5 opacity, caption "Sold out", no button.

### 4.3 Inputs & forms
- Field: `--mn-bg` ground, 1px `--mn-hairline`, radius-s, padding
  14px 16px, 17px text (prevents iOS zoom). Floating label: 12px
  `--mn-text-2` above value once filled; placeholder at rest.
- Focus: border → `--mn-focus`, ring `0 0 0 3px rgb(0 113 227 / .25)`.
- Error: border `--mn-danger`, message 12px `--mn-danger` below with
  ⚠ glyph, `aria-describedby` wired. Never colour alone.
- Select = native `<select>` restyled with chevron; variant pickers
  are NOT selects (see PDP). Checkbox/radio: 20px, accent when checked,
  label 14px, whole row tappable.
- Quantity stepper: pill outline, − / value / +, 36px tall.

### 4.4 Badges, chips, toasts
Chips (filters, selected variants): pill, `--mn-surface`, 14px,
✕ to clear. Toasts: bottom-centre dark pill (`#1d1d1f` on light),
white 14px text, auto-dismiss 4s, one action max ("View bag").
No corner popups, no exit-intent modals.

### 4.5 Accordion (FAQ, PDP details, footer mobile)
Hairline top border, title 17px/600, + rotates to × (320ms), content
body 15px `--mn-text-2`, max one open per group optional (default:
independent). Native `<details>` semantics or button+region with
`aria-expanded`.

## 5. Page Templates (full-page coverage)

Every template ships complete — no "coming soon" sections. Shared
section library in §6; templates below list default order + specifics.

### 5.1 Home
1. **Hero** — centred: eyebrow, Display headline (≤6 words/line,
   ≤2 lines), body-large subhead (≤2 lines), primary pill + "Learn
   more ›", then full-bleed-ish media (radius-xl, max 1280px) below
   the text, never text-over-image by default. Optional dark hero
   variant (`--mn-surface-2`/black ground, white text) for contrast
   rhythm. One hero only; no slider.
2. **Featured collection** — H2 + "Shop all ›", horizontal scroll row
   of product cards on mobile / 4-col grid desktop (cards snap-scroll
   with edge fade; no arrows on touch, subtle arrows on desktop hover).
3. **Feature tiles** — 2-up large tiles (radius-xl, surface ground):
   eyebrow, H3, caption, link, image bottom. Stack on mobile.
4. **Story / craft band** — split 50/50 image + text, or centred
   prose block (68ch) with one large pull-quote. Alternate ground
   white ↔ surface between sections for rhythm; never two tinted
   sections adjacent without a white break.
5. **Bestsellers grid** — 4/2/1-col product grid, max 8.
6. **Reviews strip** — 3 quotes, stars small and monochrome, name +
   "Verified buyer" caption. No logos wall unless seller uploads real
   press logos.
7. **Newsletter** — centred H2, one line, email field + pill button
   inline, privacy caption. Single field; no name/phone.
8. Footer.

### 5.2 Collection / Category
- Header block: H1 left, description body `--mn-text-2` (≤3 lines,
  expandable), item count caption. No banner image by default
  (optional slim 21:9 media below title).
- Toolbar (sticky under header, blur ground): filter button (mobile)
  / inline facet chips (desktop), sort select right ("Featured,
  Price ↑, Price ↓, Newest, Best selling"), grid density toggle
  2/4 (desktop only).
- Filters: left rail 240px desktop (accordion groups: Availability,
  Price range, Colour dots, Size pills, Type), full-screen sheet on
  mobile with Apply/Clear footer. Active filters as removable chips
  above grid. Counts in captions; zero-result facets disabled, not hidden.
- Grid: 4 col ≥1024px, 3 col 768–1023, 2 col <768 (never 1 — cards
  shrink, type steps down). Gap 16px mobile / 24px desktop.
- Empty state: centred message + "Clear filters" pill.
- Pagination: "Load more" pill + "Showing 24 of 86" caption;
  infinite scroll is a seller toggle, off by default.
- SEO text block (optional) below grid, prose 15px, collapsed to
  3 lines with "Read more".

### 5.3 Product (PDP)
- Breadcrumb caption top-left (Home / Collection / Product).
- Layout desktop: gallery left 55% (sticky), buy column right 45%
  (max 480px). Mobile: gallery swipe carousel with dot indicators,
  then buy column stacked; sticky bottom buy bar appears after the
  main buy button scrolls off (thumb, name truncated, price, pill
  "Add to Bag") — safe-area padded.
- Gallery: main media radius-xl on surface ground, thumbnails row
  (64px, selected = 2px `--mn-text` ring), video inline muted-loop
  optional, zoom = click opens full-screen viewer (pinch on touch).
  Badges text-only top-left ("New"). No image borders.
- Buy column order: eyebrow (collection) → H1 32–40px → descriptor
  body-large `--mn-text-2` → rating row (stars + count link, scrolls
  to reviews) → price block (price 24px/600, compare-at struck,
  tax/shipping caption, instalment line if enabled) → variant pickers
  → quantity + Add to Bag (large pill, block) → Buy Now secondary
  (optional) → delivery estimate row (icon + "Free delivery
  tomorrow" style, seller-configured) → returns row → accordions:
  Details / Specifications (definition table, hairlines) / Shipping &
  Returns.
- Variant pickers: label row "Finish — **Midnight**" (selected value
  in 600), options as pills/tiles: colour = 36px swatch circles with
  ring when selected; size/text = pill tiles min 48px, unavailable =
  struck + 0.4 opacity, still focusable with "unavailable" announced.
  Changing variant updates image, price, SKU caption, URL param —
  no page reload.
- Below fold: feature highlights (3-up icon-less: H3 + caption),
  full-width media band, comparison table (optional, this product vs
  siblings — hairline table, sticky first column on mobile),
  reviews (summary bars + list + "Write a review" ghost button),
  "You may also like" card row (4), recently viewed (optional, off
  by default).
- Sold out: button disabled "Sold Out" + notify-me email field.
  Low stock: caption "Only a few left" (seller threshold), no fake
  counters or timers.

### 5.4 Cart page (`/cart`)
Two columns desktop (items 60% / summary card 40% sticky), stacked
mobile. Summary card: surface ground, radius-l, subtotal, shipping
estimate, discount code field (collapsed link → input), total 21px/600,
Check Out large pill, payment marks caption row. Line items mirror
drawer + "Save for later" ghost action. Cross-sell row below, max 4.

### 5.5 Checkout
Theme styles checkout shell only where Storvia allows: same tokens,
single column max 640px, steps as quiet captions (Information ·
Shipping · Payment), fields per §4.3, order summary collapsible on
mobile. No header nav, no footer columns — logo + legal line only.
Express pay buttons keep provider branding; theme adds radius-pill
container spacing only.

### 5.6 Search results
Query as H1 ("Results for “…”"), count caption, same toolbar/grid
as collection. Zero results: suggestions + popular searches chips +
bestsellers row. Product / Page / Article tabs only if seller has
non-product content.

### 5.7 Account (login, register, orders, addresses)
Centred card max 480px on surface ground page: H1 32px, fields,
primary block pill, secondary links below. Orders list: hairline
rows, order number mono, status caption pill (surface ground, dot
colour by state), "View" link. Order detail mirrors cart summary.
Address book: card grid + add/edit form. No sidebar dashboard chrome;
simple top tab row (Orders · Addresses · Details · Sign out).

### 5.8 Blog / Article
Index: featured article full-width tile, then 3/2/1 card grid
(image radius-l, eyebrow date/category, H3, 2-line excerpt, "Read
more ›"). Article: centred prose 68ch, H1, byline caption, hero
media radius-xl, body 19px/1.6 for reading, pull-quotes 28px/600,
share row (text links), prev/next hairline nav, related products
row optional. Tables/code in articles use hairline/mono tokens.

### 5.9 Static pages (About, Contact, FAQ, Policy, 404)
Prose template: H1, 68ch body, accordions for FAQ, contact form
(name/email/message + pill) with store details card beside it.
404: large "404" display, one line, search field, "Continue
shopping" pill, bestsellers row. Policy pages: caption "Last
updated" + anchored mini-TOC on desktop.

## 6. Section Library (theme editor)

Each section: settings below + universal `padding_top/bottom`
(0/32/64/96/128), `ground: white | surface | dark`, `hide_on_mobile`.
Max 12 sections per template; editor warns past 8 ("Minimal works
best with fewer, larger sections").

| Section | Key settings | Limits |
|---|---|---|
| Hero | eyebrow, headline, subhead, 2 CTAs, image/video, align centre/left, ground | headline ≤90 chars |
| Featured collection | collection, count 4–12, layout row/grid | — |
| Feature tiles | 2 tiles: eyebrow, title, text, link, image | exactly 2 (1 = full width) |
| Split story | image side, eyebrow, title, body, CTA | body ≤600 chars |
| Product grid | collection or manual picks, count 4/8/12 | — |
| Reviews | 3–6 quotes, stars, name, source | quote ≤220 chars |
| Newsletter | title, line, button label, success text | email only |
| Logo/press row | 4–8 monochrome logos | greyscale enforced by CSS filter |
| FAQ accordion | 3–10 Q/A | — |
| Rich text | eyebrow, title, body, CTA, align | 68ch enforced |
| Media band | image/video, caption, optional overlay title | 21:9 desktop, 4:5 mobile crop |
| Comparison table | rows × 2–4 products | PDP + home |
| Countdown | — | **Not included.** Urgency timers break the theme's calm; sale end dates go in announcement bar text. |
| Popup / spin-wheel | — | **Not included.** |

## 7. Responsive Rules

| Breakpoint | Behaviour |
|---|---|
| ≥1280px | Grid 4, content 1280, hero display 64px |
| 1024–1279 | Grid 4 (gutter 40), PDP two-col |
| 768–1023 | Grid 3, PDP two-col narrow (gallery 50%), footer 3 col |
| <768 | Grid 2, single column, full-screen menus, sticky buy bar, footer accordions |
| <380 | Grid 2 with 12px gaps, card padding 16px, display 36px |

Images: `srcset` 400/800/1200/1600w, AVIF/WebP with JPEG fallback,
`loading=lazy` below fold, hero `fetchpriority=high`. Aspect ratios
locked per slot (card 1:1, tile 4:3, hero 16:9→4:5 mobile, media
band 21:9→4:5) to keep CLS = 0.

## 8. Accessibility (non-negotiable)

- Contrast: body text ≥7:1 (`#1d1d1f` on white ≈ 16:1), secondary
  `#6e6e73` on white ≈ 5.1:1 (AA), captions never below AA for their
  size; `--mn-text-3` only for ≥18px or disabled states.
- Focus visible everywhere (§4.1 ring), logical tab order, skip-to-
  content link, landmarks (`header/nav/main/footer`), one `h1` per page.
- Touch targets ≥44px; variant tiles ≥48px; spacing between targets ≥8px.
- All imagery alt text from product/section settings; decorative
  media `alt=""`. Colour never the only signal (badges are text,
  errors have icons + text, selected swatch has ring + label update).
- Reduced motion (§2.5), 200% zoom without horizontal scroll,
  `prefers-contrast: more` → hairlines darken to `--mn-text-2`,
  header blur replaced with solid ground.

## 9. Performance Budget

- CSS ≤ 35 KB gzipped, JS ≤ 45 KB gzipped (drawer, gallery, filters,
  variant picker, reveal). No jQuery, no icon font (inline SVG,
  stroke 1.5, 20px grid), no webfonts.
- LCP element = hero media or H1; target LCP < 2.0s on mid Android /
  4G, CLS < 0.02, INP < 200ms. Reveal animations use
  `transform/opacity` only and `IntersectionObserver`, unobserved
  after firing.
- Third-party apps inject below fold or in drawer only; theme reserves
  no space for popups.

## 10. Seller Settings (theme-level)

```jsonc
{
  "color_mode": "light",          // light | dark | auto
  "accent": "#0066cc",            // preset or custom hex
  "logo_height": 28,              // 20–36
  "header_sticky": true,
  "announcement_enabled": false,
  "announcement_text": "",
  "card_image_fit": "contain",    // contain | cover
  "card_quick_add": true,
  "show_ratings_on_cards": false, // locked false in Minimal
  "cart_type": "drawer",          // drawer | page
  "free_shipping_threshold": null,
  "footer_columns": 4,
  "currency_selector": true,
  "language_selector": false
}
```

Deliberately absent settings (guardrails): custom fonts, background
patterns/gradients, button radius slider, shadow intensity, animation
style picker, popup builder. Sellers who need those should pick a
different Storvia theme — Minimal's value is the constraint.

## 11. Reference CSS (core, scoped)

Drop-in starting point for implementation. All selectors scoped under
`.theme-minimal` so it cannot leak into other Storvia themes or the
seller admin.

```css
.theme-minimal{
  --mn-bg:#fff; --mn-surface:#f5f5f7; --mn-surface-2:#e8e8ed;
  --mn-text:#1d1d1f; --mn-text-2:#6e6e73; --mn-text-3:#86868b;
  --mn-hairline:#d2d2d7; --mn-accent:#0066cc; --mn-accent-hover:#0077ed;
  --mn-on-accent:#fff; --mn-focus:#0071e3; --mn-danger:#d70015;
  --mn-header-bg:rgb(251 251 253/.82);
  --mn-font:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,
            "Helvetica Neue",Arial,sans-serif;
  --mn-ease:cubic-bezier(.28,.11,.32,1);
  background:var(--mn-bg); color:var(--mn-text);
  font:400 17px/1.47 var(--mn-font); letter-spacing:-.01em;
  -webkit-font-smoothing:antialiased; text-rendering:optimizeLegibility;
}
.theme-minimal[data-mode="dark"]{
  --mn-bg:#000; --mn-surface:#161617; --mn-surface-2:#1d1d1f;
  --mn-text:#f5f5f7; --mn-text-2:#a1a1a6; --mn-hairline:#424245;
  --mn-accent:#2997ff; --mn-accent-hover:#53a9ff;
  --mn-header-bg:rgb(22 22 23/.82);
}
@media (prefers-color-scheme:dark){
  .theme-minimal[data-mode="auto"]{
    --mn-bg:#000; --mn-surface:#161617; --mn-surface-2:#1d1d1f;
    --mn-text:#f5f5f7; --mn-text-2:#a1a1a6; --mn-hairline:#424245;
    --mn-accent:#2997ff; --mn-accent-hover:#53a9ff;
    --mn-header-bg:rgb(22 22 23/.82);
  }
}

.theme-minimal *, .theme-minimal *::before, .theme-minimal *::after
  { box-sizing:border-box; }
.theme-minimal h1,.theme-minimal h2,.theme-minimal h3
  { font-weight:600; margin:0; text-wrap:balance; }
.theme-minimal .mn-display{font-size:clamp(40px,6vw,64px);line-height:1.05;letter-spacing:-.02em}
.theme-minimal .mn-h1{font-size:clamp(32px,4.5vw,48px);line-height:1.08;letter-spacing:-.018em}
.theme-minimal .mn-h2{font-size:clamp(28px,3.5vw,40px);line-height:1.1;letter-spacing:-.015em}
.theme-minimal .mn-eyebrow{font-size:12px;font-weight:600;letter-spacing:.06em;
  text-transform:uppercase;color:var(--mn-text-2)}
.theme-minimal .mn-sub{font-size:19px;color:var(--mn-text-2);max-width:56ch}
.theme-minimal .mn-caption{font-size:12px;color:var(--mn-text-2)}
.theme-minimal a{color:var(--mn-accent);text-decoration:none}
.theme-minimal a:hover{text-decoration:underline}
.theme-minimal .mn-chevron::after{content:" ›";display:inline-block;
  transition:transform 160ms var(--mn-ease)}
.theme-minimal .mn-chevron:hover::after{transform:translateX(2px)}

.theme-minimal .mn-wrap{max-width:1280px;margin-inline:auto;padding-inline:22px}
@media(min-width:768px){.theme-minimal .mn-wrap{padding-inline:40px}}
.theme-minimal .mn-section{padding-block:clamp(64px,10vw,128px)}
.theme-minimal .mn-section--surface{background:var(--mn-surface)}
.theme-minimal .mn-section--dark{background:#000;color:#f5f5f7}
.theme-minimal .mn-centre{text-align:center}
.theme-minimal .mn-centre .mn-sub{margin-inline:auto}

.theme-minimal .mn-header{position:sticky;top:0;z-index:50;height:48px;
  background:var(--mn-header-bg);backdrop-filter:saturate(180%) blur(20px);
  -webkit-backdrop-filter:saturate(180%) blur(20px)}
.theme-minimal .mn-header.is-scrolled{box-shadow:0 1px 0 var(--mn-hairline)}
.theme-minimal .mn-nav{display:flex;gap:32px;align-items:center;height:48px}
.theme-minimal .mn-nav a{color:var(--mn-text);font-size:14px;opacity:.92}
.theme-minimal .mn-nav a:hover{opacity:1;text-decoration:none}
@media(max-width:767px){.theme-minimal .mn-header{height:52px}
  .theme-minimal .mn-nav .mn-nav-links{display:none}}

.theme-minimal .mn-btn{display:inline-flex;align-items:center;justify-content:center;
  gap:8px;padding:12px 24px;border-radius:980px;border:0;cursor:pointer;
  background:var(--mn-accent);color:var(--mn-on-accent);
  font:600 15px/1 var(--mn-font);
  transition:background 160ms var(--mn-ease),transform 160ms var(--mn-ease)}
.theme-minimal .mn-btn:hover{background:var(--mn-accent-hover);text-decoration:none}
.theme-minimal .mn-btn:active{transform:scale(.98)}
.theme-minimal .mn-btn:focus-visible{outline:3px solid var(--mn-focus);outline-offset:2px}
.theme-minimal .mn-btn[disabled]{background:var(--mn-surface-2);
  color:var(--mn-text-3);cursor:not-allowed;transform:none}
.theme-minimal .mn-btn--secondary{background:transparent;color:var(--mn-accent);
  box-shadow:inset 0 0 0 1px var(--mn-accent)}
.theme-minimal .mn-btn--secondary:hover{background:var(--mn-accent);color:var(--mn-on-accent)}
.theme-minimal .mn-btn--large{padding:16px 32px;font-size:17px}
.theme-minimal .mn-btn--block{width:100%}

.theme-minimal .mn-grid{display:grid;gap:24px;grid-template-columns:repeat(4,1fr)}
@media(max-width:1023px){.theme-minimal .mn-grid{grid-template-columns:repeat(3,1fr)}}
@media(max-width:767px){.theme-minimal .mn-grid{grid-template-columns:repeat(2,1fr);gap:16px}}
@media(max-width:379px){.theme-minimal .mn-grid{gap:12px}}

.theme-minimal .mn-card{background:var(--mn-surface);border-radius:18px;
  padding:24px;display:flex;flex-direction:column;gap:6px;
  transition:box-shadow 320ms var(--mn-ease)}
.theme-minimal .mn-card img{aspect-ratio:1;object-fit:contain;width:100%;
  transition:transform 480ms var(--mn-ease)}
@media(hover:hover){
  .theme-minimal .mn-card:hover{box-shadow:0 4px 24px rgb(0 0 0/.08)}
  .theme-minimal .mn-card:hover img{transform:scale(1.02)}
}
.theme-minimal .mn-card .mn-badge{font-size:12px;font-weight:600;color:#b25000}
.theme-minimal .mn-card .mn-name{font-size:17px;font-weight:600;color:var(--mn-text)}
.theme-minimal .mn-card .mn-desc{font-size:14px;color:var(--mn-text-2);
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.theme-minimal .mn-price{font-weight:600}
.theme-minimal .mn-compare{color:var(--mn-text-2);text-decoration:line-through;
  font-weight:400;margin-left:8px}
.theme-minimal .mn-dots{display:flex;gap:6px}
.theme-minimal .mn-dots i{width:12px;height:12px;border-radius:50%;
  box-shadow:inset 0 0 0 1px var(--mn-hairline)}

.theme-minimal .mn-field{position:relative}
.theme-minimal .mn-input{width:100%;padding:14px 16px;font:400 17px/1.3 var(--mn-font);
  color:var(--mn-text);background:var(--mn-bg);
  border:1px solid var(--mn-hairline);border-radius:8px;appearance:none}
.theme-minimal .mn-input:focus{outline:0;border-color:var(--mn-focus);
  box-shadow:0 0 0 3px rgb(0 113 227/.25)}
.theme-minimal .mn-input[aria-invalid="true"]{border-color:var(--mn-danger)}
.theme-minimal .mn-error{font-size:12px;color:var(--mn-danger);margin-top:6px}

.theme-minimal .mn-swatch{width:36px;height:36px;border-radius:50%;cursor:pointer;
  box-shadow:inset 0 0 0 1px var(--mn-hairline);border:0;padding:0}
.theme-minimal .mn-swatch[aria-checked="true"]{box-shadow:0 0 0 2px var(--mn-bg),
  0 0 0 4px var(--mn-accent)}
.theme-minimal .mn-tile{min-width:48px;min-height:48px;padding:10px 16px;
  border-radius:12px;border:1px solid var(--mn-hairline);background:var(--mn-bg);
  font:400 15px var(--mn-font);color:var(--mn-text);cursor:pointer}
.theme-minimal .mn-tile[aria-checked="true"]{border-color:var(--mn-accent);
  box-shadow:inset 0 0 0 1px var(--mn-accent)}
.theme-minimal .mn-tile[disabled]{opacity:.4;text-decoration:line-through;cursor:not-allowed}

.theme-minimal .mn-accordion{border-top:1px solid var(--mn-hairline)}
.theme-minimal .mn-accordion summary{list-style:none;cursor:pointer;
  padding:20px 0;font-size:17px;font-weight:600;
  display:flex;justify-content:space-between;align-items:center}
.theme-minimal .mn-accordion summary::-webkit-details-marker{display:none}
.theme-minimal .mn-accordion .mn-acc-body{padding:0 0 20px;
  font-size:15px;color:var(--mn-text-2)}

.theme-minimal .mn-footer{background:var(--mn-surface);color:var(--mn-text-2);
  font-size:12px;padding-block:48px 24px}
.theme-minimal .mn-footer a{color:var(--mn-text-2)}
.theme-minimal .mn-footer h4{font-size:12px;font-weight:600;color:var(--mn-text);margin:0 0 10px}
.theme-minimal .mn-hairline{border:0;border-top:1px solid var(--mn-hairline);margin:24px 0}

.theme-minimal .mn-reveal{opacity:0;transform:translateY(16px);
  transition:opacity 640ms var(--mn-ease),transform 640ms var(--mn-ease)}
.theme-minimal .mn-reveal.is-in{opacity:1;transform:none}
@media (prefers-reduced-motion:reduce){
  .theme-minimal *, .theme-minimal *::before, .theme-minimal *::after{
    animation:none!important;transition:opacity 120ms linear!important}
  .theme-minimal .mn-reveal{transform:none}
  .theme-minimal .mn-btn:active{transform:none}
}
@media (prefers-contrast:more){
  .theme-minimal{--mn-hairline:#6e6e73;--mn-header-bg:var(--mn-bg)}
}
```

## 12. Demo Content Guidance (theme preview store)

Original placeholder copy only — no borrowed slogans. Example hero:
eyebrow "New", headline "Quietly capable.", subhead "Everyday
essentials, refined down to what matters.", CTAs "Shop now" /
"Learn more ›". Demo catalogue: 8 products, neutral names
("Wireless Earbuds", "Ceramic Pour-Over Set"), product shots on
`#f5f5f7`, 3 colour variants each, prices with one compare-at example,
one sold-out example, one "New" badge example — so every card state
is visible in preview. Featured image for theme picker = home hero
screenshot at 1280×800, light mode.

## 13. QA Checklist (before marking theme live)

- [ ] All templates §5.1–5.9 render with demo + empty data (no
      products, no blog, no reviews, sold-out-only collection).
- [ ] 360 / 390 / 412 / 768 / 1024 / 1280 widths: no horizontal
      scroll, header/nav/cart usable, sticky buy bar not covering footer.
- [ ] Dark + auto modes: cards, drawer, menus, inputs, focus rings.
- [ ] Keyboard-only: nav dropdowns, filters, variant pickers, drawer,
      search overlay, accordions; visible focus at every step.
- [ ] Screen reader pass: variant change, cart add, filter count,
      form errors announced.
- [ ] Reduced motion + 200% zoom + forced-colours sanity.
- [ ] Accent presets + one custom low-contrast hex (warning shows).
- [ ] RTL: layout mirrors, chevrons flip, drawer opens from left.
- [ ] Performance budget §9 measured on demo store.
- [ ] No copied assets/copy/fonts; all demo imagery licensed or generated.

## 14. Out of Scope for This Spec

Implementation code, shared Storvia files, build, and push are
handled by the integrating agent. This file is the complete design
contract for Theme 04 — Minimal: tokens, chrome, components, every
page template, section library, responsive/accessibility/performance
rules, seller settings with guardrails, and scoped reference CSS.
