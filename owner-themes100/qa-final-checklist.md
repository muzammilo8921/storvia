# QA Final Checklist — Owner Login + 6 Full Themes

Scope files: `app/owner-login/page.tsx` (+`owner-login.css`),
`components/owner-login-form.tsx`, `app/api/auth/owner-login/route.ts`,
`app/owner/layout.tsx`, `lib/auth.ts`, `lib/owner-role.ts`,
`components/full-theme-home.tsx`, `app/s/[storeSlug]/{layout.tsx,full-themes.css,storefront-home.css}`,
`lib/themes.ts`, `lib/theme-images.ts`. Themes: minimal, bold, elegant, fresh, luxe, rose.
Check every box on the deployed build, not just localhost. Any unchecked box = not done.

## A. Owner login — separation & security
- [ ] `/owner-login` renders light, premium white-glass (no dark panel), no seller
      signup/login links, no bottom pill menu, usable at 360×740 and 412×915.
- [ ] Seller `/login` and `/signup` never grant owner access, even with OWNER_EMAIL.
- [ ] Non-owner email at `/owner-login` → rejected with generic error (no hint which
      field failed); no session cookie set; no OTP sent to that address.
- [ ] First run (no owner row): setup asks name + password he sets + confirm;
      password is hashed server-side only — grep repo/env for any hardcoded password: none.
- [ ] Setup sends email OTP to OWNER_EMAIL only; wrong/expired code rejected,
      resend works, rate limit (`rateLimit('owner-login:'+email,10,15*60_000)`) trips.
- [ ] Correct password + OTP → lands directly on `/owner` with sidebar visible
      (no intermediate dashboard/onboarding), role `OWNER`, `emailVerifiedAt` set.
- [ ] Returning owner: password step then OTP step; wrong password rejected generically.
- [ ] Logged-out `/owner`, `/owner/users`, `/owner/themes`, `/owner/settings`
      each redirect to `/owner-login` (`requireOwner()` in `app/owner/layout.tsx`).
- [ ] Logged-in seller hitting `/owner/*` or `app/api/owner/*` → redirect/403, no data leak.
- [ ] Logout clears session; back-button/`/owner` after logout redirects to login.
- [ ] OWNER_EMAIL comes from env/`lib/owner-role.ts` single source — no divergent
      copies (`lib/suspension.ts`, `lib/owner-settings.ts` must agree or re-export).

## B. Each theme ×6 — completeness (repeat per theme, tick per theme)
For minimal / bold / elegant / fresh / luxe / rose, on a real store slug `/s/<slug>`:
- [ ] All 8 sections present, in order, none empty: header, hero, categories,
      featured products, banner, testimonials, newsletter, footer.
- [ ] Equally complete: same section count/content depth as the other five —
      no theme is a reskin with missing blocks; look is visibly distinct
      (type, colour, radius, spacing) via `.theme-<key>` in `app/globals.css`/`full-themes.css`.
- [ ] Minimal text: short headings/labels only, no lorem, no long paragraphs.
- [ ] Images only from existing `public/` (`/themes/<key>.webp`, `/products/*.webp`);
      no external/placeholder URLs, no broken-image icons, alt text present.
- [ ] Header: store name, nav, cart/search/account actions work; sticky behaviour sane.
- [ ] Featured products: real store products, price + add-to-cart works, links open product.
- [ ] Newsletter form submits (success + invalid-email states); footer links resolve.
- [ ] NO bottom pill menu anywhere on storefront (check fixed bottom elements too).
- [ ] Theme switch in editor/settings re-renders storefront in new theme, persists on reload.

## C. Animation & motion (all themes)
- [ ] Scroll-reveal fires once per section entering viewport; content never stuck invisible
      if JS/IntersectionObserver fails (visible fallback / `prefers-reduced-motion` respected).
- [ ] Hover: cards/buttons lift/zoom smoothly, no layout shift, no text overflow.
- [ ] Marquee loops seamlessly (no jump/gap), pauses or slows on hover if designed.
- [ ] Parallax-lite on hero/banner: subtle, no jitter, no horizontal scrollbar.
- [ ] Stagger: grid items cascade in order, total delay < ~1s, not blocking taps.
- [ ] Animations replay correctly on revisit; no jank at 60fps scroll on mid Android.

## D. Mobile & layout
- [ ] 360×740 and 412×915: no horizontal scroll, no clipped headings, tap targets ≥44px.
- [ ] Hero image/text never overlap; categories/products grid collapses cleanly (1–2 cols).
- [ ] Header collapses to working menu; cart drawer opens/closes; footer stacks.
- [ ] Light white-glass panels unchanged on seller dashboard + owner sidebar (no dark regression).

## E. Regression smoke (5 min)
- [ ] Homepage `/`, `/login`, `/signup` (seller OTP still arrives), `/dashboard` load 200.
- [ ] Storefront checkout (COD) still completes from a themed store.
- [ ] `grep -rn "bottom.*pill\|pill-nav\|bottom-nav" app components` → no storefront pill nav.
- [ ] Browser console clean on `/owner-login`, `/owner`, and one store per theme.
- [ ] Final: screenshots of `/owner-login`, `/owner`, and all 6 themes (desktop+mobile)
      attached to handover; note any unchecked box honestly instead of claiming done.
