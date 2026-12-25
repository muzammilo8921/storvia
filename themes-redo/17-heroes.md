# 17 — Heroes: full-viewport variant per theme

Read-only inspection of `components/hero-section.tsx`, `app/globals.css`
(`.store-hero` + 6 `.theme-*` blocks), `lib/themes.ts`,
`app/s/[storeSlug]/storefront-home.css`, `app/responsive.css`, `app/optimize.css`.
No shared files edited. Spec only — integrator applies.

## Current state (why redo)

- One component, one layout for all themes: `.store-hero` flex, `align-items:flex-end`,
  `img.bg` absolute cover + `.shade` gradient + `.content` (eyebrow?, `h1`, `p`, CTA row).
  Themes only re-skin radius/shade/type — same bottom-left composition everywhere
  (elegant centers, rose adds glass panel; the rest are near-identical silhouettes).
- Boxed, not full-bleed: rendered inside `.container{max-width:1180px;padding:0 20px}`
  (minimal 1080, elegant 1120), so hero is a rounded card floating in page margins.
- Heights: base `min-height:420px`, themes 480–560px, mobile 400–440px
  (`responsive.css` 380px / `optimize.css` 320px fight the theme rules by import order).
  Merchant `settings.height`: small 300 / medium 420 / large 560 / full `calc(100vh - 120px)`
  — inline `minHeight`, so it beats every theme rule; unset hero = theme height.
- Inline styles that will fight a redo (fix in component when integrating):
  `marginBottom:44` on section; primary CTA `style={{background:theme.accent}}`
  (kills elegant transparent/gold-outline button, luxe gradient, bold border/shadow pairing);
  eyebrow pill hard-coded dark glass (`rgba(0,0,0,.25)`, white border) — wrong on
  minimal's light hero and elegant; `p` inline `fontSize:18;maxWidth:560`;
  `img` inline `objectPosition:center` (no per-theme focal point).
- Good, keep: settings contract (`eyebrow/buttonText/buttonLink/secondaryText/
  secondaryLink/align/height/overlay/hideButton`), `safeHref`, gradient fallback when
  no image, `fetchPriority=high` only for `type:'hero'`, decorative `alt=""`,
  section image overrides `theme.heroImage` (`/themes/<preset>.webp`).
- `hero-polish.css` is the platform homepage (`.sv-hero`), NOT storefront — untouched.
  `owner-themes100/theme-*-hero.css` are unimported drafts — ignore, do not layer.

## Shared full-viewport contract (all 6 themes)

Hero = first viewport, edge-to-edge. Banner/slideshow reuse keeps old boxed size —
gate everything below on a new `is-hero` class (component adds it when `s.type==='hero'`;
today hero/banner/slideshow are indistinguishable in CSS — that must change first).

```css
.store-hero.is-hero{
  /* break out of .container without restructuring markup */
  width:100vw; margin-left:calc(50% - 50vw); margin-right:calc(50% - 50vw);
  /* full viewport minus sticky header+announce already on screen;
     --sv-chrome set per theme below; svh = no mobile URL-bar jump */
  min-height:calc(100svh - var(--sv-chrome,108px));
  min-height:calc(100dvh - var(--sv-chrome,108px)); /* progressive */
  border-radius:0; margin-bottom:0; /* drop inline marginBottom:44 for is-hero */
  isolation:isolate;
}
@supports not (height:100svh){.store-hero.is-hero{min-height:calc(100vh - var(--sv-chrome,108px))}}
.store-hero.is-hero img.bg{object-position:var(--hero-focus,center)}
.store-hero.is-hero .content{
  width:min(1180px,100%); margin-inline:auto; /* copy aligns to container grid */
  padding:clamp(28px,6vh,72px) clamp(20px,5vw,56px);
  padding-bottom:max(clamp(36px,7vh,80px), env(safe-area-inset-bottom));
}
.store-hero.is-hero h1{font-size:clamp(40px,7.2vw,88px);line-height:1.02;text-wrap:balance}
.store-hero.is-hero p{font-size:clamp(16px,1.6vw,20px);line-height:1.55;max-width:34em;text-wrap:pretty}
@media(max-width:640px){
  .store-hero.is-hero{min-height:calc(100svh - var(--sv-chrome-m,96px))}
  .store-hero.is-hero h1{font-size:clamp(34px,11vw,48px)}
  .store-hero.is-hero .row .btn{flex:1 1 auto;justify-content:center;min-height:52px}
}
@media(prefers-reduced-motion:reduce){.store-hero.is-hero img.bg{animation:none;transform:none}}
```

Rules: merchant `height` setting still wins when explicitly set (small/medium/large
stay boxed-height but full-bleed width; `full` = the spec above). `align` setting
overrides theme default alignment. `overlay` (0–90) stacks above `.shade`, below
`.content` (add `z-index:1` to `.content`, overlay div `z-index:0` — today DOM order
saves it, make it explicit). No-image gradient fallback unchanged.
Scroll cue: optional `::after` chevron bottom-center, only when hero is exactly
viewport height, `animation` transform/opacity only, hidden reduced-motion + when
`align=center` content reaches bottom. Header stays sticky opaque per theme —
do NOT overlay transparent header on hero in this round (announce+header heights
vary per theme; overlay breaks minimal/elegant light headers over dark photos).

`--sv-chrome` per theme (announce ≈40 + header): minimal 100px (60 header),
bold 116px (76), elegant 108px, fresh 116px (64 pill + 10 top pad),
luxe 112px, rose 108px. Mobile `--sv-chrome-m`: subtract ~12px each.
Integrator: measure once in browser, adjust var — do not hard-code per breakpoint.

## Per-theme variants (distinct composition, not just recolor)

### 1. Minimal — split editorial, light
Layout: image right 55%, copy left on white. Shade becomes solid white panel:
`background:linear-gradient(90deg,#fff 0 45%,rgba(255,255,255,0) 62%)`, color `#111`,
`align-items:center`. Content `max-width:600px;margin-inline:0` (left-aligned to grid,
not centered). h1 weight 300, `clamp(40px,5.6vw,72px)`, letter-spacing `-.02em`;
eyebrow = plain uppercase micro-label, no pill (`border:0;background:none;color:#111;
letter-spacing:.32em`) — requires removing inline eyebrow style. CTA square black
(already theme `.btn`); secondary = underlined text link. `--hero-focus:70% center`
(subject right). Mobile: shade flips vertical `linear-gradient(rgba(255,255,255,.92),
rgba(255,255,255,.55) 70%,transparent)`, copy bottom-left, image full-bleed behind.

### 2. Bold — poster, bottom-left, hazard frame
Layout: full-bleed photo, copy anchored bottom-left, oversized type bleeding to edge.
Drop card border/shadow (full-bleed): replace with `border-bottom:6px solid #ffd400`.
Shade `linear-gradient(8deg,rgba(10,10,10,.92) 8%,rgba(10,10,10,.45) 55%,rgba(255,212,0,.18))`.
h1 italic 900 uppercase `clamp(52px,9vw,120px)`, `line-height:.92`,
`text-shadow:6px 6px 0 rgba(255,212,0,.9)`, `max-width:11ch`. Eyebrow = yellow tag:
`background:#ffd400;color:#0a0a0a;transform:skewX(-8deg);border:3px solid #0a0a0a;
border-radius:0`. CTA keeps hard shadow `6px 6px 0 #0a0a0a` (remove inline accent bg
or it flattens to yellow-on-yellow text risk). `--hero-focus:center 30%`.
Mobile h1 `clamp(44px,14vw,64px)`, shadow 4px.

### 3. Elegant — centered atelier frame
Layout: centered copy, double-rule inset frame over full-bleed image:
`outline:3px double rgba(166,124,46,.7);outline-offset:-18px` + inner hairline via
`.shade::after{inset:28px;border:1px solid rgba(233,217,184,.5)}`.
Shade `radial-gradient(70% 60% at 50% 45%,rgba(43,35,24,.35),rgba(43,35,24,.72))`
(vignette, keeps edges photographic). Content `text-align:center;max-width:760px`,
h1 Playfair 500 `clamp(44px,6.4vw,80px)`, `letter-spacing:.02em`; add fleuron rule
above eyebrow (`content:"— ❦ —"` on eyebrow `::before`, gold, matches h2 motif).
CTA transparent gold outline (blocked today by inline accent bg — must remove).
`--hero-focus:center 35%`. Mobile: outline-offset -10px, frame inset 16px.

### 4. Fresh — organic leaf curve
Layout: copy left-center; bottom edge curves into page bg `#f7fee7`:
`border-radius:0 0 120px 0` desktop / `0 0 64px 0` mobile (leaf corner, echoes card
radius 38) + `box-shadow:0 30px 60px rgba(54,83,20,.25)`. Shade
`linear-gradient(95deg,rgba(26,46,5,.85),rgba(54,83,20,.4) 55%,rgba(163,230,53,.10))`.
Remove hard-coded `h1::before "Fresh picks"` (fake eyebrow duplicates merchant
eyebrow) — style real eyebrow as lime pill `background:#bef264;color:#1a2e05;
border-radius:999px`. h1 900 `clamp(44px,7vw,84px)` color `#f7fee7`; CTA pill lime.
`--hero-focus:65% center`. Mobile shade vertical dark-bottom for contrast.

### 5. Luxe — cinematic noir, bottom-left letterbox
Layout: near-black cinematic: shade
`linear-gradient(0deg,rgba(5,5,5,.95) 0%,rgba(5,5,5,.35) 45%,rgba(5,5,5,.55) 100%)`
+ gold glow `radial-gradient(600px 320px at 18% 85%,rgba(212,175,55,.20),transparent 70%)`;
top+bottom gold hairlines (`border-block:1px solid rgba(212,175,55,.55)`), drop inset
outline (reads as card at full-bleed). Copy bottom-left, `align-items:flex-end`.
Eyebrow letterspaced gold `color:#d4af37;letter-spacing:.4em;background:none;border:0`
with 40px gold rule `::before`. h1 Playfair 500 `clamp(46px,6.8vw,84px)`
`letter-spacing:.03em` color `#faf7ee`; p italic `#e7e0cd`. CTA gold gradient
(theme `.btn`, needs inline accent bg removed). `--hero-focus:center 25%` (faces high,
copy low). Slow Ken Burns optional: `img.bg{animation:sv-kenburns 18s ease-out both}`
scale 1.08→1, reduced-motion off, transform-only.

### 6. Rose — glass panel over blush photo
Layout: copy inside frosted panel left-center (keep signature, scale up):
`.content{margin-left:clamp(20px,6vw,88px);max-width:620px;padding:clamp(28px,4vw,48px);
background:rgba(255,241,246,.16);border:1px solid rgba(251,207,232,.6);
border-radius:40px;backdrop-filter:blur(14px) saturate(1.2)}`, hero
`border-radius:0 0 56px 56px` (scallop-soft bottom into `#fff7fa`),
shade `linear-gradient(100deg,rgba(80,7,36,.72),rgba(157,23,77,.38) 55%,rgba(244,114,182,.15))`.
h1 Cormorant italic 600 `clamp(48px,7vw,88px)` `#fff7fa`. Eyebrow white glass pill
(current inline style actually fits here — still move to CSS). Forced-colors/no-blur
fallback: `@supports not (backdrop-filter:blur(1px)){.content{background:rgba(80,7,36,.55)}}`.
`--hero-focus:70% center`. Mobile: panel becomes bottom sheet —
`margin:auto 16px 20px;border-radius:32px`, shade vertical.

## Integration checklist (for whoever applies)

1. Component: add `is-hero` class for `type==='hero'`; drop inline `marginBottom`,
   CTA `background:theme.accent`, eyebrow/`p` inline styles (move to CSS, theme-scoped);
   keep settings/align/overlay logic. Banner/slideshow keep current boxed look.
2. CSS order: new hero rules after theme blocks in `globals.css`; delete/neutralize
   `.store-hero` height rules in `responsive.css:118` + `optimize.css:85` for
   `.is-hero` (specificity `.theme-x .store-hero.is-hero` beats both).
3. Verify per theme at 1440×900, 390×844, 360×740: hero fills first viewport exactly
   (next section not peeking >0px, no gap), copy contrast ≥4.5:1 on `/themes/*.webp`,
   merchant image swap + align/height/overlay settings still work, no horizontal
   scrollbar from `100vw` breakout (body `overflow-x:clip` guard if scrollbar present).
4. LCP: hero image stays `fetchPriority=high`; full-viewport crop wants ≥1920w source —
   check `/themes/*.webp` dimensions, upscale blur is the main visual risk.
