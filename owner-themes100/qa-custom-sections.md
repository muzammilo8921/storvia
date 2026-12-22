# QA — custom sections vs new full themes (agent 91)

Scope checked: `app/s/[storeSlug]/page.tsx`, `components/full-theme-home.tsx`,
`lib/sanitize.ts`, `lib/sections.ts`, `lib/custom-theme.ts`,
`app/api/dashboard/[slug]/[resource]/route.ts` (resource=theme),
`components/{theme-editor,shopify-theme-editor,sections-builder}.tsx`,
`app/s/[storeSlug]/{storefront-home,full-themes}.css`. No build run.

## Verdict
Custom/AI sections survive the theme rebuild (not in `covered`, sanitized
3×: save → render → preview, CSS scoped+idempotent). 3 real defects below,
rest is regression checklist. Fix order: P1 → P2 → P3.

## P1 — Testimonials duplicate; seller order silently lost
`page.tsx:20` `covered=new Set(['hero','featured','collections','products',
'newsletter','banner','slideshow'])` but `FullThemeHome` also renders
testimonials (`.ft-quotes`, hardcoded QUOTES) → a seller `testimonials`
section renders a SECOND reviews block under the theme's. Also every
non-covered section (custom, testimonials, faq, countdown, richtext…)
renders after `<FullThemeHome/>` i.e. below newsletter, whatever order
the seller set in the editor; covered sections they edited (hero title
aside) vanish with no notice.
Fix (pick one, don't do both): add `'testimonials'` to `covered`, OR drop
`.ft-quotes` when an enabled testimonials section exists:
```tsx
// page.tsx
const hasQuotes=store.sectionsArr.some((s:any)=>s.enabled&&s.type==='testimonials');
<FullThemeHome … hideQuotes={hasQuotes}/>
// full-theme-home.tsx: {!hideQuotes&&<section className="ft-sec ft-reveal">…quotes…</section>}
```
Preferred: second (seller's real reviews beat hardcoded ones — also a
trust issue: QUOTES are invented names on every live store).
For order: at minimum label in `shopify-theme-editor.tsx` Add-section UI:
"Extra sections appear below the theme homepage." Full fix = slot prop:
split sections at a `custom` anchor — out of scope for this round.

## P2 — Empty / disabled-looking custom section leaves a 44px hole
`page.tsx:34-37`: enabled custom with empty `html` (or html that sanitizes
to nothing, e.g. only `<script>`) still renders
`<section class="custom-section sv-…" style={wrap}>` with `marginBottom:44`.
Same for whitespace-only. Guard before render:
```tsx
if(s.type==='custom'){const inner=sanitizeHtml(applyStoreVars(s.html||'',{name:store.name,currency}));
 if(!inner.replace(/<[^>]+>/g,'').trim()&&!/<(img|video|audio)/.test(inner))return null;
 …<div dangerouslySetInnerHTML={{__html:inner}}/>}
```
Also compute `inner` once (currently sanitize+vars inline in JSX).

## P3 — Custom sections get no theme animation / width container
Theme blocks use `.ft-reveal` + stagger `--i`; custom sections pop in
un-animated and sit in `.sv-store-home` flow while `.ft-sec` is padded —
check horizontal alignment at 360px vs `.ft-sec` (custom may touch edges
or double-pad when `settings.paddingY` set: `wrap.padding=…px 20px`).
Fix: wrap custom render in the same reveal/container classes the theme
uses (reuse, don't invent): `className={\`custom-section ft-reveal ${cls}\`}`
only if `.ft-reveal` is CSS-only/IO-safe for late content — verify in
`full-themes.css` that reveal doesn't leave opacity:0 if JS/IO misses it
(no-JS + reduced-motion must show content). Never animate opacity from
JS-only state for seller HTML.

## Security regression tests (must all stay inert on /s/<slug>)
Add a store with one custom section per payload; assert in rendered HTML:
1. `<script>`, `<iframe>`, `<svg onload>`, `<img src=x onerror=…>`,
   `&#106;avascript:` href, `data:text/html` img → stripped (`lib/sanitize.ts`
   DROP_WITH_CONTENT / safeUrl). `data:image/webp` img → allowed.
2. CSS: `body{display:none}`, `*{position:fixed;inset:0}`, `@import url(…)`,
   `h2{background:url(javascript:…)}`, `</style><script>` in css →
   scoped to `.sv-<id>`, fixed/import dropped, no breakout.
3. Two custom sections, same class names + same `@keyframes fade` →
   keyframes namespaced per section, no cross-styling; re-save twice →
   selectors NOT double-prefixed (scopeSelector idempotence) and editor
   preview (`theme-editor.tsx:86`, `shopify-theme-editor.tsx:496`) matches
   storefront pixel-for-pixel.
4. `{{store.name}}`/`{{store.currency}}` substituted (`applyStoreVars`);
   unknown `{{…}}` left harmless; store name containing `<b>` stays escaped
   — verify order: vars applied BEFORE sanitize in page.tsx (yes) so an
   HTML-y store name cannot inject. Keep that order.
5. Limits: html 20k / css 10k (`CUSTOM_HTML_MAX/CSS_MAX`), 40 sections
   (`normalizeSections`) — paste 25k html, save must truncate not 500.

## Mobile / theme-fit checks (360×740 + 412×915, all 6 presets)
- Wide `<table>`, `<pre>`, 1200px `<img>`, long unbroken URL in custom
  section: no horizontal scroll (guards exist: `storefront-home.css:172,193`,
  `globals.css:41` — re-verify they still load after full-themes.css import
  order in page.tsx:3-4; later file wins on equal specificity).
- Custom section with own dark bg + each preset (minimal…rose): text
  contrast ok, no theme `.ft-*` rule leaks in (selectors must stay
  `.ft-home`-scoped; custom is sibling, not child — confirm in CSS).
- Switching preset in editor keeps sections (theme-editor.tsx:39 promises
  this): apply each of 6 themes → custom section still present+enabled.
- Images in custom HTML: only existing `/themes/<key>.webp`,
  `/products/*.webp` in seeded/demo content; broken src must not collapse
  layout (alt text + max-width already; add min-height only if CLS seen).
- No bottom pill menu reappears from custom CSS (`position:fixed` blocked
  at sanitize — test payload 2 above proves it).

## Editor QA
- Add custom via all 3 paths: sections-builder, theme-editor "Add my
  section", shopify-theme-editor AI/library (`storvia:<slug>:custom-sections`
  localStorage) → each saves via POST resource=theme and renders identical.
- Duplicate section (`duplicateSection`) → new id → distinct `.sv-` class,
  editing copy's CSS doesn't restyle original.
- Disable toggle → gone from storefront, still in editor; delete → gone
  both; reorder two customs → storefront order follows (within extra block).
- Shopify theme-import (`theme-import/route.ts:106`) custom_liquid →
  becomes custom section, sanitized, no Liquid tags rendered raw.

## Pass criteria
P1–P3 fixed; payloads 1–5 inert; 6 presets × 2 widths no overflow/dupes;
preview == storefront for same section. Owner-login work must not touch
any of: `lib/sanitize.ts`, section render block page.tsx:24-68, covered set.
