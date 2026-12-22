# Owner — copy-minimal (agent 86)

Goal: owner surfaces say the least possible. One word where one word works,
no marketing, no explanations, no repeated nouns. Premium = quiet + light
white glass, not more text. Applies to `/owner-login` + `/owner/*` only;
seller/storefront copy untouched. No bottom pill menu anywhere.

## Rules (enforce in review)
1. Headings ≤3 words, buttons 1–2 words (verb only), labels 1 word.
2. No subtitle under a heading if the sidebar/KPI already names it.
3. Errors: cause + next action, ≤7 words. Never blame, never leak which
   field failed on login, never reveal `OWNER_EMAIL` value in UI copy.
4. Empty states: `No X yet.` + one action link. Nothing else.
5. Numbers do the talking: KPI = label + value + delta, no sentence.
6. Keep `aria-label`s full-length (screen readers) even when visible text
   shrinks — e.g. badge `pending orders needing attention` stays.

## Centralize: `lib/owner-copy.ts` (new, only new file)
```ts
export const OC = {
  kicker:'Storvia · Owner',
  login:{title:'Owner login',cta:'Log in',busy:'Logging in…'},
  setup:{title:'Set up owner',cta:'Create owner',busy:'Creating…',
         msg:'First time — set your password.'},
  verify:{title:'Verify email',cta:'Verify',busy:'Verifying…',
          msg:'Code sent to your email.',resend:'Resend code'},
  email:'Owner email', password:'Password', setPassword:'Set password',
  code:'Email code', forgot:'Forgot password?',
  seller:'Seller?', sellerCta:'Normal login',
} as const;
```
Import in `components/owner-login-form.tsx`; delete inline strings there.
API errors stay in `app/api/auth/owner-login/route.ts` (server is source
of truth) but shortened per table below — client renders `d.error` verbatim
in `.ol-err[role=alert]`, status in `.ol-msg[role=status]`.

## `/owner-login` exact copy (`app/owner-login/page.tsx`, form, CSS `.ol-*`)
| Spot | Now | Minimal |
|---|---|---|
| metadata | `Owner login` | keep |
| `.ol-kicker` | `Storvia · Owner` | keep |
| `h1` setup/verify/login | as-is | keep (already ≤3 words) |
| setup msg | `First time — set your owner password. One time only.` | `First time — set your password.` |
| verify msg | `Enter the code sent to your owner email.` / `Code sent to your owner email.` | `Code sent to your email.` |
| already-setup msg | `Owner account exists — just log in.` | `Already set up — log in.` |
| placeholders | `Owner email` / `8+ characters` / `Your password` / `000000` | keep; password hint only in setup |
| alt links | `Forgot password?` · `Seller? Normal login` | keep, one line each, `.ol-alt` muted |
| dev OTP msg | `Dev mode OTP: …` | keep dev-only; never in prod copy |

No feature list, no testimonial, no footer paragraph on this page.
Logo + kicker + h1 + 2 fields + 1 button is the whole page.

## API errors (`app/api/auth/owner-login/route.ts`)
| Case | Minimal string | Status |
|---|---|---|
| non-owner | `Owner only. Sellers: use normal login.` | 403 |
| bad input | `Check email and password.` | 400 |
| rate limit | `Too many attempts. Try later.` | 429 |
| short password | `Password needs 8+ characters.` | 400 |
| already setup | `Already set up — log in.` (+`alreadySetup`) | 409 |
| no account (login/resend) | `No owner account yet.` (+`needsSetup`) | 404 |
| wrong password | `Invalid email or password.` | 401 |
| unverified | `Verify your email first.` (+`needsVerify`) | 403 |
| bad/expired code | `Invalid or expired code.` | 400 |
| missing code | `Enter the 6-digit code.` | 400 |
Keep flags (`needsSetup/needsVerify/alreadySetup/cooldown`) unchanged so
`owner-login-form.tsx` mode switches (`login|setup|verify`) don't break.
Success stays `{ok:true,redirect:'/owner'}` — no welcome/interstitial copy.

## Sidebar (`components/owner-sidebar.tsx`, `.osb-*`)
Shorten visible labels only; `href`s, badges, `badgeLabel`s unchanged:
`Revenue reports→Revenue`, `Plans & pricing→Plans`,
`Apps management→Apps`, `Support tickets→Support`,
`Activity log→Activity`, `Newsletter→Subscribers` (matches route).
Keep: Overview, Analytics, Users, Stores, Orders, Products, Themes,
Announcements, Campaigns, Settings. Groups stay `Platform/Business/System`.
`.osb-badge-owner`: `OWNER` + email (drop `PORTAL`). Search placeholder
`Search…`, hint only while filtering: `Enter opens {label}` / `No matches`.

## Dashboard (`app/owner/page.tsx`, `.ov-*`) + subpages `app/owner/*/page.tsx`
- Card heads: `Top stores`, `Plans & orders`, `Newest stores`,
  `Latest orders`; link text `View all →` / `Manage →` (drop the noun).
- KPI labels 1–2 words (`Users`, `Stores`, `Orders`, `Revenue`);
  delta as `+12%` only, tooltip/`title` carries `vs last 30 days`.
- Table actions: `Details`, `Clear`, `Export CSV`, `← Prev`, `Next →`
  (already minimal in users/stores pages — apply everywhere).
- Empty: `No users match.` + `Clear filters` link (existing pattern).
- Confirm dialogs: `Delete store?` + `Delete` / `Cancel` — name the
  store once in body, no warning paragraph.
- Toasts after actions: past-tense verb only (`Saved.`, `Deleted.`,
  `Plan assigned.`) — no `successfully`, no exclamation marks.

## Verify (no build in this step; integrator checks)
`grep -rn "successfully\|please note\|in order to" app/owner components/owner*`
→ 0 hits. Every `h1/h3` in `app/owner/**` ≤3 words. Login still:
setup→OTP→`/owner`, non-owner 403, seller link → `/login`.
