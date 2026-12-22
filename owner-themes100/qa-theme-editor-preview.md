# QA — theme editor preview (agent 90)

Scope checked: `app/dashboard/[storeSlug]/theme/page.tsx` →
`components/shopify-theme-editor.tsx` (preview ~L1017-1100, presets L666-673,
`applyPreset` L315) → `components/full-theme-home.tsx` +
`app/s/[storeSlug]/full-themes.css`, vs live `app/s/[storeSlug]/page.tsx` +
`layout.tsx`. Preview is inline DOM (no iframe) — that drives findings 1-2.

## P0 — Mobile preview lies (viewport media queries inside a 390px frame)
`.deviceMobile{max-width:390px}` (editor module CSS L80) only narrows the box.
`full-themes.css` breakpoints are `@media (max-width:860px/420px)` = browser
viewport, and type uses `vw` (`ft-hero h1{font-size:clamp(36px,6vw,68px)}`,
`min-height:min(72vh,620px)`). On a desktop editor the "Mobile · 390px"
preview therefore shows 4-col `.ft-grid`/`.ft-cats`, 3-col `.ft-quotes` and
desktop hero type squeezed into 390px. Same bug in Desktop mode when
rail+inspector squeeze `.canvas` below ~900px. Fix with container queries
(keep `@media` for the live storefront; do NOT put `container-type` on live
`.sv-storefront` — containment would re-anchor fixed `WhatsAppButton`):
```css
/* shopify-theme-editor.module.css */
.device{container-type:inline-size;container-name:preview}
/* full-themes.css — mirror the two @media blocks */
@container preview (max-width:860px){
 .sv-storefront .ft-home{gap:40px}
 .sv-storefront .ft-grid,.sv-storefront .ft-cats{grid-template-columns:repeat(2,1fr);gap:12px}
 .sv-storefront .ft-quotes{grid-template-columns:1fr}
 .sv-storefront .ft-hero{min-height:520px} /* not 66vh of editor window */
 .sv-storefront .ft-banner{min-height:280px}}
@container preview (max-width:420px){
 .sv-storefront .ft-hero-copy{padding:22px}
 .sv-storefront .ft-btn{padding:13px 22px}}
```
Also swap `6vw/3.6vw/5vw` clamps to `cqw` (`clamp(36px,6cqw,68px)`): with no
container (live) `cqw` falls back to small-viewport width, so live is unchanged.

## P0 — Preview/live parity gaps (editor wrapper ≠ layout.tsx wrapper)
Live: `sv-storefront cardstyle-* theme-* headerstyle-*` + vars `--sv-radius,
--sv-accent, --sv-primary, --sv-surface, --sv-muted, --sv-button-text`, plus
`storefront-home.css` and `.sv-store-home` wrapper. Editor (~L1025-1031):
only `theme-*`, `--sv-radius/--sv-accent`, imports `full-themes.css` only.
Result: luxe `.ft-quote/.ft-news` surface, muted text, card style and
product-card hover shine differ from what publishes. Fix: copy the class list
+ all six vars onto the editor `.store` div, add
`import '../app/s/[storeSlug]/storefront-home.css'`, wrap `FullThemeHome` in
`<div className="sv-store-home">`. Minor: live also shows `AnnouncementBar`
(real), `StoreHeader/Footer`, countdown + WhatsApp float; editor shows
simplified header/footer and no WhatsApp — check on mobile live that the
WhatsApp float never covers `.ft-news` row/footer (no bottom pill anywhere ✓).

## P1 — Dead controls: covered sections + unclickable full-theme block
Preview and live both drop section types `hero,featured,collections,products,
newsletter,banner,slideshow` (`covered` set, editor L1062 / page.tsx), but the
left rail still lists them; selecting one calls
`getElementById('preview-sec-'+id)?.scrollIntoView()` (L280) → no such node,
inspector edits change nothing visible (hero section title vs
`theme.heroTitle` is the confusing case). Fix: hide covered rows from the rail
(or badge "in theme"), and make the full-theme block selectable:
```tsx
<div className={`${styles.secWrap} ${panel?.kind==='theme'?styles.secSel:''}`}
 onClick={()=>setPanel({kind:'theme'})}> … <FullThemeHome …/> </div>
```
(links already neutralised by `onClickCapture` preventDefault on `.store`.)

## P1 — Animations don't replay / run unseen
`FullThemeHome` has no `key`, so switching preset (minimal→rose…) reuses DOM:
`ft-up` stagger on `.ft-cat/.ft-cell/.ft-quote` and hero copy never replay,
only colours swap — seller can't judge the new theme's motion. Those three
also use plain `animation:both` (not `animation-timeline:view()` like
`.ft-reveal`), so below-fold items finish before being scrolled to, in preview
and live. Fix: `key={theme.preset+'-'+device}` on the full-theme wrapper
(replays on preset/device change, not on keystrokes), and move
cat/cell/quote to the same `@supports (animation-timeline:view())` reveal.
Keep `prefers-reduced-motion` block; editor module CSS already kills its own.

## P2 — Smaller checks / fixes
- `preview` prop only swaps newsletter to read-only input; hero still
  `loading="eager"` in editor — pass `loading={preview?'lazy':'eager'}`.
- Empty store: fallback cats + duplicated `FALLBACK_CATS` grid makes preview
  look stocked; add chip text "sample products — add yours" when
  `products.length===0`. Editor loads 48 products vs live 24; featured slice
  is 8 both sides ✓.
- Custom hero: `heroImage` not starting `/` is silently replaced by
  `/themes/<preset>.webp` in both preview and live — surface a hint in the
  hero-image field instead of silent swap. All 6 `/themes/<key>.webp` and
  fallback `/products/*.webp` exist ✓.
- Keyboard: preview links remain tabbable (dozens of stops); add
  `tabIndex={-1}` via capture or `inert` on `.storeMain` inner links while
  keeping section click-to-edit. Device toggle `aria-pressed` ✓.

## Test matrix (manual, before ship)
6 presets × {desktop, mobile-390} × {0 products, 1, 8+ featured, no
collections} + long store name / long `heroTitle`: no horizontal scroll
(bold 10px offset shadows, marquee), hero text readable over image, luxe
quote/news contrast, elegant arch radius not clipping `.secChip`, save →
open `/s/<slug>` and diff against preview screenshot (must match after P0s).
Guard script: assert every `THEME_PRESETS` key in `lib/themes.ts` has a
`.theme-<key>` block in `full-themes.css` and `public/themes/<key>.webp`.
