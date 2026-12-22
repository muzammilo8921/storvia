# Owner session — Storvia (agent 83/100)

## Current state (verified in repo)
- One shared cookie for sellers + owner: `storvia_session`
  (`lib/session-security.ts`: `SESSION_COOKIE`, 7-day `SESSION_MAX_AGE_SECONDS`,
  HS256, iss `storvia`, aud `storvia-web`, httpOnly, secure-in-prod, SameSite=lax).
- `lib/auth.ts`: `createSession(user)` mints JWT `{email, tv}` + `sub/jti/iat/exp`;
  `getUser()` re-checks DB every request (exists, `emailVerifiedAt`,
  `tokenVersion === tv`, email match, not suspended) then `ensureOwnerRole()`;
  `requireOwner()` = `getUser()` + `isOwnerUserLike()` (`lib/owner-role.ts`).
- `app/api/auth/owner-login/route.ts` already separate: actions
  `status|setup|verify|resend|login`, non-`OWNER_EMAIL` → 403, setup hashes the
  password the owner sets (bcrypt 12, never hardcoded), OTP `verify` →
  `createSession()` → `{redirect:'/owner'}`. `app/owner/layout.tsx` guards with
  `requireOwner()` else `redirect('/owner-login')`, renders `OwnerSidebar`.
- Revocation exists: `app/api/auth/logout/route.ts` bumps `User.tokenVersion`
  (kills every session) + `clearSession()`; reset-password does the same.

## Gaps to fix for a truly separate owner session
1. Seller login overwrites the owner cookie (and vice versa) — logging into a
   test seller account silently logs the owner out of `/owner`.
2. `middleware.ts` matcher covers `/owner/:path*` but redirects unauthenticated
   hits to seller `/login?next=…`, not `/owner-login`. It also only verifies
   JWT shape/expiry (edge, no DB): any valid seller session passes middleware
   and is only stopped later by `app/owner/layout.tsx`.
3. Owner gets the same 7-day lifetime as sellers; owner logout
   (`components/forms.tsx` `LogoutButton`, used in `components/owner-sidebar.tsx`)
   always `router.push('/login')` — wrong door after owner logout.
4. Logout bumps `tokenVersion`, so owner logout also kills seller sessions.

## Implement: separate owner cookie + `scope` claim
`lib/session-security.ts` (edge-safe, shared by `lib/auth.ts` + `middleware.ts`):
```ts
export const OWNER_SESSION_COOKIE = 'storvia_owner_session';
export const OWNER_SESSION_MAX_AGE_SECONDS = 60 * 60 * 12; // 12h, not 7d
export type SessionScope = 'seller' | 'owner';
```
`lib/auth.ts`: parameterise, default keeps every existing caller unchanged:
```ts
export async function createSession(user, scope: SessionScope = 'seller') {
  const maxAge = scope === 'owner' ? OWNER_SESSION_MAX_AGE_SECONDS
                                   : SESSION_MAX_AGE_SECONDS;
  const token = await new SignJWT({email: user.email.toLowerCase(),
      tv: user.tokenVersion, scope})
    .setProtectedHeader({alg:'HS256', typ:'JWT'}).setSubject(user.id)
    .setJti(randomUUID()).setIssuer(SESSION_ISSUER).setAudience(SESSION_AUDIENCE)
    .setIssuedAt().setExpirationTime(`${maxAge}s`).sign(secret());
  (await cookies()).set(scope === 'owner' ? OWNER_SESSION_COOKIE : SESSION_COOKIE,
    token, sessionCookieOptions(maxAge));
}
export async function getOwnerUser() { /* read OWNER_SESSION_COOKIE, same DB
  checks as getUser(), plus payload.scope==='owner' && isOwnerUserLike(user) */ }
export async function requireOwner() { return getOwnerUser(); }
```
- Call sites: only `app/api/auth/owner-login/route.ts` passes `'owner'`
  (both `verify` and `login` branches). Seller routes
  (`login`, `verify`, `otp-login`, `signup`) stay default `'seller'` and must
  stop redirecting owner-email users to `/owner` — send them to `/owner-login`
  instead, so the seller door never mints an owner session.
- `validSessionClaims()`: accept `scope` ∈ {seller, owner}; treat missing
  `scope` as `seller` for one deploy so live sessions don't break, then require it.
- Keep `tv`/`tokenVersion` check in `getOwnerUser()` — password reset and
  "log out everywhere" still revoke the owner instantly despite the JWT.

## Middleware + logout routing
`middleware.ts`: branch before the generic `/login` redirect:
```ts
if (req.nextUrl.pathname.startsWith('/owner')) {
  const t = req.cookies.get(OWNER_SESSION_COOKIE)?.value;
  let ok = false; // verify JWT + validSessionClaims + payload.scope==='owner'
  if (!ok) return NextResponse.redirect(new URL('/owner-login', req.url));
  return NextResponse.next();
}
```
Seller paths keep checking `SESSION_COOKIE` → `/login?next=…`. Middleware is
only a fast gate; `app/owner/layout.tsx` `requireOwner()` + DB check stays the
authority (role/suspension/tokenVersion can change after minting).
- `app/api/auth/logout/route.ts`: accept `{scope}`; owner logout clears only
  `OWNER_SESSION_COOKIE` (same attrs, `maxAge:0`) and does NOT bump
  `tokenVersion` (that stays for reset / explicit log-out-everywhere).
- `LogoutButton` takes `scope`/`to` props; `owner-sidebar.tsx` passes
  `scope="owner" to="/owner-login"`, seller usages keep `/login`.
- `app/owner-login/page.tsx`: if `requireOwner()` already passes, server-
  `redirect('/owner')` (no form flash); seller cookie alone must not count.
- `app/api/auth/me/route.ts`: report `isOwner` from the owner cookie only,
  never from a seller session whose email happens to be `OWNER_EMAIL`.

## Rules / acceptance checks
- No password or secret in code/env beyond existing `AUTH_SECRET` (≥32 chars
  in prod, `sessionSecret()` already fails closed) and `OWNER_EMAIL` identity;
  first-time setup + email OTP flow in `owner-login/route.ts` unchanged.
- Cookie attrs unchanged: httpOnly, secure in prod, SameSite=lax, path `/`.
- Test: (a) seller login in same browser → `/owner` still open; (b) logged-out
  `/owner/orders` → `/owner-login`, never `/login`; (c) seller session only →
  `/owner` bounced by middleware AND layout; (d) owner logout → `/owner-login`,
  seller session untouched; (e) password reset → owner cookie dead on next
  request; (f) after 12h owner must re-login, seller session unaffected.
