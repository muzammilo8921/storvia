# Owner footer link (agent 79 — kind=owner, aspect=footer-link)

## Current state (verified in repo)
- Link already exists, once, in the platform homepage footer bottom bar:
  `components/home-footer.tsx` (`HomeFooter`, rendered by `app/page.tsx:266`):
  `<Link href="/owner-login" style={{opacity:.55,fontSize:13}}>Owner login</Link>`
  sitting between `.motto` and the back-to-top `.top` link inside `.bottom`.
- Target is correct and fully separate: `app/owner-login/page.tsx` renders
  `OwnerLoginForm`, redirects an already-signed-in owner straight to the
  sidebar dashboard `/owner`, and has `privatePageMetadata('Owner login')`
  (noindex). Auth logic lives in `app/api/auth/owner-login/route.ts`
  (OWNER_EMAIL + owner-set password + email OTP; non-owner rejected).
- Storefront footer (`components/store-chrome.tsx` `StoreFooter`, used by
  `app/s/[storeSlug]/layout.tsx`) has NO owner link — keep it that way.
  Merchant customers must never see platform-owner entry points, in any of
  the 6 themes (minimal/bold/elegant/fresh/luxe/rose). Same for seller
  `/login`, `/signup`, header nav: footer bottom bar only, discreet.

## Changes to make (polish, not relocation)
1. `components/home-footer.tsx`: replace the inline style with a CSS-module
   class + `rel="nofollow"` so crawlers don't follow/index the login route:
   ```tsx
   <Link href="/owner-login" rel="nofollow" className={s.owner}>
     Owner login
   </Link>
   ```
   Keep label exactly "Owner login" (matches page title; do not rename to
   "Admin"/"Owner portal" — `/dashboard` already uses "Owner portal" for the
   signed-in shortcut, a different thing).
2. `components/home-footer.module.css`: add `.owner` next to `.bottom`/`.top`
   (light white glass footer stays; link is quiet, not a button/pill):
   ```css
   .owner{color:#5b6650;font-size:13px;text-decoration:none;opacity:.75;
     padding:8px 4px;border-radius:6px;transition:opacity .25s,color .25s}
   .owner:hover{opacity:1;color:#3f4a33;text-decoration:underline;
     text-underline-offset:3px}
   ```
   - Add `.owner:focus-visible` to the existing focus rule (line 46,
     alongside `.col a`/`.logo`/`.top`): same 2px `#a3c614` outline.
   - Add `.owner` to the `prefers-reduced-motion` transition reset (line 62).
   - Opacity .75 (not .55): 13px at .55 on white glass fails comfortable
     contrast; still visually secondary vs copyright/motto.
3. Mobile (`@media(max-width:520px)`, line 60): `.bottom` is `flex-wrap:nowrap`
   with `.motto` hidden, leaving © / Owner login / Top in one row. Give
   `.owner{min-height:44px;display:inline-flex;align-items:center}` inside
   the existing 44px touch-target block (line 59) and keep `flex:none` on
   `.top`; verify at 360px that "© 2026 Storvia · Owner login · ↑ Top"
   fits without squeeze/wrap (shorten nothing; gap 16px can drop to 10px
   in this breakpoint if tight).
4. `app/robots.ts`: add `'/owner-login'` to `disallow` — currently only
   `'/owner/'` is listed, which does NOT cover `/owner-login`. Also confirm
   `/owner-login` is absent from `app/sitemap.ts` output.

## Behaviour rules (do not break)
- Always link to `/owner-login`, never directly to `/owner` from public
  pages: the page itself redirects signed-in owners to `/owner`, and
  everyone else gets the separate owner form (non-owners rejected by API).
- Do not condition the link on `HomeFooter`'s `user` prop — it must be
  findable signed-out (Muzammil's own entry) and harmless signed-in.
  No need to widen the prop to pass role just for this link.
- No prefetch concerns: default Next `<Link>` prefetch of a force-dynamic
  private page is fine; do not add `prefetch={false}` hacks or JS handlers.
- No secrets/passwords anywhere near this; link is public, security is the
  OWNER_EMAIL + password + OTP check behind it, not obscurity.

## Verify
- Homepage footer (desktop + 360px): link visible but quiet, hover/focus
  states work, tap target ≥44px tall on mobile, no layout shift.
- Click signed-out → `/owner-login` form; click as owner → lands on
  `/owner` sidebar dashboard; as seller → owner form, credentials rejected.
- A storefront `/s/<slug>` in each theme: no owner link anywhere.
- `/robots.txt` contains `Disallow: /owner-login`; view-source shows
  `rel="nofollow"` on the footer link.
