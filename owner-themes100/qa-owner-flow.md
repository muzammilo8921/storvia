# QA — Owner flow (`/owner-login` → `/owner`)

Scope/files: `app/owner-login/page.tsx`, `app/owner-login/owner-login.css`,
`components/owner-login-form.tsx` (`.ol-wrap/.ol-card/.ol-input/.ol-code/.ol-btn/.ol-err`),
`app/api/auth/owner-login/route.ts` (actions `status|setup|verify|resend|login`),
`app/owner/layout.tsx` (`requireOwner()` → else `redirect('/owner-login')`, `OwnerSidebar`),
`lib/auth.ts` (`createSession/issueOtp/verifyOtp/requireOwner`), `lib/owner-role.ts`
(`OWNER_EMAIL`, `isOwnerEmail`). Seller routes for contrast: `app/login/page.tsx`,
`app/api/auth/login/route.ts`, `app/api/auth/signup/route.ts`. No real password/OTP in tests/logs.

## Happy paths (must all land directly on sidebar dashboard, never `/dashboard`/`/onboarding`)
1. First time, no owner row: `POST {action:"status"}` → `setupNeeded:true`; UI shows setup
   (name + owner-chosen password), not seller signup. `setup` (password ≥8) → `needsVerify:true`,
   OTP emailed to `OWNER_EMAIL` only; no session cookie yet; `GET /owner` still → `/owner-login`.
2. `verify` with correct 6-digit code → `{ok:true,redirect:"/owner"}`, session cookie set,
   `emailVerifiedAt` set, `role:"OWNER"`, `status:"active"`; `/owner` renders `.dash` + sidebar.
3. Returning owner: `login` correct password → `{redirect:"/owner"}` in one step (no OTP re-ask).
4. Already signed-in owner visiting `/owner-login`, `/login`, or `/dashboard` → redirected `/owner`.
5. Deep links while owner: `/owner/users|stores|plans|settings|themes` render inside sidebar layout.
6. Logout → cookie cleared; Back/`GET /owner` → `/owner-login` (no cached dashboard data shown).

## Rejection / separation matrix
| Case | Expected |
|---|---|
| Non-owner email, any of `setup/login/verify/resend` | `403` "only for the Storvia owner… use normal login", no OTP sent, no user row, no cookie |
| Seller (verified, correct password) via `/owner-login` | `403` as above; same creds still work at `/login` → `/dashboard` |
| Seller session cookie → `GET /owner`, `/owner/users` | redirect `/owner-login`; no owner data in HTML/API (`/api/owner/*` 401/403) |
| No cookie / tampered / expired cookie → `/owner/*` | redirect `/owner-login`; API owner routes rejected |
| Owner email, wrong password | `401` generic "Invalid owner email or password." (no hint which field) |
| Owner email, case/space variants (` Owner@… `) | normalized (trim+lowercase) — accepted as owner |
| Empty email + owner password | Currently defaults to `OWNER_EMAIL` in route — confirm intended; if not, require email |
| `setup` again after verified | `409 alreadySetup:true`, password hash unchanged, old password still logs in |
| `login` before any setup | `404 needsSetup:true`, UI switches to setup form |
| `resend` before setup | `404 needsSetup:true`, no OTP row created |

## Setup + OTP edge cases
- Password: 7 chars → `400`; >72 bytes (incl. multibyte) → `400`; exactly 8 → OK.
  Stored only as bcrypt hash (cost 12); grep repo + logs + responses: no plaintext, no hardcoded
  owner password anywhere (`grep -Rni "owner" app lib components | grep -i password` manual review).
- Setup while owner exists but unverified: OTP re-sent, password NOT overwritten — verify by
  completing verify, then login with the *first* password works and the second attempt's does not.
- OTP: wrong code `400`; expired (>10 min, `lib/auth.ts`) `400`; 5 wrong attempts then correct
  code still fails (attempt cap); correct code is single-use (replay → `400`).
- Resend within 60s → `cooldown:true`, no second mail, first code still valid; resend after
  cooldown invalidates previous code (old fails, new works). Purpose isolation: a `login`/`reset`
  OTP for same email must not satisfy owner `verify`, and vice versa.
- `login` with correct password but unverified → `403 needsVerify:true` + fresh OTP; wrong
  password while unverified → `401` and NO OTP sent (password checked first — keep this order).
- Production: response never contains `devOtp` (only when SMTP unset AND `NODE_ENV=development`);
  test with SMTP configured and in prod build. OTP mail goes only to `OWNER_EMAIL`, never to a
  submitted non-owner address.
- Rate limit: 11th `owner-login` POST/15 min for same email → `429`. Note `status` also consumes
  the limiter — UI must call it once on mount (no polling), else owner locks himself out; test
  reload-spam recovery message is clear. Parallel verify guesses cannot exceed attempt cap.

## Known-risk checks (flag if present)
- `action:"status"` skips the non-owner check and reveals `setupNeeded/needsVerify` to anyone —
  acceptable only if deliberate; otherwise gate it or return generic shape.
- `verify` needs only the OTP (no password re-entry): mailbox compromise = owner session.
  Confirm accepted, or require password+code together for first-time setup completion.
- Role self-heal: owner row with `role:"USER"` logs in → healed to `OWNER/active`; a non-owner
  row manually set `role:"OWNER"` — decide/test whether `requireOwner` trusts role alone
  (`isOwnerUserLike`); if yes, document that DB role writes are owner-equivalent.
- Suspended owner: `getUser` exempts owner-like users — confirm owner can never lock himself out.
- Session cookie: `HttpOnly`, `Secure` (prod), `SameSite`, expiry per `lib/session-security.ts`;
  `tokenVersion` bump invalidates old owner sessions.

## UI / mobile
- Light white-glass premium card (`.ol-card`), readable at 360×740 and 412×915, no horizontal
  scroll, inputs ≥16px font (no iOS zoom), `.ol-code` numeric keyboard (`inputMode="numeric"`,
  `autocomplete="one-time-code"`), password `autocomplete="current-password"` (`new-password` on setup).
- NO bottom pill menu on `/owner-login` or `/owner`; sidebar collapses cleanly on mobile,
  active item highlighted, tap targets ≥44px.
- States: loading disables `.ol-btn` (double-submit setup/verify creates one user/one session);
  `.ol-err` announced (`role="alert"`), focus moves to error/first invalid field; OTP step shows
  which mailbox (masked) + resend countdown matching 60s server cooldown.
- Seller escape hatch link "Sellers, use normal login" → `/login`; no link from seller
  `/login`/`/signup` advertising owner flow is required (direct URL only is fine).

## Smoke script sketch (staging, throwaway DB; fill env, never commit values)
```bash
B=$BASE/api/auth/owner-login; J='content-type: application/json'
curl -s -XPOST $B -H "$J" -d '{"action":"status"}'                       # setupNeeded?
curl -s -XPOST $B -H "$J" -d '{"action":"login","email":"seller@example.com","password":"x"}' # 403
curl -s -XPOST $B -H "$J" -d "{\"action\":\"setup\",\"email\":\"$OWNER_EMAIL\",\"password\":\"$PW\"}"
# read OTP from owner mailbox, then:
curl -si -XPOST $B -H "$J" -c jar.txt -d "{\"action\":\"verify\",\"email\":\"$OWNER_EMAIL\",\"code\":\"$OTP\"}"
curl -s -b jar.txt $BASE/owner | grep -i sidebar                          # dashboard + sidebar
curl -s $BASE/owner -o /dev/null -w '%{http_code} %{redirect_url}\n'      # → /owner-login
```
Pass bar: every matrix row + OTP edge case green on staging with real SMTP (code actually
arrives), then one manual prod run: setup/login → `/owner`, wrong-password, seller rejection.
