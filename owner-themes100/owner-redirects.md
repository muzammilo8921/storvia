# Owner redirects — exact matrix (agent 77)

Goal: owner login fully separate. `/owner-login` → directly sidebar `/owner`.
Never via seller `/login`, `/signup`, `/onboarding`, `/dashboard`. No loops,
no open redirects, non-owner never lands in `/owner/**`.

## Current state (verified in repo)
- `app/owner/layout.tsx`: `requireOwner()` (`lib/auth.ts`) else `redirect('/owner-login')`;
  renders `components/owner-sidebar.tsx` + `<main className="main">`. Keep — single gate for all `/owner/**`.
- `app/owner-login/page.tsx`: signed-in owner → `redirect('/owner')`, else `<OwnerLoginForm/>`. Keep.
- `app/api/auth/owner-login/route.ts`: setup/login/OTP-verify all return `{ok:true,redirect:'/owner'}`. Keep.
- Seller leaks to fix: `app/api/auth/{login,otp-login,verify}/route.ts` return
  `redirect:'/owner'` for owner; `app/login/page.tsx` redirects signed-in owner to `/owner`;
  `app/dashboard/page.tsx` redirects owner to `/owner`; `app/signup/page.tsx` sends signed-in
  user (incl. owner) to `next||'/dashboard'`. Decide per matrix below — owner must not
  *authenticate* through seller flow, but a stray seller session bouncing to `/owner` is OK
  only if intentional; cleaner: reject owner email in seller login/signup with pointer to `/owner-login`.

## Redirect matrix (implement exactly)
| From / condition | To | Where |
|---|---|---|
| `GET /owner/**`, no session | `/owner-login?next=<path>` | `app/owner/layout.tsx` |
| `GET /owner/**`, seller session | `/owner-login?next=<path>` (not `/dashboard`) | same, via `requireOwner()` null |
| `GET /owner-login`, owner session | validated `next` or `/owner` | `app/owner-login/page.tsx` |
| `GET /owner-login`, seller session | stay; show form + "signed in as seller" note, do NOT auto-redirect | same |
| Owner setup/OTP/login success | validated `next` or `/owner` (JSON `redirect`) | `app/api/auth/owner-login/route.ts` |
| Owner email at seller `/login`,`/signup`,`/api/auth/{login,signup,otp-login}` | 403/`{error}` + link `/owner-login`; no session created | those routes + `components/forms.tsx` |
| Non-owner email at `/api/auth/owner-login` | 403 generic error; no session, no OTP sent | owner-login route (already) |
| `GET /dashboard`, owner session | `/owner` (keep — prevents seller UI for owner) | `app/dashboard/page.tsx` |
| `GET /login` or `/signup`, owner session | `/owner` (keep; session already exists) | those pages |
| Logout from owner sidebar | `/owner-login` (not `/` or `/login`) | logout action/button in `owner-sidebar.tsx` |
| Logout from seller | `/login` | existing seller logout |

## Safe `next` (deep-link back to e.g. `/owner/users`)
One shared helper, reuse login page's existing guard pattern; put in `lib/redirects.ts`:
```ts
export function safeOwnerNext(next: unknown): string {
  if (typeof next !== 'string') return '/owner';
  let p: string; try { p = decodeURIComponent(next); } catch { return '/owner'; }
  const ok = (p === '/owner' || p.startsWith('/owner/') || p.startsWith('/owner?'))
    && !p.startsWith('//') && !p.startsWith('/\\') && !p.includes('://');
  return ok ? p : '/owner';
}
```
- `app/owner/layout.tsx` cannot read the request path directly: read
  `headers().get('x-pathname')` only if middleware sets it, else plain `/owner-login`.
  Do NOT add `middleware.ts` just for this unless deep-link return is required;
  if added, matcher `['/owner/:path*']`, set `x-pathname`, never do auth there
  (layout `requireOwner()` stays the authority — avoids edge/DB session mismatch).
- Thread `next` through: `owner-login/page.tsx` (`searchParams`) →
  `OwnerLoginForm` prop → POST body → route returns `redirect: safeOwnerNext(p.data.next)`.
  Client navigates with `router.replace(redirect)` + `router.refresh()` (replace, so
  Back never returns to the login form; refresh so sidebar counts/session re-render).
- Same `replace` (not `push`) after setup-OTP verify — first-time owner lands on `/owner` once.

## Rules / pitfalls
- Server `redirect()` from `next/navigation` in layouts/pages; JSON `redirect` field only
  from API routes — never `NextResponse.redirect` from fetch-called auth APIs (form handles it).
- Every auth page `export const dynamic='force-dynamic'` (owner-login already) so a cached
  page can't skip the session check or bounce a fresh owner back to the form.
- Cookie must be set before client navigates: `createSession()` in route, then JSON;
  client must not prefetch `/owner` before success (prefetch caches the `/owner-login` bounce).
  Use `<Link prefetch={false}>` for any owner-portal links shown pre-auth; none on public pages.
- No public nav/footer/sitemap/robots links to `/owner-login` (robots already disallows `/owner/`).
- First-time setup, wrong password, OTP pending: stay on `/owner-login`, inline error —
  never redirect to seller forgot-password; owner reset = OTP resend step in same form.
- Test: anon `/owner/users`→login→lands `/owner/users`; seller session same;
  owner `/owner-login`→`/owner`; `?next=https://evil.com` and `?next=/dashboard`→`/owner`;
  owner email on `/login` rejected with owner-login pointer; logout→`/owner-login`, Back stays out.
