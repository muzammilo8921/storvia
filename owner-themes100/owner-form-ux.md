# Owner login — form UX (agent 76)

Scope: only `components/owner-login-form.tsx` + `app/owner-login/owner-login.css`.
Backend already correct, do not touch: `app/api/auth/owner-login/route.ts`
(actions `status|login|setup|verify|resend`, non-owner → 403, success →
`{redirect:'/owner'}`), `app/owner-login/page.tsx` (signed-in owner →
`redirect('/owner')`), `lib/owner-role.ts` (`OWNER_EMAIL`, never hardcode a
password anywhere), OTP in `lib/auth.ts` `issueOtp/verifyOtp` (6 digits,
10-min expiry, 60s resend cooldown, max 5 attempts). Keep light white glass
(`.ol-wrap/.ol-card/.ol-input/.ol-btn` lime CTA), no bottom pill menu.

## 1. Kill the mode flash (biggest current bug)
`useState('login')` renders login, then `status` flips to setup/verify —
first-time owner briefly sees the wrong form and can type into it.
Add `'loading'` initial mode: render card shell + skeleton bars
(`.ol-skel`, shimmer, `aria-busy="true"`), no inputs, until `status`
resolves. On fetch failure fall back to `login` + soft note, never hang.

```tsx
const [mode,setMode]=useState<'loading'|'login'|'setup'|'verify'>('loading');
useEffect(()=>{post({action:'status'}).then(({d})=>
  setMode(d.setupNeeded?'setup':d.needsVerify?'verify':'login'))
  .catch(()=>setMode('login'));},[]);
```

## 2. Mode transitions + focus
- Wrap fields in `<div key={mode} className="ol-fields">` with
  `@keyframes ol-swap{from{opacity:0;transform:translateX(14px)}}` .35s —
  setup→verify feels like a step forward, not a page reload.
- After every mode change, focus first field via ref in `useEffect([mode])`
  (skip `loading`); keep `autoFocus` only as initial fallback. On error,
  focus the `.ol-err` (`tabIndex={-1}`) so screen readers + eyes land there.
- Step dots under `<h1>` in setup/verify only: `1 Password · 2 Email code`,
  current dot lime (`.ol-steps span.on`). Login mode: no dots, minimal text.

## 3. Password field (login + setup)
- Show/hide eye toggle: wrap input in `.ol-pw{position:relative}`, button
  `.ol-eye` absolute right, `type="button"`, `aria-label="Show password"`,
  `aria-pressed`. Reserve `padding-right:48px` on input. Never log/echo it.
- Setup only: confirm-password field + live match check (client-side;
  server stays source of truth, min 8 / max 72 bytes). Mismatch → inline
  `.ol-hint.bad` under field, submit disabled. Also tiny strength bar
  (length + mix → 3 segments `.ol-meter i.on`), purely advisory.
- Caps-lock warning: `onKeyDown={e=>setCaps(e.getModifierState?.('CapsLock'))}`
  → `.ol-hint` "Caps Lock is on". Cheap, prevents a failed owner login.
- Keep `autoComplete` as-is (`current-password` / `new-password`) so the
  owner's password manager saves the setup password correctly.

## 4. OTP step (verify)
- Keep the single `.ol-code` input (paste + `one-time-code` autofill work;
  6 separate boxes break both). Add `enterKeyHint="done"`.
- Auto-submit at 6 digits: in `onChange`, after stripping non-digits,
  `if(v.length===6) submitCode(v)` — pass value explicitly, don't read
  stale `code` state. Guard with `busy` so it fires once.
- Wrong code: clear input, refocus, `.ol-shake` animation on card
  (translateX ±6px, .3s), error text stays. Note attempts cap (5) in copy
  only after first failure: "Check the code — it expires in 10 minutes."
- Resend countdown: server cooldown is 60s (`issueOtp`). On entering
  verify / after resend, start `cool=60`, tick down with interval, ghost
  button label `Resend code (42s)`, disabled until 0. If server still
  returns `cooldown:true`, reset timer to 60 instead of just a message.
- Show masked destination from `msg` copy only ("code sent to your owner
  email") — never render the full `OWNER_EMAIL` on this public page.

## 5. Errors, busy, non-owner rejection
- Field-level vs banner: 403 non-owner and 401 bad password → `.ol-err`
  banner (existing copy already points sellers to `/login` — keep, and make
  "Normal login" in `.ol-alt` visually stronger on that error). Empty/short
  fields → native validation + `aria-invalid`/`aria-describedby` hints.
- `busy`: disable inputs too (not just `.ol-btn`), button shows spinner
  (`.ol-spin` border ring) + existing label ("Opening dashboard…"), so
  double-tap on mobile can't double-submit. `aria-live="polite"` on
  `.ol-msg`, `role="alert"` already on `.ol-err` — keep both.
- Network failure (`fetch` throws): currently unhandled in `submit` —
  wrap `post` in try/catch → "No connection. Try again." + `setBusy(false)`
  in `finally`. Same for `resend`.
- Success: keep `router.push(d.redirect||'/owner');router.refresh()` —
  straight to sidebar dashboard, no intermediate screen. Add brief
  `.ol-btn` success state ("Welcome back ✓") only if it adds no delay;
  navigation must not wait on animation.

## 6. Mobile / a11y polish (CSS only)
- Inputs already 16px (no iOS zoom) — keep. Tap targets ≥48px:
  `.ol-eye{width:44px;height:44px}`, `.ol-ghost` padding 14px.
- `100dvh` already used; add `padding-bottom:max(24px,env(safe-area-inset-bottom))`
  on `.ol-wrap` so the card clears the home indicator / keyboard.
- `:focus-visible` ring on `.ol-btn/.ol-ghost/.ol-eye/a` (lime outline,
  offset 2px); `prefers-reduced-motion` block: also kill `.ol-shake`,
  `.ol-swap`, shimmer.
- Trim email on blur (`setEmail(v=>v.trim().toLowerCase())`) — server
  normalizes too, but stops "wrong email" confusion from stray spaces.

## Verify (manual, no build needed by this agent)
Fresh DB → setup (confirm+meter) → OTP auto-submit → `/owner` sidebar;
wrong code shakes + clears; resend locked 60s; seller email → 403 banner +
`/login` link; reload while signed in as owner → straight to `/owner`;
360px wide: no zoom on focus, eye toggle tappable, card not under keyboard.
