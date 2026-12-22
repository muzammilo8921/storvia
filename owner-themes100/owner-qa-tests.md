# Owner + themes — QA tests (agent 87)

Scope: `/owner-login` → `/owner` (separate from seller `/login`,`/signup`) and the
6 full themes on `/s/[storeSlug]`. Repo has no test runner in `package.json`
(only dev/build/start) → add Playwright (`@playwright/test`, devDep) + plain
`fetch` API specs; do not gate on a new framework. Never test against prod DB/mail.

## Fixtures / env (test only, no real secrets)
- Throwaway Postgres (Prisma `DATABASE_URL`), `OWNER_EMAIL=owner@test.local`,
  `AUTH_SECRET=test-only`, SMTP stubbed/captured (Mailpit or intercept
  `issueOtp` in `lib/auth.ts`); read OTP from stub inbox, never from prod mail.
  `devOtp` in `app/api/auth/owner-login/route.ts` responses must be absent when
  `NODE_ENV=production` — assert that explicitly.
- Seed: 1 seller user + 6 stores `qa-minimal|bold|elegant|fresh|luxe|rose`
  (`theme.preset=<key>`, heroImage `/themes/<key>.webp` from `lib/themes.ts`),
  each ≥8 active products (≥4 featured, images `/products/*.webp`), ≥4 collections;
  plus 1 empty store (0 products/collections) per theme for fallback checks.
- Reset DB between owner specs (setup state is global: one owner row).

## Owner API matrix — POST /api/auth/owner-login {action,email,password,code}
| Case | Expect |
|---|---|
| `status`, no owner row | 200 `{setupNeeded:true}` |
| `setup` owner email, pw <8 chars | 400, no user row, no OTP sent |
| `setup` owner email, valid pw (chosen in test) | 200 `needsVerify`, row `role=OWNER`, `passwordHash` bcrypt ≠ plaintext, OTP mailed only to OWNER_EMAIL |
| `setup` again while unverified, different pw | 200 resend; hash unchanged (no overwrite/takeover) |
| `verify` wrong/expired/reused code | 400, no session cookie |
| `verify` correct 6-digit code | 200 `{redirect:'/owner'}`, `emailVerifiedAt` set, session cookie HttpOnly+SameSite (+Secure in prod) |
| `setup` after verified | 409 `alreadySetup` |
| `login` correct pw | 200 `{redirect:'/owner'}` directly (never `/dashboard`, never onboarding) |
| `login` wrong pw / unknown | 401 generic error (no user-enumeration wording) |
| `login` before verify | 403 `needsVerify` + fresh OTP, no session |
| any action, non-owner email (incl. real seller) | 403 "only for the Storvia owner…use normal login", no row/OTP/session |
| case/space variant of OWNER_EMAIL | normalised (`trim().toLowerCase()`) → accepted |
| 11th attempt in 15 min (route `rateLimit(...,10,15*60_000)`) | 429; `resend` inside cooldown → `cooldown`, no second mail |
| malformed JSON / bad action / code not `^\d{6}$` | 400, no 500 |
| grep gate | no hardcoded password/default pw anywhere in `app/`,`components/`,`lib/`; owner pw only ever from setup form |

## Owner UI / guard E2E (selectors in components/owner-login-form.tsx)
- Logged out `GET /owner` and `/owner/users` → redirect `/owner-login`
  (`app/owner/layout.tsx` `requireOwner()`); seller session → same redirect;
  owner session `GET /owner-login` → redirect `/owner` (`app/owner-login/page.tsx`).
- First visit: heading "Set up owner", `#ol-email`, `#ol-password`
  (`autocomplete=new-password`, minLength 8) → submit → verify mode `#ol-code`
  (`inputMode=numeric`, maxLength 6, non-digits stripped) → "Verify & open
  dashboard" → URL `/owner`, sidebar `aside.osb[aria-label="Owner portal"]`
  visible with `.osb-badge-owner` and links `/owner/users|stores|plans|themes|settings`.
- Returning: "Owner login" → "Open owner dashboard" → `/owner` in one step.
- Non-owner submit: `.ol-err[role=alert]` shown, stays on `/owner-login`,
  "Seller? Normal login" link → `/login`. Wrong OTP: error, code field kept.
- Every `/api/owner/*` route (users,stores,plans/themes,settings,…) returns
  401/403 for anon + seller, 200 for owner — table-drive over route list.
- Visual: light white-glass `.ol-card` on light bg (assert computed bg
  luminance > .8, no dark panel), 360×740 + 1440×900 screenshots, no h-overflow,
  tap targets ≥44px, keyboard-only completion, `:focus-visible` ring visible.

## Themes E2E — parameterise keys=[minimal,bold,elegant,fresh,luxe,rose]
For each `/s/qa-<key>` assert, identically complete (no theme may skip a block):
```ts
await expect(page.locator(`.sv-storefront.theme-${key} .ft-home.ft-${key}`)).toBeVisible();
for (const sel of ['header','.ft-hero','.ft-marquee','.ft-cats .ft-cat',
  '.ft-grid .product-card','.ft-banner','.ft-quotes .ft-quote','.ft-news','footer'])
  await expect(page.locator(sel).first()).toBeVisible();
await expect(page.locator('.ft-hero-img')).toHaveAttribute('src', new RegExp(`/themes/${key}\\.webp`));
```
- Counts: cats ≥4, featured cards ≥4, quotes =3; hero CTA → `/s/qa-<key>/shop`;
  category/product links resolve 200; newsletter (real `NewsletterSection`,
  not preview readOnly) accepts email → success state, duplicate → graceful msg.
- Images: every `img` src matches `^/(themes|products)/[\w-]+\.webp$` (existing
  `public/` only, no external/hotlink), `naturalWidth>0`, no 404s in network log.
- NO bottom pill: no element matching `[class*=pill],[class*=bottom-nav]`
  with `position:fixed;bottom<40px` visible at 390×844; footer reachable by scroll.
- Distinct look: screenshot each theme (desktop+mobile); pairwise pixel-diff
  above threshold + computed `--sv-accent`/font-family/radius differ per
  `lib/themes.ts` preset — catches "same page recoloured" regressions.
- Animations: `.ft-reveal` has animation (scroll-timeline or `ft-up`),
  `.ft-marquee-track` animation running & pauses on hover, `.ft-cat/.ft-cell`
  stagger via `--i` delays, hero img slow zoom (parallax-lite), card hover
  `transform` changes; with `prefers-reduced-motion: reduce` emulated, all
  content visible immediately (opacity 1, no infinite motion).
- Mobile 360/390/412px: `scrollWidth<=innerWidth`, hero text not clipped,
  grid collapses (≤2 cols), header nav usable, no overlap of CTA/footer.
- Empty store per theme: fallback cats/tiles render, no broken img, no crash,
  sections still present; long store/product names wrap without overflow.
- Perf/a11y smoke: LCP hero image `loading=eager`, below-fold `lazy`, alt text
  present, heading order h1→h2, contrast of `.ft-btn` text ≥4.5:1, axe no critical.

## Run order / pass gate
1. API specs (fast, DB reset per file) → 2. owner E2E → 3. theme matrix
   (6×{desktop,mobile,empty}) → 4. screenshot diff review.
Pass = all above green + manual: real OTP arrives in owner inbox once on
staging, owner lands on sidebar dashboard, each theme eyeballed on a phone.
Fail-stop: any non-owner reaching `/owner` or `/api/owner/*`, OTP/password in
logs or prod response, missing section in any one theme, bottom pill present.
