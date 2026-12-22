# Owner login — security (agent 78)

Scope: `/owner-login` page, `app/api/auth/owner-login/route.ts`, guarding `/owner`
+ `app/api/owner/**`. Reuse existing primitives; do not add a second auth stack:
`lib/owner-role.ts` (`OWNER_EMAIL`, `isOwnerEmail`, `isOwnerUserLike`),
`lib/auth.ts` (`createSession`, `getUser`, `requireOwner`, `issueOtp`,
`verifyOtp`, `rateLimit`, `logActivity`), `lib/session-security.ts`,
`lib/rate-limit.ts`, `middleware.ts`. No password/secret in code, env-only
`AUTH_SECRET` (32+ chars, prod fail-closed already) and SMTP creds.

## Non-negotiables (already mostly in route.ts — keep, don't regress)
- Canonical identity only: normalize `email.toLowerCase().trim()`, reject
  non-owner with 403 before any DB/password work; always look up/create the
  row by `OWNER_EMAIL`, never by client-supplied email. Sellers → `/login`.
- First-time setup only when no verified owner row: password is set by owner
  in the form, `bcrypt.hash(pw,12)`, 8–72 bytes (bcrypt truncation cap),
  stored as `passwordHash`, `role:'OWNER'`. Never hardcode/default/seed one.
- Unverified existing row: never overwrite `passwordHash` on repeat `setup`
  (account-takeover via re-setup); only resend OTP to the owner mailbox.
- Login: `bcrypt.compare`, generic `401 Invalid owner email or password.`
  Unverified → OTP challenge, no session until `verify` succeeds.
- OTP (`lib/auth.ts`): `randomInt` 6-digit, SHA-256 hash w/ `AUTH_SECRET`
  pepper in DB (never plaintext), 10-min expiry, single-use, max 5 attempts
  claimed atomically, 60s resend cooldown, old codes invalidated on reissue.
  `devOtp` returned/logged ONLY when `NODE_ENV==='development'` + no SMTP —
  assert it is `undefined` in prod responses.
- Session: HS256 JWT pinned alg/iss/aud, `httpOnly; secure(prod);
  sameSite=lax`, 7-day exp, `tokenVersion` checked in `getUser()` (bump it
  on password change / "log out everywhere" to revoke all sessions).

## Fix 1 — OTP-only session bypass (highest priority)
Today `resend` issues a code even for a verified owner and `verify` calls
`createSession` with no password — mailbox access alone = full owner login,
password is decorative. Gate both:
```ts
if(action==='resend'&&user?.emailVerifiedAt)
  return NextResponse.json({error:'Already verified. Log in with password.'},{status:409});
if(action==='verify'&&user?.emailVerifiedAt) // setup-verify only, once
  return NextResponse.json({error:'Already verified. Log in with password.'},{status:409});
```
If passwordless owner OTP login is ever wanted, make it an explicit separate
action + still require password first (true 2FA), never reuse `verify`.

## Fix 2 — separation from seller auth
Owner email currently also authenticates via `app/api/auth/login`,
`otp-login`, `signup` (redirect `/owner`). For "completely separate", reject
`isOwnerEmail(email)` there with `403 Use /owner-login` (before password/OTP
check, so no oracle), and keep seller sessions out: `app/owner/layout.tsx`
already `requireOwner()` → `redirect('/owner-login')`; every
`app/api/owner/**/route.ts` must call `requireOwner()` server-side and 401/403
— middleware only proves *a* session exists, not owner role. Audit new routes
with: `grep -rL requireOwner app/api/owner --include=route.ts`.
Also `middleware.ts` sends unauthenticated `/owner/*` to `/login?next=…`;
special-case it to `/owner-login` (drop `next`, no open-redirect surface):
```ts
const dest=req.nextUrl.pathname.startsWith('/owner')?'/owner-login':'/login';
```

## Fix 3 — rate limiting / lockout DoS
Current `rateLimit('owner-login:'+email,10,15*60_000)` counts `status` too and
is email-only: anyone can burn the owner's 10 tries (lockout), and IP rotation
is unthrottled beyond middleware's per-IP API bucket. Use two keys, count only
`login|setup|verify|resend`, and don't count successes against the owner:
```ts
const ip=clientIp(req.headers); // from lib/rate-limit.ts
if(!rateLimit('owner-login:ip:'+ip,20,15*60_000)||
   !rateLimit('owner-login:acct:'+email,10,15*60_000)) return 429;
```
Keep `Retry-After`/`rateLimitHeaders`. In-memory limiter is per-instance on
Vercel — acceptable now; note Redis/Upstash as the scale-up path.

## Fix 4 — information leak + audit
- `action:'status'` is unauthenticated and reveals `setupNeeded/needsVerify`.
  Needed for first-run UX, but rate-limit it per IP (above) and return nothing
  else (no email echo, no timestamps). Acceptable residual risk; document it.
- `logActivity(OWNER_EMAIL,'owner.login'|'owner.login_failed'|'owner.setup'|
  'owner.verify_failed', ip)` on every outcome — failures currently unlogged.
  Never log password, OTP code, or session token.
- Timing: unknown-user vs wrong-password paths differ; owner email is public
  by design, so keep generic message and move on (no dummy-hash needed).

## Fix 5 — CSRF / headers / session hardening
- Mutations are POST JSON + `SameSite=Lax` (cross-site POST cookie withheld).
  Add cheap Origin check on `owner-login` + `app/api/owner/**` writes:
  `if(req.headers.get('origin')&&new URL(origin).host!==req.headers.get('host')) 403`.
- Owner session is full-platform power: shorten to 24h for owner (separate
  `maxAge` arg in `createSession` when `role==='OWNER'`) or step-up re-enter
  password for destructive owner actions (plan assign, user suspend/delete).
- `/owner-login` + `/owner/*`: `privatePageMetadata` noindex (layout does;
  add to login page), `Cache-Control: no-store` on auth API responses,
  `autocomplete="current-password"`/`one-time-code`, `inputMode="numeric"`.
- Password policy: raise setup minimum to 12 chars with a strength hint in UI;
  check not equal to email/name. No forced rotation.

## Verify checklist (manual, no build needed to spec)
1. Non-owner email → 403 at `/owner-login`; owner email → 403 at seller
   `/login` + `/signup` + `otp-login`. 2. Fresh DB: setup → OTP → `/owner`
   sidebar; wrong OTP ×5 → locked; expired/reused OTP → 400.
3. Verified owner: `resend`/`verify` → 409, no session cookie set.
4. Seller session cookie → `/owner` redirects, `GET /api/owner/users` 403.
5. 11th bad login/15min → 429; prod response never contains `devOtp`.
6. Logout/password change bumps `tokenVersion` → old cookie rejected.
