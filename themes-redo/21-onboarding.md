# 21 — Onboarding theme picker redesign

Scope: spec only. No shared edits in this round. Integrator touches
`components/onboarding.tsx` (step 2 block), `app/onboarding/onboarding.css`,
and the preview assets in `public/themes/`. No API, schema, `themeKey`
values, draft key, or step count change.

## Current state (inspected)

- Picker is step 2 of 3 in `components/onboarding.tsx` (`Store → Theme →
  Launch`), inside `.ob-card` capped at `max-width:760px`
  (`app/onboarding/onboarding.css`, `.ob-card`).
- Grid: `.ob-grid` = `repeat(auto-fill,minmax(160px,1fr))`, gap 12px;
  2 columns under 560px. Each card (`.ob-pick.ob-theme`) is a `<button>`
  with `aria-pressed`, a 16/10 `object-fit:cover` image, theme name, and
  a second line: “N demo products included”.
- Images come from `themeImage(t.key)` (`lib/theme-images.ts`):
  `/themes/preview-<key>.webp`, 1280×900, 39–96 KB each (~379 KB total).
  Per that file's own comment these are **not** full homepages —
  minimal/luxe/rose are clean photo crops, the rest are hero-style
  imagery. At ~210px wide (desktop) / ~150px (mobile), cropped to 16/10,
  no layout, type, or product grid of the theme is actually visible.
  The picker currently sells a mood photo, not the storefront.
- `THEME_PRESETS` (`lib/themes.ts`) carries a long `desc` per theme; the
  picker doesn't use it (good — keep it that way, minimal text rule).
- Selection state is border + ring only (`.ob-pick[aria-pressed="true"]`):
  no check mark, easy to miss at a glance, colour-only signal.
- Pre-selection is silent: `pickCategory()` sets `themeKey` to the
  category's `suggestedTheme` (`lib/store-categories.ts`), a CTA
  `intent.theme` overrides it, and a restored draft may set it — but
  nothing on screen says *why* that theme is selected. Worse,
  `pickCategory()` overwrites a theme the user picked by hand if they go
  Back and change category (unless `intent.theme` is set).
- Step 2 is crowded: grid, then description, phone/WhatsApp, currency,
  and the seed-products checkbox, then Back/Review. With taller preview
  cards the Review button falls far below the fold.
- Small defects to fix while here: `<img>` gets no `width`/`height`
  despite `lib/theme-images.ts` asking consumers to pass them (layout
  shift); every image is `loading="lazy"` including the first row;
  alt text (`"Minimal homepage preview"`) duplicates the visible name;
  no `:focus-visible` style on cards.

## Design goal

The preview **is** the text. One glance at a card should show the whole
homepage the seller is about to get — header, hero, product grid, footer —
in that theme's real colours and type. Card text shrinks to the theme
name plus at most one chip. Everything else (description, demo count)
moves off the card or disappears.

## Asset contract (dependency on the theme agents)

The redesign cannot fake this with CSS. Each theme needs a true
full-homepage preview render:

- Same filenames, no code churn: `public/themes/preview-<key>.webp`
  for `minimal`, `bold`, `elegant`, `fresh`, `luxe`, `rose`.
- Portrait poster of the full homepage, **3/4 aspect** (e.g. 960×1280):
  header/nav, hero, one product row/grid, and footer all visible in one
  frame — a composed full-page shot, not a literal multi-screen scroll
  capture shrunk to illegibility, and not a stock photo crop.
- Rendered with that theme's own demo products and palette; generic
  store name (the seller's name is overlaid by the UI, see below — do
  not bake a fake brand into the image).
- ≤120 KB each, sRGB. Update `width`/`height`/`alt` in
  `lib/theme-images.ts` to match the new files in the same commit.
- If a theme's new preview isn't ready, ship the card redesign anyway;
  the old 1280×900 image will letterbox (see `object-fit` rule below)
  rather than crop — visibly temporary, never silently wrong.

## Card anatomy

```
┌─────────────────────────┐
│ ● ● ●   /s/your-store   │  browser bar (28px, glass)
├─────────────────────────┤
│ [Suggested]        [✓]  │  chips overlaid on image corners
│                         │
│   full-homepage image   │  aspect-ratio 3/4, object-fit contain
│                         │
├─────────────────────────┤
│ Minimal        ● ● ●    │  name + palette dots
└─────────────────────────┘
```

- **Browser bar**: three dots + the seller's live slug
  (`/s/{slugState.slug || onboardingSlug(name, slug)}`, same expression
  the review step already uses). This is the one personalised element —
  it makes the preview read as *their* store. Slug text truncates with
  ellipsis; bar is `aria-hidden` decoration.
- **Image**: `aspect-ratio:3/4`, `object-fit:contain` on the theme's
  `background` colour, `width`/`height` attributes set, `alt=""`
  (name is adjacent visible text). First row / pre-selected card
  `loading="eager"`, rest `lazy`; add `sizes` for the grid breakpoints.
- **Footer row**: theme name only (`Minimal`, `Bold`, `Elegant`,
  `Fresh`, `Dark Luxe`, `Rose`) + three palette dots
  (`theme.primary`, `theme.accent`, `theme.background` from the preset,
  14px, 1px border so white dots stay visible). No description, no
  demo-product count — the seed checkbox below the grid already says
  “Add {themeName} demo products”, and the review step repeats the count.
- **Suggested chip**: when `t.key === categoryByKey(form.category)
  .suggestedTheme` and there is no `intent.theme`, show a small glass
  pill “Suggested” top-left. This explains the pre-selection in one
  word. No chip on other cards, no “best for…” sentences.
- **Selected state**: 2px lime border + existing ring **plus** a filled
  check badge top-right (white ✓ on `#65a30d`, 26px circle, pop
  animation reusing `ob-pop`). Never colour alone.
- Whole card is the tap target (already a `<button>`); min height is
  inherently ≫44px. Hover: existing lift + image `scale(1.02)`.
  `:focus-visible`: 3px `#84cc16` outline offset 2px.
- Broken-image fallback: card background = linear gradient of
  `primary → accent` with the theme initial centred, so a missing asset
  degrades to a branded tile, not a broken icon.

## Layout

- **Widen step 2 only.** `.ob-card` stays 760px for steps 1/3; on step 2
  it grows so previews are legible:
  `.ob-card:has(.ob-step-theme){max-width:1060px}` with
  `transition:max-width .5s cubic-bezier(.2,.8,.2,1)`. Add class
  `ob-step-theme` to the step-2 container. If `:has` is a concern for a
  target browser, fallback is harmless: grid just renders 2-up in 760px.
- **Grid**: `repeat(3,1fr)` ≥900px, `repeat(2,1fr)` below (including
  phones — 1-column × 6 portrait cards is an endless scroll and kills
  comparison; 2-up at ~165px wide still shows layout/colour, and the
  full-screen preview below covers detail). Gap 14px desktop, 10px
  mobile. Keep the staggered entrance (`animationDelay: i*50ms`).
- **Order**: keep canonical `THEME_PRESETS` order
  (minimal, bold, elegant, fresh, luxe, rose). Do **not** re-sort the
  suggested theme first — cards jumping position when the category
  changes is disorienting; the chip + pre-selection do the job.
- **Details below the grid** stay, but compact: description full-width,
  phone + currency in the existing `.ob-row`, seed checkbox. No new
  labels, no helper paragraphs.
- **Sticky action bar**: Back / Review pinned to the bottom of the
  viewport while step 2 scrolls (glass pill bar, `position:sticky;
  bottom:12px`, inside the card so it inherits width). CTA text becomes
  dynamic and still minimal: `Continue with {themeName} →`. This is the
  fix for “Review is three screens down” once cards are portrait.
  Ensure the bar never covers the checkbox: add bottom padding to the
  step container equal to bar height + 12px.
- Heading: the step label “2 · Theme” plus card names are enough.
  Demote “Pick a theme” to visually-hidden (`sr-only`) for screen
  readers instead of a visible label row.

## Full-screen preview (P1, same round if time)

Tap targets: card body = select; a small “Preview” pill bottom-right of
the image (stopPropagation) opens a dialog.

- Native `<dialog>` (or existing modal pattern if one exists): image at
  full width, scrollable if taller than viewport, theme name, one
  button `Use {name}` (selects + closes), close ✕ top-right, Esc and
  backdrop click close, focus trapped and returned to the pill.
- Reuses the same preview asset — no extra files. This is what makes
  2-up mobile cards acceptable: compare in grid, inspect full-screen.
- If cut for time, the grid still ships; do not substitute a hover-zoom
  (no hover on the phones most sellers will use).

## Behaviour fixes bundled in

1. **Manual pick survives category change.** Track `themeTouched`
   (set on card click; also true when `intent.theme` present).
   `pickCategory()` only auto-applies `suggestedTheme` when
   `!themeTouched`. Persist `themeTouched` in the existing draft
   object as an optional field — old drafts without it restore as
   `false`, no migration.
2. **Radio semantics.** Container `role="radiogroup"` labelled by the
   sr-only heading; cards `role="radio"` + `aria-checked`. Arrow-key
   navigation between cards (roving tabindex) is P1; Tab through six
   cards is acceptable for P0. `aria-label` per card:
   `"{name} theme"` + `", suggested for {category label}"` when chipped.
3. **Review-step continuity.** Step 3 hero (`.ob-review-hero`) already
   reuses `themeImage(form.themeKey)`; with portrait assets change it
   to `object-position:top` so the header/hero of the page shows, not
   the middle. No other review changes.
4. Reduced motion: add new animated pieces (check badge, card widen,
   image scale) to the existing `prefers-reduced-motion` block.

## Text inventory (complete)

Visible on step 2 after redesign: `2 · Theme` (existing stepper),
sr-only `Pick a theme`, six theme names, at most one `Suggested`,
`/s/<slug>` in browser bars, existing field labels
(`Short description`, `Phone / WhatsApp`, `Currency`,
`Add {themeName} demo products`), `Back`,
`Continue with {themeName} →`, optional `Preview` / `Use {name}`.
Nothing else. In particular: no theme descriptions, no per-card demo
counts, no “you can change this later” reassurance line (the page head
already says “Edit everything later”).

## Out of scope

- Theme editor preset rows (`components/theme-editor.tsx`,
  `components/shopify-theme-editor.tsx`) — same assets, different
  surface; align in their own round. Note they will inherit the new
  portrait previews: their 84px-tall thumbs use `object-fit:cover`, so
  they'll show the top of the homepage — acceptable, verify visually.
- Homepage theme showcase (`app/page.tsx`) — reads `THEME_PRESETS`
  directly; check it still looks right with new assets, don't redesign.
- Adding/removing themes, renaming keys, changing suggested-theme
  mapping, plan/trial copy.

## Acceptance checklist (integrator)

- [ ] 360 / 390 / 412 / 768 / 1280px: 6 cards, no horizontal scroll,
      full homepage visible in every card (nothing cropped top/bottom).
- [ ] Pre-selected card on arrival = category suggestion (or intent
      theme), check badge + ring visible without hovering.
- [ ] Change category on step 1 → suggestion moves **only if** user
      never hand-picked a theme; hand-pick then change category →
      pick survives.
- [ ] Draft restore mid-step-2 keeps theme + touched state; old-format
      draft (no `themeTouched`) still restores.
- [ ] Sticky bar visible while scrolling grid on a phone; doesn't cover
      seed checkbox or inputs; CTA names the selected theme and updates
      on selection change.
- [ ] Keyboard only: Tab reaches cards, focus ring visible, Space/Enter
      selects; screen reader announces radio state + suggested.
- [ ] Images: no layout shift on load (aspect reserved), first row
      eager, broken-asset fallback tile renders.
- [ ] `prefers-reduced-motion`: no lift/scale/pop/widen animation.
- [ ] Store creation end-to-end unchanged: same POST payload, created
      store opens in the picked theme, review hero shows page top.
