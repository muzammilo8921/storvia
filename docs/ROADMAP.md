# Storvia Roadmap

Status: planning document only. Nothing in this file is a release promise,
a date promise, or permission to build the held item in the last section.
Written 26 Dec 2026 from the Adaa / Sebastian / Jan audit themes:
pricing, support, FAQ, themes, payments, courier, COD, returns, profit,
security, performance, mobile, onboarding, import, backup, staff, audit,
WhatsApp, SEO, inventory, checkout, features, and accessibility.

## Rules that do not change between phases

1. **One owned store per account.** See the explicit hold at the end.
   Being invited as staff to someone else's store is not owning a second
   store and stays allowed.
2. **Free first month, then paid.** Growth Rs 1,499/month, Pro
   Rs 3,499/month. No "free forever" copy anywhere. One free month per
   email; deleting and recreating resumes the original trial, it does
   not restart it. A suspended account contacts support; it cannot sign
   up again with the same email.
3. **Everything included on all plans.** If Growth and Pro differ, the
   difference (scale / support) must be real, enforced, and stated in
   one line a seller can verify. No invented limits, no dead toggles.
4. **Honest status labels.** "Live", "keys-saved only", "converted, not
   running", and "index entry" mean different things and must never be
   blurred in UI, FAQ, pricing, or docs. A saved API key is not a working
   integration. A feature-center entry is not a separately verified
   feature (see `FEATURES-1000.md`).
5. **Minimal text, relevant page, settings in Settings.** One row of
   filters/controls, full width, no explanation paragraphs under buttons,
   no duplicates. A rule stated once is a checklist for every page.
6. **Proof before claims.** A phase item is done only when it works
   end-to-end for a real seller on a real phone, not when code exists,
   a screenshot looks right, or a local test passes. Behind-login and
   OTP flows need their own evidence.
7. **No demo store, no fake data presented as real sellers.**

## Current baseline (grounded in the repo, Dec 2026)

- Pricing/FAQ/homepage already state the trial, both prices, and the
  one-store rule consistently (`lib/faq.ts`, `app/page.tsx`,
  `lib/plan-catalogue.ts` as the single price source).
- Store creation enforces one owned store server-side
  (`app/api/stores/route.ts`: existing owned store → 403) and onboarding
  blocks a second store with plain copy (`components/onboarding.tsx`).
  The platform-owner account is exempt for administration; that is not
  a seller multi-store feature and must never be marketed as one.
- Checkout payments: COD and bank transfer live; Safepay / PayFast
  hosted checkout live when the seller connects complete keys (Pakistan);
  Stripe hosted checkout for supported-country sellers (not
  Pakistan-registered businesses). Direct JazzCash / Easypaisa / Raast
  adapters are keys-saved only, not live. Seller payment methods are
  chosen per country by the seller; owner subscription billing is a
  separate flow from seller checkout payments.
- Nine theme presets exist in `lib/themes.ts` (Minimal, Bold, Elegant,
  Fresh, Dark Luxe, Rose, Zero Lifestyle, Market, Studio). Shopify theme
  import converts sections/settings; Liquid does not run.
- Feature Center is an index (search / pin / Open) over existing modules:
  800 seller + 200 owner entries. It has no controls of its own.
- Operations engines for inventory forecast, packaging/delivery promise,
  fulfilment ops, and backup manifest exist as tested pure libraries but
  are **not yet wired** into dashboard/API/settings (`docs/operations-parity.md`).

Known drift to fix in Phase 0: `README.md` still says "6 full themes"
while nine presets exist, and owner-billing provider copy differs
between docs (`README.md` vs `FEATURES-1000.md`). One source of truth
wins; the other text is corrected, not left to contradict.

---

## Phase 0 — Truth and trust freeze

Goal: every public sentence matches what a seller can actually do today.

- **Pricing:** one price source (`lib/plan-catalogue.ts`) feeding
  homepage, billing, and owner assignment. Define the real Growth vs
  Pro difference in one verifiable line each, or say plainly that both
  include everything and differ only in support/scale as enforced.
  Trial end, 7-day grace, and 90-day data retention stated identically
  on homepage, FAQ, terms, and billing.
- **FAQ:** single source (`lib/faq.ts`) for homepage, `/faq`, and
  JSON-LD; duplicate questions impossible; every answer re-checked
  against live behaviour (payments by country, one store, trial resume,
  suspended-account route, Shopify conversion limits). Slice A owns
  FAQ/pricing page edits; this roadmap only records the requirement.
- **Support:** ticket flow with store context, owner reply in-thread,
  and honest response expectations. No promised response time that is
  not staffed. Suspended / trial / payment-confirmation cases have a
  named support path from the exact screen where the seller is stuck.
- **Themes:** rename "Zero Lifestyle" (trademark risk flagged in
  `lib/themes.ts`; keep the `zero` key). Prove Bold vs Zero and Market
  vs Fresh are visibly distinct full-page storefronts, not colour swaps,
  with side-by-side phone evidence. Fix theme-count copy everywhere.
- **Features:** per-entry verification pass over the Feature Center;
  remove or repair any entry whose Open link does not perform the named
  outcome. Never market "1000 working features" without that proof.
- **Copy audit:** remove every multi-store implication listed in the
  flags table below, plus any "free forever", fake-seller, or
  keys-saved-as-live wording.

Exit proof: a seller reading only homepage + FAQ + pricing can predict
trial, price, one-store rule, payment options for their country, and
support route — and each prediction matches the live product.

## Phase 1 — Sell reliably (Pakistan core first)

Goal: a first order can be placed, paid (or COD-confirmed), shipped,
and returned without the seller leaving Storvia or guessing.

- **Checkout:** one clear flow; discount/gift-card, shipping fee and
  free-shipping threshold, market currency, and delivery promise shown
  before confirmation. Storefront never hangs on loading-only or
  not-found for a live store; failure states say what happened and what
  to do next.
- **COD:** seller controls (enable per market, order limits, confirmation
  step), clear COD amount on order, packing slip, and courier handover.
  COD risk signals (repeat refusal / fake-order patterns) surfaced
  plainly, never as silent auto-cancellation.
- **Payments:** finish hosted-checkout proof for Safepay and PayFast
  with real merchant keys (signed, idempotent webhooks only change order
  state); Stripe only where the seller's business country is supported,
  stated before they connect. Direct JazzCash/Easypaisa/Raast stay
  labelled keys-saved until a real transaction settles. Refunds return
  through the original provider where supported, with status visible.
- **Courier:** booking, label/packing slip, tracking link for the
  customer, and delivery status back on the order. Start with manual
  tracking entry + the most-used Pakistan couriers; a courier is
  "integrated" only when booking and status actually round-trip.
- **Returns:** seller policy (window, condition, who pays return
  shipping) shown on storefront; customer request → seller decision →
  refund/exchange, with stock restored correctly. No return state that
  exists only as a label.
- **WhatsApp:** compact, single-purpose cards/actions (order
  confirmation, COD confirmation, tracking share) — never one long
  overloaded card. Seller's own number, customer opt-in respected, no
  bulk spam tooling.
- **Mobile:** storefront, checkout, and seller dashboard verified on a
  real Android phone: tap targets, one-row filters that scroll or wrap
  cleanly, no horizontal overflow, animations smooth and never blocking
  the button.
- **Onboarding:** name → theme → launch in minutes; verify-before-save
  signup (nothing stored before the email code is entered); same code
  valid per email+purpose for ~10 minutes; checklist after launch
  (product, payments/COD, shipping, domain) with each item opening the
  real page. No demo store, no seeded fake orders.

Exit proof: a new seller, on a phone, signs up with a real emailed code,
creates their one store, adds a product, takes a COD order and one
online-payment order, ships with tracking, and processes one return.

## Phase 2 — Operate daily

Goal: the boring weekly work is fast and cannot silently corrupt data.

- **Inventory:** variant-level stock, low-stock alerts, locations and
  transfers where offered, and wiring of the existing forecast engine
  (reorder point, suggested quantity, draft purchase orders) into the
  inventory page. Incoming stock counts toward cover; reserved stock
  reduces available. Sell-through / days-of-cover shown with its basis.
- **Import:** products, customers, and orders via CSV with a dry-run
  preview, per-row errors, and idempotent re-import; Shopify/WooCommerce
  shapes mapped honestly (converted, with a list of what did not come
  across). Import never overwrites silently.
- **Backup:** wire the existing manifest engine: export-all with
  checksums and secrets stripped, verify before restore, dry-run restore
  plan, typed-slug confirmation, transactional import with ID remapping,
  and a reconnect-payments warning. Then scheduled backups and a
  restore drill on a throwaway store. A backup that has never been
  restored is a hope, not a backup.
- **Staff:** invite by email, roles with least privilege (orders,
  products, settings, billing separated), instant revoke, and staff
  access clearly distinguished from ownership everywhere it is listed.
- **Audit:** activity log for store and owner actions (who, what, when)
  covering price/stock changes, refunds, staff changes, plan changes,
  suspension/deletion; owner actions on a seller's store are visible and
  attributable. Cross-store data leaks checked by integrity queries.
- **Profit:** per-order and per-product profit using real inputs only —
  cost price, courier fee, COD fee, payment fee, returns. Where an input
  is unknown, show "unknown", never a faked margin from selling price.
  Daily/weekly profit summary next to revenue, labelled with its basis.
- **SEO:** per-store titles/descriptions, product structured data
  (offers per variant, availability), sitemap and robots per store,
  canonical custom-domain handling, redirects on slug change, and image
  alt text prompts. Private pages stay noindex.

Exit proof: seller imports a catalogue, sells for a week, restores a
backup into a test store, revokes a staff member, and can explain their
profit number line by line.

## Phase 3 — Scale safely

Goal: growth does not break trust, speed, or access.

- **Security:** OTP/password/session hardening reviewed end-to-end;
  secrets encrypted at rest and never returned to the browser; rate
  limiting that works across instances (shared store, not per-process);
  upload verification; domain-claim protection; abuse guards for trial
  (one email / one IP / one store) without punishing shared connections
  silently — a blocked seller always sees the support route. Rotate any
  credential ever shared in chat; owner bootstrap token removed after
  setup. Independent security pass before marketing scale.
- **Performance:** storefront and dashboard budgets (first paint,
  checkout steps, image weight) measured on a mid-range Android phone
  on mobile data; pagination/virtualisation for large catalogues and
  order lists; no page that loads every record to show ten.
- **Accessibility:** keyboard path through storefront and checkout,
  visible focus, labelled controls, contrast in every theme preset
  (including dark ones), reduced-motion respect, and screen-reader names
  for icon buttons. Checked per theme, not once globally.
- **Support at scale:** ticket categories, canned answers linked to the
  real setting, status visibility for platform incidents, and owner
  announcements that reach only the sellers they concern.
- **Payments breadth:** additional seller payment methods per country
  only when each one settles a real transaction; the country list shows
  live vs keys-saved honestly. Owner subscription billing provider
  decision recorded in one place (see Phase 0 drift note).

Exit proof: load and abuse tests pass, an accessibility pass per theme
is recorded, and a security review finds no cross-store or secret leak.

## Phase 4 — Grow sellers

Goal: help existing sellers sell more, without new promises the platform
cannot keep.

- **Profit & analytics depth:** cohorts, funnel, repeat-customer and
  return-rate views tied to decisions (price, courier, COD policy),
  exportable, with definitions shown.
- **SEO & content:** blog/pages that render fast with correct metadata,
  internal linking from products/collections, and search inside the
  store (facets by option, price, availability) once variant data
  supports it.
- **WhatsApp & email growth:** opt-in campaigns, abandoned-cart and
  back-in-stock messages with frequency caps and one-tap opt-out;
  newsletter editor with side preview already sets the pattern.
- **Courier & returns depth:** more couriers with live status sync,
  COD remittance reconciliation, self-serve returns portal, exchanges.
- **Themes depth:** new presets only when each is a distinct full-page
  design with phone proof; theme editor drafts stay in the database per
  store, publishing is explicit, custom sections remain sanitised
  HTML/CSS (no arbitrary code execution).

Exit proof: each growth feature shows a measured seller outcome or is
removed; nothing ships as a counted-but-unused feature.

---

## HOLD — Multi-store (future phase, pending Muzammil's decision)

**Current rule, in force now: each account can own one store.**
Multi-store is **held**. It is not implemented, not partially
implemented, and not to be started, scaffolded, or promised in UI, FAQ,
pricing, onboarding, or sales copy until Muzammil explicitly decides
otherwise.

What stays true while held:

- Server enforcement stays: creating a second owned store is refused.
- Staff invitation to another seller's store stays allowed and is never
  described as owning another store.
- The platform-owner exemption is administration only, never a seller
  feature.
- Trial/abuse rules stay as settled: one store and one free month per
  email (and per IP), trial resumes after delete/recreate, suspended
  accounts contact support.

If Muzammil later approves multi-store, it becomes its own phase and
must decide, before any code: plan/billing per store or per account,
trial rules for additional stores, slug/domain ownership, staff roles
across stores, data isolation and audit, abuse limits, migration for
existing one-store sellers, and updated FAQ/pricing/terms in the same
release. Until that decision, any copy implying multiple owned stores
is a bug (see flags below).

## Multi-store copy flags (found Dec 2026, not edited here)

FAQ and pricing were checked and are correct; per instructions they were
not edited (slice A owns them). Correct statements found:
`lib/faq.ts` ("No. Each account can own one store…"), `app/page.tsx`
("one store and one free month per account"), `app/terms/page.tsx`
("Each account can own one store…"), and `components/onboarding.tsx`
("Each account can own one store. Open your dashboard to manage it.").
Generic audience plurals such as "For growing stores." in pricing are
not a multi-store promise and need no change.

Flagged — copy/UI that implies a seller can own multiple stores now:

| # | Location | Copy | Why it misleads |
|---|---|---|---|
| 1 | `app/dashboard/page.tsx:21-22` | "Your stores" / "Pick a store or create a new one." + unconditional "New store" button | Shown even when the seller already owns their one store; invites a second store that onboarding then refuses. Highest priority. |
| 2 | `app/dashboard/page.tsx:12`, `app/dashboard/loading.tsx:2` | Page title "My stores", "Loading your stores…" | Plural ownership framing for what is one owned store plus possible staff access. |
| 3 | `components/my-stores.tsx` | Search/filter/sort store list, "Stores: N (X yours, Y staff)" stats | The list itself is legitimate (owned + staff access), but the framing reads as a multi-store portfolio; label owned vs staff access first, e.g. "Your store & staff access". |
| 4 | `lib/i18n.ts:58` | `yourStores: 'Your stores'`, `newStore: 'New store'` | Same implication wherever these strings render; fix with #1 so translations stay consistent. |
| 5 | `components/owner-user-actions.tsx:79` | "This deletes the account and all its stores permanently." | Owner-facing, but implies an account normally holds several owned stores; also ambiguous about staff-access stores. Say "its store" and state staff access is removed, not deleted. |
| 6 | `app/api/stores/route.ts` rate limit | "Too many stores created. Try later." | Minor: suggests several creations are normal. Prefer wording tied to attempts, not stores created. |

Suggested direction for the owning slice (not applied here): hide or
disable "New store" once an owned store exists, retitle the page to
reflect one owned store plus staff access, and keep the onboarding
refusal as a backstop rather than the first place a seller learns the
rule.
