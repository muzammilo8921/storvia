# 16 — Collection / category tiles, per theme (full-bleed)

Scope: CSS spec only. Applies to every place collections are tiled — home
"categories" section, full-theme home `.ft-cats`, and the `/collections`
index. One shared structure, eight theme skins (the six live presets in
`lib/themes.ts` plus the redo's new Market and Studio). No theme may fall back to the
generic white-glass card (`categories-section.module.css`) or to a
photo-on-top / text-below product card.

## 0. Non-negotiables (all themes)

1. **Full-bleed image.** The photo fills the entire tile edge to edge
   (`position:absolute; inset:0; object-fit:cover`). There is no caption
   panel under the image, no padding around the image, no letterboxing.
   Title, count and CTA are overlaid on the image.
2. **Whole tile is the link** (`<a>`), one tap target, `min-height` never
   below 44px in either axis. No nested buttons/links inside.
3. **Legibility is the overlay's job, not the photo's.** Every theme ships a
   bottom gradient scrim dark/light enough for white (or theme) text at
   ≥4.5:1 over a worst-case bright photo. Never rely on the image being dark.
4. **Title clamps to 2 lines**, count and CTA never wrap, description is
   hidden on home tiles and shown (2-line clamp) only on the
   `/collections` index variant.
5. **Empty collections never render** (existing rule in
   `CategoriesSection`); a collection with no image renders the themed
   placeholder (§3), never a broken/`alt`-only box.
6. Motion is compositor-only (`transform`, `opacity`, `filter` on the img),
   hover effects gated behind `@media (hover:hover)`, and everything is
   stilled under `prefers-reduced-motion: reduce`. No base `opacity:0`
   without a no-JS/no-support fallback that leaves tiles visible.
7. Seller colour edits still win where sensible: skins read
   `--sv-accent` / `--sv-primary` (already set on `.sv-storefront`) for
   chips/arrows, with the preset hex as fallback.

## 1. Markup contract

Integrator maps existing markup onto these hooks (`.ft-cat` already matches
`.sv-col-tile` shape; `CategoriesSection`'s `.card/.media/.body` must be
restructured to it, and the collections index must stop reusing
`.product-card`):

```html
<section class="sv-collections">            <!-- + .is-index on /collections -->
  <div class="sv-col-grid">
    <a class="sv-col-tile" href="/s/{slug}/collections/{collectionSlug}"
       style="--i:0" aria-label="{title}, {n} products">
      <img class="sv-col-img" src="…" alt="" loading="lazy" decoding="async">
      <!-- or: <span class="sv-col-ph" aria-hidden="true">S</span> -->
      <span class="sv-col-count">12 products</span>   <!-- omit if unknown -->
      <span class="sv-col-label">
        <b class="sv-col-title">Summer Edit</b>
        <span class="sv-col-desc">…</span>            <!-- index only -->
        <span class="sv-col-go" aria-hidden="true">Shop now →</span>
      </span>
    </a>
    …
  </div>
</section>
```

- `alt=""` (decorative; the link's `aria-label` carries title + count).
- `--i` = index, for stagger. Cap delay at `--i:8`.
- Optional section variant `.is-bleed`: grid breaks the page container to
  viewport width (see §2). Default is container width.

## 2. Shared structure CSS (write once, theme skins only override vars + noted rules)

```css
.sv-col-grid{
  display:grid; gap:var(--col-gap,16px);
  grid-template-columns:repeat(var(--col-cols,4),1fr);
}
.sv-collections.is-bleed .sv-col-grid{
  width:100vw; margin-inline:calc(50% - 50vw);
  padding-inline:max(16px,4vw); box-sizing:border-box;
} /* parent .sv-storefront needs overflow-x:clip so 100vw ≠ scrollbar shift */

.sv-col-tile{
  position:relative; display:block; overflow:hidden; isolation:isolate;
  aspect-ratio:var(--col-ratio,3/4);
  border-radius:var(--col-radius,0);
  border:var(--col-border,0);
  box-shadow:var(--col-shadow,none);
  color:var(--col-ink,#fff); text-decoration:none;
  background:var(--col-ph-bg,#111);           /* shows while img loads */
  transition:transform var(--col-speed,.45s) var(--col-ease,cubic-bezier(.22,1,.36,1)),
             box-shadow var(--col-speed,.45s) ease;
  animation:sv-col-in .7s var(--col-ease,cubic-bezier(.22,1,.36,1)) both;
  animation-delay:calc(min(var(--i,0),8)*70ms);
}
@keyframes sv-col-in{from{opacity:.25;transform:translateY(18px)}to{opacity:1;transform:none}}

.sv-col-img,.sv-col-ph{position:absolute; inset:0; width:100%; height:100%; z-index:0}
.sv-col-img{object-fit:cover; object-position:center 30%;
  filter:var(--col-img-filter,none);
  transition:transform .8s var(--col-ease,cubic-bezier(.22,1,.36,1)),filter .8s ease}

/* scrim */
.sv-col-tile::before{content:""; position:absolute; inset:0; z-index:1; pointer-events:none;
  background:var(--col-scrim,linear-gradient(to top,rgba(0,0,0,.72),rgba(0,0,0,0) 55%))}
/* inset frame / stitching / halftone, per theme */
.sv-col-tile::after{content:""; position:absolute; z-index:2; pointer-events:none;
  inset:var(--col-frame-inset,0); border:var(--col-frame,0);
  border-radius:inherit; background:var(--col-frame-bg,none);
  transition:inset .5s ease,opacity .5s ease}

.sv-col-label{position:absolute; z-index:3; left:0; right:0; bottom:0;
  display:flex; flex-direction:column; gap:4px;
  padding:var(--col-pad,18px); text-align:var(--col-align,left)}
.sv-col-title{font:var(--col-title-font,700 20px/1.15 inherit);
  letter-spacing:var(--col-title-ls,0); text-transform:var(--col-title-tt,none);
  display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden}
.sv-col-desc{display:none; font-size:13.5px; line-height:1.5; opacity:.88;
  -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden}
.sv-collections.is-index .sv-col-desc{display:-webkit-box}
.sv-col-go{font-size:13px; font-weight:700; color:var(--col-go,#fff);
  transition:transform .35s ease}
.sv-col-count{position:absolute; z-index:3; top:14px; inset-inline-end:14px;
  font-size:12px; font-weight:700; line-height:1; padding:6px 10px; white-space:nowrap;
  color:var(--col-count-ink,#111); background:var(--col-count-bg,rgba(255,255,255,.92));
  border-radius:var(--col-count-radius,999px); transform:rotate(var(--col-count-rot,0deg))}

.sv-col-tile:focus-visible{outline:3px solid var(--sv-accent,#111); outline-offset:3px}
@media (hover:hover){
  .sv-col-tile:hover{transform:var(--col-hover-lift,translateY(-5px));
    box-shadow:var(--col-shadow-hover,var(--col-shadow,none))}
  .sv-col-tile:hover .sv-col-img{transform:scale(var(--col-zoom,1.07)) rotate(var(--col-zoom-rot,0deg));
    filter:var(--col-img-filter-hover,var(--col-img-filter,none))}
  .sv-col-tile:hover .sv-col-go{transform:translateX(4px)}
}
.sv-col-tile:active{transform:scale(.985)}
@media (prefers-reduced-motion:reduce){
  .sv-col-tile,.sv-col-img,.sv-col-go{animation:none;transition:none}
  .sv-col-tile:hover,.sv-col-tile:hover .sv-col-img,.sv-col-tile:hover .sv-col-go{transform:none}
}
```

### Quantity rules (no orphan slivers, no giant single tile)

```css
/* 1 tile: cinematic banner. 2 tiles: halves. 3: thirds (any theme). */
.sv-col-grid:has(> :only-child){grid-template-columns:1fr}
.sv-col-grid:has(> :only-child) .sv-col-tile{aspect-ratio:21/9}
.sv-col-grid:has(> :nth-child(2):last-child){grid-template-columns:repeat(2,1fr)}
.sv-col-grid:has(> :nth-child(2):last-child) .sv-col-tile{aspect-ratio:4/3}
.sv-col-grid:has(> :nth-child(3):last-child){grid-template-columns:repeat(3,1fr)}
/* 5 on a 4-col theme = 3 + 2 wide, not 4 + 1 orphan */
.sv-col-grid:has(> :nth-child(5):last-child){grid-template-columns:repeat(6,1fr)}
.sv-col-grid:has(> :nth-child(5):last-child) > :nth-child(-n+3){grid-column:span 2}
.sv-col-grid:has(> :nth-child(5):last-child) > :nth-child(n+4){grid-column:span 3}
```

### Responsive (shared; theme deltas noted per skin)

| Width | Columns | Ratio | Notes |
|---|---|---|---|
| ≥1025px | `--col-cols` per theme | per theme | gap per theme |
| 641–1024px | 3 (2 if theme cols = 3) | theme ratio, max 4/5 | title −2px |
| ≤640px | 2 | 3/4 (Bold/Elegant 4/5) | gap 10–12px, pad 12px, desc hidden even on index, count chip shrinks to number only if title is long — never overlap: chip top, label bottom |
| ≤640px, odd count | last tile `grid-column:span 2; aspect-ratio:16/10` | | avoids half-empty final row |
| ≤640px, 1 tile | span 2, `aspect-ratio:4/3` | | overrides 21/9 |

No horizontal scroll-rails for collections at any width: categories are
navigation, every tile must be reachable by vertical scroll alone. (This
supersedes the current mobile `.ft-cats` snap-rail in `full-themes.css`.)

## 3. No-image placeholder

Same tile, `.sv-col-ph` instead of `<img>`: themed gradient + the
collection's first letter as a huge watermark, label/scrim unchanged.

```css
.sv-col-ph{display:flex; align-items:center; justify-content:center;
  background:var(--col-ph-bg); color:var(--col-ph-ink,rgba(255,255,255,.35));
  font:var(--col-ph-font,800 96px/1 inherit)}
```

## 4. Theme skins

Each skin = one block scoped `.theme-<key> .sv-col-grid{ …vars… }` plus the
few structural overrides listed. Preset hexes from `lib/themes.ts`; Market/Studio hexes from
`10-market.md` / `11-studio.md` in this folder.

### 4.1 Minimal — monochrome editorial

```css
.theme-minimal .sv-col-grid{
  --col-cols:4; --col-gap:2px;               /* hairline seams, gallery wall */
  --col-ratio:3/4; --col-radius:0; --col-border:0; --col-shadow:none;
  --col-shadow-hover:none; --col-hover-lift:none;   /* no lift, ever */
  --col-zoom:1.04; --col-speed:.6s;
  --col-img-filter:grayscale(1) contrast(1.05);
  --col-img-filter-hover:grayscale(0) contrast(1);  /* colour is the reward */
  --col-scrim:linear-gradient(to top,rgba(10,10,10,.78),rgba(10,10,10,0) 46%);
  --col-frame:1px solid rgba(255,255,255,.0); --col-frame-inset:10px;
  --col-pad:16px; --col-align:left;
  --col-title-font:800 clamp(15px,1.6vw,19px)/1.15 Inter,system-ui,sans-serif;
  --col-title-tt:uppercase; --col-title-ls:.06em;
  --col-go:#fff; --col-count-bg:#0a0a0a; --col-count-ink:#fff;
  --col-count-radius:0; --col-ph-bg:linear-gradient(150deg,#262626,#0a0a0a);
}
.theme-minimal .sv-col-tile:hover::after{border-color:rgba(255,255,255,.55)} /* frame draws in */
.theme-minimal .sv-col-go{font-size:11px; letter-spacing:.14em; text-transform:uppercase; opacity:.85}
.theme-minimal .sv-col-count{top:0; inset-inline-end:0; font-size:11px; letter-spacing:.1em}
```
Index number `01/02…` top-left via `counter` on the grid
(`.sv-col-tile::marker` no — use a `<span class="sv-col-idx">` only if
markup allows; otherwise skip, do not fake with nth-child content past 9).

### 4.2 Bold — neo-brutalist streetwear

```css
.theme-bold .sv-col-grid{
  --col-cols:3; --col-gap:22px; --col-ratio:4/5; --col-radius:0;
  --col-border:3px solid #0a0a0a;
  --col-shadow:8px 8px 0 #0a0a0a; --col-shadow-hover:12px 12px 0 #0a0a0a;
  --col-hover-lift:translate(-4px,-4px); --col-zoom:1.09; --col-zoom-rot:.6deg;
  --col-img-filter:saturate(1.15) contrast(1.08);
  --col-scrim:linear-gradient(to top,rgba(10,10,10,.82),rgba(10,10,10,0) 52%);
  --col-frame-bg:radial-gradient(rgba(10,10,10,.16) 1.2px,transparent 1.3px);
  /* halftone dots over photo: background-size set below */
  --col-pad:16px;
  --col-title-font:italic 900 clamp(24px,2.6vw,36px)/.98 Inter,system-ui,sans-serif;
  --col-title-tt:uppercase; --col-title-ls:-.01em;
  --col-go:var(--sv-accent,#ffd400);
  --col-count-bg:var(--sv-accent,#ffd400); --col-count-ink:#0a0a0a;
  --col-count-radius:0; --col-count-rot:3deg;
  --col-ph-bg:repeating-linear-gradient(45deg,#ffd400 0 18px,#f5c400 18px 36px);
  --col-ph-ink:rgba(10,10,10,.55);
}
.theme-bold .sv-col-tile::after{background-size:9px 9px; opacity:.5}
.theme-bold .sv-col-tile:nth-child(even){--col-shadow:8px 8px 0 var(--sv-accent,#ffd400);
  --col-shadow-hover:12px 12px 0 var(--sv-accent,#ffd400)}  /* alternate hard shadow */
.theme-bold .sv-col-label{background:linear-gradient(to top,rgba(10,10,10,.55),transparent)}
.theme-bold .sv-col-go{text-transform:uppercase; letter-spacing:.08em}
@media(max-width:640px){.theme-bold .sv-col-grid{--col-gap:14px}
  .theme-bold .sv-col-tile{box-shadow:5px 5px 0 #0a0a0a}}
```

### 4.3 Elegant — ivory atelier

```css
.theme-elegant .sv-col-grid{
  --col-cols:4; --col-gap:20px; --col-ratio:3/4.2;
  --col-radius:999px 999px 6px 6px;          /* arch */
  --col-border:1px solid rgba(166,124,46,.45);
  --col-shadow:0 18px 38px -22px rgba(62,52,40,.45);
  --col-shadow-hover:0 26px 48px -22px rgba(62,52,40,.55);
  --col-hover-lift:translateY(-3px); --col-zoom:1.06; --col-speed:.9s;
  --col-ease:cubic-bezier(.25,.6,.25,1);
  --col-img-filter:sepia(.18) saturate(.92) brightness(1.02);
  --col-img-filter-hover:sepia(.06) saturate(1) brightness(1.04);
  --col-scrim:linear-gradient(to top,rgba(43,35,24,.74),rgba(43,35,24,0) 50%);
  --col-frame:1px solid rgba(250,246,238,.65); --col-frame-inset:9px;
  --col-pad:20px 16px; --col-align:center;
  --col-title-font:italic 600 clamp(19px,2vw,25px)/1.2 'Playfair Display',Georgia,serif;
  --col-go:#e8cf9a;
  --col-count-bg:rgba(250,246,238,.92); --col-count-ink:#3e3428;
  --col-ph-bg:linear-gradient(165deg,#e9dfc9,#c9b285);
  --col-ph-ink:rgba(62,52,40,.4);
  --col-ph-font:italic 600 96px/1 'Playfair Display',Georgia,serif;
}
```
Double rule: label gets a centred gold rule above the title —
`.theme-elegant .sv-col-title::before{content:"";display:block;width:34px;height:1px;
margin:0 auto 8px;background:var(--sv-accent,#a67c2e)}`.
Count chip centred at arch top instead of corner:
`.theme-elegant .sv-col-count{top:16px;inset-inline:0;margin-inline:auto;width:max-content;
letter-spacing:.14em;text-transform:uppercase;font-size:10.5px}`.
Zoom transition duration 1.2s (slow atelier drift), no rotation.

### 4.4 Fresh — organic market

```css
.theme-fresh .sv-col-grid{
  --col-cols:4; --col-gap:18px; --col-ratio:4/5;
  --col-radius:44px 44px 44px 10px;          /* leaf */
  --col-border:0;
  --col-shadow:0 16px 34px -18px rgba(54,83,20,.45);
  --col-shadow-hover:0 24px 44px -18px rgba(54,83,20,.55);
  --col-hover-lift:translateY(-6px) rotate(-.6deg);
  --col-zoom:1.09; --col-zoom-rot:1deg;
  --col-img-filter:saturate(1.12) brightness(1.03);
  --col-scrim:linear-gradient(to top,rgba(26,46,5,.76),rgba(26,46,5,0) 54%);
  --col-frame:2px dashed rgba(255,255,255,.75); --col-frame-inset:10px; /* stitching */
  --col-pad:18px;
  --col-title-font:800 clamp(18px,2vw,23px)/1.15 'Trebuchet MS',Verdana,system-ui,sans-serif;
  --col-go:#d9f99d;
  --col-count-bg:var(--sv-accent,#65a30d); --col-count-ink:#fff;
  --col-count-radius:999px 999px 999px 4px; --col-count-rot:-5deg;  /* leaf badge */
  --col-ph-bg:linear-gradient(150deg,#bef264,#65a30d); --col-ph-ink:rgba(255,255,255,.5);
}
.theme-fresh .sv-col-tile:nth-child(even){border-radius:44px 44px 10px 44px} /* mirrored leaves */
.theme-fresh .sv-col-tile:nth-child(even):hover{transform:translateY(-6px) rotate(.6deg)}
.theme-fresh .sv-col-count{top:16px; inset-inline-start:16px; inset-inline-end:auto}
```

### 4.5 Dark Luxe — noir & champagne gold

```css
.theme-luxe .sv-col-grid{
  --col-cols:3; --col-gap:18px; --col-ratio:3/4; --col-radius:2px;
  --col-border:1px solid rgba(212,175,55,.35);
  --col-shadow:0 24px 50px -24px rgba(0,0,0,.85);
  --col-shadow-hover:0 30px 60px -24px rgba(0,0,0,.9),0 0 0 1px rgba(212,175,55,.55);
  --col-hover-lift:translateY(-4px); --col-zoom:1.07; --col-speed:.8s;
  --col-img-filter:brightness(.82) contrast(1.08) saturate(.9);
  --col-img-filter-hover:brightness(.96) contrast(1.05) saturate(1);
  --col-scrim:linear-gradient(to top,rgba(5,5,5,.92),rgba(5,5,5,.25) 48%,rgba(5,5,5,.35));
  --col-frame:1px solid rgba(212,175,55,.5); --col-frame-inset:12px;
  --col-pad:24px 18px; --col-align:center;
  --col-title-font:600 clamp(18px,2vw,24px)/1.25 'Playfair Display',Georgia,serif;
  --col-title-tt:uppercase; --col-title-ls:.22em;
  --col-go:var(--sv-accent,#d4af37);
  --col-count-bg:rgba(10,10,10,.72); --col-count-ink:var(--sv-accent,#d4af37);
  --col-count-radius:0;
  --col-ph-bg:radial-gradient(120% 90% at 50% 0%,#2a2416,#0a0a0a 70%);
  --col-ph-ink:rgba(212,175,55,.45);
  --col-ph-font:600 96px/1 'Playfair Display',Georgia,serif;
}
.theme-luxe .sv-col-tile:hover::after{inset:8px; border-color:rgba(212,175,55,.85)} /* frame closes in */
.theme-luxe .sv-col-count{border:1px solid rgba(212,175,55,.55); letter-spacing:.16em;
  text-transform:uppercase; font-size:10.5px}
.theme-luxe .sv-col-go{letter-spacing:.24em; text-transform:uppercase; font-size:11px}
```
Vignette is in the scrim (dark top edge too) — cinematic, not a bottom fade only.

### 4.6 Rose — romantic beauty boutique

```css
.theme-rose .sv-col-grid{
  --col-cols:4; --col-gap:18px; --col-ratio:4/5; --col-radius:34px;
  --col-border:1px solid rgba(236,72,153,.28);
  --col-shadow:0 18px 40px -20px rgba(157,23,77,.45);
  --col-shadow-hover:0 26px 52px -20px rgba(157,23,77,.6);
  --col-hover-lift:translateY(-6px); --col-zoom:1.08;
  --col-img-filter:saturate(1.08) brightness(1.04);
  --col-scrim:linear-gradient(to top,rgba(80,7,36,.78),rgba(80,7,36,0) 56%);
  --col-frame:1px solid rgba(255,255,255,.55); --col-frame-inset:10px;
  --col-pad:18px; --col-align:center;
  --col-title-font:italic 700 clamp(19px,2vw,24px)/1.2 'Playfair Display',Georgia,serif;
  --col-go:#fbcfe8;
  --col-count-bg:linear-gradient(120deg,#ec4899,#9d174d); --col-count-ink:#fff;
  --col-ph-bg:linear-gradient(155deg,#fbcfe8,#f472b6); --col-ph-ink:rgba(255,255,255,.55);
  --col-ph-font:italic 700 96px/1 'Playfair Display',Georgia,serif;
}
```
Glass label panel instead of bare text (Rose only): label inset from edges,
frosted — text turns deep rose on light glass, scrim stays for the photo:
```css
.theme-rose .sv-col-label{left:12px; right:12px; bottom:12px; padding:14px 16px;
  border-radius:22px; color:#500724; text-align:center;
  background:linear-gradient(150deg,rgba(255,255,255,.86),rgba(255,247,250,.62));
  border:1px solid rgba(255,255,255,.8);
  backdrop-filter:blur(12px) saturate(1.4); -webkit-backdrop-filter:blur(12px) saturate(1.4)}
.theme-rose .sv-col-go{color:var(--sv-primary,#9d174d)}
.theme-rose .sv-col-title::before{content:"♡"; display:block; font-size:13px;
  color:var(--sv-accent,#ec4899); margin-bottom:2px; font-style:normal}
```
Scalloped edge is *not* faked with masks (clips the focus ring/shadow);
the lace cue is the inset frame + glass panel. If a scallop is ever added,
it must be a decorative overlay, never `mask` on the tile.

### 4.7 Market — dense marketplace (new in redo)

Full-bleed but compact: more, smaller tiles; the count chip does real work
(catalogue size is a trust signal here), motion is fast and functional.

```css
.theme-market .sv-col-grid{
  --col-cols:6; --col-gap:12px; --col-ratio:1/1; --col-radius:8px;
  --col-border:1px solid #E2E8E5;
  --col-shadow:0 1px 2px rgba(16,24,40,.06);
  --col-shadow-hover:0 4px 16px rgba(16,24,40,.10);
  --col-hover-lift:translateY(-2px); --col-zoom:1.05; --col-speed:.16s;
  --col-ease:ease-out;
  --col-scrim:linear-gradient(to top,rgba(20,32,29,.82),rgba(20,32,29,0) 58%);
  --col-pad:10px 12px;
  --col-title-font:700 clamp(13px,1.2vw,15px)/1.2 Inter,system-ui,sans-serif;
  --col-go:#E8A317;
  --col-count-bg:#E8A317; --col-count-ink:#1D1600; --col-count-radius:4px;
  --col-ph-bg:linear-gradient(150deg,#0B5C4D,#083f34); --col-ph-ink:rgba(255,255,255,.4);
  --col-ph-font:800 56px/1 Inter,system-ui,sans-serif;
}
.theme-market .sv-col-count{top:8px; inset-inline-end:8px; font-size:11px; padding:4px 7px}
.theme-market .sv-col-go{font-size:12px}
@media(max-width:1024px){.theme-market .sv-col-grid{--col-cols:4}}
@media(max-width:640px){.theme-market .sv-col-grid{--col-cols:3; --col-gap:8px}
  .theme-market .sv-col-title{font-size:12.5px} .theme-market .sv-col-go{display:none}}
```
Mobile exception to §2: 3-across square tiles (density is the theme);
odd-last-tile span rule does not apply — a 3-col grid orphans less badly,
and tiles stay ≥100px wide at 360px. Title clamp drops to 2 lines still,
CTA hidden on mobile (whole tile is obviously tappable at this density).

### 4.8 Studio — bright room-first home (new in redo)

Tiles are rooms, not products: wide crops, flat colour, label as a solid
paper tag pinned bottom-left (no gradient scrim — photography stays bright).

```css
.theme-studio .sv-col-grid{
  --col-cols:3; --col-gap:16px; --col-ratio:4/3; --col-radius:6px;
  --col-border:1px solid #E3DDD2; --col-shadow:none; --col-shadow-hover:none;
  --col-hover-lift:none; --col-zoom:1.04; --col-speed:.35s;
  --col-img-filter:brightness(1.03) saturate(1.02);
  --col-scrim:none;                       /* tag carries legibility */
  --col-pad:0;
  --col-title-font:700 clamp(16px,1.7vw,20px)/1.15 Inter,system-ui,sans-serif;
  --col-go:#0E6B5C;
  --col-count-bg:#FFFCF7; --col-count-ink:#17201E; --col-count-radius:4px;
  --col-ph-bg:linear-gradient(150deg,#E9EFEA,#DCE9E6); --col-ph-ink:rgba(23,32,30,.3);
  --col-ph-font:800 72px/1 Inter,system-ui,sans-serif;
}
.theme-studio .sv-col-label{left:0; right:auto; bottom:0; max-width:82%;
  padding:12px 16px; color:#17201E; background:#FFFCF7;
  border-top:1px solid #E3DDD2; border-inline-end:1px solid #E3DDD2;
  border-start-end-radius:6px}
.theme-studio .sv-col-tile:hover .sv-col-label{background:#E9A426}  /* marigold tag */
.theme-studio .sv-col-tile:hover .sv-col-go{color:#1C1606}
.theme-studio .sv-col-count{top:10px; inset-inline-end:10px; border:1px solid #E3DDD2}
.theme-studio .sv-col-tile:nth-child(3n+2) .sv-col-label{background:#E9EFEA}
.theme-studio .sv-col-tile:nth-child(3n)   .sv-col-label{background:#F4EFE6}
@media(max-width:640px){.theme-studio .sv-col-grid{--col-cols:2; --col-gap:10px}
  .theme-studio .sv-col-tile{aspect-ratio:1/1}}
```
Alternate tag tints (sage/linen/paper) cycle by position so a wall of room
tiles reads as a modular system; hover always wins with marigold. First
tile may span 2 cols × 2 rows on desktop when count ≥4 (hero room) —
integrator opt-in via `.is-hero-first`, ratio then `8/6.15` to match grid.


## 5. Per-theme summary (QA checklist)

| Theme | Cols | Ratio | Shape | Label | Signature move |
|---|---|---|---|---|---|
| Minimal | 4 | 3/4 | square, 2px seams | bottom-left, uppercase | B/W → colour on hover, frame draws in, no lift |
| Bold | 3 | 4/5 | square, 3px border | bottom-left, italic 900 | hard offset shadow (alternating yellow), halftone, tilted chip |
| Elegant | 4 | 3/4.2 | arch | centred serif italic + gold rule | double frame, sepia→warm, 1.2s drift |
| Fresh | 4 | 4/5 | leaf, mirrored on even | bottom-left | dashed stitching, leaf count badge, playful tilt |
| Dark Luxe | 3 | 3/4 | 2px, gold hairline | centred, letterspaced caps | dark→lit on hover, gold frame closes in, vignette |
| Rose | 4 | 4/5 | 34px round | centred glass panel | ♡ above italic title, pink glow shadow |
| Market | 6 | 1/1 | 8px, hairline border | bottom-left, compact | amber count chip, 160ms functional motion, 3-across mobile |
| Studio | 3 | 4/3 | 6px, flat | paper tag bottom-left, no scrim | tag tints cycle sage/linen/paper, marigold on hover |

QA per theme, desktop + 390px phone: bright photo (white product shot) —
title/count/CTA still ≥4.5:1; long 3-line title clamps without pushing the
chip; 1/2/3/5-tile counts follow §2 quantity rules; no-image tile reads as
designed, not broken; keyboard focus ring visible against photo and page;
reduced-motion = fully static; RTL: chip flips via `inset-inline-*`, arrow
in "Shop now →" should mirror (`[dir=rtl] .sv-col-go{direction:ltr}` is
wrong — use `←` text swap or `transform:scaleX(-1)` on the arrow span only
if it is split into its own element).

## 6. Integration notes (for the integrator, not done here)

- Replace the three current renderings with the §1 contract:
  `components/categories-section.tsx` (+ delete its white-glass module CSS),
  `.ft-cats/.ft-cat` in `components/full-theme-home.tsx` + `full-themes.css`,
  and the `.product-card` reuse in `app/s/[storeSlug]/collections/page.tsx`
  (that page adds `.is-index` so descriptions show).
- Keep existing behaviour: hide zero-product collections on home, keep
  `aria-label` with count, keep `--i` stagger, keep lazy loading; first row
  on `/collections` may use `loading="eager"` for LCP.
- Image source priority unchanged: collection image → first product image →
  placeholder. Request/serve ≥800px wide crops (tile is full-bleed now;
  400px thumbs will look soft at 3-col Luxe/Bold sizes).
- Verify on a real phone per theme before calling it done — desktop
  screenshots have repeatedly missed mobile truth on this project.
