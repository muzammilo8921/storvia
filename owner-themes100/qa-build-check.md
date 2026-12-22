# QA — Build Check (owner login + 6 full themes)

Scope: integrator-only gate after merging all `owner-themes100/*` notes.
Do not declare done on `next build` alone; static greps + smoke below are required.

## 0. What `npm run build` actually does here (package.json)
```json
"build": "node scripts/decode-assets.mjs && prisma generate && node scripts/db-push.mjs && next build"
```
- Next 15.1 / React 19 / TS 5.7, `next.config.mjs`: `reactStrictMode:true`, images avif/webp.
- ⚠️ `scripts/db-push.mjs` touches the live DB — run full build only where
  `DATABASE_URL` is intended (Vercel/owner-approved env), never casually locally.
- Safe local preflight (no DB, no build): `npx tsc --noEmit` + greps in §1–§3.
  Note: no `lint`/`test` script exists — do not invent `npm test` as a gate.

## 1. Static checks — owner separation (must all pass)
```bash
cd ~/workspace/storvia
ls app/owner-login/page.tsx app/owner-login/owner-login.css \
   components/owner-login-form.tsx app/api/auth/owner-login/route.ts \
   app/owner/layout.tsx components/owner-sidebar.tsx
grep -rn "redirect('/owner-login')" app/owner/layout.tsx   # unauth owner -> login
grep -rn "OWNER_EMAIL\|isOwnerEmail" lib/owner-role.ts lib/auth.ts \
  app/api/auth/owner-login/route.ts                        # single source of truth
grep -rniE "password\s*[:=]\s*['\"][^'\"]+['\"]" app/owner-login \
  app/api/auth/owner-login components/owner-login-form.tsx lib/owner-role.ts
# ^ MUST return nothing: first-time setup = OWNER_EMAIL + password owner sets
#   + email OTP (issueOtp/verifyOtp in lib/auth.ts); never a hardcoded password.
grep -rn "prisma\|nodemailer\|bcrypt" components/owner-login-form.tsx
# ^ MUST be empty: form is client-only, calls /api/auth/owner-login via fetch.
grep -rn "owner-login" app/login app/signup components/forms.tsx || true
# Seller /login + /signup must not create/upgrade an OWNER session.
```
Manual: non-owner email at `/owner-login` → rejected (generic error, no hint
which check failed); owner first run → setup+OTP; returning owner → `/owner`
sidebar dashboard directly, no seller onboarding/dashboard hop.

## 2. Static checks — 6 themes complete & equal
Keys (lib/themes.ts `THEME_PRESETS`): `minimal bold elegant fresh luxe rose`.
```bash
for k in minimal bold elegant fresh luxe rose; do
  test -f public/themes/$k.webp || echo "MISSING hero $k"
  grep -q "key:'$k'" lib/themes.ts || echo "MISSING preset $k"
done
ls public/products/*.webp | wc -l        # only existing images; no new URLs
grep -rhoE "https?://[^\"' )]+|/themes/[a-z-]+\.webp|/products/[a-z-]+\.webp" \
  components/full-theme-home.tsx components/storefront.tsx | sort -u
# ^ every /themes|/products path must exist under public/; no external image hosts.
grep -rniE "bottom-?nav|pill-?menu|BottomNav" components/full-theme-home.tsx \
  components/storefront.tsx app/s/\[storeSlug\]/page.tsx || echo OK-no-pill
```
Per-theme section parity — each of the 6 renders ALL of, in order, on
`/s/[storeSlug]` (via `components/full-theme-home.tsx`/`storefront.tsx`):
header · hero · categories · featured products · banner · testimonials ·
newsletter · footer. A theme missing a section = fail, even if build passes.
Animations present per theme (CSS/module classes, not JS-heavy): scroll
reveal (`components/reveal.tsx`), hover lift, marquee
(`components/marquee-strip.tsx`), parallax-lite (transform only), stagger
(`animation-delay` per index) + `@media (prefers-reduced-motion:reduce)` off-switch.

## 3. Common build breakers to grep before building
```bash
grep -rn "'use client'" components/full-theme-home.tsx components/owner-login-form.tsx
# Client files: no prisma/lib/auth imports, no server-only env (OWNER_EMAIL ok
# only if passed as prop from a server page, never NEXT_PUBLIC_* secret).
grep -rn "window\.\|document\.\|localStorage" components/full-theme-home.tsx \
  app/owner-login/page.tsx   # must be inside useEffect/handlers, not render (SSR crash)
grep -rn "from '@/lib/themes'" app components | head  # path alias @/ resolves (tsconfig)
```
- CSS: plain imports (`owner-login.css`) only in their route segment;
  `*.module.css` class names referenced must exist (TS won't catch typos).
- Images: `next/image` needs width/height or `fill`+sized parent; plain `<img>`
  needs `alt`. Broken `/themes/*.webp` = runtime 404, build stays green — §2 catches it.
- Prisma schema untouched by this work ⇒ `prisma generate` should be a no-op diff.

## 4. Build + route table (integrator, approved env)
```bash
npm run build 2>&1 | tee /tmp/storvia-build.log; echo "exit=$?"
grep -E "^[┌├└].*(/owner|/owner-login|/s/|/login|/signup)" /tmp/storvia-build.log
```
Expected in output, no route lost vs before: `/owner-login`, `/owner` (+
`/owner/themes`, `/owner/users`, …), `/api/auth/owner-login`, `/login`,
`/signup`, `/s/[storeSlug]` (+ `/shop /cart /checkout /product/...`).
Fail on: type errors, `useSearchParams` without `<Suspense>`, dynamic-server
usage errors on `/owner*`, or First Load JS for `/s/[storeSlug]` ballooning
(>~+30 kB vs pre-merge) — themes should be CSS-first, minimal text/JS.

## 5. Smoke after build (preview deploy or `npm start`)
```bash
B=http://localhost:3000
curl -sI $B/owner-login | head -1                 # 200
curl -sI $B/owner | grep -iE "HTTP|location"      # 307/302 -> /owner-login (logged out)
curl -sI $B/login | head -1                       # 200, seller flow untouched
for k in minimal bold elegant fresh luxe rose; do
  curl -sI $B/themes/$k.webp | head -1; done      # all 200
```
Browser pass (360×740 + desktop), one store per theme: all 8 sections visible,
no bottom pill menu, no horizontal scroll, hero image loads, newsletter +
product links clickable, owner login light premium (white glass, not dark),
login → `/owner` sidebar in one hop. Screenshot each theme; parity is visual.

## 6. Failure triage
| Symptom | First check |
|---|---|
| `db-push` hangs/fails | `DATABASE_URL` unset/wrong env — not a code error; don't retry blindly |
| Owner loops login↔dashboard | session cookie vs `requireOwner()` in `app/owner/layout.tsx`, role not `OWNER` |
| Theme renders unstyled | CSS import dropped in merge / module class renamed |
| Hero 404, build green | path typo vs `public/themes/<key>.webp` (§2 loop) |
| Hydration mismatch on storefront | `window`/random/Date in render of theme components |
| OTP never arrives | mailer env names only (`SMTP_*`); do not log codes/passwords to debug |

## Pass criteria
`tsc --noEmit` clean · §1–§3 greps clean · build exit 0 with full route
table · §5 smoke green · 6 theme screenshots show equal completeness.
Anything less: report exact failing command + first error line, not "build broken".
