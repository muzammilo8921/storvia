# QA — Seller login unchanged while owner login separates

Goal: `/owner-login` → `/owner` is additive. Every seller (non-owner) flow
below must behave byte-for-byte / response-for-response as today. Any diff
in a frozen file needs an explicit reason in the PR notes, not a refactor.

## Freeze list (do not edit for owner-login or theme work)

- Pages: `app/login/page.tsx`, `app/login/login-white.css`,
  `app/signup/page.tsx`, `app/signup/signup-white.css`,
  `app/forgot-password/*`, shared `app/auth-glass.css`
  (owner styles go scoped in `app/owner-login/owner-login.css`, e.g. `.ol-*`;
  never restyle `.auth-glass` / `.login-white` selectors from owner CSS).
- Form component: `components/forms.tsx` (`LoginForm`, `SignupForm`,
  `LogoutButton`). Owner form already lives apart in
  `components/owner-login-form.tsx` — keep it there; do not extract/rename
  shared helpers out of `forms.tsx` in this change.
- APIs: `app/api/auth/{login,signup,verify,otp,otp-login,logout,forgot-password,reset-password}/route.ts`.
  Owner API is only `app/api/auth/owner-login/route.ts`.
- Guards/entry points: `app/dashboard/page.tsx` (`!user → /login`),
  `app/onboarding/page.tsx` (`→ /login?next=/onboarding`),
  `app/support/page.tsx` (`→ /login?next=%2Fsupport`), homepage/FAQ/CTA
  `href="/login"` + `href="/signup"` in `components/home-client.tsx`,
  `components/final-cta.tsx`, `app/faq/page.tsx`. None may point sellers
  at `/owner-login`; the only seller-facing link there is the existing
  "Seller? Normal login" → `/login` in `components/owner-login-form.tsx:77`.

## Baseline capture (repo is largely untracked — hash, don't trust git diff)

```bash
cd ~/workspace/storvia
sha256sum app/login/page.tsx app/login/login-white.css app/signup/page.tsx \
  app/auth-glass.css components/forms.tsx app/api/auth/login/route.ts \
  app/api/auth/signup/route.ts app/api/auth/verify/route.ts \
  app/api/auth/otp-login/route.ts > /tmp/seller-login-before.txt
# after integration: same command > /tmp/seller-login-after.txt
diff /tmp/seller-login-before.txt /tmp/seller-login-after.txt   # expect: empty
grep -rn "owner-login" app/login app/signup components/forms.tsx \
  app/api/auth/login app/api/auth/signup app/api/auth/otp-login  # expect: no hits
```

## Shared-code risks (the only legitimate touch points)

`lib/auth.ts` is shared: `createSession`, `issueOtp`/`verifyOtp`,
`rateLimit`, `isOwnerEmail`, `getUser`, `requireOwner`. Owner work may
*add* exports, but must not change: session cookie name/attrs/expiry, OTP
purposes (`'verify'`, `'login'` — owner reuses `'verify'`; confirm an owner
setup code cannot be replayed at `/api/auth/verify` to mint a seller
session, and vice versa), rate-limit keys (`login:<email>` 10/15min,
`otp-login:<email>` 10/15min, `signup:<email>` 5/1h — owner uses its own
`owner-login:<email>` key so owner attempts never lock out seller login).

## Regression matrix (run as a normal seller account, light glass UI intact)

| Case | Expected (unchanged) |
|---|---|
| `GET /login` signed out | 200, `LoginForm` in `.auth-glass.login-white`, lime button |
| `POST /api/auth/login` verified seller | `{ok:true, redirect:'/dashboard'}`, session cookie set |
| Wrong password / unknown email | 401 `Invalid email or password.` (no enumeration) |
| Unverified seller, correct password | 403 `{needsVerify:true}`, verify OTP emailed, form step 2 |
| OTP login (`/api/auth/otp` purpose `login` → `/api/auth/otp-login`) | `{ok:true, redirect:'/dashboard'}`; bad/expired code 400 |
| Suspended seller (password or OTP) | 403 suspended message, no session |
| 11th login attempt in 15 min | 429 `Too many attempts. Try later.` |
| Signed-in seller `GET /login?next=/onboarding` | redirect `/onboarding`; `next=//evil.com`, `/\evil`, `/login` → `/dashboard` |
| `GET /dashboard`, `/onboarding` signed out | → `/login`, `/login?next=/onboarding` respectively |
| Signup new seller → OTP verify | account `role:'USER'`, verify → `redirect:'/onboarding'` |
| Signup existing verified email | 409 `Account already exists. Please login.` |
| Signup while owner closed signups | 403 `Signups are currently closed.` |
| Forgot/reset password round-trip | works; links back to `/login` |
| Logout (`LogoutButton`) | session cleared, lands `/login`, `/dashboard` bounces to `/login` |
| Seller session `GET /owner` | bounced by `app/owner/layout.tsx` `requireOwner()` → `/owner-login`, no owner data |
| Seller email at `/owner-login` | rejected, pointed to `/login`, **no session created** |
| Mobile 360×740 `/login` + `/signup` | no horizontal scroll, inputs/buttons tappable, no bottom pill |

## Known edge to decide explicitly (not silently change)

Today the owner email can still sign in via seller routes:
`app/api/auth/login/route.ts`, `otp-login/route.ts`, `verify/route.ts`
return `redirect:'/owner'` for `role==='OWNER' || isOwnerEmail(email)`,
`app/login/page.tsx:14` and `app/dashboard/page.tsx:15` do the same, and
`app/api/auth/signup/route.ts` special-cases `PLATFORM_OWNER_EMAIL`.
"Completely separate" may mean removing that path (owner via `/login`
→ told to use `/owner-login`). If removed, it is a deliberate behaviour
change: update this matrix, and re-run every seller row above to prove
non-owner responses are identical. If kept, record that separation is
additive only. Either way, sellers must never see owner UI or errors.

## Pass criteria

Hash diff empty (or each changed frozen file justified + matrix re-run),
all matrix rows pass on desktop + 360px mobile, seller session cannot
reach `/owner` or `/api/owner/*`, owner setup/login never creates or
modifies a seller account, and no password/OTP value appears in logs,
responses (outside existing dev-OTP behaviour), or this repo.
