# Storvia test plan

Scope: auth, tenant isolation, checkout, payments, themes, support,
pricing and FAQ for the Next.js platform (live:
https://storvia-tawny.vercel.app). This plan is the checklist; it does not
by itself prove any case passes. Record date, build/commit, environment,
tester and evidence (screenshot, request/response, DB row) for every run.

## Rules for every run

- **No demo store.** Never create, seed, link or showcase a demo/test/sample
  store on production. Test tenants live only in a non-production database,
  are named so they cannot be mistaken for sellers, and are deleted after
  the run. Theme starter products are templates inside a seller's own new
  store, only when the seller explicitly opts in at creation (off by
  default); they are never a live demo store and never re-seed on theme
  apply/publish.
- **Two-tenant rule.** Every isolation case uses Store A and Store B with
  different owners, plus: A-admin, A-staff, an expired A invitee, a removed
  A staff member, customer A1/A2 on Store A, customer B1 on Store B, and
  the platform owner. Swap A/B and repeat the negative cases.
- **Negative cases are the point.** For each read/write, also try: no
  session, wrong tenant's slug, right slug + other tenant's record id,
  plain staff where owner/admin is required, expired/suspended staff,
  revoked/expired API key, and a customer session minted at the other
  store. Expected: 401/403/404 with no record fields in the body, and no
  state change in the other tenant (verify in DB, not just status code).
- **Money is server-priced.** Tamper with price, total, discount, gift-card
  balance, shipping and currency in the request body; the server total
  must win. Repeat submissions (double-tap, retry, webhook replay) must
  create exactly one order/charge/refund.
- Do not use real customer data, real cards, or production secrets in
  tests. Payment provider cases run in provider test mode / sandbox keys.

## 1. Auth

- Signup: verify-before-save (nothing persisted before OTP entry), OTP is
  the same code per email+purpose for its 10-minute life, resend inside
  the cooldown does not mint a new code, expired/used code fails, wrong
  purpose code fails, attempt cap burns the code without a lockout
  message, mail failure never claims "code sent".
- Login/logout, forgot/reset password, OTP login: session cookie is
  httpOnly, logout and password reset invalidate old sessions
  (tokenVersion), suspended user cannot log in, unverified email cannot
  log in.
- Owner login (`/owner-login`, `POST /api/auth/owner-login`): only the
  platform-owner account reaches `/owner/*`; a seller session and a
  customer session are both rejected there; email match alone (without
  OWNER role in DB) grants nothing.
- Account lifecycle: one store + one free month per email and per IP;
  deleting and recreating with the same email resumes the original trial
  end date (never resets); a different email on a claimed IP is blocked
  with a contact-support message; suspended store must contact support.
- Rate limits / abuse: OTP, login, signup and checkout guessing are
  throttled per identity and per IP; cross-origin POSTs with a foreign
  Origin are rejected.

## 2. Tenant isolation (seller APIs, staff, customers)

- Store membership gate (`requireStore`): owner, active staff and
  in-date invited staff (activated on first access) pass; everyone else
  gets 403 on every `/api/dashboard/[slug]/**` route and dashboard page.
  Expired invites grant nothing and list nothing: the store must not
  appear in `GET /api/stores` or `GET /api/my-stores` (no name, counts or
  revenue), and suspended/removed staff lose access on the next request.
- Record scoping: for products, collections, orders, customers,
  discounts, gift cards, pages, posts, reviews, staff, subscribers,
  returns/refunds, inventory, themes/drafts, saved sections, redirects,
  API keys and webhooks — PATCH/DELETE/GET with Store B's id under Store
  A's slug returns 404 and changes nothing. Bulk actions, imports,
  exports, CRM segment actions and order actions only ever touch rows
  with the caller's `storeId`; foreign ids in a mixed list are ignored
  or rejected, never acted on.
- Staff permissions (owner > admin > staff): plain staff can fulfil
  (order status/note, courier, POS till, draft content, review reply)
  but cannot: see staff list, gift-card codes, discounts, subscribers,
  abandoned carts or any CSV/full export; create/edit prices, stock,
  variants or publish products/pages/posts; edit customers; manage
  settings, theme, payments, checkout settings, markets, notifications,
  email connection, developer keys/webhooks, domains or billing; send
  campaigns/marketing; refund/return money decisions. Admin can invite
  and manage plain staff only — never create/promote/remove an admin;
  only the owner manages admins; nobody changes their own role/status;
  the store owner cannot be invited as staff.
- Sensitive reads: `GET /api/stores` and my-stores return allowlisted
  DTOs only (no settings/theme/sections blobs, bank details, domain or
  pixel/payment tokens). Developer API v1 keys are bound to one store
  (slug mismatch = 403), scoped (`read:`/`write:`), hashed at rest,
  shown once, revocable/expirable, and responses use DTOs (no gift-card
  code, checkout key, payment ref, customer note/tokenVersion).
- Customer isolation: customer OTP purpose and session cookie are bound
  to one store; a Store A customer session resolves to null on Store B.
  Account orders/addresses/wishlist/downloads/returns show only that
  customer's rows in that store (same email on another store is a
  different customer). Order tracking and guest returns require order
  number + checkout email/phone, scoped to the store, with one generic
  "not found" for wrong number or wrong email. Loyalty history is shown
  only to the signed-in owner of that email. Blocked customers and
  tokenVersion bumps kill live sessions. Delete-account erases/anonymises
  only that store's data for that customer.
- Owner boundary: `/api/owner/**` and `/owner/*` require the platform
  owner; owner aggregates never leak into seller responses. Support
  tickets: a seller sees/replies only to their own tickets, internal
  notes are owner-only, and attaching a store to a ticket requires
  owning it or being active staff on it.
- Uploads/downloads: uploaded product images are public by unguessable
  id; digital-file downloads require a grant for that customer/order in
  that store and respect download limits; path traversal in
  `/api/uploads/[...path]` returns 404.

## 3. Checkout

- Storefront scoping: cart, search, discount, gift-card, shipping-quote,
  reviews, wishlist, recently-viewed, back-in-stock and product-types
  only resolve products/codes belonging to the slug's store; another
  store's product id or discount/gift-card code behaves as not found.
- Sellable gate: suspended store, plan-paused store (trial + grace over,
  unpaid) and seller-closed store (`storeOpen=false`) take no orders and
  give no discount/gift-card/shipping quotes; legacy stores without
  trial dates are not instantly paused.
- Totals: variant pricing, bundle components, discounts (code +
  automatic, caps, per-customer and usage limits, expiry), gift cards,
  loyalty points, shipping zones/rates, tax, COD fee, tip/gift wrap —
  each alone and combined; stock decrements are conditional (two
  simultaneous checkouts for the last unit: one succeeds, stock never
  goes negative); blocked customer cannot check out.
- Idempotency: same checkout key / double submit / retry after failure
  creates one order and one stock decrement; abandoned-cart recovery
  links only recover that store's cart.

## 4. Payments

- Split of responsibility: platform owner connects only Stripe for
  subscription payments from sellers; sellers add their own payment
  methods country-wise (Settings → Payments). A seller's provider keys
  never appear in another store's settings, exports or API responses,
  and plain staff cannot view or change payment settings.
- Seller checkout methods (COD, bank transfer, and each connected
  provider, e.g. Safepay/PayFast/Stripe where keys are configured):
  success, failure, cancel and timeout paths; order payment status only
  moves on a verified provider webhook (signature checked, replay is a
  no-op, wrong-store/wrong-amount webhook is rejected); retry checkout
  reuses the same store-scoped order.
- Refunds/returns: owner/admin only, partial refunds stay partial,
  cumulative refunds never exceed the paid amount, COD refunds become a
  pending payout, provider refunds go through the provider, restock
  happens once, gift-card/discount restoration on cancel happens once.
- Billing/plans: free first month on all plans, then Growth
  Rs 1,499/month or Pro Rs 3,499/month; plan checkout is store-owner
  only, webhook-driven plan changes apply to the right store only,
  grace/paused behaviour matches the FAQ copy, and a paused store is
  read-only for edits while fulfilment/export still work.

## 5. Themes

- The 9 full-page themes each render as a distinct storefront (header,
  hero, sections, product cards, footer) on mobile and desktop; theme
  picker previews match what publish produces. No theme shows another
  store's products, settings or starter products.
- Draft → preview → publish: edits save as drafts (owner/admin only),
  preview links are store-scoped and unguessable, publish is explicit,
  snapshots restore only that store's draft, duplicate/import never
  copies another tenant's theme, custom sections are HTML/CSS only
  (scripts sanitised), and publishing never seeds starter products.
- Starter products: onboarding checkbox is off by default; opting in
  adds that theme's `Starter · …` products to the seller's own store
  only; opting out starts empty. Homepage shows no store showcase and
  no "demo" labelling (dashboard mock is labelled Preview); sitemap and
  any featured-stores surface exclude test/demo/sample, suspended,
  paused, closed and noindex stores with all their products/pages.

## 6. Support

- Seller flow: create ticket (optionally attached to own store), reply,
  close/reopen; another seller cannot read, reply to or guess the
  ticket; rate limits apply. Owner flow: queue, reply, internal note
  (invisible to seller), status/priority changes.
- Content (owned by the support slice — flag, don't silently edit):
  support page copy matches live behaviour for trial length, plan
  prices, response expectations and contact routes; no dead links.

## 7. Pricing

- Homepage pricing, signup/onboarding, Settings → Billing, FAQ and
  support all state the same offer: free first month, everything
  included, no free-forever plan, Growth Rs 1,499/month, Pro
  Rs 3,499/month, one store and one free month per account, deleting
  and recreating does not restart the trial. Prices come from the plan
  catalogue/DB, not hard-coded copies that can drift.
- Growth vs Pro difference is stated identically everywhere it appears;
  if both include everything, no page may imply a feature is gated.

## 8. FAQ

- Every FAQ answer is checked against behaviour, not just copy: one
  store per account (staff on other stores allowed), trial resume rule,
  grace period and data-retention period after the free month, themes,
  payments by country, discounts, staff roles, domains, support route.
  Flag any answer the code does not honour (owner: FAQ slice).
- FAQ page renders without login, links resolve, and structured data
  matches the visible questions.

## Automation already in repo

Run before manual passes (they cover pure helpers, not live tenants):
`node scripts/qa-final-checklist.mjs`, `scripts/check-discounts.mjs`,
`scripts/check-i18n.mjs`, `scripts/check-order-fulfilment.mjs`,
`scripts/check-product-types.mjs`, `scripts/test-csv-migration.mjs`,
`scripts/test-ops-parity.mjs`, `scripts/test-returns.mjs`,
`scripts/test-seo-content.mjs`. A full local build must pass before any
push. Known gap: there is no automated two-tenant integration suite —
sections 2–4 above are manual until one exists; adding it (seeded
non-production DB, A/B tenants, negative cases) is the top test-infra
follow-up.

## Exit criteria

- All section 2 negative cases pass for both A→B and B→A directions.
- No demo/test/sample store is reachable, listed, indexed or showcased
  in production; starter products appear only after explicit opt-in.
- Checkout/payment money cases reconcile: order total = provider amount
  = refund ledger, with no duplicate order/charge on retry or replay.
- Pricing/FAQ/support copy and behaviour agree; open flags are listed
  with an owner, not buried.
