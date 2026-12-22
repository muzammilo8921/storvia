# Owner login — integration notes (agent 88)

Goal: `/owner-login` fully separate from seller auth → straight to sidebar
`/owner`. First time: owner sets his own password + email OTP. No hardcoded
password anywhere; non-owner rejected. Light white-glass premium page.

## Already in repo (wire/verify, do not rebuild)

| Piece | File |
|---|---|
| Page (signed-in owner → `redirect('/owner')`) | `app/owner-login/page.tsx` |
| Light glass styles `.ol-wrap/.ol-card/.ol-input/.ol-btn/.ol-code` | `app/owner-login/owner-login.css` |
| Form: modes `login\|setup\|verify`, POSTs actions | `components/owner-login-form.tsx` |
| API: `status\|setup\|verify\|resend\|login`, 403 non-owner | `app/api/auth/owner-login/route.ts` |
| Session/OTP/rate-limit/`requireOwner()` | `lib/auth.ts` (`createSession, issueOtp, verifyOtp`) |
| Canonical owner email + `isOwnerEmail/isOwnerUserLike/ensureOwnerRole` | `lib/owner-role.ts` |
| Guard + sidebar shell (`.dash > OwnerSidebar + main.main`) | `app/owner/layout.tsx`, `components/owner-sidebar.tsx` |
| Footer entry link | `components/home-footer.tsx:59` (`href="/owner-login"`) |

Flow contract (keep exact): `status` → `{setupNeeded,needsVerify}`;
`setup` (bcrypt 12, 8–72 bytes, never overwrites existing password) →
`{needsVerify}`; `verify` (6-digit, `issueOtp/verifyOtp(email,'verify')`,
10-min, 5 attempts, 60s cooldown in `lib/auth.ts`) → `createSession` +
`{redirect:'/owner'}`; `login` → same redirect, unverified → OTP + 403.
Form `done()`: `router.push(d.redirect||'/owner'); router.refresh()` —
no intermediate page, no `next` param honoured on this route.

## Integration fixes still needed (in this order)

1. **Middleware sends `/owner` to seller login.** `middleware.ts` matcher
   includes `/owner/:path*` and redirects unauthenticated to
   `/login?next=...`, so `app/owner/layout.tsx`'s `redirect('/owner-login')`
   never runs. Branch before the generic redirect:
   ```ts
   if(!ok){
     const p=req.nextUrl.pathname;
     const url=new URL(p.startsWith('/owner')?'/owner-login':'/login',req.url);
     if(!p.startsWith('/owner'))url.searchParams.set('next',p);
     return NextResponse.redirect(url);
   }
   ```
   Note middleware only checks JWT validity (`lib/session-security.ts`);
   role check stays in `requireOwner()` in the layout — a signed-in seller
   hitting `/owner` passes middleware, fails layout → `/owner-login`. Good.
   Also add `/owner-login` to `app/robots.ts` disallow (page already
   `privatePageMetadata`, but robots only lists `/owner/`).

2. **Close the seller-side back doors** (only after step 1 + owner login
   verified end-to-end, else lockout risk). Today the owner can still enter
   via seller auth: `app/api/auth/login/route.ts`,
   `app/api/auth/otp-login/route.ts`, `app/api/auth/verify/route.ts` all
   redirect owner → `/owner`; `app/api/auth/signup/route.ts` creates the
   owner row as `OWNER`; `app/login/page.tsx:14` redirects signed-in owner.
   For true separation, reject `isOwnerEmail(email)` at the top of
   login/otp-login/signup with
   `{error:'Owner? Use /owner-login.'}` + status 403 (after rate-limit,
   before bcrypt/OTP issue so no code is sent). Keep `app/login/page.tsx`
   redirect (harmless, already-authenticated) or point it at `/owner-login`
   when signed out with `?next=/owner*`. `components/forms.tsx` `go()`
   `/owner` special-case then becomes dead — remove to avoid confusion.
   Keep `/forgot-password` working for the owner (form links to it);
   verify `app/api/auth/forgot-password` + `reset-password` don't reject
   the owner email — that is his only password-recovery path.

3. **One canonical email constant.** The owner address is duplicated in
   `lib/owner-role.ts` (canonical), `lib/owner-settings.ts`
   (`PLATFORM_OWNER_EMAIL`), `lib/suspension.ts`, `lib/plan-assign.ts`,
   `lib/db-integrity.ts`, `app/owner/users/page.tsx` (`PRIMARY_OWNER`).
   Replace each literal with `import {OWNER_EMAIL} from '@/lib/owner-role'`
   (re-export as `PLATFORM_OWNER_EMAIL` where callers use that name).
   Email stays hardcoded by design (env typo must not lock him out);
   password is only ever the bcrypt hash he sets at setup — grep the diff
   for any literal password/default before shipping.

4. **API hardening check** in `app/api/auth/owner-login/route.ts`:
   `status` action is unauthenticated and reveals setup state — acceptable
   (form needs it) but keep it boolean-only, never return the email.
   `devOtp` is returned only when SMTP unconfigured + development
   (`lib/auth.ts issueOtp`) — confirm production SMTP env is set so real
   OTP mail arrives; without it setup can never complete in prod.
   Non-owner 403 message already points sellers to `/login` — keep.

## Verify matrix (manual, no build in this step)

- Logged out → `/owner`, `/owner/users` → lands `/owner-login` (not `/login`).
- Fresh DB (no owner row): `/owner-login` shows setup → set password →
  OTP arrives at owner mailbox → verify → sidebar `/owner` directly.
- Wrong OTP ×5 / expired (>10 min) rejected; resend respects 60s cooldown.
- Non-owner email at `/owner-login` → 403 seller message, no OTP sent.
- Owner email at `/login`, `/signup`, OTP-login → 403 pointing to
  `/owner-login` (after fix 2); normal seller login/signup unaffected.
- Signed-in seller → `/owner` → bounced to `/owner-login`; signed-in
  owner → `/owner-login` and `/login` → straight to `/owner`.
- Every `app/api/owner/**/route.ts` still calls `requireOwner()` first
  (grep confirms all do) — UI separation never substitutes for API guard.
- Mobile 360px: `.ol-card` max-width 400px, inputs 16px (no iOS zoom),
  no bottom pill menu on owner pages; light glass only, no dark theme.
