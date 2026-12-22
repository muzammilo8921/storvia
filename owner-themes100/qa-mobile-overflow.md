# QA — Mobile overflow (owner + 6 full themes)

Scope: `/owner-login`, `/owner/*` (`components/owner-sidebar.tsx`), storefront
`/s/[storeSlug]` (`components/full-theme-home.tsx`, `app/s/[storeSlug]/full-themes.css`,
`app/s/[storeSlug]/layout.tsx`). Global guard already in `app/responsive.css:10`
(`html,body{overflow-x:clip}`) — treat as mask, not fix: it hides offenders and
clips bold-theme shadows; every item below must pass with it temporarily removed.

## Highest-risk bug: marquee inflates the grid column
`.ft-home{display:grid}` has one implicit `auto` column; `.ft-marquee-track`
is `width:max-content` + `white-space:nowrap`, so the column (and hero/cats/
grid) can size to marquee width instead of viewport. Same for `.ft-sec`.
Fix in `full-themes.css` (also protects seller custom sections after `ft-home`):
```css
.sv-storefront .ft-home,.sv-storefront .ft-sec{grid-template-columns:minmax(0,1fr)}
.sv-storefront .ft-home>*,.sv-storefront .ft-sec>*{min-width:0}
.sv-storefront .ft-marquee{max-width:100%} /* keep overflow:hidden on wrapper */
```

## Grid children: `1fr` is not enough
`.ft-grid`/`.ft-cats` (`repeat(4,1fr)` → `repeat(2,1fr)` ≤860px) and
`.ft-quotes`: grid items default `min-width:auto`, so one long product name,
price+compare-at row, or unbroken word in `components/product-card.tsx`
stretches its column and pushes the page sideways at 320–390px.
```css
.sv-storefront .ft-grid,.sv-storefront .ft-cats{grid-template-columns:repeat(4,minmax(0,1fr))}
.sv-storefront .ft-cell,.sv-storefront .ft-cat,.sv-storefront .ft-quote{min-width:0}
@media(max-width:860px){.sv-storefront .ft-grid,.sv-storefront .ft-cats{grid-template-columns:repeat(2,minmax(0,1fr))}}
.sv-storefront .product-card :is(h3,p,span){overflow-wrap:anywhere}
```
Verify product-card title/price rows use `flex-wrap:wrap` or ellipsis, never
`white-space:nowrap` without `overflow:hidden;text-overflow:ellipsis`.

## Text that sellers control (worst case, not demo data)
- `.ft-kicker` = raw `storeName`, `letter-spacing:.24em`: long name overflows
  hero. Add `overflow-wrap:anywhere` (letter-spacing counts after last glyph).
- `.ft-hero h1` clamp(36px,6vw,68px) is fine, but `layout.tsx` injects
  `.sv-storefront h1{font-size:${t.headingSize}px}` — `.ft-hero h1` wins on
  specificity today; re-check if selectors change, cap seller size ≤640px.
- `.ft-head` flex + `a{white-space:nowrap}` ("View all →"): long heading
  squeezes/overflows. `.ft-head h2{min-width:0;overflow-wrap:anywhere}`.
- `.ft-cat span` absolute pill: long collection title is clipped by card's
  `overflow:hidden`. Add `max-width:calc(100% - 20px);white-space:nowrap;
  overflow:hidden;text-overflow:ellipsis`.
- `.ft-cta`/`.ft-btn`: already `flex-wrap:wrap`; keep, test long CTA labels.

## Theme-specific
- bold: `box-shadow:10px 10px 0` on `.ft-hero/.ft-banner`, `7px` on quotes —
  shadow paints outside `.container` and gets cut by body clip on right edge.
  ≤640px: reduce to `5px 5px 0` or add `margin-right:10px` compensation.
- elegant arch radius (220px) + hero copy padding: check text not under curve
  at 320px. luxe/rose/minimal/fresh: no fixed widths found — re-grep after edits.
- Animations: reveal is `translateY` only (safe); hero/banner/cat image
  `scale()` sits inside `overflow:hidden` parents (safe). Any new parallax/
  stagger must move Y or scale inside a clipped parent — never `translateX`
  on a full-width section. Marquee track `translateX(-50%)` is inside
  `.ft-marquee{overflow:hidden}` (safe once grid column is `minmax(0,1fr)`).

## Newsletter + footer/header (layout.tsx chrome)
- `.ft-news-row .input{min-width:220px}` + button: at 320px viewport,
  container+section padding leaves ~232px — input barely fits, button wraps
  (ok) but `NewsletterSection`'s own row may differ. Force:
  `.ft-news-row .input{min-width:0;flex:1 1 200px}` and ≤480px stack full-width.
- Header nav / footer columns in `layout.tsx`: nav must `flex-wrap` or
  `overflow-x:auto` (scrollbar hidden) — never widen page; footer grid
  `repeat(auto-fit,minmax(min(160px,100%),1fr))`. Confirm NO bottom pill menu
  renders on storefront at any width (grep `pill` in layout + globals).

## Owner login / owner panel
- `app/owner-login/owner-login.css`: `.ol-wrap{overflow:hidden}` correctly
  clips 340/300px `.ol-orb`s; `.ol-card{width:100%;max-width:400px}` inside
  16px page padding is safe. `.ol-code{letter-spacing:.45em}` shifts OTP
  off-centre (trailing space) — add `text-indent:.45em`; test 6-digit code
  at 320px. Error text (`.ol-err`) with long email: `overflow-wrap:anywhere`.
- Owner: `.dash:has(.osb){grid-template-columns:264px 1fr}` until 820px,
  then sidebar nav scrolls horizontally (`owner-sidebar.tsx:143`). Content
  column needs `min-width:0` (`.dash>*{min-width:0}`) or wide tables/charts
  (`app/owner/revenue/revenue.css` `.rev-bars`, `owner-charts.tsx` `.oa-scroll`)
  stretch the page instead of scrolling inside their wrappers. Keep table
  wrappers `overflow-x:auto;max-width:100%`, cells `white-space:nowrap` only
  inside them (already in `responsive.css` tablet/phone layers).

## Rules for all new CSS here
No `100vw` (scrollbar width → overflow; use `100%`/`100dvw` only for height),
no fixed px widths >280px without `max-width:100%`, `box-sizing:border-box`
on padded full-width blocks, images `max-width:100%` (already global).

## Test matrix + detector
Widths 320 / 360 / 390 / 412 / 768; all 6 themes (minimal,bold,elegant,
fresh,luxe,rose) via preview; `/owner-login` (setup + OTP + error states);
`/owner` + one table page. Seed worst case: 40-char store name, long product
title, long collection name, 8 featured products. Pass = no horizontal
scroll, no clipped shadow/pill, marquee loops without page shift.
```js
// DevTools console per page/width — lists real offenders:
const W=document.documentElement.clientWidth;
[...document.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().right>W+1)
 .slice(0,20).map(e=>e.tagName+'.'+e.className+' → '+Math.round(e.getBoundingClientRect().right)+'/'+W)
```
Ignore intentional internal scrollers (marquee track, sidebar/table wrappers)
only if their parent clips/scrolls and page `scrollWidth===clientWidth`.
