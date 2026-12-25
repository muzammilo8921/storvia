# 15 — Product Cards: variant per theme (CSS specs)

Scope: read-only inspection of the current card; this file is the spec only.
No shared code was edited. Integrator applies §3–§5 as ONE stylesheet loaded
on every storefront route (see defect D1), after `globals.css`, replacing the
per-theme `.product-card` blocks in `globals.css` and the card rules scattered
through `full-themes.css` / `storefront-home.css` / `themes-redo.css`.

Themes covered: the 6 live presets (`lib/themes.ts`): `minimal`, `bold`,
`elegant`, `fresh`, `luxe`, `rose` — plus `zero` and `market`, which exist
only in the redo (`themes-redo.css`, `10-market.md`), specced in §5.7–5.8 so
they are not left card-less if they ship.

---

## 1. Current state (what was inspected)

**Component** — `components/product-card.tsx` (single source, good). Real DOM:

```html
<div class="product-card" style="position:relative">
  <span style="position:absolute;top:10px;right:10px;z-index:2">…wishlist heart…</span>  <!-- optional -->
  <button class="quick-view-module__trigger">Quick view</button>                          <!-- optional, CSS-module hash -->
  <a href="/s/{slug}/product/{slug}" style="display:block;height:100%">
    <img width="800" height="600" loading="lazy">
    <div class="product-body">
      <b>{title}</b>
      <div class="muted" style="margin-top:4px;font-size:13px">{shortDescription}</div>   <!-- optional -->
      <div class="muted" style="margin-top:4px"><span class="stars">★★★★☆</span> 4.5 (12)</div> <!-- optional -->
      <div class="row" style="margin-top:8px">
        <b style="color:{accent}">{price}</b> <s class="muted">{compareAt}</s> <span class="pill">Sold out</span>
      </div>
    </div>
  </a>
</div>
```

Surfaces using it: home featured (`full-theme-home.tsx`), shop/collections/
search (`catalog-page.tsx`, `search/page.tsx`, incl. `?view=list`), PDP
upsell/cross-sell/related, seller sections (`section-renderer.tsx`,
`featured-collection.tsx` grid + carousel + single featured-product),
recently-viewed. Blog cards and wishlist rows reuse `.product-card`/
`.product-body` with different DOM (link-as-card; buttons inside).

**Styling today is three layers that disagree:**

| Layer | Loaded where | Card look |
|---|---|---|
| `app/globals.css:31-40, 69-368` | every route (root layout) | base card + 6 theme variants, fixed image heights (212–340px) |
| `app/s/[storeSlug]/full-themes.css` (3,541 lines) | **store home only** (`page.tsx:3`) | per-theme fragments ×5 rounds (featured/animations/mobile/qa-polish) overriding globals |
| `storefront-home.css`, `themes-redo.css` | home / redo | sheen `::after`, `height:100%`, mobile `img{height:190px!important}` |

## 2. Defects the redo must fix (not recolor)

- **D1 — Same product, different card per page.** `full-themes.css` is imported
  only by the home page, so home cards get aspect-ratio images, sheens and
  fragment overrides while shop/search/PDP cards get the older `globals.css`
  fixed-height version. Luxe is worst: noir card in globals, cream/white card
  on home (`full-themes.css:2612`), noir section again in `themes-redo.css`.
  → One card stylesheet, imported in `app/s/[storeSlug]/layout.tsx` (or folded
  into globals), all routes identical.
- **D2 — Dead selectors.** Fragments style `.product-body h3`, `.price`,
  `.price del`, `.product-card .btn`, `.product-media`, `.card-title` — none
  exist in the DOM above (title is `<b>`, price is `.row>b`, compare-at is
  `<s>`, there is no button). Those rules do nothing; e.g. home title size/
  clamp and price pinning never applied. → Spec below targets the real DOM;
  delete dead rules instead of layering over them.
- **D3 — Sold-out pill teleports over the image.** Fresh/Luxe/Rose fragments
  set `.product-card .pill{position:absolute;top:14px;left:14px}` intending a
  badge, but the only `.pill` in the card is "Sold out" inside the price row —
  it jumps to top-left, colliding with the Quick-view trigger (left:10px).
  Elegant's `a:first-child::after` "View piece" is likewise dead whenever
  wishlist/quick-view render before the link. → `.pill` stays in flow (§3);
  a real badge is a new element (§3.1), top-left is reserved for it, and
  quick-view moves to bottom-of-image (§3.2).
- **D4 — Unequal heights, floating prices.** Card/link are not flex columns
  (except fragments), body has no `flex:1`, price row has no `margin-top:auto`,
  title/desc unclamped → ragged rows, prices at different heights.
- **D5 — Inline styles fight themes.** Price `color:{accent}` inline forces
  `!important` in every theme that wants a chip/gold price; wishlist wrapper
  and margins are inline; quick-view trigger is a CSS-module hash no theme can
  reach. → §3.1 class hooks; drop inline color, use `--sv-accent` (already set
  in `layout.tsx:41` alongside `--sv-radius/--sv-primary/--sv-surface`).
- **D6 — Seller settings silently overridden.** `cardstyle-{flat,sharp,round}`
  and `--sv-radius` (globals:38-50) lose to every theme's hard radius. Decide:
  preset radius wins (spec below), and hide/disable card-style+radius controls
  for preset themes in the editor rather than pretending they work.
- **D7 — Collateral damage.** Blog/wishlist reuse `.product-card`, so theme
  padding/borders/absolute pills hit them too. → Scope every rule below to
  `.product-card.pc` (new hook on ProductCard root only); blog gets its own
  class when touched.
- **D8 — Hover-only affordances / motion.** Quick-view is opacity-0 until
  hover (touch keeps it visible — keep that), several hovers lift/rotate with
  no `(hover:hover)` guard, sheen `::after` layers stack from 3 files.
  → §3.3 guards; exactly one `::after` owner per theme.

## 3. Shared contract (all themes)

### 3.1 Minimal DOM hooks for the integrator (component change, ~6 lines)

```tsx
<div className={`product-card pc${buyable?'':' pc-soldout'}`}>   // drop inline position
  {wishlist && <span className="pc-wish"><WishlistHeart …/></span>}  // drop inline style
  {quickView && <QuickView …/>}   // add className passthrough → trigger gets .pc-quick
  <Link className="pc-link" href={…}>                              // drop inline style
    <span className="pc-media"><SafeImage …/></span>               // wrapper = hover-clip + badge anchor
    {discountPct>0 && <span className="pc-badge">-{discountPct}%</span>}  // optional, max 1 badge
    <div className="product-body pc-body">
      <b className="pc-title">…</b>
      {shortDescription && <div className="muted pc-desc">…</div>}
      {count>0 && <div className="muted pc-rating"><span className="stars">…</span> …</div>}
      <div className="row pc-price"><b>…</b>{compareAt…}<s>…</s>}{!buyable && <span className="pill">Sold out</span>}</div>
    </div>
  </Link>
</div>
```

CSS in §4–§5 is written against these hooks **and** falls back to the current
DOM (`>a>img`, `.product-body>b`, `.row>b`) so it can land before the component
change; badge/soldout-dimming need the hooks. Remove inline `marginTop`/
`fontSize`/`color` — spacing lives in `.pc-body{gap}`.

### 3.2 Overlay map (no collisions, ever)

```
┌──────────────────────────────┐
│ [pc-badge]        (pc-wish)  │  badge top-left 10px · wish top-right 10px, 40px hit area
│                              │
│           image              │
│ [pc-quick — bottom-left,     │  quick-view bottom-left 10px (was top-left: D3)
│  appears on hover/focus;     │  always visible on (hover:none)
│  always on touch]            │
├──────────────────────────────┤
│ title (2-line clamp)         │
│ desc (2-line clamp, opt.)    │
│ ★ rating (opt., never faked) │
│ price  compare-at  [pill]    │  pill in flow, wraps under price if narrow
└──────────────────────────────┘
```

### 3.3 Base CSS (drop-in, theme blocks in §5 only override character)

```css
.sv-storefront .product-card.pc{position:relative;display:flex;height:100%;
  min-width:0;background:var(--pc-bg,#fff);color:inherit;
  border:var(--pc-border,1px solid #eceaf4);border-radius:var(--pc-radius,18px);
  box-shadow:var(--pc-shadow,none);overflow:var(--pc-overflow,hidden);
  transition:transform var(--pc-dur,.35s) cubic-bezier(.22,1,.36,1),
             box-shadow var(--pc-dur,.35s) ease,border-color .3s ease}
.sv-storefront .pc-link{display:flex;flex-direction:column;flex:1;min-width:0;
  color:inherit;text-decoration:none}
.sv-storefront .pc-media{display:block;overflow:hidden;flex:none;
  border-radius:var(--pc-media-radius,0);background:var(--pc-media-bg,#f3f4f6)}
.sv-storefront .pc-media img,.sv-storefront .product-card.pc>a>img{
  display:block;width:100%;height:auto;aspect-ratio:var(--pc-ratio,4/5);
  object-fit:cover;object-position:center;
  transition:transform .7s cubic-bezier(.22,1,.36,1),filter .5s ease}
.sv-storefront .pc-body,.sv-storefront .product-card.pc .product-body{
  display:flex;flex-direction:column;gap:5px;flex:1;min-width:0;
  padding:var(--pc-pad,16px);text-align:var(--pc-align,left)}
.sv-storefront .pc-title,.sv-storefront .product-card.pc .product-body>b{
  font-size:var(--pc-title,15px);font-weight:var(--pc-title-w,650);line-height:1.35;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;
  overflow-wrap:anywhere}
.sv-storefront .pc-desc{font-size:13px;line-height:1.5;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.sv-storefront .pc-rating{font-size:13px;font-variant-numeric:tabular-nums}
.sv-storefront .pc-price,.sv-storefront .product-card.pc .product-body .row{
  margin-top:auto;padding-top:8px;align-items:baseline;gap:8px;
  justify-content:var(--pc-price-justify,flex-start);font-variant-numeric:tabular-nums}
.sv-storefront .pc-price>b{font-size:var(--pc-price-size,16px);
  color:var(--pc-price,var(--sv-accent,#6d28d9));white-space:nowrap}
.sv-storefront .pc-price s{font-size:13px;white-space:nowrap}
.sv-storefront .pc-badge{position:absolute;top:10px;left:10px;z-index:3;
  padding:4px 9px;font-size:11px;font-weight:800;line-height:1.2;pointer-events:none}
.sv-storefront .pc-wish{position:absolute;top:10px;right:10px;z-index:3}
.sv-storefront .pc-wish button{width:40px;height:40px} /* heart is 36px today: 40 min */
.sv-storefront .pc-quick{position:absolute;left:10px;bottom:10px;top:auto;z-index:3;
  min-height:40px} /* reposition module trigger; keep its glass look, theme §5 */
.sv-storefront .product-card.pc .pill{position:static} /* D3: sold-out stays in flow */
.sv-storefront .pc-soldout .pc-media img{filter:grayscale(.55);opacity:.62}
@media(hover:hover){
  .sv-storefront .product-card.pc:hover{transform:var(--pc-hover,translateY(-5px));
    box-shadow:var(--pc-shadow-hover,var(--pc-shadow,none))}
  .sv-storefront .product-card.pc:hover .pc-media img{transform:scale(var(--pc-zoom,1.05))}}
.sv-storefront .product-card.pc:focus-within{outline:2px solid var(--sv-accent,#6d28d9);
  outline-offset:3px}
@media(prefers-reduced-motion:reduce){
  .sv-storefront .product-card.pc,.sv-storefront .pc-media img{transition:none}
  .sv-storefront .product-card.pc:hover{transform:none}
  .sv-storefront .product-card.pc:hover .pc-media img{transform:none}}
@media(max-width:720px){
  .sv-storefront .pc-desc{display:none}            /* title+price carry mobile */
  .sv-storefront .pc-body{padding:var(--pc-pad-m,12px)}
  .sv-storefront .pc-title{font-size:14px}}
```

Rules: one aspect-ratio per grid (never mixed); price row pinned to card
bottom (`margin-top:auto` + equal-height flex) so rows align even when
desc/rating absent; no fake ratings/badges; sold-out card still links to PDP;
whole card is one link — wishlist/quick-view are siblings **outside** the
link (already true; keep it, no nested interactive elements).

### 3.4 Layout contexts the card must survive

- **Grids:** `.grid4` auto-fit ≥220px (globals:14) and home `.ft-grid` 4→3→2
  cols. Card `height:100%` + parent stretch; in `.ft-cell`/carousel wrappers
  the wrapper needs `height:100%` too. Mobile: 2 cols, gap 12–14px, image
  ratio per theme §5 (not fixed 190px height — kills ratio on wide phones).
- **List view** (`catalog-view.module.css`): `.list .pc-link{flex-direction:row}`,
  `.pc-media{width:190px}` (118px ≤640px), img `aspect-ratio:auto;height:100%`,
  body `justify-content:center`, price `margin-top:8px` (not auto). Theme
  radius/border/shadow unchanged; Bold keeps hard shadow, Elegant arch becomes
  `border-radius:90px 90px 2px 2px` on media only.
- **Carousel** (featured-collection): fixed flex-basis wrapper, card fills it;
  no hover-lift clipping — rail needs `padding:6px 2px 14px` headroom.
- **Single featured-product** (max-width 380px): same card, ratio unchanged;
  do not upscale type.
- **RTL** (`layout.tsx` sets `dir`): use logical props where touched
  (`inset-inline-start` for badge/quick, `inset-inline-end` for wish) in final
  implementation; values above are LTR shorthand.

## 4. Distinctness summary (composition, not recolor)

| Theme | Silhouette | Image | Align | Price treatment | Hover signature |
|---|---|---|---|---|---|
| Minimal | no box at all | 4/5, radius 20, floats on white | left | plain black text | image zoom only, card still |
| Bold | 3px black box, hard offset shadow | 1/1, black rule under | left, uppercase | hazard-yellow skewed chip | shift into shadow, shadow turns yellow |
| Elegant | transparent, arch portrait | 4/5 arch + double gold outline | center, serif | gold italic serif | brightness/sepia, no lift |
| Fresh | leaf corners 38/10, stitched seam | 4/4.4, dotted seam under | left | lime leaf badge, −2° | spring lift + −0.7° tilt |
| Luxe | noir slab, gold hairline | 4/5, desaturated | left, letterspaced | champagne gold | gold glow ring, slow zoom |
| Rose | padded frame, inset photo | 4/4.6 inset, radius 24 | center, italic serif | pink gradient pill | soft lift, pink shadow bloom |
| Zero* | dark tech slab, lime edge | 4/5 | left | lime mono-ish | lime edge glow |
| Market* | dense white tile, hairline | 1/1 | left, small type | big deal price + % | shadow only, no lift |

\* redo-only themes, §5.7–5.8.

## 5. Per-theme CSS specs

Tokens from `lib/themes.ts` presets; values consolidate the best of
globals + fragments into one rule set each. `--pc-*` vars feed §3.3.

### 5.1 Minimal — borderless editorial

```css
.theme-minimal .product-card.pc{--pc-bg:transparent;--pc-border:0;--pc-radius:0;
  --pc-shadow:none;--pc-overflow:visible;--pc-ratio:4/5;--pc-media-radius:20px;
  --pc-media-bg:#f5f5f5;--pc-pad:14px 2px 0;--pc-pad-m:11px 2px 0;
  --pc-title:14px;--pc-title-w:550;--pc-price:#111;--pc-price-size:14px;
  --pc-hover:none;--pc-zoom:1.045;--pc-dur:.45s}
.theme-minimal .pc-title{letter-spacing:.02em}
.theme-minimal .pc-desc{color:#6b7280}
.theme-minimal .pc-rating .stars{color:#111}
.theme-minimal .pc-badge{background:#111;color:#fff;border-radius:0;
  letter-spacing:.14em;text-transform:uppercase;font-size:10px;padding:5px 8px}
.theme-minimal .product-card.pc .pill{background:#111;color:#fff;border-radius:0;
  letter-spacing:.14em;text-transform:uppercase;font-size:10px}
.theme-minimal .pc-quick{border-radius:999px} /* glass pill from module, keep */
```
No sheen, no lift, no shadow — whitespace is the design. Focus ring black
(`outline-color:#111`). Mobile ratio stays 4/5 (drop globals' 240px height).

### 5.2 Bold — neo-brutalist poster

```css
.theme-bold .product-card.pc{--pc-bg:#fff;--pc-border:3px solid #0a0a0a;--pc-radius:0;
  --pc-shadow:7px 7px 0 #0a0a0a;--pc-shadow-hover:11px 11px 0 #ffd400;
  --pc-ratio:1/1;--pc-media-bg:#ffd400;--pc-pad:16px;--pc-pad-m:12px;
  --pc-title:16px;--pc-title-w:900;--pc-price:#0a0a0a;--pc-price-size:17px;
  --pc-hover:translate(-3px,-3px);--pc-zoom:1.07;--pc-dur:.18s}
.theme-bold .pc-media{border-bottom:3px solid #0a0a0a}
.theme-bold .pc-title{text-transform:uppercase;letter-spacing:.02em;line-height:1.2;
  -webkit-line-clamp:2}
.theme-bold .pc-desc{color:#555}
.theme-bold .pc-rating .stars{color:#0a0a0a}
.theme-bold .pc-price>b{background:#ffd400;border:2px solid #0a0a0a;padding:2px 10px;
  transform:skewX(-8deg);font-weight:900}
.theme-bold .pc-badge{background:#0a0a0a;color:#ffd400;border:2px solid #0a0a0a;
  border-radius:0;text-transform:uppercase;letter-spacing:.08em;transform:rotate(-3deg)}
.theme-bold .product-card.pc .pill{background:#0a0a0a;color:#ffd400;border-radius:0;
  text-transform:uppercase;letter-spacing:.1em;transform:skewX(-8deg)}
.theme-bold .pc-quick{border:2px solid #0a0a0a;border-radius:0;background:#fff;
  box-shadow:3px 3px 0 #0a0a0a;font-weight:900;text-transform:uppercase;font-size:11px}
.theme-bold .pc-wish button{border:2px solid #0a0a0a!important;border-radius:0!important}
```
Grid gap ≥24px desktop so hard shadows don't collide; mobile shadow 4px,
gap 14px. No sheen/`::after` (already suppressed in storefront-home.css:209 —
keep suppressed). Staggered offset columns from fragments: drop (breaks
equal-height rows and list view).

### 5.3 Elegant — ivory atelier arch

```css
.theme-elegant .product-card.pc{--pc-bg:transparent;--pc-border:0;--pc-radius:0;
  --pc-shadow:none;--pc-overflow:visible;--pc-ratio:4/5;
  --pc-media-radius:170px 170px 2px 2px;--pc-media-bg:#efe6d4;
  --pc-pad:20px 8px 0;--pc-pad-m:14px 4px 0;--pc-align:center;
  --pc-price-justify:center;--pc-title:17px;--pc-title-w:500;
  --pc-price:#a67c2e;--pc-price-size:17px;--pc-hover:none;--pc-zoom:1.03;--pc-dur:.6s}
.theme-elegant .pc-media{border:1px solid #d8c49a;
  outline:1px solid rgba(166,124,46,.45);outline-offset:5px;margin:6px 6px 0}
.theme-elegant .pc-title{letter-spacing:.06em} /* inherits Playfair from preset font */
.theme-elegant .pc-desc{color:#8a7a63}
.theme-elegant .pc-rating{color:#8a7a63}.theme-elegant .stars{color:#a67c2e}
.theme-elegant .pc-price>b{font-style:italic;font-weight:600}
.theme-elegant .pc-badge{top:16px;left:50%;transform:translateX(-50%);
  background:rgba(250,246,238,.92);color:#a67c2e;border:1px solid #a67c2e;
  border-radius:999px;letter-spacing:.18em;text-transform:uppercase;font-size:10px}
.theme-elegant .product-card.pc .pill{background:transparent;color:#a67c2e;
  border:1px solid #a67c2e;border-radius:999px;letter-spacing:.18em;
  text-transform:uppercase;font-size:10px}
@media(hover:hover){.theme-elegant .product-card.pc:hover .pc-media img{
  filter:brightness(1.05) sepia(.12)}}
```
Badge centered on the arch (top-left would float off the curve); wishlist
stays top-right but inset `top:14px;right:14px` to sit inside the arch
shoulder. Quick-view: centered bottom pill, ivory glass, letterspaced
uppercase 11px. Mobile: arch radius `120px 120px 2px 2px`, ratio 4/5.

### 5.4 Fresh — organic leaf card

```css
.theme-fresh .product-card.pc{--pc-bg:#fff;--pc-border:2px solid #ecfccb;
  --pc-radius:38px 10px 38px 10px;--pc-shadow:0 10px 26px rgba(54,83,20,.10);
  --pc-shadow-hover:0 22px 42px rgba(54,83,20,.20);--pc-ratio:4/4.4;
  --pc-media-bg:#f7fee7;--pc-pad:18px 20px 20px;--pc-pad-m:13px 14px 15px;
  --pc-title:16px;--pc-title-w:800;--pc-price:#365314;--pc-price-size:16px;
  --pc-hover:translateY(-6px) rotate(-.7deg);--pc-zoom:1.06;
  --pc-dur:.3s}
.theme-fresh .product-card.pc{transition-timing-function:cubic-bezier(.34,1.56,.64,1)}
.theme-fresh .pc-media{border-bottom:3px dotted #d9f99d} /* stitched seam */
.theme-fresh .pc-title{color:#1a2e05}
.theme-fresh .pc-desc{color:#687f6f}
.theme-fresh .stars{color:#65a30d}
.theme-fresh .pc-price>b{background:#d9f99d;padding:4px 14px;font-weight:900;
  border-radius:999px 999px 999px 4px;transform:rotate(-2deg)} /* leaf badge */
.theme-fresh .pc-badge{background:#65a30d;color:#fff;
  border-radius:999px 999px 999px 4px;transform:rotate(-3deg);
  box-shadow:0 8px 18px rgba(101,163,13,.35)}
.theme-fresh .product-card.pc .pill{background:#ecfccb;color:#3f6212;
  border:1.5px dashed #a3e635;border-radius:999px;font-weight:800}
.theme-fresh .pc-quick{border-radius:999px 999px 999px 4px}
```
Hover tilt only `(hover:hover) and (min-width:721px)`; touch gets
`:active{transform:scale(.985)}`. No sheen `::after` (fragment version
fights the leaf corners).

### 5.5 Luxe — noir & champagne (decide noir everywhere, D1)

```css
.theme-luxe .product-card.pc{--pc-bg:#171717;--pc-border:1px solid rgba(212,175,55,.22);
  --pc-radius:2px;--pc-shadow:0 18px 40px rgba(0,0,0,.45);
  --pc-shadow-hover:0 24px 52px rgba(0,0,0,.6),0 0 0 1px rgba(212,175,55,.35),
    0 12px 40px rgba(212,175,55,.14);
  --pc-ratio:4/5;--pc-media-bg:#262626;--pc-pad:20px;--pc-pad-m:14px;
  --pc-title:16px;--pc-title-w:500;--pc-price:#d4af37;--pc-price-size:17px;
  --pc-hover:translateY(-4px);--pc-zoom:1.05;--pc-dur:.5s;color:#f5f5f4}
.theme-luxe .pc-media img{filter:saturate(.92) contrast(1.05)}
@media(hover:hover){.theme-luxe .product-card.pc:hover .pc-media img{
  filter:saturate(1.05) contrast(1.05)}}
.theme-luxe .pc-title{letter-spacing:.08em;color:#f5f5f4}
.theme-luxe .pc-desc{color:#a8a29e}
.theme-luxe .pc-rating{color:#a8a29e}.theme-luxe .stars{color:#d4af37}
.theme-luxe .pc-price>b{letter-spacing:.04em;font-weight:600}
.theme-luxe .pc-price s{color:#78716c}
.theme-luxe .pc-badge{background:rgba(10,10,10,.86);color:#e8cf8f;
  border:1px solid rgba(212,175,55,.55);border-radius:999px;
  letter-spacing:.16em;text-transform:uppercase;font-size:10px}
.theme-luxe .product-card.pc .pill{background:transparent;color:#d4af37;
  border:1px solid rgba(212,175,55,.6);border-radius:999px;letter-spacing:.18em;
  text-transform:uppercase;font-size:10px}
.theme-luxe .pc-quick{background:rgba(10,10,10,.72);color:#f5f5f4;
  border:1px solid rgba(212,175,55,.45);border-radius:2px;
  letter-spacing:.14em;text-transform:uppercase;font-size:11px}
.theme-luxe .pc-wish button{background:rgba(10,10,10,.55)!important;
  border-color:rgba(212,175,55,.45)!important;color:#e8cf8f}
```
Hover also `border-color:rgba(212,175,55,.75)`. Delete the cream-card home
fragment and the mobile white-card override (`full-themes.css:2810,3529`) —
card must not flip light on mobile/home. Muted text on noir: `#a8a29e` on
`#171717` ≈ 7:1, ok; never use preset `--sv-muted` blindly here.

### 5.6 Rose — blush inset frame

```css
.theme-rose .product-card.pc{--pc-bg:rgba(255,255,255,.94);
  --pc-border:1px solid #fbcfe8;--pc-radius:34px;
  --pc-shadow:0 14px 34px rgba(157,23,77,.10);
  --pc-shadow-hover:0 26px 50px rgba(219,39,119,.24);
  --pc-ratio:4/4.6;--pc-media-radius:24px;--pc-media-bg:#fdf2f8;
  --pc-pad:16px 10px 14px;--pc-pad-m:12px 6px 12px;--pc-align:center;
  --pc-price-justify:center;--pc-title:20px;--pc-title-w:600;
  --pc-price:#fff;--pc-price-size:15px;--pc-hover:translateY(-6px);
  --pc-zoom:1.04;--pc-dur:.4s}
.theme-rose .pc-link{padding:12px 12px 0} /* inset-photo frame */
.theme-rose .pc-title{font-family:'Cormorant Garamond',Georgia,serif;
  font-style:italic;color:#831843;line-height:1.25}
.theme-rose .pc-desc{color:#a06a7d}
.theme-rose .stars{color:#ec4899}
.theme-rose .pc-price>b{background:linear-gradient(135deg,#f472b6,#db2777);
  padding:5px 16px;border-radius:999px;font-weight:800;
  box-shadow:0 8px 18px rgba(219,39,119,.35)}
.theme-rose .pc-badge{background:rgba(255,255,255,.9);color:#be185d;
  border:1px solid #f9a8d4;border-radius:999px;backdrop-filter:blur(8px)}
.theme-rose .pc-badge::before{content:"♥ ";color:#ec4899}
.theme-rose .product-card.pc .pill{background:#fce7f3;color:#be185d;
  border:1px solid #f9a8d4;border-radius:999px;font-weight:700}
.theme-rose .product-card.pc .pill::before{content:"♥ ";font-size:9px;color:#ec4899}
.theme-rose .pc-quick{border-radius:999px;border-color:#fbcfe8;color:#9d174d}
```
Badge/wish/quick offsets +12px to clear the frame padding
(`top:22px;left:22px` etc.). Alternate-corner radius from fragments
(`:nth-child(even)`) is dropped — it breaks in list/carousel/single contexts.
Mobile: card radius 26px, frame padding 9px, title 18px.

### 5.7 Zero (redo-only) — dark tech slab

```css
.theme-zero .product-card.pc{--pc-bg:#11150f;--pc-border:1px solid #2b3a22;
  --pc-radius:28px;--pc-shadow:none;--pc-shadow-hover:0 20px 44px rgba(0,0,0,.55),
    0 0 0 1px rgba(163,230,53,.4);
  --pc-ratio:4/5;--pc-media-bg:#1a2116;--pc-pad:18px;--pc-pad-m:13px;
  --pc-title:16px;--pc-title-w:750;--pc-price:#a3e635;--pc-price-size:17px;
  --pc-hover:translateY(-5px);--pc-zoom:1.05;color:#f4f7f0}
.theme-zero .pc-desc{color:#9fb08f}.theme-zero .stars{color:#a3e635}
.theme-zero .pc-badge{background:#a3e635;color:#0a1205;border-radius:999px;
  text-transform:uppercase;letter-spacing:.08em}
.theme-zero .product-card.pc .pill{background:transparent;color:#a3e635;
  border:1px solid rgba(163,230,53,.55);border-radius:999px}
.theme-zero .pc-quick{background:rgba(7,8,7,.72);color:#f4f7f0;
  border:1px solid #2b3a22;border-radius:999px}
```

### 5.8 Market (redo-only) — dense marketplace tile

Aligns with `10-market.md §5` (1:1 image, 2-line 13.5px title, deal price,
add button). Note: current ProductCard has **no add-to-cart button** — market
needs that component addition (quick-add, variants → options sheet) before
this variant is honest; until then ship the tile without a fake button.

```css
.theme-market .product-card.pc{--pc-bg:#fff;--pc-border:1px solid #e5e7eb;
  --pc-radius:12px;--pc-shadow:none;--pc-shadow-hover:0 4px 16px rgba(16,24,40,.10);
  --pc-ratio:1/1;--pc-media-bg:#f8fafc;--pc-pad:10px 12px 12px;--pc-pad-m:9px 10px 11px;
  --pc-title:13.5px;--pc-title-w:550;--pc-price:#111827;--pc-price-size:17px;
  --pc-hover:none;--pc-zoom:1.03;--pc-dur:.16s}
.theme-market .pc-desc{display:none} /* density: desc never on market cards */
.theme-market .pc-rating{font-size:12px;color:#6b7280}
.theme-market .stars{color:#f59e0b}
.theme-market .pc-price>b{font-weight:800}
.theme-market .pc-soldout .pc-price>b{color:#9ca3af}
.theme-market .pc-badge{top:8px;left:8px;background:#fef2f2;color:#dc2626;
  border-radius:999px;padding:3px 7px}
.theme-market .product-card.pc .pill{background:#f3f4f6;color:#6b7280;border-radius:999px}
```
Grid denser than other themes: gap 12px, 2 cols mobile / 3 ≥640 / 4 ≥900 /
5 ≥1200 (per `10-market.md`). Quick-view trigger: icon-only 40px circle
bottom-right on market (text pill eats the small tile).

## 6. States checklist (every theme)

- **Default / hover / focus-within / active:** §3.3 + theme `--pc-hover`;
  `:active{transform:scale(.99)}` on touch themes (fresh/rose/bold press into
  shadow: `translate(2px,2px);box-shadow:3px 3px 0 #0a0a0a`).
- **Sold out:** `.pc-soldout` dims image (§3.3), pill in price row, price
  muted in market/luxe; card still navigates. Never absolute-position pill.
- **Discount:** one `.pc-badge` (`-32%`) top-left (centered elegant); compare-at
  `<s>` stays beside price. No badge + sold-out badge stacking.
- **No image:** SafeImage placeholder fills `--pc-media-bg`; ratio holds, no
  layout shift (attrs 800×600 + aspect-ratio).
- **Long title / RTL / long currency:** 2-line clamp, `overflow-wrap:anywhere`,
  price `nowrap` + row wraps pill under; tabular nums everywhere.
- **Reduced motion / hover:none:** §3.3; quick-view always visible on touch,
  first tap opens it (never hover-gated navigation).
- **Contrast:** price/desc ≥4.5:1 on card bg (watch luxe muted, rose desc
  `#a06a7d` on white ≈ 4.6:1 — do not lighten; elegant gold price is large
  italic ≥17px, keep ≥ that size).

## 7. Integration order (for whoever applies)

1. Add §3.1 hooks to `product-card.tsx`; pass `className` into QuickView
   trigger; remove inline styles listed in D5.
2. Ship §3.3 + §5 as one file imported for all storefront routes; delete
   card rules from `globals.css` theme blocks, `full-themes.css` fragments,
   `storefront-home.css` sheen, `themes-redo.css` card lines (D1/D2/D8) —
   do not leave them to fight by specificity.
3. Scope check: blog/wishlist cards must not match `.pc` (D7); give wishlist
   rows the theme radius/border only, via their own class, if wanted.
4. Editor: hide cardStyle/radius controls under presets (D6) or wire them to
   `--pc-radius` for custom themes only.
5. Verify matrix: 6 (+2) themes × {home, shop grid, shop list, search, PDP
   related, carousel, single} × {360, 390, 768, 1280} × {normal, sold-out,
   discount, no-rating, no-image, long title} — same card everywhere is the
   acceptance test, plus badge/quick/wish never overlap (D3).
