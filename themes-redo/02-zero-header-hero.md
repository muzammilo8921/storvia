# 02 — Zero-style: Announcement, Header, Full-Viewport Hero, Category Strip

Scope: storefront top-of-page only (announcement → header → hero → category strip).
Preset key: `zero` → wrapper class `.theme-zero` (existing convention in
`app/s/[storeSlug]/layout.tsx`). CSS-ready: every value below is final; the
integrator pastes §7 into one stylesheet (e.g. `app/s/[storeSlug]/theme-zero.css`)
and adds only the small markup/state hooks in §8. No other section is restyled here.

Design character (Zero Lifestyle–style retail): stark black/white, one loud
accent used sparingly, squared corners (radius 0–4px), uppercase micro-labels,
huge condensed-feel headline, edge-to-edge imagery, zero glass/blur/shadow
decoration. Minimal text: no explanation copy under any button, ever.

---

## 1. Tokens

```css
.theme-zero{
  --z-black:#0a0a0a; --z-ink:#111111; --z-white:#ffffff; --z-paper:#f6f6f4;
  --z-line:#e6e6e3;  --z-muted:#6f6f6c;
  --z-accent:var(--sv-accent,#e10600);      /* seller accent, default signal red */
  --z-announce-h:36px; --z-header-h:68px; --z-header-h-sm:56px;
  --z-gutter:clamp(16px,4vw,56px); --z-max:1440px;
  --z-ease:cubic-bezier(.22,1,.36,1); --z-dur:260ms;
}
```

- Fonts: inherit theme font stack; headline weight 800, `letter-spacing:-.02em`.
  Micro-labels: 11px/700, `letter-spacing:.18em`, uppercase.
- Radius: 0 on bars/hero/buttons; 4px only on category tiles + search field.
- Shadows: none except header-on-scroll hairline (§3) and tile hover (§6).

## 2. Announcement bar

Reuses existing `AnnouncementBar` (`components/announcement-bar.tsx`): rotating
messages (`|`/newline separated, max 5, 4s), arrows, dots, swipe, dismiss,
session-remembered, reduced-motion safe. Zero restyle only:

- Height `--z-announce-h` (36px), full-bleed, background `--z-black`,
  text `--z-white` (ignore `announcementBg/Fg` unless seller set them explicitly).
- Message: 11px, weight 700, uppercase, `letter-spacing:.16em`, centered,
  single line, ellipsis (never wraps, never grows the bar).
- Arrows/dismiss: 44×44px hit area inside the 36px bar via negative-margin
  trick already in module CSS; glyphs white at 70% → 100% on hover/focus.
- Dots: 4px squares (not circles), 6px gap, inactive `rgba(255,255,255,.35)`,
  active `--z-accent`. Hidden ≤640px (swipe + arrows remain).
- Not sticky: scrolls away; only the header sticks (§3).
- If `announcementOn===false` or empty: bar absent, hero math uses 0 (see §4).

## 3. Header

Layout (desktop ≥1024px), one row, height `--z-header-h`, white `--z-white`,
bottom hairline `1px solid var(--z-line)`:

```
[logo]   [nav: Shop · Categories · About · Contact]        [search] [account] [cart(0)]
```

- Inner: `max-width:var(--z-max)`, `padding-inline:var(--z-gutter)`, flex,
  `align-items:center`, gap 32px. Logo left, nav left-of-center (not centered),
  actions pushed right (`margin-left:auto`).
- Logo: image max-height 34px, max-width 180px, `object-fit:contain`; text-logo
  fallback 22px/800 uppercase `letter-spacing:.04em`, color `--z-ink`.
- Nav links: 13px/700 uppercase `letter-spacing:.12em`, color `--z-ink`,
  padding 10px 2px; underline grows left→right on hover/focus
  (`background-size:0 2px → 100% 2px`, `--z-accent`, `--z-dur var(--z-ease)`);
  current page: underline full, color `--z-black`. No dropdown chevron clutter:
  a collection dropdown, if present, is a plain white panel, hairline border,
  14px links, no shadow except `0 16px 32px rgba(0,0,0,.08)`.
- Icon actions: 44×44px buttons, 20px stroke icons (1.75px stroke, `--z-ink`),
  hover: background `--z-paper` square. Cart count: 16px min-width square badge,
  `--z-accent` bg, white 10px/800, top-right offset −2px; hidden at 0.
- Sticky: `position:sticky; top:0; z-index:60`. On scroll >8px add
  `.is-scrolled`: height shrinks to 56px (transition height `--z-dur`),
  border-color `--z-ink` at 12% + `box-shadow:0 1px 0 rgba(0,0,0,.06)`.
  No transparency/blur over hero — header is always solid white (Zero-style).
- Search: icon toggles a full-width white drawer under header (hairline top),
  input 48px, 16px font (prevents iOS zoom), square, 1px `--z-line` border,
  focus border `--z-black`; results list plain rows, no cards.

Mobile (≤1023px): height `--z-header-h-sm` (56px), grid `44px 1fr auto`:
`[☰] [logo centered] [search] [cart]`. Nav moves into left drawer:
width `min(84vw,340px)`, white, links 16px/700 uppercase, 52px rows,
hairline separators, close × top-right 44px, scrim `rgba(10,10,10,.45)`,
slide `transform:translateX(-100%)→0`, `--z-dur var(--z-ease)`; body scroll
locked while open; Esc/scrim closes; focus trapped, returns to ☰.
Account link lives at drawer bottom. Sticky + `.is-scrolled` same as desktop
(no height shrink on mobile).

## 4. Hero — full viewport

Reuses `HeroSection` (`.store-hero > img.bg + .shade + .content > h1/p/.row>.btn`)
with section settings `height:"full"`, default align left. Zero overrides:

- Size: `min-height:calc(100svh - var(--z-announce-h) - var(--z-header-h))`
  so announcement+header+hero exactly fill the first screen; `svh` (not `vh`)
  so mobile browser chrome doesn't crop the CTA. Fallback line first:
  `min-height:calc(100vh - 104px)`. Full-bleed: no side margins, no radius,
  `margin-bottom:0` (kills the component's inline 44px via `!important` in §7).
  If announcement absent, integrator sets `--z-announce-h:0px` on wrapper.
- Image: `img.bg` absolute inset 0, `object-fit:cover`,
  `object-position:center 30%` (faces/products stay in frame); seller
  `heroImage`/section image; no image → flat `--z-black` (not gradient).
  Art direction: desktop ≥1600×1000, mobile crop via `<picture>`/srcset
  900×1350 portrait if available; subject right-of-center on desktop
  (copy sits left), centered on mobile.
- Shade: left-to-right scrim only —
  `linear-gradient(90deg,rgba(0,0,0,.72) 0%,rgba(0,0,0,.45) 42%,rgba(0,0,0,0) 72%)`
  plus bottom fade `linear-gradient(0deg,rgba(0,0,0,.35),transparent 40%)`
  for the scroll cue. Seller `settings.overlay` still adds on top.
- Content: max-width 640px, `padding:clamp(24px,6vh,72px) var(--z-gutter)`,
  vertically centered, left aligned, white text.
  - Eyebrow (optional): micro-label, `--z-accent` square bullet `■` 8px +
    text, no pill/border/background (override component's pill inline style).
  - H1: `clamp(40px,6.2vw,84px)`, weight 800, `line-height:.98`,
    `letter-spacing:-.02em`, uppercase, `text-wrap:balance`, max 3 lines
    (clamp + ellipsis beyond), margin 14px 0.
  - Sub: 16–18px, `line-height:1.5`, `rgba(255,255,255,.85)`, max-width 46ch,
    max 2 lines clamp. Optional — hero works with headline + CTA only.
  - CTA row: gap 12px, margin-top 28px. Primary `.btn`: `--z-accent` bg,
    white, 14px/800 uppercase `letter-spacing:.1em`, padding 16px 34px,
    radius 0, min-height 52px; hover: bg `--z-black`, translateY(−2px);
    active: translateY(0). Secondary `.btn.secondary`: transparent,
    1.5px white border, white text; hover: white bg, black text.
    Labels ≤2 words ("Shop now", "New in"). Nothing under the buttons.
- Scroll cue: bottom-center, 11px uppercase "Scroll" + 1px×36px white line
  animating scaleY 0→1 loop 1.8s; hidden ≤640px and under reduced motion.
- Entrance: content children fade+rise 18px, staggered 90ms, 600ms
  `var(--z-ease)`, once; image slow scale 1.06→1 over 1.6s. No base
  `opacity:0` outside the keyframe fill (no-JS/reduced-motion = visible).

Mobile hero (≤767px): `min-height:calc(100svh - 36px - 56px)`;
scrim becomes bottom-up `linear-gradient(0deg,rgba(0,0,0,.78) 8%,rgba(0,0,0,.25) 55%,transparent 80%)`;
content anchored bottom (`justify-content:flex-end`), padding 20px 16px 28px;
H1 `clamp(34px,10.5vw,48px)`; sub 15px, 2-line clamp; CTA row full-width:
primary flex 1, secondary flex 1 if present, each min-height 52px.
Hero must never push CTA below the fold at 360×640 — test that size first.

## 5. Category strip

Directly under hero, on `--z-white`, `padding:28px 0 8px`. Two forms,
seller picks by data (existing `CategoriesSection`, filtered to count>0):

**A. Chip strip (default, text-only):** horizontally scrollable row of
category names — the Zero "shop by category" rail.
- Row: flex, gap 10px, `padding-inline:var(--z-gutter)`,
  `overflow-x:auto`, `scroll-snap-type:x proximity`, scrollbar hidden,
  edge fade mask on the right (`mask-image:linear-gradient(90deg,#000 92%,transparent)`).
- Chip: 44px min-height, padding 12px 20px, 1.5px solid `--z-ink`, radius 999px,
  13px/700 uppercase `letter-spacing:.1em`, white bg; hover/active: black bg,
  white text; count, if shown, is muted `· 12` suffix, never a badge.
- Optional leading label chip "Shop by category" — plain text, no border,
  muted, not a link. No heading/sub copy above the strip.

**B. Tile strip (when ≥3 categories have images):** same scroll rail,
tiles `flex:0 0 clamp(150px,22vw,240px)`, aspect 4/5, radius 4px,
image cover, name bar overlaid bottom (white 13px/800 uppercase on
`linear-gradient(0deg,rgba(0,0,0,.65),transparent)`), hover: image scale 1.05
(`--z-dur`), name underline accent. No description, no "Shop now →" text,
no count badge on tiles (aria-label keeps the count for screen readers).
- Desktop ≥1024px with ≤5 tiles: no scroll — grid `repeat(auto-fit,minmax(180px,1fr))`
  inside `--z-max` + gutter. >5 tiles: rail with prev/next square buttons
  (44px, hairline border) at right of the label row; scroll by one tile+gap.
- Mobile: tiles `flex-basis:42vw` (2.3 visible = clear scroll affordance),
  snap start, gap 12px, first tile aligned to 16px gutter.
- Empty/zero-product categories: section renders nothing (existing behavior);
  never show placeholder tiles or "0 products".

## 6. Motion, focus, a11y

- All transitions `var(--z-dur) var(--z-ease)`, transform/opacity/background only.
- `@media (prefers-reduced-motion:reduce)`: kill entrance, scroll cue,
  underline slide (instant), tile zoom; announcement rotation already handled.
- Focus-visible everywhere: `outline:2px solid var(--z-accent); outline-offset:2px`
  (on hero/dark: white outline + accent offset shadow). Never `outline:none` bare.
- Contrast: accent on white and white on accent must pass 4.5:1 for text;
  if seller accent fails, CTA text flips to `--z-black` (integrator checks once).
- Tap targets ≥44px; chips/tiles are single links; header icons have aria-labels;
  drawer `aria-expanded` on ☰, `role="dialog"` + label on drawer.
- RTL: use logical properties (`padding-inline`, `margin-inline-start`) so
  Urdu/RTL locales mirror header, hero copy, and strip automatically;
  hero scrim flips via `[dir=rtl]` gradient direction.

## 7. Paste-ready CSS

```css
/* theme-zero: announcement / header / hero / category strip */
.theme-zero{--z-black:#0a0a0a;--z-ink:#111;--z-white:#fff;--z-paper:#f6f6f4;
 --z-line:#e6e6e3;--z-muted:#6f6f6c;--z-accent:var(--sv-accent,#e10600);
 --z-announce-h:36px;--z-header-h:68px;--z-gutter:clamp(16px,4vw,56px);
 --z-max:1440px;--z-ease:cubic-bezier(.22,1,.36,1);--z-dur:260ms;background:var(--z-white)}
.theme-zero .announce{min-height:var(--z-announce-h);background:var(--z-black);color:var(--z-white);
 font-size:11px;font-weight:700;letter-spacing:.16em;text-transform:uppercase}
.theme-zero header.sv-header{position:sticky;top:0;z-index:60;height:var(--z-header-h);
 background:var(--z-white);border-bottom:1px solid var(--z-line);
 transition:height var(--z-dur) var(--z-ease),box-shadow var(--z-dur) var(--z-ease)}
.theme-zero header.sv-header.is-scrolled{height:56px;box-shadow:0 1px 0 rgba(0,0,0,.06)}
.theme-zero .sv-nav a{font-size:13px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;
 color:var(--z-ink);text-decoration:none;padding:10px 2px;
 background:linear-gradient(var(--z-accent),var(--z-accent)) left bottom/0 2px no-repeat;
 transition:background-size var(--z-dur) var(--z-ease)}
.theme-zero .sv-nav a:hover,.theme-zero .sv-nav a:focus-visible,
.theme-zero .sv-nav a[aria-current]{background-size:100% 2px}
.theme-zero .store-hero{position:relative;display:flex;align-items:center;overflow:hidden;
 margin-bottom:0!important;border-radius:0;background:var(--z-black);color:#fff;
 min-height:calc(100vh - var(--z-announce-h) - var(--z-header-h));
 min-height:calc(100svh - var(--z-announce-h) - var(--z-header-h))}
.theme-zero .store-hero img.bg{position:absolute;inset:0;width:100%;height:100%;
 object-fit:cover;object-position:center 30%}
.theme-zero .store-hero .shade{position:absolute;inset:0;background:
 linear-gradient(0deg,rgba(0,0,0,.35),transparent 40%),
 linear-gradient(90deg,rgba(0,0,0,.72),rgba(0,0,0,.45) 42%,transparent 72%)}
.theme-zero .store-hero .content{position:relative;z-index:1;max-width:640px;
 padding:clamp(24px,6vh,72px) var(--z-gutter)}
.theme-zero .store-hero h1{font-size:clamp(40px,6.2vw,84px);font-weight:800;line-height:.98;
 letter-spacing:-.02em;text-transform:uppercase;text-wrap:balance;margin:14px 0}
.theme-zero .store-hero p{color:rgba(255,255,255,.85);max-width:46ch;
 display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.theme-zero .store-hero .btn{background:var(--z-accent);color:#fff;border-radius:0;min-height:52px;
 padding:16px 34px;font-size:14px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;
 transition:background var(--z-dur) var(--z-ease),transform var(--z-dur) var(--z-ease)}
.theme-zero .store-hero .btn:hover{background:var(--z-black);transform:translateY(-2px)}
.theme-zero .store-hero .btn.secondary{background:transparent;color:#fff;border:1.5px solid #fff}
.theme-zero .store-hero .btn.secondary:hover{background:#fff;color:var(--z-black)}
.theme-zero .z-catstrip{display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x proximity;
 padding:28px var(--z-gutter) 8px;scrollbar-width:none}
.theme-zero .z-catstrip::-webkit-scrollbar{display:none}
.theme-zero .z-chip{flex:none;scroll-snap-align:start;display:inline-flex;align-items:center;
 min-height:44px;padding:12px 20px;border:1.5px solid var(--z-ink);border-radius:999px;
 font-size:13px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--z-ink);
 text-decoration:none;transition:background var(--z-dur) var(--z-ease),color var(--z-dur) var(--z-ease)}
.theme-zero .z-chip:hover,.theme-zero .z-chip:focus-visible{background:var(--z-black);color:#fff}
.theme-zero .z-tile{flex:0 0 clamp(150px,22vw,240px);aspect-ratio:4/5;border-radius:4px;
 overflow:hidden;position:relative;scroll-snap-align:start}
.theme-zero .z-tile img{width:100%;height:100%;object-fit:cover;transition:transform .5s var(--z-ease)}
@media(hover:hover){.theme-zero .z-tile:hover img{transform:scale(1.05)}}
@media(max-width:1023px){.theme-zero{--z-header-h:56px}}
@media(max-width:767px){
 .theme-zero .store-hero{align-items:flex-end}
 .theme-zero .store-hero .shade{background:linear-gradient(0deg,rgba(0,0,0,.78) 8%,rgba(0,0,0,.25) 55%,transparent 80%)}
 .theme-zero .store-hero .content{padding:20px 16px 28px;max-width:none;width:100%}
 .theme-zero .store-hero h1{font-size:clamp(34px,10.5vw,48px)}
 .theme-zero .store-hero .row{display:flex;gap:12px}
 .theme-zero .store-hero .row .btn{flex:1;text-align:center;padding-inline:12px}
 .theme-zero .z-tile{flex-basis:42vw}
 .theme-zero .announce .dots{display:none}}
@media(prefers-reduced-motion:reduce){
 .theme-zero *{transition:none!important;animation:none!important}
 .theme-zero .store-hero .btn:hover{transform:none}}
```

## 8. Integration notes (for the builder, not new features)

1. Add preset `zero` in `lib/themes.ts`: primary `#0a0a0a`, accent `#e10600`,
   background `#ffffff`, text `#111111`, radius `0`, headerStyle `zero`,
   cardStyle `flat`, heroImage `/themes/zero.webp`.
2. Header needs classes `sv-header` / `sv-nav` + scroll listener toggling
   `.is-scrolled` (>8px, passive, rAF-throttled) — only if not already present.
3. Hero: force `settings.height="full"` default for this preset; eyebrow pill
   inline styles in `hero-section.tsx` need a `.theme-zero` override or a
   class hook (inline style wins over §7 — add `className="z-eyebrow"`).
4. Category strip: add `z-catstrip`/`z-chip`/`z-tile` classes in
   `categories-section.tsx` (or map module classes in CSS); chip form when
   no category images, tile form when ≥3 have images.
5. Set `--z-announce-h:0px` inline on wrapper when announcement is off/empty.
6. QA sizes: 360×640, 390×844, 768×1024, 1440×900 — announcement+header+hero
   = exactly one screen, CTA visible without scroll, strip peeks next item
   on mobile, no horizontal page scroll, drawer/search/cart all reachable.
