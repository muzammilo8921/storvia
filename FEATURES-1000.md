# Storvia Features — 1000 indexed outcomes

## Counting method (disclosed in the UI)

- 25 categories × 40 entries = **1000** indexed outcomes.
- Owner portal shows all **1000 = 800 seller + 200 owner-only**
  (20 seller categories + 5 owner categories, 40 each).
- Seller panel shows its **800** (20 × 40).
- Each entry is **one distinct named index entry** pointing at the
  module page where that outcome lives, counted exactly once.
  **Honest limit:** this counts index entries, not 1000 separately
  verified controls — outcomes on one page share that page's controls,
  and an entry is only as real as its linked page. Do not market it as
  "1000 working features" without per-entry verification. Known dead
  entries found in audit (owner homepage/FAQ/landing/pricing editors,
  help articles, blog views) were replaced with verified blog controls;
  remaining entries still need per-entry verification.
  All 1000 names are distinct; no outcome is recounted in another
  category under the same name.
- The previous catalogue reached 40 per category by multiplying
  10 nouns × 4 verbs (Manage / Edit / View / Search), all landing on
  the same page. That was padding and is removed: entries are now
  40 different outcomes per category (e.g. Products: set price, set
  compare-at price, set SKU, mark featured, import CSV, …).
- Entries in one category often share a module page because that page
  is where those distinct outcomes live; sharing a page does not make
  them the same outcome, and the index never counts a page itself.
  This is an index of outcomes across existing modules, **not** 1000
  separate backends or 1000 integrations.

## Index only

The Feature Center itself has no controls, toggles or settings of its
own — only **search, pin favourites, and Open links**. Every actual
control lives on the linked page (products, orders, customers,
discounts, checkout/payments, themes, marketing, analytics, inventory,
POS/B2B, returns, staff, markets/taxes, domains/SEO, apps/developer,
store settings; owner: stores/users, billing/plans, content/campaigns,
analytics/revenue, platform/security). Each Open link lands on the
module that performs that entry's outcome; seller entries opened from
the owner portal go to the stores list first (pick a store).

Where: Owner portal → Settings → Features (all 1000, tab-wise in the
settings sidebar). Seller panel → Settings → Features (800 store
outcomes). Search + pin favourites in both; pins are saved per panel
in the browser and stale pins from older catalogues are dropped.

This replaces the old "1000 integrations" hub: saved third-party keys
alone did not make features work, so that hub and its API were removed.
Payment methods stay where they belong: owner = Stripe subscription
billing only; sellers add payment methods per country in their own panel.
