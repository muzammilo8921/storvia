# Owner — error states (agent 82)

Scope: `/owner-login` (`app/owner-login/page.tsx` + `components/owner-login-form.tsx`
+ `app/owner-login/owner-login.css`), API `app/api/auth/owner-login/route.ts`,
guard `app/owner/layout.tsx` (`requireOwner()` → redirect `/owner-login`),
segment boundary `app/owner/error.tsx`. Light white-glass stays; errors are
calm, specific, recoverable — never a dead end, never leak which factor failed
beyond what the API already returns. No hardcoded password, ever.

## 1. Error taxonomy — one stable `code` per state (add to API JSON)

Keep current HTTP statuses/messages; add `code` so the form switches on code,
not on string matching or loose flags (`needsSetup` etc. stay for compat).

| code | HTTP | Trigger (route.ts) | UI response |
|---|---|---|---|
| `not_owner` | 403 | `!isOwnerEmail(email)` | `.ol-err` + prominent "Seller? Normal login →" `/login`; clear password, keep email |
| `bad_input` | 400 | zod fail / password <8 or >72 bytes in setup | inline field error under the field, focus it |
| `bad_credentials` | 401 | bcrypt mismatch | generic "Invalid owner email or password."; clear password only; shake card once |
| `needs_setup` | 404 | login/resend, no owner row | auto-switch `mode='setup'`, `.ol-msg` (not red): first-time copy |
| `already_setup` | 409 | setup when verified owner exists | auto-switch `mode='login'`, `.ol-msg`, focus password |
| `needs_verify` | 403 | correct password, `!emailVerifiedAt` | auto-switch `mode='verify'`, OTP sent; `.ol-msg` |
| `bad_otp` | 400 | `verifyOtp` false (wrong/expired, 10-min TTL in `lib/auth.ts`) | clear code, refocus `#ol-code`, show attempts hint + Resend |
| `otp_cooldown` | 200 | `issueOtp` <60s since last | disable Resend with live countdown, not an error banner |
| `rate_limited` | 429 | `rateLimit('owner-login:'+email,10,15min)` | banner + disable submit until countdown ends; no retry loop |
| `server` | 500/network | fetch throws / non-JSON / Prisma down | "Connection problem — nothing was changed. Try again." + Retry button |

## 2. Form changes (`components/owner-login-form.tsx`)

- `post()` must not throw: wrap fetch in try/catch → `{r:{ok:false,status:0},d:{code:'server'}}`.
  Today a network failure leaves `busy=true` forever (submit/resend). Always
  `setBusy(false)` in `finally`.
- Status probe (`action:'status'` in `useEffect`): on failure show a quiet
  `.ol-msg` "Couldn't check setup status — you can still log in." and stay in
  `login` mode; never block the form on it.
- Per-field errors: `fieldErr:{email?,password?,code?}`; render
  `<p className="ol-field-err" id="ol-email-err">` + `aria-invalid`,
  `aria-describedby` on the input. Clear a field's error on its `onChange`.
- Banner: keep `.ol-err[role=alert]` / `.ol-msg[role=status]`, but only one at
  a time; move focus to banner (`tabIndex={-1}`, `ref.focus()`) on new error
  so screen readers + mobile users see it; `aria-live="polite"` on `.ol-msg`.
- Preserve input: never clear email; clear password on 401/403 only; clear OTP
  on `bad_otp`. Disable inputs + `.ol-btn` while `busy`; button label stays
  "Please wait…" with a CSS spinner (no layout shift: fixed button height).
- OTP: 6 boxes or single `#ol-code` (current) — on `bad_otp` add
  `.ol-shake` class, remove on `animationend`; auto-submit when 6 digits
  entered; paste of full code works (`replace(/\D/g,'')` already does).
- Resend countdown: store `resendAt=Date.now()+60_000` when `d.cooldown`;
  tick with `setInterval` 1s; label `Resend code (42s)`, disabled meanwhile.
- Rate limit: same countdown pattern (15 min is long — show minutes, keep
  "Seller? Normal login" link usable; do not auto-retry).
- `devOtp`: only render when API sends it (non-prod); style as `.ol-msg`,
  never log it, never persist it.

```tsx
const onError=(d:any)=>{switch(d.code){
 case 'not_owner': setErr(d.error); setPassword(''); break;
 case 'needs_setup': setMode('setup'); setMsg('First time — set your owner password. One time only.'); break;
 case 'already_setup': setMode('login'); setMsg('Owner account exists — just log in.'); break;
 case 'needs_verify': setMode('verify'); setCode(''); setMsg('Code sent to your owner email.'); break;
 case 'bad_otp': setCode(''); setErr('Invalid or expired code. Request a new one if needed.'); break;
 case 'rate_limited': setLockUntil(Date.now()+15*60_000); setErr(d.error); break;
 case 'server': setErr('Connection problem — nothing was changed. Try again.'); break;
 default: setErr(d.error||'Failed. Try again.');}}
```

## 3. CSS (`app/owner-login/owner-login.css`, light glass)

```css
.ol-err{background:rgba(220,38,38,.08);border:1px solid rgba(220,38,38,.35);
 color:#991b1b;border-radius:12px;padding:10px 14px;font-size:14px}
.ol-msg{background:rgba(22,163,74,.08);border:1px solid rgba(22,163,74,.3);color:#166534;/* same box */}
.ol-input[aria-invalid="true"]{border-color:rgba(220,38,38,.6);box-shadow:0 0 0 3px rgba(220,38,38,.12)}
.ol-field-err{color:#b91c1c;font-size:13px;margin:4px 2px 0}
@keyframes ol-shake{10%,90%{transform:translateX(-1px)}20%,80%{transform:translateX(2px)}
 30%,50%,70%{transform:translateX(-4px)}40%,60%{transform:translateX(4px)}}
.ol-shake{animation:ol-shake .45s ease}
@media (prefers-reduced-motion:reduce){.ol-shake{animation:none}}
```

Error text ≥4.5:1 on white glass; banner icon via inline SVG/`currentColor`,
no emoji; mobile: banner above fields, no horizontal overflow at 360px.

## 4. Guard + panel errors

- `app/owner/layout.tsx`: unauthenticated/non-owner → `redirect('/owner-login')`
  (already). Add `?next=` only if it is validated to start with `/owner`
  (open-redirect guard); after login `router.push(next||'/owner')` — success
  still lands directly on the sidebar dashboard, no intermediate page.
- Session expired mid-panel: `app/api/owner/*` 401 → client fetch wrapper
  redirects to `/owner-login?expired=1`; form shows `.ol-msg`
  "Session expired — log in again." (info, not red).
- `app/owner/error.tsx` exists (compact `ErrorPage`, digest, Try again):
  keep; add secondary link "Back to owner overview" `/owner`; never show
  stack/SQL; log `error.digest` only.
- DB/mail down during setup/verify: API catches `issueOtp`/Prisma throws →
  `500 {code:'server',error:'Could not send the code. Try again in a minute.'}`;
  account row may exist unverified — next attempt reuses it (route already
  never overwrites the password), so copy must say "try again", not "start over".

## 5. Verify checklist

Non-owner email → 403 + seller link · wrong password → 401, password cleared,
email kept · fresh DB → setup → OTP → `/owner` · wrong/expired OTP → shake +
resend countdown · 11 rapid attempts → 429 lockout UI · offline (devtools) →
`server` banner, button re-enabled · expired session on `/owner/*` →
`/owner-login?expired=1` · keyboard/SR: focus lands on banner, fields labelled.
