# 12 — Full-bleed home, readable inner pages: exact architecture

Read-only inspection 2026-12-24. No shared files edited. All paths under `~/workspace/storvia/`.

## 1. Why home is boxed today (every layer, in nesting order)

1. **Root** `app/layout.tsx` — imports `globals.css`, `responsive.css`, `optimize.css` etc.
   `responsive.css:11` already has `html,body{overflow-x:clip;max-width:100%}` (keep; it is the
   safety net, not the mechanism).
2. **Store shell** `app/s/[storeSlug]/layout.tsx` (61 lines) — root
   `<div class="sv-storefront cardstyle-* theme-<preset> headerstyle-*">` (inline theme vars
   `--sv-radius/--sv-accent/--sv-primary/--sv-surface/--sv-muted/--sv-button-text`), then
   announcement/countdown/`StoreHeader`, then the single boxing element for **every** store route:
   ```tsx
   <main className="container" style={{paddingTop:28,paddingBottom:20}}>{children}</main>
   ```
   Its inline `<style>` also sets `@media(max-width:480px){.sv-storefront .container{padding-left/right:14px}}`.
3. **`.container`** `app/globals.css:6` = `max-width:1180px;margin:0 auto;padding:0 20px`, narrowed per
   preset: `.theme-minimal .container{1080px}` (:52), `elegant 1120` (:134), `luxe 1160` (:240),
   `rose 1140` (:297); bold/fresh keep 1180. `responsive.css:19,91,132` + `optimize.css:80` shrink
   side padding to 16/14/12px + safe-area. This one class is also what inner pages, header and
   footer rely on — so it must not be redefined globally.
4. **Header/footer already bleed correctly** — `components/store-chrome.tsx`: full-width
   `<header class="header">`/`<footer class="footer">` (bg edge-to-edge, footer `margin-top:70px`
   globals:35) with inner `<div class="container header-in">` / `<div class="container">`.
   Announcement bar + countdown bar likewise full-width. **Do not touch chrome** except §5 footer gap.
5. **Home page** `app/s/[storeSlug]/page.tsx` — imports `./storefront-home.css` **then**
   `./full-themes.css` (so full-themes wins equal-specificity ties), renders
   `<div className="sv-store-home">` (no width of its own — inherits the box) mapping enabled
   sections through `SectionRenderer`, plus `RecentlyViewed` (`components/recently-viewed.tsx:74`,
   bare `<section style={{marginTop:50}}>`).
6. **Section renderer** `components/section-renderer.tsx` (237 lines, 21 types) — shared verbatim by
   live home and editor preview (`components/shopify-theme-editor.tsx:1229`, `preview` prop).
   Shared inline `wrap` = `{marginBottom:44, textAlign, background:sectionBg(s),
   padding: sectionPadding(s) ? '<y>px 20px' : undefined, borderRadius: sectionBg(s)?18:undefined}`.
   Inline styles beat any stylesheet rule without `!important` — the horizontal `20px`, the
   `marginBottom:44` and the bg `borderRadius:18` are therefore part of the box and must move.
   Types that bypass `wrap`: `hero`/`banner` → `components/hero-section.tsx`
   (`<section class="store-hero" style={{marginBottom:44,…}}>`, `.content{padding:40px}` globals:33,
   per-theme radius/border/shadow/content max-width 600–720px in globals theme blocks);
   `collections` → `CategoriesSection style={wrap}`; `featured-collection` →
   `FeaturedCollectionSection style={wrap}`; live `newsletter` → `NewsletterSection` (own inline
   wrap: card/gradient `padding:44;marginBottom:44;borderRadius:20`, minimal `28px 20px`);
   `testimonials` → outer `<div style={wrap,marginBottom:0}>` around `TestimonialsSection`
   (own `<section style={{marginBottom:44}}>`). `faq`/`countdown` render `className="card"`;
   `custom` renders `className="custom-section <scoped>"`; richtext/text fallback is inline
   `maxWidth:760;margin:auto`. Most other roots are bare `<section style={wrap}>` with **no class**
   — nothing for CSS to key on per type today.
7. **`full-themes.css`** (3541 lines, imported by home + editor) — mostly `.ft-*` for
   `components/full-theme-home.tsx`, which is **dead code**: nothing imports `FullThemeHome`
   (grep: only its own file). But it also carries live per-theme home rules that assume the box,
   e.g. `.theme-rose .sv-store-home section{padding:clamp(44px,7vw,88px) clamp(16px,5vw,56px)}`
   (:3100), `.theme-{elegant,luxe} .sv-store-home>section:first-of-type{…}` hero treatments
   (:1294/:2385), product-section rules (:246ff, :873ff). Any new bleed rule must out-specify or
   supersede these, and `section:first-of-type` assumptions break if hero is disabled/not first.
8. **Editor preview** `components/shopify-theme-editor.tsx` — imports `full-themes.css` but **not**
   `storefront-home.css`; preview is `.deviceDesktop{max-width:1180px}` / `.deviceMobile{390px}`
   → `.frame{overflow:hidden}` → `.sv-te-store.sv-storefront.theme-*` → fake header →
   `.storeMain{padding:26px 28px 10px}` (`shopify-theme-editor.module.css:87`; mobile `18px 16px`)
   → per-section `.secWrap` div (click/outline/chip) → `SectionRenderer preview`. Preview is boxed
   twice (frame + storeMain padding) and already diverges from live (no storefront-home.css).

Inner pages (shop, product, cart, checkout, collections, blog, account, search, wishlist, pages,
policies, track, gift-card, confirmation…) are direct children of the same `main.container`;
several add their own narrower measure (pages `maxWidth:760`, confirmation 640, gift-card 520).
They need zero changes if the unboxing is scoped to home only.

## 2. Design: unbox the shell for home only; sections become bands with a computed inner inset

Principle: **no `100vw` breakout hacks** (`width:100vw;left:50%;margin-left:-50vw` breaks in the
editor frame, with scrollbars, and in RTL). Instead the home `<main>` stops being a container,
each section root spans the full width as a **band** (background edge-to-edge), and its *content*
is inset by percentage-based padding that reproduces the old container measure:

```css
--sv-content:1180px;              /* per preset, §3 */
--sv-gutter:20px;                 /* 16 ≤1024, 14 ≤640, + safe-area */
--sv-inset:max(var(--sv-gutter),
               calc((100% - var(--sv-content)) / 2 + var(--sv-gutter)));
.sv-store-home .sv-section{padding-inline:var(--sv-inset)}
```

`%` resolves against the section's own width, so the identical rule is correct on the live page
(viewport width) **and** inside the editor's 1180/390px frame. Content column then aligns exactly
with header/footer `.container` content (same max-width + gutter per preset). No extra inner
wrapper div per section (that would break `.sv-store-home>section` reveal/last-child selectors in
`storefront-home.css` and every delegated component root).

### 2a. Shell change — `app/s/[storeSlug]/layout.tsx` (only structural edit)

```tsx
<main className="container sv-main">{children}</main>   // drop inline paddingTop/Bottom
```
Move that padding to CSS and unbox only when home is inside (`:has` is baseline-2023; the home
wrapper class already exists and is unique to `page.tsx`):

```css
/* globals.css, after .container */
.sv-main{padding-top:28px;padding-bottom:20px}
.sv-storefront .sv-main:has(>.sv-store-home){max-width:none;padding:0}
@supports not selector(:has(*)){ /* old browser: home stays boxed, nothing breaks */ }
```

Specificity: `.sv-storefront .sv-main:has(>.sv-store-home)` = (0,3,0)+ beats
`.theme-minimal .container` (0,2,0), the layout's inline `<style>` 480px rule (0,2,0) and
responsive/optimize padding rules — no `!important` needed anywhere. Every non-home route
(incl. `loading.tsx`/`error.tsx`/`not-found.tsx`, which render no `.sv-store-home`) keeps today's
exact readable container. Hero becomes flush under the sticky header (28px top gap gone on home
only). Rejected alternative: pathname-aware layout (needs middleware header or client
`usePathname` wrapper → flash + custom-domain rewrite edge cases in `middleware.ts`).

### 2b. Tokens — define once, reuse for container alignment

In `globals.css` next to each existing `.theme-* .container` rule (single source of truth, values
copied from §1.3): `.sv-storefront{--sv-content:1180px;--sv-gutter:20px}`,
`.theme-minimal{--sv-content:1080px}`, `elegant 1120`, `luxe 1160`, `rose 1140`;
`@media(max-width:1024px){.sv-storefront{--sv-gutter:16px}}`,
`@media(max-width:640px){.sv-storefront{--sv-gutter:max(14px,env(safe-area-inset-left))}}`
(mirror `responsive.css`/`optimize.css`; use `padding-inline` so RTL/Urdu flips automatically —
layout already sets `dir`).

### 2c. Renderer contract — `components/section-renderer.tsx` + delegated roots

1. Every root gets `className="sv-section sv-section--<type>"` and `data-sv-width` (below).
   Delegated components gain an optional `className` prop merged into their root:
   `hero-section.tsx` (`store-hero` + passed class), `categories-section.tsx`,
   `featured-collection.tsx`, `newsletter-section.tsx`, `testimonials-section.tsx`
   (drop the renderer's outer `<div>` for testimonials; class goes on its `<section>`),
   `recently-viewed.tsx` (`sv-section sv-section--recently`).
2. `wrap` loses horizontal padding, margin and radius; vertical rhythm becomes a variable so
   seller `paddingY` (`lib/sections.ts:107 sectionPadding`, settings record — no schema change)
   still wins:
   ```ts
   const wrap={textAlign:sectionAlign(s),background:sectionBg(s)||undefined,
     color:…,['--sv-section-py' as any]:sectionPadding(s)?`${sectionPadding(s)}px`:undefined}
   ```
   Same surgery in `hero-section.tsx` (remove `marginBottom:44`), `newsletter-section.tsx`
   (remove `padding:44/28px 20px`, `marginBottom`, `borderRadius:20`; keep bg/gradient/color),
   `testimonials-section.tsx` + `recently-viewed.tsx` (remove margins), renderer `placeholder`
   (keep dashed box, it becomes a contained card via §2d), slideshow/countdown/faq inline paddings.
3. Width mode per section, default by type, seller-overridable via existing `settings.width`
   (`bleed|contained|narrow`, read by new `sectionWidth(s)` in `lib/sections.ts` beside
   `sectionAlign/sectionPadding/sectionBg`; `normalizeSections` already passes settings through,
   ≤20 keys). Editor inspector select is optional phase 2 — defaults must look right alone.

### 2d. Band CSS — append to `app/s/[storeSlug]/storefront-home.css`, import it in the editor too

Because `page.tsx` imports `full-themes.css` after it, either swap that import order or prefix
every rule `.sv-storefront .sv-store-home …` (0,3,0+) to beat full-themes' `.theme-rose
.sv-store-home section` (0,2,1) etc. Prefer prefixing; don't reorder imports blindly (other
full-themes rules may depend on winning). Core:

```css
.sv-store-home .sv-section{margin:0;border-radius:0;
  padding-block:var(--sv-section-py,clamp(48px,7vw,96px));
  padding-inline:var(--sv-inset)}                       /* contained content, bleeding bg */
.sv-store-home .sv-section[data-sv-width="bleed"]{padding-inline:0}
.sv-store-home .sv-section[data-sv-width="narrow"]{padding-inline:var(--sv-inset)}
.sv-store-home .sv-section[data-sv-width="narrow"]>*{max-width:760px;margin-inline:auto}
.sv-store-home>section:last-child{margin-bottom:0!important}  /* already exists; keep */
.sv-storefront:has(.sv-store-home) .footer{margin-top:0}      /* no page-bg stripe above footer */
```

Per-type defaults (`data-sv-width` from renderer):

| Types | Mode | Notes |
|---|---|---|
| `hero`, `banner` | bleed | Root padding 0, `border-radius:0` (override globals theme radii 24/44/52px + bold `border:4px;box-shadow:12px 12px` → `border-inline:0;box-shadow:none`, fresh asymmetric radius → bottom corners only if kept). `.store-hero .content{width:100%;max-width:none;padding-inline:var(--sv-inset);padding-block:clamp(40px,6vw,72px)}` — must override theme `.content{max-width:600–720px;padding:56/64px}` or copy misaligns vs header on wide screens; `h1`/`p` keep own measures (`p` already `maxWidth:560` inline). Centered themes (elegant) stay centered: symmetric inset is compatible. |
| `slideshow` | bleed rail | Root `padding-inline:0`; inner scroller `padding-inline:var(--sv-inset);scroll-padding-inline:var(--sv-inset)` so first slide aligns with container, rest peek to the edge. Keep `gridAutoColumns:minmax(min(86vw,720px),1fr)`, slide radius 18. |
| `featured`, `products`, `collections`, `featured-collection`, `multicolumn`, `gallery`, `logo-list`, `video`, `image-with-text`, `testimonials`, `featured-product`, recently-viewed | contained (default rule) | Band bg = `sectionBg` or transparent; grids keep today's column counts because content measure is unchanged (`.grid4` auto-fit min 220px inside ≤1180). `image-with-text` image stays inset (true edge-split needs an inner wrapper — out of scope). |
| `richtext`, `text` | narrow | Replaces inline `maxWidth:760;margin:auto` (remove inline, use narrow rule). |
| `faq`/`collapsible`, `newsletter` style=`card` | contained **card** | Keep card look inside the band: root transparent + inset padding, but card surface must not stretch full width — since bg paints through padding, add `.sv-section--faq,.sv-section--newsletter[data-style="card"]{margin-inline:var(--sv-inset);padding-inline:clamp(20px,4vw,44px);border-radius:var(--sv-radius,18px)}` (margin instead of inset-padding ⇒ surface = content column). Renderer/newsletter must emit `data-style`. |
| `countdown`, `newsletter` style=`gradient`/`minimal` | bleed band | Square corners, bg (primary/gradient) edge-to-edge, content via inset padding (not `padding-inline:0`): use default contained rule + `border-radius:0`, i.e. mode `contained` with band bg — visually full-bleed. Reserve `bleed` (padding 0) for media only. |
| `custom` | contained default, `settings.width=bleed` opt-in | Seller HTML was authored for a boxed column; never bleed it by default. Existing containment rules (`storefront-home.css` custom video/iframe/table) keep working. |
| empty/preview placeholder | contained card | Same margin-inline treatment as faq. |

Vertical rhythm: bands butt against each other (`margin:0`), spacing from `padding-block` only —
adjacent `sectionBg` bands form clean stripes; transparent sections get the same rhythm. First
section hero flush to header; if first section is not hero, its top `padding-block` replaces the
old 28px main padding. `storefront-home.css` scroll-reveal selector
`.sv-store-home>section:not(.store-hero)` still matches (roots unchanged); update it to
`.sv-store-home .sv-section:not(.store-hero)` only if editor wrapper (§2e) needs descendant form —
do that rename in the same pass for both.

Theme leftovers to neutralize in the same CSS block (grep `full-themes.css` + globals theme blocks
for `sv-store-home` / `.store-hero`): rose section padding (:3100), elegant/luxe
`>section:first-of-type` hero framing (:1294/:2385 — retarget to `.sv-section--hero` or drop),
minimal/bold product-section padding (:246/:873), bold hero border/shadow, fresh/rose hero radius.
Keep each theme's shade/type/button character; only geometry changes.

### 2e. Editor preview parity — `components/shopify-theme-editor.tsx` + module CSS

1. Import `../app/s/[storeSlug]/storefront-home.css` (next to existing full-themes import) and add
   `sv-store-home` to the `.storeMain` div's class list — same band CSS then applies inside the
   frame; percentage inset makes 1180px desktop frame and 390px mobile frame both correct.
2. `.storeMain{padding:0}` and `.deviceMobile .storeMain{padding:0}` (module CSS :87–88) — frame
   edge = viewport edge, hero bleeds to frame like live.
3. `.secWrap` stays (click target/chip/outline) but must not inset: it is already full-width;
   set `border-radius:0;outline-offset:-2px` so selection outline hugs the band. Descendant
   selectors (`.sv-store-home .sv-section`) are required because `.secWrap` sits between
   `.sv-store-home` and the section — another reason for the §2d selector rename.
4. Fake header/footer previews keep their padding (they mimic `.container` chrome).

## 3. Files to change (complete list)

| File | Change |
|---|---|
| `app/s/[storeSlug]/layout.tsx` | `main` → `className="container sv-main"`, drop inline padding |
| `app/globals.css` | `.sv-main` padding + `:has` unbox rule; `--sv-content/--sv-gutter` tokens per preset |
| `app/s/[storeSlug]/storefront-home.css` | band/inset/per-type CSS (§2d), selector rename `>section`→`.sv-section` |
| `components/section-renderer.tsx` | `sv-section` classes + `data-sv-width`/`data-style` on all 21 roots; slim `wrap`; drop testimonials wrapper div |
| `components/hero-section.tsx`, `categories-section.tsx`, `featured-collection.tsx`, `newsletter-section.tsx`, `testimonials-section.tsx`, `recently-viewed.tsx` | optional `className` prop; remove inline margin/horizontal padding/radius |
| `lib/sections.ts` | `sectionWidth(s)` helper (+ optional catalog hint); no schema/API change |
| `components/shopify-theme-editor.tsx` + `.module.css` | import storefront-home.css, `sv-store-home` on storeMain, padding 0, secWrap radius/outline |
| `app/s/[storeSlug]/full-themes.css` | only neutralize geometry rules listed in §2d (or out-specify from storefront-home.css — pick one, not both) |

Explicitly untouched: `store-chrome.tsx`, all inner `page.tsx` files, `middleware.ts`,
`full-theme-home.tsx` (dead; delete separately, don't build on `.ft-*`), DB/sections JSON shape.

## 4. Verification (when implemented)

- Widths 360/390/768/1024/1440/1920 × presets minimal/bold/elegant/fresh/luxe/rose: hero image and
  any `sectionBg`/countdown/newsletter-gradient band touch both viewport edges; headings, grids,
  header logo and footer columns share one left edge; no horizontal scrollbar (bold shadow, slideshow).
- Inner routes unchanged pixel-for-pixel: `/shop`, `/product/[id]`, `/cart`, `/checkout`, `/blog`,
  `/pages/[slug]`, plus store `loading`/`not-found`.
- Section matrix: every type alone + hero disabled + hero not first + custom HTML + faq/newsletter
  card vs gradient + `paddingY`/`bg`/`align` settings + `settings.width` overrides; empty store
  (`.sv-store-home:empty` placeholder now spans full width — give it `margin-inline:var(--sv-inset)`).
- Editor: desktop + mobile frame match live geometry; section click/chip/outline still usable;
  draft preview (`?preview`) identical to live.
- RTL (`dir=rtl`, Urdu locale): inset symmetric, slideshow scroll-padding flips, no `100vw` anywhere.
- Reduced-motion + no-`:has` fallback: home boxed but fully readable.
