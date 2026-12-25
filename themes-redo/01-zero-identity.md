# 01 — "Zero" theme identity (Storvia themes redo, agent 1/30)

Status: spec only. No shared app files edited. All CSS below is scoped to
`.theme-zero` and ready to paste into `app/s/[storeSlug]/full-themes.css`
(or a new `theme-zero.css` imported after it — after, so it wins on equal
specificity without `!important`).

## 0. Ground truth from the code (read-only inspection, 24 Dec 2026)

- Storefront root (`app/s/[storeSlug]/layout.tsx:41`):
  `<div class="sv-storefront cardstyle-<x> theme-<preset> headerstyle-<x>">`
  with inline `background/color/fontFamily/fontSize` and CSS vars
  `--sv-radius`, `--sv-accent`, `--sv-primary`, `--sv-surface`, `--sv-muted`,
  `--sv-button-text`. **Inline styles beat stylesheet rules**, so the preset
  tokens (§3) must carry the dark background/text/font; CSS alone cannot
  repaint the root. Layout also injects `.sv-storefront .card{background:<surface>}`,
  `.muted{color:<muted>}`, heading font/weight/size — tokens must agree.
- Page shell: `<main class="container">` (max-width 1180px, padding 0 20px,
  14px ≤480px) with inline `paddingTop:28px;paddingBottom:20px`. A
  "separate website" feel therefore needs full-bleed breakouts (§5.1).
- Header/footer (`components/store-chrome.tsx`): `.header > .container.header-in`
  (`.logo`, `.nav`, `.pill`, `.row`), `.sv-mobile-menu`, `.footer > .container`.
  Base `.header` is sticky, white-glass; `.footer` is `#111827`, margin-top 70px.
- Home DOM (`components/full-theme-home.tsx`): `.ft-home.ft-<preset>` →
  `.ft-hero.ft-reveal` (`.ft-hero-img`, `.ft-hero-shade`, `.ft-hero-copy` >
  `.ft-kicker`, `h1`, `.ft-sub`, `.ft-cta` > `.ft-btn` + `.ft-btn.ft-btn-ghost`),
  `.ft-marquee > .ft-marquee-track > .ft-marquee-set > span > i`,
  `.ft-sec` (`.ft-head > h2 + a`, `.ft-cats > a.ft-cat > img + span`),
  `.ft-sec` (`.ft-grid > .ft-cell > .product-card`),
  `.ft-banner` (`.ft-banner-img`, `.ft-banner-copy`),
  `.ft-sec > .ft-quotes > figure.ft-quote` (`.ft-stars`, `blockquote`, `figcaption`),
  `.ft-news` (`.ft-news-inner`, `.ft-news-row > .input + .ft-btn`).
  Seller custom sections render after `.ft-home` inside the same `.container`.
- Product card (`components/product-card.tsx`): `.product-card` (inline
  `position:relative`) > wishlist span (absolute, inline), QuickView,
  `a > img + .product-body` (`b` title, `.muted` short desc, `.muted > .stars`
  rating, `.row > b` price with **inline `color: accent`** + `s.muted`
  compare-at + `.pill` "Sold out"). Price colour comes from the accent token,
  not CSS — another reason tokens matter.
- Base globals to override: `.btn` (#111827, radius 12px, hover #6d28d9),
  `.input` (white, radius 12px), `.pill` (lavender #ede9fe/#6d28d9),
  `.product-card` (white, 1px #eceaf4, radius var(--sv-radius), img h 240px),
  `.footer` margin-top 70px.
- `.theme-zero` does not exist yet: presets are hard-coded as
  `minimal|bold|elegant|fresh|luxe|rose` in `lib/themes.ts` (THEME_PRESETS),
  `components/full-theme-home.tsx:28`, `components/owner-themes.tsx:18`,
  `app/api/dashboard/[slug]/theme-update/route.ts:32` (BUILTIN),
  `app/docs/themes/page.tsx:15`. Integration checklist in §9.

## 1. Identity — inspired by, never copied

Reference vibe (Zero Lifestyle-style Pakistani audio/wearables D2C): a dark,
high-energy gadget storefront — near-black canvas, one hot signal colour,
oversized condensed-feeling uppercase headlines, product floating on glow,
spec-strip marquee, dense product grid, sale urgency. We take the *genre
grammar* only:

- **Do not copy**: their logo/name treatment, product photos, copy, slogans,
  exact colour values, icons, or layout pixel-for-pixel. Display name for
  the preset: **"Volt"** (key stays `zero`); hero art is our own generated
  `/themes/zero.webp` (generic earbuds/watch on black with orange rim light,
  no branding). All section copy stays the seller's existing theme fields
  (`heroTitle`, `heroText`, store name) — no new hard-coded claims.
- One-line identity: *"Blackout tech store: matte black, signal orange,
  huge uppercase type, glowing product stage, zero decoration that isn't
  a spec, a price, or a button."*
- Signature devices (ours): (a) orange "charge bar" — a 3px gradient rule
  with a glowing tip under every section head; (b) corner ticks on cards
  (1px L-brackets via gradients) instead of soft shadows; (c) mono-spaced
  spec labels (`.ft-kicker`, prices' compare-at, marquee) like a datasheet;
  (d) diagonal 8° orange slash behind hero copy. These read "tech D2C"
  without resembling any one brand's assets.

## 2. Palette

| Token | Value | Use |
|---|---|---|
| `--z-bg` | `#0a0a0b` | page canvas (preset `background`) |
| `--z-bg-2` | `#101013` | alternating section band / footer |
| `--z-surface` | `#16161a` | cards, inputs (preset `surface`) |
| `--z-surface-2` | `#1e1e24` | hover / raised card |
| `--z-ink` | `#f5f5f2` | headings/body (preset `text`) |
| `--z-soft` | `#a7a7ad` | secondary text (preset `muted`) |
| `--z-line` | `rgba(245,245,242,.12)` | hairlines, card borders |
| `--z-signal` | `#ff5c00` | THE accent (preset `accent` + `primary`) |
| `--z-signal-2` | `#ffb300` | gradient partner (charge bar, stars) |
| `--z-signal-ink` | `#140a02` | text on orange (preset `buttonText` stays `#ffffff` for `.btn`; `.ft-btn` overrides to this — see §6) |
| `--z-good` | `#22c55e` | in-stock / success only |
| `--z-bad` | `#ef4444` | sold out / errors only |

Rules: orange is rationed — CTA, price, charge bar, active states, marquee
separators. Never orange body text, never orange backgrounds larger than a
button/badge. Contrast: `#f5f5f2` on `#0a0a0b` ≈ 18:1; `#a7a7ad` on
`#0a0a0b` ≈ 8.4:1; `#140a02` on `#ff5c00` ≈ 6.9:1; white on `#ff5c00`
≈ 3.0:1 (fails AA for text — hence dark text on orange buttons).
Seller recolouring: if seller changes accent in editor, theme follows via
`--sv-accent`; `--z-signal` is defined as `var(--sv-accent,#ff5c00)` so the
whole identity re-tints from one token. Gradient partner stays amber.

## 3. Preset tokens (for `lib/themes.ts` THEME_PRESETS entry)

```ts
{key:'zero',name:'Volt',desc:'Blackout tech store: matte black, signal-orange CTAs, huge uppercase type, glowing product stage, datasheet spec labels.',
 theme:{preset:'zero',primary:'#ff5c00',accent:'#ff5c00',background:'#0a0a0b',
 text:'#f5f5f2',font:"Inter, system-ui, sans-serif",headingFont:"Inter, system-ui, sans-serif",
 headingWeight:900,headerStyle:'dark',cardStyle:'sharp',radius:14,
 surface:'#16161a',muted:'#a7a7ad',buttonText:'#ffffff',bodySize:16,
 heroImage:'/themes/zero.webp'}}
```

(Field set mirrors existing presets + `defaultTheme` in `lib/utils.ts`;
integrator: confirm `sanitizeColorsFonts` passes `surface/muted/buttonText/
headingFont` through — layout already consumes them.)

## 4. Typography

- Family: Inter (already loaded via `googleFontsHref(t.font,t.headingFont)`);
  no new font dependency. Mono accents: `ui-monospace,"SF Mono",Menlo,Consolas,monospace`.
- Display (`h1`, `.ft-banner-copy h2`): weight 900, uppercase,
  `letter-spacing:-.01em`, `line-height:.98`, size
  `clamp(40px,7.2vw,84px)` hero / `clamp(30px,4.6vw,54px)` banner.
  Uppercase via CSS only (seller text unchanged for SEO/screen readers).
- Section heads (`.ft-head h2`): 900 uppercase `clamp(26px,3.8vw,42px)`,
  with charge bar under (§6). "View all →" link: mono 12px uppercase
  orange, underline offset 4px on hover.
- Kicker (`.ft-kicker`): mono 11–12px, `letter-spacing:.32em`, uppercase,
  orange, preceded by `▸ ` via `::before` (decorative, `content:"▸ "`).
- Body: 16px/1.6 `--z-ink`; `.ft-sub` 17px `--z-soft`, max 46ch.
- Card title (`.product-body b`): 15px/1.35 weight 700, 2-line clamp.
  Price: 18px weight 900 (colour = accent token inline). Compare-at:
  mono 13px `--z-soft` strikethrough. Rating `.stars`: `--z-signal-2`.
- Numbers everywhere `font-variant-numeric:tabular-nums`.

## 5. Layout — full-page, separate-website feel

### 5.1 Full-bleed breakout (the core trick)
`main.container` caps at 1180px; hero, marquee, banner, newsletter and
footer break out to viewport width, inner content re-capped:

```css
.theme-zero .ft-hero,.theme-zero .ft-marquee,.theme-zero .ft-banner,
.theme-zero .ft-news{width:100vw;margin-inline:calc(50% - 50vw)}
.theme-zero{overflow-x:clip} /* on .sv-storefront root: kills 100vw scrollbar bleed */
```
`.footer` is already outside `.container` (full width) — just restyle.
Inner measure: hero/banner copy padded `max(20px,calc((100vw - 1180px)/2 + 20px))`
so text aligns with the 1180px grid while art bleeds edge to edge.
Remove shell gaps for this theme: `.theme-zero main.container{padding-top:0!important}`
(inline style — needs `!important`, the one sanctioned use; same for
`padding-bottom:0` so newsletter meets footer). `.ft-home{gap:0}` —
sections own their padding instead of the shared 56px gap, enabling
alternating bands.

### 5.2 Section rhythm (desktop)
Order is fixed by `FullThemeHome`; identity comes from treatment:
1. **Header** — sticky black bar, hairline bottom, blur (§6).
2. **Hero** — full-bleed, min-height `min(88vh,760px)`, product art right/
   full-cover, copy bottom-left, diagonal slash + radial orange glow
   (12% opacity) behind product, bottom fade into `--z-bg`. CTAs: solid
   orange pill + ghost outline pill.
3. **Marquee** — full-bleed orange-on-black spec strip, mono uppercase,
   `✦` separators already in DOM recoloured orange; border-block hairlines.
4. **Categories** (`.ft-sec` #1) — band `--z-bg`, head + charge bar,
   4-col tall tiles (aspect 4/5 → 3/4), label chip bottom-left becomes
   black mono uppercase chip with orange left border.
5. **Featured** (`.ft-sec` #2) — band `--z-bg-2` full-bleed via same
   breakout + inner padding trick, 4-col product grid, corner-tick cards.
6. **Banner** — full-bleed cinematic strip, min-height 420px, copy left,
   orange gradient edge on the left (4px), ghost→solid CTA.
7. **Quotes** (`.ft-sec` #3) — `--z-bg`, 3-col flat panels, big orange
   `★★★★★`, no shadows, hairline border, name in mono uppercase soft.
8. **Newsletter** — full-bleed `--z-bg-2`, centred, input+button joined
   pill (input dark, button orange), hairline top.
9. **Footer** — `--z-bg-2`→black gradient, hairline top, mono column
   heads if present, soft links → white hover, orange hover underline.
Seller custom sections after `.ft-home`: inherit dark tokens automatically;
give generic `section` inside `.theme-zero main` vertical padding 56px and
headings the section-head treatment so add-ons don't look pasted on.

### 5.3 Non-home pages (same identity, no extra DOM)
Shop/collections/search/wishlist grids reuse `.product-card` (§6) — done.
Product page, cart, checkout, account: dark surfaces via tokens +
`.card{background:var(--z-surface);border:1px solid var(--z-line);border-radius:14px}`,
`.input` dark (§6), `.btn` orange (§6), `.pill` dark-orange tint.
Announcement bar / countdown bar sit above header: force black bg,
mono uppercase 12px, orange text (countdown bg comes from accent token —
acceptable: orange bar, ensure its text is dark via CSS if class allows;
integrator to check `components/countdown-timer.tsx` class names).

## 6. Component specs (selector → exact values)

- **Root** `.theme-zero.sv-storefront`: `background:var(--z-bg);color:var(--z-ink);overflow-x:clip;-webkit-tap-highlight-color:transparent`. `::selection{background:#ff5c00;color:#140a02}`.
- **Header** `.theme-zero .header`: `background:rgba(10,10,11,.86);backdrop-filter:blur(14px);border-bottom:1px solid var(--z-line)`. `.header-in{min-height:72px}`. `.logo{font-weight:900;letter-spacing:.06em;text-transform:uppercase;color:var(--z-ink)}` (+ orange square `::after{content:"";display:inline-block;width:8px;height:8px;background:var(--z-signal);margin-left:6px}` — our mark, not theirs). `.nav a{font-size:13px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--z-soft)}` hover/active: white + 2px orange underline offset 6px. `.pill` in header (cart count etc.): orange bg, dark text. `.sv-mobile-menu{background:#0e0e10;border-bottom:1px solid var(--z-line)}` links 16px uppercase rows, 52px min-height.
- **Buttons** `.theme-zero .ft-btn,.theme-zero .btn`: `background:linear-gradient(180deg,#ff7a1a,var(--z-signal));color:var(--z-signal-ink);border:0;border-radius:999px;padding:15px 30px;font-weight:900;font-size:14px;letter-spacing:.1em;text-transform:uppercase;box-shadow:0 12px 32px -8px rgba(255,92,0,.55);transition:transform .18s,box-shadow .18s,filter .18s`. Hover: `translateY(-2px);filter:brightness(1.06)`. Active: `translateY(0) scale(.98)`. Focus-visible: `outline:2px solid var(--z-signal-2);outline-offset:3px`. `.ft-btn-ghost,.btn.secondary`: transparent, `border:1.5px solid rgba(245,245,242,.35)`, white text, no shadow; hover border orange, text orange. `.btn.small{padding:10px 18px;font-size:12px}`. Disabled: `opacity:.45;box-shadow:none`.
- **Hero** `.theme-zero .ft-hero`: breakout (§5.1), `min-height:min(88vh,760px);border-radius:0;align-items:center` (copy vertically centred, not bottom — differentiates from base). `.ft-hero-img{object-position:72% 50%;animation-duration:18s}` (slow Ken Burns already in base). `.ft-hero-shade{background:linear-gradient(90deg,rgba(10,10,11,.92) 0%,rgba(10,10,11,.55) 46%,transparent 72%),linear-gradient(0deg,var(--z-bg),transparent 34%),radial-gradient(560px 380px at 76% 46%,rgba(255,92,0,.20),transparent 65%)}`. `.ft-hero-copy{padding:clamp(28px,6vw,72px) max(20px,calc((100vw - 1180px)/2 + 20px));max-width:760px}`. Slash: `.ft-hero-copy::before{content:"";position:absolute;...}` — only if copy positioned; simpler: skip pseudo, put slash in shade as `linear-gradient(115deg,transparent 62%,rgba(255,92,0,.16) 62.2%,rgba(255,92,0,.16) 63%,transparent 63.2%)` layer. `.ft-cta{gap:14px;margin-top:28px}`.
- **Marquee** `.theme-zero .ft-marquee`: breakout, `background:#0e0e10;border-block:1px solid var(--z-line);padding:16px 0`. `.ft-marquee-set{font-family:mono;font-size:12px;letter-spacing:.28em;color:var(--z-soft)}`, `i{color:var(--z-signal)}`. Speed: base 26s → `animation-duration:32s` on track (calmer = more premium).
- **Section head** `.theme-zero .ft-head{position:relative;padding-bottom:18px;margin-bottom:6px}` + charge bar `.ft-head::after{content:"";position:absolute;left:0;bottom:0;width:120px;height:3px;border-radius:2px;background:linear-gradient(90deg,var(--z-signal),var(--z-signal-2));box-shadow:6px 0 14px rgba(255,140,0,.8)}`. `.ft-sec{padding:72px 0}` (inside container; band section adds breakout + side padding `max(20px,calc((100vw - 1180px)/2 + 20px))`).
- **Category tile** `.theme-zero .ft-cat`: `border-radius:16px;border:1px solid var(--z-line);aspect-ratio:3/4;background:var(--z-surface)`. `img{filter:saturate(.92) contrast(1.05)}` hover scale 1.08 (base) + border-color orange 55%. Label `span`: `left:0;bottom:18px;border-radius:0 999px 999px 0;background:rgba(10,10,11,.88);color:#fff;border-left:3px solid var(--z-signal);font-family:mono;font-size:11px;letter-spacing:.22em;text-transform:uppercase;padding:9px 16px 9px 14px;backdrop-filter:blur(6px)`.
- **Product card** `.theme-zero .product-card`: `background:var(--z-surface);border:1px solid var(--z-line);border-radius:16px;box-shadow:none;transition:transform .25s,border-color .25s,background .25s`. Corner ticks via `background-image` 4 linear-gradients (12px arms, orange 0→transparent) — or simpler `::before/::after` two corners; spec: top-left + bottom-right only, opacity 0 → 1 on hover/focus-within. Hover: `translateY(-6px);background:var(--z-surface-2);border-color:rgba(255,92,0,.5)`. `img{height:auto;aspect-ratio:1/1;object-fit:cover;background:#1a1a1f}` (square = gadget catalogue; base 240px fixed height overridden). `.product-body{padding:16px 16px 18px;display:grid;gap:6px}`. Title clamp 2 lines. `.row{gap:10px;align-items:baseline;flex-wrap:wrap}`. `.pill` (sold out): `background:rgba(239,68,68,.14);color:#f87171;border:1px solid rgba(239,68,68,.4);font-family:mono;font-size:10px;letter-spacing:.18em;text-transform:uppercase`. Wishlist heart + QuickView (absolute, inline-positioned): give their buttons dark glass via `.product-card button{background:rgba(10,10,11,.72)!important;color:#fff;border:1px solid var(--z-line);backdrop-filter:blur(6px)}` — integrator verify QuickView/wishlist markup before using `!important`; prefer their own classes if present.
- **Banner** `.theme-zero .ft-banner`: breakout, `min-height:420px;border-radius:0;border-block:1px solid var(--z-line)`. Shade: `linear-gradient(90deg,rgba(10,10,11,.9),rgba(10,10,11,.35) 55%,transparent)` + left orange edge via `box-shadow:inset 4px 0 0 var(--z-signal)`. Copy padding like hero. `h2` display spec §4.
- **Quotes** `.theme-zero .ft-quote`: `background:var(--z-surface);border:1px solid var(--z-line);border-radius:16px;padding:30px;box-shadow:none` hover `translateY(-4px);border-color:rgba(255,92,0,.45)`. `.ft-stars{color:var(--z-signal-2);letter-spacing:4px}`. `blockquote{font-size:18px;font-weight:650}`. `figcaption{font-family:mono;font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:var(--z-soft);opacity:1}`.
- **Newsletter** `.theme-zero .ft-news`: breakout, `background:var(--z-bg-2);border:0;border-top:1px solid var(--z-line);border-radius:0;padding:76px 20px;text-align:center`. `h2` section-head size uppercase. `p{color:var(--z-soft)}`. `.ft-news-row{gap:0;max-width:520px;margin:24px auto 0}` joined pill: `.input{border-radius:999px 0 0 999px;border-right:0}` `.ft-btn{border-radius:0 999px 999px 0}` (RTL: use logical `border-start-start-radius` etc. — storefront supports `dir=rtl`, §8).
- **Inputs** `.theme-zero .input,.theme-zero select.input,.theme-zero textarea.input`: `background:#121216;border:1px solid var(--z-line);color:var(--z-ink);border-radius:12px;padding:13px 16px;font-size:16px` (16px stops iOS zoom). Focus: `outline:none;border-color:var(--z-signal);box-shadow:0 0 0 3px rgba(255,92,0,.22)`. Placeholder `--z-soft` at .7.
- **Footer** `.theme-zero .footer`: `background:linear-gradient(180deg,var(--z-bg-2),#070708);border-top:1px solid var(--z-line);color:var(--z-soft);margin-top:0;padding:64px 0 34px`. Links soft → white hover, `text-underline-offset:4px`. Headings/`b`: white, mono 11px uppercase letterspaced. Bottom row hairline `border-top:1px solid var(--z-line);padding-top:20px;font-size:13px`.
- **Motion**: reuse base `ft-up` reveal + `--i` stagger; add
  `.theme-zero .ft-hero-copy{animation:ft-up 1s .1s cubic-bezier(.2,.8,.2,1) both}`.
  Charge-bar glow pulse: `@keyframes z-charge{0%,100%{box-shadow:6px 0 10px rgba(255,140,0,.5)}50%{box-shadow:10px 0 20px rgba(255,140,0,.95)}}` 3.2s ease-in-out infinite.
  `prefers-reduced-motion`: base already kills hero/marquee/reveal; add charge pulse + card transitions off.

## 7. Mobile (≤860px, ≤480px) — phone is the truth

- Breakouts keep working (100vw inside 14–20px container padding);
  verify no horizontal scroll at 360/390/412px — `overflow-x:clip` on root
  is the guard, plus `img{max-width:100%}` already injected by layout.
- Hero: `min-height:78svh` (svh avoids URL-bar jump), art
  `object-position:64% 50%`, shade becomes bottom-up:
  `linear-gradient(0deg,rgba(10,10,11,.94) 8%,rgba(10,10,11,.45) 55%,transparent 85%)`,
  copy `align-self:flex-end;padding:24px 18px 34px`, h1 `clamp(38px,11vw,52px)`,
  CTAs full-width stacked (`flex-direction:column;align-items:stretch`,
  each min-height 54px) — thumb-first, one primary action visible.
- Header: 64px, logo left, icons right; nav hidden into `.sv-mobile-menu`
  (existing behaviour) — menu rows 54px, uppercase, hairline separators.
- Marquee: 11px, padding 12px 0. Sections: padding 48px 0; heads 26px.
- Categories: 2-col, gap 12px, aspect 4/5, chip font 10px.
- Product grid: **2-col** (base ≤860 already), gap 12px; card radius 14px;
  title 14px; price 16px; body padding 12px. Never 1-col — gadget stores
  are dense; 2-col at 360px still gives ~164px cards.
- Banner: min-height 340px, copy bottom-left, h2 30px.
- Quotes: 1-col stack (base), padding 24px.
- Newsletter: joined pill stays joined until 380px, then stacks with
  12px gap and full radii. Input font 16px (no iOS zoom).
- Footer: columns stack (existing), padding 48px 0 28px, tap targets ≥44px.
- Sticky add-to-cart / cart drawer / WhatsApp button: inherit dark/orange
  via `.btn` + surface tokens; ensure WhatsApp float doesn't cover CTA
  (bottom offset ≥ 84px if a sticky bar exists — integrator check).

## 8. Accessibility / i18n guardrails

- Focus-visible ring on every interactive (orange-2 outline, §6) — dark
  themes hide default rings; never `outline:none` without replacement.
- Orange `#ff5c00` on black ≈ 5.9:1 — ok for large text/UI, not small body
  text; kicker is bold mono uppercase (large-text class) — keep ≥11px/700.
- `dir=rtl` (Urdu locale exists): use logical properties
  (`margin-inline`, `padding-inline`, `inset-inline-start`, logical radii)
  in final CSS; charge bar anchors `inset-inline-start:0`; hero shade
  gradient direction should flip via `[dir=rtl] .theme-zero .ft-hero-shade`
  override. Marquee animation direction: leave as-is (decorative,
  `aria-hidden` already).
- Sold-out / rating / price must not rely on colour alone — DOM already
  carries text ("Sold out", numeric rating); keep it that way.
- Alt text: hero `alt={storeName}` exists; category/product alts exist.
  Decorative shade/slash/glow are CSS only — nothing for SR to trip on.

## 9. Integration checklist (for the integrating agent — not done here)

1. `lib/themes.ts`: add preset entry (§3). Generate own `/public/themes/zero.webp`
   (1600×1000, generic black earbuds+watch, orange rim light, no logos/text).
2. Allowlist `zero`: `components/full-theme-home.tsx:28`,
   `components/owner-themes.tsx:18`,
   `app/api/dashboard/[slug]/theme-update/route.ts:32` BUILTIN,
   `app/docs/themes/page.tsx:15`. Grep `rose` for any other preset list
   (theme editor preview, onboarding picker, owner themes) and add `zero`
   wherever the six are enumerated; check `headerStyle:'dark'` +
   `cardStyle:'sharp'` are accepted values in editor/sanitizer.
3. Paste §10 CSS after base full-theme rules (end of `full-themes.css` or
   new import after it in `app/s/[storeSlug]/layout.tsx` chain — wherever
   `full-themes.css` is imported from; integrator locates).
4. Verify: home/shop/product/cart/checkout/account at 412×915, 390×844,
   360×740 + desktop 1440; no h-scroll; header sticky over hero; countdown/
   announcement bars legible; RTL Urdu spot-check; reduced-motion.
5. Seller-edit safety: changing accent/font/radius in editor must not break
   layout (radius token feeds card radius via `--sv-radius`; cap card
   radius in CSS at 20px so a big seller radius doesn't balloon cards).

## 10. Ready-to-paste CSS (complete)

```css
/* ===== Theme: zero ("Volt") — blackout tech store ===== */
.theme-zero{
  --z-bg:#0a0a0b;--z-bg-2:#101013;--z-surface:#16161a;--z-surface-2:#1e1e24;
  --z-ink:#f5f5f2;--z-soft:#a7a7ad;--z-line:rgba(245,245,242,.12);
  --z-signal:var(--sv-accent,#ff5c00);--z-signal-2:#ffb300;--z-signal-ink:#140a02;
  --z-mono:ui-monospace,"SF Mono",Menlo,Consolas,monospace;
  background:var(--z-bg);color:var(--z-ink);overflow-x:clip;
  -webkit-tap-highlight-color:transparent;font-variant-numeric:tabular-nums;
}
.theme-zero ::selection{background:#ff5c00;color:#140a02}
.theme-zero main.container{padding-top:0!important;padding-bottom:0!important}
.theme-zero .ft-home{gap:0}
.theme-zero .ft-hero,.theme-zero .ft-marquee,.theme-zero .ft-banner,
.theme-zero .ft-news,.theme-zero .ft-sec:nth-of-type(3){
  width:100vw;margin-inline:calc(50% - 50vw)}
/* NOTE: nth-of-type band = Featured only if DOM order holds; integrator
   may instead add a class hook. Safer fallback: drop that selector and
   keep Featured on --z-bg with cards providing contrast. */

/* Header / footer */
.theme-zero .header{background:rgba(10,10,11,.86);backdrop-filter:blur(14px);
  border-bottom:1px solid var(--z-line)}
.theme-zero .header-in{min-height:72px}
.theme-zero .logo{font-weight:900;letter-spacing:.06em;text-transform:uppercase;color:var(--z-ink)}
.theme-zero .logo::after{content:"";display:inline-block;width:8px;height:8px;
  background:var(--z-signal);margin-inline-start:6px}
.theme-zero .nav a{font-size:13px;font-weight:700;letter-spacing:.14em;
  text-transform:uppercase;color:var(--z-soft);text-decoration:none}
.theme-zero .nav a:hover{color:#fff;text-decoration:underline;
  text-decoration-color:var(--z-signal);text-decoration-thickness:2px;text-underline-offset:6px}
.theme-zero .sv-mobile-menu{background:#0e0e10;border-bottom:1px solid var(--z-line)}
.theme-zero .footer{background:linear-gradient(180deg,var(--z-bg-2),#070708);
  border-top:1px solid var(--z-line);color:var(--z-soft);margin-top:0;padding:64px 0 34px}
.theme-zero .footer a{color:var(--z-soft)}
.theme-zero .footer a:hover{color:#fff;text-underline-offset:4px}

/* Buttons / inputs / pills */
.theme-zero .ft-btn,.theme-zero .btn{
  background:linear-gradient(180deg,#ff7a1a,var(--z-signal));color:var(--z-signal-ink);
  border:0;border-radius:999px;padding:15px 30px;font-weight:900;font-size:14px;
  letter-spacing:.1em;text-transform:uppercase;
  box-shadow:0 12px 32px -8px rgba(255,92,0,.55);
  transition:transform .18s,box-shadow .18s,filter .18s}
.theme-zero .ft-btn:hover,.theme-zero .btn:hover{transform:translateY(-2px);filter:brightness(1.06)}
.theme-zero .ft-btn:active,.theme-zero .btn:active{transform:scale(.98)}
.theme-zero .ft-btn-ghost,.theme-zero .btn.secondary{background:transparent;color:#fff;
  border:1.5px solid rgba(245,245,242,.35);box-shadow:none;backdrop-filter:none}
.theme-zero .ft-btn-ghost:hover,.theme-zero .btn.secondary:hover{
  border-color:var(--z-signal);color:var(--z-signal)}
.theme-zero .btn.small{padding:10px 18px;font-size:12px}
.theme-zero :focus-visible{outline:2px solid var(--z-signal-2);outline-offset:3px}
.theme-zero .input,.theme-zero select.input,.theme-zero textarea.input{
  background:#121216;border:1px solid var(--z-line);color:var(--z-ink);
  border-radius:12px;padding:13px 16px;font-size:16px}
.theme-zero .input:focus{outline:none;border-color:var(--z-signal);
  box-shadow:0 0 0 3px rgba(255,92,0,.22)}
.theme-zero .pill{background:rgba(255,92,0,.14);color:#ff8a3d;
  border:1px solid rgba(255,92,0,.4);font-family:var(--z-mono);font-size:10px;
  letter-spacing:.18em;text-transform:uppercase}

/* Hero */
.theme-zero .ft-hero{min-height:min(88vh,760px);border-radius:0;align-items:center;background:var(--z-bg)}
.theme-zero .ft-hero-img{object-position:72% 50%;animation-duration:18s}
.theme-zero .ft-hero-shade{background:
  linear-gradient(115deg,transparent 62%,rgba(255,92,0,.16) 62.2%,rgba(255,92,0,.16) 63%,transparent 63.2%),
  linear-gradient(90deg,rgba(10,10,11,.92),rgba(10,10,11,.55) 46%,transparent 72%),
  linear-gradient(0deg,var(--z-bg),transparent 34%),
  radial-gradient(560px 380px at 76% 46%,rgba(255,92,0,.20),transparent 65%)}
.theme-zero .ft-hero-copy{max-width:760px;
  padding:clamp(28px,6vw,72px) max(20px,calc((100vw - 1180px)/2 + 20px));
  animation:ft-up 1s .1s cubic-bezier(.2,.8,.2,1) both}
.theme-zero .ft-kicker{font-family:var(--z-mono);font-size:12px;font-weight:700;
  letter-spacing:.32em;text-transform:uppercase;color:var(--z-signal);opacity:1}
.theme-zero .ft-kicker::before{content:"▸ "}
.theme-zero .ft-hero h1{font-size:clamp(40px,7.2vw,84px);font-weight:900;
  line-height:.98;letter-spacing:-.01em;text-transform:uppercase}
.theme-zero .ft-sub{font-size:17px;color:var(--z-soft);opacity:1;max-width:46ch}
.theme-zero .ft-cta{gap:14px;margin-top:28px}

/* Marquee */
.theme-zero .ft-marquee{background:#0e0e10;border-block:1px solid var(--z-line);padding:16px 0}
.theme-zero .ft-marquee-track{animation-duration:32s}
.theme-zero .ft-marquee-set{font-family:var(--z-mono);font-size:12px;
  letter-spacing:.28em;color:var(--z-soft)}
.theme-zero .ft-marquee-set i{color:var(--z-signal)}

/* Sections + heads */
.theme-zero .ft-sec{padding:72px 0}
.theme-zero .ft-head{position:relative;padding-bottom:18px}
.theme-zero .ft-head::after{content:"";position:absolute;inset-inline-start:0;bottom:0;
  width:120px;height:3px;border-radius:2px;
  background:linear-gradient(90deg,var(--z-signal),var(--z-signal-2));
  animation:z-charge 3.2s ease-in-out infinite}
@keyframes z-charge{0%,100%{box-shadow:6px 0 10px rgba(255,140,0,.5)}
  50%{box-shadow:10px 0 20px rgba(255,140,0,.95)}}
.theme-zero .ft-head h2{font-size:clamp(26px,3.8vw,42px);font-weight:900;
  letter-spacing:-.01em;text-transform:uppercase}
.theme-zero .ft-head a{font-family:var(--z-mono);font-size:12px;letter-spacing:.2em;
  text-transform:uppercase;color:var(--z-signal)}
.theme-zero .ft-cats{gap:16px}
.theme-zero .ft-cat{border-radius:16px;border:1px solid var(--z-line);
  aspect-ratio:3/4;background:var(--z-surface)}
.theme-zero .ft-cat:hover{border-color:rgba(255,92,0,.55)}
.theme-zero .ft-cat img{filter:saturate(.92) contrast(1.05)}
.theme-zero .ft-cat span{inset-inline-start:0;bottom:18px;border-radius:0 999px 999px 0;
  background:rgba(10,10,11,.88);color:#fff;border-inline-start:3px solid var(--z-signal);
  font-family:var(--z-mono);font-size:11px;letter-spacing:.22em;text-transform:uppercase;
  padding:9px 16px 9px 14px;backdrop-filter:blur(6px)}

/* Product cards */
.theme-zero .ft-grid{gap:18px}
.theme-zero .product-card{position:relative;background:var(--z-surface);
  border:1px solid var(--z-line);border-radius:min(var(--sv-radius,16px),20px);
  box-shadow:none;overflow:hidden;
  transition:transform .25s,border-color .25s,background .25s}
.theme-zero .product-card::before,.theme-zero .product-card::after{
  content:"";position:absolute;width:14px;height:14px;z-index:3;opacity:0;
  transition:opacity .25s;pointer-events:none}
.theme-zero .product-card::before{top:8px;inset-inline-start:8px;
  border-top:2px solid var(--z-signal);border-inline-start:2px solid var(--z-signal)}
.theme-zero .product-card::after{bottom:8px;inset-inline-end:8px;
  border-bottom:2px solid var(--z-signal);border-inline-end:2px solid var(--z-signal)}
.theme-zero .product-card:hover,.theme-zero .product-card:focus-within{
  transform:translateY(-6px);background:var(--z-surface-2);
  border-color:rgba(255,92,0,.5)}
.theme-zero .product-card:hover::before,.theme-zero .product-card:hover::after,
.theme-zero .product-card:focus-within::before,
.theme-zero .product-card:focus-within::after{opacity:1}
.theme-zero .product-card img{width:100%;height:auto;aspect-ratio:1/1;
  object-fit:cover;background:#1a1a1f}
.theme-zero .product-body{padding:16px 16px 18px;display:grid;gap:6px}
.theme-zero .product-body b{font-size:15px;line-height:1.35;font-weight:700;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.theme-zero .product-body .muted{color:var(--z-soft)}
.theme-zero .product-body .stars{color:var(--z-signal-2)}
.theme-zero .product-body .row{gap:10px;align-items:baseline;flex-wrap:wrap}
.theme-zero .product-body .row>b{font-size:18px;font-weight:900}
.theme-zero .product-body s{font-family:var(--z-mono);font-size:13px}

/* Banner / quotes / newsletter */
.theme-zero .ft-banner{min-height:420px;border-radius:0;
  border-block:1px solid var(--z-line);box-shadow:inset 4px 0 0 var(--z-signal)}
.theme-zero .ft-banner::after{background:linear-gradient(90deg,rgba(10,10,11,.9),rgba(10,10,11,.35) 55%,transparent)}
.theme-zero .ft-banner-copy{padding:clamp(28px,6vw,64px) max(20px,calc((100vw - 1180px)/2 + 20px))}
.theme-zero .ft-banner-copy h2{font-size:clamp(30px,4.6vw,54px);font-weight:900;
  line-height:1;text-transform:uppercase}
.theme-zero .ft-quote{background:var(--z-surface);border:1px solid var(--z-line);
  border-radius:16px;padding:30px;box-shadow:none}
.theme-zero .ft-quote:hover{transform:translateY(-4px);border-color:rgba(255,92,0,.45);
  box-shadow:none}
.theme-zero .ft-stars{color:var(--z-signal-2);letter-spacing:4px}
.theme-zero .ft-quote figcaption{font-family:var(--z-mono);font-size:11px;
  letter-spacing:.2em;text-transform:uppercase;color:var(--z-soft);opacity:1}
.theme-zero .ft-news{background:var(--z-bg-2);border:0;border-top:1px solid var(--z-line);
  border-radius:0;padding:76px 20px;text-align:center}
.theme-zero .ft-news h2{font-weight:900;text-transform:uppercase;letter-spacing:-.01em}
.theme-zero .ft-news p{color:var(--z-soft)}
.theme-zero .ft-news-row{gap:0;max-width:520px;margin:24px auto 0;flex-wrap:nowrap}
.theme-zero .ft-news-row .input{border-start-end-radius:0;border-end-end-radius:0;border-inline-end:0}
.theme-zero .ft-news-row .ft-btn{border-start-start-radius:0;border-end-start-radius:0;white-space:nowrap}

/* Generic inner pages */
.theme-zero .card{background:var(--z-surface);border:1px solid var(--z-line);
  border-radius:16px;color:var(--z-ink)}
.theme-zero .muted{color:var(--z-soft)}

/* Mobile */
@media (max-width:860px){
  .theme-zero .header-in{min-height:64px}
  .theme-zero .ft-hero{min-height:78svh;align-items:flex-end}
  .theme-zero .ft-hero-img{object-position:64% 50%}
  .theme-zero .ft-hero-shade{background:
    linear-gradient(0deg,rgba(10,10,11,.94) 8%,rgba(10,10,11,.45) 55%,transparent 85%),
    radial-gradient(420px 300px at 70% 34%,rgba(255,92,0,.20),transparent 65%)}
  .theme-zero .ft-hero-copy{padding:24px 18px 34px}
  .theme-zero .ft-hero h1{font-size:clamp(38px,11vw,52px)}
  .theme-zero .ft-cta{flex-direction:column;align-items:stretch}
  .theme-zero .ft-cta .ft-btn{min-height:54px}
  .theme-zero .ft-marquee{padding:12px 0}
  .theme-zero .ft-marquee-set{font-size:11px}
  .theme-zero .ft-sec{padding:48px 0}
  .theme-zero .ft-cat{aspect-ratio:4/5}
  .theme-zero .ft-cat span{font-size:10px}
  .theme-zero .ft-grid{gap:12px}
  .theme-zero .product-body{padding:12px 12px 14px}
  .theme-zero .product-body b{font-size:14px}
  .theme-zero .product-body .row>b{font-size:16px}
  .theme-zero .ft-banner{min-height:340px;align-items:flex-end}
  .theme-zero .ft-banner-copy{padding:24px 18px 30px}
  .theme-zero .ft-quote{padding:24px}
  .theme-zero .ft-news{padding:52px 18px}
  .theme-zero .footer{padding:48px 0 28px}
}
@media (max-width:380px){
  .theme-zero .ft-news-row{flex-direction:column;gap:12px}
  .theme-zero .ft-news-row .input,.theme-zero .ft-news-row .ft-btn{border-radius:999px}
  .theme-zero .ft-news-row .input{border-inline-end:1px solid var(--z-line)}
}
@media (prefers-reduced-motion:reduce){
  .theme-zero .ft-head::after{animation:none}
  .theme-zero .product-card,.theme-zero .ft-btn,.theme-zero .btn{transition:none}
}
```

Known CSS caveats for integrator: (1) `.ft-sec:nth-of-type(3)` band
selector is fragile — prefer dropping it (noted inline) or adding a
`ft-sec-band` class in `FullThemeHome`; if kept, that section also needs
side padding `max(20px,calc((100vw - 1180px)/2 + 20px))` and
`background:var(--z-bg-2)`. (2) Wishlist/QuickView button styling omitted
pending markup check (§6). (3) Price colour is inline from accent token —
already orange via preset; if seller picks a light accent, price + buttons
follow `--sv-accent` but button text stays dark — acceptable, verify in QA.
