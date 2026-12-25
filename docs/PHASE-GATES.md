# Storvia — Phase Gates

Release gates per roadmap phase. A phase is **not** done because code was
written or a deploy went green. A phase is done only when every gate in it
has evidence (command output, live status, or Muzammil's own verdict) logged
at the bottom of this file.

Standing rules that apply to every phase:

- **No push/deploy without a full local build pass** (`npx tsc --noEmit`
  and `npm run build` both clean on the exact code being shipped).
- **Reported live ≠ passed.** Behind-login and mobile gates close only on
  Muzammil's verdict on his own screen/phone. An agent's screenshot, curl,
  or internal check never substitutes for that verdict.
- **No demo store.** No demo/sample/test store is seeded, showcased on the
  landing page, or presented as a real seller, in any phase.
- **One-store rule.** One account owns one store; one Gmail/IP gets one
  store and one free month. Copy must never promise multiple stores.
- **Free first month, never "free forever".** All features on all plans;
  after the free month the seller must buy (Growth Rs 1,499 / Pro Rs 3,499).
- **No OTP lockout.** Same code per email+purpose for ~10 minutes, resend
  re-sends the same valid code, and there is no "too many attempts" block
  on issuing/verifying codes (a per-code guess cap that silently mints a
  fresh code is fine; a lockout message is not).
- **Payments split.** Owner connects only the provider for subscription
  payments from sellers; sellers add their own payment methods
  country-wise. Copy must never imply the platform is COD-only.

Automated half of these gates:

```bash
node scripts/phase-gate-check.mjs            # live URL status + forbidden-copy grep
node scripts/phase-gate-check.mjs --no-live  # source grep only (offline / pre-push)
node scripts/qa-final-checklist.mjs          # static structure checklist
node scripts/check-slice-d.mjs               # FAQ / storefront-404 / feature-center audit
```

`phase-gate-check.mjs` exits 1 on any FAIL. WARN means "verify by hand" —
a WARN is not a pass until a human converts it with evidence below.

---

## Phase 0 — Local integrity (before any push)

| Gate | How | Pass evidence |
|---|---|---|
| TypeScript clean | `npx tsc --noEmit` | Exit 0, no errors |
| Full build pass | `npm run build` | Exit 0 on the exact tree being shipped |
| Forbidden copy absent | `node scripts/phase-gate-check.mjs --no-live` | No "free forever", no multiple-stores promise, no COD-only claim in `app/`, `components/`, `lib/` (negations like "No free-forever plan" and the per-country "Show COD only in one country" feature are allowlisted) |
| Required copy present | same script | "Free first month" on the landing page; one-store answer in the FAQ |
| No demo store | same script + review | No seeded/showcased demo store; starter products only on explicit signup choice |
| Static checklists | `qa-final-checklist.mjs`, `check-slice-d.mjs` | Exit 0 (WARNs explained) |

Exit rule: all green locally. If the build fails, nothing ships — fix
locally first, never "push and see".

## Phase 1 — Live public surface

| Gate | How | Pass evidence |
|---|---|---|
| Live 200 checks | `node scripts/phase-gate-check.mjs` against `https://storvia-tawny.vercel.app` (or `--base <url>`) | `/`, `/login`, `/signup`, `/owner-login`, `/faq`, `/docs`, `/blog`, `/terms`, `/privacy`, `/support` all return 200 |
| Protected routes stay protected | same script | `/dashboard` and `/owner` redirect an anonymous visitor to login (3xx), never render panel content |
| Unknown store is a real 404 | same script | `/s/<nonexistent-slug>` returns 404 with the not-found page — not a loading-only shell, not a 200 |
| Live copy clean | same script (scans live homepage HTML) | No forbidden copy in what visitors actually receive |
| Mobile public check | Muzammil opens the live landing/login/signup on his phone | His verdict: layout, scroll, buttons usable; nothing cut off or overlapping |

Exit rule: script green **and** Muzammil's phone verdict on the public
pages. A deploy that returns 200 but looks broken on his phone has not
passed Phase 1.

## Phase 2 — Auth & OTP (real inbox)

| Gate | How | Pass evidence |
|---|---|---|
| OTP inbox test | Sign up / log in with a real Gmail on the live site | Code actually arrives in the inbox (check spam too); "code sent" toast alone is not evidence |
| Same-code resend | Request the code again within ~10 minutes | The same code is re-sent and still works; a different code each time is a FAIL |
| No OTP lockout | Enter wrong codes / request codes repeatedly | No "too many attempts" lockout message; after the per-code guess cap a fresh code can be requested and works |
| Verify-before-save | Start signup, abandon before entering the code | No account/store/trial is created or consumed until the code is verified |
| Owner login separate | `/owner-login` with the owner Gmail; normal signup with any email | Owner lands straight in the owner dashboard; normal signup never grants owner; non-owner email cannot use owner login |
| Deleted email can re-register | Delete a test account (owner side), sign up again with the same email | Re-registration works; the free month does **not** reset (trial days resume, one trial per email) |

Exit rule: a real code received and used on the live site, by a human,
logged below with date and which mailbox type (inbox vs spam).

## Phase 3 — Seller core (behind login)

| Gate | How | Pass evidence |
|---|---|---|
| Behind-login verdict by Muzammil | Muzammil logs in as a seller and walks dashboard, products, orders, theme, settings | His explicit verdict per area; agent checks do not close this gate |
| One-store rule enforced | Logged-in seller tries to create a second store (UI and direct API call) | Blocked both ways with a clear one-store message; staff invite to another store still works |
| Tenant isolation test | Two seller accounts A and B; A tries to read/edit B's products, orders, customers, settings via UI and by guessing IDs/slugs in URLs/API | Every cross-tenant attempt is denied (403/404); B's data never appears in A's panel, exports, or storefront |
| Settings architecture | Open Settings in seller panel | Left-tab pages, each feature on its relevant page, minimal text, one-row filters/controls, no duplicates |
| Themes are full-page | Apply each theme, open the storefront | Each theme renders as a complete, distinct storefront (not boxed, not colour-only) |
| Mobile seller check | Muzammil uses the dashboard on his phone | His verdict: scroll works, sidebar/nav usable, nothing stuck or cut off |

Exit rule: Muzammil's behind-login verdict **and** a logged A/B tenant
isolation run. Either one missing = Phase 3 open.

## Phase 4 — Storefront & checkout money test

| Gate | How | Pass evidence |
|---|---|---|
| Storefront renders real data | Open `/s/<real-slug>`, shop, product, cart | Real products/prices render server-side; no loading-only page; invalid slug/product 404s |
| Checkout money test (offline methods) | Place a real small order with COD and with bank transfer | Order saved once, appears in seller dashboard with correct items/total, confirmation shown to buyer, stock decremented |
| Checkout money test (hosted provider) | With a seller's connected provider keys (Safepay/PayFast/Stripe as country allows), pay a real small amount | Payment completes on the provider's hosted page; order marked paid **only** from the signed webhook; replaying the webhook does not double-apply (idempotent) |
| Discount/gift-card math | Order with a discount code and/or gift card | Totals, remaining gift-card balance, and dashboard figures agree to the rupee/cent |
| Storefront tenant isolation | Buyer session/cart on store A, then visit store B | Carts, customer accounts, and orders never leak across stores |
| Mobile storefront check | Muzammil buys (or walks to payment) on his phone | His verdict on the full buyer path |

Exit rule: real money (or real COD order) moved end-to-end and reconciled
in the dashboard. A checkout that "should work" without a placed order has
not passed Phase 4. Provider keys are the seller's own; never test with
anyone else's credentials.

## Phase 5 — Owner portal & billing

| Gate | How | Pass evidence |
|---|---|---|
| Owner-only surface | Seller account tries `/owner` and owner APIs | Denied; owner sees platform options only (users/stores/plans/system), no seller furniture |
| Plan purchase | Seller buys Growth/Pro after (or during) the free month via Settings → Billing | Single billing route; plan activates from the signed webhook/manual confirmation; receipt/confirmation shown |
| Trial lifecycle | Free month ends without payment | Store pauses with a clear buy/renew path; trial days resume rather than reset on delete-recreate; one trial per email/IP enforced |
| Suspended store | Owner suspends a store; seller logs in | Seller is told to contact support/owner; storefront unavailable; unsuspend restores everything |
| Owner mobile check | Muzammil opens the owner portal on his phone | His verdict |

Exit rule: a real plan purchase (or owner-confirmed manual payment)
reconciled in the owner portal, plus the suspend/pause behaviours seen
live by Muzammil.

## Phase 6 — Public launch / parity

| Gate | How | Pass evidence |
|---|---|---|
| All earlier phases re-run | Phases 0–5 on the launch candidate, same week | Fresh evidence rows below; stale evidence does not count |
| Feature honesty | Feature center / parity list spot-check: open entries at random | Each opens a real working module; counts are real, no padding, no dead toggles |
| Copy audit | `phase-gate-check.mjs` + read landing/FAQ/pricing as a stranger | Free-first-month, one-store, payments, and plan prices say the same thing everywhere |
| No demo store at launch | Landing page, sitemap, featured stores | Only real sellers shown; test stores excluded everywhere |
| Full mobile pass | Muzammil: landing → signup → dashboard → storefront → checkout on his phone | His launch verdict |
| Audit evidence shared | Send jan (or any auditor) the gate log + live URLs | Auditor can reproduce every PASS from the evidence, including behind-login items they cannot see themselves |

Exit rule: every gate above PASS with current evidence and Muzammil's
launch verdict. Anything WARN/unverified is listed openly as a known gap —
never silently counted as done.

---

## Evidence log

Append one row per gate run. Keep it honest: FAIL and WARN rows stay.

| Date (PKT) | Phase | Gate | Result | Evidence (command / URL / who saw it) |
|---|---|---|---|---|
| _example_ | 1 | Live 200 checks | PASS | `phase-gate-check.mjs` exit 0 against live URL |
| _example_ | 3 | Behind-login verdict | WARN | Awaiting Muzammil's phone verdict |
