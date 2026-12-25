# 20 — Theme featured / preview images: plan

Agent 20/30, read-only inspection of `public/themes/` + every theme picker.
No shared files edited. This is the plan for whoever regenerates the images
**after** the themes-redo design is frozen.

## Rule that drives everything

Featured image per theme = a screenshot of that theme's actual homepage
(user's settled rule; already the intent in `lib/theme-images.ts`).
So a preview is never an AI/stock photo, and it is never reused across a
redesign: if the redo changes a homepage, its preview is stale the moment
the new design ships. Hero photos (`<key>.webp`) are the opposite — clean
artwork with no baked-in UI, reusable across redesigns.

## Current inventory (verified on disk, 2026-12-24)

| Theme | Hero `<key>.webp` | Preview `preview-<key>.webp` |
|---|---|---|
| minimal | 1280×566, 34 KB | 1280×900, 39 KB |
| bold | 1280×720, 122 KB | 1280×900, 96 KB |
| elegant | 1280×720, 92 KB | 1280×900, 63 KB |
| fresh | 1280×720, 116 KB | 1280×900, 81 KB |
| luxe | 1280×812, 51 KB | 1280×900, 45 KB |
| rose | 1280×522, 47 KB | 1280×900, 55 KB |

Totals: previews 379 KB, heroes 462 KB. All WebP, all in `public/themes/`,
no other sizes/variants exist. Visually confirmed: previews are real
homepage screenshots (header, hero, marquee, "Shop by category" heading);
heroes are clean crops of the same imagery with no UI baked in.

## Where previews are consumed (the picker surfaces)

1. **Platform homepage** — `app/page.tsx:47-48` hardcodes
   `/themes/preview-${key}.webp`; `components/home-client.tsx`
   `ThemeShowcase` renders it twice: main stage (`.sv-theme-preview>img`,
   `app/home.css:191`: width 100%, **height 440px fixed**, `object-fit:cover`,
   no `object-position`; 300px on ≤820px) and 6 cards (`.sv-theme-card`,
   height 190px, cover). Same URL both places, so one download, cached.
2. **Onboarding picker** — `components/onboarding.tsx:179` via
   `themeImage()`; `.ob-theme img` is `aspect-ratio:16/10`, cover
   (`app/onboarding/onboarding.css:35`). Also the review hero (:201),
   full-bleed cover, min-height 190px.
3. **Theme editor (legacy)** — `components/theme-editor.tsx:52`, cover,
   height 84px strip.
4. **Shopify-style editor** — `components/shopify-theme-editor.tsx:765`,
   cover, height 52px strip.
5. **Owner themes** — `components/owner-themes.tsx:19-20`, hardcodes path
   **and** the 6-preset list; `aspectRatio:'16/10'`, cover,
   `objectPosition:'top'` (the only surface that anchors the top).

Heroes are consumed by `lib/themes.ts` (`theme.heroImage`),
`components/full-theme-home.tsx` (hero **and** banner reuse the same file,
cover, hero min-height `min(72vh,620px)`), the homepage order strip
(`app/page.tsx:103`, elegant+fresh only, declared 1280×720 — correct for
those two), and as stock fallback in `components/featured-stores.tsx`
(correctly deprioritised below a store's own product photo — keep).

## Problems found

1. **Crop mismatch on the homepage.** Preview aspect is 1280/900 = 1.42,
   but the desktop stage is ≈868×440 (1.97) and cards ≈368×190 (1.94).
   Centre-crop shows only ~72% of the height: the store header at the top
   and the "Shop by category" row at the bottom are cut off — exactly the
   parts that prove it's a real homepage. On mobile the stage is ~350×300
   (1.17), so the sides crop instead (~82% of width visible).
2. **No responsive variants, no `srcset`.** Plain `<img>` everywhere (Next
   image optimizer unused). A phone card ~350px wide and a 52px editor
   strip both download the full 1280px file. Homepage loads all six
   previews (379 KB) below the fold, lazy — acceptable, but thumbs would
   cut it to ~1/3.
3. **Missing width/height** in onboarding, both editors and owner-themes
   (homepage has 1280×900). Onboarding/owner reserve space via CSS
   aspect-ratio; editors via fixed height — so no CLS today, but
   `THEME_IMAGES` already carries width/height/alt and most consumers
   ignore them (onboarding and editors also ignore the curated `alt`).
4. **Two hardcodes bypass the single source**: `app/page.tsx:48` and
   `components/owner-themes.tsx:19` build the path by string instead of
   `themeImage()` from `lib/theme-images.ts`. Any rename/version bump must
   touch three places or silently 404/stale.
5. **Cache trap**: `next.config.mjs` serves `/themes/*` with
   `max-age=86400, stale-while-revalidate=604800`. Overwriting
   `preview-<key>.webp` in place can leave returning visitors on the old
   screenshot for days. New captures need versioned filenames (or a query
   version) — see naming below.
6. **Per-theme legibility in current captures** (fix in the theme, then
   re-capture; never paint over the screenshot):
   - **luxe**: hero headline "Noir & gold boutique." and both buttons are
     dark-on-dark, effectively unreadable even at full size. Needs a
     stronger shade / gold-light text before capture.
   - **minimal**: the "MINIMAL STORE" kicker is partly hidden behind the
     model; white headline on pale background is borderline at card size.
   - **bold / elegant / fresh / rose**: headline + CTAs legible; bold is
     the strongest at thumbnail size. Rose's subject sits right-of-centre,
     so the mobile side-crop and editor strips lose her — focal point
     matters (below).

## Decision: reuse vs generate, per theme

| Theme | Preview | Hero photo |
|---|---|---|
| minimal | **Regenerate** (screenshot of redone homepage) | Reuse as-is (1280×566) |
| bold | **Regenerate** | Reuse as-is (1280×720) |
| elegant | **Regenerate** | Reuse as-is (1280×720) |
| fresh | **Regenerate** | Reuse as-is (1280×720) |
| luxe | **Regenerate**, only after contrast fix | Reuse; optional re-crop 1280×812 → 1280×720 to match siblings |
| rose | **Regenerate** | Reuse as-is (1280×522) |

- **All six previews regenerate** — not because the current ones are bad
  (they're good screenshots), but because featured = homepage and the
  homepage is being redone. Reusing an old preview would advertise a
  design the seller no longer gets. Capture **once, after design freeze**;
  capturing mid-redo wastes the round.
- **All six heroes reuse.** Clean, on-brief, no baked UI. Do not upscale
  the 1280px sources; inconsistent heights (522–812) are harmless because
  every consumer is `object-fit:cover`. Only regenerate a hero if the redo
  changes that theme's category/art direction — then master at 1920×1080,
  export 1600×900 + 800×450.
- If a theme's homepage ends up **unchanged** by the redo, its current
  preview may be kept — but still re-export it through the new
  dimensions/naming below so the set stays uniform.

## Target dimensions & variants

One capture per theme, two exports:

| Export | Size | Aspect | Used by |
|---|---|---|---|
| `preview-<key>-v2.webp` | **1280×800** | 16/10 | homepage stage, onboarding review |
| `preview-<key>-v2-640.webp` | **640×400** | 16/10 | homepage cards, onboarding grid, both editors, owner themes |

Why 16/10: onboarding and owner already render 16/10; aligning the file to
the box ends the crop there, and 1280 wide is ≥1.4× the 868px desktop stage
(sharp on retina-ish, no waste). Budgets: full ≤90 KB, thumb ≤35 KB,
WebP quality ~78–82 (current set already lands 39–96 KB at 1280×900, so
1280×800 fits; bold is the one to watch).

Companion CSS change (for the integrator, not done here): homepage stage
`.sv-theme-preview>img` from fixed `height:440px` to
`aspect-ratio:16/10; height:auto; object-position:top` (≈543px tall at
desktop width), cards keep 190px but add `object-position:top`. If the
440px height must stay, `object-position:top` alone still saves the header
+ hero and sacrifices only the category row — strictly better than centre.
Editors' 52/84px strips should also get `object-position:top` so they show
header+hero, not a mid-photo band.

Wire `srcset`/`sizes` on homepage + onboarding
(`640w` thumb, `1280w` full), and pass `width`/`height` + curated `alt`
from `THEME_IMAGES` in every consumer.

## Capture protocol (so all six match)

1. Seed one demo store per theme with that theme's own demo products
   (`lib/theme-demo-products.ts`), realistic store name per theme
   (as now: Minimal Store, Bold Store, Elegant Atelier, Fresh Market,
   Dark Luxe, Rose Beauty), same prices/copy pattern across themes.
2. Viewport **1280×800, DPR 1**, scroll top. Composition must include:
   announcement/header, full hero with headline + both CTAs, marquee strip,
   and the top of the next section heading — the "this is a real store"
   proof. Keep headline/CTAs inside the centre 70% width so mobile
   side-crop keeps them.
3. Freeze motion before capture: `prefers-reduced-motion` or disable
   `ft-zoom`/`ft-reveal` (hero scale animation + reveal would otherwise
   make captures inconsistent/blurred), wait for fonts + hero image load,
   no toasts/cookie bars/scrollbars in frame.
4. Focal points for `object-position` metadata (store in `THEME_IMAGES`):
   minimal `center`, bold `center`, elegant `center`, fresh `center`,
   luxe `65% center` (subject right), rose `70% center` (subject right).
5. Export WebP sRGB, strip metadata, verify each at 640px and at 52px
   strip height: theme name/headline still recognisable, no clipped text.

## Naming, wiring, cache

- Versioned names (`-v2`) because of the 1-day + 7-day-SWR cache headers;
  never overwrite in place. Bump the version on every future re-capture.
- `lib/theme-images.ts` stays the single source: update `src`, add
  `srcSmall`, `width:1280, height:800`, `objectPosition`, keep curated
  `alt`. Then delete the two hardcodes (`app/page.tsx:48`,
  `components/owner-themes.tsx:19` + its preset list) in favour of
  `themeImage()`.
- Old `preview-<key>.webp` files: delete only after the v2 set is live and
  verified (they're the rollback).

## QA checklist before calling previews done

- [ ] Each preview visibly matches the live redone homepage of its theme
      (same header, hero, colours, type) — side-by-side check.
- [ ] Luxe headline + CTAs readable at full size and at card size.
- [ ] Homepage stage shows header + hero + marquee without centre-crop
      decapitation, desktop and mobile widths.
- [ ] All five picker surfaces show the v2 file (no stale cache, no 404):
      homepage, onboarding, legacy editor, Shopify-style editor, owner.
- [ ] File sizes within budget; total homepage theme imagery ≤ ~250 KB
      with thumbs.
- [ ] `width`/`height`/`alt` present everywhere; no layout shift on load.
