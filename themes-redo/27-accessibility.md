# Storvia Themes Redo — 27. Accessibility Rules per Theme

Scope: the nine redo themes — **zero, minimal, bold, elegant, fresh, luxe,
rose, market, studio** — using the palettes and computed ratios in
`18-tokens.md`. This file is the contract each theme must pass before it
ships: contrast, focus, reduced motion, and alt text. Where `18-tokens.md`
already proves a pair passes, this file states the guardrail that keeps it
passing (what must never be lightened, substituted, or used for text).

Ratios are WCAG relative-luminance values from `18-tokens.md` §5, computed
from those hex values (same math as `lib/accessibility.ts`:
`contrastRatio`, `meetsAA`, `readableTextColor`). Recompute whenever a hex
changes; never eyeball.

## 1. Global baseline (all nine themes, no exceptions)

### 1.1 Contrast — WCAG 2.2 AA
- Normal text (< 24px, or < 18.66px bold): **≥ 4.5:1**. Large text
  (≥ 24px, or ≥ 18.66px bold) and UI boundaries / meaningful icons: **≥ 3:1**.
- Applies to body, prices, compare-at prices, badges, buttons (rest, hover,
  active), nav, footer, announcement bar, labels, placeholders (placeholders
  are text — 4.5:1, using `--color-muted`, never a lighter grey, and never a
  substitute for a label), error/success text, sale/stock states, pagination,
  breadcrumbs, and table text.
- `--color-border` is a decorative hairline (1.16–1.92:1, bold excepted). It
  must never be the only boundary of an input, button, selected state, or
  table structure — use `--color-border-strong` (≥ 4.55:1 on bg in every
  theme) for anything a shopper must perceive to operate the page.
- **Gradients** (studio hero/badge decoration): text never sits on a gradient
  unless the *worst* stop under the glyphs passes. Buttons and text use solid
  `--color-accent` (per `18-tokens.md` §5.9).
- **Text over images / glass:** seller hero images are unknown, so a solid or
  ≥ 70%-opacity scrim behind the text block is mandatory; test against the
  scrim composited over the brightest/darkest plausible image area. Never
  assume the photo is dark/light enough.
- **Not colour alone:** sale, sold-out, selected variant, error, success,
  required field, current nav item, and rating must also differ by text, icon,
  shape, underline, or weight. Sale/success text: `#B91C1C` / `#15803D` on
  light surfaces, `#FCA5A5` / `#86EFAC` on luxe (per `18-tokens.md` §3),
  always with the label word.
- **Disabled controls** are exempt from contrast minimums but must look
  disabled by more than colour and carry `disabled`/`aria-disabled`; they must
  not be the only way to learn information.
- **Seller-customised colours:** validate every resulting pair with `meetsAA()`
  from `lib/accessibility.ts`, show `contrastWarning()` in the editor, and
  auto-pick button text with `readableTextColor()`. A preset passing does not
  make a seller's edit pass; warn before publish, never silently ship.
- **Forced-colors mode** (`@media (forced-colors: active)`): keep outlines
  (`outline: 2px solid CanvasText` for focus), give cards/buttons a real border
  where the design relied on shadow/background, and never convey content by
  background image alone.

### 1.2 Focus
- Every interactive element (link, button, input, select, textarea, summary,
  `[tabindex]`, clickable product card, carousel/drawer/modal control) gets a
  visible `:focus-visible` indicator in the theme's `--color-focus`.
  `outline: none` without a replacement is a ship-blocker.
- Indicator: **≥ 2px solid, ≥ 3:1 against both the element and the adjacent
  background**, `outline-offset ≥ 2px` so it is not swallowed by the element's
  own border/shadow and not clipped by `overflow: hidden` cards. On accent-
  filled buttons (where `--color-focus` ≈ the fill) use a **double ring**:
  inner ring in `--color-on-accent`, outer ring in `--color-focus`/text colour,
  so one ring always contrasts. Per-theme ring colours are in §2.
- Focus is never conveyed by colour change alone, shadow alone, or the hover
  animation (lift/underline-slide/shadow-shift) alone.
- Focus order = visual/DOM order; no positive `tabindex`. Sticky headers
  (market especially) must not cover the focused element: `scroll-margin-top`
  on targets = header height + 8px.
- Skip link ("Skip to content") is the first focusable element on every
  storefront page, visible on focus, ≥ 4.5:1, styled per theme but present in
  all nine.
- Modals/drawers (cart, search, mobile nav, quick view): focus moves in on
  open, trapped while open, `Esc` closes, focus returns to the trigger.
  Carousels pause on focus/hover; controls are labelled buttons.
- Touch targets ≥ 24×24px (WCAG 2.2 AA minimum), 44×44px preferred for primary
  actions, quantity steppers, and icon-only buttons — including in dense
  market layouts, where density is not an excuse for tiny targets.

### 1.3 Reduced motion
```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```
Plus the per-theme signature motions in §2. Under reduced motion:
- No parallax, marquee/ticker, auto-advancing carousel, falling/floating
  particles, pulsing glow, shimmer sweep, image zoom/pan (Ken Burns), hover
  lift/tilt/skew, or staggered entrances. Content appears in its final state
  immediately — nothing may sit at `opacity: 0` waiting for an animation that
  will not run.
- Autoplaying video/background motion stops on the poster frame; rotating
  announcement messages (studio/market) show the first message statically.
- Smooth scrolling becomes instant, including anchor jumps and back-to-top.
- Nothing flashes more than 3 times per second, ever, in any theme or motion
  setting. Loading indicators become slow/non-flashing or static text.

### 1.4 Alt text
Decision order for every image:
1. **Decorative** (texture, pattern, shape, flourish adding nothing beyond
   adjacent text): `alt=""`, `aria-hidden="true"` on wrappers/SVGs. Never omit
   the `alt` attribute.
2. **Informative** (product, collection, hero showing the actual goods):
   product name + distinguishing variant, e.g. `alt="Linen shirt — sand, front
   view"`. No "image of", no filename, no keyword stuffing, ≤ ~125 chars.
3. **Functional** (image is the link/button, icon-only control): alt /
   `aria-label` names the action/destination, not the picture. Logo link is
   labelled "<Store> — home" with the img `alt=""` inside (no duplication);
   search/cart/menu icons get `aria-label="Search"` etc., icon `aria-hidden`.
4. **Text in images:** forbidden for prices, sale %, headings, CTAs — that text
   lives in the DOM. If a seller banner unavoidably contains text, its alt
   reproduces it verbatim.
- **Seller uploads:** use the seller's alt field when provided; fallback is the
  product/collection title — never the filename, never empty for a product's
  main image. Prompt for alt on upload in the editor.
- **Theme preview images** name the theme and look (as in
  `lib/theme-images.ts`); if the whole picker card is one button, the image is
  decorative inside it and the button label carries the name, so it is not
  announced twice.
- Ratings, badges, status icons: text equivalent ("Rated 4.5 out of 5",
  "Sold out"), graphic `aria-hidden`.
- Alt text is in the storefront's language; do not hard-code English alt into
  a non-English store.

## 2. Per-theme rules

### 2.1 zero — colourless baseline
Tokens: bg `#FFFFFF`, text/accent/focus `#09090B`, muted `#52525B`.
Proven: text/bg **19.90**, muted/bg **7.73**, on-accent/accent **19.90**.

- **Contrast:** passes everywhere with margin; keep it that way. Grey
  secondary text never goes lighter than `--color-muted` `#52525B`; hairline
  `--color-border #E4E4E7` is decorative only, inputs/buttons use
  `--color-border-strong #71717A` (4.83). Eyebrow labels (0.75rem uppercase
  muted) are normal text: 7.73 passes, do not dim them further. With no brand
  colour, sale/success rely on the §1.1 semantic colours **plus** label text —
  never on red/green alone.
- **Focus:** `outline: 2px solid #09090B; outline-offset: 3px`. On black
  primary buttons: white inner ring + black outer ring. Because separation is
  by border/surface only (no shadows), the focus ring must not be confused
  with the card hairline — offset is what distinguishes it; do not reduce it.
- **Reduced motion:** hover only lightens the black (no lift, per tokens);
  disable fade/slide entrances and image zoom. Nothing in this theme may
  *require* motion to reveal an affordance — links are underlined or otherwise
  marked at rest.
- **Alt:** seller photography carries the colour, so product/hero alt must
  name the product and its colour/variant — a screen-reader shopper gets no
  help from the chrome. Grey panels/dividers: decorative.

### 2.2 minimal — warm and quiet
Tokens: bg `#FAFAF8`, text `#1C1917`, muted `#57534E`, accent/focus `#292524`.
Proven: text/bg **16.73**, muted/bg **7.30**, accent/bg **14.52**,
border-strong/bg **4.59**.

- **Contrast:** comfortable margins; the risk is "quiet" styling eroding them.
  Light display weight (500) at small sizes still needs 4.5:1 — it has it
  (16.73) only while text stays `--color-text`; do not set body copy in muted
  at light weights below 16px. Transparent secondary buttons use
  `--color-border-strong #78716C` (4.59) — the hairline `#E7E5E4` must never
  be a button/input boundary. Ghost links muted→text on hover must be
  identifiable at rest (underline or context), not only on hover.
- **Focus:** `outline: 2px solid #292524; outline-offset: 3px`, following the
  pill radius on buttons/chips. On stone-black primary: white inner + stone
  outer double ring. Focus ring visible on bg, surface, and surface-2
  `#F1EFE9` alike — check all three.
- **Reduced motion:** disable fade-up entrances, image hover zoom, underline
  slides. Whitespace is the design; removing motion must not collapse the
  calm hierarchy or hide content.
- **Alt:** editorial imagery alt names the product, not the mood ("calm
  minimal aesthetic" is not alt text). Stone/surface-2 section panels and
  hairlines: decorative.

### 2.3 bold — loud, neo-brutalist
Tokens: bg `#FFFFFF`, text/focus `#111827`, accent `#DC2626`, highlight
yellow `#FACC15`. Proven: text/bg **17.74**, on-accent/accent **4.83**,
accent/bg **4.83**, text-on-yellow **11.58**, border/bg **17.74**.

- **Contrast:** red accent pairs are the tightest in the theme (4.83) — **do
  not lighten the red**; hover `#B91C1C` (6.47) is the direction of travel.
  Yellow `#FACC15` is a highlight/badge fill only, always with `#111827` text
  (11.58); never white text on yellow, never yellow text/icons/borders on
  white, never the primary button background. Pale-yellow surface-2
  `#FEF9C3` promo strips: text stays `--color-text`, recompute if muted is
  used on it. Uppercase Archivo headlines: check descenders/accents are not
  clipped at 200% zoom; uppercase body text is forbidden (headlines/labels
  only) for readability.
- **Focus:** `outline: 3px solid #111827; outline-offset: 2px` — thick to match
  the 2px borders, but offset so it reads as focus, not as the element's own
  border. On red primary buttons: white inner ring + black outer ring. The
  hard offset shadow is decoration, never the focus indicator; focus must
  survive forced-colors/shadow removal.
- **Reduced motion:** stop marquee/ticker, sticker wiggle/rotation, hover
  shadow-shift (`translate(2px,2px)`) and active press-shift, hazard-stripe
  animation. No flashing red/yellow/black alternation. Static hard shadows
  may remain.
- **Alt:** hazard stripes, stickers, starbursts, offset-shadow shapes are
  decorative (`aria-hidden`) unless they carry the offer — then the offer is
  DOM text ("Sale −20%"), not baked into a sticker image. Flat-lay hero alt
  names the garments shown.

### 2.4 elegant — ivory and antique gold
Tokens: bg `#FDFBF7`, text `#1F1B16`, muted `#6B6257`, accent/focus
`#8A6D3B`. Proven: text/bg **16.56**, muted/bg **5.79**, on-accent/accent
**4.85**, accent/bg **4.69**, border-strong/bg **4.69**.

- **Contrast:** the gold is deliberately dark so it can carry text — accent
  pairs are the tightest in the theme (4.69/4.85), so **do not lighten the
  gold** for a "more metallic" look; brighter golds (e.g. the old preset's
  `#a67c2e`, 3.51 on ivory) fail for small text and are forbidden for text,
  links, prices, and button fills. Tracked-caps eyebrows/buttons (0.8125rem,
  0.14em) are normal text: gold passes at 4.69 only at full opacity — no
  opacity-dimmed gold labels. Italic Playfair is for pull-quotes only, not
  body copy or prices.
- **Focus:** `outline: 2px solid #8A6D3B; outline-offset: 3px` (4.69 on bg).
  On gold primary buttons: white inner ring + gold/dark outer ring — gold on
  gold is no indicator. Hairline rules must not be mistaken for focus; offset
  distinguishes them.
- **Reduced motion:** disable gold shimmer/sheen sweeps, slow image zoom,
  fade-and-rise entrances, rule-drawing animations; final state immediately.
- **Alt:** arch frames, double rules, flourishes decorative. Atelier hero alt
  describes garments/products shown; pure-mood hero beside a headline gets
  `alt=""` so it does not compete with the headline.

### 2.5 fresh — green and rounded
Tokens: bg `#F0FDF4`, text `#052E16`, muted `#365314`, accent/focus `#15803D`.
Proven: text/bg **14.24**, muted/bg **8.34**, on-accent/accent **5.02**,
accent/bg **4.79**, border-strong/bg **4.79**.

- **Contrast:** accent pairs pass but with modest margin (4.79/5.02) — do not
  lighten the green toward lime for text, links, borders, or button fills;
  bright lime (old preset `#65a30d`, 2.98 on its bg, white-on-lime 3.09) is
  decorative-fill-only if used at all, always with dark text. Text on
  surface-2 `#DCFCE7` panels and any seed-dot/pattern backdrop must be tested
  against that surface, not the base bg; body text sits on a solid surface if
  a pattern drops it below 4.5:1. Leaf/organic badge shapes never carry
  meaning alone — price/offer text is in the DOM.
- **Focus:** `outline: 3px solid #15803D; outline-offset: 2px`, following pill
  radius. On green primary buttons: white inner + green outer double ring;
  the soft green button shadow is not a focus cue.
- **Reduced motion:** stop leaf sway, floating/bobbing elements, dot
  parallax/drift, card tilt, hover lift (`translateY(-1px)`). Rounded/leaf
  shapes are static design and stay; they must not animate into place.
- **Alt:** seed dots, leaf shapes, dotted stitching decorative — a screen
  reader must never hear about stitching. Produce/market hero alt names what
  is sold ("Crate of vegetables, citrus and honey" style). Badge graphics
  `aria-hidden`, their text read as text.

### 2.6 luxe — dark with champagne gold
Tokens: bg `#0C0A09`, surface `#1C1917`, text `#FAFAF9`, muted `#D6D3D1`,
accent/focus `#C9A86A`, on-accent `#1C1917`. Proven: text/bg **18.92**,
muted/bg **13.26**, accent/bg **8.74**, on-accent/accent **7.74**,
border-strong/bg **7.83**.

- **Contrast:** champagne on near-black is strong (8.74) and may carry text,
  links, and tracked-caps labels at full opacity — opacity-dimmed gold must
  be recomputed, opacity is contrast loss. **White text on champagne is
  forbidden** (≈2.2:1); on-accent is always near-black `#1C1917`. Hover
  lightens the accent to `#D8BC82` and contrast rises (9.52) — keep that
  direction, never darken gold toward the bg. `--color-border #44403C` is a
  decorative hairline on dark; inputs/controls use `--color-border-strong
  #A8A29E` (7.83). Muted `#D6D3D1` is safe for long copy (11.74 on surface);
  do not introduce a dimmer grey for captions. Check third-party widgets
  (maps, payment frames, review embeds) against the dark surface; a white
  widget box needs a border/label so it does not read as a hole. Cinematic
  hero text needs the §1.1 scrim.
- **Focus:** `outline: 2px solid #C9A86A; outline-offset: 3px` on dark
  surfaces (8.74); optional white outer ring for separation over photos. On
  champagne buttons: black outline + white offset ring. Keep offset ≥ 2px and
  no `overflow: hidden` clipping, so the ring shows against product photos,
  not just flat bg.
- **Reduced motion:** disable cinematic hero pan/zoom (Ken Burns), gold
  shimmer, glow pulsing, fade-through-black section transitions. Static hero
  frame, instant sections.
- **Alt:** gold rules, noir texture, glow decorative. Cinematic hero showing
  products: alt names them; atmosphere behind a headline: `alt=""`. Never bake
  store name/offer into the hero image as the only copy. Dark product photos
  on dark cards still need full product alt — low visual contrast in a photo
  is exactly when alt matters.

### 2.7 rose — blush and deep rose
Tokens: bg `#FFF7F8`, text `#4C0519`, muted `#8A3A4F`, accent/focus `#BE123C`.
Proven: text/bg **14.83**, muted/bg **7.11**, on-accent/accent **6.29**,
accent/bg **5.96**.

- **Contrast:** the accent is deliberately deep rose; **pastel/bright pink
  buttons or small pink text with white/light text are forbidden** (old preset
  `#ec4899`: 3.35 on blush, white-on-it 3.53). Bright pink may appear only as
  decorative fill/large graphic, never text, links, prices, or control
  boundaries. If a gradient is introduced on pills, every stop under white
  text must be at least as dark as `#BE123C` (6.29) — test the worst stop.
  Glass/frosted panels over blush or photos follow the §1.1 scrim rule.
  Italic Fraunces for quotes/gift messages only, not prices/body.
- **Focus:** `outline: 3px solid #BE123C; outline-offset: 2px`, following pill
  radius (5.96 on bg). On deep-rose buttons: white inner + rose outer double
  ring. Scalloped/lace edges must not clip the outline — focusable elements
  sit inside the scallop safe area or the ring renders outside it. The soft
  rose shadow/glow is never the focus cue.
- **Reduced motion:** stop falling petals, floating/pulsing hearts, glow
  breathing, lace shimmer, hover lift. Static petals/hearts may remain as
  decoration; nothing drifts, falls, or pulses.
- **Alt:** hearts, petals, scalloped lace, heart nav separators decorative
  (`aria-hidden`) — separators never announced between nav items. Beauty
  hero/product alt names product and shade. Heart rating/wishlist graphics get
  text equivalents ("Add to wishlist", "Rated 4.5 out of 5"), heart
  `aria-hidden`.

### 2.8 market — dense, deal-driven commerce
Tokens: bg `#F8FAFC`, text `#0F172A`, muted `#475569`, accent/focus `#C2410C`,
teal secondary `#0F766E`, sale `#DC2626`, price/success green `#15803D`.
Proven: text/bg **17.06**, muted/bg **7.24**, on-accent/accent **5.18**,
accent/bg **4.95**, white-on-teal **5.47**, border-strong/bg **4.55**.

- **Contrast:** **do not substitute brighter orange `#EA580C`** for the accent
  (white on it ≈3.5:1, fails). Deal badges (0.6875rem uppercase) are normal
  text: ≥ 4.5:1 on their soft fill, and the discount is DOM text ("−20%"),
  not colour/shape alone. Strikethrough compare-at price in muted must still
  pass 4.5:1 (muted/bg 7.24 does; do not dim it further for "de-emphasis").
  Rating stars: filled vs empty must differ by shape/fill *and* carry the
  numeric rating as text. Dense small type floor: nothing below 11px, body/
  price text ≥ 13px, line-height ≥ 1.5.
- **Focus:** `outline: 2px solid #C2410C; outline-offset: 2px` on light
  surfaces (4.95); on orange primary and teal secondary buttons: white inner
  + dark outer double ring. In dense grids the ring must not be clipped by
  neighbouring cards — offset outward, `z-index` above siblings. Sticky
  header + sticky mobile buy-bar: `scroll-margin` top *and* bottom so focus
  is never hidden under either bar.
- **Reduced motion:** stop deal-ticker/marquee, countdown flip animations
  (countdown value itself updates as text, `aria-live` off or polite-summary
  only — never announce every second), carousel auto-advance, hover shadow
  lift. Skeleton shimmer becomes static blocks.
- **Alt:** dense grids are where alt discipline matters most: every product
  thumbnail alt = product title (+ variant), never empty, never filename —
  with dozens of cards, empty alt makes the catalogue unnavigable. Promo/
  banner tiles: alt reproduces the offer text or the tile is a labelled link
  with decorative image inside. Payment/delivery icons get text labels
  ("Cash on delivery"), icon `aria-hidden`. Star graphics `aria-hidden` with
  "Rated X out of 5" text.

### 2.9 studio — creative violet
Tokens: bg `#FAFAFF`, text `#1E1B4B`, muted `#433D5E`, accent/focus `#6D28D9`.
Proven: text/bg **15.36**, muted/bg **9.76**, on-accent/accent **7.10**,
accent/bg **6.83**, border-strong/bg **5.48**.

- **Contrast:** comfortable margins; the risk is the violet→fuchsia gradient.
  Gradient is hero-background/badge decoration only — buttons and text always
  solid `--color-accent`; any text over the gradient tests the worst (lightest)
  stop or sits on a scrim. Mono eyebrow/price/SKU text (0.8125rem) is normal
  text: 4.5:1 minimum, muted `#433D5E` (9.76) passes, do not dim it.
  Asymmetric media radius (`16px 16px 16px 4px`) is media-only — never on text
  containers or focusable elements, where it would distort the focus ring.
- **Focus:** `outline: 2px solid #6D28D9; outline-offset: 3px` (6.83 on bg),
  following the 12px button radius. On violet buttons: white inner + violet
  outer double ring. Offset shadow is decoration, not the indicator.
- **Reduced motion:** stop gradient drift/animation, rotating announcement
  messages (show first statically; rotation also pauses on hover/focus when
  motion is allowed), hover lift, asymmetric-corner morphs, marquee. Static
  gradient may remain.
- **Alt:** gradient blobs, offset-shadow shapes, asymmetric frames decorative.
  Portfolio/artwork imagery is the product here: alt names the work, medium,
  and variant ("Risograph print — violet, A3"), not "studio artwork".
  Category icon-or-photo tiles: if icon + label, icon `aria-hidden` and label
  is the accessible name; if photo tile is the link, alt/label names the
  category destination.

## 3. Acceptance checklist (per theme, before ship)

- [ ] Every text/background pair (incl. hover/active, badges, announcement
      bar, footer, placeholders, errors, surface-2 panels) measured ≥ 4.5:1
      (≥ 3:1 only where genuinely large/UI); gradients at worst stop;
      image/glass text against its scrim.
- [ ] Theme guardrails enforced: bold red / elegant gold / fresh green /
      market orange not lightened; no white text on bold yellow, luxe
      champagne, or rose bright pink; market `#EA580C` not substituted;
      studio gradient never under text/buttons.
- [ ] `--color-border` never the sole boundary of a control;
      `--color-border-strong` used for inputs/buttons/selected states.
- [ ] Full keyboard walk (home, collection, product, cart drawer, search,
      checkout entry): per-theme focus ring visible on bg/surface/surface-2
      and on accent buttons (double ring), order logical, skip link works,
      sticky bars never cover focus, `Esc` closes overlays, focus returns.
- [ ] `prefers-reduced-motion: reduce` emulated: no parallax/marquee/petals/
      shimmer/zoom/auto-carousel/rotating announcements; nothing stuck
      invisible; smooth scroll off; countdowns not announced per second.
- [ ] Forced-colors mode: focus outline and control boundaries still visible.
- [ ] Alt audit: no missing `alt`; decorative motifs `alt=""`/`aria-hidden`;
      product images name the product (incl. every market grid thumbnail);
      logo/icon controls name the action; no text baked into images;
      seller-alt fallback = title, not filename.
- [ ] 200% zoom / 320px width: no clipped uppercase/italic headlines, no
      horizontal scroll, focus ring not clipped by card overflow, scallops,
      or dense-grid neighbours; targets ≥ 24px (44px primary).
- [ ] Seller colour edits re-validated with `meetsAA()` / `contrastWarning()`
      in the editor; failing palettes warn before publish.
