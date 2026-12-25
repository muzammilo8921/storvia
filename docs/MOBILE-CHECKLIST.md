# Storvia mobile checklist — run Dec 26, 2026 (Slice O)

Method: local prod server (`next start`, pre-existing `.next` build) on
127.0.0.1:3210 + headless Chromium (Playwright cache build) via CDP,
viewport **390×844, DSF 2, touch, iPhone UA**. Every page: screenshot +
DOM audit (document/body scrollWidth, elements past the viewport edge
outside intentional scrollers, tap targets <44px, input font <16px,
`scrollTo(120,·)` horizontal-scroll probe). Raw audit:
`shots-mobile-dec26/audit-390.json`. Screenshots:
`shots-mobile-dec26/*-390.png` (780×1688 px files = 390×844 @2x).

**Headline: no page-level horizontal scroll anywhere** — docScrollW =
390 and the h-scroll probe stayed at 0 on all 12 captures. All inputs
≥16px (no iOS focus-zoom). Viewport meta is correct
(`device-width, initialScale 1, viewportFit cover`).

## Coverage limits (honest)

- **Storefront + checkout could not be rendered locally.** Local
  `DATABASE_URL` is not a `postgresql://` URL, so Prisma throws on init
  before any store lookup: `/s/test-store` and `/s/test-store/checkout`
  return the "ERROR 500 / Something went wrong" boundary (HTTP 200).
  This is a local-env artifact, **not** proof about live unknown-slug
  behaviour — but it also means a real storefront/checkout at 390px is
  still unverified. Needs a live (or DB-backed local) run with a real
  slug. Shots 09/10 show the error page itself is mobile-clean.
- **Settings / sidebar (seller + owner) are auth-walled locally**
  (`/dashboard` → 307 `/login?next=/dashboard`, `/owner/settings` → 307
  `/owner-login`; shots 11/12). Audited statically from CSS instead
  (below); no logged-in 390px screenshot exists yet.
- Screenshots are from the Dec 24/25 `.next` build, so the CSS fixes at
  the bottom of this file are **not** in the shots. Rebuild + re-shoot
  to verify them; nothing was pushed/deployed.

## Per surface

### Homepage `/` — shot 01, menu 13 ✅
- Hero, pill nav, CTAs fit; hamburger menu opens opaque, full-width
  rows ≥44px, close button present.
- Page is **20,339px tall** at 390px (~24 screens) — note only.
- Dashboard mock: sidebar becomes a horizontal nav row
  (scrollW 781 / clientW 355), "Customers" cut mid-word with a visible
  grey scrollbar → **fixed** (scrollbar hidden).
- Marquee strip track is 3,043px wide by design (clipped, animated);
  not page overflow.
- Reveal animations: jumping straight to an anchor (shot 02/03 first
  pass) caught sections blurred/invisible; slow thumb-scroll + settle
  (02b/03b) renders clean. Anchor-link landings (e.g. from FAQ
  `/#pricing`) may briefly show blur — watch on a real phone.

### Pricing `/#pricing` — shots 02b (+below) ✅ with notes
- Growth Rs 1,499 card fits, CTA full-width ≥44px.
- Compare-plans table scrolls horizontally inside its card
  (620 / 356px) — intentional, but no visible swipe affordance.
- "Use Minimal" `.sv-btn.small` was 39–41px tall → **fixed** (44px).

### Themes `/#themes` + `/docs/themes` — shots 03b, 08 ⚠️ fixed
- **Bug:** 3-col theme tabs squeezed "Zero Lifestyle" past its chip
  edges, accent dot clipped at the viewport edge.
- **Bug:** preview screenshot `height:300px; object-fit:cover` cropped
  both sides ("uiet essentials", "SHOP NOW" cut, store nav cut).
- Both **fixed** ≤520px: 2-col tabs (≥48px), preview full 1280/900
  aspect, uncropped.
- Docs page: nav pill row swipe-scrolls ("API & da…" cut, by design),
  code `pre` scrolls inside its card, but the **Copy button overlaps
  code text**, and heading `#` anchors are 15×33px. Not fixed (note).
- Docs copy says "Six full presets" while homepage says 9 themes —
  content mismatch, not mobile; flagged for whoever owns copy.

### FAQ `/faq` — shot 04 ⚠️
- No overflow; search input ≥16px.
- Header wraps to **3 stacked rows** (~150px: logo / Login+Start /
  nav pills) before content — tall chrome on every non-home public
  page (support 2 rows). Not trivial; note.
- Category filter chips **wrap to 3 rows** (not one row) and were
  40px tall → height **fixed** via `.btn.small` 44px; wrapping itself
  is readable, decide if one swipeable row is wanted instead.

### Support `/support` — shot 05 ✅
- Cards stack, no overflow; header buttons were 40px → **fixed**.
- Page ends at exactly one screen with dead space below — fine.

### Signup `/signup` — shot 06 ✅ with fixes
- Card fits one screen, inputs full-width ≥16px, CTA ≥44px.
- Password "Show" toggle 36px → **fixed** (44px). Terms checkbox
  18px → **fixed** (22px). Field labels are 16px tall but sit above
  full-width inputs (not standalone targets).

### Login `/login` — shot 07 ✅
- Password/Email-code segmented control, inputs, CTA all ≥44px
  except the same Show toggle (fixed above).

### Storefront `/s/[slug]` — shot 09 ❌ unverified (see limits)
Static notes: header nav becomes swipeable pill row ≤820px
(`app/responsive.css`), product grid 1-col ≤640px, tables scroll
in-card, sticky-buy honours safe-area. Unknown-slug on live still
needs a real check (jan's earlier flag).

### Checkout `/s/[slug]/checkout` — shot 10 ❌ unverified (see limits)
Static notes: inline grids collapse to 1 col ≤640px
(`[style*="grid-template-columns"]`), inputs 16px, `.btn` ≥44px.
Real checkout form (COD fields, totals, sticky CTA) has never been
screenshotted at 390px — highest-value follow-up.

### Sidebar (seller `.ssb` / owner `.osb`) — static only
- ≤820px both become sticky top bars: logo + horizontal swipeable nav
  row (`flex:none` links, hidden scrollbar), store card/search/toggle
  hidden, foot wraps. Nav links ≥44px via `(hover:none)` rule.
- Seller nav lacked `::-webkit-scrollbar` hiding (owner had it) →
  **fixed**. No logged-in screenshot yet — verify sticky bar doesn't
  eat too much height with the foot row on a real phone.

### Settings (`.set-shell`) — static only
- ≤860px (Slice N concurrently extended to ≤1180px): rail collapses
  to one swipeable tab row, group labels hidden, links nowrap.
  Slice N's block already hides the scrollbar and sets 44px links;
  my duplicate edit was removed. Unverified visually (auth wall).

### One-row filters (dashboard) — static only
- Desktop: `.dash .main .row` nowrap full-width (`layout-audit.css`);
  ≤820px rows wrap and search/select take a full row — filters stack
  rather than squeeze. Orders filter row is inline
  `nowrap + overflowX:auto` (swipeable, scrollbar visible — note).
- Public FAQ chips wrap (above). No dashboard filter row has been
  seen at 390px logged-in.

## Tap-target summary (measured, pre-fix)
| Target | Was | Status |
|---|---|---|
| `.btn.small` (FAQ chips, support/docs header) | 40px | fixed → 44px ≤640px |
| `.sv-btn.small` (Use theme) | 39–41px | fixed → 44px ≤520px |
| Password Show toggle | 36px | fixed → 44px |
| Signup terms checkbox | 18px | fixed → 22px |
| Docs heading `#` anchors | 15×33px | note |
| Inline text links (footer/body) | <44px, 1–23/page | accepted pattern |
| Everything else measured | ≥44px | ✅ |

## Fixes applied (source only, not built/deployed)
- `app/home-mobile.css` — ≤820px hide dashboard-mock nav scrollbar;
  ≤520px theme tabs 2-col ≥48px, theme preview uncropped
  (1280/900), `.sv-btn.small` ≥44px.
- `app/responsive.css` — `.btn.small` min-height 38→44px ≤640px;
  checkbox/radio 22px ≤640px.
- `components/login-password-field.module.css` — Show toggle 36→44px.
- `components/seller-sidebar.tsx` — hide mobile nav webkit scrollbar.
- (`app/settings-shell.css` — Slice N landed the same fix
  concurrently; duplicate removed, no net change from Slice O.)

## Open / not fixed
1. Real storefront + checkout + logged-in dashboard/settings/sidebar
   screenshots at 390px (needs live slug / login / valid local DB).
2. Public-page header stacking to 2–3 rows (FAQ ~150px of chrome).
3. Docs Copy button overlapping code; 15px heading anchors.
4. Pricing compare table + orders filter row: swipeable with no
   affordance / visible scrollbar respectively.
5. Homepage 20k px tall; anchor-jump reveal blur on real phone.
6. Rebuild + re-shoot to verify the fixes above actually render.
