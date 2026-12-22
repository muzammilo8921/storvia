# Owner setup + email OTP (agent 74: setup-otp)

## Where it lives (already in repo — verify/integrate, don't duplicate)
- Page: `app/owner-login/page.tsx` (+ `owner-login.css`, light white-glass, no pill menu);
  signed-in owner `redirect('/owner')` server-side, else renders form.
- Form: `components/owner-login-form.tsx` (client state machine, see below).
- API: `app/api/auth/owner-login/route.ts` — single POST, `action` enum.
- Identity: `lib/owner-role.ts` exports canonical `OWNER_EMAIL` + `isOwnerEmail()`
  (env-independent by design so a missing/typo'd env var can't lock Muzammil out
  or hand the portal to someone else). Re-exported via `lib/auth.ts`.
- OTP/session: `lib/auth.ts` `issueOtp/verifyOtp/createSession/requireOwner`,
  mail via `lib/mailer.ts` `sendOtpMail`; rows in Prisma `OtpCode`, user in `User`
  (`passwordHash`, `emailVerifiedAt`, `role`, `status` in `prisma/schema.prisma`).
- Guard: `app/owner/layout.tsx` `requireOwner()` else `redirect('/owner-login')`.

## State machine (form mirrors API actions 1:1)
`status -> setup -> verify -> /owner` (first time) | `status -> login -> /owner` (after)
1. On mount POST `{action:'status'}` -> `{setupNeeded, needsVerify}` picks the
   first screen: setup form (name + set-password + confirm), OTP boxes, or login.
   Never render seller signup fields/links here; only a small "Sellers: /login" note.
2. `setup`: owner types his own password (min 8, max 72 bytes for bcrypt).
   Server: `bcrypt.hash(pw,12)`, create `User{email:OWNER_EMAIL, role:'OWNER',
   emailVerifiedAt:null}`, `logActivity(...,'owner.setup',...)`, then `issueOtp`.
   Password is NEVER hardcoded, seeded, logged, or returned — only the hash is stored.
3. `verify` with 6-digit `code`: on success set `emailVerifiedAt=now, role='OWNER',
   status='active'`, `createSession(user)`, return `{ok,redirect:'/owner'}`;
   client does `location.assign(redirect)` (full load so sidebar layout re-renders).
4. `login`: `bcrypt.compare`; unverified owner -> re-issue OTP + `403 needsVerify`
   (form flips to OTP screen); verified -> heal role if needed, session, `/owner`.
5. `resend`: re-issue only; respect `cooldown` in response (disable button 60s,
   show countdown, don't spam the API).

## Non-owner rejection (before any DB/password work)
```ts
const email=(p.data.email||OWNER_EMAIL).toLowerCase().trim();
if(action!=='status' && !isOwnerEmail(email))
  return NextResponse.json({error:'This login is only for the Storvia owner. Sellers, please use the normal login.'},{status:403});
```
All lookups use the constant `OWNER_EMAIL`, never the submitted email, so a
crafted payload can't create/verify any other account through this route.

## OTP properties (lib/auth.ts — keep exactly)
- `randomInt` 6 digits, stored only as `sha256(email:purpose:code:AUTH_SECRET)`.
- 10-min expiry, max 5 attempts (atomic `updateMany attempts:{lt:5}` claim),
  single-use (`usedAt`), issuing invalidates prior unused codes, 60s resend cooldown.
- `devOtp` echoed ONLY when `NODE_ENV==='development'` and SMTP unconfigured —
  never in production, never log the code server-side outside that branch.
- IMPROVEMENT: switch purpose `'verify'` -> `'owner-verify'` in all four
  `issueOtp/verifyOtp` calls in this route, so a seller-flow code for the same
  mailbox can't invalidate/consume the owner setup code (and vice versa).

## Edge cases that must stay handled
- Setup when verified owner exists -> `409 alreadySetup`, form switches to login.
- Setup when unverified owner exists -> do NOT overwrite `passwordHash`
  (prevents takeover of a half-finished setup); just resend the code. If he
  forgot that first password, OTP verify still logs him in; then change it inside.
- Concurrent setup race -> catch Prisma `P2002`, fall through to OTP issue.
- `login` before setup -> `404 needsSetup`, form switches to setup screen.
- Rate limit `rateLimit('owner-login:'+email,10,15*60_000)` on every action;
  add per-IP limiting in `middleware.ts` too, else anyone can lock the owner
  out for 15 min by spamming his email. Keep error generic on bad password
  (`401 Invalid owner email or password.`), no hint which part failed.
- `status` is unauthenticated: return only the two booleans — never the email,
  name, or whether a password exists beyond `setupNeeded`.
- Zod-validate everything (`code:/^\d{6}$/`, email max 254) before use;
  malformed JSON -> `400`, never a 500 stack leak.

## UI notes (premium but light)
- One centred white-glass card on light background; step indicator
  "1 Set password -> 2 Verify email -> Dashboard" only during setup.
- OTP: 6 boxes, auto-advance, paste-to-fill, `inputMode="numeric"`,
  `autoComplete="one-time-code"`; submit on 6th digit; shake + inline error on 400.
- Password fields: show/hide toggle, strength hint, `autoComplete="new-password"`
  (setup) / `"current-password"` (login); confirm-match checked client + server length.
- Loading state disables submit (no double setup/verify); errors inline, not alert().

## QA checklist
- Fresh DB: /owner-login shows setup -> OTP arrives at owner mailbox -> /owner sidebar.
- Wrong email (any action but status) -> 403 owner-only message, no user created.
- Wrong/expired/reused code, 6th attempt, resend inside 60s -> all rejected/cooldown.
- Second visit: login only, straight to /owner; logout -> /owner bounces to /owner-login.
- Grep diff: no literal password, no OTP in logs/responses in production build.
