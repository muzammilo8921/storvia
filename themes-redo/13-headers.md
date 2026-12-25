# 13 — Headers: a distinct header per theme (8 themes)

Spec only. No shared files edited. Integrator applies this in `components/store-chrome.tsx`,
`components/store-search.tsx`, `components/cart-drawer.tsx`, `app/globals.css` (theme blocks),
and `lib/themes.ts` / `lib/header-footer.ts` where noted.

## 0. Why this exists (current state, verified in code)

- 6 presets exist (`lib/themes.ts`): `minimal, bold, elegant, fresh, luxe, rose`.
  This redo targets **8 themes**; this spec keeps those 6 keys and adds 2 new ones:
  **`glass`** (light white-glass, Storvia's signature look) and **`playful`**
  (chunky rounded candy — kids/toys/snacks). If another redo doc names the 2 new
  themes differently, rename the keys; the header designs stand.
- Today all 6 share ONE header DOM with only 3 `headerStyle` values
  (`minimal | dark | centered | classic`) — Bold and Dark Luxe are both `dark`,
  Elegant and Rose both `centered`. Headers read as recolors, not designs.
- Real defects to fix while doing this:
  1. **Mobile has no nav.** `@media(max-width:820px){.nav{display:none}}` and the only
     fallback is an optional `mobile` menu rendered as a `<details>` row — if the seller
     never assigned one, phone shoppers cannot navigate at all. Every theme below gets a
     real hamburger + drawer, always, fed by the header menu (mobile menu overrides if set).
  2. **Search expands inline** (`minWidth:200`) inside the flex row → squeezes/overflows
     the header on phones. Search becomes an overlay/sheet (per-theme skin, §3).
  3. Dropdowns are `<details>` with inline styles: no hover-open, no Esc/outside close,
     no chevron rotation, unthemed white box on dark themes.
  4. Account is a bare text link; market/language selectors sit unstyled in the row.
     They move into a utility cluster (desktop) / drawer footer (mobile).

## 1. Shared contract (all 8 themes — build once, skin 8 ways)

### 1.1 DOM / component contract

`StoreHeader` renders one structure; theme variation is CSS + two data attributes.
No per-theme JSX forks except where a layout truly differs (noted per theme).

```html
<header class="header" data-theme="minimal" data-stuck="false">
  <div class="announce">…</div>                 <!-- optional, §1.4 -->
  <div class="container header-in">
    <button class="hdr-burger" aria-label="Open menu" aria-expanded aria-controls="hdr-drawer">…</button>
    <a class="logo" href="/s/<slug>">…</a>
    <nav class="nav" aria-label="Main navigation">…links / dropdown triggers…</nav>
    <div class="hdr-utils">
      [MarketSelector] [LanguageToggle]
      <button class="hdr-icon hdr-search-btn" aria-label="Search products">⌕ svg</button>
      <a class="hdr-icon hdr-account" href="/s/<slug>/account" aria-label="Account">svg</a>
      <CartDrawer trigger class="hdr-icon hdr-cart"> svg + <span class="cart-badge">n</span>
    </div>
  </div>
  <div class="hdr-search-sheet" role="search">…StoreSearch panel…</div>
  <div class="hdr-scrim" hidden></div>
  <aside id="hdr-drawer" class="hdr-drawer" aria-label="Menu">…</aside>
</header>
```

- `theme.headerStyle` becomes **derived from preset**, one value per theme:
  `minimal→rule`, `bold→hazard`, `elegant→masthead`, `fresh→pill`, `luxe→noir`,
  `rose→blush`, `glass→arc`, `playful→bubble`. Seller header editor keeps
  logo/sticky/announcement/cart/background/textColor overrides; it no longer offers a
  style picker that contradicts the theme (style = theme identity).
- Seller overrides still win for colour: `header.background` / `header.textColor`
  set `--hdr-bg` / `--hdr-fg`; every rule below uses the vars, never raw hex, except
  fixed accent decorations (hazard stripe, gold hairline) which use `--hdr-accent`.
- CSS vars set on `.header` per theme: `--hdr-bg, --hdr-fg, --hdr-accent, --hdr-line`
  (border colour), `--hdr-h` (bar height), `--hdr-radius`, `--hdr-shadow`.
- Icons: one inline-SVG set (search, account, cart, burger, chevron, close), 20px,
  `stroke:currentColor`, stroke-width varies per theme (1.5 elegant/luxe, 2 default,
  2.5 bold/playful). Replace the `⌕`/`☰` glyphs (inconsistent rendering, no weight control).
- Cart badge: hidden at 0, `99+` cap, pop animation on add (existing `bump` key) —
  skin per theme below. `aria-label` on trigger carries the count (already done).
- Wishlist: when enabled it is an icon in `.hdr-utils` (heart + count), NOT a nav link
  injected into the menu. Nav stays purely seller menu items.

### 1.2 Behaviour (identical logic, themed skin)

- **Sticky:** `header.sticky` (default true) → `position:sticky; top:0; z-index:50`.
  On scroll >8px set `data-stuck="true"`: bar shrinks to `--hdr-h-stuck`
  (transition height/padding 200ms), shadow/border strengthens, announcement bar
  scrolls away (it sits outside the sticky element or collapses to `max-height:0`).
  `sticky:false` → static, no shrink. Respect `prefers-reduced-motion`: no transitions.
- **Nav overflow:** desktop nav is `flex-wrap:nowrap; overflow:hidden` with JS-free
  guard: max 7 top-level items shown; extras collapse into a "More ▾" dropdown
  (server-side slice in `StoreHeader`). Long labels truncate at 18ch with ellipsis.
- **Dropdowns (desktop):** open on hover (fine pointer, 120ms intent delay) AND click;
  close on Esc, outside click, focus leaving. Panel: themed surface, 12px gap bridge
  (invisible `::before` so hover doesn't drop), chevron rotates 180°. 3rd level renders
  as indented group with small caps group label — no fly-out submenus.
- **Active link:** `aria-current="page"` from pathname match; themed indicator per theme.
- **Mobile breakpoint:** `≤900px` burger layout (nav + market/language hidden into drawer;
  search/account/cart icons stay). `≤480px` logo max-width 46vw, truncate.
  Touch targets ≥44×44 everywhere; `touch-action:manipulation`.
- **Mobile drawer:** slides from inline-start, `width:min(86vw,340px)`, scrim
  `rgba(0,0,0,.45)`, body scroll-lock, focus trap + Esc + return focus to burger,
  `padding-top:env(safe-area-inset-top)`. Contents, top→bottom: store name/logo row +
  close; search field (opens search sheet); nav tree (accordion for children, chevron,
  48px rows); divider; account / wishlist / track-order rows; market + language
  selectors; announcement text if set. Drawer skin per theme below.
- **Search:** trigger opens a sheet under the header (desktop: full-width panel
  anchored to header bottom; mobile: full-screen sheet, input autofocused,
  `enterKeyHint="search"`). Existing predictive logic unchanged (220ms debounce,
  recent searches, keyboard nav, `/search?q=` submit). Panel skin per theme.
  Esc/scrim closes; header row never reflows.
- **RTL / Urdu:** logical properties only (`inset-inline-start`, `margin-inline-end`,
  `border-inline-end`); drawer flips side automatically; chevrons mirror via
  `[dir=rtl] .chev{transform:scaleX(-1)}` where directional.
- **Long store names:** `.logo{max-width:min(38vw,320px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}`;
  logo image `max-height:44px` (masthead 56px), `width:auto`, seller `logoWidth` capped
  by the same max-width. Never wraps to two lines, never pushes icons off-screen.
- **Focus:** `:focus-visible{outline:2px solid var(--hdr-accent);outline-offset:2px}`
  on every interactive element; never `outline:none` without replacement.
- **Z-index scale:** header 50, dropdown 60, search sheet 70, scrim 80, drawer 90,
  cart drawer stays above all (existing). Announcement inside header flow, no z fight.
- **Transparent-over-hero:** NOT in this round (hero contrast per seller image is
  unknowable); every header has a solid/translucent themed surface. Revisit only with
  a per-store toggle + scrim gradient.

### 1.3 Announcement bar

Seller text + optional link (existing fields). One line, truncate, themed skin per
theme. Height 34–40px. If countdown bar also enabled, announcement hides (countdown
wins) — never stack two bars. Not sticky.

## 2. The 8 headers

Palette anchors are the existing preset colours in `lib/themes.ts`;
`glass`/`playful` palettes are proposed here.

### 2.1 Minimal — "the rule" (`headerStyle: rule`)

Editorial gallery: hairlines, micro-type, vast white. Layout: single row,
logo inline-start, nav centre-start, utils inline-end.

```
┌──────────────────────────────────────────────────────────────┐
│ STORENAME        SHOP  COLLECTIONS  ABOUT      ⌕  ♡  ◯  🛒² │
└──────────────────────────────────────────────────────────────┘  ← 1px #111 rule
```

- `--hdr-h:60px` (stuck 52), bg `rgba(255,255,255,.96)`, no blur, bottom `1px solid #111`.
- Logo: 15px/700, `letter-spacing:.32em`, uppercase. Nav: 11px/600, ls `.22em`, uppercase, gap 34.
- Hover/active: 1px underline offset 6px, draws in `transform:scaleX` 180ms. No colour change.
- Icons 18px stroke 1.5; badge = plain black square, white 10px numerals, radius 0.
- Announcement: white, 11px ls `.18em` uppercase, bottom hairline `#e5e5e5`.
- Dropdown: white, 1px `#111` border, radius 0, no shadow (offset `4px 4px 0 #111` on hover-open only — keep flat; shadow breaks the gallery feel). Items 12px uppercase ls `.14em`, 12px padding.
- Search sheet: full-width white, input is a bare bottom-rule field, 28px light type,
  placeholder "Search"; results as text rows with hairline separators, price right-aligned.
- Mobile: burger = two hairlines (not three). Drawer: full-height white, nav items
  13px uppercase ls `.2em`, 56px rows, hairline separators, index numerals `01 02…`
  in `#999` before each item. Close = `×` hairline circle.
- Cart drawer trigger unchanged; drawer skin: radius 0, hairlines (skin in cart spec).

```css
.theme-minimal .header{--hdr-h:60px;--hdr-bg:rgba(255,255,255,.96);--hdr-fg:#111;--hdr-accent:#111;--hdr-line:#111;background:var(--hdr-bg);border-bottom:1px solid var(--hdr-line);backdrop-filter:none}
.theme-minimal .logo{font-size:15px;font-weight:700;letter-spacing:.32em;text-transform:uppercase}
.theme-minimal .nav{gap:34px;font-size:11px;font-weight:600;letter-spacing:.22em;text-transform:uppercase}
.theme-minimal .cart-badge{background:#111;color:#fff;border-radius:0}
```

### 2.2 Bold — "hazard bar" (`headerStyle: hazard`)

Neo-brutalist streetwear: black bar, hazard-yellow base stripe, italic shout type.

```
┌──────────────────────────────────────────────────────────────┐
│ STORENAME!     SHOP  DROPS  SALE▾        [⌕] [◯] [🛒 2]     │  black
▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓  5px #ffd400
```

- `--hdr-h:76px` (stuck 64), bg `#0a0a0a`, fg white, bottom `5px solid #ffd400`, no blur.
- Logo: 27px/900 italic uppercase ls `-.5px`; logo image gets `3px solid #ffd400`, radius 0.
- Nav: 13px/800 uppercase ls `.08em`, gap 30. Hover: text `#ffd400` + 4px yellow
  underline block. Active: yellow block behind text (black text on `#ffd400`, padding 2px 6px).
  "Sale"-type badges (menu item badge): yellow tag, black 10px/900, slight `-2deg` rotate.
- Utils are boxed: 44px squares, `2px solid #fff`, hover fills yellow (icon turns black),
  active press translates 2px. Badge: yellow square, black numerals, overlaps corner `-6px`.
- Announcement: `#ffd400` strip, black 12px/900 uppercase, marquee ONLY if text >60 chars
  (pause on hover, off under reduced-motion).
- Dropdown: black panel, `3px solid #ffd400`, hard shadow `6px 6px 0 #ffd400`, radius 0;
  items 14px/800 uppercase, hover yellow bg black text.
- Search sheet: black panel, input `3px solid #fff` radius 0, big 20px/800 uppercase
  placeholder; result rows separated by 2px `#333` rules; prices yellow.
- Mobile: burger in yellow box (black lines). Drawer: black, full-height, nav 22px/900
  italic uppercase, each row bottom `2px solid #262626`, chevron yellow; footer rows
  boxed outline buttons. Scrim `rgba(0,0,0,.7)`.

```css
.theme-bold .header{--hdr-h:76px;--hdr-bg:#0a0a0a;--hdr-fg:#fff;--hdr-accent:#ffd400;background:var(--hdr-bg);color:#fff;border-bottom:5px solid var(--hdr-accent);backdrop-filter:none}
.theme-bold .logo{font-size:27px;font-weight:900;font-style:italic;text-transform:uppercase;letter-spacing:-.5px;color:#fff}
.theme-bold .hdr-icon{border:2px solid #fff;border-radius:0}
.theme-bold .hdr-icon:hover{background:#ffd400;color:#0a0a0a}
.theme-bold .cart-badge{background:#ffd400;color:#0a0a0a;border-radius:0}
```

### 2.3 Elegant — "atelier masthead" (`headerStyle: masthead`)

Ivory + antique gold, centred serif masthead over a nav row, double rules.
**Only theme with a two-row desktop header** (JSX variant: `header-in` column).

```
        ═══════════════════════════════════════════   double gold rule
              ⌕                                    ◯  ♡  🛒
                        S T O R E N A M E               Playfair, ls .22em
              SHOP ◆ COLLECTIONS ◆ ABOUT ◆ JOURNAL
        ═══════════════════════════════════════════
```

- Total height ~132px desktop; **stuck state collapses to one row** (logo left 20px,
  nav right, utils right, height 60) — masthead must not eat the viewport while scrolling.
  Implement: `.header[data-stuck=true] .header-in{flex-direction:row}` + hide nav-row
  separators; transition 250ms. This is the one layout that changes shape on scroll.
- bg `rgba(250,246,238,.97)`, `border-top/bottom:3px double #a67c2e`, fg `#3e3428`.
- Logo: Playfair 30px/500 ls `.22em` uppercase; image logo circular crop, 1px gold ring.
  Optional tagline slot under logo (store category, 10px ls `.3em` uppercase `#a67c2e`) —
  only if seller set it; never invent text.
- Nav row: 12px ls `.28em` uppercase `#6b5d43`, items separated by `◆` 6px gold
  (existing `a+a::before`). Hover: colour `#a67c2e`, letter-spacing widens `.28→.32em`.
- Utils sit on the top row corners (search inline-start; account/wishlist/cart inline-end),
  18px stroke 1.5 gold-brown. Badge: gold circle, ivory numerals.
- Announcement: ivory, italic Playfair 13px, centred, flanked by `—` rules.
- Dropdown: ivory panel, 1px gold border + inner offset outline (`outline:1px solid #e7dcc3; outline-offset:-5px`),
  radius 2, soft shadow; items 12px ls `.2em` uppercase centred.
- Search sheet: ivory, centred column max-width 640, input Playfair italic 24px with
  gold bottom rule; results two-column with arch thumbnails (radius `60px 60px 2px 2px`).
- Mobile: single row (burger | centred logo 20px | cart), double rule retained;
  search/account move into drawer. Drawer: ivory, centred nav Playfair 20px ls `.18em`,
  gold `◆` between items, accordion chevrons gold.

```css
.theme-elegant .header{--hdr-bg:rgba(250,246,238,.97);--hdr-fg:#3e3428;--hdr-accent:#a67c2e;background:var(--hdr-bg);border-top:3px double var(--hdr-accent);border-bottom:3px double var(--hdr-accent);backdrop-filter:none}
.theme-elegant .header-in{flex-direction:column;height:auto;padding:18px 20px 14px;gap:10px}
.theme-elegant .header[data-stuck="true"] .header-in{flex-direction:row;height:60px;padding:0 20px}
.theme-elegant .logo{font-family:'Playfair Display',Georgia,serif;font-size:30px;font-weight:500;letter-spacing:.22em;text-transform:uppercase}
.theme-elegant .cart-badge{background:#a67c2e;color:#faf6ee;border-radius:50%}
```

### 2.4 Fresh — "floating pill" (`headerStyle: pill`)

Organic market: header floats as a rounded pill over the seed-dot backdrop.
**Only floating header** — page top padding must reserve `--hdr-h + 24px`.

```
   ╭────────────────────────────────────────────────────────╮
   │ (leaf) Storename   Shop  Fresh  About    ⌕ ◯ [🛒 2]   │  pill, stitched edge
   ╰────────────────────────────────────────────────────────╯
```

- Wrapper: `position:sticky; top:12px; padding-inline:12px`; bar
  `max-width:1240px; margin-inline:auto; border-radius:999px; height:64px`
  (stuck 56, top 8), bg `rgba(255,255,255,.92)` blur 8, border `1.5px dashed #a3c585`
  (stitched), shadow `0 10px 30px rgba(54,83,20,.14)`.
- Logo: 20px/800 `#365314`, optional leaf dot `●` lime before name when text logo.
  Nav: 15px/600 `#365314`, gap 8, each link pill padding `8px 14px`, hover bg `#ecfccb`,
  active bg `#365314` white text. Radius 999 everywhere.
- Cart is a filled lime pill button (`#65a30d`, white icon + count text `2`),
  not icon+badge — the one theme where cart shows count inline. Search/account plain icons.
- Announcement: separate small pill centred above header (only when not stuck),
  `#365314` bg, `#f7fee7` text, radius 999, 12px/700.
- Dropdown: white radius 24, dashed border, items pill-hover `#ecfccb`, leaf bullet `❧`→ use SVG dot.
- Search sheet: detached rounded panel (radius 28) below pill, same dashed border;
  input radius 999 bg `#f7fee7`; result rows radius 16 hover `#f7fee7`.
- Mobile: pill stays (margin 10px), burger inside pill inline-start, logo centre-start,
  cart pill inline-end; search icon only if width ≥380 else in drawer.
  Drawer: slides as rounded sheet from inline-start with `border-radius:0 28px 28px 0`,
  cream bg `#f7fee7`, nav rows 17px/700 with lime dot markers.

```css
.theme-fresh .header{--hdr-h:64px;background:transparent;border:none;backdrop-filter:none;top:12px;padding-inline:12px}
.theme-fresh .header-in{max-width:1240px;margin-inline:auto;height:var(--hdr-h);background:rgba(255,255,255,.92);backdrop-filter:blur(8px);border:1.5px dashed #a3c585;border-radius:999px;box-shadow:0 10px 30px rgba(54,83,20,.14);padding-inline:22px}
.theme-fresh .nav a{padding:8px 14px;border-radius:999px;color:#365314;font-weight:600}
.theme-fresh .nav a:hover{background:#ecfccb}
.theme-fresh .hdr-cart{background:#65a30d;color:#fff;border-radius:999px;padding-inline:14px}
```

### 2.5 Dark Luxe — "noir line" (`headerStyle: noir`)

Near-black, champagne gold hairline, letterspaced serif, cinematic restraint.
Distinct from Bold: thin/thin/thin vs thick/thick/thick.

```
┌──────────────────────────────────────────────────────────────┐
│ S T O R E N A M E     SHOP   COLLECTIONS   ABOUT   ⌕ ◯ 🛒²  │  #111
└──────────────────────────────────────────────────────────────┘  1px gold gradient
```

- `--hdr-h:72px` (stuck 60), bg `rgba(17,17,17,.92)` blur 12, fg `#f5f5f4`,
  bottom border is a gold gradient hairline:
  `border-image:linear-gradient(90deg,transparent,#d4af37,transparent) 1` (fallback solid `#3a3220`).
- Logo: Playfair 19px ls `.34em` uppercase, gold `#d4af37` on hover only.
  Nav: 11px/600 ls `.26em` uppercase `#d6d3cd`, gap 38; hover gold; active gold with
  4px gold diamond under centre.
- Icons 18px stroke 1.5 `#e7e5e0`; badge: transparent with 1px gold ring, gold numerals.
- Announcement: black, 11px ls `.3em` uppercase gold text, centred.
- Dropdown: `#161616` panel, 1px `#2e2a1e` border, radius 2, deep shadow
  `0 24px 60px rgba(0,0,0,.6)`; items 12px ls `.2em` uppercase, hover gold + indent 4px.
- Search sheet: `#111` full-width, input Playfair 26px, gold bottom hairline,
  placeholder italic "Search the collection…"; results with 1px `#262626` separators.
- Mobile: burger = two gold hairlines; logo centred ls `.24em` 15px; cart inline-end.
  Drawer: `#111`, nav Playfair 22px ls `.14em` uppercase, gold hairline separators,
  footer utility rows small-caps `#a8a29e`.

```css
.theme-luxe .header{--hdr-h:72px;--hdr-bg:rgba(17,17,17,.92);--hdr-fg:#f5f5f4;--hdr-accent:#d4af37;background:var(--hdr-bg);color:var(--hdr-fg);backdrop-filter:blur(12px);border-bottom:1px solid #3a3220}
.theme-luxe .logo{font-family:'Playfair Display',Georgia,serif;font-size:19px;letter-spacing:.34em;text-transform:uppercase}
.theme-luxe .nav{gap:38px;font-size:11px;font-weight:600;letter-spacing:.26em;text-transform:uppercase;color:#d6d3cd}
.theme-luxe .nav a:hover{color:#d4af37}
.theme-luxe .cart-badge{background:transparent;border:1px solid #d4af37;color:#d4af37;border-radius:50%}
```

### 2.6 Rose — "blush centre" (`headerStyle: blush`)

Romantic beauty: centred italic serif logo, heart-separated nav, scalloped lace edge.
Centred like Elegant but soft/round/glowing vs gold/double-rule/formal — and nav sits
**below** logo on desktop only ≥1100px; 901–1099px single row (logo start, nav centre).

```
              ♡  S t o r e n a m e  ♡        italic serif, pink gradient text
        Shop ♡ New In ♡ Bestsellers ♡ About      ⌕  ◯  🛒²
   ∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿   scalloped lace edge
```

- Height auto (~104px two-row; stuck → single row 60px, logo start). bg
  `rgba(255,247,250,.94)` blur 10, fg `#500724`.
- Lace edge: bottom scallop via radial-gradient mask strip 10px tall in `#fbcfe8`
  (pure CSS: `background:radial-gradient(circle at 10px -4px,transparent 12px,#fbcfe8 13px)` tiled 20px) — decorative `::after`, `pointer-events:none`.
- Logo: Playfair italic 28px, gradient text `#9d174d→#ec4899` (`background-clip:text`,
  solid `#9d174d` fallback), flanked by small heart SVGs `#f472b6`.
- Nav: 14px/600 `#831843`, separator heart 10px `#f9a8d4` between items;
  hover: text `#db2777` + soft pill bg `#fce7f3` radius 999. Active: gradient pill white text.
- Icons in soft circles: 40px, bg white, shadow `0 4px 14px rgba(236,72,153,.18)`;
  badge gradient `#ec4899→#f472b6` white numerals, radius 999.
- Announcement: gradient strip `#ec4899→#f472b6`, white 12.5px/700, centred, heart bullets.
- Dropdown: white radius 20, shadow pink-tinted, items 14px/600 hover bg `#fff1f2`.
- Search sheet: blush panel radius `0 0 28px 28px`, input radius 999 border `#f9a8d4`,
  focus ring pink glow; result thumbs radius 14.
- Mobile: single row burger | centred logo 21px | cart circle; lace edge kept.
  Drawer: `#fff7fa`, nav italic serif 20px `#831843`, heart markers, rounded 0 24 24 0.

```css
.theme-rose .header{--hdr-bg:rgba(255,247,250,.94);--hdr-fg:#500724;--hdr-accent:#ec4899;background:var(--hdr-bg);backdrop-filter:blur(10px);border-bottom:none}
.theme-rose .header::after{content:"";position:absolute;inset-inline:0;bottom:-9px;height:10px;background:radial-gradient(circle at 10px -4px,transparent 12px,#fbcfe8 13px);background-size:20px 10px;pointer-events:none}
.theme-rose .logo{font-family:'Playfair Display',Georgia,serif;font-style:italic;font-size:28px;color:#9d174d}
.theme-rose .hdr-icon{background:#fff;border-radius:50%;box-shadow:0 4px 14px rgba(236,72,153,.18)}
.theme-rose .cart-badge{background:linear-gradient(135deg,#ec4899,#f472b6);color:#fff;border-radius:999px}
```

### 2.7 Glass — "arc bar" (`headerStyle: arc`) ★ new theme

Storvia signature light white-glass: frosted bar, ARC-style pill nav cluster,
green-texture primary action. Palette: bg `#f6f8f7`, ink `#0f1f1a`, accent `#0e9f6e`
(green), glass white `rgba(255,255,255,.66)`.

```
┌──────────────────────────────────────────────────────────────┐
│ ◐ Storename     ╭──────────────────────╮    ⌕  ◯  [🛒 2]    │
│                 │ Shop  Collections  About│   frosted pill   │
│                 ╰──────────────────────╯                     │
└──────────────────────────────────────────────────────────────┘  glass, hairline + inner highlight
```

- `--hdr-h:68px` (stuck 58), bg `rgba(255,255,255,.66)` `backdrop-filter:blur(18px) saturate(1.4)`,
  border-bottom `1px solid rgba(15,31,26,.08)`, inset top highlight
  `box-shadow:inset 0 1px 0 rgba(255,255,255,.9), 0 8px 32px rgba(15,31,26,.06)`.
  Fallback (no backdrop-filter): bg `rgba(255,255,255,.94)` via `@supports`.
- Logo: 19px/800 ls `-.02em` ink; logo mark slot = 32px glass squircle radius 10.
- Nav is a **centred frosted pill cluster**: container bg `rgba(255,255,255,.55)`,
  border `1px solid rgba(15,31,26,.07)`, radius 999, padding 4; links 14px/600 padding
  `8px 16px` radius 999; hover bg white + shadow-sm; active bg ink `#0f1f1a` white text.
- Cart = green pill button (gradient `#0e9f6e→#0b7a55`, white icon+count, radius 999,
  shadow `0 6px 18px rgba(14,159,110,.35)`); search/account glass circles 40px.
- Announcement: ink strip `#0f1f1a`, white 12.5px/600, green dot separators.
- Dropdown: glass panel radius 18, blur 20, border hairline, shadow
  `0 24px 48px rgba(15,31,26,.14)`; items 14px/550 radius 10 hover bg `rgba(14,159,110,.08)`.
- Search sheet: glass panel radius `0 0 24px 24px`; input radius 14 bg white/80,
  focus ring `0 0 0 3px rgba(14,159,110,.25)`; results glass rows.
- Mobile: bar stays full-width glass; burger glass circle, logo start, cart pill end
  (count only). Drawer: frosted white `rgba(255,255,255,.86)` blur 24, radius
  `0 24px 24px 0`, nav rows 16px/650 with glass pill hover, utility rows as glass cards.

```css
.theme-glass .header{--hdr-h:68px;--hdr-fg:#0f1f1a;--hdr-accent:#0e9f6e;background:rgba(255,255,255,.66);backdrop-filter:blur(18px) saturate(1.4);border-bottom:1px solid rgba(15,31,26,.08);box-shadow:inset 0 1px 0 rgba(255,255,255,.9),0 8px 32px rgba(15,31,26,.06)}
.theme-glass .nav{gap:2px;background:rgba(255,255,255,.55);border:1px solid rgba(15,31,26,.07);border-radius:999px;padding:4px}
.theme-glass .nav a{padding:8px 16px;border-radius:999px;font-size:14px;font-weight:600}
.theme-glass .nav a[aria-current="page"]{background:#0f1f1a;color:#fff}
.theme-glass .hdr-cart{background:linear-gradient(135deg,#0e9f6e,#0b7a55);color:#fff;border-radius:999px;box-shadow:0 6px 18px rgba(14,159,110,.35)}
```

### 2.8 Playful — "bubble bar" (`headerStyle: bubble`) ★ new theme

Chunky candy: thick rounded shapes, sticker shadows, bouncy micro-motion.
Palette: bg `#fff8ec`, ink `#26221c`, accent coral `#ff5d47`, secondary `#ffb703`, teal `#2ec4b6`.

```
┌──────────────────────────────────────────────────────────────┐
│ (★) Storename!   [Shop] [Toys] [Sale]      (⌕) (◯) (🛒2)   │  cream, wavy bottom
└∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿┘  coral wave
```

- `--hdr-h:72px` (stuck 62), bg `#fff8ec`, bottom wave edge: SVG/radial scallop strip
  12px in coral (same technique as Rose, larger radius, solid colour).
- Logo: 24px/900 ls `-.01em`, slight `-1.5deg` rotate on text logo, star/sparkle mark;
  each letter never coloured individually (seller name stays readable).
- Nav links are sticker pills: bg white, `2px solid #26221c`, radius 999,
  shadow `0 3px 0 #26221c`, 14.5px/800, padding `8px 16px`; hover lifts
  `translateY(-2px)` shadow `0 5px 0`; active/press `translateY(2px)` shadow `0 1px 0`,
  bg `#ffb703`. Alternate pill tints cycle coral/yellow/teal at 14% bg on hover only.
- Icons: 44px circles, `2px solid #26221c`, bg white, shadow `0 3px 0 #26221c`;
  cart bg coral white icon; badge yellow circle black numerals `2px solid #26221c`,
  pop animation overshoots (`cubic-bezier(.34,1.8,.64,1)`).
- Announcement: teal strip, white 13px/800, star separators, slight wave bottom.
- Dropdown: white radius 20, `2px solid #26221c`, shadow `0 6px 0 rgba(38,34,28,.9)`;
  items 15px/700 radius 12 hover bg `#fff1d6`.
- Search sheet: cream panel radius `0 0 24px 24px`, input radius 999 `2px solid #26221c`
  shadow `0 3px 0 #26221c`, placeholder "What are you looking for?".
- Mobile: burger sticker circle, logo centre, cart circle end. Drawer: cream,
  radius `0 28px 28px 0`, nav rows as full-width sticker pills stacked gap 10,
  accordion children indented pills. Bounce transitions off under reduced-motion.

```css
.theme-playful .header{--hdr-h:72px;--hdr-bg:#fff8ec;--hdr-fg:#26221c;--hdr-accent:#ff5d47;background:var(--hdr-bg);border-bottom:none}
.theme-playful .logo{font-size:24px;font-weight:900;transform:rotate(-1.5deg)}
.theme-playful .nav{gap:10px}
.theme-playful .nav a{background:#fff;border:2px solid #26221c;border-radius:999px;box-shadow:0 3px 0 #26221c;padding:8px 16px;font-weight:800}
.theme-playful .nav a:hover{transform:translateY(-2px);box-shadow:0 5px 0 #26221c}
.theme-playful .hdr-icon{background:#fff;border:2px solid #26221c;border-radius:50%;box-shadow:0 3px 0 #26221c}
.theme-playful .cart-badge{background:#ffb703;color:#26221c;border:2px solid #26221c;border-radius:50%}
```

## 3. Search & cart — cross-theme summary

| Theme | Search trigger → sheet | Cart trigger | Badge |
|---|---|---|---|
| Minimal | icon → full-width rule field, 28px light | icon | black square |
| Bold | boxed icon → black panel, 3px borders | boxed icon | yellow square, corner overlap |
| Elegant | icon (top row) → ivory centred, italic serif | icon (top row) | gold circle |
| Fresh | icon in pill → dashed rounded panel | **lime pill, count inline** | — (inline) |
| Dark Luxe | icon → noir panel, gold hairline | icon | gold ring, transparent |
| Rose | soft circle → blush rounded sheet | soft circle | pink gradient pill |
| Glass | glass circle → frosted sheet | **green pill, count inline** | — (inline) |
| Playful | sticker circle → cream sheet, thick border | coral sticker circle | yellow sticker circle |

Cart drawer itself keeps existing behaviour (free-shipping bar, qty steppers, undo
clear, checkout CTA); only its surface skin follows the theme radius/border/shadow
tokens above. Search predictive behaviour unchanged; only panel skin + placement change.

## 4. Mobile nav — cross-theme summary

All themes: burger ≤900px, drawer from inline-start, scrim, focus trap, accordion
children, account/wishlist/track + market/language in drawer footer. Distinct skins:
Minimal indexed hairline list · Bold black italic shout list · Elegant centred serif
with ◆ · Fresh cream rounded sheet, lime dots · Luxe noir serif, gold hairlines ·
Rose blush italic, hearts · Glass frosted sheet, glass cards · Playful stacked
sticker pills. **No bottom nav bar in any theme** (rejected by owner on phone).

## 5. Implementation checklist for the integrator

1. `lib/themes.ts`: add `glass` + `playful` presets; set each preset's `headerStyle`
   to its unique value (§1.1). `lib/header-footer.ts`: no schema change.
2. `components/store-chrome.tsx`: new DOM contract (§1.1) — burger, utils cluster,
   drawer, scrim, search-sheet mount, `data-theme`/`data-stuck`, More-overflow slice,
   wishlist as icon. Keep menu resolution (`normalizeMenus`, typed links, badges,
   external/newTab) and i18n labels exactly as-is.
3. `components/store-search.tsx`: render into sheet; trigger button separated from
   panel; keep debounce/recent/keyboard logic untouched.
4. `components/cart-drawer.tsx`: trigger accepts theme class; badge skin via CSS vars;
   count-inline variant for Fresh/Glass.
5. `app/globals.css`: replace the 6 `.theme-* .header` blocks with §2 rules; add
   shared `.hdr-*` base (drawer, scrim, sheet, focus, reduced-motion, RTL) once.
   Delete `@media(max-width:820px){.nav{display:none}}` in favour of the 900px burger rule.
6. Announcement/countdown: render one bar max (§1.3); announcement outside sticky area.
7. Verify per theme at 360 / 390 / 768 / 1024 / 1440px: long store name (40 chars),
   logo image wide + tall, 10 nav items with 3-level children, cart count 0/1/99+,
   Urdu RTL, keyboard-only (tab order: burger→logo→nav→utils; Esc closes
   dropdown/sheet/drawer), reduced-motion, seller bg/text overrides on every theme.
8. Editor preview (`shopify-theme-editor`) must render the same header component —
   no second header implementation to drift.
