# Owner auth route — implementable notes (agent 73)

## Current state (already in repo, keep)
- Page: `app/owner-login/page.tsx` (+ `owner-login.css`, light premium glass);
  signed-in owner `redirect('/owner')` immediately, no intermediate page.
- Form: `components/owner-login-form.tsx` — modes `login|setup|verify`,
  POSTs `{action,email,password,code}` to `/api/auth/owner-login`,
  success `router.push(d.redirect||'/owner'); router.refresh()`.
- API: `app/api/auth/owner-login/route.ts` — actions
  `status|setup|verify|resend|login`; non-owner email → `403` pointing
  sellers to `/login`; rate limit 10/15min; bcrypt cost 12, 8–72 bytes.
- Identity: single source `lib/owner-role.ts` (`OWNER_EMAIL`,
  `isOwnerEmail()`, `isOwnerUserLike()`), re-exported by `lib/auth.ts`.
  Never hardcode a password anywhere; password is set by Muzammil at setup.
  (Email is canonical in code today, not env — keep ONE source; delete the
  duplicate literals in `lib/owner-settings.ts` / `lib/plan-assign.ts` and
  import from `lib/owner-role.ts` so they can never drift.)
- OTP/session: reuse `issueOtp/verifyOtp(email,'verify')` (6-digit, 10-min,
  60s resend cooldown, 5 attempts, hashed) and `createSession()` in
  `lib/auth.ts`. `devOtp` only when SMTP unset + `NODE_ENV=development`.
- Guard: `app/owner/layout.tsx` does `requireOwner()` else
  `redirect('/owner-login')`, renders `components/owner-sidebar.tsx`;
  every `app/api/owner/**/route.ts` must also call `requireOwner()`.

## Gap 1 (security, fix first): bind password to OTP proof
Today `setup` persists `passwordHash` BEFORE the OTP is verified, and
`verify` grants a session without checking any password. Anyone who knows
the owner email (it is public) can race first setup / seller-signup, plant
their password, and later password-login once Muzammil verifies the code.
Fix: `setup` only sends OTP (creates nothing); password is submitted with
the code and written only after `verifyOtp` succeeds:
```ts
// action==='setup': if verified user exists -> 409 alreadySetup
//   else issueOtp(OWNER_EMAIL,'verify'); return {needsVerify:true}
// action==='verify': require code + password(8..72 bytes)
if(!(await verifyOtp(OWNER_EMAIL,'verify',code))) return err400;
const passwordHash=await bcrypt.hash(password,12);
const user=await prisma.user.upsert({where:{email:OWNER_EMAIL},
  create:{name:name||'Owner',email:OWNER_EMAIL,passwordHash,
          role:'OWNER',status:'active',emailVerifiedAt:new Date()},
  update:{passwordHash,role:'OWNER',status:'active',
          emailVerifiedAt:new Date()}}); // OTP proves mailbox => safe overwrite
await createSession(user); return {ok:true,redirect:'/owner'};
```
Form change: keep `password` state through verify mode (don't unmount it
from state; re-ask "confirm your new password" on the verify step if the
page was reloaded). Same guard covers a pre-existing unverified row.

## Gap 2: make separation real on the seller side
Owner email currently still works via seller routes and lands on `/owner`:
`app/api/auth/login/route.ts`, `signup/route.ts`, `otp-login/route.ts`,
`verify/route.ts`, `forgot-password/route.ts`, `reset-password/route.ts`,
plus `app/login/page.tsx` redirect. In each, before any session/OTP:
```ts
if(isOwnerEmail(email))return NextResponse.json(
 {error:'Owner account — use the owner login.',ownerLogin:'/owner-login'},
 {status:403});
```
Signup must likewise refuse creating the owner row (Gap 1 upsert owns it).
Owner password reset: add `action:'reset-request'|'reset'` to the
owner-login route (OTP purpose `'reset'`, same verify-then-write pattern)
instead of the seller forgot-password flow; form "Forgot password?" then
stays on `/owner-login` instead of linking to `/forgot-password`.

## Gap 3: consistency + hardening
- `requireOwner()`/`isOwnerUserLike()` also accept any DB `role='OWNER'`,
  but `/owner-login` accepts only the canonical email — such users could
  reach `/owner` via seller login. Decide one rule; per spec (non-owner
  rejected, one owner) tighten `requireOwner` to `isOwnerEmail(user.email)`
  and drop seller-side OWNER redirects (Gap 2 makes this moot).
- Login timing: owner `login` returns early for unknown/unverified before
  bcrypt. Always `bcrypt.compare(pw, user?.passwordHash ?? DUMMY_HASH)`
  like `app/api/auth/login/route.ts` does.
- Rate-limit key is email-only, so anyone can lock the owner out for
  15 min. Key on `owner-login:${ip}:${email}` (ip from
  `x-forwarded-for` first hop) + a looser per-email cap; keep OTP caps.
- `action:'status'` is unauthenticated and reveals setup state; keep it
  (form needs it) but return only `{setupNeeded,needsVerify}` — never the
  email, name, or whether a password exists beyond that.
- After `verify`/`login` success: `logActivity(OWNER_EMAIL,'owner.login')`;
  failed attempts log `owner.login_failed` (no password/code in detail).
- Session cookie already httpOnly via `lib/session-security.ts`; on owner
  password reset bump `tokenVersion` to revoke other sessions.

## Acceptance checks
1. Fresh DB: `/owner-login` → setup → OTP arrives at owner mailbox →
   verify+password → lands directly on sidebar `/owner`.
2. Non-owner email on `/owner-login` → 403, seller hint, no OTP sent.
3. Owner email on `/login`, `/signup`, OTP-login, forgot-password → 403
   to `/owner-login`; seller accounts unaffected, still land `/dashboard`.
4. Attacker plants setup first, owner verifies with own password →
   attacker password does NOT log in afterwards.
5. Logged-out `/owner/*` and `/api/owner/*` → redirect/401, no data leak.
6. Wrong password/code → generic error; 6th OTP guess and 11th login
   attempt in window → rejected/429; resend inside 60s → cooldown message.
