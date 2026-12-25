# 06 — Elegant (redo): Editorial Fashion

**Scope:** spec + drop-in CSS only. No shared files edited, no build, no push.
**Target:** existing preset key `elegant` (`.sv-storefront.theme-elegant`), full storefront —
home, shop/collections, product, cart, checkout, account, search, blog, wishlist, policies.
**Direction:** Zara-*inspired* editorial fashion — image-led, quiet, lots of air, tiny
uppercase labels under very large serif display type. Original execution: no Zara name,
logo, wordmark, campaign imagery, copy, or trade dress is reused.

## 1. What changes vs current Elegant

| Current | Redo |
|---|---|
| Ivory + antique-gold gradient buttons | Warm bone + ink black; bronze used only as a hairline/label tint |
| Arch-shaped hero/categories (`border-radius:220px…`) | Square corners everywhere, radius `0` |
| Centered serif masthead, soft cards | Left-aligned editorial masthead, no cards at all — image, then caption |
| Serif everywhere | Serif only for display; small grotesque sans for all UI/labels/prices |
| Contained rounded hero | Full-bleed hero + banner, type over image, bottom-left |
| Even 4-up grids | Staggered/asymmetric grids (offset columns), generous row gaps |

**Differentiation from `minimal`:** Minimal = pure white, sans-only, strict even grid.
Elegant = warm bone ground, Didone-style serif display at poster size, italic serif
accents, staggered columns, full-bleed imagery. If a screenshot could be either theme,
it is wrong.

## 2. Design tokens

| Token | Value | Use |
|---|---|---|
| `--e-bone` | `#f4f1ec` | page background |
| `--e-paper` | `#fbfaf7` | surface / inputs |
| `--e-ink` | `#141210` | text, primary, buttons, footer |
| `--e-soft` | `#5c564d` | muted text (≥7:1 on bone) |
| `--e-line` | `#d8d2c7` | hairlines |
| `--e-bronze` | `#8a6d3b` | kicker, sale price, stars — never a fill, never a gradient |
| radius | `0` everywhere | buttons, inputs, images, pills, cards |
| shadow | none | separation is whitespace + hairlines only |
| container | `1440px`, padding `clamp(20px,4vw,64px)` | wider than platform default |
| section gap | `clamp(80px,11vw,160px)` | home rhythm |
| motion | `700–1000ms cubic-bezier(.22,1,.36,1)`, opacity/translate only | slow, no bounce, no zoom-loop |

### Typography

- **Display:** Cormorant Garamond 400/500 + italic (Didone-adjacent, free). Fallback
  `'Playfair Display', Georgia, serif` (already in `FONT_OPTIONS`).
- **UI/body:** Inter 400/500/600 (already available).
- Hero H1 `clamp(56px,9vw,132px)`, weight 500, `line-height:.94`, uppercase,
  `letter-spacing:.01em`. Section H2 `clamp(36px,4.6vw,64px)` weight 500.
- Labels/nav/buttons/prices: `11–12px`, uppercase, `letter-spacing:.18–.24em`, weight 500.
- Body prose: `15–16px/1.65`, max `62ch`. Product names `12px` uppercase tracked —
  caption style, never bold display.
- Italic serif is the only "decoration": kickers, quotes, one accent word in headings
  where markup allows.

### Preset replacement (`lib/themes.ts`, integrator applies)

```ts
{key:'elegant',name:'Elegant',desc:'Editorial fashion: bone ground, ink serif display, full-bleed imagery, staggered grids, hairlines, square corners.',theme:{preset:'elegant',primary:'#141210',accent:'#141210',buttonText:'#fbfaf7',background:'#f4f1ec',surface:'#fbfaf7',text:'#141210',muted:'#5c564d',font:'Inter, system-ui, sans-serif',headingFont:"'Cormorant Garamond', Georgia, serif",headingWeight:500,headingSize:56,bodySize:15,headerStyle:'classic',cardStyle:'flat',radius:0,heroImage:'/themes/elegant.webp'}},
```

Integrator notes:

- `headingWeight:500` is outside the current allow-list `[400,600,700,800,900]` in
  `sanitizeColorsFonts` — add `500`, or ship `400` (Cormorant 400 at poster size is
  fine; do **not** use 600+, it turns bridal).
- Add to `FONT_OPTIONS` in `lib/theme-editor.ts`:
  `{label:'Cormorant Garamond',value:"'Cormorant Garamond', Georgia, serif",google:'Cormorant+Garamond:ital,wght@0,400;0,500;1,400;1,500',kind:'serif'}`
  and widen Inter to `Inter:wght@400;500;600`.
- `accent` is ink on purpose: prices/buttons must not turn bronze/gold. Bronze lives
  only in the scoped CSS below.
- Regenerate `/themes/elegant.webp` from the **new homepage itself** (featured image =
  theme homepage), and replace the demo catalogue with fashion items shot/illustrated
  on bone seamless: tailored coat, slip dress, wide trouser, loafers, knit, tote —
  generic names ("Wool Coat", "Satin Slip Dress"), no brand references.

## 3. Page specs

### Header / announcement / footer
- Announcement: ink strip, bone `11px` uppercase tracked text, no icons, no marquee.
- Header: bone, hairline bottom, sticky. Logo left — store name in serif, uppercase,
  `letter-spacing:.28em`, `20px`; logo image if present: square, `36px`, no radius.
  Nav center-left, `11px` uppercase tracked, hover = underline `text-underline-offset:6px`
  (no colour change). Search/account/wishlist/cart as text labels where possible,
  cart count in parentheses `(2)`, never a coloured badge. Mobile menu: full-width
  bone panel, hairline-separated uppercase rows, `56px` touch rows.
- Footer: ink ground, bone text. Top: store name in serif at `clamp(40px,6vw,84px)`
  uppercase; columns of `11px` uppercase links; newsletter row with underline input;
  bottom hairline + `11px` legal row. No social icon circles — text links.

### Home
1. **Hero** — full-bleed (negative-margin breakout), `92svh`, image right-weighted, copy bottom-left:
   italic serif kicker ("New Season"), poster H1, one-line sub (`15px`, ≤38ch),
   CTA row: solid bone button + underlined text link (no ghost pill). Shade is a
   bottom-left ink gradient only; no glass panel, no arch, no Ken-Burns loop
   (one slow `1.04→1` settle on load is enough).
2. **Ticker** — replaces marquee feel: hairline top/bottom, `11px` uppercase,
   `48s` linear, bronze `—` separators, pause on hover.
3. **Categories** — section head: hairline top, serif H2 left, `View all →` tiny
   uppercase right. 4 tiles `3/4`, square, label as plain bone text bottom-left over
   a soft ink scrim (no pill). Columns 2 and 4 offset `margin-top:56px` on desktop.
4. **Product grid** — 4-up, `gap:64px 28px`. Card = image `3/4` on bone, caption
   below: name `12px` uppercase, price `12px` ink, compare-at struck in muted,
   sale price bronze. No border, no shadow, no lift; hover = image `scale(1.03)`
   slow + name underline. Wishlist heart top-right, ink, no circle background.
   Quick-view appears as a full-width ink bar sliding over image bottom on hover
   (desktop only; never cover the caption).
5. **Editorial banner** — full-bleed `78svh`, copy left third, serif H2 poster size,
   single bone button. Alternate image side per banner instance.
6. **Quotes** — 3-up, no cards: bronze stars `12px`, italic serif quote `22px/1.4`,
   name `11px` uppercase muted, hairline above each.
7. **Newsletter** — hairline top, left-aligned serif H2, underline-only email input
   + ink square button on one row; `12px` muted privacy line. No tinted panel.

### Shop / collections / search
- Page title serif poster size, breadcrumb `11px` uppercase muted.
- Filter rail (desktop): hairline-separated groups, `11px` uppercase group titles,
  square checkboxes, price inputs square hairline. Sort = text select, square.
- Grid same as home product grid; `2-up` mobile with `36px` row gap. Pagination:
  numbered text links, current = underlined; or "Load more" ink outline button.
- Empty state: italic serif line + underlined "Continue shopping" link. No illustration.

### Product page
- Gallery left `58%`: main image `3/4` square, thumbnails as a vertical hairline
  column (desktop) / swipe row (mobile); zoom on hover desktop only.
- Buy column right, sticky: breadcrumb, name serif `clamp(32px,3.4vw,48px)`,
  price `14px` tracked, short description `15px`, variant selectors as square
  hairline chips (selected = ink fill, bone text; sold-out = struck muted),
  quantity stepper hairline square, Add to bag = full-width ink button `56px`,
  Buy now = bone outline button. Accordions (Details / Shipping / Returns) with
  hairline separators, `11px` uppercase titles. Trust rows as `12px` text, no badges.
- Related products: home grid rules, hairline section head.

### Cart / checkout / account / auth
- Cart drawer + page: bone/paper, hairline rows, `3/4` thumbs `72px`, name `12px`
  uppercase, qty stepper square, remove = underlined text. Subtotal row hairline
  top, checkout = full-width ink button. Free-shipping meter: `2px` ink line, no colour.
- Checkout: single column max `640px` (summary right on desktop), square hairline
  inputs on paper, `11px` uppercase labels above fields, focus = `1px` ink border +
  `2px` offset outline. Order summary flat, hairlines only. Payment options as
  hairline radio rows. Primary button ink, full width, `56px`.
- Account/auth/orders/wishlist/blog/policies: same flat system — serif page title,
  hairline tables/lists, square inputs/buttons, prose `16px/1.7` max `68ch`,
  blog cards image `4/3` + caption (date `11px` uppercase muted, title serif `24px`).

### States & accessibility
- Focus-visible: `2px solid ink; outline-offset:3px` on everything interactive.
- Touch targets ≥`44px` even though type is small (padding, not font size).
- Contrast: ink on bone ≈ 15:1; muted `#5c564d` on bone ≈ 6.5:1; bronze only for
  large/label text, never body copy. Bone text on hero only over the ink scrim.
- `prefers-reduced-motion`: kill ticker, reveals, image scale.
- RTL: logical properties (`margin-inline`, `text-align:start`); ticker direction
  flips with `dir`; staggered offsets stay vertical so RTL is unaffected.
- Images: hero `2400×1600`, banner `2400×1350`, category/product `1200×1600` (`3/4`),
  `object-fit:cover`, bone placeholder background so loading never flashes white.

## 4. Drop-in CSS

Replace the old Elegant rules in `app/s/[storeSlug]/full-themes.css` (the arch/gold
block `.theme-elegant .ft-hero…` and the later "elegant hero" section) with this.
Everything is scoped `.sv-storefront.theme-elegant`; no other theme is touched.

```css
/* ===== Elegant — editorial fashion (redo 06) ===== */
.sv-storefront.theme-elegant{
  --e-bone:#f4f1ec;--e-paper:#fbfaf7;--e-ink:#141210;--e-soft:#5c564d;
  --e-line:#d8d2c7;--e-bronze:#8a6d3b;
  --e-serif:'Cormorant Garamond','Playfair Display',Georgia,serif;
  --e-sans:'Inter','Helvetica Neue',system-ui,sans-serif;
  --e-ease:cubic-bezier(.22,1,.36,1);
  background:var(--e-bone);color:var(--e-ink);font-family:var(--e-sans);
  overflow-x:clip;-webkit-font-smoothing:antialiased;
}
.sv-storefront.theme-elegant ::selection{background:var(--e-ink);color:var(--e-bone)}
.sv-storefront.theme-elegant :focus-visible{outline:2px solid var(--e-ink);outline-offset:3px}
.sv-storefront.theme-elegant .container{max-width:1440px;padding-inline:clamp(20px,4vw,64px)}
.sv-storefront.theme-elegant h1,.sv-storefront.theme-elegant h2,
.sv-storefront.theme-elegant h3{font-family:var(--e-serif);font-weight:500;letter-spacing:.01em}
.sv-storefront.theme-elegant .muted{color:var(--e-soft)}
.sv-storefront.theme-elegant img{background:var(--e-bone)}

/* Header / nav / footer */
.sv-storefront.theme-elegant .header{background:color-mix(in srgb,var(--e-bone) 94%,transparent);
  backdrop-filter:blur(8px);border-bottom:1px solid var(--e-line)}
.sv-storefront.theme-elegant .header-in{min-height:72px}
.sv-storefront.theme-elegant .logo{font-family:var(--e-serif);font-size:21px;font-weight:500;
  text-transform:uppercase;letter-spacing:.28em;color:var(--e-ink)}
.sv-storefront.theme-elegant .logo img{width:36px;height:36px;border-radius:0;object-fit:cover}
.sv-storefront.theme-elegant .nav{gap:34px}
.sv-storefront.theme-elegant .nav a{font-size:11px;font-weight:500;text-transform:uppercase;
  letter-spacing:.2em;color:var(--e-ink);text-decoration:none;padding-block:10px}
.sv-storefront.theme-elegant .nav a:hover{text-decoration:underline;text-underline-offset:6px}
.sv-storefront.theme-elegant .sv-mobile-menu{background:var(--e-bone);border-bottom:1px solid var(--e-line)}
.sv-storefront.theme-elegant .sv-mobile-menu a{display:flex;align-items:center;min-height:56px;
  font-size:12px;text-transform:uppercase;letter-spacing:.2em;color:var(--e-ink);
  border-top:1px solid var(--e-line);text-decoration:none}
.sv-storefront.theme-elegant .footer{background:var(--e-ink);color:#cfc9bd;
  padding:clamp(64px,8vw,110px) 0 36px;margin-top:0}
.sv-storefront.theme-elegant .footer a{color:#cfc9bd;font-size:11px;text-transform:uppercase;
  letter-spacing:.18em;text-decoration:none;line-height:2.2}
.sv-storefront.theme-elegant .footer a:hover{color:#fff;text-decoration:underline;text-underline-offset:5px}

/* Buttons / inputs / cards / pills — square, flat, hairline */
.sv-storefront.theme-elegant .btn,.sv-storefront.theme-elegant .ft-btn{
  border-radius:0;background:var(--e-ink);color:var(--e-paper);border:1px solid var(--e-ink);
  padding:16px 36px;min-height:52px;font-size:11px;font-weight:500;
  text-transform:uppercase;letter-spacing:.24em;box-shadow:none;
  transition:background .35s var(--e-ease),color .35s var(--e-ease)}
.sv-storefront.theme-elegant .btn:hover,.sv-storefront.theme-elegant .ft-btn:hover{
  background:transparent;color:var(--e-ink);transform:none;box-shadow:none}
.sv-storefront.theme-elegant .btn.secondary{background:transparent;color:var(--e-ink);border-color:var(--e-ink)}
.sv-storefront.theme-elegant .btn.secondary:hover{background:var(--e-ink);color:var(--e-paper)}
.sv-storefront.theme-elegant .btn.small{padding:11px 22px;min-height:44px}
.sv-storefront.theme-elegant .btn:disabled{opacity:.35}
.sv-storefront.theme-elegant .input,.sv-storefront.theme-elegant select.input,
.sv-storefront.theme-elegant textarea.input{border-radius:0}
.sv-storefront.theme-elegant .input{background:var(--e-paper);border:1px solid var(--e-line);
  color:var(--e-ink);padding:14px 16px;font-size:14px;min-height:52px}
.sv-storefront.theme-elegant .input:focus{outline:2px solid var(--e-ink);outline-offset:2px;border-color:var(--e-ink)}
.sv-storefront.theme-elegant .card{background:var(--e-paper);border:1px solid var(--e-line);
  border-radius:0;box-shadow:none;padding:clamp(20px,3vw,36px)}
.sv-storefront.theme-elegant .pill{background:transparent;color:var(--e-soft);
  border:1px solid var(--e-line);border-radius:0;font-size:10px;font-weight:500;
  text-transform:uppercase;letter-spacing:.16em;padding:4px 10px}

/* Home rhythm */
.sv-storefront.theme-elegant .ft-home{gap:clamp(80px,11vw,160px);padding-bottom:clamp(80px,11vw,160px)}
.sv-storefront.theme-elegant .ft-reveal{animation-duration:1s;animation-timing-function:var(--e-ease)}

/* Hero — full-bleed editorial */
.sv-storefront.theme-elegant .ft-hero{margin-inline:calc(50% - 50vw);
  min-height:92svh;border-radius:0;align-items:flex-end}
.sv-storefront.theme-elegant .ft-hero-img{animation:e-settle 1.6s var(--e-ease) both}
@keyframes e-settle{from{transform:scale(1.05)}to{transform:scale(1)}}
.sv-storefront.theme-elegant .ft-hero-shade{background:
  linear-gradient(8deg,rgba(20,18,16,.72) 0%,rgba(20,18,16,.28) 42%,transparent 68%)}
.sv-storefront.theme-elegant .ft-hero-copy{padding:clamp(28px,5vw,72px);max-width:860px;color:var(--e-paper)}
.sv-storefront.theme-elegant .ft-kicker{font-family:var(--e-serif);font-style:italic;
  font-size:clamp(18px,2vw,24px);font-weight:500;text-transform:none;letter-spacing:.04em;
  color:#e8dfcf;margin:0 0 14px;opacity:1}
.sv-storefront.theme-elegant .ft-hero h1{font-size:clamp(56px,9vw,132px);line-height:.94;
  font-weight:500;text-transform:uppercase;margin:0 0 20px}
.sv-storefront.theme-elegant .ft-sub{font-size:15px;line-height:1.65;max-width:38ch;
  margin:0 0 36px;opacity:.92}
.sv-storefront.theme-elegant .ft-hero .ft-btn{background:var(--e-paper);color:var(--e-ink);border-color:var(--e-paper)}
.sv-storefront.theme-elegant .ft-hero .ft-btn:hover{background:transparent;color:var(--e-paper)}
.sv-storefront.theme-elegant .ft-hero .ft-btn-ghost{background:transparent;backdrop-filter:none;
  border-color:transparent;color:var(--e-paper);text-decoration:underline;text-underline-offset:8px;
  padding-inline:8px}
.sv-storefront.theme-elegant .ft-hero .ft-btn-ghost:hover{background:transparent;color:#e8dfcf}

/* Ticker */
.sv-storefront.theme-elegant .ft-marquee{border-block:1px solid var(--e-line);padding:16px 0;color:var(--e-ink)}
.sv-storefront.theme-elegant .ft-marquee-track{animation-duration:48s}
.sv-storefront.theme-elegant .ft-marquee-set{gap:56px;padding-right:56px;font-size:11px;
  font-weight:500;letter-spacing:.24em}
.sv-storefront.theme-elegant .ft-marquee-set i{margin-left:56px;color:var(--e-bronze)}

/* Section heads */
.sv-storefront.theme-elegant .ft-sec{gap:40px}
.sv-storefront.theme-elegant .ft-head{border-top:1px solid var(--e-line);padding-top:28px;align-items:baseline}
.sv-storefront.theme-elegant .ft-head h2{font-size:clamp(36px,4.6vw,64px);line-height:1.02;font-weight:500}
.sv-storefront.theme-elegant .ft-head a{font-size:11px;font-weight:500;text-transform:uppercase;
  letter-spacing:.22em;color:var(--e-ink);text-decoration:underline;text-underline-offset:6px;padding-block:10px}

/* Categories — staggered editorial tiles */
.sv-storefront.theme-elegant .ft-cats{gap:28px}
.sv-storefront.theme-elegant .ft-cat{border-radius:0;aspect-ratio:3/4;background:var(--e-bone)}
.sv-storefront.theme-elegant .ft-cat:nth-child(2n){margin-top:56px}
.sv-storefront.theme-elegant .ft-cat img{transition:transform 1s var(--e-ease)}
.sv-storefront.theme-elegant .ft-cat:hover img{transform:scale(1.04)}
.sv-storefront.theme-elegant .ft-cat::after{content:"";position:absolute;inset:auto 0 0;height:45%;
  background:linear-gradient(0deg,rgba(20,18,16,.55),transparent)}
.sv-storefront.theme-elegant .ft-cat span{left:20px;bottom:18px;z-index:1;background:none;
  backdrop-filter:none;color:var(--e-paper);border-radius:0;padding:0;
  font-family:var(--e-serif);font-size:26px;font-weight:500;letter-spacing:.02em}

/* Product grid — caption style, no cards */
.sv-storefront.theme-elegant .ft-grid{gap:64px 28px}
.sv-storefront.theme-elegant .product-card{background:transparent;border:0;border-radius:0;
  box-shadow:none;overflow:visible}
.sv-storefront.theme-elegant .product-card:hover{transform:none;box-shadow:none}
.sv-storefront.theme-elegant .product-card img{width:100%;height:auto;aspect-ratio:3/4;
  object-fit:cover;background:var(--e-bone);transition:transform 1s var(--e-ease)}
.sv-storefront.theme-elegant .product-card:hover img{transform:scale(1.03)}
.sv-storefront.theme-elegant .product-body{padding:16px 0 0}
.sv-storefront.theme-elegant .product-body b:first-child{font-size:12px;font-weight:500;
  text-transform:uppercase;letter-spacing:.14em;line-height:1.6}
.sv-storefront.theme-elegant .product-card:hover .product-body b:first-child{
  text-decoration:underline;text-underline-offset:5px}
.sv-storefront.theme-elegant .product-body .muted{font-size:12px;color:var(--e-soft)}
.sv-storefront.theme-elegant .product-body .row{font-size:12px;letter-spacing:.08em}
.sv-storefront.theme-elegant .product-body .row b{font-weight:500;color:var(--e-ink)!important}
.sv-storefront.theme-elegant .stars{color:var(--e-bronze);font-size:11px;letter-spacing:2px}

/* Editorial banner — full-bleed */
.sv-storefront.theme-elegant .ft-banner{margin-inline:calc(50% - 50vw);
  min-height:78svh;border-radius:0}
.sv-storefront.theme-elegant .ft-banner-img{transition:transform 1.4s var(--e-ease)}
.sv-storefront.theme-elegant .ft-banner:hover .ft-banner-img{transform:scale(1.03)}
.sv-storefront.theme-elegant .ft-banner::after{background:
  linear-gradient(90deg,rgba(20,18,16,.66),rgba(20,18,16,.15) 58%,transparent 78%)}
[dir="rtl"] .sv-storefront.theme-elegant .ft-banner::after{background:
  linear-gradient(-90deg,rgba(20,18,16,.66),rgba(20,18,16,.15) 58%,transparent 78%)}
.sv-storefront.theme-elegant .ft-banner-copy{padding:clamp(28px,5vw,72px);max-width:640px;color:var(--e-paper)}
.sv-storefront.theme-elegant .ft-banner-copy h2{font-size:clamp(42px,6vw,84px);line-height:.98;
  font-weight:500;text-transform:uppercase;margin:0 0 32px}
.sv-storefront.theme-elegant .ft-banner .ft-btn{background:var(--e-paper);color:var(--e-ink);border-color:var(--e-paper)}
.sv-storefront.theme-elegant .ft-banner .ft-btn:hover{background:transparent;color:var(--e-paper)}

/* Quotes — hairlines, italic serif, no cards */
.sv-storefront.theme-elegant .ft-quotes{gap:40px}
.sv-storefront.theme-elegant .ft-quote{background:transparent;border:0;border-top:1px solid var(--e-line);
  border-radius:0;padding:28px 0 0}
.sv-storefront.theme-elegant .ft-quote:hover{transform:none;box-shadow:none}
.sv-storefront.theme-elegant .ft-stars{color:var(--e-bronze);font-size:12px;letter-spacing:4px}
.sv-storefront.theme-elegant .ft-quote blockquote{font-family:var(--e-serif);font-style:italic;
  font-size:23px;font-weight:500;line-height:1.4;margin:0 0 18px}
.sv-storefront.theme-elegant .ft-quote figcaption{font-size:11px;font-weight:500;
  text-transform:uppercase;letter-spacing:.2em;color:var(--e-soft);opacity:1}

/* Newsletter — left-aligned, underline input */
.sv-storefront.theme-elegant .ft-news{background:transparent;border:0;border-top:1px solid var(--e-line);
  border-radius:0;text-align:start;padding:clamp(40px,6vw,72px) 0 0}
.sv-storefront.theme-elegant .ft-news h2{font-size:clamp(34px,4.4vw,58px);font-weight:500;margin:0 0 12px}
.sv-storefront.theme-elegant .ft-news-row{justify-content:flex-start;gap:0;margin-top:32px;
  border-bottom:1px solid var(--e-ink);max-width:560px}
.sv-storefront.theme-elegant .ft-news-row .input{border:0;background:transparent;
  padding-inline:0;font-size:15px;max-width:none}
.sv-storefront.theme-elegant .ft-news-row .input:focus{outline:none}
.sv-storefront.theme-elegant .ft-news-row:focus-within{outline:2px solid var(--e-ink);outline-offset:4px}
.sv-storefront.theme-elegant .ft-news-row .ft-btn{background:transparent;color:var(--e-ink);
  border:0;padding-inline:8px}
.sv-storefront.theme-elegant .ft-news-row .ft-btn:hover{text-decoration:underline;text-underline-offset:6px}

/* Inner pages: tables, prose, auth */
.sv-storefront.theme-elegant table{border-collapse:collapse;width:100%}
.sv-storefront.theme-elegant th{font-size:11px;font-weight:500;text-transform:uppercase;
  letter-spacing:.18em;color:var(--e-soft);text-align:start;padding:14px 12px;
  border-bottom:1px solid var(--e-ink)}
.sv-storefront.theme-elegant td{padding:16px 12px;border-bottom:1px solid var(--e-line);font-size:14px}
.sv-storefront.theme-elegant .auth-card{max-width:480px;margin-inline:auto}
.sv-storefront.theme-elegant a{color:inherit}

/* Mobile */
@media (max-width:860px){
  .sv-storefront.theme-elegant .ft-home{gap:72px;padding-bottom:72px}
  .sv-storefront.theme-elegant .ft-hero{min-height:84svh}
  .sv-storefront.theme-elegant .ft-hero h1{font-size:clamp(46px,14.5vw,72px)}
  .sv-storefront.theme-elegant .ft-banner{min-height:64svh}
  .sv-storefront.theme-elegant .ft-cats{gap:14px}
  .sv-storefront.theme-elegant .ft-cat:nth-child(2n){margin-top:28px}
  .sv-storefront.theme-elegant .ft-cat span{left:14px;bottom:12px;font-size:20px}
  .sv-storefront.theme-elegant .ft-grid{gap:44px 14px}
  .sv-storefront.theme-elegant .ft-head{flex-wrap:wrap;gap:8px}
  .sv-storefront.theme-elegant .ft-quotes{gap:8px}
  .sv-storefront.theme-elegant .ft-news-row{max-width:none}
}
@media (max-width:420px){
  .sv-storefront.theme-elegant .ft-cta{flex-direction:column;align-items:stretch}
  .sv-storefront.theme-elegant .ft-hero .ft-btn-ghost{text-align:center}
  .sv-storefront.theme-elegant .btn,.sv-storefront.theme-elegant .ft-btn{padding-inline:24px}
}
@media (hover:none){
  .sv-storefront.theme-elegant .product-card:hover img,
  .sv-storefront.theme-elegant .ft-cat:hover img{transform:none}
}
@media (prefers-reduced-motion:reduce){
  .sv-storefront.theme-elegant .ft-hero-img,.sv-storefront.theme-elegant .ft-marquee-track,
  .sv-storefront.theme-elegant .ft-reveal,.sv-storefront.theme-elegant .ft-cat,
  .sv-storefront.theme-elegant .ft-cell,.sv-storefront.theme-elegant .ft-quote{animation:none}
  .sv-storefront.theme-elegant .product-card img,.sv-storefront.theme-elegant .ft-cat img,
  .sv-storefront.theme-elegant .ft-banner-img{transition:none}
}
```

## 5. Anti-copy guardrails

- Inspiration is the *genre* (editorial fashion retail), not the brand: no Zara name,
  logo, condensed wordmark, campaign photos, model imagery, slogans, or layout
  traced 1:1. Serif display + bone ground + staggered grid deliberately diverge
  from Zara's sans-only white minimalism.
- Demo products/imagery must be original or properly licensed stock on bone
  seamless; generic garment names only.
- Sellers can recolour via theme editor; defaults above are the identity.

## 6. QA checklist (integrator)

- [ ] Old arch/gold Elegant rules removed; no `border-radius` > 0, no gradients,
      no shadows anywhere in theme (hero/banner scrims excepted).
- [ ] Home, shop, product, cart drawer + page, checkout, account, search, blog,
      wishlist, policies, 404 all render in theme; no violet platform defaults leak.
- [ ] 360 / 390 / 412px: hero type fits, full-bleed causes no horizontal scroll,
      stagger doesn't overlap ticker/next section, CTA column stacks, ≥44px targets.
- [ ] Desktop 1440: container caps, hero/banner truly edge-to-edge, columns offset.
- [ ] RTL locale: banner scrim flips, captions align start, ticker runs correctly.
- [ ] Reduced motion + keyboard-only pass; focus ring visible on bone and on hero.
- [ ] Featured image regenerated from new homepage; demo catalogue is fashion.
- [ ] Side-by-side vs Minimal: unmistakably different themes.
