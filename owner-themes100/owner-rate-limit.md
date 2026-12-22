# Owner rate-limit (`/owner-login`) — implementable spec

## Current state (verified in repo)
- `app/api/auth/owner-login/route.ts`: ONE bucket for every action —
  `rateLimit('owner-login:'+email, 10, 15*60_000)` before the non-owner check.
  So `status` page-probes, successful logins, `setup`, `resend`, `verify` and
  failed passwords all burn the same 10/15min. No IP dimension, no
  `Retry-After` header on the route's 429.
- `middleware.ts` + `lib/rate-limit.ts#classifyApiRateLimit`: `/api/auth/*`
  writes get a generic 120/15min per-IP (`clientIp(req.headers)`), with
  `rateLimitHeaders()` (`Retry-After`, `X-RateLimit-*`). Too loose for owner.
- `lib/auth.ts#issueOtp`: 60s resend cooldown only; `verifyOtp`: max 5
  attempts per code — but `resend`/`setup`/unverified-`login` mint a fresh
  code, resetting attempts. Shared bucket is the only hourly OTP cap.
- Store is in-memory per instance (`lib/rate-limit.ts` buckets Map). On
  Vercel (multi-instance) limits multiply per instance and reset on cold
  start — acceptable for seller routes, not for the single owner account.

## Problems to fix
1. **Owner DoS**: anyone who knows `OWNER_EMAIL` sends 10 junk requests →
   real owner locked out 15min, repeatable forever.
2. **Bucket minting**: non-owner emails each create a bucket before the 403.
3. **Self-lockout**: `status` probe + a few typos + resend = owner blocked.
4. No failure-only counting, no escalation, no alerting, no client countdown.

## Design: split buckets, IP-first, failure-only, OTP step-up (no hard global lock)
Order in `POST` (`app/api/auth/owner-login/route.ts`): parse → IP bucket →
non-owner 403 (no email bucket minted) → per-action buckets → handler.
`status` never touches credential buckets.

| Bucket key | Limit | Counts |
|---|---|---|
| `owner:ip:{ip}` (middleware rule, below) | 30 / 15min | all POSTs |
| `owner:status:ip:{ip}` | 60 / 15min | `status` only |
| `owner:login-fail:ip:{ip}` | 5 / 15min, then 429 | failed password only |
| `owner:login-fail:email:{OWNER_EMAIL}` | 20 / 1h | failed password only → step-up, not lock |
| `owner:setup:ip:{ip}` | 3 / 1h | `setup` attempts |
| `owner:otp-send:{OWNER_EMAIL}` | 5 / 1h (+ existing 60s cooldown) | `setup`/`resend`/unverified-login sends |
| `owner:verify-fail:ip:{ip}` | 10 / 15min | failed OTP only (on top of 5/code in `verifyOtp`) |

Key idea: when the **global email** failure bucket trips, don't hard-deny
(that is the DoS). Require email OTP step-up for the next login even if
password is correct (`needsVerify:true` + `issueOtp(OWNER_EMAIL,'verify')`,
subject to otp-send cap) and `logActivity(OWNER_EMAIL,'owner.login.stepup',ip)`.
Attacker without the mailbox gains nothing; owner still gets in via OTP.
Per-IP buckets still hard-429, so one source can't grind passwords.
On success: clear `login-fail:ip` + `verify-fail:ip` for that IP.

## Code changes
1. `lib/rate-limit.ts`: add peek/record/clear so failures can be counted
   after the check (keep `rateLimit()`/`checkRateLimit()` signatures):
   ```ts
   export function peekRateLimit(key,limit,windowMs):RateLimitResult // no record
   export function recordHit(key,windowMs):void
   export function clearRateLimit(key):void
   ```
   Implement by extracting the bucket logic from `checkRateLimit` with a
   `record:boolean` flag. Also add owner rule BEFORE generic auth rule in
   `classifyApiRateLimit`:
   ```ts
   if(pathname==='/api/auth/owner-login'&&write)
     return{bucket:'owner-login',limit:30,windowMs:15*MIN};
   ```
2. `app/api/auth/owner-login/route.ts`: replace the single `rateLimit(...)`
   line; import `{checkRateLimit,peekRateLimit,recordHit,clearRateLimit,
   clientIp,rateLimitHeaders}` from `@/lib/rate-limit`. Helper:
   ```ts
   const ip=clientIp(req.headers);
   const deny=(r)=>NextResponse.json(
     {error:'Too many attempts. Try again later.',retryAfterSec:r.retryAfterSec},
     {status:429,headers:rateLimitHeaders(r)});
   // login: peek before bcrypt, record only on failure
   const failIp=peekRateLimit(`owner:login-fail:ip:${ip}`,5,15*60_000);
   if(!failIp.allowed)return deny(failIp);
   const ok=await bcrypt.compare(p.data.password||'',user.passwordHash);
   if(!ok){recordHit(`owner:login-fail:ip:${ip}`,15*60_000);
           recordHit(`owner:login-fail:email:${OWNER_EMAIL}`,3600_000);
           await logActivity(OWNER_EMAIL,'owner.login.fail',ip);
           return NextResponse.json({error:'Invalid owner email or password.'},{status:401});}
   const risky=!peekRateLimit(`owner:login-fail:email:${OWNER_EMAIL}`,20,3600_000).allowed;
   if(risky||!user.emailVerifiedAt){ /* issueOtp + needsVerify 403, as today */ }
   clearRateLimit(`owner:login-fail:ip:${ip}`);
   ```
   Same pattern for `verify` (record on `verifyOtp` false, clear on true);
   gate every `issueOtp` call with
   `checkRateLimit('owner:otp-send:'+OWNER_EMAIL,5,3600_000)` → 429+headers;
   gate `setup` with `owner:setup:ip:{ip}` 3/1h. Move
   `if(action!=='status'&&!isOwnerEmail(email))return notOwner();` above all
   email-keyed buckets. Never log password/code; IP + action only.
3. Durability (owner only, cheap): back the three `owner:*` failure/send
   buckets with Postgres so Vercel instances share them — new Prisma model
   `RateLimitBucket{key String @id, hits Json, windowMs Int, updatedAt}` or
   reuse `ActivityLog` counts (`owner.login.fail` in last hour) for the
   global email bucket. In-memory stays for per-IP/middleware layers.
   Do NOT hardcode any password; `OWNER_EMAIL` stays env/`lib/owner-role.ts`.
4. Client `components/owner-login-form.tsx` (page: `app/owner-login/page.tsx`):
   on 429 read `retryAfterSec`/`Retry-After`, disable submit+resend with a
   live "Try again in Ns" countdown, no auto-retry; reuse for OTP cooldown
   instead of the static "Wait a minute" message. Keep light white-glass UI.

## Acceptance checks
- 11× `status` loads never block a correct login; success doesn't consume quota.
- 5 bad passwords from one IP → 429 + `Retry-After`; other IP unaffected.
- 20 bad passwords across IPs → correct password demands OTP, owner still
  reaches `/owner` after code; `owner.login.stepup` in activity log.
- 6th OTP send in an hour → 429; resend can't reset verify attempts past caps.
- Non-owner email → immediate 403, creates no email bucket; sellers → `/login`.
- No secrets in logs/responses; limits survive redeploy (DB-backed buckets).
