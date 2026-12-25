# Operations parity engines (Dec 25, 2026)

Four pure, dependency-free engines + display components closing the
computation half of parity rows that were `missing`. They are **partial**,
not integrated: no dashboard/API/settings page mounts them yet (that wiring
belongs to those scopes). All features free on all plans; nothing here
gates by plan, reads the DB, or seeds demo data.

Tests: `node scripts/test-ops-parity.mjs` — 42 checks, all passing at
delivery. Strict `tsc --noEmit` clean on all five files. No build run.

## 1. Inventory forecast — `lib/inventory-forecast.ts`
Parity §02 F6 (reorder suggestions → draft PO), F7 (reorder point +
suggested qty), G8 (sell-through/days-of-cover), §14 E8 (sell-through,
days remaining, ABC).

- `forecastCatalogue(inputs)` — per SKU: EWMA+mean daily rate (or
  units/period), sigma (daily series, else Poisson √rate), sell-through %,
  days-of-cover, safety stock `z(serviceLevel)·σ·√leadTime`, reorder point,
  target stock (lead + review period), suggested order qty rounded to
  pack size / MOQ, status (`out_of_stock · reorder_now · watch · healthy ·
  overstock · dead_stock · no_demand`), stockout-in-days, value at cost
  (labelled when falling back to price), annualised turnover.
- ABC by revenue share (80/95, crossing SKU stays in the higher class);
  XYZ by demand coefficient of variation (needs ≥7 daily points, else null).
- `reorderList(rows)` urgency-sorted; `draftPurchaseOrders(rows)` groups by
  supplier with estimated cost only when unit cost is known (never faked
  from price); `forecastSummary(rows)` KPIs incl. dead-stock value.
- Incoming stock counts toward cover, reserved stock reduces available —
  so an open PO never triggers a double order.
- Wiring (inventory/dashboard scope): join variants with 30d units sold +
  incoming PO qty, render `<ReorderInsights rows={…} />`
  (`components/ops-insights.tsx`), "Create draft PO" from
  `draftPurchaseOrders`. Still missing: supplier/PO models (§02 F1–F5),
  per-location levels.

## 2. Packaging & delivery promise — `lib/packaging.ts`
Parity §04 #44 (saved packages), §10 (rates by weight/dimensions).

- `packOrder(items, boxes)` — real 3D cartonization: largest-first,
  extreme-point placements, all 6 rotations, backtracking within a node
  budget (greedy alone strands units), best-filled box per parcel,
  max-weight splitting, unpackable items reported with reasons (missing
  dimensions / fits no package / no packages saved), never dropped.
- Per parcel: placements (x/y/z + oriented dims), actual vs dimensional
  vs billable weight (divisor 5000 default, configurable), volume use %.
- `validatePackages`, `STARTER_PACKAGES` (editable defaults, not forced),
  `dimensionalWeightKg` / `billableWeightKg` / `fitsInBox`.
- `deliveryPromise(...)` — ship date + earliest/latest delivery from
  cutoff hour, processing days, transit range, holidays, configurable
  weekend (default Sunday-only, matching most PK couriers).
- Wiring (settings/shipping scope): persist `packages[]` in store settings
  via `validatePackages`, product weight/dimensions fields, quote rates on
  `totalBillableWeightKg`, show `deliveryPromise().label` at checkout.
  Still missing: those persisted fields + label purchase.

## 3. Fulfilment ops — `lib/fulfilment-ops.ts`
Parity §04 #34 (batch pick list), #38 (packing slip), #29 (picking queue).

- `buildPickList(orders)` — merges same SKU/variant across orders, sorted
  by bin location for one shelf walk, zone subtotals, per-order refs,
  missing-SKU flags, zero-quantity lines in `exceptions` (not dropped).
- `packingSlip(order, {hidePrices})` — prices hidden by default
  (gift-safe), COD amount shown, structured data for a print view.
- `slaStatus` / `dispatchQueue` / `slaSummary` — dispatch SLA
  (breached → express → oldest), done orders excluded, breach rate.
- Wiring (orders/dashboard scope): bulk-select orders → `<PickListView />`
  + print route rendering `packingSlip`; queue page from `dispatchQueue`.
  Still missing: bin-location field on variants, print routes, bulk actions.

## 4. Backup manifest — `lib/backup-manifest.ts`
Parity §23 F1 (manifest/checksum/version), F7 (integrity/verify),
F8 (partial restore planning).

- `buildBackup(data, meta)` — `kind:"storvia-backup", version:2`,
  exportedAt, per-collection counts + SHA-256 checksums, overall checksum,
  secret-looking keys (token/secret/password/api-key/…) stripped and
  reported. Canonical JSON (sorted keys) so checksums are portable.
- Pure-JS SHA-256 (FIPS 180-4, known-vector tested) — same code verifies
  in browser, API route or script; no Node/WebCrypto dependency.
- `verifyBackup(file)` — kind/version/count/checksum mismatches, missing
  collections, and secret fields present are hard errors.
- `diffBackups(a, b)`, `restorePlan(file, {only, excludeOrdersAndCustomers})`
  — dependency-ordered dry-run steps (collections → products → … → orders
  → gift cards), clone-store exclusion, reconnect-payments warning.
  Execution is deliberately not here: the authorised owner-only server
  route owns auth, transactions and ID remapping.
- Wiring (API/settings scope): export-all emits `buildBackup(...)`;
  restore route = verify → preview `restorePlan` → typed-slug confirm →
  transactional import; `<BackupStatus />` shows verification state.
  Still missing: that route, scheduled backups (F3), snapshots/undo (F4),
  encryption option (F7 remainder).

## Components — `components/ops-insights.tsx`
Server-safe (no hooks), minimal text: `ReorderInsights`, `PickListView`,
`BackupStatus`. Each renders only the data it is given.
