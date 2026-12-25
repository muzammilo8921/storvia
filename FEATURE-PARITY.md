# Storvia Feature Parity — Shopify + WooCommerce (Dec 24)

Status key: integrated / partial / missing / spec-only. All features free on all plans; free first month.

## QA audit (Dec 24) — read this first

- 24 sections, ~1,760 feature rows. Canonical-status rows: **integrated 237 · partial 503 · missing 783 · spec-only 124**; ~110 further rows use non-canonical labels (`missing (spec-only)`, `**broken** (spec-only)`, `partial→broken`, `partial — bug risk`, …) — treat those as partial/missing as labelled, and normalise labels before counting progress. Rows overlap between sections (e.g. variant identity in 01+02, tags in 01+03+06), so totals overstate distinct features.
- **Integrated means code present, not live/phone-verified.** Real-mail OTP delivery and the owner's phone verdicts (dropdowns, logo) remain unconfirmed; nothing here proves the live site.
- Biggest honest gaps (P0 clusters): option/attribute + multi-image media models; many-to-many collections/smart collections; fulfilment objects, partial fulfilment, labels/packing slips, tracking per shipment; partial/cumulative refunds + returns lifecycle + provider refunds; customer segments/tags/consent/address book; online payments: Safepay/PayFast hosted checkout code-live 2026-12-24 (needs merchant keys + webhook setup per seller/owner; direct JazzCash/Easypaisa/Raast adapters still keys-only); subscriptions/digital/POS/B2B (mostly spec-only/missing); notifications/translations; backups/restore, 2FA/passkeys, Web-Vitals/error monitoring, image resizing.
- Dead-route check (static, 86 pages / 88 API routes): no dead in-app links, no `href="#"`, no empty `onClick`. One real dead path: bare `/shop` (no such route) is taught by the AI theme prompt (`lib/custom-theme.ts:50,73`) and passes `safeSectionLink`/`safeHref` unchanged → hero/custom buttons linking `/shop` 404. Fix prompt + rewrite `/shop`→`/s/<slug>/shop` in the link sanitisers (docs example fixed Dec 24). "Live checkout coming soon" (`lib/markets.ts:297`, markets-payments settings) is an honest disabled state, not a dead button.

## Ops engines addendum (Dec 25) — tested, not yet mounted

New pure engines + server-safe components + 42 passing checks
(`node scripts/test-ops-parity.mjs`), strict tsc clean, **no build/push and
no dashboard/API/settings wiring yet** — so every row below is **partial**,
none is integrated. Full detail + exact wiring points: `docs/operations-parity.md`.

| Row | Was | Now | Shipped | Still missing |
|---|---|---|---|---|
| §02 F6 reorder suggestions → draft PO | missing | partial | `lib/inventory-forecast.ts` `reorderList`/`draftPurchaseOrders` (supplier-grouped, cost only when known) | Supplier/PO models, create-PO UI |
| §02 F7 reorder point + suggested qty | partial | partial | Safety stock `z·σ·√lead`, reorder point, pack/MOQ-rounded qty, incoming/reserved aware | Persisted per-variant/location fields, inventory-page mount |
| §02 G8 / §14 E8 sell-through, days-of-cover, ABC | partial / missing | partial | Sell-through %, days-of-cover, ABC (80/95) + XYZ, dead/overstock, turnover, `<ReorderInsights/>` | Join with live sales in inventory/analytics page |
| §04 #34 pick list | missing | partial | `lib/fulfilment-ops.ts` `buildPickList` (SKU merge, bin-sorted walk, zones, exceptions) + `<PickListView/>`, packing-slip data (#38), dispatch SLA queue (#29) | Bulk select, print routes, bin-location field |
| §04 #44 packages | missing | partial | `lib/packaging.ts` saved-box validation/starters, 3D cartonization (rotations + backtracking), dimensional/billable weight, delivery-date promise | Persisted packages + product dims/weight, checkout quote wiring |
| §23 F1/F7 backup manifest + integrity | partial / missing | partial | `lib/backup-manifest.ts` v2 manifest, counts, per-collection + overall SHA-256, secret stripping/rejection, verify, diff, partial-restore dry-run plan, `<BackupStatus/>` | Export-all emitting it, owner-only restore route (F2), scheduled backup (F3), encryption |

Canonical counts above predate this addendum: roughly 5 rows move
missing→partial; integrated count is unchanged until the owning scopes
mount these engines and a seller can use them end-to-end.

# 01 — Products, Variants & Media parity (Shopify + WooCommerce vs Storvia)

Date: 2026-12-24. Area owner: parity24/01. Audit only — no code edited.
Rules applied throughout: **every feature free on all plans; free period = 1 month, then seller must buy a plan** (no feature gates, no product/variant/media caps by plan — only abuse/storage quotas, identical for all plans); **no demo store / no seeded demo products**; minimal text UI, settings in Settings, everything server-enforced.

## Verdict in one paragraph

Storvia has a working *simple* product: title, plain description, one price/compare-at, one image, stock, SKU, active/draft, featured, one collection, and flat free-text variants (`Title | Price | Stock | SKU`, max 50) that checkout/inventory honour. That is roughly the 2015 core of both platforms. The two structural gaps that block almost everything else are: **(1) no option/attribute model** — a variant is one opaque title string, so there are no Size/Colour axes, swatches, per-option filtering, default variant, or generated combinations; and **(2) no media model** — `Product.image` is a single string, so there is no gallery, variant image, alt text, video, 3D, reorder, or media library. Fix those two models first (Phase A/B below); most remaining rows are then small fields. CSV import/export exists but drops variants and extra images on Shopify files — a silent data-loss migration path that must be fixed before sellers are invited to migrate.

## Sources (web research, Dec 2026)

- Shopify variant limits: 2,048 variants/product (all plans since 15 Oct 2025), 3 options, 250 media/product, 1 media per variant; Combined Listings (Plus) 60 products/+3 options — https://www.shopopsy.com/blog/shopify-variant-limit , https://carryup.in/blog/shopify-2048-variants-vs-combined-listings , https://heycarson.com/blog/ultimate-guide-to-the-shopify-variant-limit/
- Shopify product model/media types (image, hosted video, external YouTube/Vimeo, 3D GLB/USDZ + AR), alt text, preview image, drag reorder, featured media first — https://www.adsx.com/blog/shopify-product-data-model-reference , https://tutorialscenter.com/shopify-themes/product-media , http://whoooop.co.uk/blog/shopify-product-video-liquid
- Shopify status/publishing: Active/Draft/Archived/Unlisted, per-channel + scheduled publishing, bulk editor, duplicate-as-draft — https://help.shopify.com/en/manual/products/product-status , https://covada.ai/guides/add-products-to-shopify
- Shopify variant fields (CSV/bulk): SKU, up to 20 barcodes, cost per item, charge tax, inventory tracker, continue-selling, weight grams/unit, requires shipping, unit price, packed dimensions, HS/customs, SEO title/description, vendor/type/tags/category, gift-card flag, image position/alt, variant image — https://catalogrinse.com/guides/shopify-product-csv-columns , https://help.shopify.com/en/manual/inventory-and-locations/adjusting-inventory/bulk-editing-inventory
- WooCommerce variable products: global vs custom attributes, "used for variations" + "visible on product page", generate-all combinations, default variation, per-variation price/sale+schedule/SKU/GTIN/MPN/stock/backorder/low-stock threshold/weight/dimensions/shipping class/image + (11.1+) variation gallery, downloadable variations, bulk-edit variations — https://woocommerce.com/document/variable-product/ , https://www.wplegible.com/guides/how-to-add-variable-products-in-woocommerce/
- WooCommerce product types/fields: simple/grouped/external-affiliate/variable, virtual+downloadable (files, limit, expiry), upsells/cross-sells, categories/tags/brands, catalog visibility (visible/catalog/search/hidden), featured, sale schedule, purchase note, menu order, reviews toggle, attributes/archives/filtering, CSV import/export incl. variations, bulk edit — https://developer.woocommerce.com/docs/apis/rest-api/v3/products , https://wpvibes.com/blog/adding-products-in-woocommerce-quick-start-guide/ , https://www.importcsv.com/blog/woocommerce-csv-importer
- Jan specs audited: `~/workspace/side-chats/1da6e9fb-7bef-4758-a43b-fc42d71e507b/shared/` — `uploads-object-storage.md`, `digital-bundles-fraud.md`, `refunds-import.md`, `cod-inventory-email.md`, `settings-search-discounts.md`, `STORVIA-COMBINED-BATCH.md`. No jan spec covers options/attributes, gallery/media, swatches, or variant fields — those are **missing**, not spec-only.

## Current Storvia model (evidence)

```prisma
// prisma/schema.prisma:90-134
model Collection { id, storeId, title, slug, description, image, products Product[] }
model Product { id, storeId, collectionId?, title, slug, description, price Float,
  compareAt Float?, image String, stock Int, sku, status, featured, variants, reviews }
model Variant { id, productId, title, price Float, stock Int, sku }
// prisma/schema.prisma:485  UploadedImage { id, storeId, mime, ext, size, data Bytes }
```

- Editor: `components/products-crud.tsx` (search/filter/sort, duplicate-as-draft, status toggle, dirty-guard) + `lib/products.ts` (validation, `LOW_STOCK=5`, stats) + variants as a textarea, one per line.
- Variants: `lib/variants.ts` `MAX_VARIANTS=50`, dedupe by title, price/stock fallback, `pickDefaultVariant` = first in stock; PATCH **deleteMany + createMany** all variants on every save (`app/api/dashboard/[slug]/[resource]/[id]/route.ts`) — variant IDs churn, so carts/wishlists/order history referencing `variantId` break and order restock matches by *title* (same file, `moveOrderStock`).
- Media: `components/product-image-field.tsx` single upload-or-URL; `lib/product-images.ts` magic-byte sniff, SVG rejected, 5 MB, PNG/JPG/WebP/GIF/AVIF; `lib/uploads.ts` Vercel Blob if token else Postgres bytes, quota 500 files / 200 MB per store; `components/product-gallery.tsx` is a single image with hover-zoom + lightbox (no thumbnails); `components/safe-image.tsx` lazy + placeholder fallback, plain `<img>` (no responsive srcset/optimizer).
- Storefront: `app/s/[storeSlug]/product/[id]/page.tsx` (price range, compare-at, related = same collection then newest, JSON-LD, OG image = the one image, back-in-stock, sticky bar, wishlist, share); picker in `components/storefront.tsx:46-56` = flat buttons, sold-out disabled, no swatches/option groups, cart line image = product image always.
- CSV: `lib/product-csv.ts` 10 columns, 500 rows/1 MB, preview→confirm (`components/product-import.tsx`, `app/api/dashboard/[slug]/import-products/route.ts`), Shopify header aliasing — but Shopify variant/image rows after the first per handle are **skipped** (`seenHandles`), HTML description is stripped to text, no collection/tags/vendor/variant import; export (`[resource]/route.ts:53-54`) emits the same 10 columns, no variants/media. Round-trip is lossy.
- Plan gating: none found for products — `plan-usage` returns `limit:0, canAdd:true`; only `assertStoreWritable` (trial/paid state) blocks writes. This already matches the "all free, 1 month" rule; keep it that way (stale comment in `products-crud.tsx:7` claims plan-limit enforcement — delete when touched).
- Money is `Float` on Product/Variant (price, compareAt) — parity work below should not add more Float money; new money fields use integer minor units and a later migration converts price/compareAt (coordinate with billing/checkout areas, do not fork).

Status key: **integrated** = seller can use it end-to-end today · **partial** = exists but materially incomplete/lossy · **missing** = no code, no spec · **spec-only** = jan spec exists, not shipped.
Priority: **P0** blocks selling/migration/trust · **P1** expected parity, sellers ask first · **P2** completeness · **P3** niche/Plus-tier, do last (still free for all plans when built).

## Exhaustive feature table

### A. Product core & organisation

| # | Feature (S=Shopify, W=Woo) | Status | Evidence in Storvia | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| A1 | Title, slug/handle, auto-dedupe (S/W) | integrated | `schema.prisma:102-126`; slugify+dedupe in `[resource]/route.ts` POST products; PATCH re-slugs on title change | — | Keep. Add redirect row on slug change (see A4). |
| A2 | Rich-text/HTML description (S/W) | partial | Plain `<textarea>` `products-crud.tsx:174`; rendered as text `product/[id]/page.tsx`; CSV strips HTML `product-csv.ts` | P1 | Store sanitized HTML (`lib/sanitize.ts` already exists): `descriptionHtml` column, keep plain `description` derived for search/SEO; simple bold/list/link toolbar, no editor dependency; render sanitized. |
| A3 | Short description / excerpt (W) | missing | No field in schema/form | P2 | `shortDescription String @default("")`; show under title + product card; CSV column. |
| A4 | Editable handle + 301 redirect on change (S/W) | partial | Slug auto-derived only; title edit silently changes URL, old links 404; product URL uses **id** not slug (`/product/[id]`) | P1 | Route by slug (`/product/[slug]`, id fallback), editable slug field with uniqueness check, `ProductRedirect{storeId,fromSlug,productId}` checked on 404. |
| A5 | Status Active/Draft (S/W) | integrated | `status` enum active/draft in API + form; storefront filters `status:'active'` | — | Keep. |
| A6 | Archived status (S) / private+pending (W) | partial | CSV maps Shopify `archived→draft` (`product-csv.ts`); no archive in UI/API | P1 | Add `archived` to status enum everywhere (form, filters, PATCH allowlist, CSV); archived hidden from storefront + default list, unarchive→draft. Skip W pending/private (staff-draft flow covers it). |
| A7 | Unlisted / catalog visibility: visible, catalog-only, search-only, hidden (S Unlisted, W catalog_visibility) | missing | No visibility field; draft is only hide | P2 | `visibility String @default("visible")` enum `visible\|unlisted\|hidden`; unlisted = direct URL buyable, excluded from shop/search/collections/sitemap + `noindex`; enforce in every storefront query via one helper in `lib/products.ts`. |
| A8 | Scheduled publish (S) / scheduled sale price (W) | missing | No dates on Product | P2 | `publishAt DateTime?` + cron/ lazy check `status=active AND (publishAt IS NULL OR publishAt<=now)` in storefront helper; sale schedule is B6. |
| A9 | Per-channel/market publishing (S) | partial | Markets exist for checkout/currency, not per-product availability | P3 | `ProductMarket{productId,country,available}` only when markets area needs it; default available everywhere. Do not build channels abstraction. |
| A10 | Featured product (W; S via collection) | integrated | `featured Boolean`, form checkbox, stats/filter | — | Keep. |
| A11 | Collections/categories, many-to-many (S collections, W categories hierarchical) | partial | Single `collectionId` FK; `lib/collections.ts` notes single-valued; assignment diff moves product between collections | P0 | Join table `ProductCollection{productId,collectionId,position}`; migrate existing FK into it, keep FK read-compat one release; editor multi-select; storefront related/filters use join. Hierarchy: `Collection.parentId?` (P2, same migration). |
| A12 | Smart/automated collections by rule (S: tag/type/vendor/price/stock…) | missing | Collections are manual only | P2 | `Collection.rules String` JSON `[{field,op,value}]` + `matchAll`; evaluate in query helper (tag/type/vendor/price/stock/featured); editor: 3 rule rows max, minimal. Depends A13–A15. |
| A13 | Tags (S/W) | missing | No product tags (only blog `PlatformPost.tags`); jan CSV spec lists tags, not shipped | P1 | `tags String @default("")` comma list (matches codebase style) + normalize/dedupe helper; editor chip input; shop filter + search + smart collections + CSV column. |
| A14 | Product type (S) / attribute-as-spec (W) | missing | No field | P1 | `productType String @default("")` free text with datalist of store's existing types; filter + CSV. |
| A15 | CSV import (create/update by email, consent, tags, error report) | integrated | Storvia/Shopify/Woo (billing_*/user_email), preview + duplicate policy, per-row errors; consent columns warned (no field) | — | Consent field + suppression sync. |
| A16 | Standard taxonomy category (S) for tax/channels | missing | Store-level `category` only | P3 | `category String @default("")` free text now; map to a fixed list only if a channel/tax integration demands it. |
| A17 | SEO title/description per product (S/W via SEO plugin) | partial | Auto from title/description in `generateMetadata`; store-level SEO exists (`lib/store-settings.ts`) | P1 | `seoTitle, seoDescription` columns; editor 2 fields with char counts; metadata falls back to current auto values; CSV columns. |
| A18 | Search-engine listing preview (S) | missing | — | P3 | Render title/URL/description preview from A17 values in editor; pure UI. |
| A19 | Template suffix per product (S/W) | missing | One product template | P3 | Skip until theme editor supports product templates; then `template String`. |
| A20 | Duplicate product incl. variants/media, copy as draft (S/W) | partial | `products-crud.tsx:100-106` duplicates via form payload (variants text round-trips, single image copied by URL); no choice of what to copy | P2 | Server `POST .../products/[id]/duplicate` copying product+variants+media rows in one transaction, title `Copy of …`, status draft, new slug; UI one button (no options dialog — minimal). |
| A21 | Delete + bulk delete/archive/status/featured/collection/tags (S/W bulk actions) | partial | Single delete/toggle only; no row selection in `products-crud.tsx` | P1 | Checkbox column + bulk bar; `POST .../products/bulk {ids, action, value}` store-scoped, owner/admin, audit log; actions: activate/draft/archive/delete/featured/collection/tags. |
| A22 | Bulk editor grid: edit price/compare/stock/SKU/status/tags across products+variants (S/W) | missing | One-by-one form only; inventory page adjusts stock only | P1 | Spreadsheet table reusing bulk endpoint with per-row patch list (cap 200 rows); variant rows expandable. No new dependency. |
| A23 | Product list search/filter/sort + saved views (S/W) | partial | Search title/SKU/slug/collection, status/collection/stock filters, 6 sorts (`lib/products.ts:filterProducts`) — client-side over ≤1000 rows | P2 | Server-side query params on GET products (q/status/collection/tag/type/vendor/stock/sort/page); add tag/type/vendor filters after A13–A15; saved views skip. |
| A24 | Manual sort order / menu order (W; S collection sort) | missing | Sorts are date/price/stock/title only | P2 | `position Int @default(0)` on Product + drag or number in collection view; shop default sort = position. |
| A25 | Purchase note (W) / post-purchase note | missing | Order note exists, product note doesn't | P3 | `purchaseNote String`; append to order confirmation email + thank-you. |
| A26 | Reviews on/off per product (W) | integrated | `Product.reviewsEnabled` + product-editor checkbox, checked with app toggle on product page + reviews API | — | Done Dec 24 depth round (below). |
| A27 | Related products: manual upsells (product page) + cross-sells (cart) (W; S recommendations) | partial | Auto related only (same collection→newest) in product page; no manual picks, no cart cross-sell | P1 | `upsellIds, crossSellIds String` JSON id lists (cap 8, validate same-store active); editor product picker; product page uses upsells else auto; cart shows cross-sells of cart items. |
| A28 | Grouped product (W) / bundle (S Bundles app) | spec-only | Jan `digital-bundles-fraud.md` bundle spec; no code | P2 | Per jan spec: `Product.kind` (see D1) `bundle`, `BundleItem{productId,componentVariantId,qty}`; price fixed or sum−%; stock = min component; checkout decrements components in transaction, order lines record components. |
| A29 | External/affiliate product + button text (W) | missing | — | P3 | `kind='external'`, `externalUrl`, `externalButtonText`; buy button links out (rel nofollow sponsored), excluded from cart/checkout/search price filters. |
| A30 | Gift-card product (S) | partial | Gift cards exist as codes (`GiftCard` model, dashboard) but not as a buyable product | P2 | `kind='giftcard'` + denomination variants; checkout issues `GiftCard` code per line, emails it; no shipping/stock. Reuse `lib/gift-cards.ts`. |
| A31 | Metafields / custom fields, typed, on product+variant (S; W meta_data) | missing | No custom-field store | P2 | One table `Metafield{storeId,ownerType:product\|variant,ownerId,key,value}` text values, cap 20/product, editor key-value rows, storefront spec table + CSV `metafield.<key>` columns. Typed/validated definitions = P3. |
| A32 | Specs/attributes table on product page (W visible attributes) | missing | Description text only | P1 | Falls out of B1 options with `visible` flag + A31; render "Details" table (option values, weight, dimensions, vendor, type). |

### B. Variants & options

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| B1 | Dedicated collection URL `/collections/<slug>` (Shopify) / category archive (Woo), shareable + indexable | integrated | — | `app/s/[storeSlug]/collections/[collectionSlug]/page.tsx` (404 unknown slug, SEO/noindex, canonical); legacy `/shop?collection=` 308-redirects preserving filters; menus/categories/featured/search/sitemaps link canonical URL |
| B2 | Collections index page (all collections grid) | integrated | — | `app/s/[storeSlug]/collections/page.tsx`: cover (collection or first product image), description, live count, ItemList JSON-LD; noindex collections excluded |
| B3 | Variant cap 2,048 (S) / no hard cap (W) | partial | `MAX_VARIANTS=50` in `lib/variants.ts` + `lib/products.ts` | P1 | Raise to 500 (payload/perf sane for COD stores; state cap honestly, not 2,048) once grid is paginated/virtualized-lite (render 100 rows + "show more"); server cap same constant. No plan difference. |
| B4 | Global/reusable attributes across products (W) + archives/filtering | missing | Options don't exist yet | P2 | `StoreOption{id,storeId,name,values}` templates; product option can copy from template; shop filters by option name/value from B1 JSON (index via generated column or app-side for ≤1000 products — measure first). |
| B5 | Breadcrumbs (Home / Collection / Product) | integrated | — | `components/breadcrumbs.tsx` visible trail + BreadcrumbList JSON-LD on shop, collections index/detail, product (Home/Collections/Collection/Product); search shows trail (no JSON-LD, noindex page) |
| B6 | Sale price + schedule per variant/product (W; S via compare-at) | missing | Compare-at is permanent | P2 | `saleStartsAt, saleEndsAt DateTime?` on Variant; effective price helper used by cart/checkout (server recomputes — never trust client); editor date fields optional. |
| B7 | Per-variant SKU, unique per store (S/W) | partial | SKU stored, no uniqueness, no auto-generate; CSV match-by-SKU can collide | P1 | Validate uniqueness in API (product+variant SKUs, case-insensitive, store scope) with plain error; optional auto-SKU button `TITLE-OPTIONVALUES`; DB index `Variant(sku)` + app check (partial unique needs raw SQL — app check + transaction is enough at this scale). |
| B8 | Barcode GTIN/UPC/EAN/ISBN, multiple (S ≤20, W global_unique_id + MPN) | missing | No field; JSON-LD has no gtin | P2 | `Variant.barcode String` single (multi-barcode P3); validate digits/length loosely; emit `gtin` in JSON-LD + CSV column. MPN skip. |
| B9 | Pagination / load-more / infinite scroll / per-page selector | partial | P0 | Numbered pagination + 12/24/48 per-page (`components/pagination.tsx`, `lib/catalog.ts paginate`) on shop/collection/search, filters preserved, page resets on filter change, out-of-range clamps. Still partial: `lib/search.ts` loads max 500 rows before paging, so catalogs >500 truncate |
| B10 | Charge tax per variant / tax class (S charge-tax, W tax class) | missing | Store-wide tax % only (`lib/tax-settings.ts`) | P2 | `Variant.taxable Boolean @default(true)`; checkout tax base excludes non-taxable lines. Tax classes/rates per class = taxes area, not here. |
| B11 | Requires shipping / physical vs digital per variant (S/W virtual) | missing | Every product assumed physical; shipping fee store-wide | P1 | `Variant.requiresShipping Boolean @default(true)`; mixed cart: shipping charged once if any physical line (jan digital spec); all-digital cart = no shipping, no address required. |
| B12 | Quick view / quick add from collection grid | integrated | — | `components/quick-view.tsx` native dialog from every `ProductCard` (image, rating, price, description, real `AddToCart` with variant/qty/stock, full-details link); Esc/backdrop close, visible on touch |
| B13 | Inventory tracking on/off per variant (S tracker, W manage-stock) | missing | Stock always tracked; 0 = sold out, so services/unlimited can't sell | P1 | `Variant.trackStock Boolean @default(true)`; untracked = always purchasable, stock ignored, checkout doesn't decrement. |
| B14 | Continue selling when out of stock / backorders: allow, allow+notify, deny (S continue, W backorder modes) | partial | Back-in-stock notify exists (app, product-level); selling past 0 impossible | P1 | `Variant.backorder String @default("deny")` enum `deny\|allow\|allow_notify`; picker shows "Available on backorder"; checkout allows negative stock only for allow modes; back-in-stock form per variant (see B20). |
| B15 | Low-stock threshold per variant/product + alerts (W; S via Flow) | partial | Global `LOW_STOCK=5` constant | P2 | `Variant.lowStockThreshold Int @default(5)`; inventory/dashboard use it; optional email to seller when crossing (reuse mailer, once per crossing). |
| B16 | Default variant selection (W default attributes; S first variant) | partial | First in-stock auto-picked (`pickDefaultVariant`, storefront state) — seller can't choose | P2 | `Variant.isDefault Boolean`; picker initial = default if purchasable else first in stock; editor radio in grid. |
| B17 | Variant ordering (drag) + option value ordering | missing | Insertion order only; PATCH recreates rows | P2 | `Variant.position Int`, option values keep editor order in B1 JSON array form; grid drag handles (HTML5, no dep). |
| B18 | Stable variant identity across edits (S/W variant IDs persist) | partial | PATCH deleteMany+createMany churns IDs; restock matches by title | **P0** | Diff-sync variants by id (update kept, create new, delete removed only if no order history — else soft-disable `Variant.active Boolean`); order items store `variantId` + title snapshot (add column). Prerequisite for B1 migration safety. |
| B19 | Variant active/disabled without deleting (S unpublish variant per channel; W variation enabled checkbox) | missing | Removing line deletes variant | P2 | `Variant.active Boolean @default(true)` (from B18); picker hides inactive; editor checkbox. |
| B20 | Per-variant stock status text, description, purchase limits | partial | Sold-out label + stock count shown; no per-variant text/limits | P3 | `Variant.description String` shown when selected; min/max qty per product `minQty,maxQty Int?` enforced cart+checkout (W sold-individually = maxQty 1). |
| B21 | Unit price / price per measure (S/W) | missing | — | P3 | `Variant.unitPriceBase String` e.g. `500g`; display `Rs X / 100g` computed. Skip unless grocery sellers appear. |
| B22 | HS code + country of origin per variant (S/W customs) | missing | — | P3 | `Variant.hsCode, originCountry String`; CSV + order export only. |
| B23 | Swatches: colour/image swatches for option values (S category metafield swatches, W swatches plugin/core) | missing | Flat text buttons for whole variant title | P1 | Option value meta in B1: `{value, color?, image?}`; picker renders swatch when colour/image present, pill otherwise; editor colour picker per value. Depends B1. |
| B24 | Option picker UX: grouped selectors, unavailable combinations crossed/disabled, price/stock/image update per selection (S/W themes) | partial | One button per full variant; disabled if stock 0; price updates, image doesn't | P1 | Grouped picker from B1: selecting values filters combinations, impossible combos disabled with strikethrough, selected variant drives price/compare/stock/SKU/gallery (C5); deep-link `?variant=<id>` + preselect from URL. |
| B25 | Line-item properties / personalization fields: text, dropdown, checkbox, file upload, price add-on (S line item properties, W add-ons plugin) | missing | Order note only | P2 | `Product.customFields String` JSON `[{label,type:text\|select\|checkbox,required,options,priceDeltaMinor}]`; values stored on `OrderItem.properties String` JSON, shown in dashboard order + confirmation; price delta server-added in checkout. File-upload type P3 (abuse surface). |
| B26 | Combined listings: separate products as one picker (S Plus) | missing | — | P3 | Skip; B1+B3 cover most cases. If built: `Product.combinedGroupId` + picker links siblings — free for all plans (unlike S Plus). |
| B27 | Variant bulk edit: set price/stock/SKU/weight for all/selected variants (W bulk actions, S bulk editor) | missing | Textarea retype only | P1 | Grid toolbar: select rows → set price / ±% / stock / SKU prefix; client-side transform, one save. Depends B2 grid. |
| B28 | Copy variants/options from another product | missing | Duplicate whole product only | P3 | Editor "copy options from…" picker reusing B4 templates. |

### C. Media

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| C1 | Multiple images per product, ordered, first = featured (S ≤250, W gallery) | missing | Single `Product.image String`; gallery component takes one image | **P0** | `ProductMedia{id,productId,kind:image\|video\|external\|model,url,alt,position,variantId?,width?,height?}`; migrate `image`→media row position 0, keep `image` as denormalized featured for cards/OG (sync on save); editor multi-upload + drag reorder + delete; cap 50/product (honest cap, all plans). |
| C2 | Gallery UX: thumbnails, swipe, zoom, lightbox, keyboard (S/W themes) | partial | Hover zoom + lightbox for the one image (`product-gallery.tsx`); no thumbs/swipe | P1 | Extend component to media array: thumb strip, arrows + swipe (pointer events), keep zoom/lightbox, `Esc`/arrows, focus trap already present. |
| C3 | Alt text per image (S/W) + decorative flag | missing | `alt={title}` everywhere | P1 | `ProductMedia.alt`; editor field per image, default = product title on upload; use in gallery/card/OG/JSON-LD; empty alt allowed = decorative. |
| C4 | Image editor: crop, resize, focal point, background removal (S media editor) | missing | Upload as-is | P3 | Focal point only: `focalX,focalY Float?` + `object-position` in cards; crop via canvas before upload (client, no server image lib). Background removal skip. |
| C5 | Price range filter (slider + min/max inputs, dynamic bounds) | partial | P1 | Min/max inputs on shop/collection/search (`parsePriceFilter`, swapped/invalid corrected); no slider or dynamic bounds |
| C6 | Variation gallery: multiple images per variant (W 11.1+) | missing | — | P2 | Falls out of C1+C5: multiple media rows share variantId; gallery filters to variant media + unassigned when variant selected (toggle in Settings). |
| C7 | Rating filter (4★ & up etc.) | integrated | — | `?rating=4|3|2|1` select + chip on shop/collection/search; approved-review average, unrated excluded (`lib/catalog.ts`, also `searchProducts({minRating})`) |
| C8 | Tag / vendor / product-type / category-taxonomy filters | integrated | — | `?tag=&vendor=&type=` facet selects + chips on shop/collection/search, values from result set, junk params ignored; single-select per facet (multi-select = C9) |
| C9 | 3D model GLB/USDZ + AR view (S) | missing | — | P3 | `kind=model`, GLB upload ≤50 MB, `<model-viewer>` via CDN script lazy-loaded only on pages with a model; AR button where supported. Last. |
| C10 | Media library: reuse uploads across products, search, delete, usage (S Files, W Media Library) | partial | Uploads stored (`UploadedImage`/Blob) but no library UI, no reuse except paste URL, no delete | P1 | `GET .../media` list store uploads (need `url,originalName,width,height` columns on UploadedImage + Blob listing record row even when Blob-backed); picker modal in image field; delete blocked/warned if referenced by product media. |
| C11 | Upload safety: magic-byte, SVG reject, size cap, quota, rate limit (both, platform duty) | integrated | `lib/product-images.ts`, `lib/uploads.ts` 500 files/200 MB, upload route rate limit 60/10min | — | Keep; extend sniff table for video/model in C7/C9; quota identical all plans. |
| C12 | EXIF strip, dimension/pixel cap, auto-resize/compress (S optimizes; jan spec) | spec-only | Jan `uploads-object-storage.md` lists EXIF/dimensions; code stores bytes as-is | P2 | Client-side canvas re-encode to WebP max 2048px before upload (strips EXIF, shrinks) with original fallback on failure; server reads dimensions from header bytes for C1 width/height. No server image dependency. |
| C13 | Direct-to-storage upload for large files (jan spec; S/W chunked) | spec-only | Jan spec: signed direct upload; code posts through API route (Vercel ~4.5 MB body limit vs 5 MB cap = large images can fail) | P1 | Signed Blob client-upload token route (store-scoped key prefix verified server-side before recording URL) per jan spec; keep Postgres fallback for ≤4 MB when no Blob token. Verify deployed upload >4.5 MB. |
| C14 | Deletion/orphan cleanup of replaced/removed images (jan spec) | spec-only | Removing image only clears the string; bytes/objects leak, quota never frees | P2 | On media/product delete: delete UploadedImage row / Blob object if unreferenced; monthly orphan sweep script; quota counts live rows. |
| C15 | Filters also on search-results page (same facet set) | integrated | — | Search page: collection, sort, price, tag, vendor, type, rating, sale, stock, per-page + pagination + chips, same `lib/catalog.ts` helpers as shop/collection |
| C16 | Hover second image on product card (S/W themes) | missing | Card shows featured only | P3 | Card receives media[0..1], CSS opacity swap on hover (fine pointers only). Falls out of C1. |
| C17 | Image SEO: filename, alt in sitemap/JSON-LD image array | partial | OG/JSON-LD single image, alt=title | P2 | JSON-LD `image: [all media urls]`, OG = featured; keep original filename slug in Blob key. |
| C18 | Downloadable files as product media (W downloads; S Digital Downloads app) | spec-only | Jan `digital-bundles-fraud.md`; no file delivery | P2 | See D1. Private storage (never public Blob), signed expiring links. |

### D. Product kinds & fulfilment flags

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| D1 | Digital/downloadable product: file, download limit/expiry, licence key, email delivery (W core, S app) | spec-only | Jan spec batch 21; no `kind`, no private files | P2 | `Product.kind String @default("physical")` enum `physical\|digital\|bundle\|external\|giftcard` (shared by A28–A30); `DigitalFile{productId,storageKey,name,downloadLimit,expiryDays}` private bucket/DB; on paid/COD-confirmed order create `DownloadGrant{orderItemId,tokenHash,expiresAt,downloadsLeft}`; signed link in email + customer account; mixed cart shipping per B11. |
| D2 | Virtual/service product, no shipping, no stock (W virtual, S requires-shipping off) | partial | Can fake with stock>0 but shipping still charged, address required | P1 | Covered by B11+B13 flags; editor preset toggle "Service / no shipping" setting both. No separate kind needed. |
| D3 | Sold individually / min-max quantity (W; S via apps) | missing | Qty cap 99 in cart schema only | P3 | B20 min/max fields. |
| D4 | Pre-order / coming soon with release date (apps both) | partial | Back-in-stock notify only | P3 | B14 `allow` + `releaseAt DateTime?` label "Pre-order, ships <date>". |

### E. Import / export / migration

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| E1 | CSV import with preview, per-row errors, upsert by slug/SKU (S/W) | integrated | Implemented Dec 24: `lib/product-csv.ts`/`lib/order-csv.ts`/`lib/customer-csv.ts`, `components/csv-import.tsx`, test `scripts/test-csv-migration.mjs` (35 checks). 2,000 rows/2 MB products, preview sample/counts/errors/warnings | — | Background job only if timeouts observed. |
| E2 | CSV export round-trip (S/W) | integrated | Export one row per variant (+image-only rows) / per order line item; round-trip asserted in test script; export-all ZIP uses same format | — | — |
| E3 | Shopify CSV migration (S→Storvia) | integrated | Grouped by handle: all variant/image rows, options, alt/position, tags/vendor/type/SEO, grams→kg, tracker/policy/shipping; barcode/cost/gift-card/HS have no field → preview warning, never silent | — | Add barcode/cost fields (B8) then map them. |
| E4 | WooCommerce CSV migration (W→Storvia) | integrated | Type=variation linked by parent SKU/ID, attributes→options, Images list, Categories→collection (first assigned, warned), sale/regular, visibility/virtual/featured | — | Multi-collection join (A11) would keep all categories. |
| E5 | Import duplicate policy choice: update vs skip | integrated | Preview toggle Update/Skip for products, customers, orders; counts re-previewed | — | — |
| E6 | Image import by URL: fetch + re-host vs hotlink (S fetches, W imports to library) | partial | URL stored as-is; broken/hotlink-protected images fail on storefront (SafeImage placeholder) | P2 | Optional checkbox "Copy images to my store": server fetch with SSRF guard (allowlist scheme, block private IPs, size/time caps, sniff) into upload storage; default off for speed, recommended in preview when external URLs detected. |
| E7 | Bulk price/stock update via CSV (S/W) | integrated | `partial:true` / "Only columns in file" checkbox: only present columns written on update; variant rows sync price/stock by title/SKU | — | — |
| E8 | Product API for sellers/apps (S Admin API, W REST) | missing | Dashboard routes are session-only, generic resource shape | P3 | Documented token API `GET/POST/PATCH /api/v1/products` reusing same validation; only when an integration asks. Developer-docs area owns this. |

### F. Storefront discovery tied to products

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| F1 | Faceted filtering: collection, price, availability, option values, vendor/type/tags (S Search & Discovery, W layered nav) | partial | Shop filters exist at collection level (jan `settings-search-discounts.md` spec for variant-option filters); no option facets possible without B1 | P1 | After B1/A13–A15: filter params `?option_Size=M&vendor=&tag=&price_max=&in_stock=1` server-filtered; filter UI from distinct values present in store. Coordinate with search area — one implementation. |
| F2 | Variant shown as separate card in collection/search (S combined listings, W variation listings plugins) | missing | One card per product | P3 | Skip; C16 hover image + swatch dots on card (from B23) cover most need. |
| F3 | Quick add / quick view from card with variant choice (themes both) | partial | Sticky buy bar on product page; card goes to product page | P2 | Quick-add button: simple product adds directly; variant product opens mini picker (B24 grouped, compact) in drawer. |
| F4 | Price display: range, compare-at, % off, per-variant update, tax-inclusive note | partial | Range + product compare-at; no % badge logic per variant | P2 | B5 fixes source; badge `−X%` when compareAt>price; card shows "from" price when range. |
| F5 | Stock urgency: low-stock label, sold-out badge, back-in-stock per variant | partial | "Only X left" ≤5, sold-out disabled, product-level notify | P2 | B15 threshold drives label; notify form carries variantId (StockAlert add column + unique key change). |
| F6 | Structured data: offers per variant, gtin, brand, image array, availability (S/W SEO) | partial | JSON-LD aggregate offer count/range (`lib/seo.ts` via product page) | P2 | Emit `Offer` per active variant with sku/gtin(B8)/price/availability; brand=vendor; image array C17. |
| F7 | Recently viewed, wishlist, reviews, share on product page | integrated | Apps + components on product page | — | Keep; ensure wishlist stores variantId (check when B18 lands). |

## Phased implementation plan (exact, minimal, in order)

**Phase 0 — stop the bleeding (P0, no schema):**
1. E3 preview honesty: until grouping ships, preview warns "N variant/image rows will be skipped" instead of silently dropping. Files: `lib/product-csv.ts` (count skipped), `components/product-import.tsx`.
2. B18 variant diff-sync + `OrderItem.variantId` column + restock by id (title fallback for old orders). Files: `prisma/schema.prisma`, `[resource]/[id]/route.ts`, checkout route.

**Phase A — options model (P0/P1):** B1+B2+B23+B24+B27, A32.
- Schema: `ProductOption{id,productId,name,position,visible}`, `Variant.optionValues String @default("{}")`, `Variant.position Int`, `Variant.active Boolean`, `Variant.compareAt Float?`, `Variant.isDefault Boolean`. Backfill script: parse existing titles (`A / B` consistent split, else single `Variant` option); derived title regenerated.
- Lib: `lib/options.ts` (parse/validate/cartesian/derive title/find variant by selection/unavailable combos) + unit tests; `lib/variants.ts` becomes compat shim.
- API: product POST/PATCH accept `options:[{name,values:[{value,color?,image?}]}]` + `variants:[{id?,optionValues,price,compareAt,stock,sku,active,isDefault}]`; keep legacy `variants` string accepted one release (textarea paste → grid).
- UI: replace textarea with option rows + variant grid (bulk toolbar B27) in `products-crud.tsx` (extract `components/variant-grid.tsx`); grouped swatch picker in `components/storefront.tsx`.
- Cap: `MAX_VARIANTS=500`, `MAX_OPTIONS=3` constants shared client/server.

**Phase B — media model (P0/P1):** C1+C2+C3+C5+C8, C13, C10.
- Schema: `ProductMedia` as C1; `UploadedImage` add `url,originalName,width,height`; migrate `Product.image`→media[0], keep synced featured.
- API: media CRUD under product PATCH payload `media:[{id?,kind,url,alt,position,variantId?}]` diff-synced like B18; `GET .../media` library; signed direct-upload token route (jan spec) with prefix verification.
- UI: `components/media-editor.tsx` (multi-upload, drag reorder, alt, assign-to-variant, add video URL), gallery upgrade, cart line variant image.
- External video facade component; hosted video/model deferred to Phase D.

**Phase C — fields & organisation (P1/P2):** A6,A11,A13–A15,A17,A21,A22,A27, B5–B15 (variant field pack in one migration: `barcode,costMinor,taxable,requiresShipping,weightGrams,dims,trackStock,backorder,lowStockThreshold`), E2–E5,E7.
- One Prisma migration, all defaults = current behaviour (taxable/shipping/track = true, backorder=deny) so existing stores unchanged.
- Checkout/cart/shipping/tax read new flags server-side; editor gains one "More" collapsible section (minimal text rule) — no new pages.
- CSV: full Shopify-style export + Shopify/Woo import grouping (E3/E4) with preview counts; round-trip test fixture.

**Phase D — kinds & completeness (P2/P3):** A2,A3,A7,A8,A12,A20,A24,A28–A31, B16,B17,B20,B25, C6,C7,C9,C12,C14–C17, D1, F1,F3–F6. Each independent, ship in any order, all free all plans.

**Explicitly not building:** Combined Listings (B26), multi-barcode, background removal, transcoding pipeline, brand pages, template suffixes, seller API (E8) — revisit only on seller demand; if built, still free on all plans.

## Guardrails for whoever implements

- No plan checks anywhere in this area: grep must stay clean of `plan` in product/media/variant code except `assertStoreWritable` (trial expiry). Quotas (uploads 500/200 MB, variants 500, media 50) are abuse limits, identical for every plan, stated in UI.
- No demo/seed products in any migration, template, or test fixture that ships to a real store; CSV template example row stays clearly an example file, never imported automatically.
- Every new field: server validation + store-scope check + staff-role rule (staff: content/media only; price/stock/publish owner-admin — existing matrix in `[resource]/[id]/route.ts`) + CSV column + export column, or it isn't done.
- Storefront queries go through one visibility/status helper (A6/A7/A8) — no per-page `status:'active'` copies.
- Variant/media diff-sync, never delete-recreate; deletes of variants with orders become `active=false`.
- Tests per phase: options cartesian/dedupe, picker unavailable combos, media migration from single image, Shopify + Woo CSV fixtures with variants/images (counts asserted), round-trip export→import identical, backorder/untracked/digital checkout totals, staff cannot set price, archived/unlisted hidden from shop/search/sitemap but unlisted buyable by URL.
- Verify on deployed site (not just local): upload >4.5 MB image (C13), variant image swap on phone, CSV migration of a real Shopify export shape.

## Counts

97 features: Integrated 6 · Partial 37 · Missing 48 · Spec-only 6 (A28, C12, C13, C14, C18, D1). P0 items: A11, B1, B2, B18, C1, E3.
# 02 — Inventory, Locations & Transfers: Shopify + WooCommerce parity audit (24 Dec 2026)

Scope: research/audit only, no code edits. Sources checked 2026-12-24: Shopify Help Center
(inventory states, adjusting quantities, adjustment history, order routing, purchase orders /
receiving, Stocky migration) and WooCommerce core behaviour (store/product inventory settings,
backorders, hold-stock, stock report; multi-location/PO/transfers are **not** Woo core — plugin
territory). Code audited in `~/workspace/storvia` (`app/ lib/ components/ prisma/schema.prisma`)
and jan specs in `~/workspace/side-chats/1da6e9fb-7bef-4758-a43b-fc42d71e507b/shared/`
(plus in-repo spec folders `modules/ enhancements/`, which are **not** shipped code).

**Standing product rules applied to every row:** all features free on all plans; free plan is a
1-month trial, then the seller must buy a plan. Therefore **no plan-gating** of locations,
transfers, purchase orders or reports (Shopify gates locations 2/10/200 by plan and Woo needs
paid plugins for multi-location — Storvia must not copy either gate), no demo store, minimal UI,
settings live in Settings, single-location stores see no extra UI (jan batch 21).

## Verdict in one paragraph

Storvia today is a **single-pool** inventory system, roughly at WooCommerce-core level for the
basics and below it on settings: one integer `stock` on `Product` and on `Variant`
(`prisma/schema.prisma:102-135`), an inventory page/API with set/delta adjustments, atomic
no-oversell checkout decrement, cancel/refund restock, low/out filters, CSV product
import/export, and back-in-stock alerts. There is **no** Location, InventoryLevel, Transfer,
Supplier, PurchaseOrder, movement-ledger, reservation, backorder, track/untrack, barcode, cost,
or per-location anything in schema, API, or UI — grep for
`location|warehouse|transfer|supplier|purchaseOrder|barcode|backorder|trackInventory` over
`app/ lib/ components/ prisma/` returns only menu locations, `window.location`, and bank
transfer. Multi-location, stock history, per-product thresholds and checkout reservation exist
only as jan spec text (`digital-bundles-fraud.md` batch 21, `cod-inventory-email.md` batch 17)
and unintegrated enhancement/module specs (`enhancements/054.md`, `038.md`, `modules/07.md`).
The whole Shopify layer (states, locations, routing, transfers, POs, counts, history) is missing
and needs one foundational schema round (§3), after which most rows become small.

Status key: **integrated** = shipped in app/lib/prisma and reachable · **partial** = shipped but
narrower than parity · **spec-only** = written in jan/enhancement/module spec, not in shipped
code · **missing** = neither. Priority: P0 = correctness/parity blocker, P1 = expected parity,
P2 = completeness, P3 = deferrable/niche.

## 1. Exhaustive feature list

### A. Core stock model

| # | Feature (Shopify / Woo) | Status | Evidence in Storvia | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| A1 | Stock tracked per variant (both) | integrated | `Variant.stock` schema:133; rows per variant `lib/inventory.ts:inventoryRows`; `Product.stock`=Σ variants kept in sync in inventory/checkout/cancel routes | — | Keep; becomes Σ of levels (§3) |
| A2 | SKU per product/variant (both) | partial | `Product.sku`, `Variant.sku`, shown/searchable on inventory page; **not unique** per store, no duplicate warning (Woo enforces unique SKU) | P2 | Warn (not block) on duplicate SKU in product save + inventory page badge; no schema unique (legacy dupes) |
| A3 | Track quantity on/off per variant; untracked = always sellable (Shopify "Track quantity", Woo per-product + store master switch) | spec-only | No field in schema; `modules/07.md:36,75`, `enhancements/038.md` spec it. Today every product is tracked: stock 0 = unsellable, so digital/made-to-order must fake stock | P0 | `Variant.trackInventory Boolean @default(true)` (+ product form toggle); checkout/cart/storefront skip stock checks when false; inventory page shows "Not tracked" |
| A4 | Continue selling when out of stock / backorders: deny, allow+notify customer, allow silently (Woo 3 modes; Shopify "continue selling") | missing | Checkout hard-fails `STOCK:` (`app/api/s/[slug]/checkout/route.ts:105-109`); no field anywhere | P0 | `Variant.backorder String @default("deny")` (`deny\|notify\|allow`); when allowed, decrement may go negative only for that variant, order line flagged `backordered`, storefront shows "On backorder" for `notify` |
| A5 | Manual stock status for untracked items: in / out / on backorder (Woo) | missing | Status derived only from count (`lib/inventory.ts:stockStatus`) | P1 | Follows A3+A4: untracked variant gets `stockStatus` select; sellable iff `in` or backorder-allowed |
| A6 | Five inventory states per location: on hand = available+committed+unavailable; incoming separate (Shopify) | missing | One number only; no committed/unavailable/incoming concept | P0 | §3 `InventoryLevel{available,unavailable}` + committed/incoming derived; on hand computed, never stored separately |
| A7 | Committed: unfulfilled orders / draft-order reservations / ready-to-ship transfers reserve units without removing on-hand (Shopify) | missing | Checkout decrements immediately (Woo-style); a pending COD order already removed stock, cancel puts it back (`[resource]/[id]/route.ts:moveOrderStock`) | P1 | §3 allocation rows on order create: available→committed; fulfil: committed→gone; cancel: committed→available. Until then current decrement-at-order is acceptable if labelled honestly |
| A8 | Unavailable sub-states: damaged, quality control, safety stock, other (Shopify) | missing | No field; damaged stock must be deleted via negative adjust, losing the record | P1 | `InventoryLevel.unavailable` + reason on movement (B3); adjust UI "Move to unavailable: damaged/QC/safety/other" and reverse |
| A9 | Incoming: units on the way from transfers/POs, not sellable until received (Shopify) | missing | No transfers/POs (E/F) | P1 | Derived: Σ open transfer/PO lines to that location not yet received; shown on inventory page, never added to available |
| A10 | Barcode / GTIN-UPC-EAN-ISBN per variant (both; Woo core field, Shopify barcode + scanner receiving) | missing | No barcode field in schema/forms/CSV | P1 | `Variant.barcode String @default("")`; product form + CSV column + inventory search matches barcode; scanner = keyboard-wedge input in receive/count screens (no hardware SDK) |
| A11 | Cost per item / COGS, margin, inventory value at cost (Shopify cost per item; Woo COGS in core since 10.3) | partial | Value shown is price×stock (`lib/inventory.ts:inventorySummary`, inventory page KPI) — retail value mislabelled as inventory value; no cost field | P1 | `Variant.cost Float?`; KPI value = cost×on-hand (fallback price, labelled); margin on product form; PO receiving updates cost (F5) |
| A12 | Weight, HS code, country of origin per variant (Shopify shipping/customs) | missing | No fields; shipping quote takes caller-supplied `weightKg` (`app/api/s/[slug]/shipping-quote/route.ts:9`) | P2 | `Variant.weightGrams Int?`, `hsCode`, `countryOfOrigin` optional fields; shipping quote sums line weights when present |
| A13 | Sold individually / max qty per order (Woo "Sold individually"; Shopify via checkout rules) | partial | Store-wide order limits exist (`components/checkout-settings-form.tsx` "Order limits"); no per-product cap | P3 | `Product.maxPerOrder Int?`; enforce in cart+checkout server-side |
| A14 | Bundles/components: stock = min component availability, decrement components (Shopify bundles app; jan batch 21) | spec-only | `digital-bundles-fraud.md:14-16`; no bundle model in schema | P2 | After §3: `BundleItem{parentVariantId,componentVariantId,qty}`; availability computed; checkout allocates components transactionally |
| A15 | Digital products: no stock/shipping, signed download (Woo downloadable; jan batch 21) | spec-only | `digital-bundles-fraud.md` digital section; category "Digital Products" exists (`lib/store-settings.ts:STORE_CATEGORIES`) but no behaviour | P1 | `Product.type physical\|digital`; digital ⇒ trackInventory=false, no shipping charge on those lines; download delivery is its own round |

### B. Adjustments, history, counts

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| B1 | Adjust by delta (+/−) and set-to absolute, per variant (both) | integrated | `POST /api/dashboard/[slug]/inventory` setTo/delta, atomic conditional update, owner/admin only, staff read-only; inline UI `components/inventory-adjust.tsx` (+/−, Set, Mark out) | — | Extend body with `locationId`, `reason`, `note` (§3); keep wire back-compat |
| B2 | Pending multi-row adjustments reviewed then saved together (Shopify) | missing | Each row saves immediately | P3 | Client-side pending map on inventory page + one bulk POST (B6 endpoint) |
| B3 | Adjustment reasons: correction, count, damaged, QC, promotion/donation, received, return restock, safety stock, theft/loss, other (Shopify) | missing | Adjust API accepts no reason/note | P1 | `reason` enum on movement (B4); select in adjust UI, default `correction` |
| B4 | Full adjustment history / audit trail: who, when, activity, before/after per state; 180-day UI + report beyond (Shopify). Woo core has no reliable manual-edit trail — beat it | spec-only | jan batch 17 "Stock history log"; `modules/07.md:48` `InventoryAdjustment` spec. Shipped: generic `AuditLog`/`ActivityLog` exist (schema:437) but inventory route writes **neither**; product PATCH stock edits also unlogged | P0 | §3 `InventoryMovement` append-only ledger written in the same transaction as **every** stock change (adjust, checkout, cancel, refund, import, transfer, PO, count); history drawer per variant + filterable report page |
| B5 | Stock counts / cycle counts: count sheet per location, enter counted, variance applied with reason=count (Shopify counts; ex-Stocky) | missing | Set-to per row is the only count path | P1 | `StockCount{locationId,status}` + lines `{variantId,expected,counted}`; apply = movements for variances only; printable/CSV count sheet |
| B6 | Bulk editor: select many variants, spreadsheet grid, absolute quantities, mismatch dialog if stock changed while editing (Shopify) | missing | One row at a time | P1 | Inventory page checkbox + grid reusing rows; bulk POST with `expectedStock` per row → 409 listing conflicts (compare-and-set, never silent overwrite of sales) |
| B7 | Inventory CSV export/import: per location, all-states columns, `On hand (new)` blank = untouched, current column guards overwrites (Shopify) | partial | Product CSV round-trip exists (`lib/product-csv.ts`, import/export routes, Shopify product CSV alias incl. `Variant Inventory Qty`) but: product-level only, variants collapsed (extra Shopify variant rows skipped), no location/state columns, import overwrites stock absolutely with no expected-value guard | P1 | New inventory CSV: `sku,barcode,product,variant,location,available,unavailable,committed,incoming,onHandCurrent,onHandNew`; import applies only non-blank `onHandNew`, rejects rows whose current changed; preview-then-apply like product import |
| B8 | Import must not silently drop variant stock (parity hygiene) | partial | `lib/product-csv.ts` Shopify mode `continue`s on repeat handle — variant quantities lost on migration | P1 | Import each Shopify variant row as a variant (title from Option values) or report skipped rows with quantities in preview; never silent |

### C. Locations

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| C1 | Multiple locations: warehouse/shop/home/3PL, name+address (Shopify; Woo plugin-only) | spec-only | jan batch 21 multi-location paragraph only; no model/route/UI; store has single address/city in settings blob (`lib/store-settings.ts`) | P0 | §3 `Location` model + Settings → Locations CRUD; auto-create default "Main location" per existing store from settings address |
| C2 | Stock per variant per location; variant stocked/active at chosen locations only (Shopify) | missing | Single pool (A1) | P0 | §3 `InventoryLevel` unique `(variantId,locationId)`; "stocked at" = level row exists; product page location checklist |
| C3 | Location fulfils online orders on/off; non-fulfilling stock excluded from online availability (Shopify) | missing | — | P1 | `Location.fulfillOnline Boolean @default(true)`; storefront/checkout availability = Σ available at fulfilling locations |
| C4 | Deactivate/reactivate location (not delete); blocked while unfulfilled orders/open transfers reference it (Shopify) | missing | — | P1 | `Location.active`; deactivate guard counts open allocations/transfers; deactivated excluded everywhere, history retained |
| C5 | Default/primary location; ship-from address per location for labels/tax/shipping zones (Shopify) | partial | One store address in settings used implicitly | P1 | `Location.isDefault` (exactly one, transactional swap); ship-from = fulfilling location address |
| C6 | Staff assigned to locations; POS-style receive/adjust at own location (Shopify POS; Woo plugin) | partial | Staff roles exist, stock edit owner/admin only, staff read-only (inventory route; `[resource]/[id]` STAFF_FIELDS excludes stock) — jan staff matrix says price/stock edit is owner/admin (`staff-roles-settings.md:11`) | P2 | Keep jan matrix; add optional `Staff.locationId` scoping **read** + transfer receive only, stock adjust stays owner/admin unless owner enables per-staff |
| C7 | Location limits by plan (Shopify 2/10/200) | missing — **do not build** | — | — | Rule: unlimited locations on all plans (all features free; 1-month free trial then buy). Add abuse cap only (e.g. 200/store) identical for every plan |
| C8 | Local pickup per location: pickup availability, ready time, pickup instructions (Shopify) | missing | No pickup anywhere (grep: only returns-policy text) | P1 | `Location.pickupEnabled,pickupReadyHours,pickupInstructions`; checkout delivery method pickup w/ location picker showing per-location availability; order records pickup location; "ready for pickup" status+email |
| C9 | Local delivery zones/radius per location (Shopify) | partial | Shipping zones/rates exist store-wide (`app/dashboard/[storeSlug]/shipping`, shipping-zones API); not per location | P2 | Optional `locationId` on shipping zone; quote uses fulfilling/pickup location |
| C10 | Markets ↔ location fulfilment (sell into country X only from locations Y) | partial | Markets exist (`lib/markets.ts`, per-country currency/shipping/payments) but no location link | P2 | `Location.marketCountries String[]`/JSON; routing (D) filters by order market |

### D. Order allocation & fulfilment routing

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| D1 | Order routing rules, ranked: ship from closest / ranked locations / minimise split shipments, drag to reorder (Shopify) | spec-only | jan batch 21 "nearest/in-stock rule seller picks"; no code | P1 | Settings → Locations: rule select `ranked\|closest\|fewestSplits` + location rank order; allocation at order create (A7) |
| D2 | Split fulfilment: one order fulfilled from multiple locations, per-location fulfilment status/tracking | missing | `Order` single status, `OrderItem` has no variantId/locationId (schema:180-190, variant stored as title string) | P1 | §3 `OrderAllocation{orderItemId,locationId,qty,status}`; order page groups lines by location; ship action per group |
| D3 | Change fulfilment location manually before shipping (Shopify) | missing | — | P2 | Reallocate action: release committed at old, commit at new, movement-logged; blocked if insufficient available (unless backorder) |
| D4 | Oversell prevention under concurrency (both) | integrated | Conditional `updateMany stock>=qty` decrement in checkout transaction; same guard in adjust/cancel re-decrement | — | Preserve pattern per level row in §3 (conditional update on `available`) |
| D5 | Hold/reserve stock during checkout/payment, auto-release + cancel unpaid after timeout (Woo hold-stock minutes, default 60; Shopify draft-order reservation) | spec-only | jan batch 17: 15-min hold only if stock ≤3. Shipped: no hold — COD order decrements instantly; Stripe order also decrements before payment completes (`awaiting_payment`) with no expiry release | P1 | `StockReservation{variantId,locationId,qty,expiresAt,checkoutKey}` created at checkout start when available ≤ threshold (jan rule) or always for card; sweeper releases expired + cancels stale `awaiting_payment` orders restocking via movements. COD: no hold needed (order is the commitment) |
| D6 | Stock reduced once per order; restored on cancel/fail/refund-return, never double (Woo status rules) | integrated | Cancel restock + un-cancel re-decrement transactional w/ status compare-and-set; refund route conditional flip prevents double-restock, restock toggle/return auto-restock (`orders/[id]/refund/route.ts`, `components/order-refund.tsx`) | — | Keep semantics; route all through movement ledger + allocation location (restock to origin location, not global pool) |
| D7 | Restock to specific location on return (Shopify returns restock location) | missing | Restock goes to the single pool | P2 | Return action location picker, default = original allocation location |
| D8 | Draft/manual orders reserve stock (Shopify draft orders) | missing | No draft-order feature found | P3 | Out of this area's minimal round; when draft orders land they must create allocations (A7), not decrement |

### E. Transfers

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| E1 | Transfer between own locations: origin, destination, lines, quantities (Shopify; Woo plugin-only) | spec-only | jan batch 21 one line; no model/route/UI | P0 | §3 `Transfer`+`TransferItem`; dashboard Inventory → Transfers list/create |
| E2 | Transfer lifecycle: draft → ready to ship (committed at origin) → in transit (incoming at destination) → received/transferred; cancel (Shopify shipments) | missing | — | P0 | Status enum + transitions each writing movements; ready-to-ship moves available→committed at origin; ship: committed→in-transit (incoming at dest); receive: incoming→available at dest |
| E3 | Partial shipments: multiple shipments per transfer, tracking number/carrier per shipment (Shopify) | missing | — | P1 | `TransferShipment{transferId,tracking,carrier,shippedAt}` + per-item shipped qty; v1 may ship whole transfer, schema must allow split from day one |
| E4 | Receiving: accept / reject / cancel quantities per line, bulk accept-all, barcode-scan receive (Shopify) | missing | — | P1 | Receive screen per shipment: accept≤shipped, reject (damaged → unavailable at dest or back to origin, seller picks), remainder stays in transit; scan input matches SKU/barcode (A10) |
| E5 | Standalone receiving transfer: origin blank or supplier, no PO needed (Shopify) | missing | Restock today = manual adjust, no record of source | P1 | Transfer origin nullable + `originType location\|supplier\|external`; this becomes the normal "stock arrived" path |
| E6 | Transfer list filters/search, expected date, notes, reference number (Shopify) | missing | — | P2 | `Transfer.number` (TR-…), `expectedAt`, `note`; list filter by status/origin/destination |
| E7 | Transfer history in adjustment log at both ends (Shopify) | missing | B4 | P1 | Movements carry `transferId`; variant history shows out/in pair |
| E8 | Incoming tab: click incoming qty → which transfers/POs compose it (Shopify) | missing | A9 | P2 | Inventory page incoming cell links to filtered transfer/PO list |

### F. Suppliers & purchase orders

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| F1 | Suppliers/vendors: name, contact, payment terms, currency (Shopify; Woo plugin-only) | missing | No supplier concept; product has no vendor field either | P1 | `Supplier{storeId,name,email,phone,address,paymentTerms,currency,note}` + Settings/Inventory CRUD; `Product.supplierId?` default supplier |
| F2 | Purchase order: supplier, destination location, lines w/ qty+unit cost, totals, payment/shipping terms, expected date (Shopify) | missing | — | P1 | `PurchaseOrder`+`PurchaseOrderItem{variantId,qty,unitCost,receivedQty}`; number PO-… |
| F3 | PO lifecycle: draft → ordered → (linked transfer) → partially/fully received → closed/cancelled; one linked transfer at a time (Shopify) | missing | — | P1 | Status enum; "Mark ordered" creates incoming; receiving only via linked transfer (E4) so one receiving UI serves both |
| F4 | Send PO to supplier: PDF/CSV by email (Shopify/Stocky) | missing | Mailer exists (`lib/mailer.ts` usage in checkout) | P2 | Generate CSV + printable page; email via existing mailer to supplier address, logged |
| F5 | Receiving updates cost (landed/average cost) + incoming→available (Shopify) | missing | A11 | P2 | On accept: weighted-average `Variant.cost` update, movement records unit cost |
| F6 | PO line import by CSV; reorder suggestions / low-stock → draft PO (Shopify Sidekick/forecasting; Woo plugins) | partial (engine+tests Dec 25, not mounted — see addendum) | — | P3 | CSV lines into PO create; "Create PO from low stock" button grouping by default supplier with suggested qty = threshold×2 − available − incoming. No AI forecasting in minimal round |
| F7 | Reorder point + suggested quantity per variant/location (Shopify apps/Stocky; not Woo core) | partial | Global low threshold 5 only (G1) | P2 | `InventoryLevel.reorderPoint Int?`, `reorderQty Int?`; low-stock list + F6 use them |

### G. Alerts, display, reports

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| G1 | Low-stock threshold: store default + per-product override (Woo; Shopify has no native low-stock alert — Storvia can beat it) | partial | Hardcoded `LOW_STOCK_THRESHOLD=5` (`lib/inventory.ts`, duplicated `LOW_STOCK` in `lib/products.ts:81`); API accepts `?threshold=` but page/UI never sets it; per-product spec-only (jan batch 17) | P0 | Store setting `lowStockThreshold` (Settings, default 5) + `Variant.lowStockThreshold Int?` override; single source in `lib/inventory.ts`, delete duplicate constant |
| G2 | Out-of-stock threshold (Woo: status flips at ≤N, default 0) | missing | Out = exactly 0 | P3 | Store setting `outOfStockThreshold` default 0; status derivation only |
| G3 | Low/out/backorder notification emails to configurable recipients, deduped/cooldown (Woo) | spec-only | `enhancements/054.md` full spec (settings-JSON config, cooldown, signature dedupe) — not in `lib/`; jan batch 17 daily digest | P1 | Implement 054 as specced, triggered after checkout/adjust/transfer-receive; recipients owner + configured alert email only (never request input) |
| G4 | Dashboard low-stock badge + product-list low filter (Woo/Shopify views) | integrated | Sidebar badge count (`components/seller-sidebar.tsx:69`, layout counts out+low), products filter in/low/out + sort by stock (`components/products-crud.tsx`), inventory pills All/Out/Low/In | — | Badge/filter must respect G1 thresholds + per-location when >1 location |
| G5 | Storefront stock display format: always qty / only when low / never; "Only X left" (Woo setting; Shopify theme-level) | partial | Hardcoded: qty always shown, "Only X left" ≤5 (`components/storefront.tsx:56`, sticky bar, glass panel — three copies of the rule) | P1 | Store setting `stockDisplay always\|lowOnly\|never` + `lowStockDisplayThreshold`; one helper in `lib/inventory.ts` used by all three components |
| G6 | Hide out-of-stock products from catalog (Woo visibility; Shopify collection filter) | partial | In-stock filter pill on shop page; hide-sold-out exists only as theme section setting (`featured-collection-editor`, theme editor `hideSoldOut`), no store-wide catalog rule | P2 | Store setting `hideOutOfStock` applied to shop/search/collections queries (product page URL still resolves, Woo behaviour) |
| G7 | Back-in-stock notify-me (Shopify app; Woo plugin) | integrated | `StockAlert` model, subscribe API, notify on restock from adjust/product-save paths (`lib/back-in-stock.ts`), dashboard list | — | Also fire on transfer/PO receive + return restock; per-variant (today per-product) when variant was the sold-out one |
| G8 | Inventory reports: stock by location/status, adjustment changes report (filter SKU/location/staff/reason), inventory value, sell-through/days-of-cover (Shopify analytics; Woo Analytics→Stock) | partial | Inventory page KPIs (units, retail value, out/low counts) + analytics low-stock count (`lib/store-analytics.ts:105`); no location/status report, no movement report, no sell-through | P1 | Reports under Inventory: by-location table, movements report (B4) w/ CSV, value at cost (A11); sell-through = units sold 30d from OrderItem ÷ available — P2 |
| G9 | Saved views / custom columns on inventory page (Shopify) | missing | Fixed columns; status pills + search only | P3 | Column toggles persisted in settings JSON; skip saved views in minimal round |
| G10 | Inventory search by product/variant/SKU (both) | integrated | Inventory page + API `q` over title/variant/SKU | — | Add barcode (A10) + location filter (C2) |

### H. Permissions, API, integrity

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| H1 | Role permissions: view vs adjust vs transfer vs PO; staff location scoping (Shopify staff permissions) | partial | Owner/admin adjust, staff read (inventory route, STAFF_FIELDS); no finer split | P2 | Permission keys in staff role: `inventory.view/adjust/transfer/purchase`; default staff=view, admin=all (jan matrix preserved) |
| H2 | Public/partner API + webhooks for inventory levels, locations, transfers (Shopify GraphQL inventory APIs; Woo REST stock fields) | partial | Internal dashboard API only; docs page lists dashboard endpoints (`app/docs/api/page.tsx`); no inventory webhook/event | P2 | Document inventory endpoints; emit movement events to existing webhook/app system if present, else `InventoryMovement` is the integration source; no new public API surface in minimal round |
| H3 | Variant identity stability: stock history/allocations must survive product edits | partial — **bug risk** | Product PATCH with variants **deletes and recreates all variants** (`[resource]/[id]/route.ts:155` deleteMany+createMany): variant IDs change every edit, orphaning any future level/movement/allocation FK and today's back-in-stock granularity | P0 | Diff variants by id (form sends ids): update existing, create new, delete removed only if no movements/allocations (else archive); prerequisite for §3 |
| H4 | OrderItem references variantId (+location via allocation), not title string | partial — **bug risk** | `OrderItem.variant` is title text; cancel restock matches variant **by title** (`moveOrderStock`) — renaming a variant breaks restock targeting | P0 | `OrderItem.variantId String?` set at checkout (keep title snapshot for display); restock by id, title fallback for legacy rows |
| H5 | Negative-stock guard + integer/cap validation on every path | integrated | Adjust API caps ±1,000,000, integer, conditional update; checkout conditional decrement; product form validates ≥0 integer | — | Same guards on transfer/PO/count/bulk paths; backorder (A4) is the only sanctioned negative |
| H6 | Multi-store tenancy isolation on every inventory query | integrated | All inventory/product queries scoped `storeId: ctx.store.id`, `requireStore` gate | — | Every new model carries `storeId`; every query scoped; cross-store IDs 404 (existing pattern) |
| H7 | Plan gating of inventory features | missing — **do not build** | No inventory feature checks plan today | — | Keep it that way: locations/transfers/POs/reports free on all plans; only the 1-month free-trial → buy rule applies store-wide, never per-feature |

**Count:** 73 rows — integrated 9, partial 18, spec-only 9, missing 35, do-not-build 2.
The integrated core (variant stock, adjust, no-oversell, restock-on-cancel/refund, badge/filter,
back-in-stock, tenancy) is sound; everything location-shaped is absent.

## 2. What jan already specced (do not re-decide)

- Batch 21 (`digital-bundles-fraud.md`): locations (warehouse/shop), stock per location,
  nearest/in-stock allocation rule seller picks, transfer between locations with history log,
  single-location stores see no extra UI; bundles decrement components; digital products.
- Batch 17 (`cod-inventory-email.md`): per-product low threshold (default 5) + store default,
  dashboard badge, daily digest email, low-stock filter; checkout reservation 15-min hold only
  if stock ≤3, released on abandon; variant-level stock everywhere; stock history log
  (order/refund/manual/import) visible on product page.
- Batch refunds/import (`refunds-import.md`): restock only when item received/approved,
  transactional; staff matrix (`staff-roles-settings.md`): price/stock edit owner/admin.
- In-repo specs not shipped: `enhancements/054.md` low-stock alert emails (implement as-is, G3),
  `enhancements/038.md` system settings incl. trackInventory/lowStockThreshold (fold into
  Settings, G1/A3), `modules/07.md` InventoryAdjustment ledger design (superseded by §3 ledger,
  which adds location/state/reason).

## 3. Exact minimal implementation plan (one foundation round, then small rounds)

Design rule: **one ledger, cached levels, denormalised totals kept for back-compat.**
`Product.stock` and `Variant.stock` remain as Σ available across fulfilling locations so
storefront/checkout/themes keep working unchanged during migration; they become read-only
derived values written only by the inventory service.

### Round 1 — foundation (P0: A3 A4 A6 C1 C2 E1 E2 G1 H3 H4, ledger B4)

Schema (additive only, Postgres/Prisma as today):

```prisma
model Location { id String @id @default(cuid()) storeId String name String
  address String @default("") city String @default("") country String @default("")
  phone String @default("") isDefault Boolean @default(false) active Boolean @default(true)
  fulfillOnline Boolean @default(true) pickupEnabled Boolean @default(false)
  pickupReadyHours Int @default(24) pickupInstructions String @default("")
  rank Int @default(0) createdAt DateTime @default(now())
  levels InventoryLevel[] @@index([storeId,active]) }
model InventoryLevel { id String @id @default(cuid()) storeId String
  variantId String locationId String available Int @default(0) unavailable Int @default(0)
  reorderPoint Int? reorderQty Int? updatedAt DateTime @updatedAt
  @@unique([variantId,locationId]) @@index([storeId,locationId]) }
  // onHand = available+unavailable+committed(derived); incoming derived. Never store onHand.
model InventoryMovement { id String @id @default(cuid()) storeId String variantId String
  locationId String? deltaAvailable Int @default(0) deltaUnavailable Int @default(0)
  reason String // correction|count|damaged|quality_control|safety_stock|promotion|received|
                // return_restock|theft_loss|order|order_cancel|transfer_out|transfer_in|import|other
  refType String @default("") refId String @default("") // order|transfer|po|count|adjust
  actor String @default("") note String @default("") createdAt DateTime @default(now())
  @@index([storeId,variantId,createdAt]) @@index([storeId,createdAt]) }
model Transfer { id String @id @default(cuid()) storeId String number String
  originType String @default("location") // location|supplier|external
  originLocationId String? supplierId String? destinationLocationId String
  status String @default("draft") // draft|ready|in_transit|partially_received|transferred|cancelled
  expectedAt DateTime? note String @default("") createdAt DateTime @default(now())
  items TransferItem[] @@unique([storeId,number]) @@index([storeId,status]) }
model TransferItem { id String @id @default(cuid()) transferId String variantId String
  qty Int shippedQty Int @default(0) receivedQty Int @default(0) rejectedQty Int @default(0) }
model OrderAllocation { id String @id @default(cuid()) storeId String orderItemId String
  variantId String locationId String qty Int status String @default("committed")
  // committed|fulfilled|cancelled|returned  @@index([storeId,status]) }
```

Variant/Product additions: `Variant.trackInventory Boolean @default(true)`,
`backorder String @default("deny")`, `barcode String @default("")`, `cost Float?`,
`lowStockThreshold Int?`; `OrderItem.variantId String?` (H4). Store settings JSON keys:
`lowStockThreshold=5`, `stockDisplay`, `hideOutOfStock`, `routingRule` (G1/G5/G6/D1) via
existing settings-merge pattern (`lib/store-settings.ts`), surfaced in Settings.

Service: `lib/inventory-service.ts` — the **only** writer of levels/stock:
`adjust(tx,{storeId,variantId,locationId,deltaAvailable,deltaUnavailable,reason,ref,actor})`
does conditional `updateMany` (available may not go negative unless backorder allows), writes
movement, re-syncs `Variant.stock`/`Product.stock`, fires back-in-stock + low-stock hooks after
commit. Refactor checkout, cancel/un-cancel, refund restock, inventory adjust, product
create/edit/import to call it (checkout allocates per D1 rule, default = default location;
single-location stores behave exactly as today).

Migration/backfill (idempotent script, run once): per store create default Location from
settings address/city; per variant create level at default location with
`available = Variant.stock`; products lacking variants get Default variant first (existing
creation paths already do this — verify import path); no demo store, no seeded data.

UI (minimal, white-glass, existing patterns): Settings → Locations (list/add/edit/deactivate,
default, fulfill-online, pickup); Inventory page gains location picker **only if >1 location**,
state columns (Available/Unavailable/Committed/Incoming/On hand), reason select on adjust,
history drawer per row; Inventory → Transfers (list/create/detail with ship/receive actions).
Product form: track toggle, backorder select, barcode, cost, low threshold, stocked-at locations.

Fix first inside Round 1: H3 variant diff-by-id edit, H4 `OrderItem.variantId`.

### Round 2 — parity completion (P1)

A5 A7(full committed lifecycle) A8 A9 A10(search/scan) A11 A15 B3 B5 B6 B7 B8 C3 C4 C5 C8
D1 D2 D5 D6(location-aware) E3 E4 E5 E7 F1 F2 F3 G3 G5 G7(per-variant) G8.
Supplier/PO schema: `Supplier`, `PurchaseOrder{number,supplierId,destinationLocationId,status
draft|ordered|partially_received|received|closed|cancelled,expectedAt,paymentTerms,note}`,
`PurchaseOrderItem{variantId,qty,unitCost,receivedQty}`; mark-ordered creates linked Transfer
(originType=supplier) so receiving is one code path (E4). Reservation table for D5 + sweeper
(cron/route hit, no new infra). Counts (B5), bulk editor + inventory CSV (B6/B7) on the
compare-and-set rule.

### Round 3 — completeness (P2/P3)

A12 A13 A14 B2 C6 C9 C10 D3 D7 D8 E6 E8 F4 F5 F6 F7 G2 G6 G8(sell-through) G9 H1 H2.

### Acceptance checks (each round, before claiming done)

1. Two-location store: adjust/transfer/PO-receive/count at each location; available/on-hand/
   committed/incoming arithmetic holds (`onHand = available+committed+unavailable`) after every
   operation; movement ledger replays to current levels.
2. Concurrency: parallel checkouts for last unit at one location → exactly one succeeds;
   bulk/CSV save after a sale → conflict reported, sale not overwritten.
3. Single-location store: no location UI anywhere, checkout/inventory behaviour byte-identical
   to today; existing stores backfilled with stock intact.
4. Cancel/refund/return restocks to origin location; variant rename no longer breaks restock;
   product edit preserves variant IDs, levels and history.
5. Untracked + backorder variants sell at 0 (notify mode labelled), deny mode blocks;
   low-stock email fires once per cooldown; back-in-stock fires on transfer receive.
6. No plan check on any inventory route/UI (grep `plan` in new code = only trial/store-writable
   guard already present); staff read-only default preserved; cross-store IDs 404.

## 4. Sources

Shopify Help Center: inventory states
(https://help.shopify.com/en/manual/inventory-and-locations/fundamentals/inventory-states),
adjusting quantities
(https://help.shopify.com/en/manual/inventory-and-locations/adjusting-inventory/adjusting-inventory-quantities),
adjustment history/reasons, order routing
(https://help.shopify.com/en/manual/fulfillment/setup/order-routing/setting-up-order-routing),
purchase-order receiving via transfers
(https://help.shopify.com/en/manual/inventory-and-locations/purchase-orders/creating-inventory-transfers),
Stocky migration (Stocky unavailable after 2026-08-31; transfers/POs/counts now in admin).
WooCommerce core: Settings → Products → Inventory (manage stock, hold stock minutes default 60,
low threshold default 2, out-of-stock threshold, notifications, stock display format, hide
out-of-stock), per-product/variation track quantity + backorder modes + per-product threshold +
SKU/GTIN + sold individually, Analytics → Stock report; core has **no** multi-location,
transfers, suppliers/POs, barcode scanning or manual-edit audit trail (plugin territory) — the
gap Storvia closes natively, free on all plans.
# 03 — Collections, Search & Filters parity (Shopify + WooCommerce vs Storvia)

Date: 2026-12-24. Audit only — no code edited, no demo store, no secrets.
Rule applied throughout: **every feature below is free on all plans; the platform is free for 1 month, then paid.** No filter/search/collection feature may be plan-gated, app-gated, or sold as an add-on. Minimal text, no explanations under buttons, smooth animation, everything working, settings in Settings.

## Sources

- Shopify: Search & Discovery filters (standard: availability, category, price, product type, tags, vendor; custom: product options, metafields/metaobjects; max 25 filters), storefront + predictive search, typo tolerance, product boosts, search preview/top searches, managing searchability/unlisted — https://help.shopify.com/en/manual/online-store/storefront-search , https://help.shopify.com/en/manual/online-store/storefront-search/search-and-discovery-filters , https://help.shopify.com/en/manual/online-store/storefront-search/search-and-discovery-modify-search , https://help.shopify.com/en/manual/online-store/storefront-search/search-behavior , https://help.shopify.com/en/manual/online-store/storefront-search/managing-searchability
- Shopify collections: manual vs automated/smart (conditions on title, type, vendor, category, tags, price, compare-at, weight, inventory, metafields; all/any; newer model mixes sources/exclusions), per-collection default sort incl. best-selling and manual drag order, `/collections/<handle>` URLs — https://stackapp.ai/guides/shopify-collections , https://ecomify.net/blogs/guides/how-to-create-a-shopify-collection-page-that-converts
- WooCommerce: Product Collection + Product Filters blocks (price slider, rating, attribute, availability, category, brand, tag; active-filter chips/clear; counts; list/chips), catalog sorting (newest, price, sales, rating, manual menu order), category/tag/brand/attribute archives, breadcrumbs, results count, per-page — https://woocommerce.com/document/woocommerce-store-editing/customizing-shop-page-catalog/filter-products/ , https://woocommerce.com/document/woocommerce-store-editing/customizing-shop-page-catalog/product-collection-block/ , https://woocommerce.com/document/woocommerce-store-editing/customizing-shop-page-catalog/
- WooCommerce ecosystem (layered-nav expectation): multi-select faceted filtering (OR within facet, AND across facets), colour swatches, AJAX/no-reload, mobile off-canvas drawer, shareable URL state, load-more/infinite/pagination — https://barn2.com/wordpress-plugins/woocommerce-product-filters/ , https://wordpress.org/plugins/annasta-woocommerce-product-filters/
- Storvia code audited: `prisma/schema.prisma`, `lib/collections.ts`, `lib/search.ts`, `lib/featured-collection.ts`, `lib/variants.ts`, `lib/menus.ts`, `lib/sections.ts`, `components/collections-crud.tsx`, `components/products-crud.tsx`, `components/store-search.tsx`, `components/categories-section.tsx`, `app/s/[storeSlug]/shop/page.tsx`, `app/s/[storeSlug]/search/page.tsx`, `app/api/s/[slug]/search/route.ts`, `app/dashboard/[storeSlug]/collections/page.tsx`, `app/api/dashboard/[slug]/[resource]/route.ts` + `[id]/route.ts`, `app/sitemap.ts`.
- jan specs audited: `~/workspace/side-chats/1da6e9fb-7bef-4758-a43b-fc42d71e507b/shared/settings-search-discounts.md` (batch 18: storefront search/filters), `seo-accounts-nav.md` (collection SEO/slug/sitemap). No jan file is a dedicated collections/search implementation; the rest only mention these words in passing.

## Verdict in one paragraph

Storvia's search is genuinely strong for its size (predictive header search, relevance ranking, did-you-mean, recent searches, collections/pages/posts in results) and manual collections CRUD is complete. The parity gap is **taxonomy + faceting**: a product can be in only **one** collection (`Product.collectionId`, `prisma/schema.prisma:106`), there are **no tags/vendor/product-type/brand/attribute fields at all** on `Product` (schema:102-126), so smart collections, most Shopify standard filters and all WooCommerce attribute/tag/brand filters are impossible until the data model grows. Storefront filtering today is exactly: one collection + on-sale + in-stock (`app/s/[storeSlug]/shop/page.tsx`), with no price range, rating, variant-option, multi-select, pagination, best-selling/rating sort, dedicated collection URL, or seller filter configuration.

Status key: **integrated** = live in code end-to-end · **partial** = exists but materially narrower than Shopify/Woo · **missing** = no code, no spec · **spec-only** = in jan spec, not in code. Priority: P0 = blocks parity/selling at scale, P1 = expected by Shopify/Woo migrants, P2 = polish.

## A. Collections / categories — data model & admin

| # | Feature (Shopify / Woo) | Status | Pri | Evidence |
|---|---|---|---|---|
| A1 | Create/edit/delete collection: title, description, image | integrated | — | `prisma/schema.prisma:90-101` `Collection{id,storeId,title,slug,description,image}`; `components/collections-crud.tsx`; `app/dashboard/[storeSlug]/collections/page.tsx` |
| A2 | Auto slug, de-duplicated per store; slug preview in UI | integrated | — | `app/api/dashboard/[slug]/[resource]/route.ts:118` slugify + `-2` loop; `lib/collections.ts` `previewSlug`; `@@unique([storeId,slug])` |
| A3 | Manual product assignment, bulk checkbox assign/unassign, product filter in picker, move-warning | partial | P1 | `components/collections-crud.tsx:89-91,119-130` + `lib/collections.ts` `assignmentDiff` — but one `PATCH` per product (non-atomic, N requests), and assigning **moves** the product out of its old collection |
| A4 | Product in **many** collections/categories (Shopify: many; Woo: many categories) | missing | P0 | Single-valued `Product.collectionId` (`schema.prisma:106-107`, `onDelete:SetNull`); comment in `lib/collections.ts` admits it |
| A5 | Smart/automated collections: conditions (title/type/vendor/tag/price/compare-at/stock/featured/date), all/any, auto add/remove | missing | P0 | No rules field on `Collection`, no evaluator in `lib/`; only manual assignment exists |
| A6 | Mixed sources: rules + hand-picked + exclusions + sub-collection source (new Shopify model) | missing | P2 | No rules/exclusions/parent in schema |
| A7 | Nested/hierarchical categories + subcategories (Woo core; Shopify via menus) | missing | P1 | No `parentId` on `Collection`; flat list in shop pills |
| A8 | Tags on products (filter, smart rules, search, tag archive) | missing | P0 | No `tags` field on `Product` (`schema.prisma:102-126`); only unrelated `tags` at schema:367 (not product) |
| A9 | Vendor/brand field + brand archive/filter (Shopify vendor; Woo brand) | missing | P1 | No `vendor`/`brand` anywhere in schema |
| A10 | Product type / standard category taxonomy field | missing | P1 | No `productType`/`category` on `Product` (schema:41 category is the store's) |
| A11 | Attributes / options as structured data (size, colour as separate option axes; Woo global attributes `pa_*`) | partial | P0 | `Variant{title,price,stock,sku}` only (`schema.prisma:127-134`); options flattened into title text e.g. `Red / Large` (`lib/variants.ts`) — not facetable reliably |
| A12 | Metafields/custom fields usable as filter + smart-collection condition | missing | P2 | No metafield model in schema |
| A13 | Per-collection default sort (relevance/best-selling/title/price/date/manual) | missing | P1 | No sort field on `Collection`; shop sort is visitor-chosen only |
| A14 | Manual product order inside collection (drag, pin to top/bottom, position number) | missing | P1 | No position column; order = `createdAt desc` (`lib/search.ts`) |
| A15 | Collection visibility: draft/hidden, publish scheduling, sales-channel availability | missing | P1 | `Collection` has no status/visible field; every collection is public (empty ones merely hidden from pills, shop page) |
| A16 | Collection SEO title/meta, editable handle/slug with automatic 301 from old slug | spec-only | P1 | jan `seo-accounts-nav.md:7-8`; code: slug set once at create, PATCH whitelist is `title,description,image` only (`[resource]/[id]/route.ts:9`) |
| A17 | Duplicate collection | partial | P2 | `collections-crud.tsx:98-103` duplicates title/description/image, **not** products or rules |
| A18 | Admin list: search, filter empty/non-empty, sort, product counts, stats pills, storefront link | integrated | — | `lib/collections.ts` `filterCollections`/`collectionStats`; `collections-crud.tsx:31-35,135-160` |
| A19 | Bulk admin actions (bulk delete, bulk assign from products list, bulk edit) | partial | P2 | Bulk assign exists inside collection editor (A3); no bulk delete; products admin filters by collection/status/stock + search/sort (`components/products-crud.tsx:31,136-153`) but no bulk collection change there |
| A20 | Import/export collections (CSV) | missing | P2 | No collection import/export route (product import exists elsewhere) |
| A21 | Collection image upload (not just URL) | integrated | — | `ProductImageField` in `collections-crud.tsx:176`; server image validation `[id]/route.ts:83` |
| A22 | Delete keeps products (unassign, warn with count) | integrated | — | `collections-crud.tsx:107-113`; `onDelete:SetNull` |

## B. Collection / shop storefront pages

| # | Feature | Status | Pri | Evidence |
|---|---|---|---|---|
| B1 | Dedicated collection URL `/collections/<slug>` (Shopify) / category archive (Woo), shareable + indexable | missing | P0 | Only `/s/<store>/shop?collection=<slug>`; no `app/s/[storeSlug]/collections/` route; menus link to query URL (`lib/menus.ts:76`) |
| B2 | Collections index page (all collections grid) | partial | P1 | Homepage `collections` section / `CategoriesSection` cards (`lib/sections.ts:26`, `app/s/[storeSlug]/page.tsx:29`); no standalone `/collections` page |
| B3 | Collection banner: image + description + title on collection page | integrated | — | `shop/page.tsx` `colBanner` block when collection active |
| B4 | Collection pills/tabs with product counts, empty hidden, active kept | integrated | — | `shop/page.tsx` `shownCollections`, pill counts, `aria-current` |
| B5 | Breadcrumbs (Home / Collection / Product) | missing | P2 | No breadcrumb in shop/search/product pages found |
| B6 | Results count ("N products in X matching q"), live region | integrated | — | `shop/page.tsx` count line, `aria-live="polite"` |
| B7 | Featured-collection homepage section: sort, columns, grid/carousel, hide sold-out, view-all, bound-collection hides when empty | integrated | — | `lib/featured-collection.ts`, `components/featured-collection.tsx`, `app/s/[storeSlug]/page.tsx:39-43` |
| B8 | Collection-list section in theme editor; collection in menus (typed link survives slug change) | integrated | — | `lib/sections.ts:25-26`; `lib/menus.ts:13,76` `MENU_LINK_TYPES` includes `collection` |
| B9 | Pagination / load-more / infinite scroll / per-page selector | spec-only | P0 | jan `settings-search-discounts.md:15` "results paginated"; code renders **all** results, hard cap 500 in `lib/search.ts` `searchProducts` (`take:500`) — catalogs >500 silently truncate |
| B10 | Grid/list view toggle, products-per-row control for visitor | integrated | — | `components/catalog-view.tsx` ViewToggle (server links, `?view=list`, filters preserved, 44px) on shop + search (+popular); list = horizontal cards, beats mobile 2-col rule. Per-row count control still absent |
| B11 | Theme template per collection (alternate template) | missing | P2 | One shop template for all |
| B12 | Quick view / quick add from collection grid | partial | P2 | `ProductCard` exists (wishlist-aware); no quick-view found in shop page — verify in `components/product-card.tsx` before claiming |

## C. Filters (faceted / layered navigation)

| # | Feature | Status | Pri | Evidence |
|---|---|---|---|---|
| C1 | Filter by collection/category (single) | integrated | — | `shop/page.tsx` select + pills; `searchProducts({collectionSlug})` |
| C2 | Availability / in-stock filter with count | integrated | — | `shop/page.tsx` `stock=1` pill (count computed pre-filter) |
| C3 | On-sale filter with count | integrated | — | `shop/page.tsx` `sale=1`, `compareAt>price` |
| C4 | Active-filter chips, remove one, clear all, URL-shareable state | integrated | — | `shop/page.tsx` chips + `href()` URL builder (q/collection/sort/sale/stock) |
| C5 | Price range filter (slider + min/max inputs, dynamic bounds) | spec-only | P0 | jan `settings-search-discounts.md:18`; no price param anywhere in shop/search/`lib/search.ts` |
| C6 | Variant-option filters (size/colour) | spec-only | P0 | jan `settings-search-discounts.md:18-19`; blocked by A11 (options are free text) |
| C7 | Rating filter (4★ & up etc.) | missing | P1 | Reviews exist (`schema.prisma:252-266`, approved ratings already loaded in `lib/search.ts`) but no rating filter/sort |
| C8 | Tag / vendor / product-type / category-taxonomy filters | missing | P1 | Blocked by A8–A10 (fields don't exist) |
| C9 | Multi-select within a facet (OR) + AND across facets; multiple collections at once | missing | P1 | Single `collection` string param only |
| C10 | Dynamic facet counts (counts update with other filters applied; hide zero values) | partial | P1 | Counts exist for collection/sale/stock but computed on unfiltered-by-sale/stock set; no per-value counts for any other facet |
| C11 | Seller-configured filters: choose/reorder/rename filters, value grouping, swatches (Shopify Search & Discovery; Woo filter block settings) | missing | P1 | Filters hard-coded in `shop/page.tsx`; nothing in Settings |
| C12 | Mobile filter drawer (first-tap working), collapsible filter groups, in-filter search for long value lists | spec-only | P1 | jan `settings-search-discounts.md:20` "mobile filter drawer first-tap working"; code has inline form + pills only |
| C13 | AJAX filtering without full page reload, back/forward history sync | missing | P2 | Plain GET form + `Link` navigation (server-rendered; acceptable, but not Woo-AJAX/Shopify-instant) |
| C14 | Filter behaviour settings: hide out-of-stock by default, hide empty values, price in buyer's market currency | missing | P2 | No settings; currency is theme currency only (`shop/page.tsx` `t.currency`) |
| C15 | Filters also on search-results page (same facet set) | partial | P1 | `search/page.tsx` has collection + sort only — no sale/stock/price facets, unlike shop |

## D. Sorting

| # | Feature | Status | Pri | Evidence |
|---|---|---|---|---|
| D1 | Relevance (best match) on search; newest default on shop | integrated | — | `lib/search.ts` scoring; `shop/page.tsx` sort whitelist |
| D2 | Price low→high, high→low; title A–Z | integrated | — | `lib/search.ts` `price-low/price-high/title` |
| D3 | Title Z–A; oldest first | integrated | — | `CATALOG_SORTS` in `lib/search.ts`, rendered by both shop + search selects |
| D4 | Best-selling sort | integrated | — | `lib/search.ts` groupBy OrderItem quantity (cancelled/refunded excluded), one query, only when chosen |
| D5 | Rating sort (highest rated) | integrated | — | `ratingOf` avg→count→relevance; rating also a relevance tie-break |
| D6 | Featured/manual sort on shop page | partial | P2 | Explicit Featured sort shipped; manual position still absent (A14) |
| D7 | Discount-% sort, recently-updated sort | partial | P2 | Discount-% shipped; recently-updated not offered |

## E. Search

| # | Feature | Status | Pri | Evidence |
|---|---|---|---|---|
| E1 | Predictive/autocomplete header search: debounced, thumbnails, price/compare-at, sold-out, collection label, term highlighting, keyboard nav, ARIA combobox/listbox, skeleton, error fallback | integrated | — | `components/store-search.tsx` (220ms debounce, AbortController); `app/api/s/[slug]/search/route.ts` top 8 |
| E2 | Recent searches per store (localStorage, remove one, clear all) | integrated | — | `store-search.tsx` `sv-recent-search-<slug>`, max 6 |
| E3 | Full search page: relevance-ranked products + matching collections/pages/blog posts | integrated | — | `app/s/[storeSlug]/search/page.tsx`; `lib/search.ts` `searchExtras` (5 each) |
| E4 | Multi-term AND matching across title, description, SKU, slug, collection, variant title/SKU; relevance weights (exact title > prefix > term > SKU > collection > description), featured/stock tie-breaks | integrated | — | `lib/search.ts` `termWhere`/`scoreProduct` |
| E5 | Did-you-mean on zero results (edit distance) + popular-products fallback + "search all collections" escape | integrated | — | `lib/search.ts` `suggestQuery`; `search/page.tsx` popular (featured+newest, 8) |
| E6 | True typo tolerance in matching (misspelling still returns products, Shopify core) | integrated | — | Zero-result query retries once typo-corrected (`searchProductsDetailed`), labelled "showing results for X" on shop/search/header; transpositions = 1 edit, vocab incl. tags/vendor/type/collection/variants. Also fixed Postgres case-sensitive `contains` (mode:'insensitive' everywhere) |
| E7 | Stemming / singular-plural, stopwords, synonyms (seller-defined) | partial | P1 | Singular/plural variants + stopwords + diacritic folding in `lib/search.ts`; seller synonyms still absent (Phase 3) |
| E8 | Semantic/natural-language search (Shopify AI) | missing | P2 | Explicit non-goal for minimal plan; synonyms (E7) cover most value free |
| E9 | Search syntax (field queries, quotes, AND/OR/NOT, wildcards) | missing | P2 | Terms are plain AND substrings, max 8 terms/100 chars (`SEARCH_MAX_Q`) |
| E10 | Product boosts / pinning / burying per search term; search preview in admin | missing | P1 | No boost config; `featured` flag is the only lever |
| E11 | Seller settings: result types shown, out-of-stock hide/demote, popular searches shown when empty | missing | P1 | Hard-coded; out-of-stock only +1 score demotion for in-stock |
| E12 | Hide from search: unlisted status / `seo.hidden` (in collection, not in search; or fully hidden) | partial | P1 | Only `status='active'` gate (`lib/search.ts`) — draft hides everywhere; no search-only hiding |
| E13 | Searchable fields parity: tags, vendor, product type, barcode | partial | P2 | Tags/vendor/type now searched + scored (fields landed); barcode not in schema |
| E14 | Search analytics: top searches, zero-result searches, clicks/sales attribution (Shopify Search preview, 90-day top 50) | missing | P1 | No search-query logging; `lib/store-analytics.ts`/`analytics-funnel.ts` have no search terms |
| E15 | Popular/trending searches suggestions before typing | partial | P2 | Recent searches (E2) only; no store-wide popular terms (needs E14) |
| E16 | Suspended store excluded from search API; unknown collection/sort params ignored safely | integrated | — | `app/api/s/[slug]/search/route.ts` 404 on suspended; shop/search validate params against real collections |
| E17 | Rate limiting / abuse protection on public search API | integrated | Shared DB limiter 120/min per IP+store (`app/api/s/[slug]/search/route.ts`, `lib/auth-guard.ts sharedRateLimited`) | — | Keep; middleware per-IP baseline also applies. |
| E18 | Search performance at scale: indexed/FTS search instead of `contains` scans + in-JS scoring of up to 500 rows | partial | P1 | `lib/search.ts` fetches ≤500 (or take×4) then scores/sorts in JS; fine for small catalogs, wrong results beyond cap (B9) |
| E19 | Voice/image search | missing | P2 | Neither Shopify core nor Woo core; skip |

## F. SEO & discovery plumbing

| # | Feature | Status | Pri | Evidence |
|---|---|---|---|---|
| F1 | Shop page metadata, `noindex` when `?q=`, ItemList JSON-LD | integrated | — | `shop/page.tsx` `generateMetadata` + `itemListJsonLd` (`lib/seo.ts:392`) |
| F2 | Search page `noindex` | missing | P1 | `search/page.tsx` metadata has no robots/noindex (shop does it for q — inconsistent) |
| F3 | Collection URLs in sitemap | spec-only | P1 | jan `seo-accounts-nav.md:10`; `app/sitemap.ts` emits store/shop/blog/policies/products/pages/posts — **no collections** |
| F4 | Canonical handling for filtered/sorted URLs (avoid duplicate indexation) | partial | P2 | `buildMetadata` used on shop; filtered variants not explicitly canonicalised in shop page — verify in `lib/seo.ts` before claiming |
| F5 | WebSite SearchAction structured data | integrated | — | `lib/seo.ts:289` `urlTemplate …/search?q={search_term_string}` |
| F6 | 404 with search + popular products | spec-only | P2 | jan `seo-accounts-nav.md:14`; not verified in this audit's files |

## G. Plan gating check (rule compliance)

| # | Check | Status | Evidence |
|---|---|---|---|
| G1 | No plan/app gate on collections, search, filters, sort | integrated | Grep for plan/gate/upgrade in `lib/search.ts`, `lib/collections.ts`, shop/search pages, `collections-crud.tsx`: no hits. Only unrelated `hasApp` for wishlist/recently-viewed on shop page. **Keep it this way** — new facets/smart rules/analytics in the plan below must not check plan; only the 1-month-free → paid platform state applies. |

## Counts

- Integrated: A1, A2, A18, A21, A22, B3, B4, B6, B7, B8, C1–C4, D1, D2, E1–E5, E16, F1, F5, G1 (27)
- Partial: A3, A11, A17, A19, B2, B12, C10, C15, D6, E6, E12, E15, E18, F4 (14)
- Spec-only (jan, not shipped): A16, B9, C5, C6, C12, D4, F3, F6 (8)
- Missing: the rest (~38), dominated by A4/A5/A8 (many-collections, smart rules, tags) which block C6–C9.

---

## Exact minimal implementation plan

Principles: reuse `lib/search.ts` + shop page as the single catalog engine (shop, collection, search all call it); no new service, no paid search provider; URL params are the state (shareable, back-button safe); minimal text UI (chips/pills/drawer, no helper paragraphs); all free on all plans.

### Phase 1 — no schema change (ship first; closes B9, C5, C7, C15, D3–D5, F2, F3, E17, B1)

1. `lib/search.ts`: extend `searchProducts(storeId, q, opts)` opts with `minPrice?, maxPrice?, minRating?, sale?, inStock?, variantTerm?, page?, perPage?` and sorts `title-desc|oldest|best-selling|rating|featured`. Apply price/sale/stock in the Prisma `where` (not post-filter in page); rating from already-included approved reviews (avg, require ≥1 review for `minRating`); best-selling via one `prisma.orderItem.groupBy({by:['productId'],_sum:{quantity:true}})` for the store, joined in JS. Return `{products, total}` (keep old array return behind a wrapper or update the 3 callers: shop, search, search API). Remove the silent 500 cap for paginated calls: `skip/take` after scoring only when `q` present; when no `q`, push sort+pagination into Prisma `orderBy/skip/take` + `count`.
2. URL contract (shop + search + collection pages, identical): `q, collection, sort, sale=1, stock=1, min, max, rating, variant, page, per` (per ∈ 12/24/48, default 24). Invalid values ignored like today. Chips for every active param; clear-all resets to bare path.
3. `app/s/[storeSlug]/shop/page.tsx`: add price min/max inputs + rating pills (4★+, 3★+) + variant-term pills derived from distinct variant titles of the current result set (split `Red / Large` on `/`, trim, dedupe, cap 30, with counts) in a mobile drawer (`<details>`-style or existing modal-drawer component — first tap must work) that is a sidebar on desktop; pagination links preserving params; sort select gains Best selling / Rating / Oldest / Title Z–A.
4. `app/s/[storeSlug]/search/page.tsx`: same facet bar + pagination (extract shared `components/catalog-filters.tsx` used by shop/search/collection); add `robots:{index:false}` to metadata (F2).
5. New routes reusing the shop component: `app/s/[storeSlug]/collections/page.tsx` (index grid, counts, image) and `app/s/[storeSlug]/collections/[collectionSlug]/page.tsx` (banner + same filters/sort/pagination, collection fixed). Keep `shop?collection=` working; point `lib/menus.ts:76`, categories section, featured view-all, and search extras at `/collections/<slug>`.
6. `app/sitemap.ts`: add collection URLs (`/s/<slug>/collections/<cslug>`, priority 0.7) for active stores, capped like products.
7. `app/api/s/[slug]/search/route.ts`: apply existing `lib/rate-limit.ts` per IP+store; keep response shape.
8. Tests: unit `scoreProduct`/param parsing; integration: price+rating+sale combined, page 2 preserves filters, >500-product store paginates correctly, collection route 404s on unknown slug, search page noindex, sitemap contains collection.

### Phase 2 — taxonomy schema (closes A4, A7, A8–A11, A13–A15; unlocks C8/C9)

Migration (additive, backfilled, no data loss):
- `Product`: add `tags String @default("")` (comma list, normalised lowercase), `vendor String @default("")`, `productType String @default("")`, `searchHidden Boolean @default(false)` (E12).
- New join `ProductCollection{productId, collectionId, position Int @default(0), pinned Boolean @default(false), @@id([productId,collectionId]), @@index([collectionId,position])}`; backfill from `Product.collectionId`; keep `collectionId` as "primary collection" during transition, then read from join everywhere (`lib/search.ts` collection filter, shop counts, featured section, product page related).
- `Collection`: add `parentId String?` (self-relation, A7), `visible Boolean @default(true)` (A15), `defaultSort String @default("new")` (A13), `seoTitle/seoDescription String @default("")` (A16), `position Int @default(0)` (collection list order).
- `Variant`: add `option1/option2 String @default("")` + `Product.optionNames String @default("")` (e.g. `Size,Colour`); backfill by splitting existing titles on `/`. Dashboard variant editor keeps `Title | Price | Stock | SKU` lines, gains optional option-names field. This makes C6 real facets instead of text pills.
- Admin: product form gains tags/vendor/type/search-hidden; collections CRUD assignment becomes many-to-many with **one** bulk endpoint `POST /api/dashboard/[slug]/collections/[id]/products {add:[],remove:[]}` in a transaction (fixes A3 N-PATCH); drag order in collection editor writes `position` (A14); duplicate copies memberships (A17).
- Storefront: multi-collection filter `collection=a,b` (OR), tag/vendor/type facet groups with dynamic counts (counts computed with all *other* facets applied — one grouped query per facet over the filtered id set), subcategory pills when collection has children, breadcrumbs Home/Collection (B5).
- Slug edit + 301: allow `slug` in collection PATCH whitelist; store old slug in new `CollectionRedirect{storeId,fromSlug,toSlug}`; collection route checks redirect table → `permanentRedirect`. (A16, jan seo spec.)

### Phase 3 — smart collections + seller filter/search config (closes A5, C11, E7, E10, E11)

- `Collection.rulesJson String @default("")`: `{match:"all"|"any", conditions:[{field:"tag|vendor|type|title|price|compareAt|stock|featured|createdDays", op:"is|contains|gt|lt|eq", value}], includeIds:[], excludeIds:[]}`. Evaluator `lib/collection-rules.ts` resolves membership **on read** (no cron, always current): manual join ∪ rule matches ∪ includeIds − excludeIds. Cap 60 conditions (Shopify parity), validate server-side. Admin UI: condition rows with minimal labels, live count preview via `POST …/collections/preview`.
- Store settings (Settings page, one "Search & filters" card): `Store.searchSettingsJson` — enabled filter groups + order + labels, hide-out-of-stock default, result types in predictive search, synonyms (`shoes=sneakers, trainers` lines), boosts (`term → productIds` pin to top). `lib/search.ts` applies synonyms by expanding terms (OR within synonym group), boosts after scoring, `searchHidden` exclusion. All free, all plans.
- Typo tolerance in matching (E6): if AND-match returns 0, retry with each term expanded to closest catalog words (reuse `suggestQuery` edit-distance, distance ≤2) and label results with the corrected query — no new dependency.

### Phase 4 — search analytics (closes E14, E15)

- `SearchQueryLog{id, storeId, q, results Int, createdAt, @@index([storeId,createdAt])}`; log on search page + predictive "see all" (not every keystroke), q truncated/lowercased, no IP/user stored. Admin card in Analytics: top searches 30/90d, zero-result searches (feeds synonyms), popular searches shown in empty predictive panel. Prune >180 days in existing cleanup if present; else cap read window only.

### Explicit non-goals

Semantic/AI search (E8), search syntax (E9), metafield filters (A12 — revisit only if sellers ask; tags/vendor/type/options cover Shopify-standard + Woo core), AJAX-only filtering (C13 — server GET keeps shareable URLs and first-tap reliability; add `prefetch` instead), voice/image search (E19), per-collection templates (B11), plan-gating anything above.

### Acceptance (per phase, seller-visible)

P1: filter by price+rating+sale together, share URL, open on phone, same results; page 2 keeps filters; collection has its own URL in sitemap + menu; best-selling sort reflects real orders. P2: one product in 3 collections appears in all 3; removing from one keeps others; size+colour facets show correct counts. P3: tag a new product → it appears in smart collection with no manual step; synonym search finds boosted product first. P4: zero-result term appears in admin list; adding it as synonym makes it return products. Throughout: no plan check added; trial-expired behaviour unchanged (platform-level, not per-feature).
# 04 — Orders, Fulfilment & Shipping Labels: Shopify + WooCommerce parity audit

Date: 2026-12-24. Scope: orders list/detail, order editing/drafts, fulfilment
(partial/split/hold/bulk/batch), tracking, shipping labels (buy/print/void/
reprint/return), packing slips/pick lists/invoices, packages/weight, couriers,
returns/refunds/exchanges, notifications, COD fulfilment, permissions, API.
No code was edited for this audit. No demo store. Rule applied throughout:
**every feature below is included on all plans; free is 1 month only, then the
seller must buy a plan — no feature is plan-gated, ever.** Carrier postage/COD
fees charged by a courier are the seller's own courier cost, not a Storvia plan
gate, and must be labelled as such.

Status key: **integrated** = live code path end-to-end (schema + API + UI);
**partial** = some layer exists but the seller/customer cannot complete the job;
**missing** = no code; **spec-only** = written spec exists (jan batch,
`modules/`, `enhancements/`) but is not in `app/ lib/ components/ prisma/`.

## 1. Verdict in one paragraph

Storvia today has a single-status order (`pending → confirmed → shipped →
delivered`, plus `cancelled/refunded/returned`), a searchable/filterable orders
list with inline status change, an order detail page, CSV export, a
privacy-safe customer tracking page, checkout stock decrement with
restock-on-cancel, a basic whole-order refund/return recorder, shipping
zones/rates at checkout, and editable email templates. It has **no fulfilment
object at all**: no shipments, no partial/split fulfilment, no carrier, no
tracking number, no shipping label (manual or courier-booked), no packing
slip/pick list/invoice print, no bulk actions, no draft/manual orders, no
order timeline events, no tags/views/archive, no returns workflow, and the
shipped/delivered/cancelled emails are never sent. Both Shopify and current
WooCommerce treat fulfilment as a first-class object separate from order and
payment status; that one missing model is the root of ~70% of the gaps below.
Fix order: (1) Fulfilment/Shipment + OrderEvent schema, (2) manual tracking +
printable label/packing slip/invoice (works with zero courier accounts — the
Pakistan COD reality), (3) bulk fulfil/print, (4) draft/manual orders + order
editing, (5) returns, (6) courier API booking (jan batch 19) on top of the
same shipment model.

## 2. What Storvia actually has today (evidence)

- **Schema** (`prisma/schema.prisma`): `Order` has one `status` string,
  `paymentMethod`, `paymentStatus`, totals as Float, `note`, name/email/phone/
  address/city, currency/marketCountry. `OrderItem` snapshots title/variant/
  price/quantity only — no SKU, weight, variantId, fulfilledQty. There is **no**
  Fulfilment, Shipment, Label, Return, OrderEvent/Note, DraftOrder, Package or
  Location model. Product/Variant have no weight/dimensions/HS code.
- **List** (`app/dashboard/[storeSlug]/orders/page.tsx`, `lib/orders-list.ts`):
  status tabs with counts, search (number/name/email/phone/city), 4 sorts,
  20/page pagination, revenue/AOV/awaiting stat cards, inline status select
  (`components/order-status-select.tsx`, cancel confirm + Undo toast),
  owner/admin CSV export. No checkboxes, no bulk anything, no date/payment/
  fulfilment filters, no saved views, no tags, no item titles/images in rows.
- **Detail** (`app/dashboard/[storeSlug]/orders/[id]/page.tsx`,
  `components/order-detail-status.tsx`, `lib/order-detail.ts`): items, totals
  (+ mismatch warning), customer card (mailto/tel), note display, guided next
  status buttons + manual status select, derived 4-step timeline with **no
  per-status timestamps** (comment in `lib/order-detail.ts:39-41` admits this),
  refund/return form for owner/admin. No print, no edit form, no tracking
  fields, no timeline events, no resend email, no duplicate.
- **Status API** (`app/api/dashboard/[slug]/[resource]/[id]/route.ts:10,25,78-79,109-140`):
  PATCH allowlist `status,note,paymentMethod,name,email,phone,address,city`
  (staff: `status,note` only); refunded/returned blocked via PATCH; cancel
  restocks + restores discount/gift-card in a transaction; un-cancel
  re-decrements with stock/discount guards; cancelling shipped/delivered is
  owner/admin (RTO). Any forward/backward jump is allowed (no flow enforced
  server-side). No email is sent on any status change.
- **Checkout** (`app/api/s/[slug]/checkout/route.ts:105-128`): transactional
  conditional stock decrement, duplicate-order guard (2 min), order +
  confirmation email + seller new-order email. Shipping fee from zones/markets
  but `quoteShipping` is called **without weightKg**, and the chosen
  zone/rate/estimate are returned to the browser, **not stored on the order**.
- **Tracking** (`app/api/s/[slug]/track/route.ts`, `lib/order-tracking.ts`,
  `components/order-tracking.tsx`): order number + checkout email, rate-limited,
  no-enumeration error, privacy-safe DTO (no address/phone), auto-refresh,
  COD reminder. Shows only the derived status timeline — no carrier, tracking
  number/link, shipment items, or delivery estimate.
- **Refunds** (`lib/refunds.ts`, `app/api/dashboard/[slug]/orders/[id]/refund/route.ts`,
  `components/order-refund.tsx`): owner/admin, amount ≤ total, reason required,
  optional/forced restock, audit note appended to `order.note` + activity log,
  concurrency guard. But it flips the **whole order** to refunded/returned in
  one shot: no per-item quantities, no cumulative/partial refunds, no
  `refundedMinor`, no paymentStatus update, no provider refund, no customer
  email, no credit note. Honest copy: "Storvia does not move COD money."
- **Shipping setup** (`lib/shipping-zones.ts`, `components/shipping-zones-editor.tsx`,
  `lib/store-settings.ts:16-18,48-52`): zones by city/country, flat/per-kg/
  order-value rates, free-over threshold, delivery estimate text, quote tester.
  No packages, origin/return address, local pickup/delivery, carrier accounts.
- **Email templates** (`lib/email-templates.ts:13-46,138-151`): editable
  confirmation/shipped/delivered/cancelled templates with `{{tracking_info}}`
  variable — but grep shows `sendStoreTemplate` is only ever called for
  `order_confirmation` at checkout. Shipped/delivered/cancelled are dead
  templates until status changes send them.
- **Permissions**: plain staff = fulfilment only (status+note), exports/refunds
  owner/admin, enforced server-side (resource routes above). Good base.
- **Spec-only assets already in repo**: `modules/10.md` (full Fulfilment/
  FulfilmentItem/OrderEvent schema + service spec — not integrated),
  `enhancements/098.md` (packing-slip print route spec — not integrated),
  jan batch 19 couriers (`courier-urdu.md`: TCS/Leopards/PostEx/Trax/M&P
  booking, AWB label PDF, status sync, COD remittance), jan batch 17
  (COD confirmation/refusal, shipped+tracking email), jan batch 13
  (per-item partial refunds, customer return requests), jan batch 23
  (local pickup, delivery estimate at checkout). `pov200/agent-049/051/055/111.md`
  independently flag: "shipped captures no courier/tracking, no print slip."

## 3. Exhaustive feature table

Priority: P0 = blocks daily selling/fulfilment; P1 = parity must-have;
P2 = depth; P3 = later/enterprise. "Plan" column omitted deliberately: all
rows = all plans, free month 1 only.

### 3.1 Orders list & finding work

| # | Feature (source) | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| 1 | Orders list: search, status tabs+counts, sort, pagination (S+W) | integrated | `orders/page.tsx`, `lib/orders-list.ts:4-53` | — | Keep. |
| 2 | Separate payment status + fulfilment status columns/filters (S+W) | partial | `paymentStatus` in schema, never shown/filtered; no fulfilment status exists | P0 | Add derived `fulfilmentStatus` (see §4 schema); list columns Payment / Fulfilment; filters in `lib/orders-list.ts` params + where. |
| 3 | Filters: date range, payment method/status, channel, tag, product, city/country, total range (S+W) | partial | only `q`+`status` (`orders-list.ts:26-32`) | P1 | Extend `OrdersListParams` + `ordersWhere`; GET form fields; reuse in export. |
| 4 | Saved views / custom tabs (S) | missing | fixed status tabs only | P2 | `settings.orderViews[] {name,query}` JSON; tab row renders saved views; save current filter button. No schema change. |
| 5 | Order tags + bulk tag/untag, filter by tag (S) | missing | no tags field | P1 | `Order.tags String @default("[]")` JSON; detail tag editor; list filter; bulk add/remove. |
| 6 | Bulk select + bulk actions: fulfil, mark in-progress/on-hold/unfulfilled, capture payment, archive/unarchive, cancel, print slips/labels, tag (S; W: status bulk + trash) | missing | no checkboxes in list; single-row select only | P0 | Checkbox column + select-all-page; `POST /api/dashboard/[slug]/orders/bulk {ids≤250,action,payload}` reusing single-order services in per-order transactions; result summary (done/skipped+reason). |
| 7 | Archive/unarchive orders (S) | missing | no `archivedAt` | P1 | `Order.archivedAt DateTime?`; default list excludes archived; bulk + detail action; unarchive. |
| 8 | Delete order (S: only cancelled/archived drafts etc.; W: trash) | missing | no delete route for orders | P2 | Owner-only, only cancelled + archived, hard delete + event log retained in ActivityLog; confirm dialog. Never delete paid/fulfilled. |
| 9 | Row richness: item titles/thumbnails, phone, address city, risk/COD flags (S+W) | partial | rows show count only (`orders/page.tsx` Items cell) | P1 | Include first item title+image (needs OrderItem image snapshot or product join), phone, COD pill. |
| 10 | Orders CSV export (filtered) (S+W) | integrated | `[resource]/route.ts:57-60`, owner/admin, formula-safe | — | Add columns when schema grows: paymentStatus, fulfilmentStatus, tracking, tags, archived. |
| 11 | Order import (migration CSV) (S apps/W importers) | integrated | `POST import-orders`: Storvia/Shopify/Woo, preview, dedupe by number (skip/update), channel=import, original date, customer link/create, no stock decrement unless opted in | — | — |
| 12 | Fulfilment queue view: unfulfilled/partial/on-hold, oldest first, SLA age (S Unfulfilled tab; W fulfilment column) | partial | `pending` count stat only | P0 | Default saved view "To fulfil" = fulfilmentStatus in (unfulfilled,partial) + not on hold, sort oldest; age badge (>24h amber). |

### 3.2 Order detail, editing, drafts, manual orders

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| 13 | Detail: items snapshot, totals, customer, payment, note (S+W) | integrated | `orders/[id]/page.tsx` | — | Add SKU/weight/image snapshot columns to OrderItem at checkout. |
| 14 | Timeline: every event timestamped (created/paid/fulfilled/shipped/delivered/cancelled/refund/note/email) + staff comments + attachments (S timeline; W order notes system/private/customer) | partial | derived steps, no timestamps (`order-detail.ts:39-55`); single `note` string | P0 | `OrderEvent` model (§4); write event in every mutating service; detail timeline UI; comment box (private default, "email customer" toggle). |
| 15 | Internal notes vs customer note, multiple notes (W 3 note types; S timeline comments + order note) | partial | one `note` mixes checkout note, COD fee, refund audit lines | P0 | Customer note stays `Order.note`; internal = OrderEvent type `note`; stop appending audit text into `note`. |
| 16 | Edit shipping/billing address, contact, note after order (S+W) | partial | PATCH allowlist allows it, **no UI** | P1 | Detail "Edit" form → existing PATCH; address validation (phone format, city required); event logged; warn if label already bought. |
| 17 | Edit line items: add/remove/qty/price, custom item, shipping fee, discount — with balance due/refund (S order editing; W edit in pending/on-hold) | missing | PATCH allowlist explicitly blocks money fields | P1 | `POST .../orders/[id]/edit` owner/admin, only before first fulfilment (or unfulfilled lines); server recompute totals minor units; stock delta transactional; difference → paymentStatus `partially_paid`/`refund_due`; event + customer email. |
| 18 | Draft orders: create, save, duplicate order/draft, invoice email with pay link, reserve inventory, mark paid, convert to order (S; W manual order + payment link) | missing | no draft model/UI; POST orders resource unknown | P1 | Reuse `Order` with `status='draft'`, `source='manual'`, number assigned on conversion; builder UI (product picker, custom item, discount, shipping, customer); invoice email via existing templates + signed pay link to checkout; reserve = decrement on convert (option: on reserve). |
| 19 | Manual/phone/WhatsApp order entry incl. COD (W Add order; S draft) | missing | checkout only | P0 (PK) | Same as #18 with one-screen quick form + "Create COD order" (status pending, no payment link). This is how PK sellers actually sell. |
| 20 | Duplicate/reorder (S duplicate; W reorder for customer) | missing | — | P2 | Detail button → creates draft with same lines/customer; customer account "Buy again" adds to cart. |
| 21 | Resend confirmation/invoice email; send invoice (S+W) | missing | templates exist, no resend action | P1 | Detail actions → `sendStoreTemplate(order_confirmation)`; log OrderEvent email sent/failed. |
| 22 | Contact customer from order: mailto/tel/WhatsApp deep link with prefilled summary (S contact; jan batch 17) | partial | mailto/tel links only | P1 | Add `wa.me` link with order number/total/status text; tel link exists. |
| 23 | Fraud/risk flags, duplicate & refusal history per phone (S risk; jan 17) | spec-only | jan `cod-inventory-email.md`; checkout dup guard only | P1 | Query past orders by phone: refused/cancelled count → warning pill on detail+list; never auto-block. |
| 24 | Payment capture / mark paid / payment terms / partial payments (S; W status+gateway) | partial | `paymentStatus` set at checkout, no UI/API to change | P1 | Detail payment card: Mark paid (method+amount+note), record partial payment; `OrderPayment` rows or JSON ledger; COD collected on delivery sets paid. |
| 25 | Order metafields/custom attributes (S; W order meta) | missing | checkout note only | P3 | `Order.attributes` JSON; checkout fields config later. Skip until asked. |

### 3.3 Fulfilment core

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| 26 | Fulfilment/shipment object per parcel: items+qtys, status, carrier, tracking, dates (S fulfilments; W Order Fulfillments core beta) | spec-only | `modules/10.md` spec; no model in `prisma/schema.prisma` | P0 | §4 schema: `Fulfilment` + `FulfilmentItem`; derived order fulfilmentStatus recomputed in-transaction. |
| 27 | Partial fulfilment: ship some items/qty now, rest later; order shows partially fulfilled (S+W) | missing | whole-order `shipped` only | P0 | Fulfil dialog: per-line qty steppers capped at unfulfilled; creates fulfilment; remainder stays in queue. |
| 28 | Split / merge fulfilments (S) | missing | — | P2 | Split = create second draft fulfilment moving lines; merge = combine two draft fulfilments same location. Only after #26. |
| 29 | In-progress (picking/packing) state (S; W draft fulfilment) | missing | `confirmed` is closest | P1 | Fulfilment status `draft/in_progress` before shipped; bulk mark in-progress; queue filter. Map legacy `confirmed` → in-progress display. |
| 30 | Hold fulfilment with reason (fraud/stock/address/COD unconfirmed), release (S holds; W on-hold order) | missing | — | P1 | `Fulfilment.holdReason` + order-level hold flag; held excluded from queue/bulk; release action; event. COD unconfirmed = auto-hold until confirmed (jan 17). |
| 31 | Cancel fulfilment (back to unfulfilled), void label first if bought (S) | missing | status can jump backwards silently | P1 | Fulfilment cancel action; restock only if never shipped; event; customer email optional. |
| 32 | Automatic fulfilment setting (digital/auto) + fulfilment location assignment (S; W auto-fulfil digital/virtual) | missing | — | P2 | Settings toggle: auto-fulfil on paid / digital-only orders; single location default (multi-location P3, §3.7). |
| 33 | Scheduled fulfilment date / pre-order (S) | missing | — | P3 | `Fulfilment.scheduledAt`; queue hides until date. |
| 34 | Pick list (aggregated by product/SKU across orders) (S batch pick; W via extensions) | partial (engine+component+tests Dec 25, not mounted — see addendum) | — | P1 | Print route: selected orders → aggregate lines by SKU/title, qty, order refs; checkbox column for picking. |
| 35 | Batch fulfilment workflow pick→print→pack, scan-to-verify barcode (S batches ≤250) | missing | — | P2 | Batch = saved selection + step checklist reusing #34/#38/#40 print routes; scan verify = input matching SKU/order number. No new model needed v1: batch id in URL/session. |
| 36 | Barcode/QR on label & packing slip; scan order to open (S POS/scan) | missing | — | P2 | Render Code128/QR of order number server-side as inline SVG (no external service) on label/slip; dashboard search accepts scan. |

### 3.4 Shipping labels & documents

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| 37 | Manual shipping label print (seller's own courier/self-delivery): from/to, phone, COD amount, order no, items, weight — 4×6 thermal + A4 (S print docs; W label formats) | missing | no print route at all | P0 | `app/dashboard/[storeSlug]/orders/labels/page.tsx?ids=` print-CSS route (like `enhancements/098.md` pattern), store origin from settings, COD amount big, barcode #36. Works day one, zero courier account. |
| 38 | Packing slip print single+bulk, prices hidden option (S+W) | spec-only | `enhancements/098.md` complete spec, not in app | P0 | Implement 098 as written (≤50 ids, store-scoped, prices=0 default, COD shown). |
| 39 | Invoice print/PDF + credit note (S invoice; W core lacks, extensions) | missing | plan Invoice model is billing-only | P1 | Print route `orders/[id]/invoice` from order snapshot + store tax id; browser print-to-PDF v1 (no PDF lib); credit note from refund record #55. |
| 40 | Buy courier label / book shipment: rate quote → confirm → AWB + label PDF + tracking auto-added (S Shopify Shipping; W WooCommerce Shipping; jan 19 PK couriers) | spec-only | jan `courier-urdu.md` | P1 (PK P0-adjacent) | §5: provider interface `lib/couriers/*` (TCS, Leopards, PostEx, Trax, M&P), seller credentials encrypted like `StorePaymentConnection`, quote/book/cancel/track; label URL stored on Fulfilment; manual fallback always. Start with ONE courier + manual, interface for rest. |
| 41 | Bulk buy/print labels ≤250, bulk print slips (S; W labels one-by-one) | missing | — | P1 | Bulk action → labels print route with all ids; courier bulk book loops with per-order success/failure report, never fake-booked. |
| 42 | Void/cancel unused label + refund; reprint label (S void/reprint; W refund ≤30d unused) | missing | — | P1 | Fulfilment label state `bought/voided`; provider cancel call; reprint = same label URL/print route; event logged. |
| 43 | Return label: create, send link to customer, pay-on-scan where courier supports (S; W return labels) | missing | — | P2 | Return flow #56 generates label via same provider interface or manual label print; email link signed. |
| 44 | Packages: saved box sizes/weights, default package, per-product package (S; W custom/carrier packages) | partial (engine+tests Dec 25, not persisted/mounted — see addendum) | no package/weight anywhere | P1 | `settings.packages[] {name,l,w,h,weightKg,default}` JSON; product `weightKg` + dimensions fields; label/quote prefill total weight = items+package, editable. |
| 45 | Product weight/dimensions, HS code, country of origin (S; W weight/dims) | missing | Product/Variant schema has none; per-kg rates therefore dead at checkout | P1 | Add `weightKg Float?`, `hsCode`, `originCountry` to Product (+variant weight); pass summed weight to `quoteShipping` in checkout; customs form uses HS. |
| 46 | Customs forms / commercial invoice for international (S; W customs step) | missing | — | P2 | Print route from fulfilment items (description, qty, value, HS, origin); only when marketCountry ≠ origin. |
| 47 | Shipping labels page: all labels, status, manifest/SCAN form, schedule pickup (S labels page; W SCAN/pickup) | missing | — | P2 | Dashboard Shipping page listing fulfilments with label state; manifest = print list of today's AWBs; pickup request via provider where supported, else phone/WhatsApp link. |
| 48 | Label/document templates customization (logo, store name, hide prices, note) (S templates) | missing | — | P2 | Settings: logo/name/return address/phone on documents, packing-slip note text, label size default. JSON settings. |
| 49 | Address validation + suggested correction; courier city list (S; jan 19) | missing | free-text city/address | P1 | Phone format check PK+intl; city dropdown from courier list when booking; warn (not block) on missing phone/postal. |
| 50 | Origin/ship-from + return address settings (S locations; W origin addresses) | missing | store settings have no address | P0 | Settings → Shipping: ship-from name/address/city/phone, return address same-or-different. Required by #37/#40. JSON settings, no schema. |

### 3.5 Tracking & customer communication

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| 51 | Carrier + tracking number + tracking URL per shipment, add/edit after shipping (S; W 70+ providers/manual) | missing | no fields; template sample text only (`email-templates.ts:86`) | P0 | On Fulfilment (§4); carrier presets PK+intl with URL templates (`lib/carriers.ts`: TCS/Leopards/PostEx/Trax/M&P/DHL/FedEx/UPS/USPS/custom); edit action + optional customer email. |
| 52 | Shipped/delivered/cancelled/out-for-delivery emails actually sent, per fulfilment, with tracking link; notify toggle (S; W fulfilment emails) | partial | templates exist, never sent (grep §2) | P0 | In fulfilment/status services: `sendStoreTemplate(order_shipped, tracking_info=carrier+number+url)`; delivered/cancelled likewise; `notifyCustomer` checkbox default on; log event success/failure, surface SMTP failure in dashboard (jan 17). |
| 53 | Customer tracking page shows shipments, carrier link, estimate, items per parcel (S order status page; W account+tracking) | partial | status timeline only (`lib/order-tracking.ts`) | P0 | Extend DTO with fulfilments (carrier, trackingNo/url, shippedAt, items) + deliveryEstimate from settings/zone stored on order; render per-parcel cards. |
| 54 | Courier status sync webhook/poll → shipped/out-for-delivery/delivered/returned/RTO (S carrier tracking; jan 19) | spec-only | jan `courier-urdu.md` | P1 | Provider `track()` poll in cron + webhook route per courier with signature check; map to fulfilment status; never overwrite manual delivered without event. |
| 55 | SMS/WhatsApp shipping notifications (S apps; PK expectation) | partial | WhatsApp chat button only | P2 | wa.me deep links v1 (seller taps); automated only via seller's own provider credentials later — no Storvia-paid messaging gate. |
| 56 | Delivery estimate / expected date on confirmation+tracking (S; jan 23) | partial | estimate computed at checkout, not stored/shown later | P1 | Store `shippingZone/Rate/Estimate` snapshot on Order at checkout; show on confirmation, tracking, label. |

### 3.6 Returns, refunds, exchanges, COD

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| 57 | Per-item partial refunds, cumulative cap, refunded amount tracking, partially_refunded status (S; W per-line refund; jan 13) | partial | whole-order flip only (`lib/refunds.ts`) | P0 | `Refund` + `RefundItem` rows (amountMinor, reason, restock per item, method, status pending/paid/provider); cumulative ≤ paid; order paymentStatus derived; status stays delivered etc. |
| 58 | Provider refund via seller's connected gateway + webhook confirm; COD refund = payout obligation pending→paid (S original payment; W gateway/manual; jan 13) | spec-only | copy admits manual money | P1 | Reuse `StorePaymentConnection` credentials; provider refund call server-side; never mark refunded on browser action alone for provider refunds. |
| 59 | Customer self-serve return request from tracking/account, seller approve/reject, instructions, received→restock→refund, status visible (S self-serve returns; jan 13) | spec-only | jan `refunds-import.md` | P1 | `ReturnRequest` model; track-page form (order+email verify, items+reason+photos optional); dashboard approve/reject/received; restock on received only. |
| 60 | Exchanges: return + replacement item, balance due/refund (S) | missing | — | P2 | Return approval can create draft/manual order for replacement linked to original; difference via #24/#57. |
| 61 | Return rules: window days, restocking fee, who pays return shipping, final-sale items (S return rules) | missing | returnPolicy text only | P2 | Settings JSON; enforced in #59 eligibility check with plain message. |
| 62 | COD confirmation workflow: unconfirmed→confirmed/refused/unreachable, call/WhatsApp one-tap, customer confirm link, 4h reminder, refusal history (jan 17; W COD on-hold pattern) | spec-only | jan `cod-inventory-email.md` | P0 (PK) | `Order.codStatus` + signed confirm link route; dashboard badge/filter; reminder via existing cron pattern; refusal count by phone (#23). |
| 63 | COD remittance reconciliation: collected, courier fee, net payable per order, settled state (jan 19) | spec-only | jan `courier-urdu.md` | P1 (PK) | Fields on Fulfilment: `codCollectedMinor, courierFeeMinor, remittanceStatus`; courier report CSV import/manual entry; orders filter "COD unsettled"; totals card. |
| 64 | RTO (return to origin) handling: shipped→returned, restock on receipt, reason (PK courier reality; S return) | partial | cancel shipped = owner/admin + instant restock (wrong: stock not back yet) | P1 | Fulfilment status `returned/rto`; restock only on "received back" action; RTO reason; counts in refusal history. |
| 65 | Cancel order with reason + restock choice + customer email (S cancel reasons; W cancel) | partial | cancel restocks always, no reason, no email | P1 | Cancel dialog: reason select, restock toggle (default on if unshipped), notify toggle; event + email. |

### 3.7 Locations, pickup, delivery, automation, API

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| 66 | Local pickup: pickup location, ready-for-pickup email, picked-up status (S; jan 23) | spec-only | jan `taxes-shipping-checkout.md` | P1 | Settings pickup toggle+address+instructions; checkout method; fulfilment type `pickup`, statuses ready/picked_up; no label/tracking required. |
| 67 | Local delivery: radius/postal zones, delivery fee, scheduled slot (S) | missing | zones cover fee only | P2 | Zone rate type `local_delivery` + estimate; slot text field on order. Reuse shipping zones. |
| 68 | Multi-location inventory + fulfilment routing (S; W extensions; jan 21) | spec-only | jan digital/bundles/multi-location batch | P3 | Defer. Single origin (#50) first; schema leaves `locationId` nullable on Fulfilment to avoid migration pain. |
| 69 | Third-party fulfilment service: request fulfilment, service updates tracking (S; W 3PL via API) | missing | — | P3 | API #71 + webhook out is enough v1; no dedicated 3PL UI. |
| 70 | Automation rules: auto-tag, auto-hold high value/COD, auto-fulfil, notify staff (S Flow) | missing | — | P2 | Settings rules JSON evaluated on order create/status change: if total>X or COD → hold+tag; keep 3 rule types only. |
| 71 | Orders/fulfilments API + webhooks (order created/fulfilled/shipped/delivered/refunded) for courier/3PL/accounting (S+W REST) | partial | dashboard resource GET orders exists; no fulfilment API/webhooks out | P2 | Documented REST under existing auth: GET orders, POST fulfilments, PATCH tracking; webhook subscriptions table + signed POST + retry log. |
| 72 | Staff permissions granularity: view orders / fulfil+ship / edit / refund / export / buy labels (S store permissions; W roles) | partial | staff=fulfil, admin=rest (good base) | P1 | Keep 3 roles; add explicit checks: buy-label/cancel-label = admin (spends money), print/manual tracking = staff, refund/export = admin (already). |
| 73 | Fulfilment analytics: time-to-ship, delivered/RTO/refusal rate, shipping collected vs courier cost (S order analytics; jan 20) | partial | revenue/AOV cards only | P2 | From OrderEvent/Fulfilment timestamps: median hours to ship, RTO %, COD refusal %, shipping margin; card on orders/analytics + CSV. |
| 74 | Print from mobile / share label PDF to WhatsApp/printer (S mobile bulk print) | missing | — | P2 | Print routes responsive; "Share" uses Web Share API where available; label page works on phone browser. |

## 4. Exact minimal implementation plan (build order)

### Phase A — Fulfilment core + manual labels (P0, no external dependency)
1. **Schema** (one additive migration, all nullable/defaulted):
   - `Fulfilment`: id, orderId, storeId, status
     (`draft|in_progress|on_hold|shipped|out_for_delivery|delivered|returned|cancelled`),
     type (`ship|pickup|local_delivery`), carrier, trackingNo, trackingUrl,
     labelUrl, labelState (`none|manual|bought|voided`), awb, weightKg,
     packageName, codAmountMinor, codCollectedMinor, courierFeeMinor,
     remittanceStatus, holdReason, shippedAt, deliveredAt, locationId?,
     createdAt/updatedAt. Index `(storeId,status,createdAt)`, `(orderId)`.
   - `FulfilmentItem`: fulfilmentId, orderItemId, quantity,
     `@@unique([fulfilmentId,orderItemId])`.
   - `OrderEvent`: orderId, storeId, type, message, actorEmail, meta JSON,
     createdAt. Index `(orderId,createdAt)`.
   - `Order` add: `fulfilmentStatus @default("unfulfilled")`
     (`unfulfilled|partial|fulfilled|returned`), `tags @default("[]")`,
     `archivedAt`, `source @default("checkout")`, `codStatus @default("")`,
     `shippingZone, shippingRate, deliveryEstimate` snapshots,
     `refundedMinor @default(0)`.
   - `OrderItem` add: `sku, image, weightKg, variantId` snapshots.
   - `Product`/`Variant` add: `weightKg Float?` (+ Product `hsCode, originCountry`).
   - Backfill: shipped/delivered orders → one fulfilment with all items +
     shippedAt=updatedAt; fulfilmentStatus derived; cancelled/refunded/
     returned left unfulfilled/returned accordingly. Legacy `Order.status`
     kept as display rollup during transition, then derived:
     pending/confirmed→(unfulfilled/in-progress), shipped→partial/fulfilled,
     delivered→all delivered. **Never client-set fulfilmentStatus.**
2. **Services** `lib/fulfilments.ts`: createFulfilment (cap qty at
   ordered−already-fulfilled−cancelled, transaction), updateTracking,
   setStatus with flow guards, hold/release, cancel, recompute order
   fulfilmentStatus + legacy status, write OrderEvent, send shipped/delivered
   email when notify. `lib/carriers.ts`: preset carriers + tracking URL
   templates. `lib/order-events.ts` helper used by cancel/refund/edit too.
3. **API**: `POST /api/dashboard/[slug]/orders/[id]/fulfilments`,
   `PATCH .../fulfilments/[fid]` (status/tracking/hold/cancel),
   `POST /api/dashboard/[slug]/orders/bulk` (fulfil/archive/tag/cancel/print
   ids), all store-scoped, staff=fulfil/print, admin=money actions,
   assertStoreWritable with fulfil allowance (existing pattern).
4. **UI**: orders list checkboxes + bulk bar + payment/fulfilment columns +
   "To fulfil" default view; detail Fulfilments card (per-parcel items,
   carrier/tracking, actions), Fulfil dialog (qty, carrier, tracking, notify),
   timeline from OrderEvent + comment box, tags editor, archive.
5. **Print routes** (browser print, print CSS, store-scoped, ≤50 ids):
   labels 4×6/A4 (#37), packing slips (implement `enhancements/098.md`),
   pick list (#34), invoice (#39). Settings → Shipping gains ship-from/return
   address, packages, document options (#44/#48/#50).
6. **Tracking page + emails**: DTO gains fulfilments + estimate; shipped/
   delivered/cancelled templates finally sent with real tracking_info.
7. **COD confirm** (#62) + refusal flag (#23) + manual/quick order (#19,
   draft status) — Pakistan P0s, same phase if capacity, else immediately after.

### Phase B — Parity depth (P1)
Order editing (#17), draft invoice/pay-link (#18), per-item refunds + Refund
model (#57/#58), customer returns (#59), local pickup (#66), RTO (#64),
cancel reasons (#65), saved views (#4), richer filters (#3), resend email
(#21), address validation (#49), address edit UI (#16), payment recording
(#24), permissions split for label buying (#72).

### Phase C — Courier booking (jan batch 19, on Phase A model)
`lib/couriers/` provider interface: `quote, book, cancelLabel, track,
remittance` + encrypted seller credentials (reuse StorePaymentConnection
pattern, never returned to browser), Settings → Shipping → Couriers with
test-connection, order/bulk "Book courier" → quote → confirm → AWB + label
PDF stored on Fulfilment + tracking email. One courier first (seller's most
used), then TCS/Leopards/PostEx/Trax/M&P. Plain failure + manual fallback;
never fake booked. Status sync cron/webhook (#54), COD remittance (#63),
labels page/manifest/pickup (#47), return labels (#43).

### Phase D — Depth (P2/P3)
Batch workflow + scan verify (#35/#36), split/merge (#28), exchanges (#60),
return rules (#61), customs (#46), automation rules (#70), API/webhooks out
(#71), analytics (#73), multi-location/3PL (#68/#69), order import (#11).

## 5. Acceptance tests (must pass before calling any row integrated)

- Partial: order 3 items → fulfil 1 with tracking → order partial, queue
  still lists it, customer email+tracking show parcel 1 only; fulfil rest →
  fulfilled. Over-fulfil attempt rejected server-side.
- Bulk: select 3 → bulk fulfil/print/archive; on-hold and cancelled orders
  skipped with reasons, others succeed; staff can bulk fulfil/print but not
  refund/export/buy labels.
- Label/slip/invoice print: single + bulk, COD amount correct, prices hidden
  on slip by default, other store's id 404s, 4×6 and A4 layouts.
- Tracking: shipped email contains carrier+number+working link; tracking page
  shows it without exposing address/phone; editing tracking re-notifies only
  if toggle on.
- Cancel/RTO/refund: cancel unshipped restocks+emails; RTO does not restock
  until received; two partial refunds cumulative-cap at paid total, per-item
  restock correct, paymentStatus partially_refunded→refunded.
- COD: unconfirmed COD held from queue, confirm link single-use/48h, refused
  flags phone on next order, remittance fields reconcile.
- Manual order: phone COD order created in <1 min, stock decremented,
  fulfilment/label/tracking identical to checkout order.
- Courier (Phase C): bad credentials fail plainly, booking failure leaves
  manual path, void unused label, status sync updates delivered/RTO,
  no credential ever in browser payload/logs.
- Plan rule: every above works in free month and on every paid plan; expired
  trial = read-only + fulfil existing orders + export (existing
  assertStoreWritable fulfil allowance), never feature removal by plan tier.

## 6. Sources (researched 2026-12-24)

Shopify: bulk actions
https://help.shopify.com/en/manual/shopify-admin/productivity-tools/bulk-actions ·
batch fulfilment https://help.shopify.com/en/manual/fulfillment/fulfilling-orders/batch-fulfillment ·
fulfilling individually https://help.shopify.com/en/manual/fulfillment/fulfilling-orders/single-fulfillment ·
buying labels https://help.shopify.com/en/manual/fulfillment/fulfilling-orders/shipping-labels/buying-labels/buying-labels ·
return labels https://help.shopify.com/en/manual/fulfillment/fulfilling-orders/shipping-labels/buying-labels/return-labels ·
getting started shipping https://help.shopify.com/en/manual/fulfillment/getting-started ·
features overview https://help.shopify.com/en/manual/fulfillment/features-overview ·
managing orders https://help.shopify.com/en/manual/fulfillment/managing-orders ·
order details/timeline/tags https://help.shopify.com/en/manual/fulfillment/managing-orders/managing-order-details ·
draft orders https://help.shopify.com/en/manual/fulfillment/managing-orders/create-orders/create-draft?locale=zh-TW ·
permissions https://help.shopify.com/en/manual/your-account/users/roles/permissions/store-permissions ·
order management features https://www.shopify.com/orders

WooCommerce: order fulfilments (core)
https://woocommerce.com/document/order-fulfillment/ ·
fulfilments beta announcement
https://developer.woocommerce.com/2025/09/23/call-for-testing-woocommerce-order-fulfillments/ ·
single order/manual order/notes
https://woocommerce.com/document/managing-orders/view-edit-or-add-an-order/ ·
print/manage shipping labels
https://woocommerce.com/document/woocommerce-shipping/print-and-manage-shipping-labels/ ·
legacy labels/packages/customs
https://woo.com/document/woocommerce-shipping-and-tax/woocommerce-shipping/

Storvia evidence: files cited inline; jan specs in
`~/workspace/side-chats/1da6e9fb-7bef-4758-a43b-fc42d71e507b/shared/`
(`courier-urdu.md`, `cod-inventory-email.md`, `refunds-import.md`,
`taxes-shipping-checkout.md`, `STORVIA-COMBINED-BATCH.md` batches 13/17/19/23);
repo specs `modules/10.md`, `enhancements/098.md`.
# 05 — Returns, refunds, exchanges: Shopify + WooCommerce parity audit (24 Dec 2026)

Scope/rules: audit only, no code edited. **All features below free on every plan; free period is 1 month, then seller must buy** — no plan gating anywhere in this area (and refunding an already-paid order must remain possible as fulfilment even if trial/plan lapses). No demo store. Minimal text/UI, settings in Settings, server-enforced.

## Verdict in one paragraph

Storvia has a **basic, honest, one-shot manual refund/return recorder**, not a returns system. One owner/admin action flips the whole order to terminal `refunded`/`returned`, appends amount+reason to the order note, optionally restocks **all** lines, and writes an activity log. There is no Refund/Return model, no line-item/quantity selection, no cumulative/partial state, no customer request (RMA), no exchange, no store credit, no provider refund, no COD payout tracking, no return rules/fees/labels, no customer email, and no credit note. Worse, a *partial-amount* refund still marks the whole order refunded and analytics then exclude the **entire** order total — revenue is understated by the un-refunded remainder. Jan's batch-13 spec (`refunds-import.md`) is therefore only partly integrated; most of it remains spec-only.

## What the benchmarks actually do (researched 24 Dec 2026)

**Shopify (native):** full/partial refund from Orders, by item+quantity, with optional shipping/tax/duties/tip amounts and editable total; refund to original payment, store credit, or a split of both (store credit may expire); gift-card portion refunded to gift card first, per-transaction caps on multi-payment orders; returns as a separate object from refunds (create in admin or customer self-serve request from account with reason/condition, merchant approves/declines, attaches instructions/label); return rules per market (window 14/30/90/custom/unlimited from delivery, final-sale products/collections, free/flat/customer-paid return shipping, % restocking fee); exchanges added by staff to a return (price difference refunded or invoiced/collected; customers cannot request exchange self-serve); process return partially or all at once after inspection, refund now or later, outstanding-balance banner; restock choice per item at processing; granular staff permissions (Return; Refund to original payment; Refund to store credit); return-reason taxonomy + "top returned products with reasons" report; return labels only US/CA domestic; POS returns incl. unverified return and refund-to-gift-card. Sources: https://help.shopify.com/en/manual/fulfillment/managing-orders/refunding-orders · https://help.shopify.com/en/manual/fulfillment/managing-orders/returns/processing-returns · https://goingstellar.ro/research/shopify-returns-native-vs-apps-2026/

**WooCommerce (core):** full/partial refund from order screen by line quantity, auto-computed amount incl. tax, optional shipping, reason, restock checkbox; **automatic** gateway refund to original method when gateway supports it vs **manual** refund (record only, money returned outside — e.g. COD); partial refund leaves order status unchanged and customer email says "partial refund"; full refund → status Refunded + order notes. Core has **no** customer return requests, RMA statuses, exchanges, or store credit — those come from extensions (WooCommerce-marketplace Boomerang/Self-Service Refunds, YITH, WP Swings, etc.): guest/account return portal, reasons, photo upload, approve/reject, labels/instructions/pickup, received/inspection/damaged quantities, refund/store-credit-coupon/exchange outcomes, return window/final-sale/fee rules, auto-approval rules, per-step emails, returns analytics, warranty RMA. Sources: https://woocommerce.com/document/woocommerce-refunds/ · https://woocommerce.com/document/boomerang-returns/ · https://woocommerce.com/document/self-service-refunds/ · https://pycoreweb.com/woocommerce-returns-refunds-exchanges

Parity target for Storvia = Shopify-native set + Woo-extension essentials (guest request via track page, photo, COD payout), because Storvia sellers are COD-heavy and cannot rely on apps.

## Feature-by-feature status

Status key: **integrated** = working end-to-end in code · **partial** = exists but materially incomplete/wrong · **missing** = no code · **spec-only** = in jan spec, not built.

| # | Feature (Shopify / Woo) | Status | Priority | Evidence in Storvia |
|---|---|---|---|---|
| 1 | Manual refund record (amount+reason), owner/admin only | integrated | — | `components/order-refund.tsx`; `app/api/dashboard/[slug]/orders/[id]/refund/route.ts` (`isOwnerAdmin` 403); `lib/refunds.ts:validateRefund` |
| 2 | Amount capped at order total, >0, reason required, terminal-state guard, concurrent double-action guard | integrated | — | `lib/refunds.ts` (cap vs `order.total`); route conditional `updateMany(status: order.status)` → 409 |
| 3 | Return recorded only for shipped/delivered; auto-restock | integrated | — | `lib/refunds.ts`; route `restock = p.data.restock \|\| kind==='return'` |
| 4 | Restock variant-aware, product stock re-synced, transactional | integrated | — | refund route restock loop; same pattern `app/api/dashboard/[slug]/[resource]/[id]/route.ts:moveOrderStock` |
| 5 | Audit: order-note line + activity log with actor/amount/reason | integrated | — | `lib/refunds.ts:refundNoteLine`; route `logActivity(order.refund/return)` |
| 6 | Refunded/returned excluded from revenue/analytics/customer spend | partial | P0 | Exclusion is whole-order: `lib/store-analytics.ts:live()`, `lib/owner-revenue.ts:EXCLUDED`, orders/customers/discounts pages — correct only for full refunds; partial amount over-excludes (see #8) |
| 7 | Refund/return policy page + settings text | integrated | — | `lib/policies.ts` (refund policy, aliases returns/return-policy), `app/s/[storeSlug]/policies/`, `lib/store-settings.ts:returnPolicy`, seeded Returns page `app/api/stores/route.ts:62`, defaults in `lib/pages-editor.ts` |
| 8 | **Partial refund** (order stays live, `partially_refunded`, remainder still revenue/fulfillable) | partial→broken | **P0** | Amount may be < total (`lib/refunds.ts`) but status still flips to terminal `refunded`/`returned`; no `partially_refunded` anywhere (grep: none); UI hides after (`order-refund.tsx` returns null) |
| 9 | **Multiple/cumulative refunds** with running refunded total ≤ paid | missing (spec-only) | **P0** | No refunded-total field on Order (`prisma/schema.prisma` Order: no refund fields; `refundedMinor` exists only on billing payment, line ~387); second refund impossible (terminal guard). Jan spec: cumulative cap |
| 10 | Line-item + quantity selection; server-computed amount from prices actually paid (discount/tax/shipping allocation) | missing (spec-only) | **P0** | UI is one free-typed amount (`order-refund.tsx`); route never reads item prices for math (items loaded only to restock all) |
| 11 | Refund shipping / tax / COD-fee portions explicitly (include/exclude) | missing | P1 | Order has `shipping/tax/discount` floats but refund math ignores them; COD fee only a note string at checkout |
| 12 | Restocking fee % and return-shipping fee deduction | missing | P1 | No fee fields/settings anywhere |
| 13 | **Provider refund to original payment** (Stripe/Safepay/PayFast/JazzCash/Easypaisa/Raast) + webhook confirmation, never browser-claimed | missing (spec-only) | **P0** | Route comment: "no gateway is charged back here"; checkout supports those methods (`lib/checkout-payment.ts`, checkout route) but refund path calls none; `app/api/webhooks/payments/[provider]` has no refund handling for orders (billing webhook refund ≠ order refund, `lib/billing.ts:payment.refunded` is plan billing) |
| 14 | **COD/bank manual payout obligation**: pending → paid, method/note/reference, due list | missing (spec-only) | **P0** | UI text says "Return the money yourself"; nothing tracks whether seller actually paid; `paymentStatus` never updated by refund route |
| 15 | Split refund across payment methods; gift-card portion back to gift card first | missing | P1 | Checkout merges gift-card into `discount` (`discount: discountMarket+giftUsed`, only `giftCardCode` kept) so exact gift portion is unrecoverable when a discount code also applied — same known limit as cancel-restore in `[resource]/[id]/route.ts`. Refund route restores neither gift balance nor discount usage (cancel path does) |
| 16 | Discount-code usage restored on refund/return | missing | P2 | Only cancel path decrements `usedCount` |
| 17 | **Customer self-serve return/refund request** (account + guest via order no. + email/phone), items/qty/reason/condition/photo, desired outcome | missing (spec-only) | **P0** | Track page/account exist (`app/s/[storeSlug]/track`, `.../account`, `components/customer-account.tsx`) but no request action/API; jan spec: request from track page |
| 18 | Merchant approve/decline with reason, return instructions/address, status visible to customer | missing (spec-only) | **P0** | No ReturnRequest model/statuses in `prisma/schema.prisma` |
| 19 | Return lifecycle: requested→approved→in-transit→received→inspected→refunded/exchanged/closed; partial processing | missing | P0 | Only terminal order statuses `refunded/returned` (`lib/orders-list.ts:ORDER_STATUSES`) |
| 20 | Inspection: received qty vs requested, damaged/unsellable qty, restock only sellable received items | missing | P1 | Restock is all-lines, all-qty, at record time — before goods arrive |
| 21 | **Exchanges**: swap variant/product, price difference refund/invoice/COD-collect, replacement shipment, linked order | missing | **P0** | "exchange" appears only in policy/settings copy (`components/store-settings-form.tsx` label); no code path. Shopify: staff-added; Woo: extension |
| 22 | **Store credit** refund (balance or code, optional expiry, split with original payment, bonus optional) | missing | P1 | GiftCard model exists (`prisma` GiftCard, dashboard giftcards, checkout redemption) but refund never issues one; no customer credit balance |
| 23 | Return rules: window days from delivery, final-sale products/collections, per-market rules, enable/disable self-serve | missing | P1 | Only free-text `returnPolicy`; no `deliveredAt` timestamp on Order to compute window from |
| 24 | Return shipping label / pickup booking / tracking of return parcel | missing | P2 | No carrier integration in this area; instructions text (#18) is the minimal substitute for PK couriers |
| 25 | Reason taxonomy (damaged/wrong size/changed mind…) + free note; returns-by-reason/product report | partial | P1 | Free-text reason only, buried in order note — unreportable; no returns report in analytics |
| 26 | Customer emails per step (request received/approved/declined/received/refund issued/credit issued) + seller new-request alert | missing | P1 | `lib/email-templates.ts` keys: order_confirmation/shipped/delivered/cancelled, welcome, etc. — no refund/return template; refund route sends no mail |
| 27 | Credit note / refund invoice document (PDF/print, tax reversal) | missing (spec-only) | P1 | Jan spec mentions invoices/credit note; no document generation found |
| 28 | Cancellation request by customer pre-shipment + auto refund/restock | partial | P1 | Seller cancel exists with restock+discount/gift restore (`[resource]/[id]/route.ts`, shipped-cancel = owner/admin RTO); customer cannot request; cancel does not create refund/payout record for prepaid orders |
| 29 | Refund of unfulfilled/prepaid order without return; void vs refund for uncaptured auth | partial | P1 | Refund kind allowed from any non-terminal status, but no payment-state awareness (`paymentStatus` ignored — can "refund" an unpaid COD/awaiting_payment order) |
| 30 | Granular staff permissions (return vs refund-original vs refund-credit; amount limits/approval) | partial | P2 | Coarse owner/admin-only (safe default, matches jan test "staff cannot refund"); no delegation |
| 31 | Fraud/abuse guards: duplicate request, already-refunded qty, window/final-sale enforcement server-side, photo evidence, rate limit on guest request | partial | P1 | Double-record guard exists (#2); everything request-side missing with #17 |
| 32 | API + webhooks for refunds/returns (create/list/status events) | partial | P2 | One POST endpoint, documented in `app/docs/api/page.tsx:35`; no GET list, no outbound webhook events |
| 33 | Multi-currency/market refund in order currency, minor units | partial | P1 | Amount is a Float in order currency implicitly; no minor-unit math (jan spec requires minor units); Float money is platform-wide (`Order.total Float`) |
| 34 | POS/unverified (no-receipt) return, refund to new gift card | missing | P2 | No POS in Storvia; unverified return = seller-created return without order — low value until POS exists |
| 35 | Warranty RMA (per-product warranty period, claim) | missing | P2 | Woo extension feature; no product warranty field |
| 36 | Tests for refund math/caps/roles/restock | missing | P0 | No test files referencing refund (grep `*.test.*`/`*test*.ts`: none); jan spec lists required tests |
| 37 | Trial/plan behaviour: refunds allowed on all plans; fulfilment after expiry | partial | P1 | No plan gate on refund route (good, matches all-free rule) but also no `assertStoreWritable(...,{fulfil:true})` check — behaviour after expiry is accidental, not designed/tested |

## Exact minimal implementation plan (one build, in order)

Design choice: **one `ReturnCase` + one `Refund` ledger**, reusing GiftCard for store credit and a linked replacement Order for exchanges. Additive schema only; existing one-shot endpoint kept working during migration, then re-pointed.

### 1. Schema (`prisma/schema.prisma`, additive)
- `Order`: add `refundedMinor Int @default(0)`, `paidMinor Int @default(0)` (set at checkout/payment-confirm; backfill = round(total*100)), `giftCardMinor Int @default(0)` (exact gift portion — fixes #15 at source; checkout route writes it), `deliveredAt DateTime?` (set on delivered transition in `[resource]/[id]` PATCH).
- `ReturnCase`: id, storeId, orderId, number (`R-…` unique per store), kind (`return|exchange|refund_only|cancel_request`), status (`requested|approved|declined|in_transit|received|inspected|completed|cancelled`), outcome (`refund|store_credit|exchange|replacement`), reasonCode, reasonNote, photoUrl?, customerEmail/Phone snapshot, instructions, declineReason, createdBy (`customer|seller`), timestamps. Index `[storeId,status,createdAt]`, `[orderId]`.
- `ReturnLine`: caseId, orderItemId, productId?, title/variant snapshot, qtyRequested, qtyReceived, qtyRestock, qtyDamaged, unitPaidMinor (price actually paid after discount allocation).
- `Refund`: id, storeId, orderId, returnCaseId?, amountMinor, currency, method (`provider|cod_payout|bank|wallet|store_credit|gift_card|manual`), status (`pending|processing|paid|failed|cancelled`), providerRef?, idempotencyKey unique, reason, restockingFeeMinor, returnShippingFeeMinor, shippingMinor, taxMinor, actorEmail, paidAt?, note. Index `[storeId,status]`, `[orderId]`.
- `ExchangeLine` can be ReturnLine with `exchangeProductId/exchangeVariant/exchangeQty/exchangeUnitMinor` + `replacementOrderId` on ReturnCase — no extra table.
- Settings (existing settings JSON, `lib/store-settings.ts`): `returns:{enabled, windowDays, finalSaleCollectionIds[], restockingFeePercent, returnShippingFeeMinor, selfServe, storeCreditEnabled, exchangeEnabled, instructions}` with defaults (enabled, 7 days to match current policy copy).

### 2. Core library (`lib/returns.ts`, extend/replace `lib/refunds.ts`)
Pure, tested functions: `allocatePaid(lines, discount, gift)` (pro-rata minor-unit allocation, remainder to largest line), `refundableQty(orderItem, priorCases/refunds)`, `computeRefund({lines, shippingMinor?, fees})`, `validateCaseTransition`, `cumulativeCap(paidMinor, refundedMinor, amountMinor)`. All money Int minor; convert at edges only.

### 3. Seller API (owner/admin; staff read-only list)
- `POST /api/dashboard/[slug]/orders/[id]/returns` — create case (seller-initiated) with lines/outcome; `GET` list for order + `GET /api/dashboard/[slug]/returns?status=` queue.
- `POST /api/dashboard/[slug]/returns/[caseId]/decide` — approve (instructions) / decline (reason).
- `POST .../returns/[caseId]/receive` — received/restock/damaged qtys → transactional restock of sellable qty only (reuse `moveOrderStock` logic per-line), status inspected.
- `POST .../returns/[caseId]/settle` — creates `Refund` (or store-credit GiftCard, or replacement order) with idempotency key; provider method calls adapter (step 5) and stays `processing` until webhook; COD/bank/wallet stays `pending` until `POST /api/dashboard/[slug]/refunds/[id]/mark-paid` (reference note). Updates `order.refundedMinor`, order status → `partially_refunded` or `refunded` only when cumulative = paid; restores gift-card portion first, then provider/manual remainder; discount usage restored only on full refund.
- Keep legacy `POST .../orders/[id]/refund` as a thin wrapper creating case+refund (full-order lines) so UI/docs don't break; remove its whole-order status flip.
- Every mutation: `requireStore` + `isOwnerAdmin` + `assertStoreWritable(store,{fulfil:true})` (refunds work after trial expiry, all plans, no gate), audit `logActivity`, customer email (step 6).

### 4. Customer API + UI
- `POST /api/s/[slug]/returns` — guest: order number + email-or-phone match (same verify as track), rate-limited; account: session customer. Enforces window/final-sale/refundable-qty server-side; photo via existing upload route. `GET` own case status by token/order verify.
- Storefront: "Return / exchange" button on track + account order view → item/qty/reason/photo/outcome form (minimal, one screen); status timeline on track page. Exchange outcome: pick replacement variant/product (search existing catalogue API); difference shown before submit.
- Dashboard: Returns queue page (filter by status, count badge), case detail (lines, receive qtys, settle actions), order page replaces `OrderRefund` card with line-picker + refundable amounts + refund history list + COD payout pending list. Settings → Returns section for rules above. No explanations under buttons.

### 5. Provider refunds (`lib/payment-refunds.ts`)
Adapter interface `refund({provider, order, amountMinor, idempotencyKey})` over existing connected-provider credentials (`lib/payment-connections.ts`): Stripe refunds API first (only fully API-driven today), Safepay/PayFast/JazzCash/Easypaisa/Raast where their API supports it, else method falls back to `manual` payout with honest label. Webhook: extend `app/api/webhooks/payments/[provider]` to confirm/fail `Refund` by providerRef (signed, idempotent — mirror `lib/billing.ts` refundedMinor guard pattern). Never mark paid from browser.

### 6. Emails, documents, analytics
- `lib/email-templates.ts`: add `return_requested, return_approved, return_declined, return_received, refund_issued, store_credit_issued` (editable like existing templates) + seller alert on new request via notifications settings.
- Credit note: printable HTML route `/dashboard/[slug]/orders/[id]/credit-note/[refundId]` (no PDF lib needed; browser print), showing lines, fees, tax reversed, method, reference.
- Analytics fix (P0, ship even before full build if needed): revenue = Σ(total − refunded) instead of excluding refunded orders — `lib/store-analytics.ts`, `lib/owner-revenue.ts`, orders/customers/discounts pages, sales report/export add refunded column. Returns report: by reason/product/month from ReturnCase/Refund.
- Order statuses: add `partially_refunded` to `lib/orders-list.ts`, `lib/order-detail.ts` meta/timeline, customer account pill; `returned` only when all lines returned+settled.

### 7. Tests (jan spec + above; none exist today)
Unit: allocation with discount+gift, cumulative cap, partial→status, fee math, window/final-sale, refundable qty across two cases. Integration: COD pending→paid, provider webhook confirm/fail + duplicate delivery, restock sellable-only, exchange difference both directions (collect vs refund), store-credit issuance+redemption, staff 403, guest verify mismatch 404 (no enumeration), concurrent settle idempotency, analytics revenue after partial refund. Migration check: legacy refunded orders backfill `refundedMinor` from note amount where parseable, else = paidMinor (they were terminal).

### Sequencing / priority
- **P0 (correctness + core parity):** schema+ledger, line-item partial/multiple refunds, `partially_refunded` + analytics fix, COD payout pending→paid, provider refund (Stripe first) + webhook, customer request + approve/decline + receive/restock, exchange with difference, tests.
- **P1:** store credit (+split, expiry), return rules (window/final-sale/fees), shipping/tax portions, reason taxonomy + report, emails, credit note, cancel-request, gift-portion exactness.
- **P2:** labels/pickup, granular permissions, outbound webhooks/API list, warranty RMA, POS/unverified return.

Explicitly not building: plan gating (all free, 1-month free period), demo store, return-label carrier contracts (instructions + customer/courier tracking number field only), auto-approval rules engine (manual approve is safer for COD; revisit after volume).
# 06 — Customers, Accounts & Segments: Shopify + WooCommerce parity audit

Date: 2026-12-24. Scope: research + audit only, no code edits.
**Product rules applied throughout:** every feature below is **free on all plans**; the free plan itself lasts **1 month**, then the seller must buy a plan. No feature in this area may be plan-gated, and no demo store is to be added for testing. Minimal text, settings live in Settings, smooth animations, everything actually working (not spec-only).

Status key: **integrated** = wired end-to-end in current code · **partial** = present but incomplete/inconsistent · **missing** = no code · **spec-only** = described in jan/enhancement specs, not shipped.

## Sources (web research)

- Shopify customer profiles/segments/consent/timeline, dynamic rule segments, Use segment → email/discount: https://webnewbiz.com/does-shopify-have-a-crm , https://arithmetic.com/shopify/is-shopify-a-crm/ , https://tranthor.com/blog/shopify-crm , https://qubbit.com/blog/how-to-set-up-customer-accounts-in-shopify-and-add-customers
- Shopify segment filters (27 filters, ≤10 clauses, RFM 11 groups, predicted spend tier >100 sales, products purchased, email/SMS status, abandoned checkout, storefront/email events, metafields), merge duplicates: https://blog.smart-agent-blog.app/en/shopify-customer-segments-limits-vs-segmentation-apps , https://twinfoldapp.com/blog/shopify-customer-segments-duplicates , https://www.emailwiz.ai/blog/shopify-customer-segments-guide , https://www.liftsignals.com/learn/shopify-customer-segmentation
- Shopify (new) customer accounts: passwordless 6-digit email code, no separate registration, up to 365-day session, Google/Facebook/Shop sign-in, order history/tracking, Buy again, self-serve returns/cancellations, store credit, saved payment methods, profile/address edit, B2B company profiles/catalogs/net terms, Markets, subscriptions, app blocks, Customer Account API (legacy password accounts deprecated 2026-02-26): https://www.identixweb.com/shopify-customer-accounts/ , http://fireecommerce.com/blog/shopify-customer-accounts/ , https://hamzataj.com/shopify-customer-accounts-legacy-upgrade-2026/ , https://ecomify.net/blogs/guides/shopify-customer-account-apps
- WooCommerce My Account endpoints (dashboard, orders, view-order, downloads, addresses billing+shipping, payment methods, edit account/password, lost password, logout, pay/cancel pending order, order withdrawal): https://woocommerce.com/document/the-my-account-page/ , https://developer.woocommerce.com/docs/best-practices/urls-and-routing/woocommerce-endpoints , https://woocommerce.com/document/configuring-woocommerce-settings/advanced/
- WooCommerce Accounts & Privacy settings (guest checkout, login during checkout, account creation during/after checkout/on My Account, password-setup link, generated username, link past guest orders after email confirm, privacy notices, retention, erasure removing PII from orders, bulk PII removal): https://woocommerce.com/document/configuring-woocommerce-settings/accounts-and-privacy/
- WooCommerce segmentation/RFM extension + groups vs roles vs segments (VIP/at-risk/new/one-time/big spender/loyal/lost, automations on join/leave, holdout lift, CSV export; groups = business tier/wholesale pricing/visibility/coupon restriction; roles = permissions): https://woocommerce.com/document/customer-segmentation/ , https://webstepper.io/woocommerce-tips/woocommerce-customer-groups-vs-roles-vs-segments/ , https://usersinsights.com/woocommerce-customer-groups/ , https://wordpress.org/plugins/customer-groups-for-woocommerce/
- WooCommerce account extensions (email verification/OTP, phone login, avatar, block/unblock + revoke sessions, erasure request, custom profile fields, membership content): https://en-gb.wordpress.org/plugins/wc-advanced-accounts/

## Current Storvia state (evidence)

Schema is the hard ceiling: `prisma/schema.prisma:136-149` — `Customer{id,storeId,name,email,phone,address,city,points,createdAt}`, `@@unique([storeId,email])`. **No** tags, note, consent, tax-exempt, updatedAt, address book, segment, group, company, metafield, store-credit, or account-status model anywhere in the schema (model list `prisma/schema.prisma:10-485` has no CustomerSegment/CustomerAddress/CustomerNote/Company). `lib/customer-detail.ts:4` says this itself: "Customer has no notes/tags/updatedAt".

What genuinely works today:

- Storefront account: email-OTP sign-in that doubles as registration, per-store purpose, rate limits, fail-closed when SMTP missing in production, guest orders with same email linked on verify, 30-day httpOnly JWT cookie with separate audience, cross-store cookie rejected — `app/api/s/[slug]/account/route.ts`, `lib/customer-account.ts` (30d vs Shopify 365d).
- Account UI: order history (latest 50, true total count/spend aggregates), search + status filter, track link, loyalty points, single profile/address edit, sign out, header "Account" link — `components/customer-account.tsx`, `components/store-chrome.tsx:58`, `app/s/[storeSlug]/account/page.tsx`.
- Auto-create/upsert customer at checkout + loyalty points increment — `app/api/s/[slug]/checkout/route.ts:88,122`. Marketing opt-in is only written into the order `note` text (`:114`), never onto the customer.
- Seller list: KPIs, search, 6 sorts, pagination (25), add/edit/delete, CSV export of visible rows (owner/admin), expandable recent orders — `app/dashboard/[storeSlug]/customers/page.tsx`, `components/customers-list.tsx`, `lib/customers-list.ts`. Note: page loads **all** customers + **all** orders unpaginated server-side, then filters client-side — will not scale.
- Seller detail: KPIs, segment pill, contact + WhatsApp link, edit/delete (delete owner/admin), most-bought, reviews, newsletter status, abandoned-cart flag, full order history — `app/dashboard/[storeSlug]/customers/[id]/page.tsx`, `components/customer-detail-edit.tsx`.
- Hardcoded "segments" only, and **two inconsistent definitions**: list = all/new(1)/repeat(2–4)/vip(≥5 orders or ≥50,000 spent)/no-orders (`lib/customers-list.ts:10-23`); detail = no-orders/at-risk(>90d & ≥2)/loyal(≥5)/repeat/new (`lib/customer-detail.ts:52-58`). A customer can be "VIP" in the list and "At risk" on their profile. "Paid" also differs: list excludes cancelled/refunded/returned, detail and account-spent exclude only cancelled.
- Cohorts analytics exists separately: `lib/analytics-cohorts.ts`, `app/dashboard/[storeSlug]/analytics/cohorts/page.tsx` (+ CSV API).
- Newsletter subscribers are a separate silo (`Subscriber` model, `app/dashboard/[storeSlug]/newsletter/page.tsx`); campaigns go to all subscribed, no segment targeting. Wishlist is localStorage-only, not tied to the account (`components/wishlist.tsx:10-11`). Gift cards exist (`GiftCard` model) but are not a customer store-credit balance.

Jan specs: `shared/seo-accounts-nav.md` (batch 22) — optional account/guest checkout always, email code or password, order history, addresses, reorder, wishlist, return request, download library, per-store isolation, delete account = PII erased + orders anonymised, with tests. Of these, reorder/returns/downloads/delete-account are **spec-only**. `shared/analytics-export.md` (full export incl. customers), `shared/refunds-import.md` (customer return request), `shared/settings-search-discounts.md` (per-customer discount usage limit) are likewise spec-only for this area. No jan spec covers saved segments, tags, or consent — that gap is this report's main addition.

## Exhaustive feature list

Priority: P0 = parity blocker / trust · P1 = expected by sellers switching from Shopify/Woo · P2 = depth.

### A. Customer records (seller admin)

| # | Feature (Shopify/Woo) | Status | Evidence | Pri |
|---|---|---|---|---|
| A1 | Auto-create profile on first order/checkout | integrated | checkout upsert `route.ts:88` | — |
| A2 | Manual add customer | integrated | `components/customers-list.tsx` Add customer; resource POST upsert | — |
| A3 | Edit contact fields; delete (orders unlinked, kept) | integrated | `customer-detail-edit.tsx`; delete owner/admin server-side | — |
| A4 | Search, sort, paginate, KPI header | partial | works, but all rows+orders loaded client-side; no server pagination/filter | P1 |
| A5 | Profile: total spent, order count, AOV, first/last order, tenure | integrated | `lib/customer-detail.ts`, detail page KPIs | — |
| A6 | Order history on profile + most-bought products | integrated | detail page | — |
| A7 | Tags (manual labels, bulk tag, filter/segment by tag) | missing | no column; `customer-detail.ts:4` | P0 |
| A8 | Private staff note(s) + timeline (orders, emails sent, comments, refunds, returns) | missing | no note/timeline model; reviews/abandoned-cart shown ad hoc only | P0 |
| A9 | Marketing consent per channel (email/SMS/WhatsApp) with status + timestamp + source | missing | opt-in buried in order note; Subscriber silo unlinked | P0 |
| A10 | Multiple addresses (billing/shipping, default) on profile | missing | single address+city strings | P1 |
| A11 | Tax settings (tax-exempt, tax ID) per customer | missing | no fields | P2 |
| A12 | Language/locale for notifications per customer | missing | — | P2 |
| A13 | Metafields / custom profile fields | missing | — | P2 |
| A14 | Merge duplicate customers (orders/addresses/tags/notes/points combined, irreversible warning) | missing | unique email per store prevents same-email dupes, but different-email dupes unfixable | P1 |
| A15 | CSV import (create/update by email, consent, tags, error report) | missing | export only | P0 |
| A16 | CSV export all/filtered/segment | partial | visible-rows export + `export-customers` resource (10k cap); no segment export, no column choice | P1 |
| A17 | Bulk actions (tag, delete, export, email selected) | missing | one-by-one only | P1 |
| A18 | Saved views / column choice on list | missing | fixed columns | P2 |
| A19 | Customer reports: new vs returning, one-time, cohort, RFM, predicted spend | partial | cohorts page exists; no new/returning, RFM, or predicted tier | P1 |
| A20 | Block/ban customer + revoke sessions; fraud/risk flag | integrated | `Customer.status active|blocked` + `tokenVersion`; block/revoke in customer detail (owner/admin), enforced at checkout + account sign-in, sessions die on bump (`lib/fraud.ts`, `lib/customer-account.ts`) | — | Allow-list/trust action + rules engine remain fraud Phase 2. |
| A21 | Send email/message to one customer from profile (templated) | partial | mailto/WhatsApp links only, nothing logged | P2 |
| A22 | Create draft order / invoice for customer from profile | missing | — | P2 |
| A23 | Loyalty points view/adjust with history | partial | points shown; adjust API exists (`lib/loyalty.ts`, loyalty route) but no history/ledger, not on profile UI | P1 |
| A24 | Store credit balance issue/adjust/view | missing | gift cards are codes, not per-customer balance | P1 |

### B. Segments & groups

| # | Feature | Status | Evidence | Pri |
|---|---|---|---|---|
| B1 | Built-in quick segments (new/repeat/VIP/no-orders/at-risk) | partial | hardcoded pills, two conflicting definitions (see above) | P0 fix |
| B2 | Saved dynamic segments: create/edit/duplicate/delete, auto membership | missing | no model/UI/API; grep "segment" = only the hardcoded pills | P0 |
| B3 | Rule builder: order count, amount spent, first/last order date, orders/spend in date window | missing | — | P0 |
| B4 | Rules: products/collections purchased, city/country, tags, consent status, points, account vs guest, date added | missing | — | P1 |
| B5 | Rules: abandoned checkout date, email engagement (opened/clicked/unsubscribed), storefront events (product viewed), subscription status | missing | no event tracking per customer | P2 |
| B6 | RFM groups (Champions/Loyal/At risk/Dormant… 11 groups) as filter + report | missing | at-risk/loyal heuristics only | P1 |
| B7 | Predicted spend tier (HIGH/MED/LOW) | missing | needs >100-sales guard like Shopify; simple heuristic acceptable | P2 |
| B8 | Segment templates (email subscribers, purchased ≥1, repeat, inactive 90d, VIP, no purchase) | missing | — | P1 |
| B9 | Use segment: send campaign, create discount for segment, export CSV | missing | newsletter sends to all subscribed only; discounts untargeted | P0 |
| B10 | Segment counts, share of customers/revenue, avg spend/orders, days since last order | partial | list KPIs only, not per segment | P1 |
| B11 | AND/OR rule logic with clause cap, preview count before save | missing | — | P1 |
| B12 | Customer groups/tiers (wholesale/VIP/member): group pricing, catalog visibility, coupon restriction | missing | Woo plugin territory; no group model | P2 |
| B13 | Automation on join/leave segment (tag, email win-back/welcome/VIP) + holdout lift | missing | Woo RFM extension; no automation engine hook | P2 |
| B14 | B2B company profiles, company catalogs/price lists, net terms, buyer roles | missing | Shopify B2B; checkout `company` is free text into address | P2 |

### C. Storefront customer accounts

| # | Feature | Status | Evidence | Pri |
|---|---|---|---|---|
| C1 | Passwordless email-code sign-in, doubles as registration, links guest orders | integrated | account API + component | — |
| C2 | Guest checkout always; account optional | integrated | checkout needs no session; jan batch 22 bar met | — |
| C3 | Sign-in link in header/checkout; account settings toggle (show links, require account?) | partial | header Account link exists; no seller setting to show/hide/require | P1 |
| C4 | Order history, status, tracking link | integrated | server pagination (20/page, load-more), server search + status filter with true counts, track link | — |
| C5 | Profile edit (name/phone) | integrated | PATCH account | — |
| C6 | Address book: multiple shipping/billing, default, checkout prefill from account | missing | one address; checkout never reads customer session (no prefill) | P0 |
| C7 | Change email with verification | missing | email is identity, not editable in account | P1 |
| C8 | Buy again / reorder from past order | integrated | account reorder action: live price/variant-by-title/stock cap, skipped lines reported, adds to cart | — |
| C9 | Self-serve returns/cancellation request + status | integrated | track-page + account-page request form per order, returns/refunds status section in account | — |
| C10 | Store credit balance in account + spend at checkout | missing | — | P1 |
| C11 | Saved payment methods (add/remove/default) | missing | depends on gateway tokenisation; COD-first market | P2 |
| C12 | Downloads library (digital products, remaining/expiry) | integrated | DigitalFile (private https URL, limit/expiry) on product form; account Downloads library; grant-checked atomic download endpoint | — |
| C13 | Wishlist tied to account (cross-device) | integrated | Customer.wishlist JSON; guest merge on sign-in, sync on change, account wishlist section, cross-device refresh | — |
| C14 | Loyalty points/tier in account + redeem history | partial | points total shown; no tier/history | P1 |
| C15 | Subscriptions manage (skip/pause/cancel, payment update) | missing | no subscription product type | P2 |
| C16 | Social sign-in (Google/Facebook), phone-OTP login | missing | email OTP only | P2 |
| C17 | Long session / remember me; sign out everywhere | partial | fixed 30d; logout clears cookie only, token stays valid if copied | P2 |
| C18 | Delete my account / export my data (privacy self-service) | integrated | account Your-data section: JSON export + typed-DELETE deletion (PII erased, orders anonymised) | — |
| C19 | Marketing preferences centre (email/SMS/WhatsApp toggles) | missing | unsubscribe page exists for newsletter only | P1 |
| C20 | Account page customisation (seller blocks/links, branding) | missing | fixed layout | P2 |
| C21 | Pay outstanding balance / cancel pending order from account | missing | Woo Pay/Cancel actions | P1 |
| C22 | Recommendations / recently viewed in account | partial | recently-viewed exists on storefront, not in account | P2 |
| C23 | Avatar, display name, birthday/custom fields | missing | initial-letter avatar only | P2 |

### D. Settings, privacy, platform

| # | Feature | Status | Evidence | Pri |
|---|---|---|---|---|
| D1 | Settings → Customer accounts (enable, sign-in links, guest checkout, account creation points, returns/store-credit toggles) | missing | no settings keys found | P1 |
| D2 | Per-store isolation (account/orders never cross-store) | integrated | store-scoped session + queries | — |
| D3 | Privacy: retention periods, erasure anonymises orders, bulk PII removal, export-on-request | spec-only | jan batch 22 delete bar; nothing shipped | P0 |
| D4 | Consent capture at checkout/signup/newsletter writing to customer + Subscriber sync | partial | checkout opt-in → order note; newsletter separate | P0 |
| D5 | Discount eligibility by customer/segment/tag + per-customer usage limit | spec-only | jan settings-search-discounts; Discount model has total limit only | P1 |
| D6 | API/webhooks for customers & segments (create/update/delete, segment joined/left) | missing | dashboard resource API only, undocumented for this | P2 |
| D7 | Staff permissions: who can view/export/delete customers | partial | export/delete owner-admin; view/edit broader; no dedicated permission | P2 |
| D8 | Anti-abuse: OTP rate limit, enumeration-safe responses, CAPTCHA on signup | partial | rate limits + uniform message present; no CAPTCHA; dev OTP must fail closed in prod (already 502 without SMTP) | P1 verify |

## Exact minimal implementation plan

One schema migration + one shared evaluator + reuse existing pages/APIs. No new service, no plan gates anywhere (check: no `plan` condition may wrap any route/UI below; trial expiry is platform-level, not per-feature).

**Step 1 — Schema (one migration, all additive/defaulted):**
- `Customer` += `tags String @default("[]")` (JSON array, matches existing JSON-string convention), `note String @default("")`, `emailConsent String @default("not_subscribed")` + `smsConsent`, `whatsappConsent` (same), `consentAt DateTime?`, `consentSource String @default("")`, `status String @default("active")` (active|blocked), `storeCredit Float @default(0)`, `taxExempt Boolean @default(false)`, `updatedAt DateTime @updatedAt`, `@@index([storeId,createdAt])`.
- New `CustomerAddress{id,customerId→Customer cascade,label,line,city,country,phone,isDefault,createdAt}`.
- New `CustomerSegment{id,storeId→Store cascade,name,rules String @default("[]"),createdAt,updatedAt,@@unique([storeId,name])}` — rules JSON: `[{field,op,value}]` + `match:'all'|'any'` stored inside; cap 10 clauses (Shopify parity).
- New `CustomerEvent{id,storeId,customerId,type,detail,createdAt,@@index([customerId,createdAt])}` — timeline + points/credit ledger in one table (`note`, `email_sent`, `points`, `credit`, `consent`, `merged`, `blocked`); orders/reviews already queryable, merged in UI by date.
- `Discount` += `segmentId String?`, `customerTag String @default("")`, `perCustomerLimit Int?` (D5).
- Backfill: consent from `Subscriber` match + order-note opt-ins (one script, idempotent); seed default address from `Customer.address/city` when non-empty.

**Step 2 — One segment engine (`lib/segments.ts`, pure + unit-testable):**
- `customerFacts(rows)` shared by list/detail/account so "paid" = exclude cancelled/refunded/returned **everywhere** (fixes B1 inconsistency); built-in segments become named rule presets, one definition.
- `evaluateSegment(rules, facts)` fields: orders, spent, aov, firstOrderDaysAgo, lastOrderDaysAgo, daysSinceAdded, city, country (from orders), tag, emailConsent, points, productTitle/collectionId purchased, abandonedCart (bool/date). Ops: `>=,<=,=,!=,contains,in`. RFM: quintile scores → 6 groups minimal (Champions, Loyal, Promising/New, At risk, Dormant, No orders) exposed as computed field `rfm`.
- Server-side evaluation: dashboard customers page switches to server pagination/search/sort (Prisma `where` + aggregate per page) — required before segments, else B2 ships on the all-rows load (A4).

**Step 3 — Seller UI/API (extend, don't rebuild):**
- `app/api/dashboard/[slug]/segments/route.ts` + `[id]/route.ts`: CRUD, `?preview=1` returns count + sample, `?export=csv`, owner/admin for delete/export (match existing pattern). Segments tab on customers page: preset chips (existing) + saved segments + rule builder (field/op/value rows, AND/OR, live count, save) — minimal text, custom dropdowns, smooth animation consistent with current list.
- Profile page: tags editor (chips), note + timeline (CustomerEvent + orders), consent toggles with source/date, addresses list, store-credit + points adjust (writes ledger event), block/unblock, merge (pick target → move orders/points/credit/tags/addresses, delete source, event logged, confirm "cannot be undone").
- List: bulk select → tag/export/delete; CSV import dialog (parse client-side, POST rows, upsert by email, return created/updated/error counts) reusing resource upsert validation.
- Use segment: newsletter campaign form gains audience picker (All subscribed / segment / tag) — send only to `emailConsent='subscribed'` members; discount form gains segment/tag eligibility + per-customer limit enforced in `app/api/s/[slug]/discount/route.ts` and checkout (count prior uses by customerId/email).

**Step 4 — Storefront account (extend `components/customer-account.tsx` + account API actions):**
- Address book CRUD + default; checkout page reads customer session server-side and prefills name/email/phone/default address (C6).
- Buy again: button per order → adds available items to cart (skip unavailable, toast count) (C8).
- Pay/cancel pending order actions where payment method allows; return request form on delivered orders creating a seller-visible request (status on order note/event until returns module lands) (C9/C21).
- Store credit balance shown; applied at checkout like gift card (server-validated, ledger event) (C10). Points tier + recent ledger (C14). Wishlist: on sign-in merge localStorage into `CustomerEvent`-free simple `wishlist String @default("[]")` on Customer, sync on change (C13).
- Preferences: consent toggles writing customer + Subscriber (C19/D4). Change email: OTP to new address, then update + relink (C7). Delete account + export my data (JSON/CSV download): erase PII, anonymise orders (name/email/phone/address scrubbed, totals kept), clear cookie — jan batch 22 bar (C18/D3).
- Settings → Customer accounts section in existing settings UI: show sign-in links, allow guest checkout (default on), returns on/off, store credit on/off — stored in `Store.settings` JSON, honoured in header/checkout/account (D1/C3).

**Step 5 — Verification (no demo store; use seller's own test store data only):**
- Unit: segment evaluator (each field/op, AND/OR, RFM), facts consistency list=detail=account.
- Integration: cross-store isolation (cookie + segment + address), blocked customer cannot OTP-sign-in, consent off ⇒ excluded from campaign, segment discount rejected for non-member, per-customer limit race, merge preserves totals, delete-account anonymises orders but keeps revenue, import idempotent re-run, checkout prefill only for own session.
- Manual phone check by Muzammil before claiming done (standing rule): account page, segment builder, buy-again.

**Order of build:** Step 1+2 (foundation, fixes B1) → B2/B3/B8/B9 + A7/A8/A9/A15 (P0 seller value) → C6/C8/C18/D3/D4 (P0 shopper/trust) → P1 batch (A10/A14/A16/A17/A19/A20/A23/A24, B4/B6/B10/B11, C7/C9/C10/C13/C14/C19/C21, D1/D5) → P2 only on demand (B5/B7/B12/B13/B14, C11/C12/C15/C16/C20, A11–A13/A18/A21/A22, D6/D7).

## Bottom line

Storvia's account core (passwordless OTP, per-store isolation, order history, profile) already matches Shopify's current direction and beats Woo's password default. The parity gap is everything *around* the record: **no tags, notes/timeline, consent, saved rule-based segments, segment-targeted email/discounts, CSV import, address book/checkout prefill, buy-again, or privacy self-service** — and the hardcoded segment pills contradict themselves between list and profile. One additive migration + one shared segment evaluator closes the P0 set without new infrastructure, all free on all plans under the 1-month-free rule.
# 07 — Discounts, Gift Cards & Bundles: Shopify + WooCommerce Parity Audit (24 Dec 2026)

Scope: discounts/coupons, automatic promotions, gift cards/store credit, bundles/kits/quantity breaks.
Method: web research (Shopify Help-derived guides + WooCommerce official docs/extensions, Dec 2026) + grep/read audit of
`~/workspace/storvia` (app/lib/components/prisma) + jan specs in
`~/workspace/side-chats/1da6e9fb-7bef-4758-a43b-fc42d71e507b/shared/`.
No code edited. No demo store. **Owner rule applied throughout: every feature below is free on all plans;
free plan = 1 month, then seller must buy a plan — no feature gates, no paid add-ons, no per-feature upsell.**
Where Shopify/WooCommerce charge (Plus-only stacking, paid extensions), Storvia includes it free.

Status key: **integrated** = works end-to-end (dashboard → storefront → checkout transaction → order);
**partial** = exists but missing a material piece; **missing** = no code; **spec-only** = jan spec written, not shipped.
Priority: P0 = correctness/money-loss or headline parity; P1 = expected by sellers switching; P2 = depth/nice-to-have.

---

## 1. Executive summary

- **Solid core already integrated:** percent/fixed order code, min-order, total usage limit, expiry, active/paused,
  live preview with shortfall message, transactional consumption at checkout; admin-issued gift cards with auto-code,
  balance preview, partial redemption, transactional decrement, liability summary; compare-at sale pricing;
  free-shipping threshold + progress bar; checkout toggles to accept/refuse codes and gift cards; owner/admin-only
  access (plain staff cannot see codes/balances).
- **Biggest gaps vs Shopify:** only 1 of Shopify's 4 discount types (amount-off-order). Missing amount-off-products/
  collections, buy-X-get-Y, free-shipping-as-discount, automatic (no-code) discounts, combinations/stacking rules,
  customer/segment/market eligibility, start dates, per-customer limits, shareable discount links/QR, bulk unique codes.
- **Biggest gaps vs WooCommerce:** missing fixed-per-product discount, max-spend, exclude-sale-items, product/category
  include/exclude, allowed-emails, per-user limit, limit-to-X-items, individual-use flag (moot until stacking exists).
- **Gift cards are admin-issue only:** customers cannot *buy* a gift card (no gift-card product/denominations,
  no recipient email/message/scheduling, no delivery email). Only one card per order (Shopify: several).
  No ledger/history, no refund-to-gift-card, no store credit account balance.
- **Bundles: entirely missing** (no model, no UI, no checkout handling) — jan batch 21 spec only. This is the
  single largest missing area. Fixed bundles + multipacks are free in Shopify's first-party app; WooCommerce's
  official Product Bundles is a paid extension — Storvia must ship it built-in free.
- **P0 money bug:** checkout merges discount + gift-card tender into one `Order.discount` number
  (`discount: discountMarket + giftUsed`), so (a) "discount given" analytics overstate promotions,
  (b) cancelling an order that used **both** a code and a gift card restores the code use but **never restores
  the gift balance** (`else if` in cancel path), (c) refunds cannot split tender correctly. Fix before adding types.

---

## 2. Current Storvia evidence (what exists)

| Piece | Evidence |
|---|---|
| Discount model: `code,type(percent\|fixed),value,minOrder,usageLimit,usedCount,active,expiresAt`, unique per store | `prisma/schema.prisma` model `Discount` (~L191) |
| GiftCard model: `code,balance,initial,active,expiresAt`, unique per store | `prisma/schema.prisma` model `GiftCard` (~L206) |
| Order: single `discount` Float + `discountCode` + `giftCardCode` strings | `prisma/schema.prisma` model `Order` (~L168-173) |
| Pure eval: percent capped 100, fixed capped at subtotal, expiry end-of-day for date-only, reasons not_found/inactive/expired/min_order/usage_limit, status urgency labels, code generator `SAVE-XXXXXX` | `lib/discounts.ts` (103 lines) |
| Gift eval: status active/inactive/expired/empty, applied=min(balance,total), remaining balance, `GIFT-XXXX-XXXX-XXXX` generator, outstanding/issued/redeemed summary | `lib/gift-cards.ts` (80 lines) |
| Dashboard CRUD + stats (live codes, uses, orders with code, discount given) | `app/dashboard/[storeSlug]/discounts/page.tsx` |
| Dashboard CRUD + stats (outstanding, active, issued, redeemed) | `app/dashboard/[storeSlug]/giftcards/page.tsx` |
| Create validation (percent ≤100, past-expiry rejected, gift auto-code, 2-decimal amounts) + staff 403 | `app/api/dashboard/[slug]/[resource]/route.ts` L13-14, L32, L69, L120-121 |
| Edit allowlist + cancel/reactivate restores stock, discount use, gift balance (see P0 bug) + audit log | `app/api/dashboard/[slug]/[resource]/[id]/route.ts` L12-13, L62, L118-137, L160 |
| Storefront preview APIs, rate-limited per IP (30/hr discount, 10/hr gift), subtotal recomputed from DB prices | `app/api/s/[slug]/discount/route.ts`, `app/api/s/[slug]/gift-card/route.ts` |
| Checkout: server re-validate, minor-unit/markets conversion, tax on discounted subtotal, free-shipping threshold after discount, gift capped at total incl. shipping/tax/COD fee, conditional transactional decrement of stock/discount/gift | `app/api/s/[slug]/checkout/route.ts` |
| Checkout UI: live apply/remove, ticket chip, min-order shortfall, gift balance/applied/remaining, exact total lines | `components/discount-apply.tsx`, `components/gift-card-apply.tsx`, `components/storefront.tsx` L208-209, L240-250 |
| Accept/refuse toggles enforced server-side | `lib/checkout-settings.ts` L13, L71-72; `components/checkout-settings-form.tsx` L54-55 |
| Free-shipping threshold + cart progress bar app | `lib/free-shipping.ts`, `components/free-shipping-bar.tsx`, `lib/apps.ts` (`freeshipping`) |
| Compare-at (sale) price on product, CSV import/export | `prisma/schema.prisma` `Product.compareAt`; `lib/product-csv.ts`, `lib/products.ts` |
| Loyalty points earn at checkout; redemption quote lib + preview API (not wired into checkout payment) | `lib/loyalty.ts`, `app/api/s/[slug]/loyalty/route.ts` |
| Sidebar entries; hidden from plain staff | `components/seller-sidebar.tsx` L35-36, L139 |
| Analytics: discounts sum, by-code breakdown, sales report | `lib/store-analytics.ts` L31, L90; `lib/sales-report.ts` L88 |
| Jan specs (not shipped): discount depth batch 18; bundles batch 21; code-length/uniform-failure/staff/audit rules | `shared/settings-search-discounts.md`, `shared/digital-bundles-fraud.md`, `shared/STORVIA-COMBINED-BATCH.md` L204-208, L437, L450 |

Notable absences confirmed by grep: no `bundle` in app/lib/components/prisma (only CSS word matches);
no automatic-discount, BXGY, stacking, segment, shareable-link, or gift-card-product code;
`generateCode` in `lib/discounts.ts` has **no caller** (dashboard code field is manual-only);
cart drawer has no discount/gift field ("at checkout" note only, `components/cart-drawer.tsx` L153).

---

## 3. Exhaustive feature list

### 3A. Discounts / coupons — types & methods

| # | Feature (Shopify / WooCommerce) | Status | Evidence / gap | Pri |
|---|---|---|---|---|
| A1 | Amount off order, % (Shopify type 2; Woo % ) | integrated | `lib/discounts.ts discountAmount`; checkout | — |
| A2 | Amount off order, fixed (Shopify; Woo fixed-cart) | integrated | type `fixed`, capped at subtotal | — |
| A3 | Amount off specific products/collections/variants, % or fixed (Shopify type 1; Woo product/category restriction) | missing | Discount has no scope fields; always whole subtotal | P0 |
| A4 | Fixed amount off **each** eligible item (Woo fixed-product) | missing | no per-item math | P1 |
| A5 | Buy X get Y / BOGO: buy qty-or-amount → get qty free/%/fixed-off, same or different product (Shopify type 3; Woo via Smart Coupons/Discount Rules) | spec-only | jan batch 18 lists BXGY; no code | P0 |
| A6 | Free-shipping discount as code/automatic, optional country + exclude rates above amount (Shopify type 4; Woo allow-free-shipping flag + zone method) | partial | threshold free shipping exists (`lib/free-shipping.ts`, markets) but no code/automatic shipping discount, no rate cap | P1 |
| A7 | Automatic discount, no code, title shown in cart (Shopify all 4 types; Woo via dynamic-pricing plugins) | spec-only | jan batch 18; Discount.code is required, no method field | P0 |
| A8 | Combinations/stacking by class product/order/shipping, opt-in per discount, best-discount fallback, ≤5 codes + 1 shipping code, ≤25 automatic (Shopify; Woo stacks by default + individual-use-only) | spec-only | jan: "one code + automatic shipping; codes never stack unless seller enables"; checkout accepts exactly 1 code | P1 |
| A9 | Multiple codes on one order | missing | single `discountCode` string | P1 |
| A10 | Quantity breaks / tiered pricing (buy 2 =10%, 3=15%) (apps both platforms; Shopify B2B native) | missing | no tiers anywhere | P1 |
| A11 | Spend tiers (spend 3000→10%, 5000→15% automatic) | missing | minOrder is a gate, not tiers | P2 |
| A12 | Compare-at sale pricing + sale badge | integrated | `Product.compareAt` | — |
| A13 | Scheduled sale price (start/end, auto revert) (Woo sale schedule native; Shopify via apps/Flow) | missing | compareAt is manual, no dates | P2 |
| A14 | Max discount cap ("20% off up to Rs 500") (Woo Smart Coupons; Shopify via Functions/apps) | missing | no cap field | P1 |
| A15 | Gift-with-purchase / free gift auto-add (Shopify BXGY variant; Woo Smart Coupons) | missing | BXGY get-item not auto-added even in Shopify; Storvia has neither | P2 |

### 3B. Discount conditions, eligibility, limits

| # | Feature | Status | Evidence / gap | Pri |
|---|---|---|---|---|
| B1 | Minimum purchase amount | integrated | `minOrder`, shortfall message in preview | — |
| B2 | Minimum quantity of items (Shopify; Woo via plugins) | missing | no qty condition | P1 |
| B3 | Maximum spend (Woo) | missing | — | P2 |
| B4 | Start date/time + end date/time, store timezone (Shopify active dates; Woo expiry only) | partial | `expiresAt` date-only end-of-day; no `startsAt`, no time, no timezone handling | P1 |
| B5 | Total usage limit | integrated | `usageLimit/usedCount`, transactional | — |
| B6 | Per-customer limit (Shopify one-per-customer by email/phone; Woo per-user) | spec-only | jan batch 18; no redemption table to count by customer | P0 |
| B7 | Limit discount to X items in cart (Woo) | missing | — | P2 |
| B8 | Eligibility: all / specific customers / customer segments / markets-countries (Shopify); allowed emails incl. wildcard (Woo) | missing | anyone with code can use it | P1 |
| B9 | First-order-only / new-customer-only (segments/apps both) | missing | needs order-history check | P1 |
| B10 | Exclude sale items (Woo); exclude products/categories (Woo) | missing | no exclusions | P1 |
| B11 | Applies-to counts toward minimum only for eligible items (Shopify) | missing | follows A3 | P1 |
| B12 | Payment-method / shipping-method / location conditions (Woo Smart Coupons) | missing | — | P2 |
| B13 | One code per store uniqueness, case-insensitive normalize | integrated | `@@unique([storeId,code])`, `normalizeCode` | — |
| B14 | Merchant code quality rules (jan: discount ≥4 chars, gift custom ≥8, alnum+dash) | spec-only | today discount ≥2, gift ≥3, any chars (`[resource]/route.ts` L13-14) | P2 |
| B15 | Uniform preview failure, no oracle for guessing (jan batch 15/18) | spec-only | preview returns distinct reasons (expired vs not-found) — good UX, enumeration oracle; decide deliberately | P2 |

### 3C. Discount operations & storefront UX

| # | Feature | Status | Evidence / gap | Pri |
|---|---|---|---|---|
| C1 | Create/edit/pause/delete code in dashboard | integrated | Crud + PATCH/DELETE, audit-logged | — |
| C2 | Generate random code button | partial | `generateCode()` exists, **no UI caller**; gift auto-code does work | P1 |
| C3 | Bulk unique codes (generate N, prefix, export CSV, email) (Shopify bulk via apps; Woo Smart Coupons) | missing | — | P1 |
| C4 | Shareable discount link + QR, auto-applies, landing page choice, UTM (Shopify Promote; Woo URL coupons) | missing | no `/discount/CODE` route, no searchParam handling | P1 |
| C5 | Apply/remove code at checkout with live saving | integrated | `components/discount-apply.tsx` | — |
| C6 | Apply code in cart drawer (Shopify cart; Woo cart) | missing | cart note says "at checkout" | P2 |
| C7 | Automatic discount shown in cart before checkout | missing | follows A7; cart has no discount line | P1 |
| C8 | Discount allocation per line item on order/invoice (Shopify/Woo) | missing | order stores one total + code string | P1 |
| C9 | Search/filter/sort discounts list, status filter (active/scheduled/expired) | partial | status labels computed; list is plain Crud, no search/filter | P2 |
| C10 | Duplicate/clone discount | missing | — | P2 |
| C11 | Import/export discounts CSV (Woo import; Shopify apps) | missing | orders/products export only | P2 |
| C12 | Discount performance report: uses, revenue, discount given per code, conversion | partial | dashboard cards + `store-analytics byDiscount` top-8; polluted by gift tender (P0 bug), no date range per code | P1 |
| C13 | Staff permissions: plain staff cannot view/create codes | integrated | 403s + sidebar hide | — |
| C14 | Checkout toggle accept/refuse codes | integrated | checkout-settings | — |
| C15 | Abandoned-cart / welcome / winback auto-issued unique codes (apps both) | partial | abandoned app exists; no code issuance tied to it | P2 |
| C16 | Referral/affiliate codes with commission tracking (apps both) | missing | — | P2 |

### 3D. Gift cards & store credit

| # | Feature | Status | Evidence / gap | Pri |
|---|---|---|---|---|
| D1 | Admin-issued card, custom or auto code, amount, expiry, active toggle | integrated | giftcards page + create route | — |
| D2 | **Sell gift card as product**: denominations (variants), image, publish to storefront (Shopify native all plans; Woo Smart Coupons/Gift Cards ext.) | missing | no product type; Product has no gift flag | P0 |
| D3 | Custom-amount gift card purchase (Woo extensions; Shopify fixed denominations only) | missing | — | P1 |
| D4 | Recipient form: send to someone else, name/email, message, scheduled delivery date (Shopify theme recipient form; Woo Smart Coupons) | missing | no recipient fields | P1 |
| D5 | Delivery email with code (auto-fulfil on payment; hold on risky/COD-unpaid) | missing | no issuance email; COD-first market makes hold-until-paid essential | P0 |
| D6 | Redeem at checkout, partial balance, remainder by other tender, covers shipping+tax | integrated | checkout gift capped at total incl. shipping/tax/COD fee | — |
| D7 | Combine gift card + discount code | integrated | both accepted (but see P0 split bug) | — |
| D8 | Multiple gift cards on one order (Shopify) | missing | single `giftCardCode` | P1 |
| D9 | Balance check preview before ordering | integrated | gift-card API + `GiftCardApply` | — |
| D10 | Balance lookup page for customers (enter code → balance) | partial | preview API exists; no standalone page, checkout-only UI | P2 |
| D11 | Expiry policy setting (never / X years) + legal note (Shopify Settings→Payments; default no expiry) | partial | per-card date only; no store policy/default | P2 |
| D12 | Deactivate permanently, cannot delete used card, admin sees last-4 only (Shopify) | partial | active toggle + delete exist; full code shown in dashboard list (bearer-secret exposure); balance editable directly | P1 |
| D13 | Adjust balance with reason + ledger/history per card (issue/redeem/refund/adjust) | missing | PATCH edits `balance` silently (min 1, so can't zero out); `initial` never updated → redeemed stat drifts | P1 |
| D14 | Refund to gift card / store credit instead of cash | missing | refund route has no gift tender split (jan refunds spec: track separately) | P1 |
| D15 | Store credit account balance tied to customer (Woo Smart Coupons; Shopify store credit) | missing | loyalty points are separate and redemption not wired to checkout | P2 |
| D16 | Gift card cannot buy another gift card (Shopify rule) | missing | moot until D2; must ship with D2 | P1 |
| D17 | Discount on gift-card product via code (not compare-at) | missing | follows D2/A3 | P2 |
| D18 | Outstanding liability / issued / redeemed reporting | integrated | `giftCardSummary` + dashboard cards (accuracy caveat D13) | — |
| D19 | Bulk issue / import gift cards CSV | missing | — | P2 |
| D20 | Physical gift cards / POS | missing | out of scope unless POS ships; note only | P2 |
| D21 | Multi-currency gift card (redeem only matching currency or convert) | partial | checkout converts balance via market exchange rate (`giftBase`); card has no currency field, conversion is implicit | P1 |
| D22 | Cancel order restores gift balance | partial | works only when no discount code also used — **P0 bug** | P0 |
| D23 | Staff cannot see gift codes/balances | integrated | 403 + sidebar hide | — |
| D24 | Checkout toggle accept/refuse gift cards | integrated | checkout-settings | — |

### 3E. Bundles, kits & quantity offers

| # | Feature | Status | Evidence / gap | Pri |
|---|---|---|---|---|
| E1 | Fixed bundle: set of component products/variants, one listing, one price (Shopify Bundles free app; Woo Product Bundles paid) | spec-only | jan batch 21; zero bundle code | P0 |
| E2 | Multipack: N of same item, pack price (Shopify Bundles) | spec-only | — | P1 |
| E3 | Mix-and-match: pick N from a set/collection (Shopify 3rd-party/Plus API; Woo configurable bundles) | missing | jan spec doesn't cover; include free to beat Shopify | P1 |
| E4 | Build-a-box / stepped builder (apps both) | missing | — | P2 |
| E5 | Bundle pricing: fixed price OR sum-minus-%/fixed (jan; Woo static vs per-item) | spec-only | jan batch 21 | P0 |
| E6 | Component stock: bundle availability = min(component stock ÷ qty), transactional decrement of components, no oversell | spec-only | jan batch 21; checkout decrements single product/variant only | P0 |
| E7 | Optional components, quantity min/max per component, default qty (Woo) | missing | — | P2 |
| E8 | Order lines record components for fulfilment/packing/refund-restock (Shopify nested line items; jan) | spec-only | OrderItem has no parent/component link | P0 |
| E9 | Bundle variants/options (size/colour combos, ≤100 variants Shopify) | missing | — | P2 |
| E10 | Frequently-bought-together block, one-click add set (apps both) | missing | sections exist; no FBT section type | P2 |
| E11 | Bundle discount codes/automatic apply to bundle price; exclude bundles from codes option | missing | follows E1+A3 | P2 |
| E12 | Bundle in collections/search, own slug/image/description, SEO | missing | follows E1 (model as product-like) | P1 |
| E13 | Partial refund/return of one component | missing | follows E8 | P2 |
| E14 | Bundle analytics (units, attach rate, revenue) | missing | — | P2 |

### 3F. Cross-cutting correctness

| # | Issue | Status | Evidence | Pri |
|---|---|---|---|---|
| F1 | Order.discount merges promo discount + gift tender → analytics/refund/cancel wrong | partial (bug) | checkout `discount:discountMarket+giftUsed`; cancel `else if` (`[id]/route.ts` L121-124) | P0 |
| F2 | Code rename after use breaks order↔discount link; gift code rename likewise | partial | PATCH allows `code` edit; orders store code string only, no FK | P1 |
| F3 | Float money (not minor units) in Discount/GiftCard/Order | partial | schema Float; checkout converts to minor for markets but stores Float | P2 |
| F4 | Discount usage race | integrated | transactional increment + post-check rollback in checkout | — |
| F5 | Gift overdraw race | integrated | conditional `balance:{gte}` decrement | — |
| F6 | Preview rate-limit / code guessing | integrated | per-IP 30/hr & 10/hr | — |
| F7 | Plan gating | integrated (correct) | no plan check on discounts/giftcards pages/APIs — matches all-free rule; keep it that way, trial pause is store-level only (`lib/tenant.ts`) | — |
| F8 | Loyalty redemption at checkout | partial | quote API exists, checkout never accepts points | P2 |

---

## 4. Exact minimal implementation plan

Design principles: additive schema only (no breaking migration), reuse existing eval/preview/transaction
patterns, one evaluation engine shared by preview + cart + checkout, everything free on all plans
(no `plan` checks anywhere below), minimal seller UI (type picker → only relevant fields, no explanation walls).

### Phase 0 — Money-split fix (P0, do first, small)
1. Schema: `Order` add `promoDiscount Float @default(0)`, `giftCardAmount Float @default(0)`,
   `discountId String?`, `giftCardId String?` (keep legacy `discount` = promo+gift for old reports, or backfill
   promo=discount where giftCardCode='' and gift=discount where discountCode=''; both-set legacy orders stay
   flagged unresolvable). Add `OrderDiscount` join later in Phase 2 for multi-code; Phase 0 single-code FKs suffice.
2. Checkout (`app/api/s/[slug]/checkout/route.ts`): write split fields + FKs; keep totals identical.
3. Cancel/reactivate (`[resource]/[id]/route.ts`): replace `else if` with independent `if`s using
   `giftCardAmount` (fallback legacy rule when split is 0). Same split in refund route.
4. Analytics/dashboard: "discount given" sums `promoDiscount`; add "gift redeemed" card from `giftCardAmount`.
5. Tests: order with code+gift → cancel → both restored; analytics sums; legacy order cancel unchanged.

### Phase 1 — Discount engine v2 (P0/P1: A3, A5, A7, B6, B4, A14, B2, B8-lite, B10)
1. Schema (additive on `Discount`): `title String @default("")`, `method String @default("code")` (code|automatic),
   `kind String @default("order")` (order|products|bxgy|shipping), `scope String @default("{}")` JSON
   `{productIds:[],collectionIds:[],excludeProductIds:[],excludeSaleItems:bool}`,
   `bxgy String @default("{}")` JSON `{buyQty,buyProductIds/collectionIds,getQty,getProductIds,getPercent|getFixed|free}`,
   `startsAt DateTime?`, `perCustomerLimit Int?`, `maxDiscount Float?`, `minQty Int?`, `maxOrder Float?`,
   `eligibility String @default("{}")` JSON `{emails:[],firstOrderOnly:bool,countries:[]}`,
   `combine String @default("{}")` JSON `{product:bool,order:bool,shipping:bool}` (used Phase 2).
   New table `DiscountRedemption{id,storeId,discountId,orderId,email,phone,amount,createdAt,@@index([discountId,email])}`.
   Make `code` nullable-unique via `code String?` + keep `@@unique([storeId,code])` (automatic rows code=null;
   Postgres allows multiple NULLs). Migration must be hand-checked on live Postgres.
2. Engine `lib/discounts.ts`: extend `evaluateDiscount(d, cartLines, customer, now)` returning
   `{amount, allocations:[{productId,amount}], shippingOff, reason}`. Pure + unit-tested:
   eligible-subtotal for products-kind, per-item fixed (A4 as `kind=products,valueMode=perItem`),
   BXGY cheapest-eligible-get-item math (repeat per full buy set, cap at get items in cart),
   minQty/maxOrder/maxDiscount caps, startsAt, eligibility (email list/wildcard, first-order via order count,
   market country), exclude-sale (compareAt>price). Keep old signature wrapper for compatibility.
3. APIs: preview endpoint accepts `email?` + items (already does) and returns allocations/shippingOff;
   new `POST /api/s/[slug]/discounts/auto` (or fold into preview with `code:""`) returning automatic
   discounts applicable to cart for cart-drawer display. Checkout: evaluate code + all active automatic
   (cap 25 enforced at create), apply Phase-2 combine rules in simplified form now:
   automatic product/BXGY first, then code order discount on reduced subtotal, shipping discount last;
   record `DiscountRedemption` rows + increment usedCount in same transaction; per-customer check inside
   transaction (count redemptions by email/phone ≥ limit → reject; race window acceptable with
   serializable retry or accept + note — jan asks race test, so count inside tx after insert-order lock row).
4. Dashboard `discounts/page.tsx`: replace flat Crud fields with type-first form (kind+method picker,
   product/collection multi-select from existing products API, BXGY buy/get pickers, dates with time,
   per-customer, cap, eligibility emails, first-order toggle). Generate-code button wired to existing
   `generateCode()`. Clone button. Status filter chips (Live/Scheduled/Expired/Paused).
5. Storefront: cart drawer shows automatic discounts + free-shipping progress together; checkout shows
   each applied discount as its own line (title or code). BXGY hint on product page ("Buy 2 get 1 free")
   via section/product badge when an active BXGY targets it.
6. Tests: BXGY math (same/different product, partial sets, cheapest free), scoped % + min on eligible only,
   per-customer second use rejected, scheduled not-yet-started rejected, cap, exclude-sale, automatic+code order.

### Phase 2 — Stacking, shareable links, bulk codes (P1: A8, A9, C3, C4)
1. Checkout accepts `discountCodes: string[]` (max 5 + 1 shipping-kind; keep singular field back-compat).
   Combine check: every pair must allow each other's class in `combine` JSON, else apply best single and
   return which were dropped with reason. `OrderDiscount{orderId,discountId,code,amount,kind}` replaces
   single FK reliance (keep Order.discountCode = first code for legacy reports).
2. Shareable link: `GET /s/[slug]/discount/[code]` sets httpOnly cookie + redirects to `?to=` path;
   storefront reads cookie, pre-fills DiscountApply, auto-applies once cart non-empty. Dashboard Promote
   button copies link (QR optional P2, skip lib if heavy).
3. Bulk codes: dashboard action "Generate bulk" (count ≤1000, prefix, shared settings) creating rows with
   `batchId` in scope JSON; CSV download of batch. Reuse create validation.
4. Individual-use flag = combine all-false (Woo parity without extra field).

### Phase 3 — Gift cards sellable + ledger (P0/P1: D2, D5, D8, D13, D14, D16, D12)
1. Schema: `Product.kind String @default("standard")` (standard|giftcard|bundle — shared with Phase 4);
   giftcard product variants = denominations (existing Variant price), stock ignored/infinite,
   custom amount = variant-less with `settings.giftCardCustomAmount` bounds if seller enables.
   `GiftCard` add `currency String @default("")`, `recipientEmail String @default("")`,
   `recipientName`, `message`, `deliverAt DateTime?`, `sourceOrderId String?`, `customerId String?`.
   New `GiftCardLedger{id,giftCardId,orderId?,delta,balanceAfter,reason(issue|redeem|refund|adjust|cancel-restore),note,createdAt}`.
   `OrderGiftCard{orderId,giftCardId,code,amount}` for multi-card (D8).
2. Purchase flow: checkout line kind=giftcard → no stock decrement, no shipping weight; on order create,
   create GiftCard(s) **inactive/pending**; activate + email code to recipient (or buyer) only when
   payment confirmed (Stripe success webhook / seller marks paid for COD/bank) — never on unpaid COD.
   Scheduled `deliverAt`: activate on payment, email at deliverAt via existing cron/queue pattern if present,
   else send on first dashboard/checkout touch after date + note limitation honestly in UI (one line).
   Rule D16: gift tender cannot pay for giftcard lines — cap gift application at non-giftcard total.
3. Redemption: checkout accepts `giftCardCodes: string[]`; apply sequentially in transaction with
   conditional decrements + ledger rows; cancel/refund restores each via OrderGiftCard amounts.
4. Dashboard: giftcards page shows last-4 + reveal-on-click (audit-logged), balance adjust with reason
   (ledger, allows zero), ledger drawer per card, "Issue card" email-to-recipient option, deactivate
   (no hard delete once ledger exists). Product editor: kind picker + denominations editor.
5. Refund-to-gift-card: refund action option creates/tops-up card + ledger + email.
6. Tests: buy→unpaid COD no code emailed→mark paid→code works; gift cannot buy gift; two cards one order;
   cancel restores both; adjust ledger balanceAfter chain.

### Phase 4 — Bundles (P0/P1: E1, E2, E3, E5, E6, E8, E12)
1. Schema: reuse `Product.kind="bundle"` (own slug/image/description/collections/search for free).
   New `BundleComponent{id,bundleProductId,componentProductId,componentVariantId?,quantity,optional Boolean,sortOrder}`
   and `Product.bundlePricing String @default("{}")` JSON `{mode:fixed|sumMinusPercent|sumMinusFixed,value,mixMatch:{enabled,pickQty,poolProductIds/collectionId}}`.
   `OrderItem` add `parentItemId String?`, `componentOf String @default("")` for nested component lines
   (price allocation pro-rata so refunds/tax sum to bundle price).
2. Availability: computed min over components floor(stock/qty); product page + listings show bundle
   stock/sold-out from components, never Product.stock. Multipack = one component qty N.
   Mix-and-match: storefront picker (choose pickQty from pool) → cart line carries chosen component ids.
3. Cart/checkout: bundle line expands to components server-side; price = fixed or sum-minus rule computed
   from current component prices; transactional conditional decrement per component (reuse checkout loop);
   order creates parent line + component child lines. Cancel/refund restocks components via child lines.
4. Dashboard: product editor bundle section (component picker with variant+qty, pricing mode, mix-match pool).
   Guard: bundle cannot contain bundle/giftcard (Shopify rule), max 30 components.
5. Storefront: bundle product page lists components with images, "you save X" vs sum, mix-match picker
   with remaining-picks counter, FBT section type (P2) reusing component picker.
6. Tests: component OOS → bundle unsellable; concurrent checkout no oversell; sum-minus pricing after
   component price change; mix-match wrong pick count rejected; cancel restocks components; discount code
   applies to bundle line; gift card pays for bundle.

### Phase 5 — Depth (P2, only after 0-4 verified on phone/live)
Quantity-break tiers per product (price breaks table, cart line repricing), scheduled sale prices,
spend-tier automatic (falls out of Phase 1 automatic + minOrder rows), store-credit customer balance
(ledger like gift cards, customerId-bound), loyalty redemption wired into checkout tender stack
(order: promo → points → gift), discount/gift CSV import-export, QR for shareable link,
abandoned/welcome auto-issued unique codes (Phase 2 bulk + email templates), referral codes.

### Sequencing & guardrails
- Order: Phase 0 → 1 → 3 → 4 → 2 → 5 (money correctness, then headline types, then sellable gift cards
  and bundles which sellers ask for by name, then stacking/bulk). Each phase ships alone, verified with
  a real order on live site + seller phone check before next phase.
- No plan checks added anywhere; trial-expired pause remains store-level only. No demo store/data.
- All new seller UI minimal text, settings in Settings where they are settings (gift expiry policy,
  custom-amount bounds), discounts/giftcards/bundles stay in their sidebar sections.
- Money: keep Float for compatibility in Phases 0-4 but compute in minor units inside engine/checkout
  (existing pattern); full minor-unit migration is a separate project (F3).

---

## 5. Sources

Shopify: discount types/methods/combinations/eligibility/shareable links and gift-card denominations/
redemption/expiry, bundles fixed+multipack free app, mix-and-match third-party — Help-Center-derived guides
checked Dec 2026: ecailab.app/en/shopify/discount-codes, mrk-devs.com/blog/shopify-discounts-guide-2026,
bilapro.com/how-do-i-set-up-discounts-and-promotions-on-shopify, dealupoffers.com/blog/shopify-discounts,
webmerchants.net/guides/discounts, paperflower.io/guides/shopify-discount-codes,
e-commpartners.com/shopify-gift-cards-fees-rules, sledge-app.com/blog/shopify-gift-cards,
merchantsanswered.com/2026-11-14-shopify-gift-cards-explained,
help.shopify.com/en/manual/products/bundles/eligibility-and-considerations, upstackweb.com/product-bundles-woocommerce-shopify,
tagada.io/features/bundles.
WooCommerce: official coupon docs woocommerce.com/document/coupon-management; Smart Coupons
woocommerce.com/products/smart-coupons (gift cards/store credit/BOGO/URL coupons/bulk); heliumwp.com,
fmeaddons.com, plugincity.net coupon guides; Product Bundles extension via upstackweb/skillopedia summaries.
Jan specs: `shared/settings-search-discounts.md` (batch 18), `shared/digital-bundles-fraud.md` (batch 21),
`shared/STORVIA-COMBINED-BATCH.md`, `shared/refunds-import.md`, `shared/staff-roles-settings.md`,
`shared/gate-removal.md` (no feature gates).
# 08 — Checkout, payments, wallets & COD parity (Shopify + WooCommerce vs Storvia)

Date: 2026-12-24. Audit only — no code changed. Scope: storefront checkout,
payment methods/gateways, digital/mobile wallets, COD, and the payment
lifecycle after checkout (capture, refunds, disputes, payouts). Plan billing
(owner→seller) is out of scope except where it shares models.

**Standing rules applied to every recommendation:** all features included on
every plan, free for 1 month then paid (`lib/plan-state.ts:2-7`,
`lib/plans.ts:3-4`); no feature may be plan-gated; no demo store; minimal UI,
settings in Settings; Pakistan-first (Stripe is not available to
Pakistan-registered businesses — already encoded in `lib/markets.ts`).

Status key: **integrated** = end-to-end in code (UI + API + persistence);
**partial** = works for some methods/cases or record-only; **missing** = no
code; **spec-only** = written spec (jan batches / enhancements) not in code.
Priority: P0 = blocks real selling/trust, P1 = parity must-have, P2 =
should-have, P3 = later/niche.

## Verdict in one paragraph

Storvia's checkout *form and maths* are genuinely strong: one-page guest
checkout, server-recomputed exact total (items, discount, gift card,
shipping, tax, COD fee) in market minor units, stale-cart revalidation,
transactional stock/discount/gift-card decrements, COD with fee/min/max/
instructions, bank transfer, per-market currency/shipping/methods, abandoned
recovery, and a real Stripe hosted-checkout + signed idempotent webhook path
for non-PK sellers. The hole is *money movement for Pakistan*: Safepay,
PayFast, JazzCash, Easypaisa and Raast are credential-storage only
(`liveCheckout:false` in `lib/markets.ts` PROVIDER_META) — a PK seller can
only take COD or manual bank transfer today. There is also no seller-order
payment ledger (the `Payment` Prisma model is plan billing only), no
"mark as paid" for COD/bank orders, no provider refunds, no express wallets,
no PayPal/BNPL/subscriptions/payment-links/draft orders, and COD
confirmation/refusal tracking exists only as jan batch 17 spec.

### Implemented 2026-12-24 (payments/markets round) — updates rows below

- **Safepay hosted checkout live in code** (seller + owner plan billing):
  `createSafepayCheckout` in `lib/payment-connections.ts` — tracker via
  `POST /order/payments/v3/` (`X-SFPY-MERCHANT-SECRET`, server minor-unit
  total, metadata order/store/plan), tbt via `/client/passport/v1/token`,
  redirect to hosted page (sandbox host in test mode). Webhook:
  `X-SFPY-SIGNATURE` HMAC-SHA512 verified, order by tracker/metadata,
  amount/currency exact-match when sent. `liveCheckout:true`, PKR/USD only.
- **PayFast (Pakistan) hosted checkout live in code** (seller + owner):
  server access-token (`GetAccessToken`, UAT `ipguat` / live `ipg1`
  apps.net.pk) bound to basket+amount, browser form-post to
  `PostTransaction` (md5 signature), IPN `validation_hash` =
  sha256(basket|securedKey|merchantId|err_code) verified, err 000/00 = paid.
  PKR only; new required `merchantName` credential. Cards +
  JazzCash/Easypaisa/Raast appear on Safepay/PayFast hosted pages when the
  merchant account enables them — direct wallet adapters (B6/B7/B8) remain
  keys-saved only and their webhook route now returns honest 501 instead of
  the invented generic HMAC shape.
- **Honest connect status:** complete credentials required everywhere
  (`REQUIRED_FIELDS`/`credentialsComplete`: webhook secret included for
  Safepay/Stripe) before a provider counts as connected/available; seller
  status = keys saved → connected only after a verified webhook; owner
  billing pill = "Keys saved — hosted checkout on", never fake "Connected";
  test/live mode selectable per connection; webhook URL shown in Settings →
  Payments and Owner → Billing. Owner billing tries Safepay → PayFast →
  Stripe; bank/manual fallback unchanged.
- **Webhook strand fixed (D15/P0-5):** order/amount/signature validated
  before the idempotency claim; failed processing marks the event failed so
  provider retries reprocess; processed = duplicate no-op.
- **Still needs merchant accounts to prove live:** no Safepay/PayFast/Stripe
  merchant credentials exist in this repo, so sandbox/live transactions are
  unverified until a seller/owner connects real keys and completes a test
  payment. Provider refunds for Safepay/PayFast remain manual-payout
  (`lib/payment-refunds.ts`).

## Web research basis (Shopify / WooCommerce feature universe)

- Shopify payments hub: Shopify Payments (cards), Shop Pay, Apple Pay,
  Google Pay, PayPal Express, Amazon Pay, 100+ third-party providers, local
  methods, manual methods (COD/bank), authorization & capture settings,
  partial payments/payment terms — https://help.shopify.com/en/manual/payments
  and https://help.shopify.com/en/manual/payments/getting-paid
- Shopify checkout settings: form-field options, checkout/accounts editor
  (extensibility/blocks), tipping, address autocomplete + validation,
  billing≠shipping, add-to-cart limits, split shipping, pickup/local
  delivery, bot protection, test orders —
  https://help.shopify.com/en/manual/checkout-settings ,
  https://help.shopify.com/en/manual/checkout-settings/address-collection-preferences
- Shopify fraud: ML fraud analysis, dynamic 3DS, card-testing protection,
  proxy detection, dispute management, Shopify Protect —
  https://help.shopify.com/en/manual/payments/fraud-prevention/preventing-fraud
- Shopify abandoned checkout recovery (auto email + link, blocked/risk view) —
  https://help.shopify.com/en/manual/promoting-marketing/create-marketing/abandoned-checkouts
- WooCommerce/WooPayments/Stripe/PayPal: block checkout, express buttons
  (Apple/Google/WooPay/Link/Amazon Pay), saved cards/tokenization,
  subscriptions & pre-orders, authorize/capture/void, refunds from order,
  disputes/payouts in admin, BNPL (Klarna/Affirm/Afterpay), local methods
  (iDEAL/SEPA/etc.), multi-currency, in-person Tap to Pay —
  https://woocommerce.com/document/elavon-payments/ (representative gateway
  doc: saved methods, capture/void, refund, subscriptions),
  https://woocommerce.com/document/woocommerce-gateway-paypal-powered-by-braintree/
  (Venmo/Fastlane/tokenization), https://woocommerce.com/document/restrict-checkout/
  (conditional checkout/payment rules)
- Pakistan gateways: one aggregator (Safepay or PayFast) covers cards +
  JazzCash + Easypaisa + Raast; direct JazzCash/Easypaisa merchant accounts
  also exist; Raast P2M via QR/alias/request-to-pay —
  https://codeinns.com/blog/payment-gateway-in-pakistan/ ,
  https://digilistan.com/payment-gateway-pakistan-2026/

## Current architecture (evidence)

- Checkout UI: `components/storefront.tsx` `CheckoutForm` (one page, radios
  per method with greyed reasons from `methodAvailability`, exact-total
  summary, discount/gift apply, market country select, terms/marketing
  opt-in, stale-cart sync + server revalidation via `/api/s/[slug]/cart`).
- Checkout API: `app/api/s/[slug]/checkout/route.ts` — zod input, rate limit
  10/hr/email, `assertStoreSellable`, checkout-settings validation, market
  resolution, server price/stock lookup, discount/gift/COD-eligibility,
  minor-unit totals, 120s duplicate-order guard, customer upsert,
  transactional conditional decrements, order + confirmation/seller emails.
  Stripe session is created *before* the order transaction (see P0-3).
- Methods: `lib/markets.ts` PROVIDER_META — `liveCheckout:true` only for
  `stripe`, `cod`, `bank_transfer`; `safepay|payfast|jazzcash|easypaisa|raast`
  are `liveCheckout:false` ("Keys saved. Live checkout coming soon.").
  `lib/checkout-payment.ts` `resolvePaymentMethod` is dead code (no callers;
  also only knows cod/bank) — checkout route uses `methodAvailability`.
- Credentials: `lib/payment-connections.ts` — AES-256-GCM encrypted
  `StorePaymentConnection` (prisma/schema.prisma), masked status only to
  browser, Stripe hosted session creation, Stripe + generic HMAC webhook
  verification. Settings UI/API: `app/dashboard/[storeSlug]/settings/payments/page.tsx`,
  `app/api/dashboard/[slug]/payments/route.ts` (owner/admin, keys_saved ≠
  connected, disconnect).
- Webhooks: `app/api/webhooks/payments/[provider]/route.ts` — signed,
  idempotent via `WebhookEvent` unique (provider,eventId), amount/currency
  must match order exactly, sets `paymentStatus=paid|failed`. Non-Stripe
  providers expect an invented generic JSON+HMAC shape no real PK provider
  sends.
- Order model (prisma/schema.prisma `Order`): `paymentMethod`,
  `paymentStatus`, `currency`, `marketCountry`, subtotal/discount/shipping/
  tax/total as Float, `discountCode`, `giftCardCode`. No provider txn id, no
  paid-at, no refunded amount, no COD fee column (fee is buried in `note`
  as `[COD fee: …]`), gift-card amount merged into `discount`.
  `Payment`/`Invoice`/`CheckoutSession` models are plan-billing only.
- COD: `lib/cod-settings.ts` (fee, min/max on discounted subtotal,
  instructions) + store-settings toggles (`lib/store-settings.ts:19,53-76`)
  + per-market `codEnabled`. No confirmation/refusal workflow.
- Refunds: `lib/refunds.ts` + `components/order-refund.tsx` +
  `app/api/dashboard/[slug]/orders/[id]/refund/route.ts` — record-only,
  whole-order status flip to refunded/returned, optional restock, note +
  audit. Money never moves; no cumulative/partial ledger.
- Jan specs touching this area: `taxes-shipping-checkout.md` (batch 23),
  `cod-inventory-email.md` (batch 17), `refunds-import.md` (batch 13),
  `digital-bundles-fraud.md` (batch 21) in
  `~/workspace/side-chats/1da6e9fb-7bef-4758-a43b-fc42d71e507b/shared/`.

## A. Checkout experience

| # | Feature (Shopify/Woo) | Status | Pri | Evidence | Exact minimal plan |
|---|---|---|---|---|---|
| A1 | One-page checkout, guest-first, no account required | integrated | — | `CheckoutForm` in components/storefront.tsx; account optional (components/customer-account.tsx OTP) | Keep. |
| A2 | Exact total before commit (items/discount/shipping/tax/fees), server-recomputed, client prices ignored | integrated | — | checkout route minor-unit maths; `lib/markets.ts` computeTotals/toMarketMinor; form mirrors quoteShipping/computeTax | Keep; add COD-fee/gift split columns (D2) so totals stay auditable. |
| A3 | Cart revalidation at checkout (price/stock/availability), stale-cart sync across tabs/drawer | integrated | — | CheckoutForm effects + `/api/s/[slug]/cart`; empty cart blocks | Keep. |
| A4 | Double-submit / duplicate-order protection | partial | P1 | busy flag + 120s same email/phone/total/items guard in checkout route; no client idempotency key (jan batch 23 spec) | Add `idempotencyKey` (uuid per form mount) + unique (storeId,key) on Order; replay returns original order + redirectUrl. |
| A5 | Discount codes at checkout (percent/fixed, min order, expiry, usage cap) | integrated | — | lib/discounts.ts, components/discount-apply.tsx, conditional increment in tx | Keep. |
| A6 | Automatic discounts, BOGO, free-shipping discount type, discount combining/stacking rules | missing | P2 | Discount model: code+percent/fixed only (schema); one code per order | Add `automatic` flag + type `free_shipping|bogo` evaluated in checkout route; allow 1 automatic + 1 code. |
| A7 | Gift cards redeem at checkout, partial balance, balance check | integrated | — | lib/gift-cards.ts, components/gift-card-apply.tsx, conditional decrement; dashboard giftcards | Keep; store gift amount separately from discount (D2). |
| A8 | Gift-card purchase as product / send-to-recipient email | missing | P3 | Gift cards are seller-issued only | Product type `gift_card` → on paid/confirmed order create GiftCard + email recipient. |
| A9 | Checkout settings: notice, thank-you, phone required, company field, order note, terms, marketing opt-in, qty caps | integrated | — | lib/checkout-settings.ts + settings/checkout page + server enforcement | Keep. |
| A10 | Custom checkout fields (text/select/date, required) + checkout blocks/extensibility | missing | P2 | Fixed field set in CheckoutForm/schema | `settings.checkout.customFields[]` (≤5, typed, validated server-side, saved to order note/JSON); render generically. No code execution. |
| A11 | Address autocomplete + validation (Google etc.), postal-code rules per country | missing (spec: jan 23 "optional") | P2 | Free-text address/city; no postcode field at all in Order/checkout | Add optional postcode + province fields; PK city datalist from shipping zones first (free); provider autocomplete only if a free/keyless source exists. |
| A12 | Separate billing vs shipping address; require-match anti-fraud option | missing | P2 | Single address on Order/Customer | Add `billing*` fields shown only for online payment; default = shipping. |
| A13 | Saved addresses / prefill for signed-in customer; address book | partial | P1 | Customer account stores one address (customer-account.tsx) but CheckoutForm never prefills | Prefill form from account session/customer lookup by email OTP; keep single saved address first. |
| A14 | Shipping method choice at checkout (standard/express rates, estimates) | partial | P1 | lib/shipping-zones.ts quotes cheapest applicable rate only; shopper cannot pick express; markets = one fee | Return applicable rates from quoteShipping; radio list in form; server re-quotes chosen rate id. |
| A15 | Local pickup / pickup points, local delivery, delivery scheduling | missing (spec: jan 23 pickup) | P2 | No fulfilment-method concept | `settings.fulfilment.pickup{enabled,address,instructions}` → checkout radio Ship/Pickup, pickup = 0 shipping, order flag. Scheduling later. |
| A16 | Split shipping / ship+pickup in one order, pre-order split | missing | P3 | Single shipment assumption | Defer until multi-location/pre-orders exist. |
| A17 | Tipping at checkout | missing | P3 | No tip field/total line | Settings toggle + % presets; `tip` column added to total server-side. |
| A18 | Multi-currency checkout per market, local currency presentation | partial | P1 | Markets: currency + seller-set exchangeRate, minor units incl. 0/3-decimal (lib/markets.ts); prices converted, not per-market price lists; COD bounds/fee checked in base currency vs market total mismatch risk | Keep conversion; fix COD min/max/fee + min-order to compare in market minor units; per-market price override later. |
| A19 | Duties/taxes (DDP) for cross-border, tax-inclusive display | partial | P2 | lib/tax-settings.ts inclusive/exclusive + region rates + per-market taxPercent; no duties | Add per-market `dutiesPercent` line like tax. |
| A20 | Abandoned checkout capture + recovery email/link + stats | integrated | — | lib/abandoned-cart.ts (signed 30d token), capture on email blur, cron sweep, apps UI; gated by seller app toggle `abandoned`, not plan | Default the app ON for new stores (everything included); keep seller off-switch. |
| A21 | Abandoned SMS/WhatsApp recovery, multi-step flows | missing | P3 | Email only | WhatsApp deep-link from dashboard list first (no API cost). |
| A22 | Buy-now / dynamic checkout button on product & cart | partial | P2 | "Buy now" in AddToCart goes to cart page, not express checkout | Buy-now → checkout directly with single-item cart; wallet express buttons when B9 lands. |
| A23 | Checkout in customer's language / RTL, localized method names | partial | P2 | lib/i18n.ts exists storefront-wide; checkout strings hardcoded English; COD instructions seller text | Extract checkout strings to i18n dict (en/ur first). |
| A24 | Accessibility, mobile sticky total/pay button, per-field errors | partial | P1 | aria-live errors, labels, autocomplete attrs in CheckoutForm; single top error, no sticky bar (jan 23 spec) | Sticky mobile total+button; field-level error map from API. |
| A25 | Bot protection / card-testing protection at checkout | partial | P1 | Rate limit 10/hr/email only; no IP/device velocity, no CAPTCHA | Add IP+store velocity bucket (lib/rate-limit.ts) on checkout + gift/discount endpoints; honeypot field. |
| A26 | Test mode / test orders (bogus gateway) | partial | P1 | Stripe test keys detected (`mode=test` in payments API) but no test-order flag; COD test pollutes real orders | `Order.test` when provider mode=test or seller "place test order" in Settings→Checkout; exclude from analytics. |
| A27 | Order confirmation page + email with payment instructions | integrated | — | app/s/[storeSlug]/confirmation/page.tsx reads DB order (not URL); order_confirmation template with bank details | Keep; show awaiting-payment state + "pay now" retry link for online orders (D5). |
| A28 | Checkout branding (logo/colors) | partial | P3 | Theme accent + checkout-glass.css; no logo on checkout | Pass store logo/name into checkout header. |

## B. Payment methods & wallets

| # | Feature | Status | Pri | Evidence | Exact minimal plan |
|---|---|---|---|---|---|
| B1 | Cards via own gateway (Visa/MC/Amex/UnionPay/PayPak) | partial | P0 | Stripe hosted checkout only, and Stripe unavailable to PK businesses (lib/markets.ts PROVIDERS_BY_BUSINESS_COUNTRY); PK cards need Safepay/PayFast | B3 aggregator integration gives PK cards; keep Stripe for supported countries. |
| B2 | Shopify-Payments/WooPayments-style built-in processing + payouts in admin | missing | P3 | No platform processing; sellers bring own provider (by design, provider-agnostic) | Do not build; seller-connect model is the plan. Show provider payout status link-out only. |
| B3 | Safepay hosted checkout (cards+JazzCash+Easypaisa+Raast, PK) | integrated (code; merchant keys unverified) | P0 | Credential fields + encryption exist (lib/payment-connections.ts CREDENTIAL_FIELDS); `liveCheckout:false`; generic webhook shape won't match Safepay | Implement adapter `lib/payments/safepay.ts`: create tracker/session server-side with order total minor units → redirect; webhook verify per Safepay docs + amount match → paid; flip liveCheckout. One integration covers B1/B6/B7/B8 for PK. |
| B4 | PayFast (PK) hosted checkout (cards/wallets/bank/Raast) | integrated (code; merchant keys unverified) | P0 | Same keys-saved-only state as B3 | Same adapter pattern `lib/payments/payfast.ts` (form-post + ITN/hash verify per docs). Ship after Safepay; sellers pick either. |
| B5 | Stripe for supported-country sellers | integrated | — | createStripeCheckoutSession (idempotency key, metadata), webhook signature+amount verify, awaiting_payment status | Fix lifecycle gaps D5; enable wallet/BNPL methods in session (B9/B12). |
| B6 | JazzCash wallet direct (mobile-number approve, voucher/OTC) | spec-only/partial | P1 | Credential fields only; unavailable at checkout | Covered via B3/B4 aggregator first; direct adapter only if sellers demand lower fees. |
| B7 | Easypaisa wallet direct (+ OTC token) | spec-only/partial | P1 | Same as B6 | Same as B6. |
| B8 | Raast P2M (QR / alias / request-to-pay) | spec-only/partial | P1 | Provider id + credential fields only; no QR generation | Via aggregator first; manual Raast-ID method (like bank transfer + QR image from seller settings) as zero-API fallback. |
| B9 | Express wallets: Apple Pay / Google Pay / Shop Pay / WooPay / Link / Amazon Pay buttons (product/cart/checkout) | missing | P1 | No wallet buttons anywhere; Stripe session sets no payment_method_types, so wallets may appear *inside* Stripe hosted page if seller enabled them — undocumented/unverified | (1) Document/enable automatic methods on Stripe session; (2) express buttons only via Stripe Payment Element/Express Checkout Element with seller publishable key — needs publishable-key field added to stripe credentials. Shop Pay/WooPay equivalents not buildable; skip. |
| B10 | PayPal (express + wallet + Pay Later) | missing | P1 | No paypal provider id at all | Add `paypal` provider (business-country gated), Orders API create/capture + webhook verify, redirect flow like Stripe. |
| B11 | Local methods by market (iDEAL, SEPA, Bancontact, UPI, etc.) | partial | P2 | Only via Stripe automatic methods if enabled; markets don't surface them | Surface as "Card & local methods (Stripe)" label; per-market method list already exists. |
| B12 | BNPL / installments (Klarna/Afterpay/Affirm/Shop Pay Installments; PK: provider-led) | missing | P2 | No BNPL provider/method | Enable via Stripe automatic methods where eligible; PK only if Safepay/PayFast offer it — no custom credit. |
| B13 | Bank transfer / manual methods with instructions, mark-paid | partial | P0 | Method + instructions integrated (settings, checkout, confirmation, email); **no mark-as-paid** (see D1) | D1. Also allow custom manual methods (name+instructions list) like Shopify/Woo cheque/BACS variants. |
| B14 | Custom manual payment methods (money order, cheque, pay at store) | missing | P2 | Hardcoded cod/bank_transfer only; resource PATCH rejects other paymentMethod values | `settings.manualMethods[{id,label,instructions,markets}]`; checkout radios + availability. |
| B15 | Conditional methods (by country/market, amount, product, customer) | partial | P1 | Per-market method list + business-country gating + COD min/max; no amount/product rules for online methods | Add per-method min/max amount in market settings; evaluate in methodAvailability. |
| B16 | Per-method fee/surcharge or discount (e.g. COD fee, card fee) | partial | P2 | COD fee only (lib/cod-settings.ts), stored in note | Generalize `methodFees` in settings; server adds line; check provider/regulatory rules before surcharging cards. |
| B17 | Saved cards / tokenization, one-click repeat checkout | missing | P2 | No customer payment tokens; account has no payment methods | Stripe SetupIntent + customer vault only for Stripe sellers; never store PAN. PK aggregators: use their token if offered. |
| B18 | Subscriptions / recurring product billing, trials, dunning | missing | P2 | No subscription product type; plan billing is platform-only | Stripe Billing / aggregator subscriptions per seller; product flag + webhook-driven renewals. Large — after B3. |
| B19 | Pre-orders / deposits / partial payment now, balance later | missing | P2 | Full total only; no payment terms | `depositPercent` per product → charge deposit, order `balanceDueMinor`, pay-balance link (D6). |
| B20 | Payment links (shareable, WhatsApp/QR) | missing | P1 | No link entity/route | Reuse draft-order/invoice (D6): link = signed URL to pay page for fixed amount/items. |
| B21 | In-person / POS payments, Tap to Pay, cash tracking | missing | P3 | No POS | Manual order entry (D6) covers cash recording; card-present only via provider apps. |
| B22 | Crypto payments | missing | P3 | — | Skip unless demand; provider app later. |
| B23 | Provider connect UX: OAuth connect vs paste keys, test/live toggle, verify button | partial | P1 | Paste-keys only, mode auto-detected for Stripe, no connection test, status keys_saved until webhook | Add "Test connection" (provider ping/session dry-run) + explicit test/live toggle per provider; OAuth only where provider offers it (Stripe Connect). |
| B24 | Multiple gateways simultaneously + ordering/fallback | partial | P2 | Multiple methods can be offered per market; no display order control, no failover | `paymentMethods` array order = display order in markets UI. |

## C. Cash on Delivery (Pakistan-critical)

| # | Feature | Status | Pri | Evidence | Exact minimal plan |
|---|---|---|---|---|---|
| C1 | COD enable/disable per store + per market | integrated | — | store-settings codEnabled; Market.codEnabled + methodAvailability | Keep. |
| C2 | COD fee, min/max order, instructions at checkout/confirmation/email | integrated | — | lib/cod-settings.ts; CheckoutForm; confirmation page | Keep; move fee to column (D2); compare bounds in market currency (A18). |
| C3 | Exact "pay on delivery" total on button + summary | integrated | — | CheckoutForm button label + summary | Keep. |
| C4 | Mark COD order paid on delivery / cash collected, courier remittance tracking | missing | P0 | paymentStatus stays `pending` forever for COD; delivered transition doesn't set paid (resource [id] route) | D1 mark-paid + auto-prompt on delivered; `paidAt`, `collectedBy` (courier/cash). |
| C5 | COD confirmation workflow (unconfirmed→confirmed/refused/unreachable, call/WhatsApp one-tap) | spec-only | P0 | jan batch 17 cod-inventory-email.md; order flow pending→confirmed exists (lib/order-detail.ts) but no refused/unreachable, no tel/wa links, no 4h reminder | Add `codStatus` + dashboard actions with prefilled wa.me/tel links; badge + reminder email cron. |
| C6 | Customer confirm/cancel link (signed, no login, expiry) | spec-only | P1 | jan batch 17; abandoned token pattern exists to copy (lib/abandoned-cart.ts) | Signed token route `/s/[slug]/confirm-order?t=` single-use 48h. |
| C7 | Refusal/RTO history per phone, repeat-refuser flag, require advance delivery fee | spec-only | P1 | jan batches 17/21; no phone-history query | Query past refused/cancelled COD by phone+store; warning pill on order + optional advance-fee rule in settings. |
| C8 | Partial COD: advance delivery fee online, rest COD (hybrid) | missing | P1 | Single paymentMethod per order | Depends B3: split tender record (D2 ledger) — pay shipping online, remainder COD. |
| C9 | COD availability by city/zone, blocklist areas | partial | P2 | Market-level only; shipping zones don't gate COD | COD zones reuse shipping-zone city lists in cod settings. |
| C10 | Fake-order guard: phone validation PK/intl, velocity, duplicate warning | partial | P1 | Phone ≥7 digits only (lib/checkout-settings.ts); duplicate guard blocks silently returns existing | PK mobile regex + intl fallback; velocity A25; warn-not-block duplicates per jan 17. |
| C11 | COD reporting: collection rate, refusal rate, cash outstanding | missing | P1 | Analytics has payment-method donut (owner) / funnel; no COD collection metrics | Dashboard card from paymentStatus/codStatus aggregates. |

## D. After checkout: ledger, capture, refunds, admin

| # | Feature | Status | Pri | Evidence | Exact minimal plan |
|---|---|---|---|---|---|
| D1 | Mark manual/COD/bank order as paid (Shopify/Woo core) | missing | P0 | No UI/API writes paymentStatus except Stripe webhook; order PATCH validates status only | Order-detail "Mark paid" (owner/admin, amount defaults total, method note) → paymentStatus=paid, paidAt; audit log. |
| D2 | Seller-order payment ledger (txns: charge/capture/refund/fee, provider ref, minor units) | missing | P0 | `Payment` model is plan billing; Order has Float totals, no txn id/refunded/paidAt; gift merged into discount; COD fee in note | New `OrderPayment` (orderId, provider, providerRef unique, kind, amountMinor, currency, status, raw status) + Order columns `paidMinor, refundedMinor, codFeeMinor, giftMinor, paidAt`. Backfill from paymentStatus. |
| D3 | Authorization → manual capture / void (capture at fulfilment) | missing | P2 | Stripe session = immediate capture; no capture/void actions | Stripe `capture_method=manual` setting + capture/void API actions; aggregators if supported. |
| D4 | Provider refunds (full/partial, to original method) + cumulative cap | partial | P0 | lib/refunds.ts record-only, whole-order status, amount ≤ total once; jan batch 13 spec | Refund via D2 ledger: cumulative refundedMinor ≤ paidMinor, partial keeps order status (`partially_refunded` paymentStatus), provider API call + webhook confirm; COD/bank = payout obligation pending→paid. |
| D5 | Failed/expired online payment lifecycle: retry pay link, release stock/discount/gift, expire awaiting orders | partial | P0 | Webhook sets failed but stock/discount/gift already decremented at order creation and never released; Stripe session created before order tx (orphan session if tx fails; duplicate guard returns order without redirectUrl); confirmation page reachable before payment | Create order first (awaiting_payment, reservation expiry 30m), then session; cron/ webhook-expired releases reservations; "Pay now" retry on confirmation/track; duplicate replay returns fresh redirect. |
| D6 | Draft/manual orders + invoice/payment-request link (admin-created, custom items/prices, payment terms) | missing | P1 | No draft order entity; orders only from checkout | `Order.source=draft` + admin create form reusing checkout maths; signed pay link (B20) with chosen methods; mark-paid D1. |
| D7 | Partial payments / deposits / payment terms (net-30, installments on invoice) | missing | P2 | No balanceDue concept | On D2/D6: multiple OrderPayment rows vs total; balance + due date; reminder email. |
| D8 | Disputes/chargebacks inbox, evidence submission, alerts | missing | P1 | Webhook ignores dispute events (only paid/failed/expired) | Handle Stripe dispute webhooks → order flag + dashboard list + email alert; evidence via provider dashboard link-out first. |
| D9 | Payouts/settlement reporting, fees, reconciliation export | missing | P2 | No payout data; owner revenue is order totals | Record provider fee/net in D2 when webhook provides it; CSV export of OrderPayment. |
| D10 | Receipts/invoices for orders (PDF, tax invoice, credit note) | partial | P2 | Confirmation page + email; Invoice model is plan-billing; no PDF/credit note | Printable invoice page from order (browser print→PDF) + credit note on refund. |
| D11 | Returns portal (customer request, approve, label/instructions, exchange) | spec-only/partial | P1 | Seller-side return record exists; jan batch 13 customer flow not built | Track-page return request (order+email verify) → seller approve → D4 refund flow. Exchanges later. |
| D12 | Order risk/fraud signals (velocity, mismatch, high-value first order, proxy/AVS/CVV) | spec-only | P1 | jan batch 21; no flags on order | Plain rules on checkout (phone/IP velocity, COD refusal history C7, amount threshold) → warning pill; provider risk data stored in D2 when available. |
| D13 | 3D Secure / SCA | partial | P1 | Inherited inside Stripe hosted checkout; not applicable until PK aggregators live; no dynamic-3DS setting | Ensure aggregator hosted pages handle 3DS; document. No custom card fields ever (PCI). |
| D14 | PCI posture: hosted fields/redirect only, no PAN storage | integrated | — | Redirect-only Stripe; credentials encrypted AES-256-GCM, never to browser (lib/payment-connections.ts) | Keep for all adapters; add key-rotation note + masked display already done. |
| D15 | Webhook reliability: signature, idempotency, amount match, replay/DLQ, event log UI | partial | P1 | Signed+idempotent+amount-match done; failed processing after WebhookEvent insert can strand event (order-not-found returns 404 after insert → replay treated duplicate); no retry/visibility | Process-then-mark with status transitions; dashboard webhook log (provider,event,status) + reprocess button. |
| D16 | Payment analytics: conversion by method, failure reasons, funnel | partial | P2 | Funnel page + method donut; no failure-reason capture | Store failure code in D2; method conversion card. |
| D17 | Staff permissions for payments/refunds (roles) | integrated | — | Payments settings + refund owner/admin only (payments route, refund route) | Extend to D1/D4/D6 actions. |
| D18 | Multi-store/owner payment oversight | partial | P3 | Owner orders/revenue pages; no payment-status filters | Add paymentStatus filter to owner orders. |

## E. Extensibility & platform

| # | Feature | Status | Pri | Evidence | Exact minimal plan |
|---|---|---|---|---|---|
| E1 | Payment-provider apps/plugin API (third-party gateways) | missing | P3 | Hardcoded provider list in lib/markets.ts | Adapter interface (B3 pattern) is the internal API; public apps later. |
| E2 | Checkout UI extensions / functions (validation, payment customization, delivery customization) | missing | P3 | No extension points; A10/A15 cover common cases declaratively | Declarative rules first (custom fields, conditional methods); code extensions later. |
| E3 | Headless/API checkout (Storefront API cart→checkout) | partial | P3 | JSON checkout API exists but undocumented as public API; docs/api page lists endpoints | Document checkout API + API keys when demand appears. |
| E4 | POS / in-person (see B21), sales channels (social checkout) | missing | P3 | — | Payment links (B20) cover social selling first. |

## P0 defects found while auditing (fix before/with B3)

1. **PK online payment is a dead end:** five providers accept keys but can
   never take money (`liveCheckout:false`); sellers see "coming soon" after
   connecting. Either ship B3 or stop collecting keys.
2. **COD/bank orders never become paid:** `paymentStatus` has no manual
   transition; revenue/analytics cannot distinguish collected vs outstanding.
3. **Stripe ordering hazard:** session created before order transaction;
   stock/discount/gift decremented for unpaid orders with no expiry/release;
   duplicate-order replay returns no `redirectUrl`, stranding the shopper on
   confirmation for an unpaid order.
4. **Money stored as Float + merged lines:** gift amount inside `discount`,
   COD fee inside `note` — refunds/reporting cannot be exact (cancel-restore
   already special-cases this in resource [id] route and fails when both
   discount+gift applied).
5. **Webhook strand:** `WebhookEvent` inserted before order lookup/amount
   check; a 404/400 leaves the event recorded, so provider retries are
   swallowed as duplicates and a paid order can stay unpaid.
6. **Dead code:** `resolvePaymentMethod` (lib/checkout-payment.ts) unused and
   contradicts market availability — remove to avoid future misuse.

## Exact minimal implementation sequence

All steps included on every plan; free month unchanged; no demo store;
settings stay in Settings → Payments / Checkout / Markets.

1. **Ledger + mark-paid (D2+D1+C4):** `OrderPayment` model + Order minor-unit
   columns + backfill; order-detail Mark paid / record collection; COD
   delivered prompt. Tests: mark-paid audit, analytics exclude unpaid.
2. **Lifecycle hardening (D5+D15+A4):** order-first then provider session,
   reservation expiry + release (stock/discount/gift), idempotency key,
   pay-now retry link, webhook process-then-mark + log. Tests: expired
   session releases stock; replay returns redirect; webhook retry after
   failure succeeds.
3. **Safepay adapter (B3 → B1/B6/B7/B8):** `lib/payments/safepay.ts` hosted
   redirect + verified webhook into D2 ledger; flip `liveCheckout`;
   test-connection button (B23). Tests: sandbox paid/failed/amount-mismatch/
   replay. This single step makes PK cards+wallets+Raast real.
4. **PayFast adapter (B4)** same pattern; then **PayPal (B10)** for
   international sellers; Stripe automatic methods documented/enabled
   (B9-step1/B11/B12).
5. **COD workflow (C5+C6+C7+C11):** codStatus, wa.me/tel actions, customer
   confirm link, refusal history flag, collection reporting.
6. **Refunds done right (D4+D11):** partial/cumulative, provider refund +
   webhook, COD payout obligation, customer return request.
7. **Draft orders + payment links (D6+B20), then deposits/partial (D7/B19),
   hybrid advance-fee COD (C8)** on the same ledger.
8. **Checkout polish:** shipping-rate choice (A14), pickup (A15), prefill
   (A13), custom fields (A10), conditional methods/fees (B15/B16), sticky
   mobile bar + field errors (A24), velocity/bot guard (A25), test orders
   (A26), abandoned app default-on (A20).
9. **Later:** express wallet buttons via Stripe element (B9-step2), saved
   cards (B17), subscriptions (B18), BNPL surfacing (B12), disputes inbox
   (D8), payouts export (D9), invoices/credit notes (D10), fraud flags
   (D12), tipping (A17), address autocomplete (A11), POS (B21).

## Counts

85 features audited: 14 integrated, 28 partial, 33 missing, 10 spec-only
(incl. the 5 PK providers B3/B4/B6/B7/B8, keys-saved but not live).
The checkout form/maths/COD basics are at parity; the gap is concentrated in
PK online money movement (B3/B4), payment lifecycle/ledger (D1/D2/D4/D5),
and COD operations (C4/C5).
# 09 — Markets, Currencies, Languages, Taxes (Shopify + WooCommerce parity audit)

Date: 2026-12-24. Scope: research + audit only, no code edits, no demo store, no secrets.
**Commercial rule (applies to every row below): all features free on all plans; free trial 1 month, then must buy a plan. Never gate markets/currencies/languages/taxes by plan** (unlike Shopify Plus/Advanced gates and paid WPML tiers noted below).

Status key: **integrated** = seller UI + server enforcement + shopper effect all wired · **partial** = some layers wired, a named layer missing/wrong · **missing** = no code · **spec-only** = described in jan/enhancements specs, not in running code.
Priority: **P0** = money/trust correctness, fix before selling cross-border · **P1** = parity sellers will ask for · **P2** = later/advanced.

## Verdict in one paragraph

Storvia already has a real markets core most clones lack: per-country market (currency, manual exchange rate, shipping fee, free-over, COD, delivery estimate, payment methods, tax% override, active/default), business-country vs shopper-country separation with provider eligibility, server-recomputed minor-unit checkout, and a tax engine (inclusive/exclusive, on-shipping, label, tax ID, region rates). The gaps are around it: **storefront browsing/cart still price in base currency while checkout converts (P0 surprise), only 26 countries / free-text currency, no auto exchange rate or rounding, no per-product market price/catalog, no duties/HS, no product tax class, no state/postal address, analytics/reports sum mixed currencies as one number, and languages are effectively missing** — an EN/Urdu label dictionary + toggle exist but are mounted nowhere and translate no store content. Jan batch 23 (`taxes-shipping-checkout.md`) already specs product tax class + tax report; neither is built.

## Reference feature sets (web research)

**Shopify Markets** — one store, markets defined by country/region (also B2B/retail/channel), each with currency (automatic rate + conversion fee, or manual; optional rounding; ~130 currencies via Shopify Payments), catalogs (product inclusion/exclusion, % price adjustment, fixed per-product prices, scheduled rollouts), languages (up to 20, 30 Plus; Translate & Adapt auto-translation), domain/subdomain/subfolder per market with hreflang, per-market theme/checkout content (Advanced/Plus), duties & import taxes at checkout (line item or included; HS-code based; fee) or Managed Markets (merchant of record), tax-inclusive vs exclusive display per market, geolocation recommendation/redirect. Sources: https://scandiweb.com/blog/shopify-markets/ · https://www.openborder.com/blog/shopify-markets · https://lokalize.app/blog/shopify-markets-guide · https://aqsashahzad.com/blog/shopify-markets-setup-guide/

**WooCommerce core + WPML** — core: one base currency, tax classes (standard/reduced/zero/custom), rate rows by country/state/postcode-range/city with priority, compound (stacked) rates, shipping-tax class, prices entered incl/excl tax, display incl/excl in shop vs cart/checkout, tax based on shipping/billing/shop address, CSV rate import, automated tax via WooCommerce Tax (supported countries). Multi-currency/languages are **not core**: WPML adds 200+ currencies, switcher, currency by location/language, manual + automatic (hourly–monthly) exchange rates, custom per-currency prices and shipping rates, payment gateway per currency, full translation (products/variations/taxonomies/URLs/checkout/emails), multilingual SEO (hreflang, sitemaps), shared stock across languages. Sources: https://wordpress.org/plugins/woocommerce-multilingual/ · https://wpml.org/documentation/wpml-core-and-add-on-plugins/woocommerce-multilingual/ · https://quaderno.io/guides/woocommerce-sales-tax/ · https://ymmv.co/set-up-tax-rates-woocommerce/

Storvia should copy the *capability*, not the gating/fees: no conversion %, no duties %, no language cap, no paid tier.

## Evidence map (current code)

| Area | Files |
|---|---|
| Market model/logic | `lib/markets.ts` (300 lines: `Market`, `COUNTRIES` 26, `PROVIDERS_BY_BUSINESS_COUNTRY`, `normalizeMarket`, `marketsFromSettings`, `marketForCountry`, `toMarketMinor`, `formatMoney`, `currencyExponent`, `methodAvailability`, `validateMarket`, `computeTotals`) |
| Seller UI/API | `app/dashboard/[storeSlug]/settings/markets/page.tsx`, `components/markets-payments-settings.tsx` (`MarketsSettings`), `app/api/dashboard/[slug]/markets/route.ts` (owner/admin, ≤30 markets, 1 default, 1/country, legacy-key sync), nav `components/settings-nav.tsx` |
| Shopper | `components/market-selector.tsx` (header, >1 market only, localStorage `storvia-market-<slug>`), `app/s/[storeSlug]/layout.tsx` (passes active markets), `components/storefront.tsx` `CheckoutForm` (country select, `conv()`, exact total), `app/api/s/[slug]/checkout/route.ts` + `shipping-quote/route.ts` (server recompute, reject unserved country) |
| Tax | `lib/tax-settings.ts` (`normalizeTaxSettings`, `computeTax`, region rates), `app/dashboard/[storeSlug]/settings/taxes/page.tsx`, `components/settings-sections.tsx` `TaxesSettings`, `app/api/dashboard/[slug]/settings-section/route.ts`, `components/tax-id-line.tsx` (order detail + confirmation) |
| Storage | No Market/Tax tables: `Store.settings` JSON blob (`businessCountry`, `markets[]`, tax keys); `Order.currency` + `Order.marketCountry` + `Order.tax Float` (`prisma/schema.prisma:165-170`); Product/Variant price `Float` base-currency only |
| Language | `lib/i18n.ts` (en/ur, ~55 chrome labels), `components/language-toggle.tsx` (`useLocale`, cookie+localStorage, `dir=rtl`) — **grep: imported by no page/layout** |
| Jan specs | `shared/markets.ts` (origin of lib version; integrated + extended), `shared/taxes-shipping-checkout.md` batch 23 (product tax class, tax report = spec-only) |

## A. Markets

| # | Feature (Shopify / Woo) | Status | Evidence / gap | Pri |
|---|---|---|---|---|
| A1 | Multiple country markets, active/draft, one default | integrated | `Market.active/isDefault`; API enforces ≥1 active, exactly 1 default, ≤30, 1/country | — |
| A2 | Business country ≠ shopper country; provider eligibility by business country (Stripe not for PK) | integrated | `PROVIDERS_BY_BUSINESS_COUNTRY`, `providerUnavailableReason`, markets+payments APIs/UI | — |
| A3 | Per-market shipping fee, free-over (after discount), delivery estimate | integrated | `shippingFeeMinor/freeShippingOverMinor/deliveryEstimate`; checkout + shipping-quote enforce; note: configured markets **bypass shipping zones** (`checkout/route.ts` shipQuote fee 0 branch) | P1 unify |
| A4 | Per-market payment methods + COD on/off, greyed with reason, never fake pay button | integrated | `paymentMethods/codEnabled`, `methodAvailability`; online non-Stripe = "coming soon" (payments area, not markets) | — |
| A5 | Per-market tax % override | integrated | `Market.taxPercent` null=store tax; checkout + CheckoutForm apply (clears region rates) | — |
| A6 | Storefront country/currency selector, remembered per store | integrated | `market-selector.tsx` + checkout select share localStorage key; hidden if 1 market | — |
| A7 | Reject checkout to unserved/inactive country server-side | integrated | checkout + shipping-quote 400 "We don't deliver to … yet" (only when `configured`; legacy stores accept any) | P1 |
| A8 | All ~240 countries/regions; multi-country (EU) market; rest-of-world market | partial | `COUNTRIES` hard-coded 26; one country per market; no region grouping, no RoW catch-all market | P1 |
| A9 | Market name, conditions beyond country (B2B company, channel, POS location) | missing | Market keyed only by `country`; no name/B2B/channel markets (B2B is its own parity area) | P2 |
| A10 | Catalog per market: include/exclude products, % adjustment, fixed prices, rollout schedule | missing | No catalog/price-list model; every product sellable everywhere at converted price | P1 |
| A11 | Per-market theme/content/promotions, checkout customisation | missing | One theme/sections for all markets | P2 |
| A12 | Domain/subdomain/subfolder per market + hreflang | missing | Domains exist per store (`lib/store-domains.ts`) but not per market/language; no hreflang anywhere | P2 |
| A13 | Geolocation: detect visitor country, recommend/redirect, remember | missing | Default market until manual pick; no IP/`Accept-Language` detection | P1 |
| A14 | Market analytics (sales/orders/conversion by market & currency) | partial | `Order.marketCountry/currency` stored, but analytics/reports don't break out by market and sum totals across currencies (see C8) | P0/P1 |
| A15 | Discounts/gift cards scoped or valued per market | partial | Discount % converts fine; fixed-amount discount, min-order, gift-card balance, COD fee/min/max are base-currency numbers converted by rate at checkout — seller cannot set per-market amounts; COD eligibility checked in base currency (`codEligibilityError` on base subtotal) while fee converts | P1 |
| A16 | Locations/inventory per market, fulfilment routing | missing | Single stock count; no locations (inventory area) | P2 |

## B. Currencies & pricing

| # | Feature | Status | Evidence / gap | Pri |
|---|---|---|---|---|
| B1 | Base/store currency + per-market currency, order stored in market currency | integrated | `settings.currency`, `Market.currency`, `Order.currency/marketCountry`, item prices converted on order | — |
| B2 | Manual exchange rate per market, server-side minor-unit conversion | integrated | `exchangeRate`, `toMarketMinor`, checkout recomputes from product IDs; client prices ignored | — |
| B3 | **Converted prices while browsing (home/shop/product/cart/search/wishlist)** | **partial — P0** | Only checkout converts (`CheckoutForm.conv`). Home/shop/product/cart use `themeObj.currency||'Rs'` + base price (`app/s/[storeSlug]/page.tsx:12`, `shop/page.tsx:18`, `product/[id]/page.tsx:13,51`, `cart/page.tsx:7`, `CartView`). Shopper picks AED in header, sees Rs prices, then AED total at checkout = trust-breaking surprise | **P0** |
| B4 | Automatic exchange rates (daily refresh, source, stale fallback) | missing | Seller types rate once; silently goes stale; no `rateUpdatedAt`/source | P1 |
| B5 | Price rounding rules (e.g. .99 / nearest 5 / whole) after conversion | missing | Raw `Math.round` to minor unit only | P1 |
| B6 | Fixed per-product/variant price per market (price list) | missing | No override table/JSON; conversion only | P1 |
| B7 | Full ISO currency list with symbols; validate currency code | partial | Market currency is free-text 3 letters (any `XYZ` accepted, `validateMarket` regex only); general settings limited to 12 values incl. symbols `Rs/$/€/£` (`STORE_CURRENCIES`, `lib/store-settings.ts`) — symbol-vs-ISO ambiguity (`Rs`≠`PKR` patched in `marketsFromSettings`) | P1 |
| B8 | Correct money formatting per currency/locale (symbol, position, decimals, grouping) | partial | `formatMoney` handles PKR + exponent table (JPY/KRW/VND 0, KWD/BHD/OMR/JOD/TND 3) but renders others as `USD 12.00` (code prefix, fixed decimals); storefront `money()` in `lib/utils.ts:2` is `${currency} ${toLocaleString(undefined)}` — no `Intl.NumberFormat` anywhere | P1 |
| B9 | Base currency change safety (lock after first order / warn re-pricing) | missing | Seller can flip `settings.currency`/default market currency; existing product prices silently reinterpreted; no warning | P0 |
| B10 | Payout/settlement currency vs presentment currency; conversion fee disclosure | partial | Stripe session charged in market currency; COD/bank in market currency; no settlement-currency concept or fee disclosure (correctly no Storvia fee — state it) | P2 |
| B11 | Currency switcher independent of country (same country, 2 currencies) | missing | Currency bound 1:1 to market/country (Shopify-like; WPML allows switcher-only). Acceptable if documented | P2 |
| B12 | Compare-at/sale price, unit price per market | partial | `compareAt` converts only where `conv` used (checkout doesn't show it; product page base) — fixed by B3 | P1 |

## C. Taxes & duties

| # | Feature | Status | Evidence / gap | Pri |
|---|---|---|---|---|
| C1 | Charge tax on/off, rate %, label (GST/VAT/Sales tax), tax ID/NTN on order/confirmation | integrated | `lib/tax-settings.ts`, Taxes settings UI/API, `TaxIdLine` | — |
| C2 | Prices include tax (extract, don't add) vs add at checkout; per-market display | partial | Store-wide `taxInclusive` works in math + checkout line "included"; **per-market inclusive/exclusive missing** (EU incl. vs US excl. in one store — Shopify) and product pages never show tax-inclusive note | P1 |
| C3 | Tax on shipping toggle | integrated | `taxOnShipping` in `computeTax` (note: when market tax override set, store `taxOnShipping/label/inclusive` still inherited — undocumented) | P2 doc |
| C4 | Region rates (city/country override) | partial | `taxRegionRates` free-text `Lahore: 5`, city-then-country exact match; no state/province, postcode, priority, compound/stacked rates (Woo), no rate table UI/CSV import; market override discards region rates | P1 |
| C5 | Product tax class / taxable flag (standard/reduced/zero/exempt, digital) | **missing (spec-only)** | Jan batch 23 specs standard/zero; `Product`/`Variant` have no tax fields; `computeTax` taxes whole subtotal — zero-rated item in mixed cart impossible | **P0/P1** |
| C6 | Tax based on shipping vs billing vs shop address; nexus/registration per jurisdiction | missing | Always shopper market country + entered city; no billing address at all, no registrations list | P2 |
| C7 | Duties & import taxes at checkout (DDP) / included in price; HS codes, country of origin, de-minimis | missing | No duty field on market/order, no HS/origin on product; cross-border total excludes duties with no "duties may apply" notice | P1 notice, P2 calc |
| C8 | Tax report + sales by currency (filing-ready CSV) | **missing (spec-only)** | Jan batch 23; `lib/sales-report.ts` takes one `settings.currency` label and sums `Order.total/tax` across currencies into one figure — wrong for multi-market stores | **P0** |
| C9 | Tax breakdown stored per order (rate, label, inclusive, region, per-line tax) for invoice/refund | partial | Only `Order.tax Float` total stored; rate/label/inclusive returned in checkout response but not persisted — invoice/refund/report can't reconstruct; refunds of tax unverified here | P1 |
| C10 | Customer VAT/tax-ID capture + B2B reverse charge / exemption | missing | Checkout has `company` field only; no VAT ID validation/exemption | P2 |
| C11 | Automated rates (Shopify Tax / WooCommerce Tax), threshold alerts, filing | missing | Manual rates only. Do **not** fake automation; manual + clear "you file" copy is honest parity for PK-first sellers | P2 |
| C12 | Rounding: per-line vs per-order, minor-unit exactness | partial | Checkout money is minor-unit integer; tax computed in major float then rounded (`computeTax` round 2dp — wrong exponent for JPY/KWD), discount/gift/COD converted separately can drift ±1 minor vs displayed lines | P1 |
| C13 | Address fields tax/shipping need: state/province, postal code, country (structured) | **missing** | Checkout/order/customer have free `address` + `city` only; country derived from market pick, not address — state/postcode tax & zones impossible, courier labels weak | **P1** |

## D. Languages & localisation

| # | Feature | Status | Evidence / gap | Pri |
|---|---|---|---|---|
| D1 | Storefront/checkout in shopper language; language selector | **missing in effect** | `lib/i18n.ts` en/ur ~55 chrome labels + `language-toggle.tsx` exist but **mounted nowhere** (no importer); storefront/checkout strings hard-coded English | **P1** |
| D2 | Seller-chosen store languages, default + published/draft, per-market language | missing | No language settings screen (Settings nav: General/Markets/Payments/Checkout/Shipping/Taxes/Domains/Notifications/Staff/Billing), no `Market.language` | P1 |
| D3 | Translate store content: product/collection/page/blog/theme sections, policies | missing | No translation storage on any model; content single-language | P1 |
| D4 | Translate checkout, account, emails/notifications per shopper | missing | Email templates single-language; order doesn't store locale | P1 |
| D5 | Auto/machine translation + manual edit, fallback to default | missing | No provider; manual-first is acceptable, never auto-publish unreviewed | P2 |
| D6 | RTL layout (Urdu/Arabic), `lang/dir`, localised fonts | partial | Toggle sets `document.dir=rtl` for ur; untested since unmounted; no RTL CSS audit, no Arabic | P1 with D1 |
| D7 | Locale formats: numbers, dates, address/phone per country | partial | Timezone setting exists (12 zones, `STORE_TIMEZONES`); dates use browser locale/`en-GB`/`en-PK` ad hoc; no per-market date/number format (see B8) | P2 |
| D8 | Multilingual SEO: hreflang, localised slugs/sitemap/meta | missing | Single slug/URL per product; no hreflang | P2 |
| D9 | Admin/dashboard language for seller (EN/Urdu) | partial | Same unmounted toggle/dictionary was aimed at chrome incl. dashboard/owner labels; wiring it into dashboard header is the cheapest visible win | P1 |
| D10 | Currency-by-language / language-by-market auto-pairing | missing | Market selector and (unmounted) language toggle independent | P2 |

## Exact minimal implementation plan (in order; each step shippable alone)

All steps: settings stay in `Store.settings` JSON unless noted; no plan gating; minimal text, custom dropdowns, white-glass; server recomputes money; exact total before Place Order; legacy single-market stores unchanged.

1. **P0 — One price everywhere (B3/B12).** Add `lib/market-context` client hook reading `storvia-market-<slug>` + `storvia-market` event (selector already dispatches it); pass markets config into home/shop/product/cart/search/wishlist like checkout already receives; render every price via `conv()`+`formatMoney`. Acceptance: pick AE market → product, cart, checkout all AED, same converted unit price; base-market store byte-identical.
2. **P0 — Never sum currencies (C8/A14).** `lib/sales-report.ts`, analytics, dashboard KPIs: group by `Order.currency` (and `marketCountry`), one row/section per currency, CSV gains `currency,marketCountry,tax` columns + tax-by-currency summary (= jan tax report). Acceptance: PKR+USD orders never added together anywhere.
3. **P0 — Base-currency lock (B9).** In markets/general save: if store has orders and default currency changes, require explicit confirm copy "Product prices stay same numbers, now in X"; log activity. No schema change.
4. **P1 — Countries/currencies data (A8/B7/B8).** Replace 26-country list with full ISO 3166 + ISO 4217 tables in `lib/markets.ts` (code,name,currency,symbol,exponent); market currency becomes dropdown (default = country's), API validates against table; `formatMoney` → `Intl.NumberFormat(locale,{style:'currency',currency})` keeping Rs whole-rupee rule; retire symbol values (`Rs/$/€/£`) via `marketsFromSettings` mapping. Multi-country market: allow `countries[]` per market (EU) keeping `country` as primary for back-compat.
5. **P1 — Auto rate + rounding (B4/B5).** Market fields `rateMode:'manual'|'auto'`, `rounding:'none'|'whole'|'99'|'5'`; daily cron fetch from a free FX source into `PlatformSetting` cache, auto markets read cache, manual untouched, stale >48h falls back to last rate + seller banner. Rounding applied in `toMarketMinor` only (single choke point) so display=checkout.
6. **P1 — Product tax class (C5) + persisted tax snapshot (C9/C12).** `Product.taxClass:'standard'|'zero'` (additive Prisma column, default standard; variant inherits); checkout splits taxable/zero subtotals, `computeTax` in minor units with currency exponent; store `Order.taxRate/taxLabel/taxInclusive` (additive columns). Taxes UI: one line explaining classes; product form: one dropdown. Jan batch 23 bar met.
7. **P1 — Structured address (C13/C4).** Checkout + Order/Customer additive `state,postalCode,country` (country defaults to market, editable only within served markets); tax region rates match city/state/country; shipping zones gain state/postcode-prefix match. Keep fields optional for PK COD (city+phone still enough).
8. **P1 — Languages v1 (D1/D2/D6/D9, then D3/D4).** (a) Mount `LanguageToggle` in dashboard + storefront header; route storefront/checkout chrome strings through `t()`; seller setting `languages:['en','ur',…]`, `defaultLanguage`, optional `Market.language`; shopper choice in cookie/localStorage, `Order.locale` stored. (b) Content translations JSON on Product/Collection/Page (`translations:{ur:{title,description}}`), fallback default, edit fields in existing forms; email templates pick order locale. Start en/ur/ar (RTL pair) — architecture locale-generic, no cap.
9. **P1 — Catalog/price overrides (A10/B6) + duties notice (C7).** Market fields `priceAdjustPercent`, `excludedProductIds[]`, `fixedPrices:{productId:minor}`; enforced in storefront listing + checkout (excluded = unavailable error). Duties: market `dutiesMode:'not_collected'|'included_note'` + checkout line "Import duties may apply" when market≠business country — honest notice before any calculator; HS/origin fields on product only when DDP calculation is actually built (P2, needs data provider — never invent rates).
10. **P1 — Geolocation (A13) + per-market inclusive tax (C2).** Read platform geo header if present, else `Accept-Language`; pre-select (never force-redirect) matching active market/language, manual pick always wins. `Market.taxInclusive?:boolean|null` overrides store setting.
11. **P2 — Later:** per-market domain/subfolder + hreflang (A12/D8), theme content per market (A11), B2B/channel markets (A9), VAT-ID/reverse-charge (C10), compound/postcode tax tables + CSV import (C4 full Woo parity), auto-translation provider (D5), settlement currency (B10).

## Tests to add with each step

Conversion display=checkout equality (JPY 0-dec, KWD 3-dec, PKR whole), rounding modes, excluded product checkout rejected, zero-rated mixed cart tax, inclusive extraction per market, mixed-currency report separation, unserved-country rejection, stale-FX fallback, ur RTL checkout + email locale, legacy store (no markets key) totals unchanged.
# 10 — Shipping zones, rates, pickup & delivery: Shopify + WooCommerce parity audit

Date: 2026-12-24. Scope: research + audit only, no code edits. No demo store.
**Plan rule (applies to every row): all features free on all plans; free plan = 1 month only, then must buy. Never gate any shipping feature by plan** (Shopify gates carrier-calculated rates to Advanced/Plus or paid add-on — Storvia must not copy that gate).

Sources (web, checked 2026-12-24):
- Shopify: https://help.shopify.com/en/manual/fulfillment/features-overview ; https://shopexperts.com/help/shopify-shipping-setup ; https://goingstellar.ro/research/shopify-shipping-rates-setup-profiles-zones-and-plan-limits/
- Shopify local delivery/pickup: https://www.sledge-app.com/blog/shopify-local-delivery/ ; https://kitelane.com/blog/local-delivery-pickup-setup/
- WooCommerce: https://woocommerce.com/document/before-you-start/ ; https://woocommerce.com/posts/set-up-shipping-strategy/ ; https://www.wplegible.com/guides/woocommerce-delivery-settings/

Jan specs audited: `~/workspace/side-chats/1da6e9fb-7bef-4758-a43b-fc42d71e507b/shared/taxes-shipping-checkout.md` (batch 23: zones by country/province/city, flat/weight/order-value, free threshold after discount, local pickup, estimate, server-side rate) and `courier-urdu.md` (batch 19: TCS/Leopards/PostEx/Trax/M&P booking, labels, tracking sync, COD remittance).

Status key: **integrated** = works end-to-end in checkout/order · **partial** = exists but incomplete/dead in a real path · **missing** = no code · **spec-only** = jan/enhancement text, no implementation.

## Verdict in one paragraph

Storvia has a real, server-quoted zone engine (`lib/shipping-zones.ts`, 116 lines) with a decent editor and test-quote — better than a flat fee — but it is **not yet Shopify/Woo parity** because of four structural gaps: **(1) the customer never chooses a rate** (cheapest auto-wins, so Standard vs Express in the starter template is pointless — Express can never be bought); **(2) configuring Markets silently disables zones entirely** in both quote and checkout, contradicting the Settings copy that says zones "refine" the default market; **(3) per-kg pricing is dead in real checkout** (no product/variant weight exists, checkout never passes `weightKg`); **(4) there is no pickup, no local-delivery method, no locations, and the chosen zone/rate/estimate is not saved on the Order** (only a `shipping Float`). Fix those four and Storvia covers the core of both platforms; profiles/classes, postal/province zones and carrier rates are the next tier.

## Feature table

### A. Zones & destinations

| # | Feature (S=Shopify, W=Woo) | Status | Priority | Evidence in Storvia |
|---|---|---|---|---|
| A1 | Shipping zones grouping destinations with own rates (S+W) | integrated | — | `lib/shipping-zones.ts` `ShippingZone{countries,cities,rates,active}`, stored in `Store.settings.shippingZones` JSON (no table); cap 30 zones / 20 rates per zone in `normalizeZones` |
| A2 | Zone by country (S+W) | integrated | — | `zoneScore()` country match; `*` = rest-of-world catch-all |
| A3 | Zone by city (W via postcode; jan batch 23) | integrated | — | `cities[]`, city match (score 2) beats country (1) beats catch-all (0) in `matchZone()` |
| A4 | Zone by state/province (S regions, W state/county) | missing | P1 | No `provinces` field; checkout form has no province field (`components/storefront.tsx:137,202` — name/email/phone/company/address/city only) |
| A5 | Zone by postcode/ZIP incl. wildcard `SW1*` + ranges `90210...99000` (W; S local delivery) | missing | P1 | No postal field anywhere in zone type or checkout |
| A6 | Rest-of-world / "locations not covered" fallback zone (W) | partial | P1 | `*` country works, but if nothing matches it silently falls back to flat `shippingFee` (`quoteShipping` tail) — seller cannot make uncovered = "we don't deliver there" |
| A7 | Restrict selling/shipping countries; checkout blocked outside (S markets, W Shipping location(s)) | partial | P1 | Only via Markets: `shipping-quote/route.ts` rejects unknown `marketCountry`; without Markets, any country is charged the flat fee. No "disable shipping entirely" switch (W) |
| A8 | Zone priority: W first-match top-down + drag reorder; S country in only one zone per profile | partial | P2 | Specificity scoring instead of order; ties = first in array wins, but editor has no reorder UI and no overlap/duplicate-country warning (`validateZones` only checks duplicate names, active-rate presence, min≤max) |
| A9 | Duplicate/copy zone, bulk edit (S/W admin conveniences) | missing | P3 | Editor: add/delete zone+rate only (`components/shipping-zones-editor.tsx`) |
| A10 | Per-market shipping (currency + fee per country) (S shipping-by-market, newer) | partial — **conflicts** | **P0** | `lib/markets.ts:43-46` `shippingFeeMinor/freeShippingOverMinor/deliveryEstimate` per market; but when `cfg.configured`, quote+checkout ignore zones completely (see Bugs) |
| A11 | Multiple origin locations / warehouses, fulfil-from choice (S Locations; W via extensions) | missing | P2 | No Location model in `prisma/schema.prisma` (models list has no Location/Shipment); single store address in settings |
| A12 | Shipping profiles: product groups with own zones/rates, ≤99 custom + general (S) | missing | P1 | One zone set for whole store; Product has no profile/class field (`schema.prisma:102-126`) |
| A13 | Shipping classes: bulky/fragile labels, per-class cost, per-class vs per-order (most-expensive) calc (W) | missing | P1 | No class field on Product/Variant, no class cost in rate type. (Profiles A12 *or* classes A13 — implement one, see plan) |
| A14 | Product "requires shipping" off / virtual-downloadable = no shipping (S+W) | missing | P1 | No `requiresShipping`/digital flag; digital-only cart still charged shipping. `lib/store-settings.ts:9` lists "Digital Products" category only |

### B. Rates & pricing rules

| # | Feature | Status | Priority | Evidence |
|---|---|---|---|---|
| B1 | Flat rate per zone, named (Standard/Express) (S+W) | integrated | — | `ShippingRate{name,price,active}`; editor fields; starter template `starterZones()` same-city/nationwide/international |
| B2 | **Customer chooses among rates at checkout** (S+W core) | **missing** | **P0** | `quoteShipping` sorts applicable rates and returns cheapest only; checkout UI shows one line `Shipping (rateName)` (`storefront.tsx:244`). Express (450) in starter template is unreachable while Standard (250) exists |
| B3 | Order-value (price-based) tiers min/max (S; W via table-rate ext) | integrated | — | `minOrder/maxOrder` window filters rates; validated min≤max. Note: tiers are separate rates, and B2 means only cheapest tier shows |
| B4 | Free shipping threshold per rate + store-wide (S+W) | integrated | — | `rate.freeOver` OR `settings.freeShippingOver`; measured on discounted subtotal in checkout (`subtotal-discount`, `app/api/s/[slug]/checkout/route.ts:57`) = jan batch-23 rule ✓ |
| B5 | Free-shipping bar / progress in cart+checkout (app-level S/W) | integrated | — | `lib/free-shipping.ts`, `components/free-shipping-bar.tsx`, app key `freeshipping` in `lib/apps.ts:8`. Caveat: uses store-wide threshold only, not zone rate's `freeOver`; hidden when Markets configured (`storefront.tsx:237`) |
| B6 | Weight-based tiers (0–1kg, 1–5kg…) (S; W formula) | partial | **P0** | Only linear `perKg` surcharge (`price + perKg*weight`), no tier table — and see B7 |
| B7 | Product/variant weight (+ dimensions, package/box presets) feeding rates (S+W) | **missing → perKg dead** | **P0** | No weight/dimension column on Product/Variant; checkout + storefront quote never pass `weightKg` (only editor test-quote and public quote API accept it). A seller setting Per-kg charges customers **0 extra** in real orders |
| B8 | Per-item / quantity formula `[qty]`, % of order, `[fee]` (W flat-rate cost formula) | missing | P2 | Rate = fixed + perKg only |
| B9 | Handling fee / per-order surcharge, packaging fee | missing | P3 | Can be faked into flat price; no separate line |
| B10 | Carrier-calculated live rates at checkout (S UPS/FedEx/USPS…; W carrier extensions) | spec-only | P2 | Jan batch 19 (PK couriers) — no code: grep carrier/courier in app/lib/components/prisma = only policy text + email-template sample string. Must be free on all plans if built |
| B11 | App/third-party calculated rates (S carrier-or-app rate type) | missing | P3 | No rate-provider hook |
| B12 | Rate tax status: taxable/none, tax-on-shipping, tax class (S+W) | integrated | — | `lib/tax-settings.ts` `taxOnShipping`, `computeTax({shipping})`; checkout passes ship fee. No per-rate tax toggle (store-wide only) — acceptable |
| B13 | Free shipping via coupon (W: requires coupon / min OR coupon / min AND coupon; S discount) | missing | P1 | `lib/discounts.ts` has no free-shipping type (grep ship = 0 hits); Discount model `type` percent/fixed only |
| B14 | Hide paid rates when free shipping available (W setting) | missing | P2 | Moot until B2; add with rate choice |
| B15 | Rate conditions: customer group, product/category in cart, day/time (extensions both) | missing | P3 | Only subtotal window + zone |
| B16 | Delivery estimate per rate shown at checkout (S transit time; W method title) | integrated | — | `rate.estimate` free text, shown `Delivery: …` (`storefront.tsx:245`), returned in checkout response |
| B17 | Computed delivery **date** range (processing + transit, cut-off time, business days) (S) | missing | P2 | Estimate is typed text only; no processing-time/cut-off fields |
| B18 | Rate name/estimate localisation, per-currency rate amounts (S local-currency rates) | partial | P2 | Markets give per-country fee in local currency; zone rates are single-currency numbers converted via `toMarketMinor` in checkout |

### C. Pickup & local delivery

| # | Feature | Status | Priority | Evidence |
|---|---|---|---|---|
| C1 | Pickup in store / local pickup as checkout method (S+W core) | **missing** (jan batch 23 spec) | **P0** | Grep pickup in app/lib/components/prisma: only returns-policy copy ("we arrange pickup"). No method toggle, no Ship/Pick-up choice at checkout |
| C2 | Multiple pickup locations, customer picks one (S; W block-checkout pickup locations) | missing | P1 | No locations (A11); store address is one settings string |
| C3 | Pickup fee: S always free; W optional cost | missing | P1 | Implement optional fee (covers both; default 0) |
| C4 | Expected pickup time / processing time per location (S) | missing | P1 | — |
| C5 | Pickup instructions in confirmation + "ready for pickup" notification, mark-ready flow (S; W emails) | missing | P1 | Order statuses pending→confirmed→shipped→delivered (`lib/order-detail.ts:9-16`); no ready-for-pickup state; email templates have no pickup variant |
| C6 | Pickup only if location can fulfil whole order / stock at location (S) | missing | P3 | Depends on A11 inventory-by-location; skip until locations exist |
| C7 | Local delivery as distinct method (own zones/fees, beside shipping) (S; W = zone+flat rate) | partial | P1 | Can be approximated by a same-city zone rate (starter template does), but it is not a separate method, has no radius/postal area, phone/instructions handling, or min-order per area beyond rate window |
| C8 | Local-delivery area by radius ≤160km from verified address, ≤10 zones/location, ring pricing (S) | missing | P2 | No geocoding/distance anywhere. City-list zones (A3) are the PK-appropriate substitute first |
| C9 | Local-delivery area by postal-code list + wildcards (S) | missing | P2 | Same as A5 |
| C10 | Local delivery min order + price tiers (free over X), delivery info text at checkout+email (S) | partial | P2 | Rate `minOrder/freeOver/estimate` cover price logic; no delivery-info text field, not in confirmation email |
| C11 | Delivery instructions + required phone for local delivery (S) | partial | P2 | Checkout has phone + generic `note`; no dedicated instructions field, note may be hidden by checkout settings |
| C12 | Pickup points / carrier parcel-locker network choice (S pickup points; W extensions) | missing | P3 | — |
| C13 | Delivery/pickup **date & time-slot picker**, cut-offs, blackout dates, daily cap (app-level on both S+W — not native) | missing | P3 | Explicitly app-tier on both platforms; only build if sellers ask (food/bakery). Note in docs as roadmap, don't block parity claim on it |
| C14 | Split shipping: items from different profiles/locations = separate packages/rates summed (S) | missing | P2 | Single quote per order; depends on A12/A11 |

### D. Checkout & cart experience

| # | Feature | Status | Priority | Evidence |
|---|---|---|---|---|
| D1 | Server-side rate calculation; client cannot tamper to cheaper zone (jan batch 23) | integrated | — | Checkout re-quotes server-side from city/country/subtotal-discount; public `shipping-quote` is display-only. ✓ (When B2 lands, client sends rate **id** only, server re-prices it) |
| D2 | Exact total incl. shipping before placing order; shipping updates as city typed | integrated | — | `storefront.tsx:164-176,244-249` same `quoteShipping` client+server; "Enter your city" hint |
| D3 | Cart shipping calculator (enter destination on cart, see methods) (W; S at checkout) | missing | P1 | Cart page says "Shipping … at checkout" (`storefront.tsx:117`); quote API exists, so UI-only addition |
| D4 | Hide shipping costs until address entered (W setting) | partial | P2 | Always shows a fee (flat fallback) even with empty city — can mislead; no toggle |
| D5 | Default destination: geolocate / shop country / billing vs shipping address (W) | partial | P2 | Market country remembered in localStorage (`storefront.tsx:127`); no separate billing/shipping address (single address — fine for COD-first PK, note as deliberate) |
| D6 | No-method-available error state ("we don't deliver to X") instead of silent charge | partial | **P1** | Markets path errors ✓; zones path never errors — flat fallback always charges (A6). Seller who set zones for PK only still "ships" worldwide at flat fee |
| D7 | Address fields: province, postal code, country select (S+W) | partial | P1 | Country = market select only; no province/postal (blocks A4/A5/C9) |
| D8 | Address validation/autocomplete (S; W extensions) | missing | P3 | Free-text city (typos silently miss city zone → pricier rate). Cheap win: city datalist from zone cities |
| D9 | Shipping policy page + rates/estimate on product page (S+W themes) | partial | P2 | `lib/policies.ts:43` shipping policy template exists; product page shows no delivery estimate/fee |
| D10 | Debug mode: show matched zone (W) | partial | P3 | Editor "Test a quote" covers seller-side debugging ✓ (`shipping-zones-editor.tsx:104-118`); no storefront debug |

### E. Orders, fulfilment, admin

| # | Feature | Status | Priority | Evidence |
|---|---|---|---|---|
| E1 | Order snapshot: method, zone, rate name, estimate, pickup location saved on order (S+W) | **missing** | **P0** | `Order` has only `shipping Float` (`schema.prisma:169`); checkout response returns `shippingZone/shippingRate/deliveryEstimate` but `order.create` doesn't persist them. Seller can't see which rate was bought; support/refund disputes unanswerable |
| E2 | Tracking number + carrier + tracking link on order, customer notified (S+W) | missing (spec-only batch 19) | P1 | No tracking fields on Order; `lib/order-tracking.ts` is status timeline only; email template sample string mentions TCS but nothing populates it |
| E3 | Courier booking, airway bill, printable label, bulk book (PK: TCS/Leopards/PostEx/Trax/M&P) | spec-only | P2 | Jan batch 19 full spec; zero code. Manual tracking entry (E2) is the minimal first step |
| E4 | Shipment status sync (webhook/poll), COD remittance reconciliation | spec-only | P2 | Batch 19; order status is manual |
| E5 | Partial/split fulfilment, multiple shipments per order (S+W) | missing | P2 | One status per order |
| E6 | Admin shipping settings in Settings, owner/admin only, validation inline | integrated | — | `app/dashboard/[storeSlug]/settings/shipping/page.tsx` + duplicate `app/dashboard/[storeSlug]/shipping/page.tsx` (two routes, same editor — consolidate); POST owner/admin-gated, merges settings JSON without wiping other keys ✓ |
| E7 | Starter/template zones for new sellers | integrated | — | Pakistan template (same-city 150 / nationwide 250+express 450 / intl 2500+800/kg) — but same-city zone has empty `cities[]`, so it matches all Pakistan and ties with nationwide (first wins = 150 everywhere) until seller adds own city; editor tip warns ✓ |
| E8 | Shipping reports: shipping charged vs cost, by zone/method | missing | P3 | Analytics exist generally; no shipping breakdown (can't, until E1) |
| E9 | International: duties/taxes DDP, HS codes, origin (S Markets Pro; W extensions) | missing | P3 | Out of minimal scope; note only |
| E10 | Returns shipping / return pickup label (S returns; W extensions) | missing | P3 | Policy text promises pickup arrangement; no flow |

## Bugs / contradictions found (fix before adding features)

1. **Markets override zones silently (P0).** `app/api/s/[slug]/shipping-quote/route.ts:24-32` and `checkout/route.ts:56-59`: if markets configured, fee = market flat fee, zone/rate = null. Yet `settings/shipping/page.tsx:14` tells seller "Zones refine city rates in your default market" — false today. A seller who enables Markets loses city pricing with no warning.
2. **Per-kg is a no-op in real orders (P0).** Editor lets seller set Per kg and test-quote shows it working (manual weight input), but checkout passes no weight and products have none → customers never pay it. Test-quote actively misleads.
3. **Express unreachable (P0, = B2).** Cheapest-wins makes every non-cheapest rate dead config, including the shipped starter template's Express.
4. **Starter same-city zone matches whole country** until edited (E7) — nationwide rate shadowed; acceptable only because of the editor tip. Better: template ships inactive or with placeholder city.
5. **Two shipping admin routes** (`/shipping` and `/settings/shipping`) render same editor; sidebar/settings-nav may point to either — keep one canonical (Settings → Shipping, per seller rule "settings in Settings"), redirect the other.
6. **Free-shipping bar vs zone freeOver mismatch:** bar promises by store-wide threshold; a zone rate with lower `freeOver` gives free shipping the bar doesn't show (and vice-versa bar hidden under Markets while market free-over exists).

## Exact minimal implementation plan

Design constraints: settings-JSON storage (no migration) wherever possible, matching existing pattern; minimal text, no explanations under buttons; smooth; **everything free on all plans, free = 1 month**; no demo store. Order snapshot (E1) is the one place a small Prisma migration is justified (queryable for reports/support); everything else extends `settings.shippingZones` JSON + checkout payload.

### Phase 1 — P0 correctness (rate choice, markets+zones, weight, pickup, order snapshot)

1. **`lib/shipping-zones.ts`** — extend types backwards-compatibly:
   - `ShippingRate += {kind:'ship'|'pickup'|'local', perItem:number, weightTiers?:{maxKg,price}[]}` (kind default `'ship'`; pickup/local are just rates in a zone — reuses zones/editor/quote, Woo-style, no new subsystem).
   - `ShippingZone += {provinces:string[], postals:string[]}` (Phase 2 uses them; normalise now).
   - New `quoteOptions(settings,{city,country,subtotal,weightKg,itemCount}) → ShippingOption[]` = **all** applicable rates in best zone (fee computed incl. perKg/perItem/freeOver), sorted cheapest first; keep `quoteShipping` as wrapper returning first (back-compat for bar/estimates).
   - Pickup options: store-level `settings.pickupLocations:[{id,name,address,instructions,processingTime,fee,active}]` appended as options with `kind:'pickup'` regardless of zone (Shopify behaviour), fee default 0 (Woo optional).
2. **Weight**: add `weightKg Float @default(0)` to `Product` and `Variant` (migration, additive) + weight field in product editor (grams/kg toggle optional — kg decimal enough); checkout computes `Σ weight×qty` server-side from DB lines (never client), passes to quote. Until seller enters weights, perKg contributes 0 — editor shows plain warning on rates with perKg>0: "Add product weights" (one line, no paragraph).
3. **Markets + zones merge** (`shipping-quote/route.ts`, `checkout/route.ts`, `storefront.tsx`): when markets configured, still run zone quote for the **default/home market** and use market fee only for non-default markets (or: zone rates are in store currency, converted with existing `toMarketMinor`). Pick home-market rule — matches existing Settings copy. Update copy to state rule in one line. Free-shipping bar: use effective threshold of matched option; show under Markets using market threshold.
4. **Checkout UI** (`components/storefront.tsx` CheckoutForm): radio list of options (name · estimate · fee/Free) when >1, single line when 1; Ship/Pick-up segmented toggle only if pickup locations exist (pickup hides address/city requirement, shows location + processing time); selected `rateId`/`pickupId` sent, **server re-prices by id and rejects unknown/inapplicable id** (tamper test). Default = cheapest ship option. Setting `hidePaidWhenFree` (B14) + `hideUntilAddress` (D4) as two toggles in shipping settings, default off/on respectively… default hidePaidWhenFree **on** (Woo-recommended), hideUntilAddress off.
5. **Order snapshot**: migration add to `Order`: `shippingMethod String @default("ship")`, `shippingZone String @default("")`, `shippingRate String @default("")`, `deliveryEstimate String @default("")`, `pickupLocation String @default("")`, `trackingCarrier String @default("")`, `trackingNumber String @default("")` (E2 manual entry rides along). Populate in `order.create`; show on seller order detail, customer confirmation, tracking page, order email. Status flow: pickup orders use `confirmed → ready_for_pickup → delivered` (add status + label in `lib/order-detail.ts`, "Ready for pickup" email via existing templates).
6. **No-delivery state** (D6/A6): zone setting `uncovered:'flat'|'block'` default `'flat'` (back-compat); `'block'` → quote returns no options, checkout shows "We don't deliver to {city} yet" and Place Order disabled with that reason. Starter template: same-city zone `active:false` until city filled (fixes Bug 4).

### Phase 2 — P1 parity completeness

7. **Province + postal zones** (A4/A5/D7): checkout adds Province (select for PK, text otherwise) + Postal code (optional); `zoneScore` specificity postal(4) > city(3) > province(2) > country(1) > catch-all(0); postal match exact or `prefix*`. Editor gets two more comma-list fields (reuse `ListInput`).
8. **Shipping classes** (A13, chosen over Shopify profiles A12 — smaller: one field + rate map, no profile×zone matrix): `settings.shippingClasses:[{id,name}]`, `Product.shippingClassId String @default("")`, `ShippingRate.classCosts:Record<classId,number>`, `classCalc:'perClass'|'perOrder'`. Quote adds class costs from cart lines (server-side). Document as "Bulky / fragile items" in Settings → Shipping. (Profiles remain roadmap; classes cover the common case.)
9. **No-shipping products** (A14): `Product.requiresShipping Boolean @default(true)`; cart of only non-shipping items → shipping 0, no method choice, address optional. Mixed cart: weight/class from shipping items only.
10. **Free-shipping coupon** (B13): Discount `type:'free_shipping'` + optional min order; applying it zeroes the **selected** ship option (not pickup fee unless fee 0). Woo's OR/AND combos = min-order field on the coupon, sufficient.
11. **Cart calculator** (D3): cart page "Delivery" row — city input (datalist of zone cities, D8) → calls existing `shipping-quote` → shows cheapest option + estimate; persists city to checkout. No new API.
12. **Local delivery polish** (C7/C10/C11): rate `kind:'local'` gets `info` text shown at checkout + confirmation email; checkout shows delivery-instructions field when local/ship selected (stored in order note prefix or new `deliveryInstructions` column if migrating anyway); phone required for local (already required generally — keep).
13. **Manual tracking** (E2): seller order detail: carrier name + tracking number fields (from Phase 1 columns), optional tracking URL template per store; customer email + tracking page show them; setting tracking number auto-moves status to shipped (pickup orders excluded).

### Phase 3 — P2/P3 (only on seller demand, still free all plans)

14. Computed delivery dates (B17): store `processingDays`, `cutoffTime`; estimate text → date range at checkout.
15. Locations + split shipping (A11/C14/E5): Location model, stock per location, profile-like origin rules — big; defer until multi-warehouse sellers exist.
16. Courier integrations (B10/E3/E4, jan batch 19): per-courier connect (encrypted creds, never to browser), book → airway bill + label PDF, status sync, COD remittance. Start with one courier behind the manual-tracking UI; live checkout rates only after booking works. Failure = plain message + manual fallback, never fake booked state.
17. Radius local delivery (C8), pickup points (C12), date/time slots + caps (C13), duties/HS (E9), returns labels (E10), shipping reports (E8, easy once E1 lands), zone duplicate/reorder + overlap warning (A8/A9), per-item/% formulas (B8: `perItem` in Phase 1 covers most).

### Tests / acceptance (each phase, before claiming done)

- Unit: `quoteOptions` — city>province>country>catch-all specificity; postal wildcard; min/max window; freeOver after discount; perKg with real product weights; perItem; class perClass vs perOrder; pickup appended regardless of zone; uncovered=block returns none.
- Tamper: checkout with forged `rateId` (cheaper zone / inactive / pickup when disabled) rejected or re-priced server-side; client-sent fee ignored.
- Markets: home market uses zones, other market uses market fee; bar threshold matches charged fee in both modes.
- E2E checkout: Standard vs Express both selectable and charged correctly; pickup order needs no address, shows location+processing, ready-for-pickup email; digital-only cart shipping 0; free-shipping coupon zeroes selected rate; order detail/confirmation/tracking show snapshot fields.
- Regression: store with no zones and no markets charges exactly today's flat fee/free-over; existing settings JSON without new fields normalises unchanged.
- Mobile: rate radio list + pickup toggle usable at 360px, exact total always visible, no explanations under buttons.

## Summary counts

Integrated: A1–A3, B1, B3, B4, B5, B12, B16, D1, D2, E6, E7 (11). Partial: A6–A8, A10, B6, B18, C7, C10, C11, D4–D7, D9, D10 (14). Missing: A4, A5, A9, A11–A14, B2, B7, B8, B9, B11, B13–B15, B17, C1–C6, C8, C9, C12–C14, D3, D8, E1, E2, E5, E8–E10 (35). Spec-only: B10, E3, E4 (jan batch 19 couriers; batch 23 pickup/province parts also unbuilt).
P0 = B2 rate choice, A10 markets/zones conflict, B6+B7 weight, C1 pickup, E1 order snapshot. Everything above free on all plans; free plan 1 month only.
# 11 — Themes, editor, sections, metafields: Shopify + WooCommerce parity audit (24 Dec 2026)

Scope/rules: audit only, no code edited. **All features below free on every plan; free period is 1 month, then seller must buy** — no plan gating, no paid themes, no paid section/metafield add-ons. No demo store (and no fake/demo content rendered as if it were the seller's). Minimal text/UI, settings in Settings, server-enforced. Jan spec audited: `themes-editor.md` (batch 24) in the shared folder.

## Verdict in one paragraph

Storvia has a **good-looking homepage-only editor over a single live JSON blob**, not a theme system. Six presets, 16 section types, drag/duplicate/hide, undo/redo, device preview, custom HTML/CSS (sanitized), AI-prompt import, Shopify-zip conversion and owner-managed default themes genuinely exist. But three structural defects break the Shopify promise: **(1) Save writes the live store** — there is no server draft, Publish is only a timestamp stamp, and draft themes/custom-section library live in one browser's `localStorage`; **(2) seven section types (hero, featured, collections, products, newsletter, banner, slideshow) are listed/editable in the editor yet skipped by both preview and storefront**, which instead render a fixed hardcoded `FullThemeHome` (fixed order, invented testimonials, fallback category/product imagery) — so reordering, hiding, deleting or editing those sections does nothing, and testimonials/newsletter can appear twice; **(3) metafields/metaobjects/dynamic sources do not exist at all** (zero models, zero code), and there are no templates beyond the home page, no blocks inside sections, no version history/rollback, and no shareable draft preview. Jan's batch-24 bars (server draft, draft never leaks, preview with real products, backup/restore, signup carries theme) are therefore **partly integrated, mostly spec-only**.

## Implementation update (24 Dec 2026, themes/editor round)

Shipped in code (not yet live/phone-verified; needs `prisma db push` on deploy for the 3 new tables):
**server drafts** (`StoreTheme` live+drafts, autosave with `baseVersion` 409, cap 20), **explicit atomic publish**
(snapshot previous live → demote to draft → promote → write published cache incl. header/footer, one transaction),
**backups/restore-to-draft** (newest 10), **shareable preview link** (HMAC, 7 days, revoked on draft save,
cookie-scoped to the store, draft chrome+sections, noindex, exit link), **honest rendering** (shared
`SectionRenderer` for storefront/editor/preview; `FullThemeHome` + invented testimonials/fallback imagery removed
from both; all section types render in stored order, empty sections hidden live), **blocks** (≤50/section,
add/remove/reorder/hide, legacy newline text seeds blocks) for multicolumn/faq/testimonials/logo-list/slideshow/
collapsible/gallery, **new section types** video (YouTube/Vimeo embed allowlist), image-with-text, gallery,
collapsible, featured-product (21 types), **server saved-section library** (cap 50) + one-time localStorage
migration, **import caps/reporting** (rate limit, >40 sections dropped reported, other Shopify templates and
`shopify://` image refs reported, blocks capped 50, theme JSON 1 MB + image-URL validation, payload 512 KB),
legacy `POST /theme` now draft-only, theme-update creates a review draft instead of resetting live colours,
`/shop`-style bare links rewritten inside the store, **mobile editor** (bottom-sheet inspector, 44px targets,
16px inputs, compact topbar). Still missing from this section: templates beyond home + alternate templates,
metafields/metaobjects/dynamic sources, color schemes/favicon/global custom CSS, media/link pickers,
theme zip export with assets, Woo import, scheduled publish, inline editing, staff draft-only permission.
Rows below are the pre-implementation audit; statuses for #4,#5,#6,#7,#8,#9,#15,#22,#23,#24,#25,#29,#32,#34,
#35(partial),#37 are superseded by this note.

## What the benchmarks actually do (researched 24 Dec 2026)

**Shopify (Online Store 2.0):** theme library with one published theme + many **unpublished draft themes** on the server; duplicate/rename/delete/download (.zip)/upload; preview a draft on the real storefront via shareable preview link; publish is explicit and atomic; theme updates offered when a new version exists, applied to a copy so customizations are reviewed, not overwritten. Editor: template picker for **every** page type (home, product, collection, page, blog, article, cart, search, 404, password, gift card, customer account…) plus **alternate templates** created in the editor and assigned per product/collection/page; sections add/remove/reorder/hide/duplicate on every JSON template (≤25 sections/template); **blocks** inside sections (≤50/section) — repeatable, reorderable, nestable theme blocks and app blocks/app embeds; section groups for header/footer; theme settings (color schemes assignable per section, typography, layout, buttons, cards, cart drawer, favicon, custom CSS, social links); settings types incl. image/video/product/collection/page/link/rich-text/range/select with schema validation; inline editing, undo/redo, device preview, inspector. **Metafields:** definitions per resource (product, variant, collection, customer, order, page, blog/article, shop, market…) with namespace+key, typed (single/multi-line/rich text, integer/decimal, boolean, date/time, URL, color, money, weight/dimension/volume, rating, file, product/variant/collection/page/metaobject reference, JSON; most also as lists), validation (min/max, regex, preset choices, allowed reference types), pinning/order in admin, storefront-access toggle, standard definitions; values edited on each resource, bulk editor, CSV import/export (`Metafield: namespace.key [type]`), API. **Metaobjects:** seller-defined content types with fields, entries, referenced from metafields, optionally published as web pages with their own template. **Dynamic sources:** connect any section/block setting to a resource attribute, metafield or metaobject field in the editor — one product template then shows each product's own care/size/spec content, empty values hide the block. Sources: https://help.shopify.com/en/manual/custom-data/metaobjects/connecting-to-your-online-store/webpages · https://weblineo.com/en/guides/online-store-2-sections-metafields · https://www.founderok.com/guides/customize-shopify-product-page · https://ashraf-siddik.com/insights/shopify-metafields-explained-examples/

**WooCommerce (+ WordPress block themes):** Appearance → Editor (Site Editor) edits **templates** (Front Page, Single Product, Products by Category/Tag/Attribute, cart/checkout/account blocks…), template parts (header/footer patterns), styles (colors/fonts/layout, style variations), patterns (reusable section-like groups, synced/unsynced); custom template for a specific product/category; product-page blocks (title, price, gallery, add-to-cart with options, Product Meta SKU/categories/tags, Product Details tabs: Description / **Additional Information** (weight, dimensions, attributes) / Reviews, related products) reorderable/removable; classic themes via Customizer + template overrides/hooks. **Custom data:** global product **attributes** (taxonomy terms, filterable, variation-forming, visible-on-product-page toggle) + per-product custom attributes; product **meta/custom fields** (`register_post_meta`, REST exposure, Block Bindings to bind block content to post meta); extensions (ACF etc.) for typed field groups, repeaters, options pages. Revisions/autosave for templates and products; theme zip install, child themes, live preview before activating. Sources: https://woocommerce.com/document/woocommerce-store-editing/customizing-product-pages/ · https://woocommerce.com/document/dermology/ · https://anglera.co/blog/woocommerce-data-to-page

Parity target for Storvia = Shopify OS2.0 model (server drafts, templates for all page types, blocks, metafields+metaobjects+dynamic sources) with Woo essentials (attributes/specs table, patterns ≈ saved sections), simplified to one JSON document model — no Liquid, no PHP, no code execution for sellers.

## Feature-by-feature status

Status key: **integrated** = working end-to-end in code · **partial** = exists but materially incomplete/wrong · **missing** = no code · **spec-only** = in jan spec, not built.

### A. Themes & theme library

| # | Feature (Shopify / Woo) | Status | Priority | Evidence in Storvia |
|---|---|---|---|---|
| 1 | Built-in themes, switch anytime free, all plans | integrated | — | 6 presets `lib/themes.ts` (Minimal/Bold/Elegant/Fresh/Dark Luxe/Rose); apply in editor `components/shopify-theme-editor.tsx:applyPreset`; no plan check on theme save |
| 2 | Owner-managed default themes: edit/rename/disable/custom/default, usage stats | integrated | — | `lib/owner-themes.ts` (PlatformSetting `owner_themes_catalog`), `app/owner/themes/page.tsx`, `components/owner-themes.tsx`, `app/api/owner/themes/route.ts`; seller picker gets enabled only (`getEnabledThemePresets`, theme page) |
| 3 | Theme version update offered, seller applies, content preserved | partial | P1 | `app/api/dashboard/[slug]/theme-update/route.ts` + `components/theme-update-banner.tsx`: version compare + merge preserving hero/announcement/header/footer — but resets colours/fonts/shape to default (seller customisations lost), no diff/preview, no copy-to-draft review like Shopify |
| 4 | **Server draft themes** (many, unpublished, any device) | **missing (spec-only)** | **P0** | Editor header comment admits it: "no draft version in the DB, so Save and Publish both write the live store" (`shopify-theme-editor.tsx:14-15`); drafts = `localStorage storvia:<slug>:theme-drafts`, max 20, silently trimmed to fit storage (`persistLocal`); jan: "Draft saved to server (not browser-only)" |
| 5 | **Explicit publish; draft edits never leak to live** | **partial→broken (spec-only)** | **P0** | `persist(publish)` POSTs same live `/theme` either way; publish only stamps `theme.published/publishedAt`; Save toast honestly says "your storefront now shows these changes". Jan: "publish is explicit, draft theme edits never leak" |
| 6 | Atomic publish (theme+sections+header/footer together) | partial | P0 | Two sequential POSTs (`/theme` then `/header-footer`); second failure leaves half-published store, message says press Save again (`persist`) |
| 7 | Duplicate / rename / delete draft; blank theme | partial | P1 | All exist but only on localStorage drafts (theme library modal); live theme cannot be duplicated server-side; blank theme draft created locally |
| 8 | Preview draft before publish, with seller's real products | partial | P0 | In-editor preview uses real products/collections passed from `app/dashboard/[storeSlug]/theme/page.tsx` (48 products) — but covered sections don't render (see #24) and empty states fall back to sample/fallback imagery; no preview of a draft on the real storefront URL |
| 9 | Shareable preview link (send to partner/client, expiry) | missing | P1 | No preview token/route anywhere |
| 10 | Theme export (download) | partial | P1 | JSON export only (`lib/custom-theme.ts:exportThemeJson`, header/footer included, menus stripped); no .zip package, no assets bundled |
| 11 | Theme import: Storvia JSON / paste AI JSON, validated, to draft | integrated | — | `validateThemeJson` (hex/enum/caps, unknown keys noted, fresh ids, custom HTML re-sanitized); paste/upload .json (≤1 MB) → local draft + preview |
| 12 | Shopify theme .zip import → converted draft, mapped/unmapped report | partial | P1 | `app/api/dashboard/[slug]/theme-import/route.ts`: reads only `templates/index.json` + settings; 19-type MAP; blocks flattened to text lines; colours/fonts heuristic regex; images only if absolute URL (`shopify://` refs dropped); other templates (product/collection/page) ignored; Liquid stripped, honestly labelled. Draft is localStorage-only once returned |
| 13 | Zip safety: bomb caps, traversal, symlink, ratio, draft-only, never overwrite live | integrated | — | theme-import route: 25 MB file, ≤2000 entries, ≤10 MB/entry, ratio ≤100, ≤50 MB unpacked, `..`/absolute/symlink rejected, header checks before decompress; nothing written to live store. Matches jan spec |
| 14 | WooCommerce/WordPress theme import | missing | P2 | No Woo zip/XML import; Shopify + own JSON only |
| 15 | Backup previous theme + one-click restore; version history | **missing (spec-only)** | **P0** | No snapshot on publish/switch/import; undo/redo is in-memory session only; jan: "backup previous theme one-click restore". Export-JSON-beforehand is the only manual escape |
| 16 | Theme store / marketplace (free themes gallery) | partial | P2 | 6 presets + owner custom themes only; no gallery page, categories, search, ratings. (All-free rule: never paid themes) |
| 17 | Signup/onboarding: pick theme, carried into store creation | integrated | — | `components/onboarding.tsx` (theme grid, `?theme=` intent wins, category suggestion), `lib/onboarding.ts:themeForStore`, `app/api/stores/route.ts`; jan bar met. Caveat: preview is a static homepage image, not live with seller products (jan asked live preview); optional demo-product seeding checkbox exists — keep off by default per no-demo-store rule |
| 18 | Scheduled publish / publish later | missing | P2 | No scheduling anywhere |

### B. Editor UX

| # | Feature | Status | Priority | Evidence |
|---|---|---|---|---|
| 19 | Visual editor: rail + live preview + inspector, click section to edit | integrated | — | `components/shopify-theme-editor.tsx` (1330 lines): header/footer/announcement groups, section list, inspector panels, click-to-select chips in preview |
| 20 | Device preview desktop/mobile | partial | P2 | Desktop / 390px mobile toggle only; no tablet, no real-device QR/link, preview is a re-render not the actual storefront page (drift risk, see #24) |
| 21 | Undo/redo, unsaved indicator, discard, Ctrl+S, leave/close warning | integrated | — | History with typing coalescing (~0.9s), Ctrl/Cmd+Z/Y/S, beforeunload, discard-to-saved, confirm on leave/preset/import |
| 22 | Autosave draft (server) + "Draft saved" state | **missing (spec-only)** | **P0** | No autosave; closing tab loses work (only a warning). Jan: plain "Draft saved" state + browser-draft warning until server save |
| 23 | Concurrent-edit protection (two admins / two tabs) | missing | P1 | Theme POST is last-write-wins on `Store.theme/sections` JSON strings (`app/api/dashboard/[slug]/[resource]/route.ts:102-104`); no version/ETag check, no lock, no "changed elsewhere" warning |
| 24 | **Preview = storefront (WYSIWYG truth)** | **partial→broken** | **P0** | Both preview (`shopify-theme-editor.tsx:1116`) and storefront (`app/s/[storeSlug]/page.tsx:24`) skip `hero/featured/collections/products/newsletter/banner/slideshow` and render fixed `components/full-theme-home.tsx` first: fixed order hero→marquee→categories→featured→banner→testimonials→newsletter, **hardcoded invented testimonials** (Ayesha/Bilal/Fatima), fallback category images, banner copy "Fresh picks, honest prices" — none editable/hideable. Editor still lists those sections as editable. Testimonials + newsletter sections then render again below → duplicates |
| 25 | Mobile-usable editor, first-tap, no hover-only | partial | P1 | Touch/pen pointer drag implemented + ↑↓ buttons, eye/duplicate buttons; but three-pane layout on a phone and seller phone verdict are unverified (jan bar). No code evidence of a phone-specific editor layout test |
| 26 | Inline text editing in preview | missing | P2 | Click selects section; all editing in inspector fields |
| 27 | Search/add-section picker with categories | integrated | — | Picker with search, grouped catalog, AI/custom card, saved-custom library (local) |
| 28 | Granular staff permission for theme editing | partial | P2 | Owner/admin only (403 for staff) on theme/theme-import/header-footer — safe default; no "edit draft but not publish" delegation (Shopify: Themes permission; Woo: capability-based) |
| 29 | Audit log of theme save/publish/import | partial | P1 | Import logs activity (`theme.import.*`); ordinary Save/Publish in `[resource]/route.ts` theme branch logs nothing — who changed the live store is unrecorded |
| 30 | Accessibility: contrast warnings, labels, keyboard reorder | partial | P1 | WCAG contrast warning (`components/theme-colors-fonts.tsx`, `lib/theme-editor.ts:contrastRatio`), aria labels/pressed; drag has ↑↓ alternative; no focus-visible/section-order screen-reader audit evidence |

### C. Sections & blocks

| # | Feature | Status | Priority | Evidence |
|---|---|---|---|---|
| 31 | Section catalog: hero/banner, featured products/collection, collection list, rich text, multicolumn, testimonials, FAQ, countdown, newsletter, logo list, custom HTML | integrated | — | 16 types `lib/sections.ts:SECTION_CATALOG`; max 40 sections (Shopify 25/template) |
| 32 | Add / remove / reorder (drag + buttons) / duplicate / hide-show | partial | P0 | All work in editor state (`duplicateSection`, eye toggle, drag) — but for the 7 covered types the result never reaches the storefront (#24), so the controls lie for exactly the default homepage sections (`lib/utils.ts:defaultSections`) |
| 33 | Per-section settings (align, bg/text colour, padding, button, limit, collection binding, sort/columns/layout, hide sold-out…) | partial | P1 | Rich inspector, but storage is stringly-typed `settings: Record<string,string>` (≤20 keys, ≤2000 chars, `normalizeSections`); API zod accepts any keys — no per-type schema, typos/unknown settings silently ignored, no typed controls contract for developers |
| 34 | **Blocks inside sections** (slides, columns, FAQ rows, testimonial cards, product-info rows: add/remove/reorder/hide each) | **missing** | **P0** | No `blocks` in Section type (`lib/utils.ts`, `lib/sections.ts`); repeatables hacked as newline text "Heading — description" (multicolumn/faq/testimonials/logo-list). Slideshow is a single hero image, not slides. Shopify ≤50 blocks/section; Woo patterns/blocks equivalent |
| 35 | Missing section types: video, image-with-text, collage/gallery, featured product, related/recently-viewed (as section), shop-the-look, email popup, age/announcement variants, app blocks/embeds | missing | P1 | Catalog has none of these; recently-viewed exists only as an app toggle appended after sections (`app/s/[storeSlug]/page.tsx`); no app-block/embed system at all (apps cannot inject a section) |
| 36 | Custom HTML/CSS section, sanitized, CSS scoped, JS stripped | integrated | — | `lib/sanitize.ts:sanitizeHtml/scopeCss`, re-sanitized on save and render; `{{store.name}}`/`{{store.currency}}` vars (`lib/custom-theme.ts:applyStoreVars`); paste AI HTML / upload .html, script-strip honestly reported (`extractSectionCode`) |
| 37 | Saved custom sections library (reuse across pages/stores) | partial | P1 | Exists but localStorage per store, this-device-only, ≤8 shown in picker; not server, not shareable between seller's stores |
| 38 | Section presets / starting variants | partial | P2 | One default per type in catalog; no preset variants (e.g. hero left/center/full-bleed) beyond settings |
| 39 | Header/footer as editable groups (logo, nav, sticky, columns, newsletter, social, powered-by) | integrated | — | `lib/header-footer.ts` zod schemas stored in theme JSON, editor panels + full header-footer/menus editors; announcement bar with rotating messages/link/colours |
| 40 | Global theme settings: colours, fonts, type scale, radius, card/header style | partial | P1 | 7 colour fields + 8 palettes, 16 fonts (Google Fonts), body/heading size+weight, radius, card/header style (`lib/theme-editor.ts`); missing: **color schemes** assignable per section (only bg/text override), button/input/badge styles, page width/spacing scale, favicon (no favicon field anywhere), social links in theme settings, cart drawer settings, custom CSS (global), logo in theme settings (header only) |
| 41 | Image picker / media library binding, focal point, alt text, responsive crops | partial | P1 | Section/hero/logo images are raw URL text fields; upload exists elsewhere (`UploadedImage`, upload route) but editor fields don't offer a picker; no focal point/alt/crop. Shopify/Woo both have media library pickers |
| 42 | Link picker (product/collection/page search) for buttons/nav | partial | P1 | Free-text path/URL with `safeSectionLink` validation; no resource search picker, broken links undetected |

### D. Templates (beyond home page)

| # | Feature | Status | Priority | Evidence |
|---|---|---|---|---|
| 43 | **Templates for product / collection / shop / page / blog / article / cart / search / 404 / account** with sections | **missing** | **P0** | Editor template selector is a static "Home page" label (`shopify-theme-editor.tsx:952`); sections render only in `app/s/[storeSlug]/page.tsx`; product/collection/cart/etc. pages are fixed code layouts |
| 44 | Alternate templates + assign per product/collection/page | missing | P1 | No template field on Product/Collection/Page models (`prisma/schema.prisma`); Woo per-product/category template equivalent also absent |
| 45 | Product-page blocks (title/price/variant/buy/description/collapsible tabs/related) reorderable | missing | P1 | Product page fixed (`app/s/[storeSlug]/product/[id]/page.tsx`); seller cannot reorder/hide/add trust badges, size guide, shipping tab |
| 46 | Page/blog content built from sections (landing pages) | partial | P1 | CMS pages exist as markdown-lite (`lib/pages-editor.ts`, PAGE_TEMPLATES) but cannot use theme sections; no landing-page builder |

### E. Metafields, metaobjects, dynamic sources (custom data)

| # | Feature | Status | Priority | Evidence |
|---|---|---|---|---|
| 47 | **Metafield definitions** (per resource, namespace+key, type, validation, pinning, storefront access) | **missing** | **P0** | Grep `metafield\|metaobject` across app/lib/components/prisma: **zero hits**; no models in `prisma/schema.prisma` (28 models, none custom-data); Settings has no Custom data screen |
| 48 | Metafield values on product/variant/collection/customer/order/page/shop | missing | P0 | Product has only fixed fields (title/desc/price/compareAt/image/stock/sku/status/featured + variants); no material/size-chart/care/ingredients/spec fields possible except burying in description |
| 49 | Typed values incl. references (product/collection/file/page), lists, rich text, money, measurements, rating, JSON | missing | P0 | — (see #47) |
| 50 | **Metaobjects** (defined content types + entries, referenced, optional web pages) | missing | P1 | Testimonials/FAQ/logo-list content is per-section newline text, not reusable entries; no designer/ingredient/size-chart records |
| 51 | **Dynamic sources**: bind section/block setting to metafield/metaobject/resource attribute; empty hides block | missing | P0 | Section settings are static strings; only bindings are collectionSlug + featured flag + `{{store.name/currency}}` in custom HTML. One product template cannot show per-product content |
| 52 | Woo-style product attributes + Additional Information / specs table; filterable attributes | missing | P1 | Variants exist (title/price/stock/sku) but no global attributes, no specs table on product page, no attribute filters (collection filter only) |
| 53 | Standard definitions / starter fields (size guide, care, material…) | missing | P2 | No presets to one-click add |
| 54 | Bulk edit + CSV import/export of metafield values | missing | P1 | Product CSV (`lib/product-csv.ts` columns) has no custom-field columns |
| 55 | API + webhooks for metafields/metaobjects; storefront exposure control | missing | P1 | Docs API (`app/docs/api`) has no custom-data endpoints; nothing to expose/hide |
| 56 | Search/filter/smart-collection conditions on metafields | missing | P2 | Search is title-based; collections are manual membership only |
| 57 | Developer docs for sections/themes/custom data | partial | P2 | `/docs/themes`, `/docs/sections` good for JSON/custom sections and honestly state localStorage drafts + Liquid limits; no metafield/dynamic-source docs (feature absent); docs claim drafts behaviour that must change with #4 |

### F. Safety, limits, tests

| # | Feature | Status | Priority | Evidence |
|---|---|---|---|---|
| 58 | Server validation of theme/sections (hex, fonts, enums, caps) | integrated | — | Zod in `[resource]/route.ts` theme schema + `sanitizeColorsFonts` + `normalizeSections` (unique ids, known types, caps); owner/admin 403; `assertStoreWritable` (paused-plan read-only) |
| 59 | Plan behaviour: themes/sections/metafields free all plans, 1-month free | integrated | — | No plan gate found in theme/editor/import paths; paused store blocked from writes via `assertStoreWritable`, reads/storefront per plan-state. Keep exactly this; never gate drafts/templates/metafields by plan |
| 60 | Tests: draft not public, publish atomic, switch updates live, zip bomb, restore, signup theme, section render order | **missing (spec-only)** | **P0** | No test files in repo (find `*.test.*`: none); jan lists these tests explicitly. #24 would have been caught by a render-order test |

## Exact minimal implementation plan (one build, in order)

Design choice: **one server `StoreTheme` document model + templates inside it + typed custom-data tables**. Reuse existing section JSON, sanitizer, editor UI and import converters; change where truth lives and make rendering honest. No Liquid/PHP/code execution; all free, all plans.

### 1. Schema (`prisma/schema.prisma`, additive)
- `StoreTheme`: id, storeId, name, status (`draft|live`), theme Json-text, sections Json-text (home), templates Json-text (`{product:[…],collection:[…],page:[…],blog:[…],cart:[…],search:[…],notFound:[…]}` section arrays), header/footer inside theme as today, version Int, createdBy/updatedBy, publishedAt?, timestamps. Index `[storeId,status]`, unique live enforced in transaction (one `live` per store).
- `ThemeSnapshot`: id, storeId, storeThemeId?, label (`before-publish|before-switch|manual`), payload Json-text (theme+sections+templates), createdAt. Keep last 10 per store, prune older.
- `SavedSection`: id, storeId, name, section Json-text, createdAt (server custom-section library; replaces localStorage).
- `MetafieldDefinition`: id, storeId, ownerType (`product|variant|collection|customer|order|page|shop`), namespace (default `custom`), key, name, type (enum below), list Boolean, validation Json-text (min/max/regex/choices/allowedTypes), pinned Boolean, position Int, storefrontVisible Boolean default true. Unique `[storeId,ownerType,namespace,key]`, cap 64 definitions/resource/store.
- `MetafieldValue`: id, storeId, definitionId, ownerType, ownerId, value Json-text (typed payload; references store ids), updatedAt. Unique `[definitionId,ownerId]`, index `[storeId,ownerType,ownerId]`.
- `MetaobjectDefinition`: id, storeId, type (slug), name, fields Json-text (`[{key,name,type,required,validation}]`), storefrontVisible, publishAsPages Boolean. Unique `[storeId,type]`.
- `MetaobjectEntry`: id, storeId, definitionId, handle, fields Json-text, status (`draft|active`), timestamps. Unique `[definitionId,handle]`.
- `Product.templateKey String?`, `Collection.templateKey String?`, `Page.templateKey String?` (alternate template assignment; null = default). Alternate templates stored in `StoreTheme.templates` as `product:<key>` arrays + a `templateNames` map.
- Migration: for each store create live `StoreTheme` from current `Store.theme/sections`; keep `Store.theme/sections` as a read-through cache written on publish only (storefront unchanged during rollout), then cut storefront reads to live `StoreTheme`. Existing localStorage drafts: one-time import prompt in editor ("Move drafts to your account") posting each to the new API; then delete local keys.

### 2. Honest rendering first (P0, ship even before drafts)
- Delete the `covered` skip in `app/s/[storeSlug]/page.tsx` and editor preview; render **all enabled sections in stored order** through one shared `SectionRenderer` used by storefront, editor preview and draft preview (kills preview drift).
- `FullThemeHome` becomes preset *styling* only (CSS classes per preset) — remove hardcoded testimonials, marquee claims, banner copy and fallback category/product imagery; instead seed each preset's default section list (hero/collections/featured/banner/testimonials-empty/newsletter) at store creation/theme apply, with empty sections rendering nothing on live store (placeholder only in editor). No invented reviews, ever.
- Testimonials/newsletter then appear exactly once, where the seller put them.

### 3. Draft / publish / backup API (owner/admin; staff 403 as today)
- `GET/POST /api/dashboard/[slug]/themes` list (live+drafts) / create (blank, duplicate live/draft, from preset); `GET/PATCH/DELETE /themes/[id]` (rename, autosave draft payload with `baseVersion` → 409 on concurrent edit, delete draft only); `POST /themes/[id]/publish` — single transaction: snapshot current live → demote old live to draft (kept, rename "Previous live …") → promote draft, stamp publishedAt, write `Store.theme/sections` cache, `logActivity('theme.publish')`. `POST /themes/[id]/duplicate`.
- `GET /themes/[id]/preview-link` → signed token (HMAC, 7-day expiry, revocable by version bump); storefront `?preview=<token>` renders that draft read-only with a "Draft preview" bar, `noindex`, never cached as live.
- Snapshots: `GET /themes/snapshots`, `POST /themes/snapshots/[id]/restore` (restores into a new draft, never straight to live).
- Editor: Save = autosave draft (debounced, "Draft saved · time"), Publish = explicit confirm → publish API; theme library reads server drafts; remove localStorage draft/library code after migration import. Header/footer saved inside the same draft payload (one request, atomic — deletes the two-POST half-publish).
- Theme-update banner: "Review update" creates a draft with new default tokens merged over seller content; publish from there (no silent colour reset on live).

### 4. Templates + blocks
- Editor template picker: Home, Product, Collection, Shop, Page, Blog, Article, Cart, Search, 404 (+ alternate: Create template → name → assign in product/collection/page editor `templateKey` select). Each template = section array in the draft document; main-resource sections (`main-product`, `main-collection`, `main-cart`…) are fixed-position-aware blocks containers (below) that cannot be deleted, only configured/hidden-parts.
- Blocks: add `blocks:[{id,type,enabled,settings}]` to Section JSON (back-compatible; `normalizeSections` migrates newline text of multicolumn/faq/testimonials/logo-list/slideshow into blocks once, keeps text as fallback). Inspector: block list with add/remove/reorder/hide per block; slideshow gets real slide blocks (image+heading+button). Cap 25 sections/template, 50 blocks/section (Shopify parity), enforced server-side.
- New section types (same catalog mechanism): `video` (embed URL allowlist YouTube/Vimeo or uploaded file, poster), `image-with-text`, `gallery`, `featured-product` (product picker), `related-products`, `recently-viewed` (as section), `collapsible` (accordion rows as blocks — the metafield carrier). App blocks: defer; installed apps expose optional section types via existing `Store.apps` check in catalog (reviews, wishlist already exist as apps) — minimal: `app-reviews`, `app-recently-viewed` gated by installed app, still free.
- Per-type settings schema in `lib/sections.ts` (typed field defs: text/richtext/image/link/product/collection/range/select/checkbox/color) driving inspector controls **and** server zod validation; unknown keys rejected with clear error instead of silently stored. Image/link/product/collection fields get pickers (existing upload + product/collection lists already passed to editor; add media-library modal over `UploadedImage`).
- Theme settings additions: color schemes (named palettes assignable per section via `settings.scheme`), favicon (upload/URL, emitted in storefront layout), social links, page width, button radius/style, global custom CSS (scoped/sanitized like section CSS, no `@import`/JS).

### 5. Metafields + metaobjects + dynamic sources
- Types (minimal complete set): `single_line_text, multi_line_text, rich_text` (markdown-lite via existing pages renderer — no raw HTML), `integer, decimal, boolean, date, url, color, money` (minor units + store currency), `file` (UploadedImage/url), `product_ref, collection_ref, page_ref, metaobject_ref`, each optionally `list`. Validation server-side in `lib/metafields.ts` (pure, tested): type coercion, min/max length/value, regex, preset choices, reference existence **within same store**, list cap 50, value cap 64 KB.
- Settings → **Custom data** screen (in Settings, minimal): definitions per resource (add/edit/pin/reorder/delete with value-count warning), metaobject definitions + entries CRUD. Starter definitions one-click: product size guide (file), care (multi-line), material, ingredients; collection banner text.
- Resource editors: pinned metafields render as typed inputs on product/variant/collection/customer/order/page edit screens (one shared `MetafieldFields` component); values saved in same request transaction as resource where feasible, else dedicated `PUT /api/dashboard/[slug]/metafields` with owner/admin (staff: read + edit values only if already allowed to edit that resource; definitions owner/admin only).
- Dynamic sources: section/block setting value may be `{source:'metafield',namespace,key}` or `{source:'metaobject',field}` or `{source:'resource',attr}` instead of a literal; inspector gets a "Connect" picker listing definitions compatible with the setting type + current template resource. Renderer resolves against the page's product/collection/page/metaobject entry; **empty/missing → block/section hidden** on live, placeholder in editor. Custom HTML vars extended: `{{product.metafields.custom.key}}` (escaped, storefront-visible only).
- Product page: specs/Additional-Information table auto-built from storefront-visible pinned product metafields (Woo parity) + collapsible blocks bound to metafields; collection page banner from collection metafield.
- Metaobject pages (P1 within build): if `publishAsPages`, entry renders at `/s/[slug]/<type>/<handle>` using `metaobject:<type>` template with field dynamic sources, SEO title/description from chosen fields.
- CSV: product export/import gains `Metafield: custom.key [type]` columns (definitions must exist; unknown column = clear error, no silent duplicates). API: `GET/POST` definitions/values/metaobjects under dashboard API + docs page; storefront reads only `storefrontVisible` values, server-side only (never leak hidden values in page JSON).

### 6. Import/export completion
- Export: .zip containing `theme.json` (theme+sections+templates+header/footer) + referenced uploaded images; import accepts that zip, Storvia JSON, Shopify zip (extend converter: product/collection/page templates → corresponding template arrays, blocks → real blocks, `shopify://` image refs reported unmapped with count) — always to a **server draft**, report mapped/unmapped, snapshot-before-publish already covers restore (jan bar).
- Onboarding theme picker: live mini-preview using store name/category (no demo products, no static-only image); chosen theme seeds live `StoreTheme` with that preset's sections.

### 7. Tests (jan list + above; none exist today)
Unit: normalize/migrate sections+blocks, settings-schema validation, metafield type/validation/reference-ownership, dynamic-source resolution + empty-hide, theme JSON/zip caps. Integration: draft edit not visible on live storefront; publish atomic + snapshot + restore-to-draft; preview token renders draft, expired/wrong-store token 404; concurrent autosave 409; section order/hide/delete reflected on storefront for **all** types incl. hero/featured/newsletter (regression for #24); no hardcoded testimonial/fallback content for empty store; alternate template assignment; metafield on product shows via bound collapsible + specs table, hidden definition not in HTML; Shopify zip → draft only, zip-bomb/traversal rejected; signup carries chosen theme; staff 403 on publish/definitions; paused-plan store cannot publish but storefront/draft reads behave per plan-state. Phone check: editor add/reorder/hide/publish on 390px, first-tap.

### Sequencing / priority
- **P0 (truth + core parity):** honest rendering (#24, shared renderer, remove fake content), server drafts + autosave + atomic publish + snapshot/restore + preview link, blocks, product/collection/page templates, metafield definitions/values (product/collection/page/shop) + dynamic sources + specs table, tests.
- **P1:** alternate templates, metaobjects (+pages), remaining templates (blog/cart/search/404), new section types, pickers/media library, color schemes/favicon/custom CSS, CSV/API for custom data, zip export + Shopify multi-template import, audit log, concurrent-edit 409.
- **P2:** theme gallery, scheduled publish, inline editing, Woo import, search/filter conditions on metafields, standard-definition library, app-block framework beyond built-in apps.

Explicitly not building: paid themes/plan gating (all free, 1-month free period), demo store or demo/fake content, Liquid/PHP execution or seller JavaScript, checkout-template editing beyond branding settings (payment safety), theme code editor with arbitrary files (JSON + custom sections are the supported surface).
# 12 — Blog, pages, menus, SEO, redirects: Shopify + WooCommerce parity audit (24 Dec 2026)

Scope/rules: audit only, no code edited. **All features below free on every plan; free period is 1 month, then seller must buy** — no plan gating anywhere in this area. No demo store. Minimal text/UI, settings in Settings, server-enforced. Seller blog/pages are separate from the platform-owner blog (`app/blog/`, `app/owner/blog/`, `app/api/owner/blog/route.ts`) — owner blog is out of scope except where it pollutes seller SEO (sitemap).

## Verdict in one paragraph

Storvia's storefront *rendering* is better than its *authoring/SEO control*: a single blog with list/search/pagination/RSS/TOC/related/share, a decent pages editor with templates+preview, five policy pages, a real named-menus editor with dropdowns, and auto-generated canonical/OG/Twitter/JSON-LD/sitemap/robots. But there is **no redirect system at all** — and worse, renaming any page/post/collection title **silently rewrites its slug** (`app/api/dashboard/[slug]/[resource]/[id]/route.ts`: `if('title' in data){…data.slug=slugify(data.title)}`), so every external link, menu item (page/collection targets are stored as slugs), and Google result for the old URL 404s with no 301. There are no per-item SEO fields (title/meta/handle/OG image/noindex) for product/collection/page/post, no tags/categories/author/comments/scheduling on posts, no per-store sitemap/robots, and canonicals/sitemap always point at the platform origin `/s/<slug>` even on a verified custom domain. Jan's batch-22 spec (`seo-accounts-nav.md`) is therefore mostly **spec-only**: menus/pages basics landed, redirects + per-item SEO + custom-domain SEO did not.

## What the benchmarks actually do (researched 24 Dec 2026)

**Shopify (native):** multiple blogs, each own handle/comment setting (off / moderated / auto-publish)/template/SEO listing; posts with rich-text editor (images, tables, video embeds, HTML view), excerpt, featured image, tags (tag archive pages `/blogs/<blog>/tagged/<tag>`), author from staff, visibility hidden/visible/**scheduled** (incl. backdating), per-post+per-blog page title/meta description/URL handle with **"Create a URL redirect" checkbox on handle change**, Atom feed per blog, comments + moderation queue. Pages: rich text + HTML, visible/hidden/scheduled, theme template assignment (incl. `page.contact` form template, section-built templates), search-engine listing fields, `/pages/<handle>`. Five store policies separate from pages. Menus: main/footer/customer-account defaults, link types home/search/collection(s)/product(s)/page/blog/blog post/policy/account/external/`mailto:`, nesting to **3 levels**, mega menu via theme, deleted destination auto-removes item, theme chooses which menu renders where. SEO: auto `sitemap.xml` (split products/collections/blogs/pages) per domain, editable `robots.txt.liquid`, canonical incl. variant/collection duplicates, `seo.hidden` metafield (hide from sitemap+search+store search), hreflang for markets/domains, structured data via theme `structured_data` (Product/ProductGroup/Article), image alt text, home SEO + social image in Preferences, Search Console verification via theme meta. Redirects: manager under Content > Menus (create/edit/delete, **CSV import/export**, 100,000/store), 301 only, fires only when source would 404, reserved prefixes blocked, no wildcard/regex, external targets allowed. Sources: https://help.shopify.com/en/manual/online-store/blogs/adding-a-blog · https://help.shopify.com/en/manual/online-store/menus-and-links/url-redirect · https://ahoiapps.com/guides/shopify-blog/ · https://xceleratebrands.com/blogs/shopify-navigation-menus-drop-downs-link-types-and-limits · https://ecomlabs.dev/blog/shopify-seo-checklist

**WooCommerce / WordPress (core + standard SEO plugin):** WP core blog is the reference CMS: block editor (Gutenberg: images/galleries/buttons/columns/embeds/reusable patterns), **hierarchical categories + tags** with archives, author profiles/archives, comments with moderation/spam, scheduled publishing, draft/pending/private/password visibility, **revisions + autosave**, excerpt, featured image, sticky posts, RSS per site/category/author, permalinks control, parent/child pages + page templates + custom post types, menus (unlimited nesting, locations, custom links, categories/product categories, CSS classes, mega-menu via theme/plugin), widgets/footer areas, import/export (WXR), media library with alt/caption. WooCommerce adds shop/product-category permalinks + breadcrumbs. SEO is plugin territory (Yoast/Rank Math): per-item SEO title/meta/focus keyphrase + analysis/readability score, social preview, canonical override, noindex/nofollow per item, title/meta **templates with variables**, XML sitemaps per type, breadcrumbs schema, rich schema types (Product/Article/FAQ/HowTo/LocalBusiness…), robots.txt editor, llms.txt (Yoast), **redirect manager + 404 monitor** (Rank Math free: 301/302/307/410/451, regex, import/export, auto-redirect on slug change; Yoast: Premium), internal-link suggestions, Search Console/Analytics integration. Sources: https://www.wplegible.com/guides/is-wordpress-a-blogging-platform/ · https://www.weboptim.eu/blog/rank-math-vs-yoast-seo · https://mahoje.dk/en/blog/yoast-vs-rank-math

Parity target for Storvia = Shopify-native set + Rank-Math-free essentials (redirect manager, 404 monitor, per-item SEO, schema, sitemap control), because Storvia sellers cannot install plugins/apps. Not target: full Gutenberg, custom post types, regex redirects (P2 at most), comment system before core (spam burden).

## Feature-by-feature status

Status key: **integrated** = working end-to-end in code · **partial** = exists but materially incomplete/wrong · **missing** = no code · **spec-only** = in jan spec (`seo-accounts-nav.md` / `domain-routing.md`), not built.

### A. Blog

| # | Feature (Shopify / Woo) | Status | Priority | Evidence in Storvia |
|---|---|---|---|---|
| 1 | One blog per store, post list + post page, draft/publish | integrated | — | `prisma/schema.prisma:239` `BlogPost{title,slug,excerpt,body,image,published,createdAt}`; `app/s/[storeSlug]/blog/page.tsx`, `blog/[postSlug]/page.tsx` (published-only, else 404) |
| 2 | Multiple blogs (own handle/comments/template/SEO) | missing | P2 | No Blog model; single `/s/<slug>/blog` route |
| 3 | Rich editor: headings/lists/quote/bold/italic/code/links, safe rendering | partial | P1 | `lib/blog.tsx:renderBlogBody` markdown-lite → React nodes (no raw HTML/XSS). But **no images, tables, video embeds, buttons, alignment** in body; links regex only `https://` and always `target=_blank` — internal links to own products/pages cannot be written (kills blog→product internal linking) |
| 4 | Blog authoring UI (toolbar, preview, word count) | partial | P1 | Posts edited via generic `components/crud.tsx` textarea in `app/dashboard/[storeSlug]/content/page.tsx` — no toolbar/preview (pages editor has both, blog doesn't); body cap 50,000 chars in `[resource]/route.ts` posts schema |
| 5 | Excerpt + auto-excerpt, featured image | partial | P1 | `excerpt` + `autoExcerpt` (`lib/blog.tsx`); `image` is URL-only field (no upload picker in Crud, no alt/caption — storefront renders `alt=""` on hero + cards) |
| 6 | Tags + tag archive/filter pages; categories (WP hierarchical) | missing | P1 | No tag/category field on BlogPost; no `/blog/tagged/...` route; related posts guessed from title words (`relatedPosts`) |
| 7 | Author (staff picker, byline, author archive/bio) | missing | P2 | Byline is store name (`blog/[postSlug]/page.tsx`); JSON-LD author = Organization store (`lib/seo.ts:blogPostingJsonLd`) |
| 8 | Comments: off/moderated/auto, moderation queue, spam | missing | P2 | No comment model/UI anywhere (product Reviews are separate) |
| 9 | Scheduled publishing / backdating, unpublish-at, timezone | missing (spec-only for pages) | P1 | Only `published` boolean; `createdAt` is publish date, cannot be set; no `publishAt`/`updatedAt` on BlogPost or Page |
| 10 | Post statuses: draft/pending review/private/password, sticky/featured | partial | P2 | Draft vs published only; staff create drafts, publish owner/admin (`[resource]/route.ts` posts: `if(!isOwnerAdmin)d.published=false`) — but staff PATCH can edit a **live** post's title/body (`STAFF_FIELDS.posts` in `[id]/route.ts`), no pending-review state |
| 11 | Revisions/autosave/restore; duplicate post | missing | P1 | No revision model; pages can duplicate (`components/pages-editor.tsx`), posts cannot; unsaved blog edit lost on navigation |
| 12 | Blog search, pagination, reading time, TOC, share, prev/next, related | integrated | — | `blog/page.tsx` (search `?q=`, 9/page), `lib/blog.tsx` (`filterPosts/paginate/readingMinutes/extractHeadings`), post page TOC/share/older-newer/related. Caveat: list loads **all** posts then filters/paginates in memory; post page loads all others |
| 13 | RSS/Atom feed | partial | P2 | RSS 2.0 at `blog/rss.xml/route.ts` (50 posts, autodiscovery link in list metadata) — but links built from request origin + `/s/<slug>/...` even on custom domain; no per-tag/author feeds (no tags/authors) |
| 14 | Posts in store search | integrated | — | `lib/search.ts:searchExtras` (pages+posts+collections), `components/store-search.tsx`, `app/s/[storeSlug]/search/page.tsx` |
| 15 | Blog/post SEO listing fields (title/meta/handle/OG) | missing (spec-only) | **P0** | Auto only: title=`<post> — <store>`, description=auto-excerpt, OG image=post image (`blog/[postSlug]/page.tsx:generateMetadata` + `lib/seo.ts:buildMetadata`). Blog **list** metadata is hand-rolled (title/description/RSS only — no canonical/OG, inherits layout's store-home canonical) |
| 16 | Slug edit + auto-301 on change | **broken** (spec-only) | **P0** | Slug not editable in UI/API allowlist; title rename auto-rewrites slug with **no redirect** (`[id]/route.ts` PATCH) — old post URL 404s |
| 17 | Bulk actions (publish/unpublish/delete/tag), list filter/sort/search in admin | missing | P2 | Crud table lists all posts unsorted-filterable; one-by-one edit/delete only |
| 18 | Import/export posts (WP/Shopify migration) | partial | P2 | Export-all JSON includes posts/pages/theme (`app/api/dashboard/[slug]/export-all/route.ts`, cap 1,000) — no import of any kind, no CSV |
| 19 | Seeded first post; blog in default nav/footer | integrated | — | `app/api/stores/route.ts:64` welcome post; `lib/header-footer.ts:defaultNav/defaultFooterColumns` include Blog |

### B. Pages & policies

| # | Feature | Status | Priority | Evidence |
|---|---|---|---|---|
| 20 | Pages CRUD, draft/publish, footer auto-link, search in admin | integrated | — | `prisma` `Page{title,slug,body,published}`; `components/pages-editor.tsx` + `app/dashboard/[storeSlug]/pages/page.tsx`; published pages in footer (`components/store-chrome.tsx:StoreFooter`, `footer.showPages`) |
| 21 | Page templates (About/Contact/Shipping/Returns/FAQ/Privacy/Terms/Blank) | integrated | — | `lib/pages-editor.ts:PAGE_TEMPLATES`; duplicate-as-draft, publish toggle, live preview = exact storefront renderer (`renderPageBody`) |
| 22 | Rich content: images/tables/video/contact form/sections per page | partial | P1 | Markdown-lite only (headings/lists/quote/links/bold/italic/code/divider, `lib/pages-editor.ts`); body cap **5,000 chars** (`PAGE_BODY_MAX`) — long policy/FAQ pages truncated by validation; no image embed, no contact-form template (Shopify `page.contact`), no section-built page templates, no parent/child pages, no page order |
| 23 | Page SEO fields + canonical/OG | missing (spec-only) | **P0** | `app/s/[storeSlug]/pages/[pageSlug]/page.tsx:generateMetadata` returns only title+description slice — no canonical/OG/Twitter of its own (inherits store layout metadata), no editable meta/handle/noindex; same title-rename slug break as #16 |
| 24 | Scheduled publish, private/password page, revisions | missing (spec-only: scheduled) | P1 | `published` boolean only, same as blog |
| 25 | Five policies (refund/privacy/terms/shipping/contact), defaults, aliases, canonical | integrated | — | `lib/policies.ts` (`POLICY_DEFS`, aliases, `defaultPolicyBody`), `app/s/[storeSlug]/policies/[policy]/page.tsx` (default text until merchant writes own, unpublished → 404, alias canonical → canonical slug, breadcrumb JSON-LD). Note: aliases serve 200+canonical, not 301 — acceptable, but inconsistent with redirect plan |
| 26 | Policy/page in checkout + footer links | partial | P2 | Footer Policies/Track/Unsubscribe hardcoded (`store-chrome.tsx`); policies index exists; no per-policy menu link type (#33) |

### C. Menus / navigation

| # | Feature | Status | Priority | Evidence |
|---|---|---|---|---|
| 27 | Named menus, locations header/footer/mobile/custom, one per location | integrated | — | `lib/menus.ts` (stored `Store.theme.menus`, zod schema, handle uniqueness, location uniqueness), `components/menus-editor.tsx`, `app/dashboard/[storeSlug]/menus/page.tsx`, `app/api/dashboard/[slug]/menus/route.ts` (owner/admin) |
| 28 | Link types: home/shop/collection/product/page/blog/track/cart/wishlist/custom-external/mailto/tel/#, new-tab, badge, visible toggle | partial | P1 | `MENU_LINK_TYPES` in `lib/menus.ts`. Missing Shopify types: **blog post, policy, search, account, all-collections**; email only via custom `mailto:` |
| 29 | Target picker validated against own store | partial | **P0** | Save-time validation vs collections/active products/published pages (`menus/route.ts:targets`) — but collection/page target stored as **slug**, so title-rename (#16) or unpublish/delete later leaves a live menu item pointing at 404; no render-time filtering, no auto-removal (Shopify removes deleted destinations). Product target is id (safe). Comment in `lib/menus.ts` claims "URLs stay correct if slugs change" — false for page/collection |
| 30 | Nested dropdowns | partial | P2 | 2 levels (item→children); Shopify 3, WP unlimited. Header renders `<details>` dropdown incl. parent as first link; footer children become columns via legacy sync |
| 31 | Reorder, duplicate menu, delete with confirm, preview, dirty state | partial | P2 | Up/down buttons (no drag-and-drop; jan spec said drag), duplicate/delete/preview exist (`menus-editor.tsx`) |
| 32 | Mobile menu | partial | P1 | `location:'mobile'` renders collapsible row under header (`store-chrome.tsx`) — rendered at **all** viewports, not mobile-only; no hamburger/drawer behaviour tied to breakpoint |
| 33 | Mega menu (columns/images), menu in theme sections/custom placement | missing | P2 | `custom` location menus are stored but **never rendered** anywhere; no section type places a menu |
| 34 | Footer columns, announcement bar, header/footer editor | partial | P1 | `lib/header-footer.ts`, `components/header-footer-editor.tsx`, announcement in theme. **Three editors can diverge:** menus editor syncs → legacy `header.nav/footer.columns` (`syncLegacyNav`, truncates header 12 items, footer 4 columns × 12 links), but header-footer editor + theme-editor menu links edit legacy directly while header rendering prefers `theme.menus` when present (`store-chrome.tsx:headMenu`) — edits in the wrong editor silently don't show |
| 35 | Customer-account menu, breadcrumbs | partial | P2 | Account link hardcoded in header; breadcrumb JSON-LD on product/post/policy but no visible breadcrumb UI except policies |
| 36 | Menu change live immediately; staff permission | integrated | — | Theme JSON read per request (`force-dynamic` layout); menus owner/admin only. No audit log on menu save (pages/posts/menus saves generally unlogged; deletes logged) |

### D. SEO

| # | Feature | Status | Priority | Evidence |
|---|---|---|---|---|
| 37 | Home/store SEO title+description settings, social links | partial | P1 | `lib/store-settings.ts:seoTitle/seoDescription` (120/300 chars), `components/store-settings-form.tsx` "SEO & social links", `lib/seo.ts:storeMetadata`. No OG/social image setting (falls back hero image → platform logo), no title template/suffix control |
| 38 | Per product/collection/page/post SEO title/meta/handle | missing (spec-only) | **P0** | No seo fields on Product/Collection/Page/BlogPost (`prisma/schema.prisma`); all auto-derived (product: title+description slice, `product/[id]/page.tsx`; collection has **no own URL** — `/shop?collection=<slug>`, metadata is shop's, collection description/image only as banner) |
| 39 | Canonical + OG + Twitter on every indexable page | partial | **P0** | Strong where `buildMetadata` used (home/product/post/shop/policies, `lib/seo.ts:93`). Gaps: page + blog-list metadata hand-rolled (#15/#23); shop canonical always `/shop` (collection/filter/sort variants canonicalise to shop — collection landing pages can't rank); search `?q=` noindex but sort/filter variants indexable duplicates; product URL is `/product/<cuid>` — opaque, no keyword slug (slug exists in DB, unused in URL) |
| 40 | Custom-domain canonical/OG/sitemap/robots | **broken** (spec-only) | **P0** | Middleware rewrites verified domain → `/s/<slug>/...` (`middleware.ts`, `lib/store-domains.ts`), but `lib/seo.ts:storeUrl` + `lib/site-url.ts` always emit platform origin + `/s/<slug>`; `/s/<slug>` never 301s to custom domain (jan `domain-routing.md` requires both). Duplicate storefronts indexable on two hosts |
| 41 | Sitemap.xml auto, per store/domain, split, image sitemap | partial | **P0** | One global platform sitemap (`app/sitemap.ts`): all active stores/products(≤25k)/pages(≤5k)/posts(≤5k) newest-first, silent truncation, `lastModified` for pages/posts = `createdAt` (no `updatedAt`), static entries stamped `now` every fetch, includes `/signup`, **no collection URLs, no individual policy URLs**, no image entries. On a custom domain, `/sitemap.xml` serves this all-stores file (middleware matcher excludes `.xml`) — wrong host, leaks every store |
| 42 | robots.txt sane + editable, per store | partial | P1 | Global `app/robots.ts` disallows dashboard/owner/api/cart/checkout/account/search etc. + sitemap pointer. Not editable, no per-store rules, same custom-domain problem as #41 (`.txt` excluded from middleware), no AI-crawler controls, no `llms.txt` |
| 43 | Structured data: Product/Offer, Store, BlogPosting, Breadcrumb, ItemList, FAQ, Organization/WebSite | partial | P1 | `lib/seo.ts` JSON-LD builders, escaped (`safeJsonLd`), real price/availability/reviews only, `components/json-ld.tsx`. Gaps: BlogPosting `dateModified`=created, author=store; no FAQ schema for store FAQ page, no CollectionPage, no LocalBusiness hours/geo, product `brand`=store name always, no `gtin/mpn` beyond sku |
| 44 | noindex controls: private/transactional, suspended/paused store, per-item hide (`seo.hidden`) | partial | P1 | Cart/checkout/account/track/wishlist/search/404 + dashboard/owner noindex; suspended/closed store noindex (`storeMetadata`). No per-item noindex/hide-from-sitemap/search; draft product/page/post correctly 404+excluded |
| 45 | Image alt text, image SEO, OG image per item | partial | P1 | Product alt = title (gallery/card); blog/collection image `alt=""`; no editable alt anywhere, no image filename control, OG image auto (product/post/hero) not overridable |
| 46 | hreflang / markets / translated content SEO | missing | P2 | Markets exist for currency/shipping; no locale URLs, no hreflang, content single-language |
| 47 | Search Console/Bing verification, GA4/GTM, pixels | partial | P1 | GA4/GTM/Meta/TikTok IDs in settings (`lib/store-settings.ts`, CSP allowlist `next.config.mjs`). No GSC/Bing meta-verification field, no sitemap-submit helper/link, no SEO health/audit view |
| 48 | SEO analysis: focus keyword, score, readability, internal-link suggestions, duplicate title/meta detection, bulk meta edit, templates with variables | missing | P2 | Nothing; meta lengths only truncated at render (`metaDescription` 155) with no editor feedback/counter |
| 49 | Breadcrumbs, internal linking, related content | partial | P1 | JSON-LD breadcrumbs (#43); related products/posts exist; blog body can't link internally (#3); no "link to product/page" picker in any editor |
| 50 | Performance SEO: SSR, compression, image formats, caching | partial | P2 | SSR + `compress` + avif/webp config + security headers (`next.config.mjs`); but storefront/blog/pages `force-dynamic` everywhere, merchant images via raw `<img>` (no optimizer by design, SSRF), blog list loads all posts (#12) |

### E. Redirects & 404

| # | Feature | Status | Priority | Evidence |
|---|---|---|---|---|
| 51 | Redirect manager: create/edit/delete old→new, 301/302 | missing (spec-only) | **P0** | No Redirect model, no dashboard page, no API; grep `301/308/UrlRedirect` in app/lib/prisma: none (only auth/checkout `redirect` fields) |
| 52 | Auto-redirect on slug/handle change (product/collection/page/post/store) | **broken** (spec-only) | **P0** | Title rename rewrites slug silently (#16); deleted/unpublished content → 404, no redirect prompt; store-slug change likewise unhandled |
| 53 | CSV import/export redirects, bulk edit | missing (spec-only) | P1 | No import/export in this area (export-all JSON #18 has no redirects to export) |
| 54 | Loop/chain detection, reserved-path + live-URL guards, external targets, query-string handling | missing (spec-only) | P1 | Nothing to guard yet; jan spec requires loop detection. Open-redirect guard exists for login `next` only (`lib/sanitize.ts`) |
| 55 | 404 monitor/log, broken-link report, one-click redirect from 404 | missing | P1 | No NotFound logging; Rank Math parity gap |
| 56 | Storefront 404 page with search + popular products (jan spec) | partial | P1 | `app/s/[storeSlug]/not-found.tsx` is generic "Store not found" ErrorPage even for a bad product/page inside a live store — no store chrome, no search, no popular products, message misleads |
| 57 | www/apex + `/s/<slug>` → custom domain 301; trailing-slash/case normalisation | missing (spec-only) | P1 | Middleware rewrite only; no host canonicalisation in app (may exist at Vercel/DNS layer — unverified in code) |
| 58 | Migration redirects (old Shopify/WP URLs → Storvia) | missing | P1 | Consequence of #51/#53; sellers moving platforms lose all indexed URLs |
| 59 | Tests for slug-change 301, sitemap on custom domain, OG, schema, loop rejection (jan spec) | missing | **P0** | No test files in repo for this area (only `scripts/qa-final-checklist.mjs` route list) |

## Exact minimal implementation plan (one build, in order)

Design choice: **stop breaking URLs first, then add the manager.** Additive schema only; keep `/s/<slug>` URLs working forever (301 to custom domain only when verified+live). All free, all plans; content/redirect writes use existing `assertStoreWritable` (trial-expired storefront is paused anyway — reads/redirects must keep working so Google doesn't drop the store during grace).

### 1. Schema (`prisma/schema.prisma`, additive)
- `Page` + `BlogPost` + `Product` + `Collection`: `seoTitle String @default("")`, `seoDescription String @default("")`, `ogImage String @default("")`, `noindex Boolean @default(false)`.
- `Page` + `BlogPost`: `status String @default("published")` (`draft|scheduled|published`, backfill from `published`, keep `published` synced one release then drop), `publishAt DateTime?`, `updatedAt DateTime @updatedAt`. `BlogPost` also: `authorName String @default("")`, `tags String @default("")` (comma list, same pattern as existing tags elsewhere), `imageAlt String @default("")`.
- `UrlRedirect`: id, storeId, `fromPath` (store-relative, normalised: leading `/`, no trailing slash except root, lowercased, no query), `toPath` (store-relative or absolute https), `statusCode Int @default(301)` (301|302), `hits Int @default(0)`, `lastHitAt DateTime?`, createdAt/updatedAt, `@@unique([storeId,fromPath])`, index `[storeId]`.
- `NotFoundHit`: id, storeId, path, hits, lastHitAt, referrer? — `@@unique([storeId,path])`, pruned to newest 500/store. (404 monitor, P1 but same migration.)
- Settings JSON (`lib/store-settings.ts`): `seo:{ogImage, googleVerification, bingVerification, titleSuffix}` — no schema change.

### 2. Slug safety + auto-redirects (P0, ship even alone)
- `[resource]/[id]/route.ts` PATCH: **remove auto-slug-on-title-rename**. Add explicit `slug` to FIELDS for pages/posts/collections/products (owner/admin only); validate `^[a-z0-9-]+$`, uniqueness per store, reserved words (`shop,blog,pages,policies,cart,checkout,account,track,search,product,api`). On slug change of a previously-published item, in one transaction: update slug + upsert `UrlRedirect` old store-relative path → new path (301), and **collapse chains** (any redirect whose `toPath` = old path now points at new path). Same for store slug change if/when allowed.
- Editors show slug field with live URL preview + "old address will redirect" note (minimal text). Menu targets: store page/collection **id** not slug (`lib/menus.ts` target semantics + one-time migration of theme JSON slug→id; render resolves id→current slug, dead/unpublished target filtered out at render in `store-chrome.tsx` via layout-loaded target map).

### 3. Redirect engine + manager
- `lib/redirects.ts`: `normalizePath`, `validateRedirect` (reserved prefixes `/api,/dashboard,/owner,/login,/signup,/cart,/checkout,/account`; from≠to; loop detection by walking store's redirect map ≤10 hops; external `toPath` https-only; reject if `fromPath` is a live route — check against published page/post/collection/product slugs + fixed routes), CSV parse/serialise (`Redirect from,Redirect to,Status` — accept Shopify 2-column too).
- Serving: extend `middleware.ts` GET/HEAD storefront branch — resolve store (custom domain already; `/s/<slug>` parse), look up redirect via existing `/api/domains/resolve`-style internal endpoint (`/api/redirects/resolve?store=&path=`, Node+Prisma, header-gated like domain resolve), 5-min in-memory cache per instance (same pattern as `domainCache`), respond `NextResponse.redirect(to, statusCode)`, fire-and-forget hit increment. Only when path would otherwise 404 is *not* required if live-route guard (#above) holds — simpler + predictable; document difference from Shopify.
- API: `GET/POST /api/dashboard/[slug]/redirects`, `PATCH/DELETE .../redirects/[id]`, `POST .../redirects/import` (CSV, per-row errors, upsert), `GET .../redirects/export` (CSV). Owner/admin write, staff read. Audit `logActivity` on create/delete/import.
- UI: dashboard **Settings → Redirects** (settings in Settings rule) — table (from, to, code, hits), add form, import/export buttons, plus **404s** tab from `NotFoundHit` with one-click "Redirect" prefill. Sidebar entry under Settings, not a new top-level section.
- 404 logging: storefront `not-found` can't see path/store reliably — log in middleware resolve endpoint when store resolved + path matches no redirect and response will 404 is unknowable there; instead log from a catch in `app/s/[storeSlug]/[...missing]/page.tsx`? Minimal: log in redirect-resolve when path looks like content (`/pages/*,/blog/*,/product/*,/shop*`) and no redirect found — approximate counts, labelled as such. Better exact: add `app/s/[storeSlug]/not-found.tsx` client beacon POST (rate-limited) — choose beacon, exact + cheap.
- Storefront 404 page: render inside store chrome with search box + 4 popular products + blog/pages links; distinguish store-missing vs page-missing.

### 4. Per-item SEO + canonical/domain correctness
- `lib/seo.ts`: `storeOrigin(store)` = verified custom domain ? `https://<domain>` : platform origin; `storeUrl`/canonical/OG/JSON-LD/RSS/share all use it and drop `/s/<slug>` prefix on custom domain. Middleware: `/s/<slug>/*` on platform host 301 → custom domain equivalent when verified (jan domain spec); dashboard/auth on custom host 301 → platform.
- Every `generateMetadata` uses `buildMetadata` with item seo fields first, auto fallback second: product, collection (new canonical `/shop?collection=<slug>` only when collection selected + indexable, else `/shop`; sort/filter/search variants noindex+canonical to clean URL), page, blog list, post, policies. `noindex` field honoured + excluded from sitemap/search.
- Editor UI: one reusable "Search listing" block (title w/ counter, description w/ counter, slug, OG image URL/upload, hide-from-search checkbox, Google preview) in product/collection/page/post editors — same component, minimal text.
- Product URL: keep `/product/<id>` working; add `/product/<slug>` route (resolve slug, canonical = slug URL, id URL 301s to it). P1 within this build — do after redirects exist so the 301 is just a rule + route check.

### 5. Per-store sitemap + robots
- Routes `app/s/[storeSlug]/sitemap.xml/route.ts` + `robots.txt/route.ts`; middleware rewrites custom-domain `/sitemap.xml|/robots.txt` to the store's (remove txt/xml from matcher exclusion for non-platform hosts). Store sitemap: home, shop, collections (clean URLs), products, pages, posts, policies — published+indexable only, real `updatedAt`, no silent caps (chunk index if >45k — reuse MAX_URLS logic). Platform sitemap keeps marketing + store homes only. Robots per store: disallow cart/checkout/account/search/track/wishlist/recover, `Sitemap:` = store sitemap on canonical origin. Settings: sitemap/robots URLs shown copyable + GSC/Bing verification meta fields rendered in store layout head.

### 6. Blog/pages authoring parity (P1, same build if capacity)
- Generalise `components/pages-editor.tsx` into shared content editor used by posts too (toolbar, preview, duplicate, search/filter list, bulk publish/unpublish/delete). Body renderer (`lib/blog.tsx` + `lib/pages-editor.ts` unified): add image `![alt](url)`, internal links (relative `/...` allowed, same-tab), tables (pipe syntax) — escaped/safe as today. Raise page body cap 5,000 → 50,000 to match posts.
- Scheduling: `status=scheduled` + `publishAt` (store timezone from settings); public queries `status=published OR (scheduled AND publishAt<=now)` — no cron needed; sitemap/RSS/search same predicate. Backdating = publishAt in past sets displayed date (use `publishAt ?? createdAt`).
- Tags: comma input + tag chips on post + `/blog?tag=` filter (reuse list route, canonical clean `/blog`, tag view indexable only if ≥3 posts — simpler: noindex tag views v1) + related-by-tag before title-word fallback. Author name free-text (staff picker P2).
- Revisions: `ContentRevision{storeId,kind,itemId,title,body,excerpt,actorEmail,createdAt}` snapshot on each save (keep last 20/item), restore button in editor. Autosave draft to localStorage in editor (client only).
- Menus: add link types `post|policy|search|account|collections`; mobile menu CSS-gated to ≤768px; header-footer/theme editors show "menus are managed in Menus" and stop editing nav when `theme.menus` exists (kill divergence #34); 3rd nesting level + mega-menu = P2, custom-location placement via a `menu` theme section = P2.
- Comments, multiple blogs, author archives, SEO score/focus-keyword, hreflang, llms.txt: **P2, explicitly not in minimal build** (comments need spam/abuse design; score is plugin theatre without GSC data).

### 7. Tests (none exist today)
Unit: path normalisation, loop/chain collapse, reserved/live-route rejection, CSV import row errors, slug validation, scheduled predicate, sitemap inclusion (draft/noindex/scheduled-future excluded), canonical origin selection. Integration: rename page → old URL 301 → new; menu item survives rename; redirect manager CRUD + import/export round-trip; custom-domain sitemap/robots/canonical host; `/s/<slug>` → custom domain 301; 404 beacon → monitor → create redirect → hits counted; staff cannot publish/edit live post slug/SEO (403), staff draft flow intact; trial-expired store redirects still serve.

### Sequencing / priority
- **P0 (correctness):** slug-safety + auto-301 (#2), redirect model/engine/manager basics, per-item SEO fields + buildMetadata everywhere, custom-domain canonical/sitemap/robots, menu target-by-id.
- **P1:** CSV import/export, 404 monitor + storefront 404, product slug URLs, collection canonical, scheduling, tags, shared editor + internal links/images, revisions, GSC/Bing verification, menu link types + editor divergence fix.
- **P2:** comments, multiple blogs, author archives, mega menu/3rd level/custom menu placement, SEO scoring, hreflang, llms.txt, regex redirects, WP/Shopify content import.

Explicitly not building: plan gating (all free, 1-month free period), demo store, regex/wildcard redirects in v1 (exact paths + chain collapse cover migration), comment system in v1, Gutenberg-style block builder (markdown-lite + image/table/internal-link closes the real gap).

**Implemented 24 Dec 2026 (this round):** UrlRedirect + NotFoundHit models; redirects manager (Settings → Redirects: CRUD, 301/302, CSV import/export, hits, 404 monitor with one-click redirect), middleware serving on `/s/<slug>` + custom domains, slug safety (title rename never reslugs; explicit slug + auto-301 + chain collapse for pages/posts, reserved/live/loop guards), per-item SEO (slug/title/description/OG/noindex) for page/post/collection + store OG image + Google/Bing verification, draft/scheduled/live via `publishAt` everywhere public, blog tags/author/image-alt + dedicated editor (toolbar/preview/duplicate/bulk), internal links/images/tables in page+post bodies (50k cap), 3-level menus + post/policy/search/account/collections link types + ID targets with dead-target hiding + mobile-only menu, per-store sitemap/robots (canonical custom-domain origin, image entries) + platform sitemap canonical/policy/updatedAt fixes, structured data (WebPage, FAQPage from Q&A headings, CollectionPage, BlogPosting author/tags/dateModified, canonical breadcrumbs), storefront 404 with search + beacon. Remaining §12 gaps: multiple blogs, comments, revisions/autosave, author archives, mega menu/custom menu placement, SEO scoring, hreflang, llms.txt, regex redirects, content import, `/s/<slug>` → custom-domain host 301 (canonical tags/sitemap already point at the domain).

# 13 — Marketing, Email, SMS & Automations: Shopify + WooCommerce parity audit

Date: 2026-12-24. Scope: research + audit only, no code edits, no demo store.
Rule applied throughout: **every feature free on all plans; free plan = 1 month, then seller must buy.** No feature below may be plan-gated. Anti-spam / provider-cost caps (per-day sends, recipient caps) are safety limits, identical on all plans, never an upsell. SMS/WhatsApp message *cost* is the seller's own provider account (bring-your-own keys), which is not a Storvia plan gate.

Sources (web, Dec 2026): Shopify Messaging (formerly Shopify Email) automations — recovery (abandoned browse/cart/checkout), welcome discount email/series, post-purchase (thank-you, first-purchase upsell, winback, retail visit), appreciation (birthday, VIP welcome), email+SMS+WhatsApp channels, customer segments (rule-based, auto-updating, segment-entry triggers), Shopify Forms (popup/inline capture), Shopify Flow (trigger→condition→action, Wait up to 90 days), campaign analytics (reach/sessions/orders/conversion/sales), 10k free emails/mo then per-send pricing (Storvia: free all plans instead). WooCommerce core: transactional emails only (new/processing/completed/refunded order, customer note, reset password, new account) — marketing comes from MailPoet (newsletters, abandoned-cart series, first-purchase/product-recommendation emails, segments by spend/orders/country, popup + checkout opt-in, sending service), AutomateWoo (trigger/rules/actions workflows, abandoned cart with personalised coupon, win-back, review requests, VIP-by-spend, SMS via Twilio, subscription/membership/booking triggers, refer-a-friend & birthday add-ons), and Klaviyo/Omnisend-class tools (browse abandonment, SMS/WhatsApp/push, deep segmentation, A/B tests, unique coupons).
Refs: https://www.shopify.com/au/marketing-tools · https://enflowdigital.com/platforms/woocommerce/ · https://wbcomdesigns.com/best-woocommerce-marketing-plugins/ · https://senderdirect.online/best/email-marketing-for-woocommerce/

Status key: **integrated** = wired end-to-end in `~/workspace/storvia` (app/lib/components/prisma) · **partial** = exists but incomplete/untriggered/unscheduled · **spec-only** = only in `enhancements*/` or jan shared specs · **missing** = no code, no spec.
Priority: P0 = broken promise/compliance/revenue now · P1 = core parity · P2 = competitive depth · P3 = later.

## Critical findings (fix before adding features)

1. **Abandoned-cart auto-send never runs in production.** Sweep exists (`lib/abandoned-cart.ts:sendDueRecoveryEmails`, `app/api/cron/abandoned-cart/route.ts`, fail-closed `CRON_SECRET`) but `vercel.json` crons list only `/api/cron/trial-reminders`. Only manual dashboard send works. P0, one-line config + secret check.
2. **Checkout marketing opt-in is swallowed.** Checkbox exists (`lib/checkout-settings.ts`, `components/storefront.tsx:232`) but checkout only writes `Marketing opt-in: yes/no` into the order note (`app/api/s/[slug]/checkout/route.ts:114`) — no `Subscriber` row, so consenting buyers never receive campaigns. P0.
3. **Most email templates are dead.** `lib/email-templates.ts` defines 8 templates; only `order_confirmation` is ever sent (`checkout/route.ts:126`). `order_shipped/delivered/cancelled`, `welcome`, `newsletter_welcome`, `staff_invite` (staff route hand-rolls its own mail), `back_in_stock` (lib hand-rolls) have **no trigger** — order status PATCH (`[resource]/[id]/route.ts:78`) sends nothing. Sellers editing these templates change nothing. P0.
4. **Store campaigns are a bare blast.** `POST campaign` in `app/api/dashboard/[slug]/[resource]/route.ts:91-100`: subject+plain body only, immediate send, **no unsubscribe link/footer, no draft/schedule/test/segment/preheader/CTA/image, no per-recipient error handling (one `sendMail` throw aborts the loop mid-list, count lost), silent truncation at 1000 recipients** (`lib/tenant.ts:7-8`, 3/day). Owner campaigns (`lib/newsletter-campaigns.ts`) are far better (draft/schedule/test/audiences/counts) but store sellers don't get them; owner unsubscribe is "reply to unsubscribe" text, no token. P0 compliance (unsubscribe) + P1 parity.
5. **No double opt-in / consent record.** `app/api/s/[slug]/subscribe/route.ts` upserts `subscribed` instantly, no confirmation mail, no source/timestamp/IP, no welcome email despite template existing. Jan spec flags this as "newsletter poisoning / spam cannon" (`shared/p1-quick-fixes.md:42`, `STORVIA-COMBINED-BATCH.md:388`): unconfirmed address must receive only confirm mail. P0.
6. **Single platform SMTP identity.** `lib/mailer.ts` = one env SMTP account, `from` = platform address for every store; `fromName` is cosmetic. No per-store sending domain, SPF/DKIM/DMARC guidance, reply-to, bounce/complaint suppression, or list-unsubscribe header. Deliverability + impersonation risk at scale. (Real-mail delivery itself still unconfirmed per project history — verify with a received OTP/campaign before claiming email works.) P0/P1.
7. **SMS & email flows are spec-only.** `enhancements2/044.md` + `095.md` (SMS opt-in/campaigns), `043.md` + `094.md` (email flows) describe full designs; zero `lib/sms*`, no Prisma models, no UI. WhatsApp = floating chat button only (`lib/whatsapp.ts`), no messaging API. P1.
8. **No automation engine, segments-for-sending, or message analytics.** No trigger/condition/action builder, no scheduled job queue (owner campaign scheduling is lazy — sends when owner opens the page, `lib/newsletter-campaigns.ts:processDueCampaigns`), customer segments exist only as dashboard filters (`lib/customers-list.ts`, `lib/customer-detail.ts`), no open/click/bounce/conversion tracking on any send. P1.

## Exhaustive feature table

| # | Feature (Shopify / WooCommerce source) | Status | Evidence in Storvia | Pri |
|---|---|---|---|---|
| Capture & consent | | | | |
| 1 | Newsletter section/footer signup form (Shopify Forms inline; MailPoet form) | integrated | `components/newsletter-section.tsx`, `lib/sections.ts:33`, footer toggle `components/header-footer-editor.tsx:107`, `POST app/api/s/[slug]/subscribe/route.ts` | — |
| 2 | Popup / slide-in / exit-intent capture form w/ delay, frequency, discount offer (Shopify Forms; MailPoet/Omnisend popups) | spec-only | announcement popup spec `enhancements2/020.md` (no email capture in it); no popup code | P1 |
| 3 | Checkout email+SMS marketing opt-in checkbox, configurable label/default (both) | partial | checkbox+settings exist; consent only stored in order note, never creates subscriber (finding 2) | P0 |
| 4 | Double opt-in confirmation email + pending status (MailPoet/Klaviyo; jan P1) | spec-only | jan `shared/p1-quick-fixes.md:42-47`; subscribe route activates instantly | P0 |
| 5 | Consent record: source, timestamp, IP, channel (email/SMS/WhatsApp separately) | missing | `Subscriber` = email+status+createdAt only (`prisma/schema.prisma:218`) | P1 |
| 6 | Unsubscribe: one-click signed link in every marketing mail + List-Unsubscribe header + preference centre | partial | `POST app/api/s/[slug]/unsubscribe/route.ts` exists but **no email links to it**; store campaign has no footer; owner mail says "reply to unsubscribe" | P0 |
| 7 | Suppression list: bounces, complaints, unsubscribes honoured everywhere incl. automations | partial | status=`unsubscribed` honoured by campaigns only; no bounce/complaint ingestion | P1 |
| 8 | Subscriber import/export CSV, tags, manual add, search/filter, bulk actions | partial | manual add + status toggle + list (`dashboard/[storeSlug]/newsletter/page.tsx`, `[resource]` subscribers); export only inside export-all; no import/tags | P2 |
| 9 | Customer accounts ↔ subscriber sync (buyer auto-profile, marketing status on customer) | missing | `Customer` model has no marketing fields; checkout opt-in lost | P1 |
| Email campaigns | | | | |
| 10 | Campaign composer: subject, preheader, rich blocks (image/product/coupon/button), brand template (Shopify Messaging editor; MailPoet drag-drop) | partial | store: plain textarea (`components/crud.tsx:87-93`); owner: subject/preheader/body/CTA (`lib/newsletter-campaigns.ts`) — sellers lack it | P1 |
| 11 | Product picker / dynamic product blocks, discount-code block in email | missing | no product/coupon insertion anywhere | P2 |
| 12 | Send to segment/audience (all, VIP, repeat, lapsed, country, tag, purchased X) | partial | owner audiences only (platform/users/owners/plan); store = all subscribers; customer segment filters not sendable | P1 |
| 13 | Draft, duplicate, schedule (date/time, timezone), send-now, test email, preview desktop/mobile | partial | owner campaigns: all except mobile preview; store campaigns: none | P1 |
| 14 | A/B test subject/content, winner auto-send (AutomateWoo/Klaviyo) | missing | — | P3 |
| 15 | Personalisation variables (first name, last product, points) in campaigns | partial | `{{variables}}` only in transactional templates (`lib/email-templates.ts`); campaigns none | P2 |
| 16 | Unique per-recipient coupon generation in campaign/flow (AutomateWoo, MailPoet) | missing | `Discount` codes are shared/static | P2 |
| 17 | Campaign analytics: delivered/bounced/open/click/unsubscribe/orders/revenue, per-automation reach/sessions/orders/conversion/sales (Shopify) | partial | owner: sent/failed counts only; store: sent count in activity log; no tracking pixels/links/attribution | P1 |
| 18 | UTM auto-tagging + attribution window for email/SMS revenue | missing | pixels exist (`lib/meta-pixel.ts`, `tiktok-pixel.ts`) but no email UTM/attribution | P2 |
| 19 | Send caps / throttling / queue with retry (deliverability + anti-spam) | partial | caps 1000/send, 3/day/store, 5000 owner (`lib/tenant.ts`); synchronous loop, no queue/retry, failure aborts store send | P1 |
| Transactional email | | | | |
| 20 | Order confirmation (both core) | integrated | template + trigger `checkout/route.ts:126`, toggle `lib/notifications-settings.ts` | — |
| 21 | New-order alert to seller | integrated | `checkout/route.ts:127`, settings toggle | — |
| 22 | Order shipped / out-for-delivery / delivered / cancelled / refunded emails (Woo core; Shopify notifications) | partial | templates defined, **never triggered**; refund template doesn't exist | P0 |
| 23 | Customer note / invoice / payment-link email from order page (Woo "customer note", resend invoice) | missing | no resend-email action on orders | P2 |
| 24 | Account welcome, password reset, OTP (both) | partial | OTP mail integrated (`lib/mailer.ts:sendOtpMail`); customer `welcome` template untriggered | P1 |
| 25 | Editable transactional templates w/ variables, accent, from-name, enable/disable, test send | integrated | `lib/email-templates.ts`, `app/dashboard/[storeSlug]/email-templates/page.tsx`, test route — but see #22 dead triggers | — |
| 26 | Per-store sender identity: from name/email, reply-to, custom domain + SPF/DKIM/DMARC setup/check | missing | single platform SMTP (`lib/mailer.ts`); fromName cosmetic | P1 |
| Automations / flows | | | | |
| 27 | Welcome email / welcome series w/ discount (Shopify 2 templates; MailPoet) | partial | `newsletter_welcome` template defined, subscribe route never sends it; no series/discount | P0 |
| 28 | Abandoned checkout recovery (email; Shopify free/unlimited) | partial | capture+recovery link+stats+manual send integrated (`lib/abandoned-cart.ts`, signed 30-day token, re-priced capture); **auto-sweep unscheduled in prod** (finding 1); single email, no series/discount/consent gate | P0 |
| 29 | Abandoned cart (added, never checked out) + abandoned browse (viewed product) | missing | capture only at checkout email entry; no browse/cart events tied to identity | P2 |
| 30 | Post-purchase thank-you + first-purchase upsell/cross-sell (Shopify; MailPoet product emails) | missing | — (spec `enhancements2/043,094.md` covers flows generally) | P1 |
| 31 | Review request after delivery (AutomateWoo; Woo review follow-up) | missing | reviews app exists (`lib/apps.ts`) but no request email | P1 |
| 32 | Win-back / reactivation after X days no order (both) | missing | at-risk segment computed (`lib/customer-detail.ts:55`) but nothing sends | P1 |
| 33 | Birthday email + discount (Shopify; AutomateWoo add-on) | missing | no DOB field on Customer/Subscriber | P3 |
| 34 | VIP welcome / loyalty tier-up email (Shopify; AutomateWoo VIP) | partial | loyalty points exist (`lib/loyalty.ts`, app catalog) with no email on earn/tier | P2 |
| 35 | Back-in-stock notify-me email | integrated | `StockAlert` model, `lib/back-in-stock.ts`, triggers on product/inventory update + manual; bypasses editable template | — |
| 36 | Price-drop / wishlist reminder email (Klaviyo/Omnisend) | partial | wishlist shows price-drop badge in UI (`components/wishlist.tsx:40`); no email | P3 |
| 37 | Replenishment / subscription renewal, payment-failed dunning (AutomateWoo+Subscriptions; Shopify) | missing | no customer subscriptions product; plan billing dunning is platform-side (other report) | P3 |
| 38 | Referral invite/reward emails (AutomateWoo Refer A Friend) | spec-only | `enhancements/088.md` referral spec incl. post-purchase; no code | P3 |
| 39 | Flow builder: trigger → condition/rules → delay → action, branching, exit conditions (Shopify Flow; AutomateWoo workflows) | spec-only | `enhancements2/043.md`, `094.md` (settings-JSON flow config); no engine/queue | P1 |
| 40 | Prebuilt automation templates gallery, one-click enable, per-flow stats | missing | apps catalog has abandoned/back-in-stock toggles only (`lib/apps.ts`) | P1 |
| 41 | Internal automations: tag customer, notify staff (email/Slack/webhook), create discount, update segment (Shopify Flow actions) | missing | activity log only | P2 |
| 42 | Automation guardrails: quiet hours, frequency cap across flows, holdout, re-entry rules | missing | abandoned 1h resend cooldown only | P2 |
| SMS & WhatsApp | | | | |
| 43 | SMS opt-in capture (popup/checkout/footer), double opt-in, STOP/HELP keywords | spec-only | `enhancements2/044.md`, `095.md` | P1 |
| 44 | SMS campaigns to segments, scheduling, templates, character/segment counter, link shortener | spec-only | same specs; no provider integration | P1 |
| 45 | SMS automations: abandoned cart, welcome, order/shipping/delivery, COD confirmation (jan `shared/cod-inventory-email.md:10`) | spec-only | jan spec + 044; COD confirmation link is high-value for PK market | P1 |
| 46 | Two-way SMS inbox / replies in dashboard | missing | — | P3 |
| 47 | WhatsApp marketing: template messages, broadcasts, automations (Shopify Messaging WhatsApp; Wati-class) | missing | only click-to-chat button (`lib/whatsapp.ts`, app catalog) | P2 |
| 48 | WhatsApp order/COD confirmation + shipping updates via Business API | spec-only | jan cod spec mentions channel; no API code | P2 |
| 49 | Web push notifications: opt-in, campaigns, abandoned-cart push (Omnisend) | missing | — | P3 |
| 50 | Provider connect UI: seller connects own Twilio/WhatsApp/SMTP keys, test send, balance/status (AutomateWoo Twilio model) | missing | platform SMTP env only; specs assume env keys | P1 |
| Segments & data | | | | |
| 51 | Rule-based customer segments, auto-updating, saved, usable in campaigns+flows (Shopify segments; MailPoet) | partial | fixed filters new/repeat/VIP/no-orders/at-risk (`lib/customers-list.ts`, `customer-detail.ts`); not saved, not sendable, no rule builder | P1 |
| 52 | Segment-entry trigger (winback/birthday/VIP start on entering segment — Shopify) | missing | — | P2 |
| 53 | RFM / predicted CLV / churn-risk segments (Klaviyo-class) | partial | recency/frequency segment in customer detail; no CLV/prediction | P3 |
| 54 | Event tracking for marketing: viewed product, added to cart, started checkout, purchased (identified) | partial | pixels fire to Meta/TikTok; no first-party event store for flows | P2 |
| Platform / owner side | | | | |
| 55 | Owner/platform campaigns to sellers: draft/schedule/test/audiences/counts | integrated | `lib/newsletter-campaigns.ts`, `app/owner/campaigns/page.tsx`, `app/api/owner/newsletter/route.ts` (lazy scheduler caveat) | — |
| 56 | Trial/plan lifecycle emails: trial ending, expired, payment failed, plan changed | partial | `app/api/cron/trial-reminders/route.ts` (only scheduled cron), `lib/plan-assign.ts` plan-change mail | P2 |
| 57 | Deliverability dashboard: bounce/complaint rates, domain auth status, sender reputation | missing | SMTP-configured banner only (`components/newsletter-campaigns.tsx:69`) | P2 |
| 58 | Marketing settings in Settings (sender, consent defaults, quiet hours, caps) — user rule: settings in Settings | partial | notifications + email-templates pages exist; no unified marketing settings | P2 |
| 59 | Roles: staff cannot send campaigns/view subscriber emails (jan `shared/staff-roles-settings.md:14,19`) | integrated | owner/admin gate on campaign/subscribers/abandonedSend (`[resource]/route.ts:32,69`) | — |
| 60 | Audit log of sends | partial | `logActivity` on store+owner campaign sends; no per-message log | P2 |

## Exact minimal implementation plan (in order; all free on all plans)

**Phase 0 — make existing promises true (P0, ~1–2 days, no schema change except #4)**
1. `vercel.json`: add cron `/api/cron/abandoned-cart` every 15 min (route already fail-closed on `CRON_SECRET`; Vercel cron sends `Authorization: Bearer $CRON_SECRET` — verify env set, never print it). Also move owner `processDueCampaigns` + trial reminders into the same scheduled sweep so scheduling is real, not lazy.
2. Checkout opt-in → upsert `Subscriber{storeId,email,status:'subscribed'}` when `marketingOptIn` true (and never downgrade an existing unsubscribed row without explicit re-opt-in); keep order-note record.
3. Wire dead templates: order status PATCH → `order_shipped/delivered/cancelled` via `sendStoreTemplate` (only on actual transition); subscribe → `newsletter_welcome`; customer account creation → `welcome`; back-in-stock → use its template; staff invite → its template. Add `order_refunded` template + trigger.
4. Store campaign compliance: append footer with store name + signed unsubscribe link (`/s/[slug]/unsubscribe?t=HMAC(storeId,email)`, GET confirm page + POST), `List-Unsubscribe` header in `sendMail` (add optional headers param), per-recipient try/catch with sent/failed counts, refuse (don't truncate) when recipients > cap with plain message. Same signed link in owner campaigns (replace "reply to unsubscribe").
5. Double opt-in: `Subscriber.status` gains `pending`; subscribe creates pending + sends confirm mail with signed token; confirm route flips to subscribed + sends welcome. Dashboard manual-add and checkout opt-in (explicit checkbox) may stay single-step but record source. Existing rows grandfathered as subscribed.
6. Verify real delivery end-to-end (received mail in a real inbox) before any "email works" claim; surface SMTP-not-configured state in seller newsletter page like owner page does.

**Phase 1 — seller campaign parity + automation engine (P1)**
7. Schema (one migration): extend `Subscriber` (+`phone,source,consentAt,tags,unsubscribedAt`), add `Campaign` (storeId, subject, preheader, body/blocks JSON, audience JSON, status, scheduledAt, counts), `MessageLog` (storeId, campaignId/automationId, channel, to, status, sentAt, openedAt, clickedAt, bouncedAt, orderId), `Automation` (storeId, templateKey, enabled, config JSON), `AutomationJob` (automationId, subjectKey, runAt, step, status, payload JSON, unique dedupe key). Reuse owner campaign UI components for sellers; retire the plain-blast form.
8. Sending queue: single cron `/api/cron/marketing` (5 min) drains due `AutomationJob`s + scheduled campaigns in batches with retry/backoff; all sends go through `sendMail`/SMS provider with `MessageLog` row first (idempotent). Caps stay as anti-spam safety, same all plans.
9. Prebuilt automations (config, not code, per store; enable/disable + delay + template edit): welcome series (0h discount, 48h brand, 7d reminder, exit on order), abandoned checkout series (1h/24h/72h, exit on recovery — extends existing capture), post-purchase thank-you (24h) + review request (7d after delivered), win-back (60/90d no order), back-in-stock (existing, moved onto engine). Unique coupon per recipient optional per flow (generate `Discount` code, single-use, expiry).
10. Segments v1: saved segment = rule JSON over orders/customers/subscribers (orders count, total spent, last order days, country/city, tag, purchased product/collection, subscribed channel); preset segments = existing new/repeat/VIP/at-risk/no-orders; usable as campaign audience + win-back/VIP flow trigger (daily segment-entry sweep).
11. Analytics v1: tracking pixel + click-redirect route writing `MessageLog.openedAt/clickedAt`; campaign/flow report = sent/delivered/bounced/open/click/unsubscribe + orders/revenue via UTM + 7-day last-click attribution on `Order` (store `utm` JSON at checkout). Show reach/orders/conversion/sales per automation like Shopify.
12. Capture v1: popup form (delay/exit-intent/scroll, frequency cap, email+phone, discount offer) reusing announcement-popup spec `enhancements2/020.md` + subscribe endpoint; form builder limited to popup + inline + footer.
13. Sender identity: Settings → Marketing: from-name, reply-to, custom sending domain with SPF/DKIM/DMARC records shown + verify check (DNS lookup); until verified, send from platform domain with store name + reply-to = seller. Bounce/complaint webhook (provider) → suppression (`Subscriber.status='bounced'/'complained'`, never mailed again).

**Phase 2 — SMS/WhatsApp (P1/P2, seller's own provider account, free feature)**
14. Implement specs `enhancements2/044.md`+`095.md` but with per-store provider connect (Twilio/local PK gateway/WhatsApp Business API keys stored encrypted server-side, test-send button) instead of platform env keys — Storvia never pays per-message, no plan gate. `SmsSubscriber` merged into extended `Subscriber` (phone+channel consent) rather than separate table.
15. SMS: opt-in at checkout/popup, STOP handling via provider webhook, campaigns to segments, automations: abandoned checkout, COD confirmation link (signed, jan spec), order shipped/delivered. Character counter, quiet hours, per-day safety cap.
16. WhatsApp: template-message sends for COD confirmation/shipping/abandoned (approved templates only), broadcast to opted-in segment; keep existing click-to-chat button.

**Phase 3 — depth (P2/P3)**: browse/cart abandonment (first-party event table + identity stitching on subscribe/checkout), price-drop/wishlist email, birthday (collect DOB optionally at signup), referral emails (spec 088), A/B tests, product blocks in composer, Flow-style custom trigger→condition→action builder on top of Phase-1 engine, web push, two-way SMS/WhatsApp inbox, RFM/CLV segments.

**Explicitly not doing**: plan-gating any of the above; demo store; storing provider secrets in client/settings JSON plaintext; marketing mail without unsubscribe; claiming delivery without a received-mail test.

### Implemented 2026-12-24 (marketing round) — updates rows above

Shipped in code (no schema migration; `Subscriber.status` string + `Store.settings.marketing` + `EmailLog` dedupe keys), all plans, needs `CRON_SECRET` + real-mail delivery test before claiming live:

- **Double opt-in (#4, finding 5)**: store + platform subscribe → `pending` + confirm mail only (signed 48h token, POST confirm so scanners can't prefetch-confirm); welcome + owner alert fire only after confirm. Capture forms say "Check your email to confirm". Checkout marketing opt-in now writes a confirmed `Subscriber` (finding 2); dashboard manual-add stays single-step (seller-asserted) and clears unsubscribe suppression.
- **Unsubscribe/suppression (#6/#7)**: signed per-recipient footer link + `List-Unsubscribe`/`List-Unsubscribe-Post` one-click headers on store campaigns, owner campaigns, owner quick-send/announcement, abandoned + flow mail (mailer/store-mail headers support). Platform unsubscribe creates a suppression row honoured by **all** owner audiences. Store suppression table (notifications round) honoured in campaigns/flows/abandoned; confirmed re-opt-in clears unsubscribe suppression only, never bounce/complaint.
- **Segments (#12/#51 partial)**: preset segments all/new/repeat/VIP/no-orders/at-risk/recent-buyers, one definition (`lib/marketing-core.ts`, paid = not cancelled/refunded/returned), counts in Newsletter page, campaign audience = confirmed subscribers ∩ segment. Saved rule-builder segments still missing.
- **Campaign caps/compliance (#10/#13 partial, finding 4)**: store campaign refuses over 1,000 recipients (no silent truncation) and over 3/day (DB activity-log count), per-recipient try/catch with sent/failed/suppressed counts, preheader + CTA button, test-send to seller (5/day). Owner campaigns: 5,000 cap (existing) + 3/day cap. Store draft/schedule still missing (owner has it).
- **Abandoned recovery (#28, finding 1)**: `/api/cron/marketing` (GET+POST, fail-closed `CRON_SECRET`) in `vercel.json` daily 07:00 UTC (Hobby-safe; external scheduler may POST every 15 min), also drains due owner campaigns (no longer lazy-only) and `/api/cron/abandoned-cart` gained GET. Series 1h → +24h → +72h, exit on recovery, suppression + frequency cap, abandoned app default-on for new stores.
- **Automations/flow basics (#27/#32/#40/#42 partial)**: Newsletter-page panel — welcome (on confirm), abandoned series, win-back (default off, 60d, ≤1/90d/person), post-purchase thank-you (default off, 24h, once/order); editable subject/body/delay for win-back/thank-you, Run-now sweep, idempotent `EmailLog` dedupe, ≤1 marketing email/person/20h across flows+campaigns. Still missing: welcome series/discount, review request, browse abandonment, SMS/WhatsApp, open/click analytics, unique coupons, custom Flow builder.
# 14 — Analytics, Reports & Dashboards parity (Shopify + WooCommerce vs Storvia)

> **Implemented 2026-12-24 (analytics/reports/export round):** one counted-order definition (`lib/analytics-insights.ts`: not cancelled/refunded/returned/refused) now shared by store analytics, sales reports and funnel; booked→confirmed→collected + COD-vs-prepaid split card/report; refusal rate (returned ÷ delivered+returned, by city/payment/product, `refusals` CSV); custom from/to period + compare previous/last-year/none with deltas on KPIs, repeat/cancel/refusal/COD-share; top products with share/variant/returns/vs-compare + sort by revenue/units; funnel previous-period deltas, per-product view→cart→buy join (add_to_cart now carries productId), landing/top pages, funnel CSV; full export `?format=zip` (CSV per resource incl. variants/order-items/reviews + store.json + manifest.json with cap/truncation reporting, gift-card codes/secrets excluded). Still open in this section: attribution (C1/C2/C4), cohorts/owner/home money alignment, remittedAt, report library/custom/scheduled, profit/COGS.

Date: 2026-12-24. Area owner: parity24/14. Audit only — no code edited.
Rules applied throughout: **every feature free on all plans; free period = 1 month, then seller must buy a plan** (no analytics/report/export gates by plan — only the trial/paid state and abuse rate-limits, identical for all plans); **no demo store / no seeded demo numbers** (every figure from real DB rows or real first-party events, honest empty states); minimal-text UI, settings in Settings, everything server-enforced.

## Verdict in one paragraph

Storvia's seller analytics are much deeper than a typical MVP: a KPI dashboard with previous-period deltas, revenue-over-time chart, top products/customers, status/payment/city/discount/weekday/hour breakdowns, a real first-party 5-step funnel, monthly customer cohorts with LTV, five formula-safe CSV sales reports, full JSON data export, an inventory stock page, GA4/Meta/TikTok/GTM pixels, plus owner platform analytics/revenue/cohorts. That already covers the WooCommerce core (Overview/Revenue/Orders/Products/Coupons/Customers/Stock) and the Shopify Sales/Customers basics. Three structural gaps block parity: **(1) no traffic attribution at all** — the funnel tracker records no referrer, UTM, device, landing page or geography, so Shopify Acquisition/Behavior/Marketing and WooCommerce order-attribution reports are impossible and jan's "traffic source" spec is unshipped; **(2) money definitions disagree between screens** — `store-analytics.ts` excludes cancelled+refunded+returned, while sales-report, funnel, cohorts, owner analytics and the seller home exclude only cancelled, and pending (unconfirmed COD) orders count as "revenue" everywhere, with no gross→net finance waterfall; **(3) no report platform** — no custom/saved reports, no dashboard customisation, no scheduled email, no Live View, no profit/COGS, no collection/variant/tax-rate/gift-card-liability reports. Fix (2) first (trust), then (1) (one attribution capture feeds ~15 reports), then the missing report rows are mostly small aggregations over data already stored.

## Sources (web research, Dec 2026)

- Shopify Analytics structure: customisable overview dashboard (metric cards, any date range + comparison, ~1-min freshness), Reports library in 11–13 categories (Acquisition, Behavior, Customers, Finance/Finances, Fraud, Inventory, Marketing, Orders, Performance, Profit Margin, Retail Sales, Sales, Store), Live View real-time map; core on every plan — https://www.shopify.com/blog/analyzing-shopify-reports , https://seam.bananaforscale.biz/learn/shopify-analytics , https://www.sledge-app.com/blog/shopify-reports/ , https://meerkads.com/blog/shopify-reports-explained
- Shopify report catalogue detail: sales over time/by product/variant/vendor/discount/referrer/billing location/channel/customer + AOV; sessions/visitors over time, by referrer/location/device; conversion funnel, landing pages, search queries (incl. no-result); new vs returning, cohort, RFM, predicted spend tier; inventory snapshot/value, sell-through, ABC, days remaining, adjustment logs; finance summary (gross, discounts, returns, net, shipping, tax, total), payments by gateway, gift cards, tips, payouts; gross profit by product; fraud risk; returns with reasons; fulfilment speed — https://www.reportpundit.com/post/shopify-reports-guide , https://roasaurus.com/guides/shopify-analytics , https://dataexport.io/blog/shopify-reports
- Shopify custom reporting: New exploration + ShopifyQL on all plans (since Jun 2025), metrics/dimensions/filters/visualisation, save custom reports, export CSV/XML/JSONL/Parquet, scheduled delivery only via Flow/app; Spring '26 Insights, Annotations, metric targets — https://mipler.com/blog/shopify-reports/ , https://www.mtrix.io/guides/does-shopify-have-analytics , https://polaranalytics.com/post/shopify-reports-explained-sales-inventory-and-pos-data-in-one-place
- WooCommerce Analytics: customisable Overview (Performance tiles, Charts, Leaderboards: top products/categories/coupons/customers) + Revenue, Orders, Products, Variations, Categories, Coupons, Customers, Downloads, Stock, Taxes (+ order attribution); date range, comparison, filters/segments, CSV download per report; definitions gross/coupons/returns/net/tax/shipping/total; excluded-statuses + import settings — https://woocommerce.com/documentation/woocommerce/data-reporting/ , https://saqibcode.com/woocommerce-analytics-guide/ , https://ask-luca.com/blogs/woocommerce-analytics , https://manteiq.com/integrations/woocommerce-statistics
- WooCommerce order attribution (8.5+): last-click source type (utm/organic/referral/typein/admin), utm_source/medium/campaign/content/term, device type, session pages, Origin column + per-order box; core Analytics has no attribution totals (free extension adds Orders by Channel/Source/Campaign/Device) — https://askshelf.in/guides/woocommerce-order-attribution/ , https://askshelf.in/guides/woocommerce-utm-tracking/ , http://virling.com/blog/woocommerce-utm-tracking
- Jan spec audited: `~/workspace/side-chats/1da6e9fb-7bef-4758-a43b-fc42d71e507b/shared/analytics-export.md` (batch 20: dashboard incl. traffic source, COD vs prepaid, refusal rate; funnel + abandoned recovery; reports incl. by collection, taxes, shipping vs courier cost, discounts, gift-card liability, COD remittance; async zip export expiring 24h). Also `STORVIA-COMBINED-BATCH.md` in same folder. Where jan spec exists but code does not, status = **spec-only**.

## Current Storvia surfaces (evidence)

| Surface | Route / files | What it really does |
|---|---|---|
| Seller home / Overview | `app/dashboard/[storeSlug]/page.tsx` | All-time revenue (excl. cancelled only), orders/products/customers/subscribers counts, pending-order banner, 7-day sales bars, top-5 products by units, recent 8 orders. DB aggregates, no date picker, no deltas. |
| Seller Analytics | `app/dashboard/[storeSlug]/analytics/page.tsx` → `components/store-analytics.tsx` (152 lines), `lib/store-analytics.ts` (120), API `app/api/dashboard/[slug]/analytics/route.ts` | Range 7/30/90/all + previous-period % deltas; KPIs revenue/orders/AOV/units/buying customers/repeat rate; SVG revenue-over-time; top-10 products & customers; status counts + cancellation rate; payment/city(top 8)/discount-code(top 8) revenue bars; weekday + busiest hours; store-health card (products, low stock ≤5, new customers, subscribers, review avg/count, abandoned value, recovered carts); orders CSV export (owner/admin, audit-logged). |
| Funnel | `app/dashboard/[storeSlug]/analytics/funnel/page.tsx`, `lib/analytics-funnel.ts` (142), tracker `components/funnel-tracker.tsx` mounted in `app/s/[storeSlug]/layout.tsx:34`, ingest `app/api/s/[slug]/funnel/route.ts` | Real first-party events page_view→product_view→add_to_cart→checkout_start→purchase, anonymous per-tab session id, stored as `ActivityLog` rows `funnel.<step>` (no dedicated table), 7/30/90 days, sessions + % of first/previous + drop-off, daily visits/purchases, top-8 viewed products, overall conversion, revenue/AOV cross-check from orders. Rate-limited 120/min/IP+store, no PII. Cap 20,000 events then `truncated` flag. |
| Cohorts | `app/dashboard/[storeSlug]/analytics/cohorts/page.tsx`, `components/analytics-cohorts.tsx`, `lib/analytics-cohorts.ts` (119), APIs `.../analytics/cohorts/route.ts` + owner equivalent | Monthly customer cohorts by first non-cancelled order: retention %, orders, revenue, cumulative LTV per offset, pooled M0/M1/M2/M3/M6/M12, repeat rate, CSV. Owner variant: seller signup cohorts (activity = store created or order received). 6/12/18/24 months. |
| Sales reports CSV | `lib/sales-report.ts` (124), API `app/api/dashboard/[slug]/sales-report/route.ts`, buttons in `store-analytics.tsx` | 5 report types summary/daily/products(by title+variant)/customers/orders; `?range=7\|30\|90\|all` or explicit `?from&to` (API only, no UI date inputs); formula-injection-safe `csvCell` (`lib/sanitize.ts`), UTF-8 BOM, owner/admin only, audit-logged. Revenue excludes **cancelled only** (see inconsistency P0). |
| Full export | `app/api/dashboard/[slug]/export-all/route.ts`; per-resource CSV in `app/api/dashboard/[slug]/[resource]/route.ts:49-60` | Synchronous JSON of products/collections/orders/customers/discounts/pages/posts/subscribers + store settings/theme, secrets stripped, owner/admin, audit-logged, works when paused. Products/orders/customers CSV (10k cap). Not a zip, not async, no expiring link (jan spec). |
| Inventory / stock | `app/dashboard/[storeSlug]/inventory/page.tsx`, `lib/inventory.ts` | Every SKU/variant, out/low(≤5)/in filters + search, inventory value at selling price, inline restock. No sell-through/ABC/history. |
| Pixels / external analytics | `components/pixels.tsx`, `lib/pixel-ids.ts`, `lib/meta-pixel.ts`, `lib/tiktok-pixel.ts`, settings form | Seller-pasted Meta, TikTok, GA4 (`G-…`), GTM IDs validated, commerce events + page_view fired; docs warn GA4-in-GTM double-count. No data is read back into Storvia. |
| Owner analytics | `app/owner/page.tsx` + `lib/owner-kpis.ts`; `app/owner/analytics/page.tsx` + `lib/owner-analytics.ts` (136); `app/owner/revenue/` + `lib/owner-revenue.ts`/`owner-revenue-data.ts`; `app/owner/analytics/cohorts/` | Platform KPIs (users/stores/products, revenue today/30d vs prev, MRR estimate from plan prices, plan mix, top stores, recent stores/orders), period analytics 7/30/90/365 with deltas + daily series + status/payment/plan/store-status slices + top stores/products + CSV, GMV revenue report daily/monthly/by store/payment/status, seller cohorts. Owner-only. |
| Nav | `components/seller-sidebar.tsx:23-25`, `components/owner-sidebar.tsx:48` | Seller: Analytics / Funnel / Cohorts. Owner: Analytics (+ Revenue page). No Reports library page. |

Schema facts that bound everything (`prisma/schema.prisma`): `Order` (150) has subtotal/discount/shipping/tax/total, discountCode, giftCardCode, paymentMethod, paymentStatus, currency, marketCountry, city — but **no attribution/UTM/referrer/device fields, no refund amount/line items, no cost**; `Product`/`Variant` (102/127) have price/stock/sku, **no cost-per-item**; `GiftCard` (206) balance/initial; `AbandonedCart` (298); **no analytics/event/session/report tables** (funnel piggybacks `ActivityLog` 284). Money is `Float`. No store timezone field anywhere in analytics code — day boundaries use server-local time (`dayKey` in `store-analytics.ts`, `setHours(0,0,0,0)`), so a PK seller's "today" depends on the Vercel region.

Status key: **integrated** = usable end-to-end today · **partial** = exists but materially incomplete/inconsistent · **missing** = no code, no spec · **spec-only** = jan spec exists, not shipped.
Priority: **P0** blocks trust/selling/migration · **P1** expected parity, sellers ask first · **P2** completeness · **P3** niche/Plus-tier, do last (still free for all plans when built).

## Exhaustive feature table

### A. Dashboards & overview

| # | Feature (S=Shopify, W=Woo) | Status | Evidence in Storvia | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| A1 | Overview dashboard, headline KPIs (S/W) | integrated | Seller home + Analytics KPIs (above) | — | Keep; unify definitions (B1) and add sessions/conversion cards once C1 lands. |
| A2 | Customisable dashboard: add/remove/reorder/resize cards, saved per user (S/W Overview sections) | missing | Fixed JSX in `store-analytics.tsx`, home `page.tsx`; no layout state | P2 | `Store.settings.dashboardCards` JSON array of card keys (or per-user row later); "Customise" toggle with up/down + show/hide, server-saved; render cards from registry. No drag library needed. |
| A3 | Leaderboards: top products/categories/coupons/customers (W; S cards) | partial | Top products/customers + discount codes exist; no categories leaderboard | P1 | Add top-collections card from D5 aggregation; same `Bars` component. |
| A4 | Date ranges: today/yesterday/7/30/90/MTD/QTD/YTD/all + custom from–to (S/W) | **integrated** (custom from/to UI+API; presets 7/30/90/all) | Analytics 7/30/90/all only (`RANGES` `store-analytics.ts`); custom from/to exists only in sales-report API (`parsePeriod`), no UI | P1 | Extend `RangeKey` + `parsePeriod` shared by analytics/funnel/reports; two `<input type=date>` in analytics header; presets as links. |
| A5 | Comparison period: previous period, previous year, custom compare (S/W) | **integrated** (prev/year/none, deltas incl. repeat/cancel/refusal/COD-share) | Previous equal-length period deltas for 5 KPIs only; no YoY/custom; repeat rate has no delta | P2 | `compare=prev\|year\|none` param in `computeAnalytics`; delta on every KPI incl. repeat/cancel rate. |
| A6 | Live View: visitors/orders right now, real-time map/list (S) | missing | No realtime surface; funnel events exist but only aggregated by day | P2 | `/analytics/live`: sessions active last 30 min + orders today + last 20 funnel events from `ActivityLog`, 30s poll; skip world map (no geo data), list top pages/products. Honest "active in last 30 min". |
| A7 | Fulfilment/operations cards: orders to fulfil, pending, low stock (S dashboard, W Home) | partial | Pending banner on home; low-stock in store-health; no unfulfilled/overdue card | P2 | Add cards: pending, confirmed-not-shipped, low/out stock counts linking to filtered lists. Pure counts. |
| A8 | Insights / anomaly notes ("sales up 40% driven by X"), annotations, metric targets (S Spring '26) | missing | One hardcoded peak-hour sentence in `store-analytics.tsx` | P3 | Rule-based notes only (top mover product/city vs prev period, zero-sales day streak); annotation = dated note stored in settings, drawn on chart. No AI dependency. |
| A9 | Mobile app / home-screen widgets (S/W apps) | missing | Responsive web only | P3 | PWA manifest + install prompt for dashboard; skip native apps. |
| A10 | Staff permission: analytics-only access, hide revenue from staff (S analytics permission, W report roles) | partial | Any store member can view analytics/funnel/cohorts; only CSV export + export-all are owner/admin (`isOwnerAdmin` checks in APIs) | P1 | Role check on analytics pages/APIs: staff see orders/products, revenue cards hidden unless role owner/admin or explicit `canViewAnalytics` staff flag. Server-enforced. |

### B. Money definitions & finance (trust layer)

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| B1 | One revenue definition everywhere (S total/net sales, W net sales) | **partial** (analytics+sales-report+funnel aligned via `lib/analytics-insights.ts`; cohorts/owner/home still to align) | **Inconsistent:** `store-analytics.ts:20` excludes cancelled/refunded/returned; `sales-report.ts:18`, `analytics-funnel.ts:72`, `analytics-cohorts.ts:85,97`, `owner-analytics.ts:45`, `owner-kpis.ts:5`, seller home exclude cancelled only. Same store, different "revenue" per screen | P0 | Single `lib/money-defs.ts`: `isCountedOrder(status)`, `grossSales/netSales/totalSales(order)`; replace every local `live`/`notCancelled`; unit tests reconciling analytics = sales-report = home = owner for a fixture set. |
| B2 | Pending/unpaid excluded or separated (W excludes pending/failed; COD reality) | **integrated** (booked/confirmed/collected + COD split card & `payments` report) | Pending COD orders count in revenue/AOV/top products everywhere; `paymentStatus` never read by analytics | P0 | Show two lines: "Booked sales" (all non-cancelled) and "Confirmed/collected" (confirmed+delivered or paymentStatus paid); default headline = booked but labelled honestly, COD vs prepaid split (jan spec) beside it. Never silently mix. |
| B3 | Finance summary waterfall: gross − discounts − returns = net + shipping + tax = total (S Finance, W Revenue) | partial | Summary CSV has subtotal/discounts/shipping/tax/revenue lines (`sales-report.ts`) but no gross/returns/net labels and no on-screen finance view | P1 | Finance card + report type `finance` using B1 defs; returns line from B4. Reconcile: lines sum to total, test it. |
| B4 | Returns/refunds report: amount, count, rate, by product, reasons (S Orders, W Revenue returns) | missing | Refund route exists (`app/api/dashboard/[slug]/orders/[id]/refund/route.ts`) but no refund amount/reason fields on Order, no report | P1 | `Order.refundAmount Float @default(0)`, `refundReason String`, `refundedAt`; refund flow writes them; report type `returns` + rate KPI. Depends on orders-area refund model — coordinate, don't fork. |
| B5 | Taxes collected by rate/region (S Finances, W Taxes) | partial | Single `Order.tax` total; summary shows tax collected total only | P2 | Report `taxes`: group by marketCountry/city + effective rate bucket; per-rate split needs tax-line snapshot at checkout (coordinate with taxes area) — until then label "by destination". |
| B6 | Shipping collected vs courier cost / shipping profit (jan spec; S shipping report) | spec-only | `Order.shipping` collected shown; no courier-cost field anywhere | P1 | `Order.shippingCost Float?` set at fulfilment/courier booking; finance line collected − cost. Manual entry first, courier integration later. |
| B7 | Payments by gateway/method + payout reconciliation (S Finances) | partial | By paymentMethod revenue bars + summary breakdown; no gateway fees, payouts, settlement status | P2 | Keep method split; add `Payment` (schema 378) aggregation by provider/status in finance report when billing area exposes fees. No invented payout data. |
| B8 | Gift-card sales, redemptions, outstanding liability (S Finances; jan spec) | spec-only | `GiftCard.balance/initial` + `Order.giftCardCode` exist; analytics never reads them | P1 | Finance lines: issued (sum initial), redeemed (initial−balance), liability (sum active balance); report type `giftcards`. Pure aggregation, no schema change. |
| B9 | COD remittance pending / refusal rate (jan spec; PK-specific, beyond S/W) | **partial** (refusal rate/by-city/by-payment/report shipped; remittance needs `remittedAt`) | No remittance/refusal fields; cancelled rate is the only proxy | P1 | Derive from order status flow: delivered-COD not yet remitted (needs `remittedAt` on Order, coordinate orders area); refusal = returned/refused ÷ shipped. Show in finance card. |
| B10 | Profit margin: cost per item, gross profit by product/order (S Profit, W via extensions) | missing | No cost field on Product/Variant/OrderItem (grep cost/margin/profit = ∅) | P1 | `Product.cost Float?`, `Variant.cost Float?`, snapshot `OrderItem.cost` at checkout; profit report = revenue − Σ cost×qty (label "before shipping/ads"); missing cost = "—", never 0-profit lie. |
| B11 | Multi-currency reporting: sales by currency/market, converted totals (S Markets, W multi-currency ext) | partial | `Order.currency` + `marketCountry` stored; analytics sums all totals into one number in store currency — mixed-currency stores get wrong totals | P1 | Group finance/sales by currency; headline per-currency lines; conversion only with a stored rate snapshot on order (coordinate markets area), else no blended total. |
| B12 | Store timezone for day boundaries (S/W store timezone) | missing | Server-local `dayKey`/`setHours`; no timezone field | P1 | `Store.settings.timezone` (default `Asia/Karachi`), Settings picker; all bucketing via `Intl.DateTimeFormat` with that zone in `money-defs`/analytics libs. |
| B13 | Excluded-statuses setting (W Analytics settings) | missing | Hardcoded per file (and inconsistent, B1) | P3 | Skip user setting; B1 fixed definition + B2 booked/confirmed split covers the need with less confusion. |

### C. Acquisition, behaviour & attribution

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| C1 | Traffic source / referrer report (S Acquisition, jan spec) | spec-only | Funnel tracker sends only step/session/path/productId (`funnel-tracker.tsx`); no referrer captured anywhere | P0 | Tracker sends `document.referrer` host + landing path on first page_view; store in funnel event detail; "Sessions by source" card (direct/google/facebook/instagram/whatsapp/other). First-party only. |
| C2 | UTM capture + orders by source/medium/campaign (W order attribution, S Marketing) | missing | No utm fields on Order; grep utm = ∅ in lib/app | P0 | Tracker parses `utm_*` on landing → sessionStorage; checkout posts them; `Order.utmSource/utmMedium/utmCampaign/utmContent` columns; report `attribution` + analytics card; Origin column on orders list. Last-touch, labelled as such. |
| C3 | Sessions & visitors over time, unique visitors (S Acquisition) | partial | Funnel counts sessions per step/day (per-tab id, so "sessions" ≈ tabs); no visitors-over-time report, no returning-visitor id | P1 | Persist first-party visitor id (localStorage, anonymous) alongside session id; sessions/visitors daily series on funnel page. Consent note one line (jan spec). |
| C4 | Sessions/conversion by device, browser (S Behavior, W attribution device) | missing | No UA/device capture | P1 | Derive device class (mobile/tablet/desktop) client-side from UA + width, send with first event + on order; breakdown cards. Store class only, not raw UA. |
| C5 | Sessions/sales by location country/region/city (S Acquisition) | partial | Sales by order city (top 8) exists; visitor geography none | P2 | Visitor geo needs IP lookup (privacy/cost) — do sales-by-city full report first (D8); visitor country only if a free header (e.g. Vercel geo) is available, country-level only. |
| C6 | Landing page / exit page / top pages report (S Behavior) | **integrated** (landing + top pages on funnel page/CSV) | `path` stored in funnel detail but never aggregated; top viewed products only | P1 | Aggregate page_view paths: top landing (first path per session), top pages; funnel page table. No schema change. |
| C7 | Conversion funnel breakdown + rate over time (S Behavior) | integrated | 5-step funnel with drop-off, daily visits/purchases, overall % | — | Add conversion % trend line + by-device/source split once C1/C4 land. |
| C8 | Storefront search terms + no-result searches (S Behavior) | missing | `lib/search.ts` searches, nothing logged | P2 | Log `funnel.search` event {q, results} via existing ingest; report top terms + zero-result terms. Cap query length, no PII. |
| C9 | Product views → add-to-cart → purchase per product; view-to-buy rate (S Behavior/product) | **integrated** (product funnel views/cart-sessions/units/orders/revenue/view-to-buy) | Top viewed (views only) + top products (sales only), never joined | P1 | Join viewed counts with units/orders per productId in funnel lib; table with conversion %. Needs productId on add_to_cart/purchase events — tracker extension. |
| C10 | Abandoned checkout/cart report + recovery rate (S Orders, jan spec) | partial | Abandoned count/value + recovered count in store-health; recovery emails exist (`lib/abandoned-cart.ts`); no rate/trend/list in analytics | P1 | Analytics card: abandonment rate (abandoned ÷ checkout starts from funnel), recovered %, value recovered; link to abandoned list. |
| C11 | Marketing attribution: sales by channel/campaign, ROAS with ad spend (S Marketing) | missing | Pixels fire out; no spend import, no channel sales | P2 | Channel sales from C2 (free); ROAS only with manual spend entry per campaign (Settings) — no ad-platform OAuth in minimal scope. Label last-touch. |
| C12 | Email/WhatsApp campaign performance: sent/delivered/open/click, attributed orders (S Marketing/Email) | partial | Newsletter campaigns track recipients/sent/failed (`lib/newsletter-campaigns.ts`); no opens/clicks; WhatsApp sends unreported | P2 | UTM-tag campaign links (C2 gives attributed orders free); open/click tracking pixel+redirect only if email area builds it — do not fake opens. |
| C13 | Bot/internal-traffic filtering, consent mode (S/W) | partial | Rate limit on ingest; seller's own visits count; no consent gate | P2 | Exclude dashboard-logged-in owner's sessions (flag in tracker when owner cookie present — server sets a non-sensitive marker); respect a simple consent setting in Settings before visitor-id persistence. |

### D. Sales & orders reports

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| D1 | Total sales over time (day/week/month grain) (S/W) | partial | Daily series chart + daily CSV; grain auto-steps for all-time; no week/month toggle | P2 | `grain=day\|week\|month` in `computeAnalytics` series + chart toggle. |
| D2 | Sales by product (units, orders, revenue, share) (S/W Products) | integrated | Top-10 card + products CSV (all products, share %) | — | Add on-screen full table page (report view, F2) so CSV isn't the only full list. |
| D3 | Sales by variant (S, W Variations) | partial | Products CSV splits title+variant; analytics card title-only | P2 | Variant rows in D2 table (data already in OrderItem.variant). |
| D4 | Sales by discount/coupon: uses, discount given, revenue (S, W Coupons) | partial | Discount-code revenue bars top-8 + total discounts; no per-code discount amount/uses on screen | P1 | Report `coupons`: code, orders, discount given, revenue, AOV with vs without. Aggregation over existing fields. |
| D5 | Sales by collection/category (W Categories, jan spec) | spec-only | No collection aggregation; OrderItem has productId, Product has collectionId — join possible | P1 | Report `collections` via productId→collection (note: reflects current collection, label it); snapshot collection on OrderItem later if products area adds fields. |
| D6 | Sales by vendor/type/tag/channel (S) | missing | No vendor/type/tag fields on Product (see parity 01) | P3 | Blocked on product-model area; when tags/vendor land, add group-by rows to D2 report. Do not build fields here. |
| D7 | Orders over time, AOV over time, items per order (S Orders, W Orders) | partial | Orders/AOV totals + deltas; series carries orders/day but chart plots revenue only; items-per-order not shown | P2 | Chart metric toggle revenue/orders/AOV; KPI items-per-order. |
| D8 | Sales by billing/shipping location (S, W Customers country) | partial | Top-8 cities card; summary CSV by city | P2 | Full `locations` report: city (+ marketCountry), orders, revenue, AOV, cancel rate per city (COD refusal geography). |
| D9 | Orders by status / fulfilment time / delivery time (S Orders) | partial | Status counts + cancellation rate; no time-to-confirm/ship/deliver (no status timestamps) | P2 | Needs order status-history timestamps (coordinate orders area); then median hours pending→confirmed→delivered card. |
| D10 | Top returned products with reasons (S) | missing | See B4 — no return data model | P2 | Falls out of B4 fields + product join. |
| D11 | Fraud/risk report (S Fraud) | missing | No risk scoring anywhere | P3 | COD-first minimal: repeat-refusal phone/email flag on orders + report of flagged orders. Full scoring out of scope. |
| D12 | Retail/POS sales by location/staff (S Retail) | missing | No POS in Storvia | P3 | Out of scope until POS exists; do not stub. |
| D13 | Downloads report (W) | missing | No digital-download tracking surface in analytics | P3 | Only if digital-products area ships downloads; then count per product/order. |
| D14 | Weekday/hour heatmap (beyond S/W core) | integrated | Weekday bars + busiest hours + peak note | — | Keep; use store timezone (B12). |

### E. Customers & inventory reports

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| E1 | New vs returning customers over time; repeat rate (S Customers) | partial | Repeat rate + repeat count for range; new-customers count in health card; no time series, no new/returning split of revenue | P1 | In `computeAnalytics`: classify buyer by first-ever order date; daily/monthly new vs returning orders+revenue card. |
| E2 | Customer cohort retention + LTV (S Customers) | integrated | Cohorts page + CSV, pooled retention, cumulative LTV | — | Fix definition to B1; add cohort revenue share. |
| E3 | Top customers / customer list report: orders, spent, AOV, first/last, city (W Customers, S) | integrated | Top-10 card + customers CSV + customer detail page KPIs | — | Add RFM-lite segments (E5) on same data. |
| E4 | Customers by location (S) | partial | City only via orders (D8) | P2 | Covered by D8 report. |
| E5 | RFM analysis / predicted spend tier (S Customers) | missing | No segmentation | P2 | Deterministic RFM quintiles from order history (no ML): segment counts + list export. Skip "predicted" claims. |
| E6 | One-time vs returning customer lists (S) | partial | Derivable from customers CSV; no UI filter | P2 | Filter chips on customers page: one-time / repeat / lapsed 90d. |
| E7 | Inventory remaining per product/variant, stock status report (S Inventory, W Stock) | integrated | Inventory page: all SKUs, out/low/in, value, search/filter, restock | — | Add CSV export of stock report (F1) + days-of-cover (E8). |
| E8 | Sell-through rate, days of inventory remaining, ABC analysis (S Inventory) | partial (engine+tests Dec 25, not mounted — see addendum) | Stock + sales exist, never joined | P1 | Join 30d units sold with stock: sell-through %, days cover = stock ÷ daily rate, ABC by revenue share; inventory page columns + low-cover alert list. |
| E9 | Month-end inventory snapshot + value history, adjustment log (S Inventory) | missing | Current value at selling price only; no history/log | P2 | Daily snapshot cron row (units, value at price, value at cost once B10) + adjustment log written by restock/correction actions. |
| E10 | Inventory value at cost (S/W) | missing | Value = price×stock (`lib/inventory.ts`) | P2 | With B10 cost: show retail value + cost value. |

### F. Report platform: custom, export, scheduling, integrations

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| F1 | CSV export per report, formula-safe (S/W) | **partial** (funnel CSV added; finance/attribution reports still missing) | 5 sales CSVs + orders/cohorts/owner CSV + products/customers/orders resource CSV; funnel, inventory, finance, attribution have no export; caps silent (10k) | P1 | Every report view gets CSV via same `csvDownloadResponse`+`csvCell`; state row cap in filename/UI when hit; audit-log each export (already pattern). |
| F2 | Reports library page: all reports listed, searchable, chart+table per report (S Reports, W Analytics menu) | missing | Reports = 5 CSV buttons on analytics page; no on-screen report tables beyond cards | P1 | `/dashboard/[slug]/analytics/reports` index + `/reports/[type]` rendering table+chart from same builders as CSV (one aggregation, two renderers). Minimal text, grouped Sales/Finance/Customers/Inventory/Traffic. |
| F3 | Custom report builder: pick metric/dimensions/filters, save (S exploration, W filters/segments) | missing | Fixed reports only; no filters (product/status/payment/city) on analytics | P2 | Constrained builder, not ShopifyQL: dataset (orders/products/customers) × group-by (day/product/variant/collection/city/payment/status/discount/source) × metric (revenue/orders/units/AOV) × date range; save definition JSON in settings; render via F2. Server-validated allowlists only — no raw query language. |
| F4 | ShopifyQL-style query language / AI report generation (S) | missing | — | P3 | Skip. F3 covers seller need without a query engine or AI cost. |
| F5 | Scheduled report email (daily/weekly summary to seller) (S via Flow/app, W extensions) | missing | Cron routes exist for other jobs; no report digest | P1 | Weekly (Mon) + optional daily digest: revenue/orders/AOV/top product/low stock vs prev period, via existing mailer + cron pattern; opt-in in Settings; honest SMTP failure reporting like newsletter campaigns. |
| F6 | Export formats beyond CSV: JSON/XML/Parquet, PDF/print (S) | partial | JSON only for export-all; CSV elsewhere; no print view | P3 | Print stylesheet for report pages (browser PDF); JSON for F3 reports. Skip XML/Parquet. |
| F7 | Full data export zip, async, expiring link (jan spec; S/W portability) | **integrated** sync (zip of CSVs+JSON+manifest, caps reported; async/expiring link only if size forces) | Synchronous JSON export-all, secrets stripped, paused-store OK; no zip/async/expiry; 10k caps silent | P1 | Keep sync JSON for small stores; add zip of CSVs+JSON (no new dep: store-only zip writer or existing lib check), warn at caps; async+24h link only when size forces it. Staff 403 already enforced. |
| F8 | GA4 / Meta / TikTok / GTM pixel installation + events (S/W integrations) | integrated | Validated IDs, commerce events, double-count warning | — | Add consent note + test-event status in Settings (jan spec one-liner); keep IDs seller-owned. |
| F9 | Google Search Console / SEO traffic report (W via Site Kit) | missing | No GSC integration | P3 | Link-out card only (open GSC) until OAuth justified; do not embed fake SEO data. |
| F10 | Analytics API / webhooks for report data (S/W REST) | partial | Analytics/funnel JSON APIs exist for dashboard; no documented seller API keys | P3 | Document existing JSON endpoints in developer docs; API-key access coordinated with platform/API area. |
| F11 | Data freshness / import status (W import, S ~1min) | integrated | Live DB aggregation on every load — always fresh; funnel cap flagged `truncated` | — | Keep; surface truncation + event-cap note on funnel page. Performance guard: F2 aggregations must use DB groupBy/indexes, not load-all-orders (current `getStoreAnalytics` loads range+prev orders with items into memory — fine now, watch at scale). |
| F12 | Event storage scalability & retention (platform) | partial | Funnel events in `ActivityLog` (shared with audit), 20k read cap, no retention/pruning, no index evidence for actor+action+createdAt | P1 | Dedicated `AnalyticsEvent{storeId,sessionId,visitorId,step,path,source,device,productId,value,createdAt}` + indexes; migrate funnel reads; 13-month retention prune cron. Coordinate schema with platform area. |

### G. Owner (platform) analytics — beyond S/W single-store, Storvia-specific

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| G1 | Platform KPIs: users/stores/products, GMV, orders, AOV, MRR, plan mix (owner) | integrated | `lib/owner-kpis.ts`, owner home | — | MRR is estimate from plan price×stores — label "estimated" in UI; switch to real subscription revenue when billing lands (coordinate billing area). |
| G2 | Platform period analytics + deltas + series + slices + top stores/products + CSV | integrated | `lib/owner-analytics.ts`, `/owner/analytics` | — | Apply B1 definition; add trial→paid conversion + churn once plan-state is real. |
| G3 | Owner revenue/GMV report daily/monthly/by store/payment/status | integrated | `lib/owner-revenue.ts`, `/owner/revenue` | — | Same B1/B11 currency caveat across stores. |
| G4 | Seller cohorts: signup → active/retention/revenue (owner) | integrated | `getPlatformSellerCohorts` | — | Add trial-expiry cohort view with billing area. |
| G5 | Owner funnel: signup → store created → product → first order (owner) | missing | No platform onboarding funnel | P2 | Aggregate existing timestamps (user/store/product/order firsts) — no new tracking; owner analytics card. |
| G6 | Abuse/fraud platform view: suspended stores, refusal-heavy stores, export audit (owner) | partial | Suspended counts in KPIs; exports audit-logged; no report page | P2 | Owner activity page already exists (`app/owner/activity`); add export/abuse filters there rather than new surface. |

## Counts

- Rows: 78. Integrated 13 · Partial 33 · Missing 27 · Spec-only 5 (B6 shipping-vs-courier, B8 gift-card liability, B9 COD remittance/refusal, C1 traffic source, D5 sales by collection — all jan batch-20).
- P0: B1, B2, C1, C2 (4). P1: A3, A4, A10, B3, B4, B6, B8, B9, B10, B11, B12, C3, C6, C9, C10, D4, D5, E1, E8, F1, F2, F5, F7, F12 (24). Rest P2/P3.
- Plan gating check: **none found** — analytics/funnel/cohorts/reports/export have no plan checks (only owner/admin role for exports, A10); this already matches "all features free all plans, free 1 month". Keep it: new reports must not add plan checks; trial-expired read-only behaviour (view + export still allowed, per jan batch-1 promise and current export-all) must be preserved for analytics too.

## Exact minimal implementation plan (phased, in order)

**Phase 1 — Trust the numbers (P0, no schema change except timezone setting)**
1. `lib/money-defs.ts`: counted-order predicate (exclude cancelled/refunded/returned), booked vs confirmed/collected, gross/discounts/returns/net/shipping/tax/total helpers, store-timezone day bucketing. Replace local definitions in `store-analytics.ts`, `sales-report.ts`, `analytics-funnel.ts`, `analytics-cohorts.ts`, `owner-analytics.ts`, `owner-kpis.ts`, `owner-revenue.ts`, seller home. Fix UI copy "excludes cancelled" → accurate label. Tests: fixture orders (pending/confirmed/delivered/cancelled/refunded/returned × COD/prepaid) reconcile across all surfaces.
2. Analytics header: custom from–to inputs + today/MTD presets (reuse `parsePeriod`); finance waterfall card (B3) + gift-card liability lines (B8) + COD/prepaid split (B2).
3. Staff revenue hiding (A10) server-side on analytics/funnel/cohorts pages+APIs.

**Phase 2 — Attribution capture (P0/P1, one migration)**
4. Schema: `Order.utmSource/utmMedium/utmCampaign/utmContent/deviceType` (all `String @default("")`), `AnalyticsEvent` table (F12) with indexes `(storeId,createdAt)`, `(storeId,step,createdAt)`, `(storeId,sessionId)`.
5. Tracker: referrer host, UTM, landing path, device class, visitor id; checkout forwards UTM/device to order creation. Ingest writes `AnalyticsEvent`; funnel reads switch over (dual-read `ActivityLog` for old data one release).
6. Reports/cards: sessions by source, orders/revenue by source/medium/campaign (C1/C2), device split (C4), landing/top pages (C6), search terms (C8, same event table), per-product view→buy (C9), abandonment/recovery rate (C10). Origin column on orders list.

**Phase 3 — Report library (P1)**
7. `/analytics/reports` index + `[type]` table/chart views sharing builders with CSV; new types: finance, coupons (D4), collections (D5), locations (D8), attribution, giftcards, taxes-by-destination (B5), stock (E7 export), funnel export (F1). Every type: date range, CSV, audit log, owner/admin export rule.
8. Cost fields + profit report (B10/E10); returns fields + report (B4/D10) coordinated with orders area; shipping-cost + COD remittance fields (B6/B9) coordinated with fulfilment.
9. Customer new-vs-returning series (E1), inventory sell-through/days-cover/ABC (E8), weekly digest email (F5), export zip + cap warnings (F7).

**Phase 4 — Completeness (P2/P3)**
10. Dashboard customisation (A2), Live View (A6), comparison YoY (A5), grain toggle (D1), RFM segments (E5), inventory snapshots/adjustment log (E9), constrained custom report builder (F3), owner onboarding funnel (G5), annotations/rule-based insights (A8). Explicitly skip: ShopifyQL/AI queries (F4), POS reports (D12), native apps (A9), Parquet/XML (F6).

**Acceptance tests (each phase):** report totals reconcile with orders list for same range; CSV formula-injection safe + BOM; staff gets 403 on export and no revenue in HTML/API; paused/trial-expired store can still view analytics + export; empty store shows honest zeros/empty states (no demo numbers); funnel truncation and export caps are surfaced, never silent; day boundaries follow store timezone (order at 23:30 PKT lands on PKT date regardless of server region).
# 15 — Apps, integrations, webhooks & API parity (Shopify + WooCommerce vs Storvia)

Date: 2026-12-24 · Audit only, no code edits · No demo store · No secrets recorded
**Commercial rule (applies to every row): all features free on all plans; free plan = 1-month trial, then seller must buy a plan. Never gate apps/API/webhooks/pixels by plan tier, never sell per-app subscriptions.**

## Verdict in one paragraph

Storvia has a real **first-party** app system (10 apps, install/uninstall gating, owner enable/disable/feature/install-counts), real **pixels** (Meta/TikTok/GA4/GTM with commerce events), real **internal** session-authenticated dashboard + storefront APIs, and real **inbound** signed/idempotent payment+billing webhooks. It has **no developer platform**: no API keys, no public/versioned REST or GraphQL API, no outgoing seller webhooks, no OAuth app install, no third-party app marketplace/review/billing, no extension points (checkout/admin/theme-app/POS/customer-account/Functions), no metafields/metaobjects, no Flow-style automation, no product-feed/catalog sync, and almost no named third-party integrations (Mailchimp/Klaviyo/Google Merchant/Meta catalog/Zapier/Make/n8n/ERP/CRM/accounting/shipping carriers). The two highest-value gaps already have detailed specs ready to implement: `enhancements/062.md` (outgoing order webhooks) and `enhancements/063.md` (per-store API keys) — both are **spec-only**, neither is in `prisma/schema.prisma`, `lib/`, or `app/api/`.

Status key: **integrated** = in live code path with UI/API evidence · **partial** = works but materially narrower than Shopify/Woo · **missing** = no code, no spec · **spec-only** = written spec in `enhancements/`, `enhancements2/`, `modules/` or jan shared files, not integrated. Priority: P0 = blocks any external integration / seller trust · P1 = expected parity, common seller ask · P2 = ecosystem/long-tail, do after P0/P1.

## Sources (web research, 2026-12-24)

- Shopify APIs overview (GraphQL Admin primary, REST legacy, Storefront, Customer Account, ShopifyQL, webhooks/Events, extensions, Functions): https://shopify.dev/docs/apps/build/apis
- Shopify app listing categories (sales channels, finding/selling products, orders/shipping, store design, marketing/conversion, store management): https://shopify.dev/docs/apps/launch/app-store-review/app-listing-categories
- WooCommerce REST API v3 reference (coupons, customers, orders, refunds, fulfillments, products, variations, attributes, categories, shipping classes, reports, taxes, webhooks, settings, payment gateways, shipping zones): https://developer.woocommerce.com/docs/apis/rest-api/v3/
- WooCommerce webhooks/REST reliability (topics order/product/customer/coupon created/updated/deleted/restored, `X-WC-Webhook-Signature` HMAC-SHA256, auto-disable after >5 failures, delivery logs, consumer key/secret + Read/Write/Read-Write, pagination `per_page`≤100 + `X-WP-Total`, `/batch` ≤100, Store API): https://www.edapi.io/en/blogas/woocommerce-webhooks-rest-api
- Shopify webhooks (topics, `X-Shopify-Hmac-Sha256`, 1s connect/5s response, 8 retries/4h, mandatory GDPR topics, subscription removal after repeated failure): https://bzotech.com/shopify-webhooks/ and https://www.hookdeploy.dev/webhooks/shopify
- Shopify API limits/versioning (quarterly versions supported ≥12 months, GraphQL cost bucket by plan, bulk operations): https://ecosire.com/blog/shopify-api-integration-guide
- WooCommerce integrations landscape (Google for WooCommerce/Merchant Center, Meta catalog+pixel+WhatsApp, Mailchimp/Klaviyo/MailPoet, Zapier/Make, Xero/QuickBooks, carriers): https://boompow.ninja/woocommerce-integration-guide/

## A. Apps marketplace & app lifecycle

| # | Feature (Shopify / WooCommerce) | Status | Storvia evidence | Pri | Minimal plan |
|---|---|---|---|---|---|
| A1 | App catalog with search, categories, installed filter | integrated | `lib/apps.ts` `APP_CATALOG` (10 apps); `components/apps.tsx:21-49` search/category/Installed chips; `app/dashboard/[storeSlug]/apps/page.tsx` “Free on every plan” | — | Keep; add categories only as catalog grows |
| A2 | Install / uninstall, feature turns off instantly, data kept on reinstall | integrated | `app/api/dashboard/[slug]/[resource]/route.ts:77-83` (`apps` resource, owner/admin, owner-disabled check); `Store.apps` JSON in `prisma/schema.prisma`; `hasApp()` gating (55 call sites); uninstall confirm copy `components/apps.tsx:31-33` | — | Keep |
| A3 | Owner controls: enable/disable app platform-wide (strips from all stores), feature, rename/recategorize, install/adoption counts | integrated | `lib/owner-apps.ts:28-84`, `app/api/owner/apps/route.ts` | — | Keep |
| A4 | First-party apps: reviews, wishlist, loyalty, abandoned cart, free-shipping bar, recently viewed, countdown, WhatsApp chat, back-in-stock, sticky buy | integrated | `lib/apps.ts:4-15`; per-app routes e.g. `app/api/dashboard/[slug]/countdown/route.ts`, `.../whatsapp/route.ts`, `.../back-in-stock/route.ts`, `.../loyalty/route.ts`; docs table `app/docs/api/page.tsx` “Apps gating” | — | Keep |
| A5 | Breadth of catalog (Shopify: thousands across 7 categories; Woo: 300–400+ marketplace extensions + WP.org plugins — upsell/bundles, subscriptions, bookings, digital downloads, gift wrap, preorder, size chart, live chat, Instagram feed, currency/language, SEO, affiliate/referral, returns portal, sales popups, trust badges, age verifier, cookie consent…) | partial | Only 10 apps in `lib/apps.ts`. Specs exist for many more (`enhancements/` 018 upsell, 020 popup, 021 currency, 022 translator, 023 live chat, 024 Instagram, 025 size chart, 029 recommendations, 032 preorder, 034 digital, 035 gift wrap, 038 affiliate, 039 referral, 040 SEO, 044 SMS, 047 sales popup, 048 trust badges, 049 cookie consent, 050 age verifier, etc.) but none are in `APP_CATALOG` | P1 | Promote spec'd apps into `APP_CATALOG` one batch at a time, each with `hasApp()` gate + settings panel + storefront render; no new framework needed. Order by seller value: cookie consent, upsell/bundles, size chart, popup, trust badges, preorder, digital downloads |
| A6 | Third-party / public apps: developer submission, review, listing page (screenshots, pricing, ratings, support, privacy), Built-for-Shopify-style quality badge | missing | No developer/app-submission model in `prisma/schema.prisma`; catalog is hardcoded `APP_CATALOG` | P2 | Defer until API keys+webhooks+OAuth exist (C/D below); then `DeveloperApp` model + owner review queue reusing `lib/owner-apps.ts` overrides |
| A7 | Custom/private apps for one store (Shopify custom app, Woo custom plugin) | missing | No per-store custom app/token; only custom HTML/CSS sections (`lib/sections.ts:35`, `lib/sanitize.ts`) | P1 | Covered by API keys (D2) — a “custom app” = named API key + webhook endpoints; no separate system |
| A8 | OAuth install flow, scopes consent screen, access token per store+app, token rotation/revoke, `app/uninstalled` event | missing | Auth is seller session JWT cookie only (`app/docs/api/page.tsx`: “httpOnly JWT cookie after email-OTP”); no OAuth routes in `app/api/` | P2 | After D2: OAuth 2.0 authorization-code + PKCE, scope list mirroring API-key scopes, tokens hashed like API keys |
| A9 | App billing / revenue share / paid-app entitlement | missing — **do not build as seller charge** | Spec `enhancements/033.md`/`084.md` “paid-app entitlement” conflicts with free-on-all-plans rule | — | Explicitly reject: all apps free all plans. If third-party apps ever arrive, their pricing is theirs; Storvia takes no plan gate |
| A10 | App settings panels / embedded admin UI (App Bridge), admin blocks/actions/links, print actions | partial | First-party panels exist for countdown/WhatsApp/abandoned/free-shipping (`app/dashboard/[storeSlug]/apps/page.tsx:15-26`); other apps have no settings UI | P1 | Add a settings panel per installed app on the Apps page (pattern already exists); third-party embedded UI = P2 with A6 |
| A11 | Theme app extensions (app blocks/embeds in theme editor, vanish on uninstall) | partial | Apps render via `hasApp()` in theme, not as editor blocks; custom sections are HTML/CSS only, JS stripped (`lib/sanitize.ts`, `lib/sections.ts:35`) | P2 | Map each app to an optional section type in `lib/sections.ts` so sellers place it in the editor; keep uninstall = section renders nothing |
| A12 | Checkout UI extensions, post-purchase extensions | missing | No checkout extension point; checkout settings only (`app/api/dashboard/[slug]/checkout-settings/route.ts`) | P2 | Fixed slots (banner/checkbox/upsell) driven by app config first; arbitrary code never |
| A13 | Customer-account UI extensions, POS extensions/tiles | missing | Customer account API exists (`app/api/s/[slug]/account/route.ts`) but no extension slots; no POS | P2 | Defer |
| A14 | Shopify Functions (discount, delivery/payment customization, cart transform, validation) / Woo hooks & filters | missing | Discounts are built-in rules (`lib/discounts.ts`); no seller/app code execution anywhere (by design — custom sections strip JS) | P2 | Do **not** run third-party code. Expose rule-builder equivalents (discount/shipping/payment rules) as settings; that is the safe parity |
| A15 | Sales-channel apps (publish products to marketplaces/social, product feeds) | missing | No feed/catalog code (see F) | P1 | Product feed first (F1), channels after |
| A16 | App health: install errors, broken-app detection, version/compatibility, changelog | missing | Owner sees installs/adoption only (`lib/owner-apps.ts:44-51`) | P2 | Log app install/uninstall already via `logActivity` (`lib/owner-apps.ts:84`); surface per-app error count later |

## B. Pixels, analytics tags & consent

| # | Feature | Status | Evidence | Pri | Minimal plan |
|---|---|---|---|---|---|
| B1 | Meta Pixel: ID validation, storefront-only injection, PageView/ViewContent/AddToCart/InitiateCheckout/Purchase with value+currency, SPA pageviews, purchase dedupe | integrated | `components/pixels.tsx` (`trackCommerce`, `PixelScripts`, `PurchaseEvent`), `lib/pixel-ids.ts`, `lib/meta-pixel.ts`, `app/api/dashboard/[slug]/meta-pixel/route.ts` | — | Keep |
| B2 | TikTok Pixel (ViewContent/AddToCart/InitiateCheckout/CompletePayment) | integrated | `components/pixels.tsx`, `lib/tiktok-pixel.ts`, `components/tiktok-pixel.tsx` | — | Keep |
| B3 | GA4 + GTM (gtag events + dataLayer ecommerce, page_view on SPA nav) | integrated | `components/pixels.tsx`; settings fields validated in `app/api/dashboard/[slug]/[resource]/route.ts:106` | — | Keep; docs already warn GA4-in-one-place (`app/docs/api/page.tsx`) |
| B4 | Snapchat Pixel, Pinterest Tag | spec-only | `enhancements/005.md`, `056.md`; no fields in `lib/pixel-ids.ts` `PIXEL_FIELDS` (only meta/tiktok/ga/gtm) | P1 | Add 2 fields to `PIXEL_FIELDS` + settings schema + `trackCommerce` fan-out; same pattern, ~1 file each |
| B5 | Google Ads / AW conversion tag, Microsoft/Bing UET, Twitter/X, LinkedIn | partial | `validGaId` accepts `AW-` prefix (`lib/pixel-ids.ts`) so Ads tag can ride the GA field; no dedicated UET/X/LinkedIn | P2 | Add fields only on seller demand; GTM already covers long tail |
| B6 | Server-side events: Meta Conversions API, TikTok Events API, GA4 Measurement Protocol (dedupe via event_id) | missing | All events browser-only in `components/pixels.tsx`; no CAPI code | P1 | On order create, POST Purchase to Meta CAPI + TikTok Events API with seller-pasted token (stored server-only like payment secrets, `lib/payment-connections.ts` pattern), `event_id = order number` matching browser event for dedupe |
| B7 | Web pixel / customer-events API (apps subscribe to storefront events in sandbox) | missing | No event bus for apps | P2 | Internal `trackCommerce` is the funnel; expose read-only event log per store later |
| B8 | Cookie/consent banner gating pixels (GDPR/CCPA), consent mode | spec-only | `enhancements/049.md`, `100.md`; only checkout consent checkboxes (`components/checkout-settings-form.tsx:58`) | P1 | Consent app: banner + store choice; `PixelScripts` loads marketing pixels only after consent (or Consent Mode defaults denied) |
| B9 | Pixel test/debug tool (test events, last-fired status) | partial | `components/pixel-status.tsx`, `components/meta-pixel-connect.tsx` exist; no event log | P2 | Show last Purchase event id/time from B6 server log |

## C. Outgoing webhooks (seller-facing) — biggest P0 gap

| # | Feature | Status | Evidence | Pri | Minimal plan |
|---|---|---|---|---|---|
| C1 | Seller creates webhook endpoints (URL + topics + secret), list/edit/delete/pause, test ping | spec-only | `enhancements/062.md` full design (`WebhookEndpoint`/`WebhookDelivery`, `lib/webhooks.ts`, `app/api/dashboard/[slug]/webhooks/route.ts`); **not** in schema/`lib/`/`app/api/` (grep: no `WebhookEndpoint`) | P0 | Implement 062 as written |
| C2 | Topics: orders create/updated/paid/fulfilled/cancelled/delete, products create/update/delete, customers create/update/delete, inventory_levels/update, fulfillments, refunds, carts/checkouts, discounts, collections, app/uninstalled, shop/update (Shopify); order/product/customer/coupon created/updated/deleted/restored + extension topics (Woo) | spec-only (3 topics) | 062 covers only `order.created/updated/cancelled` | P0→P1 | Ship 062's 3 order topics first; then extend enum + dispatch call sites: `product.*`, `customer.*`, `order.paid/fulfilled`, `refund.created`, `inventory.low/out`, `checkout.abandoned`, `subscriber.created` |
| C3 | HMAC-SHA256 signature header, secret shown once, rotate secret | spec-only | 062: `whsec_…`, returned only on create/rotate | P0 | In 062; header `X-Storvia-Signature: sha256=<hex>` + `X-Storvia-Topic`, `X-Storvia-Delivery-Id`, `X-Storvia-Store` |
| C4 | Retries with exponential backoff, delivery log (status, response code, attempts), manual redeliver, auto-disable after repeated failures (Shopify 8 retries/4h then removal; Woo disable after >5) | spec-only | 062: backoff, `failureCount`, disable at ≥20, cron `app/api/cron/webhooks/route.ts` | P0 | In 062; add redeliver button + delivery log UI in Settings → Webhooks |
| C5 | SSRF protection (public HTTPS only, no private IPs/redirects), payload size cap, timeout | spec-only | 062 `assertPublicHttps` | P0 | In 062; re-resolve DNS at delivery time, block metadata IPs |
| C6 | Payload = full resource (order with items/customer/totals) + idempotency/delivery id so receivers dedupe | spec-only | 062 `orderPayload()` | P0 | In 062; include `id`, `topic`, `created_at`, `store_slug`, resource object; never include secrets/payment credentials |
| C7 | Webhook subscriptions managed via API (create/list/delete programmatically — Zapier/Make auto-register) | missing | No public API to manage them (D) | P1 | Add `webhooks` resource to public API (D3) once both exist |
| C8 | Alternative transports (EventBridge/Pub/Sub/SQS), filtered/shaped payloads (Shopify Events preview) | missing | — | P2 | Skip; HTTPS + topics is parity enough |
| C9 | Compliance/GDPR webhooks for apps (`customers/data_request`, `customers/redact`, `shop/redact`) | missing | No third-party apps hold data yet | P2 | Required only with A6; design data-export/delete per store now via existing export-all (G2) |

## D. Public API (developer-facing) — biggest P0 gap

| # | Feature | Status | Evidence | Pri | Minimal plan |
|---|---|---|---|---|---|
| D1 | Internal dashboard API (products/collections/orders/customers/discounts/giftcards/subscribers/pages/posts/reviews/staff/abandoned/apps CRUD, theme, settings, campaign, exports, refunds) | integrated (internal) | `app/api/dashboard/[slug]/[resource]/route.ts` + `[id]/route.ts` + ~25 sibling routes; documented `app/docs/api/page.tsx` | — | Keep internal; do not expose session API to third parties |
| D2 | API keys per store: create (shown once), hashed storage, scopes (read/write/orders), expiry, revoke, last-used, owner-only | spec-only | `enhancements/063.md` (`ApiKey` model, Bearer/`x-api-key`, pinned to store); not in schema/`lib/` | P0 | Implement 063 as written; scopes granularize to `products:read/write, orders:read/write, customers:read/write, inventory:write, webhooks:write` |
| D3 | Versioned public REST API: products, variants, collections, orders, order notes/refunds/fulfillments, customers, coupons/discounts, gift cards, inventory levels, shipping zones, taxes, settings, reports, webhooks (Woo v3 surface; Shopify REST legacy equivalent) | partial | Resources exist behind session auth (D1); no key-authenticated, versioned (`/api/v1/…`) surface; `enhancements/064.md` typed products endpoint spec-only | P0 | Thin `/api/v1/[resource]` layer reusing D1 handlers/validation with API-key auth + scope check + store pinning; JSON errors `{error, code}`, cursor/`page+per_page` pagination with total headers |
| D4 | GraphQL Admin API (Shopify primary) | missing | No GraphQL anywhere | P2 | Skip initially — Woo-style REST + webhooks is the parity sellers/integrators (Zapier/Make/n8n) actually consume; revisit only on demand |
| D5 | Storefront API (headless: products/collections/cart/checkout/customer) | partial | Public storefront routes exist: `app/api/s/[slug]/checkout|cart|search|track|subscribe|reviews|discount|gift-card|shipping-quote|account` etc., but undocumented as a headless contract, no public token, no product/collection read API | P1 | Document + add `GET /api/v1/storefront/:slug/products|collections` (public, published only, rate-limited); cart/checkout stay as-is |
| D6 | Customer Account API (logged-in buyer orders/profile/addresses) | partial | `app/api/s/[slug]/account/route.ts`, `lib/customer-account.ts` | P2 | Document existing routes in docs (G1) |
| D7 | Bulk operations / batch endpoints (Woo `/batch` ≤100; Shopify async bulk export/import) | missing | CSV import/export instead (G2) | P1 | `POST /api/v1/products/batch` (create/update/delete ≤100) reusing import validation; async bulk later |
| D8 | Rate limits per key/store with headers (`429` + Retry-After), query-cost limits | partial | IP/per-account limits exist: `lib/rate-limit.ts`, `lib/auth.ts rateLimit()`, DB `RateLimitBucket`; no per-key quota/headers on a public API | P1 | Per-key bucket in D3 middleware; return `X-RateLimit-*`; generous uniform limit all plans (no plan-tier throttling) |
| D9 | API versioning + deprecation policy (Shopify quarterly, ≥12-month support) | missing | Docs page has no version | P1 | `/api/v1/` + changelog section in docs; never break v1 fields, additive only |
| D10 | Idempotency keys on POST (orders/refunds), request IDs, structured errors | partial | Inbound webhooks idempotent (E1); outbound API none | P1 | `Idempotency-Key` header stored 24h per store+key in D3 write routes |
| D11 | Metafields / metaobjects (custom data on products/orders/customers + standalone structured types, exposed via API + theme) | missing | No metafield model/fields (grep: none in `app/lib/components`) | P1 | `Metafield {storeId, ownerType, ownerId, namespace, key, value JSON}` + dashboard editor on product/order/customer + theme section binding + API CRUD. Metaobjects after metafields prove out |
| D12 | Search API / autocomplete | integrated | `app/api/s/[slug]/search/route.ts` (spec `enhancements/077.md` landed) | — | Document in D5 |
| D13 | Partner/affiliate API, billing API for apps, ShopifyQL analytics API | missing | Owner analytics internal (`app/api/owner/analytics/route.ts`) | P2 | Skip; reports via D3 `reports` read endpoints if asked |
| D14 | SDKs / CLI / Postman collection / OpenAPI spec | missing | Docs are hand-written table (`app/docs/api/page.tsx`, 78 lines) | P1 | Publish OpenAPI JSON generated from D3 route table + copy-paste curl examples in docs; SDKs P2 |
| D15 | Sandbox/test store + test keys | missing — **no demo store** | Rule: no demo store | — | Test mode = API key flag `test` that can read but writes are dry-run/validated-only; never seed a demo store |

## E. Inbound webhooks & provider connections (already strong)

| # | Feature | Status | Evidence | Pri | Minimal plan |
|---|---|---|---|---|---|
| E1 | Inbound payment/billing webhooks: signature-verified, idempotent (unique provider+event), server-side totals, plan/order state only from verified webhook | integrated | `app/api/webhooks/billing/[provider]/route.ts`, `app/api/webhooks/payments/[provider]/route.ts`, `lib/billing.ts:158-260`, `lib/billing-server.ts`, `WebhookEvent` model unique `(provider, providerEventId)`; jan spec `shared/billing.ts`, `shared/README.md:33` | — | Keep; this is the pattern C reuses in reverse |
| E2 | Seller payment-provider connect (Safepay/PayFast/Stripe/bank), credentials server-only, never returned to browser | partial | `lib/payment-connections.ts` (fields, Stripe + generic HMAC verify), `app/api/dashboard/[slug]/payments/route.ts`; hosted checkout still stub for some providers (`app/api/dashboard/[slug]/billing/route.ts:16`, owner settings copy) | P1 | Finish hosted-checkout adapters per provider; keep credential handling as-is |
| E3 | Courier/shipping carrier integrations (rates, labels, tracking sync via webhook/poll — TCS/Leopards/PostEx/DHL/FedEx/UPS) | spec-only | jan `shared/courier-urdu.md:13` status-sync note; shipping zones manual (`lib/shipping-zones.ts`, `app/api/dashboard/[slug]/shipping-zones/route.ts`) | P1 | One PK courier first: create shipment + tracking webhook/poll updating order status; generic carrier interface after |
| E4 | Email/SMS/WhatsApp provider connect (own SMTP, Twilio, WhatsApp Business API templates/order updates) | partial | Platform mailer `lib/mailer.ts`; WhatsApp = click-to-chat button app (`lib/whatsapp.ts`), not Business API; no SMS | P1 | Seller SMTP/from-domain settings; WhatsApp order-update via provider only with seller's own credentials; SMS app spec `enhancements/044.md` |
| E5 | Domain/DNS integration, SSL | partial | `app/api/domains/route.ts`, `resolve/route.ts`, `lib/store-domains.ts` | — | (Owned by domains parity file; listed for completeness) |

## F. Named third-party integrations & feeds

| # | Feature | Status | Evidence | Pri | Minimal plan |
|---|---|---|---|---|---|
| F1 | Product feed: Google Merchant Center, Meta catalog, TikTok catalog, generic XML/CSV feed URL per store | missing | No feed route (only blog RSS `app/s/[storeSlug]/blog/rss.xml/route.ts`, `app/sitemap.ts`) | P0/P1 | `GET /s/:slug/feed.xml` + `feed.json` (published products, price/availability/image/link, ISO currency via `lib/pixel-ids.ts isoCurrency`); seller pastes URL into Google/Meta/TikTok — no OAuth needed |
| F2 | Google for Woo/Shopify-style: Merchant sync + Ads/Performance Max + GA/GTM connect via OAuth | partial | GA4/GTM ID paste integrated (B3); no Merchant/Ads OAuth | P1 | Feed (F1) + ID paste covers 90%; OAuth sync P2 |
| F3 | Meta for Woo/Shopify-style: catalog sync, pixel, Instagram/Facebook shop, WhatsApp updates | partial | Pixel integrated (B1), WhatsApp chat button (A4); no catalog/shop sync | P1 | F1 feed + pixel; shop sync P2 |
| F4 | Email marketing: Mailchimp/Klaviyo/Omnisend/Brevo/MailerLite (customer+order+cart sync, abandoned flows) | missing | Built-in newsletter/campaigns/abandoned instead (`lib/newsletter-campaigns.ts`, `lib/abandoned-cart.ts`, `app/api/cron/abandoned-cart/route.ts`); no external sync | P1 | Subscriber/customer CSV export exists via dashboard; add webhook topics (C2 `subscriber.created`, `order.created`) so any ESP connects via Zapier/Make; native Mailchimp/Klaviyo key-paste sync after |
| F5 | Automation platforms: Zapier, Make, n8n (triggers + actions) | missing | No webhooks/API keys to connect with | P1 | Unlocked by C+D; then publish Zapier/Make app definitions (REST-hook subscribe = C7) |
| F6 | CRM/ERP/accounting: HubSpot, Salesforce, QuickBooks, Xero, Zoho, Odoo (orders/customers/inventory sync) | missing | CSV/JSON export only (G2) | P2 | Via C+D generic; named connectors only on repeated seller demand |
| F7 | Marketplaces/channels: Amazon, eBay, Etsy, Daraz (listing + order import) | missing | — | P2 | Feed (F1) first; Daraz relevant for PK sellers if demand shown |
| F8 | Reviews/loyalty/chat/helpdesk widgets (Judge.me, Yotpo, Gorgias, Tidio…) | partial | First-party reviews/loyalty/WhatsApp apps integrated (A4); no third-party widget embeds except custom HTML section (JS stripped, so most widgets can't embed) | P2 | Allowlisted embed app (paste widget ID, Storvia injects known script) per provider on demand; never arbitrary JS |
| F9 | Print-on-demand / dropshipping (Printful, AliExpress import), sourcing apps | missing | Product CSV import only | P2 | Skip until catalog/API mature |
| F10 | Translation/localization, currency conversion apps | spec-only | `enhancements/021.md`, `022.md`, `072.md`, `073.md`; markets exist (`lib/markets.ts`) | P1 | Promote currency-converter + translator apps (A5 batch) |
| F11 | Subscriptions/recurring, bookings/appointments, POS | spec-only/missing | `enhancements/083.md` subscriptions; no bookings/POS | P2 | Separate parity areas; note only |

## G. Automation, import/export & developer docs

| # | Feature | Status | Evidence | Pri | Minimal plan |
|---|---|---|---|---|---|
| G1 | Developer docs: API reference, webhooks guide, auth, scopes, rate limits, changelog, examples | partial | `app/docs/api/page.tsx` (internal endpoints, app gating, pixels, import, security) + `app/docs/sections|themes/page.tsx`; no public API/webhook docs because features don't exist | P1 | Extend same page when C/D ship: key creation, curl examples, topic list, signature verify snippet, retry policy |
| G2 | Import/export: product CSV (incl. Shopify CSV), orders/customers CSV, full-store JSON export, theme zip import (Shopify sections converted, Liquid does not run) | integrated | `app/api/dashboard/[slug]/import-products/route.ts` (preview-first), `export-all/route.ts`, `theme-import/route.ts`, `lib/product-csv.ts`; docs `app/docs/api/page.tsx` | — | Add WooCommerce product/order CSV column mapping to importer (cheap, high migration value) |
| G3 | Flow-style automation: trigger → condition → action (tag order, email, low-stock alert, hide product, webhook call) | partial | Hardcoded automations only: abandoned-cart cron, back-in-stock notify, trial reminders, low-stock (`app/api/cron/*`, `lib/back-in-stock.ts`) | P1 | Minimal rules engine on C2 event bus: `AutomationRule {storeId, topic, condition JSON, action}` with actions tag/email/webhook/hide-product; preset templates, no code |
| G4 | Scheduled jobs/cron for sellers (reports, syncs) | partial | Platform crons exist (`app/api/cron/abandoned-cart|trial-reminders`, bearer-secret) | P2 | Seller-visible only via G3 schedules |
| G5 | Audit/activity log for API keys, webhook deliveries, app installs | partial | `ActivityLog`/`AuditLog` models, `lib/activity.ts`; app install logged; no key/delivery log (features missing) | P1 | Log key create/revoke + delivery outcomes (C4) into existing audit |
| G6 | Data portability / GDPR export+delete per customer | partial | Full-store export (G2); no per-customer export/redact endpoint | P1 | `GET/DELETE /api/v1/customers/:id/data` owner-only + dashboard button |

## Exact minimal implementation plan (sequenced)

**Phase 1 — P0 developer core (unlocks Zapier/Make/n8n/ERP/ESP without building each):**
1. Implement `enhancements/063.md` API keys verbatim: `ApiKey` model (hash only, prefix lookup, scopes, expiry, revoke, lastUsedAt), owner-only Settings → API keys UI (plaintext shown once), `lib/api-key-auth.ts` (Bearer/`x-api-key`, store pinning, scope check, rate limit via `lib/rate-limit.ts`).
2. Public REST v1: `app/api/v1/[resource]/route.ts` + `[id]` for products, collections, orders, customers, discounts, inventory (adjust), subscribers; reuse zod schemas/validation from `app/api/dashboard/[slug]/[resource]/route.ts`; pagination + totals, `{error,code}`, `Idempotency-Key` on writes, per-key rate-limit headers. Batch products endpoint (D7).
3. Implement `enhancements/062.md` outgoing webhooks verbatim, then extend topics (C2 list), redeliver + delivery-log UI (Settings → Webhooks), SSRF guard, HMAC headers (C3), auto-disable, cron retries. Dispatch from checkout, order status change, product/customer CRUD, refund, subscriber create.
4. Product feed `app/s/[storeSlug]/feed.xml/route.ts` + `feed.json` (F1) with Settings copy-URL + Google/Meta/TikTok instructions.
5. Docs: extend `app/docs/api/page.tsx` (keys, v1 endpoints, webhook topics/signature/retries, feed) + OpenAPI JSON at `app/api/v1/openapi.json/route.ts`.
6. Tests/verify: key scope denial, cross-store pinning, revoked/expired key 401, webhook signature verify sample, retry→disable, SSRF private-IP rejection, feed contains only published products, no plan-gate checks anywhere in new code (free all plans; trial expiry handled solely by existing plan-state).

**Phase 2 — P1 parity:** Snapchat/Pinterest pixels (B4) + consent app (B8); server-side Meta CAPI/TikTok Events (B6); metafields (D11); storefront read API + docs (D5); automation rules on webhook event bus (G3); promote spec'd first-party apps batch (A5: cookie consent, upsell, size chart, popup, trust badges, preorder, digital downloads, currency, translator); Woo CSV import mapping (G2); one PK courier integration (E3); Mailchimp/Klaviyo key-paste sync (F4); per-customer data export/delete (G6).

**Phase 3 — P2 ecosystem (only after Phase 1 proves demand):** OAuth app install + scopes consent (A8), third-party app submission/review/listing (A6), theme-app blocks (A11), checkout/customer-account slots (A12/A13), GraphQL (D4), named CRM/ERP/marketplace connectors (F6/F7), EventBridge/PubSub transports (C8), GDPR app webhooks (C9). Never: arbitrary third-party JS/code execution, paid-app/plan feature gates, demo store.

## Counts

Integrated: A1–A4, B1–B3, D1, D12, E1, G2 (plus E5 partial elsewhere) · Partial: A5, A10, A11, B5, B9, D3, D5, D6, D8, D10, E2, E4, F2, F3, F8, G1, G3–G6 · Spec-only: A5 apps, B4, B8, C1–C6, D2, E3, F10 · Missing: A6–A8, A12–A16, B6, B7, C7–C9, D4, D7, D9, D11, D13–D15, F1, F4–F7, F9.
# 16 — Staff, Roles, Permissions & Audit parity (Shopify + WooCommerce vs Storvia)

Date: 2026-12-24. Audit only — no code edited, no demo store, no secrets read.
Rules: **all features free on all plans; free 1 month, then seller must buy** (no staff-seat caps by plan, no role feature gates — only uniform abuse limits); minimal text, settings in Settings, server-enforced everything.

## Verdict

Storvia has a real, server-enforced **3-level model** (`owner > admin > staff`) — better than stock WooCommerce (one broad Shop Manager) in some ways — but it is **not** Shopify/WooCommerce-extended parity: no custom roles, no per-permission catalogue, no predefined job roles (support/merchandiser/marketer/fulfilment/accountant), no collaborator/agency access, no POS/location scoping, no invite expiry/token, no suspend/reactivate UI, no ownership transfer, no 2FA/passkey enforcement, and **no seller-visible store activity/security log** (audit exists only for the platform owner, unstructured). Three live inconsistencies to fix first (P0): (1) staff page tells/shows admins they can manage staff but every staff API is owner-only, so admin controls always 403; (2) plain staff can read back-in-stock requester emails + trigger sends and read funnel analytics (routes have no role check) while subscribers/exports are correctly blocked; (3) staff product-create can set price/stock/variants (only forced to draft), contradicting jan's matrix (price/stock = admin+).

## Sources (web, Dec 2026)

- Shopify roles/permissions (users/roles since 1 May 2025 migration; predefined Online store editor / Customer support / Merchandiser / Marketer + POS Store manager/Cashier/Sales associate; managed Store owner + Administrator; custom roles, multiple roles per user = union, permission summary, sensitive-permission flags): https://www.karatitsyn.com/blog/shopify-mitarbeiterkonten-berechtigungen · https://xceleratebrands.com/blogs/shopify-user-roles-predefined-custom-and-owner-only-actions
- Shopify owner-only actions (payments/balance/capital/deactivate/transfer), per-action permissions (Products delete/create-edit/edit-price, per-resource Export, Edit code, Manage/install apps + Approve app charges), collaborator accounts (4-digit request code, requested-permission role, no Administrator, 90-day inactivity expiry, secure sign-in), store activity log (18 months, owner/admin full, others own-only) + separate user/role security log, app Activity-and-permissions/unused-access (30d): https://starshipsecurity.co/blog/shopify-staff-permissions · https://reefmap.app/blog/audit-shopify-app-permissions-and-staff-access · https://storefleet.io/blog/shopify-staff-permissions-guide/
- Shopify invite/security: email invite, 7-day expiry, secure sign-in (passkey/2-step) required by default, suspend/remove, plan seat limits (Starter/Basic 0, Grow 5, Advanced 15, Plus ∞; owner/collaborators/POS-only excluded) — **Storvia deliberately does NOT copy seat limits** (all free all plans): https://www.atomato.co/blogs/shopify-playbook/shopify-staff-accounts-permissions-guide
- WooCommerce core: Customer + Shop Manager roles on WordPress capabilities; Shop Manager = manage Woo settings, products, orders+refunds, coupons, customers (role-allowlisted), reports, + WP editor; Administrator extended; custom capabilities via plugins (User Role Editor / Members / Capability Manager); audit log only via Jetpack/WP Activity Log plugins: https://woocommerce.com/document/roles-capabilities/ · https://woocommerce.com/posts/a-guide-to-woocommerce-user-roles-permissions-and-security/
- WooCommerce extended (employee-management plugins, the de-facto parity bar): built-in Fulfilment / Product Manager / Accountant / Store Manager, custom roles, per-action capabilities (view/create/edit/delete/export/status/refund…), sidebar hiding, per-employee activity log + last-active + orders/week-month: https://oxilab.dev/docs/shop-manager/employees-roles-permissions/woocommerce-employee-management-with-shop-manager/ · https://oxilab.dev/docs/shop-manager/employees-roles-permissions/role-based-access-control-for-your-store/
- Jan spec audited: `~/workspace/side-chats/1da6e9fb-7bef-4758-a43b-fc42d71e507b/shared/staff-roles-settings.md` (batch 14: role matrix, field allowlists, invite expiry 7d, re-invite resets to invited, last-owner/admin protection, audit exports/role-changes/codes/PII-edits/deletes) + `security-fixes.ts`, `otp-hardening.ts` in same folder.

## Current Storvia model (evidence)

- Schema: `Staff{id,storeId,userId?,email,role='staff',status='invited',createdAt, @@unique(storeId,email)}` — no expiry, invitedBy, lastActive, permissions, location (`prisma/schema.prisma:78-89`). Platform `User.role` USER/OWNER + `status` + `tokenVersion` (`schema.prisma:10-23`).
- Authz core: `requireStore()` owner-by-`ownerId`, else Staff row matched by **email**, `invited|active` both accepted and auto-activated on first use (`lib/auth.ts:30-39`); `isOwnerAdmin()` = owner|admin (`lib/tenant.ts:4`); platform owner = DB `role='OWNER'` only, fail-closed env bootstrap (`lib/owner-role.ts`, `lib/auth.ts:99-106`).
- Generic CRUD matrix: GET blocks staff from staff/giftcards/discounts/subscribers/abandoned/exports; POST blocks staff from settings/theme/campaign/giftcards/discounts/apps/abandonedSend/customers/subscribers, staff-invite owner-only, staff products/pages/posts forced draft (`app/api/dashboard/[slug]/[resource]/route.ts:32,69-70,109,122-123,124-127`); PATCH per-role field allowlists `FIELDS`/`STAFF_FIELDS` (staff: order status+note, product title/desc/image/sku/collection, page/post draft fields, review status), staff-role change + deletes owner/admin, staff removal owner-only (`[resource]/[id]/route.ts:8-29,63-84,160,173-175`).
- Specialised routes mostly owner/admin-gated: store-settings (+delete owner-only), payments, markets, settings-section, checkout-settings, meta-pixel, header-footer, menus, shipping-zones, countdown, whatsapp, loyalty, email-templates, theme-import/update, import-products, refund, analytics/cohorts/sales-report/export-all, inventory-write, billing owner-only. **Ungated beyond membership:** `back-in-stock` GET/POST, `analytics-funnel` GET, `upload` POST.
- UI: staff page lists email/role/status, invite form admin+staff select, counts (`app/dashboard/[storeSlug]/staff/page.tsx`) but claims admin can manage staff while API is owner-only; sidebar hides only discounts/giftcards/staff from plain staff, shows analytics/settings/payments/billing/apps/theme (`components/seller-sidebar.tsx:138-139`).
- Audit: `ActivityLog{actor(email string),action,detail≤500,createdAt}` via `logActivity()` (`schema.prisma:284-290`, `lib/auth.ts:96-98`); rich platform-owner viewer w/ search/filter/stats/CSV/prune (`lib/activity.ts`, `app/owner/activity/`, `app/api/owner/activity/route.ts`); emitters: staff.invite, staff/discounts/giftcards.update, *.delete, store.export/campaign/settings/payments/markets, order.status/refund, auth signup/reset, owner actions. Separate structured `AuditLog{actorType,actorId,storeId,action,detail}` used only for billing + trial-reminder dedupe (`schema.prisma:437-446`, `lib/billing-server.ts:55`).
- Sessions/security: JWT cookie + `tokenVersion` revocation on logout/reset/suspend (`lib/auth.ts:13-29`, `app/api/auth/logout|reset-password/route.ts`), email OTP login/verify w/ rate limits + attempt caps (`lib/auth.ts:49-95`), user suspend by platform owner (`app/api/owner/route.ts:25-34`). No TOTP/passkey anywhere (grep: zero hits).

## Feature table

Status: integrated / partial / missing / spec-only (jan spec, not in code). Priority P0 fix-now … P3 later.

### A. Accounts, invites, lifecycle
| # | Feature (Shopify / Woo) | Status | Evidence | Pri |
|---|---|---|---|---|
|1|Own login per staff, never share owner password|integrated|`lib/auth.ts:30-39`, invite mail `[resource]/route.ts:124-127`|—|
|2|Invite by email + role at invite|integrated|`[resource]/route.ts:17,124-127`; staff page form|—|
|3|Invite expiry 7 days (Shopify) / set-password link (Woo ext)|missing|no `expiresAt`/token on Staff; invite never expires|P1|
|4|Acceptance = verified account matching invite|partial|email-match auto-activates on any `requireStore` call, no explicit accept/decline, no token proof beyond account email|`lib/auth.ts:34-38`|P1|
|5|Re-invite resets status to invited + resends (jan)|spec-only|upsert update sets role/userId only, status untouched|`[resource]/route.ts:126`|P1|
|6|Resend / revoke pending invite|missing|no action; delete row is only revoke|P2|
|7|Suspend / deactivate staff (keep history), reactivate|partial|`suspended` known to `lib/db-integrity.ts:299` + requireStore would block it, but no API/UI to set it|P1|
|8|Remove staff + immediate access loss|integrated|DELETE owner-only `[id]/route.ts:173-183`; requireStore re-checks DB every request|—|
|9|Last-owner / last-admin protection (jan)|spec-only|owner is `Store.ownerId` (can't be removed via staff API ✓) but demoting/deleting last admin unguarded; no transfer so owner is single point of failure|P1|
|10|Ownership transfer (Shopify owner-only)|missing|no route/UI; `ownerId` immutable in code|P1|
|11|Store deactivate/pause/delete owner-only|partial|delete owner-only `store-settings/route.ts:53-59`; pause via settings owner/admin|P2|
|12|Staff seat limits by plan (Shopify)|missing — by design|plan-usage reports staff count, `limit` absent/`canAdd` always true `[resource]/route.ts:47-48`; keep unlimited all plans|—|
|13|Bulk invite / CSV import users (Woo/WP)|missing|single-email form only|P3|
|14|Staff profile: name, avatar, last login/active, invited-by/at|missing|Staff has email/role/status/createdAt only; User name exists but not shown on staff page|P2|
|15|Leave store (self-remove) / decline invite|missing|no self-service action|P3|
|16|Multi-store membership, store picker w/ role badge|integrated|`app/api/stores/route.ts:21-24`, `lib/my-stores.ts`, `components/my-stores.tsx:59`|—|

### B. Roles & permission model
| # | Feature | Status | Evidence | Pri |
|---|---|---|---|---|
|17|Store owner (exactly one, full) + Administrator (near-full, incl. user mgmt)|partial|owner ✓; admin near-full for store ops but **cannot** manage staff (API owner-only) unlike Shopify admin + own UI text|P0|
|18|Predefined job roles: Customer support, Merchandiser, Marketer, Online-store editor (Shopify); Fulfilment, Product Mgr, Accountant, Store Mgr (Woo ext)|missing|only `admin|staff` enum `[resource]/route.ts:17`, `[id]/route.ts:84`|P1|
|19|Custom roles (named permission sets, edit/delete, description)|missing|no Role model; role is free string on Staff|P1|
|20|Multiple roles per user, union of permissions + permission summary|missing|single `Staff.role`|P2|
|21|Granular per-resource permissions (view/create/edit/delete/export/publish per area)|partial|coarse matrix + field allowlists exist (see §C) but fixed, not assignable|`[resource]/route.ts:32,69`, `[id]/route.ts:8-29`|P1|
|22|Sensitive-permission flags + warnings (customer data request, billing/payment settings, exports)|missing|no flags; exports admin+ silently|P2|
|23|Collaborator/agency access: request code, requested scopes, approve/trim, no admin, 90d inactivity expiry|missing|no collaborator concept; agencies must be given admin/staff|P2|
|24|POS-only staff + POS roles (manager/cashier/associate, approvals, PIN)|missing|no POS in Storvia (out of scope until POS exists)|P3|
|25|Location-scoped staff (orders/inventory per location)|missing|no Location model / staff scoping|P3|
|26|Organization/multi-store roles (org admin, store user admin)|missing|per-store Staff rows only; platform OWNER is separate|P3|
|27|App permissions: per-app scopes, install/uninstall permission, approve app charges, unused-access report|partial|install/uninstall owner/admin `[resource]/route.ts:69,84-91`; apps are first-party toggles, no scopes/charges/activity per app|P2|
|28|Custom-app/API tokens with scopes, revoke, last-used (Shopify custom apps / Woo REST keys)|missing|no API-key model (grep: only payment-provider keys)|P2|
|29|Role change takes effect immediately + audited|partial|DB re-read per request ✓; `staff.update` logged w/ field names only, no old→new|`[id]/route.ts:160`|P2|
|30|Default-deny for new resources (jan matrix)|partial|generic CRUD denies staff by allowlist ✓, but new specialised routes default to member-access (back-in-stock/funnel/upload prove it)|P0|

### C. Per-area permission enforcement (current matrix quality)
| # | Area | Status | Evidence | Pri |
|---|---|---|---|---|
|31|Orders: staff view + status/note; edit PII/payment, cancel shipped, refund, export = admin+|integrated|STAFF_FIELDS orders; `[id]/route.ts:63-84,130-143`; refund route owner/admin; exports gated|—|
|32|Draft orders permission|missing|no draft-order feature to gate|P3|
|33|Products: staff draft-only, no price/stock/publish/delete (jan/Shopify edit-price)|partial|PATCH ✓; **POST create sets price/stock/variants**, only status forced draft `[resource]/route.ts:107-116`|P0|
|34|Collections create/edit by staff|partial|staff can create + edit collections fully (no draft concept) — wider than jan/Shopify merchandiser-without-delete|P2|
|35|Inventory adjust admin+, staff read|integrated|`inventory/route.ts:24-26`|—|
|36|Customers: staff read, create/edit/export admin+, delete owner (jan)|partial|read ✓ (full PII list), create/edit admin+ ✓, export admin+ ✓, delete admin+ not owner-only|P2|
|37|Customer data request/erasure (GDPR, sensitive)|missing|no request-data/erasure flow|P2|
|38|Discounts/gift cards: no staff read of codes/balances|integrated|GET+POST+PATCH gated `[resource]/route.ts:32,69`, `[id]/route.ts:62`|—|
|39|Subscribers: staff count-only, no emails (jan)|partial|staff fully blocked (safer, but no count view); admin upsert can silently re-subscribe — jan requires double opt-in|`[resource]/route.ts:32,128`|P2|
|40|Abandoned carts / back-in-stock emails admin+|partial|abandoned ✓ gated; **back-in-stock GET exposes requester emails + POST sends mail, any staff**|`back-in-stock/route.ts:7-21`|P0|
|41|Marketing/campaigns/apps/theme/settings/shipping/taxes/checkout/payments/markets/pixels admin+|integrated|route gates listed in §Current model|—|
|42|Billing/plan + payment-provider config owner-only (jan)|partial|billing owner-only ✓ `billing/route.ts:20-22`; payments connect/disconnect admin+ (Shopify: owner-only for payments)|P1|
|43|Analytics/reports: view vs export split|partial|analytics/cohorts/sales-report admin+ ✓; **funnel readable by staff**, no view-only accountant role|`analytics-funnel/route.ts:8-15`|P1|
|44|Content/pages/posts/reviews: staff draft/moderate, publish/delete admin+|integrated|forced unpublished on create; STAFF_FIELDS; deletes admin+|—|
|45|Files/media: upload, delete permission split|partial|upload any member, no file library/delete permission|`upload/route.ts:13-15`|P2|
|46|Imports (products/customers) admin+ + audited|partial|import-products admin+ + logged ✓; no customer import|P3|
|47|Exports per resource, streamed, row-capped, audited (jan)|partial|admin+ + `store.export` log ✓; take 10000 in memory, not streamed|`[resource]/route.ts:49-61`|P2|
|48|Sidebar/nav hides what role can't use|partial|hides 3 items only; staff see Analytics/Settings/Payments/Billing/Apps/Theme links that 403/redirect|`seller-sidebar.tsx:138-139`|P1|
|49|Store DTO never leaks settings/secrets to staff|integrated|`lib/tenant.ts:68-76` storeDto allowlist|—|

### D. Audit & activity
| # | Feature | Status | Evidence | Pri |
|---|---|---|---|---|
|50|Store activity log visible to seller (owner/admin full, staff own-only)|missing|viewer is platform-owner only `app/owner/activity/`; no dashboard activity page/route|P1|
|51|User/role security log (invites, role changes, removals, logins)|partial|staff.invite/update/delete emitted to ActivityLog but seller can't see them; no login/logout events|P1|
|52|Structured audit: actor id, store, resource+id, before/after, IP/device|partial|free-text actor=email, detail≤500, no storeId/resource/IP columns; structured AuditLog exists but billing/system only|`schema.prisma:284-290,437-446`|P1|
|53|Audit coverage: exports, role changes, code creation, PII edits, deletes, refunds, settings, payments|partial|exports/deletes/refunds/settings/payments ✓; discount/gift-card **create** not logged (update only), order/customer PII edit not logged, product price change not logged|`[resource]/route.ts:117-118`, `[id]/route.ts:160`|P1|
|54|App/system actor in log (apps, Shopify/platform, cron)|partial|order.placed, owner actions, trial AuditLog ✓; no app actor (first-party apps)|P3|
|55|Search/filter/export log, retention (Shopify 18mo, no export; Woo plugins export)|partial|platform owner: search/filter/CSV/prune ✓ `lib/activity.ts`; seller: none; no retention policy|P2|
|56|Per-employee activity + productivity (orders/week, last active)|missing|no lastActive, no per-staff stats|P3|
|57|Failed-login / security alerts, access-review reminders|missing|rate limits exist, no alerting/review surface|P2|
|58|Tamper-resistance: append-only, no edit/delete by seller|partial|no seller access at all ✓; platform owner can prune (logged `activity.prune`)|P3|

### E. Sign-in security
| # | Feature | Status | Evidence | Pri |
|---|---|---|---|---|
|59|Secure sign-in required for staff (passkey/2-step, Shopify default-on)|partial|email-OTP login exists for all; password login without second factor also exists; no per-store enforcement toggle|`app/api/auth/login|otp-login/route.ts`|P1|
|60|TOTP authenticator + recovery codes|missing|grep zero hits|P2|
|61|Passkeys/WebAuthn|missing|grep zero hits|P3|
|62|Session list / revoke other sessions / revoke on role-removal|partial|`tokenVersion` global revoke on logout/reset/suspend ✓; no session list, staff removal doesn't revoke account sessions (store access still dies via requireStore)|P2|
|63|SSO/SAML, SCIM (Plus/WP plugins)|missing|—|P3|
|64|Platform-owner separation: owner panel ≠ seller staff, fail-closed bootstrap|integrated|`lib/owner-role.ts`, `requireOwner` DB-role only|—|

## Exact minimal implementation plan

All free on all plans, free 1 month then buy — no seat/role gates anywhere below.

**Phase 0 — P0 fixes (no schema change, ~4 files).**
1. Decide staff-management authority = **owner + admin** (Shopify parity, matches UI text) *or* owner-only; make API + page + sidebar agree. Minimal: in `[resource]/route.ts:70`, `[id]/route.ts:63,174` replace `ctx.role!=='owner'` with `!isOwnerAdmin(ctx.role)` **plus** guard: admin cannot invite/promote to admin, demote/remove another admin, or touch owner (only owner manages admins). Fix staff-page copy accordingly.
2. Gate `back-in-stock` (GET+POST) and `analytics-funnel` GET to owner/admin (one-line `isOwnerAdmin` check each, same pattern as `analytics/route.ts:13`); keep `upload` member-level but log it.
3. Staff product-create: in `[resource]/route.ts` products branch, if `!isOwnerAdmin` force `price=0, compareAt=null, stock=0, variants=''` (draft shell only) — or reject price/stock fields with 403 like PATCH does. Reject is cleaner + testable.
4. Default-deny helper: add `requireStoreRole(slug, ['owner','admin'])` in `lib/auth.ts`; grep-audit every `app/api/dashboard/**` route uses it or is explicitly member-allowed (list in code comment). Add route-coverage test (below).

**Phase 1 — Roles people actually need (schema-light).**
5. Extend role enum to `admin | manager | support | merchandiser | marketer | accountant | staff` (Woo Store Manager ≈ manager; Shopify predefined four + accountant from Woo ext). No new table: `lib/permissions.ts` exports `PERMISSIONS` catalogue (`orders.view, orders.edit, orders.refund, orders.export, products.view/create/edit/price/delete/publish, customers.view/edit/export, discounts.*, giftcards.*, content.*, marketing.*, analytics.view/export, settings.*, staff.*, billing.*, apps.*`) and `ROLE_PERMISSIONS: Record<role, Set>`; `can(ctx, perm)`. Re-express existing gates as `can()` calls (generic CRUD resource+method+field map, specialised routes one perm each) — behaviour for admin/staff unchanged, new roles are subsets. Sensitive perms flagged in catalogue (`*.export, customers.requestData, billing.*, payments.*, staff.*`).
6. UI: staff page role select = 7 roles w/ one-line description + permission summary (checklist from catalogue); sidebar filters by `can()` per item (add `perm` to each GROUPS item); settings-nav same. Minimal text.
7. Payments connect/disconnect → owner-only (`payments/route.ts:15`); billing already owner-only. Admin keeps view-masked-status.

**Phase 2 — Invite/lifecycle (one migration).**
8. `Staff` add `invitedById String?`, `inviteExpiresAt DateTime?`, `lastActiveAt DateTime?`, `suspendedAt DateTime?` (+ index storeId,status). Invite sets expiry +7d; `requireStore` rejects expired `invited` rows (403 'invite expired, ask owner to resend'); re-invite upsert resets `status='invited'`, expiry, invitedBy (jan spec); resend = same POST. Suspend/reactivate: PATCH staff `status` owner/admin (admin: non-admins only), suspended blocked in requireStore already; update `lastActiveAt` throttled (only if >1h old) in requireStore. Staff page: status pills + suspend/reactivate/remove + last-active + invited-by; counts incl. suspended.
9. Ownership transfer: `POST /api/dashboard/[slug]/transfer-owner` owner-only, target must be active admin/staff user; transaction: `Store.ownerId=target`, old owner becomes Staff admin; OTP-confirm to owner email; log `staff.transfer`. Last-admin guard in demote/delete/suspend (count active admins, block at 1 unless actor is owner… owner always exists so guard = admin can't remove last *other* admin path — keep simple: block removing/demoting last admin entirely, owner can still do it after promoting another).

**Phase 3 — Seller audit log (reuse, don't rebuild).**
10. Add `storeId String?`, `resource String?`, `resourceId String?` to `ActivityLog` (+index storeId,createdAt); extend `logActivity(actor,action,detail,storeId?)` — backfill not needed. Emit missing events: discounts/giftcards.create, customers.update (PII), orders PII-field edit, products price/stock change, staff.suspend/reactivate/transfer, auth.login/logout (actor email), upload. Detail = `field: old→new` for role/price/status only, never codes/PII values.
11. Seller surface: `GET /api/dashboard/[slug]/activity` (owner/admin full store log; staff own-actor only — Shopify model) reusing `lib/activity.ts` query/CSV with forced `storeId` (or actor) filter; page `app/dashboard/[storeSlug]/settings/activity` minimal table + search + export; sidebar/settings-nav entry perm `staff.view`… use `settings.view`. Retention: keep 18 months, prune in existing cron, log prune.

**Phase 4 — Custom roles + collaborators (only if sellers ask; schema).**
12. `StoreRole{id,storeId,name,description,permissions String(JSON array),isSystem}` + `Staff.roleId?` (keep `role` string for system roles; effective perms = system set ∪ custom set — multiple-role union via optional second `roleId2` avoided: allow `Staff.customRoleIds JSON`). CRUD owner/admin (admin can't grant perms they lack / sensitive perms owner-only), delete blocked while assigned. UI: role editor = grouped checkboxes from catalogue w/ sensitive warnings.
13. Collaborator: `Staff.kind='staff|collaborator'`, store `collaboratorCode` in settings (4-digit, regenerable), request flow = invite-by-code creates `status='requested'` row w/ requested role; owner/admin approve (trim role) / decline; collaborator cannot be admin, auto-suspend after 90d no login (cron + lastActiveAt). API tokens: `StoreApiToken{id,storeId,name,tokenHash,scopes,lastUsedAt,revokedAt}` owner-only create, shown once — only when a public API exists to scope.

**Phase 5 — Sign-in hardening.**
14. Per-store `requireSecureSignIn` setting (default on for admin+): password login for staff of such stores requires OTP step (reuse `issueOtp/verifyOtp`, purpose `staff-2fa`); TOTP later (`User.totpSecret` encrypted + recovery codes) if demanded. Session list deferred (tokenVersion global revoke already covers emergencies); on staff suspend/remove, bump that user's tokenVersion only if they own no stores and staff nowhere else — else requireStore already cuts store access.

**Tests (extend jan's list, run per phase):** staff token: export/discount/giftcard/subscriber/back-in-stock/funnel 403, price PATCH **and POST** 403/zeroed, order-status PATCH ok, subscriber emails hidden; support role: orders ok, products 403; accountant: analytics view ok, export 403; admin: invite staff ok, invite admin 403, remove admin 403, payments connect 403; owner: transfer ok + old owner now admin; expired invite 403, re-invite resets+resends, suspended staff 403 everywhere, last-admin demote 403; audit: role change/export/code-create appear in seller log with actor+store, staff sees only own rows, other store's rows never leak; route-coverage: every dashboard route file contains `can(`/`isOwnerAdmin`/`requireStoreRole` or allowlist comment.

## Not copying (deliberate)
Shopify plan seat limits + Plus-only org roles/SSO gating (all free all plans); WooCommerce plugin-paywall custom roles/audit (built-in free); POS roles until POS exists; demo store/seeding for testing (use real test accounts).
# 17 — Domains, SSL & General settings: Shopify + WooCommerce parity audit

Date: 2026-12-24. Scope: research + audit only, no code edits. No demo store, no secrets.
**Plan rule (applies to every row): all features free on all plans; free = 1 month only, then must buy. Never gate domains/SSL/settings by plan** (Shopify requires a paid plan to keep a Shopify-bought domain hosted and gates some domain features by plan — Storvia must not copy any gate; a domain *purchase* itself is a registrar cost, not a plan feature).

Sources (web, checked 2026-12-24):
- Shopify general/store details: https://help.shopify.com/en/manual/your-account/manage-orgs-and-stores/manage-store-details ; https://qubbit.com/blog/shopify-general-settings-fill-in-your-store-details ; https://vithemes.com/shopify-general-settings-guide-beginners/
- Shopify order processing: https://help.shopify.com/en/manual/checkout-settings/order-processing
- Shopify domains/SSL/email: https://we.inc/blog/shopify-custom-domain ; https://easystoretools.com/setup/connect-domain/ ; https://markenstart.net/en/ratgeber/shopify-domain-email-einrichten-deutschland.html ; https://eseospace.com/blog/shopify-domains-and-email/ ; https://stackapp.ai/guides/shopify-custom-domain
- WooCommerce general/currency/units: https://www.wplegible.com/guides/woocommerce-settings-explained/ ; https://support.modern-commerce.io/portal/en/kb/articles/configuring-woocommerce-settings ; https://savvy.co.il/en/blog/woocommerce/create-virtual-online-store-with-woocommerce/ ; https://sharjeeltahir.com/blog/woocommerce-setup-guide.html

Jan specs audited: `~/workspace/side-chats/1da6e9fb-7bef-4758-a43b-fc42d71e507b/shared/domain-routing.md` (batch 11: host middleware, Vercel attach + SSL, canonical 301, unknown-host 404, no Pro gate), `settings-search-discounts.md`, `staff-roles-settings.md` (domains/billing/payments = owner only).

Status key: **integrated** = works end-to-end · **partial** = exists but incomplete/dead/misleading in a real path · **missing** = no code · **spec-only** = jan text, no implementation.

## Verdict in one paragraph

Storvia is closer than jan's batch-11 audit feared — connect + DNS-verify + host-rewrite middleware now exist and are **not plan-gated** — but a seller can still end at a dead end: **nothing attaches the verified domain to the Vercel project, so no SSL certificate is ever provisioned by Storvia and the domain will not serve unless the platform owner adds it by hand in Vercel** (jan's P0-6 is only half-fixed: routing yes, hosting/SSL no). Around that core: only **one** domain per store, no www↔apex pair, no primary-domain concept or canonical 301, unknown hosts fall through to the platform homepage instead of 404, TXT-only verification marks a domain "verified" that cannot receive traffic, and the advertised `<slug>.storvia.app` subdomain has no evidenced wildcard DNS/certificate behind it. General settings look broad (name, contact, address, currency, timezone, pause, delete, search) but several fields are **stored-and-ignored** (timezone is never read outside the form; currency is a symbol list duplicated in theme + settings + markets with three different vocabularies), and Shopify/Woo staples are absent: structured address (state/postal/legal entity), unit system + weight/dimension units, currency formatting, order-ID prefix/suffix, selling/shipping-location restriction as a general setting, default customer location/geolocation, per-store language, store password, transfer ownership, and order-processing defaults (auto-fulfill/archive).

## Feature table

### A. Platform address (the free subdomain / slug)

| # | Feature (S=Shopify, W=Woo) | Status | Priority | Evidence in Storvia |
|---|---|---|---|---|
| A1 | Free platform address per store (`*.myshopify.com`; W: host subdomain) | partial | **P0** | Canonical address is path `/s/<slug>` (`lib/store-domains.ts:37` `storeUrl`); UI also advertises `<slug>.storvia.app` (`components/domain-settings.tsx:18`, `storeSubdomain`) but `PLATFORM_DOMAIN` defaults to `storvia.app` (env `NEXT_PUBLIC_PLATFORM_DOMAIN`) with no wildcard-DNS/wildcard-cert evidence in repo — subdomain may not resolve at all |
| A2 | Change platform address (S: myshopify.com rename once free; W: site URL move) | partial | P1 | Rename works: `app/api/domains/route.ts` `rename-slug` + availability + suggestions (`lib/store-domains.ts` `slugAvailability`, reserved-slug list). But old `/s/<old>` links just break (API note admits it) — no redirect/alias table; and General form contradicts it: "Slug cannot change" (`components/store-settings-form.tsx` Store URL field) while Domains page renames |
| A3 | Slug availability check + suggestions, reserved names | integrated | — | `validateSlug`/`RESERVED_SLUGS`/`slugAvailability` in `lib/store-domains.ts`; rate-limited public check in `app/api/domains/route.ts` GET `?slug=` |
| A4 | Platform address always redirects to primary custom domain (S) | missing | P1 | No primary concept (B4); middleware explicitly skips `/s/` paths (`middleware.ts` storefront-host block), so `/s/<slug>` and custom domain serve duplicate content |

### B. Custom domains — connect, verify, serve

| # | Feature | Status | Priority | Evidence |
|---|---|---|---|---|
| B1 | Connect existing third-party domain, manual DNS (S: A `23.227.38.65` + AAAA + www CNAME `shops.myshopify.com`; W: point DNS at host) | partial | **P0** | One domain only: `customDomain/domainStatus/domainToken/domainVerifiedAt` in `Store.settings` JSON (`lib/store-domains.ts:54-55`, no Domain table). Instructions = CNAME → `stores.<PLATFORM_DOMAIN>` + TXT `_storvia-verify` (`dnsInstructions`). Apex gets invalid-CNAME-at-`@` instruction with ALIAS/ANAME note — many registrars can't; no A-record target offered |
| B2 | Automatic connection via registrar sign-in (S: Cloudflare/GoDaddy/IONOS auto-connect) | missing | P3 | No registrar integration anywhere |
| B3 | DNS verification before serving; unverified never routes (S/W) | partial | **P0** | `verifyDomainDns` accepts TXT token **or** CNAME match; middleware/`slugForHost` only resolve `domainStatus==='verified'`. Bug: TXT-only ⇒ "verified" with no traffic route. Bug: for `shop.example.com` verify checks `_storvia-verify.shop.example.com` but instructions say host `_storvia-verify` (root) — subdomain sellers following instructions never verify |
| B4 | Multiple domains per store + one **primary**, others 301-redirect to it (S core; W via host redirects) | missing | **P0** | Single `customDomain` string; no primary flag, no redirect logic in `middleware.ts` |
| B5 | www ↔ apex pair auto-added + redirect to chosen version (S) | missing | **P0** | Connecting `example.com` does not claim/serve `www.example.com` (exact-host match in `slugForHost`); connecting www leaves apex dead |
| B6 | Subdomain of own domain as store address (`shop.brand.com`) (S+W) | partial | P1 | Allowed by `validateDomain`, but TXT-host bug (B3) and no www-pair logic |
| B7 | International domains/subdomains per market + hreflang (S Markets domains; W multilingual ext) | missing | P2 | Markets exist (`lib/markets.ts`) with no domain/language binding; `lib/seo.ts` locale hard-coded `en_US` |
| B8 | Domain status states: pending/connected/SSL pending/live + plain-language fix-it guidance (S) | partial | **P0** | Only `pending|verified|failed` (failed never set); UI shows raw status word + DNS table (`components/domain-settings.tsx:18,28`). No SSL state, no "live" state, no per-record detected-vs-expected check, no CAA/conflict guidance |
| B9 | Periodic re-check / health monitoring, alert if DNS breaks or cert expires (S re-checks; W host monitors) | missing | P1 | Verification is one manual button click; no cron re-verify (only cron in `vercel.json` is trial-reminders), verified flag never expires |
| B10 | Remove/disconnect domain (S+W) | partial | P1 | `remove-domain` clears settings fields, but nothing detaches from hosting (nothing attached it — C1), no confirmation, no warning that traffic/SEO stops |
| B11 | One domain = one store; claim/hijack protection, transfer between stores with re-verification (S: domain-on-another-store flow) | partial | P1 | `domainClaimedByOther` blocks reuse at any status — but a **pending claim squats forever** (no expiry/release), scans all stores' settings JSON; no transfer-to-another-Storvia-store flow, no proof-of-ownership reclaim |
| B12 | Owner-only domain changes + audit trail (S permissions; jan staff spec) | partial | P1 | API enforces store-owner/platform-owner (`app/api/domains/route.ts:30`) — stricter than page gate owner/admin (`settings/domains/page.tsx`), so an admin sees the page but every action 403s. No audit log entry for domain changes |
| B13 | Host-based serving of storefront on custom domain, path/query preserved (S+W) | integrated | — | `middleware.ts` rewrites non-platform host → `/s/<slug><path>` via cached `/api/domains/resolve` (5-min cache, negative caching); only verified domains resolve |
| B14 | Unknown/unverified host = 404, never another store/platform (jan batch 11) | **missing (bug)** | **P0** | If slug lookup returns null, middleware falls through to `NextResponse.next()` — unknown domain serves the **Storvia platform homepage**, not 404. Spec-only in jan batch 11 |
| B15 | Dashboard/auth stay on platform host; custom-host `/dashboard` redirects to platform (jan batch 11; S admin separate) | partial | P1 | `platformPath` regex excludes dashboard/login/etc. from rewrite, so they serve **on the custom domain** (session cookie set on seller's domain) instead of redirecting to platform host |
| B16 | Canonical URLs/SEO/sitemap/OG use primary custom domain when live (S+W) | missing | **P0** | `lib/seo.ts` + `lib/site-url.ts` always use platform `NEXT_PUBLIC_APP_URL`; canonical/OG/sitemap never use the store's domain ⇒ duplicate-content split jan batch 11 warned about. Spec-only |
| B17 | Checkout/session/cart correct on custom host (cookies host-scoped, success URLs) (S+W) | partial | P1 | Rewrite serves checkout, but payment success URL is built as `${origin}/s/${slug}/confirmation…` (`app/api/s/[slug]/checkout/route.ts:98`) — leaks slug path on custom domain; no host-scoping test evidence |

### C. SSL / HTTPS

| # | Feature | Status | Priority | Evidence |
|---|---|---|---|---|
| C1 | Free auto-provisioned TLS cert for every connected domain, auto-renewal (S: Let's Encrypt/Google, ≤48h, "SSL pending"; W: host Let's Encrypt) | **missing** | **P0** | Grep `vercel` domain API / cert provisioning in app/lib: none. No attach-on-verify, no detach-on-remove, no cert status. Jan batch 11 spec-only. **This is the dead-end: verified ≠ live** |
| C2 | SSL status shown to seller (pending/active/failed + reason: CAA, proxy, wrong record) (S) | missing | **P0** | No SSL field in domain state or UI (B8) |
| C3 | Force HTTPS redirect http→https, HSTS (S+W) | partial | P1 | Platform host: `next.config.mjs` HSTS `max-age=63072000; includeSubDomains`, CSP `upgrade-insecure-requests` in prod. Custom domains: depends entirely on manual Vercel setup; HSTS `includeSubDomains` on platform domain is dangerous if `*.storvia.app` subdomains (A1) aren't all HTTPS-ready |
| C4 | Bring-your-own certificate (W yes via host; S explicitly no) | missing | P3 | Acceptable to match Shopify (no BYO) **once C1 works**; document as deliberate |
| C5 | Mixed-content protection (S auto; W plugin) | partial | P2 | CSP `upgrade-insecure-requests` + img-src https/data/blob (`next.config.mjs`); merchant http image URLs in sections may still break — no checker/report |
| C6 | Security headers baseline (S/W host) | integrated | — | `next.config.mjs`: nosniff, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy, COOP, CSP allowlist |
| C7 | Wildcard cert for platform subdomains (S myshopify.com) | missing | P1 | Tied to A1; no evidence `*.storvia.app` exists |

### D. Buy / transfer / DNS management / email on domain

| # | Feature | Status | Priority | Evidence |
|---|---|---|---|---|
| D1 | Buy new domain in-admin, auto-configured DNS+SSL, WHOIS privacy, auto-renew (S: 500+ TLDs; W: via host/registrar) | missing | P2 | No registrar/reseller integration. Registrar fee is pass-through cost, not a plan gate — must stay available on all plans incl. trial |
| D2 | Transfer domain in (auth code, unlock, 60-day rule) / transfer out (S+W) | missing | P2 | No transfer flow; also needed before store deletion so sellers don't lose a bought domain (once D1 exists) |
| D3 | DNS record editor for platform-bought domains (A/AAAA/CNAME/MX/TXT/SRV/CAA, TTL) (S; W host zone editor) | missing | P2 | Only two instruction rows shown for connected domains; sellers edit DNS at their registrar (fine for connect-only model) |
| D4 | Email forwarding addresses on bought domain, ≤100 (S; W host forwarders) | missing | P2 | No forwarding; no guidance UI pointing to registrar/host forwarding |
| D5 | Real mailbox guidance + MX preservation warning when connecting (S+W) | missing | P2 | Connect flow never warns "don't touch MX/TXT" — seller can break their email following DNS steps |
| D6 | Sender-email domain authentication SPF/DKIM CNAMEs + DMARC TXT, verification state, no-rewrite of From when authenticated (S; W SMTP plugin + DNS) | missing | **P1** | Grep SPF/DKIM/DMARC in app/lib/components: zero. Store email is a free-text setting (`lib/store-settings.ts` `email`) with format check only; order mail sends from platform identity — deliverability/branding gap, Gmail/Yahoo bulk-sender rules since Feb 2024 |
| D7 | Domain expiry/renewal reminders (S/W registrar) | missing | P3 | Only relevant once D1 exists; for connected domains, a "your registrar renews this" note is absent |
| D8 | Subdomain creation for other services (`blog.`, `mail.`) on bought domain (S DNS editor; W host) | missing | P3 | Falls out of D3 if built |

### E. General settings — identity & contact

| # | Feature | Status | Priority | Evidence |
|---|---|---|---|---|
| E1 | Store name (S+W site title), editable anytime, propagates to storefront/emails/policies | integrated | — | `Store.name` (prisma), edited in `components/store-settings-form.tsx` General; name change doesn't change slug (matches S) |
| E2 | Store contact email (required, customer-facing) vs account email vs sender email — three distinct fields (S; W admin email + From) | partial | P1 | One `settings.email`, optional, format-validated only (`lib/store-settings.ts` `validateStoreSettings`); no required-ness, no verification, no separate sender/reply-to (see D6), notifications seller-email lives elsewhere |
| E3 | Store phone (S+W) | integrated | — | `settings.phone`, digit-count validated; plus WhatsApp field (Storvia extra, good for PK) |
| E4 | Structured store address: company, street, city, **state/province, postal code**, country (S+W; used for tax/shipping/policies/invoices) | partial | **P1** | Free-text `address` + `city` + free-text `country` (default Pakistan) in `lib/store-settings.ts`; no state/postal/company/legal-name fields ⇒ tax-by-region, shipping zones, invoices can't use it structurally |
| E5 | Business/legal details: legal entity name, business type, registration/tax ID, business representative, store country locked to entity (S Business details; W via tax settings) | partial | P1 | Only `taxId` (in tax section, "shown on invoices"); no legal name/type/registration; country is free text and can contradict Markets ISO countries (`lib/markets.ts` COUNTRIES) |
| E6 | Store description / category (W tagline; S via theme/SEO) | integrated | — | `Store.category` (fixed list `STORE_CATEGORIES`) + `description`, General form |
| E7 | Store assets: logo + favicon/social-share image in General (S Store assets; W Site Identity/customizer) | partial | P2 | Logo exists in header/theme editor (`lib/header-footer.ts` `logoImage/logoText/logoWidth`), not General; favicon is platform `/logo.webp` for all (`lib/seo.ts:155` icons) — seller storefronts share Storvia favicon |
| E8 | Homepage SEO title/meta description (S preferences; W SEO plugin) | integrated | — | `seoTitle/seoDescription` + social URLs in form SEO section; validated https |

### F. General settings — defaults & formats

| # | Feature | Status | Priority | Evidence |
|---|---|---|---|---|
| F1 | Store currency (single pricing currency, ISO) set before first sale; change-after-orders warning (S+W) | partial | **P0** | Symbol list `STORE_CURRENCIES=['Rs','PKR','USD','$','EUR','€',…]` mixes symbols+ISO (`lib/store-settings.ts:11`); duplicated as `theme.currency` (`lib/utils.ts`) and per-market ISO (`lib/markets.ts`, maps `Rs→PKR`); order currency comes from market, default `PKR` (prisma). Three sources of truth, no change-after-orders guard |
| F2 | Currency formatting: position L/R±space, thousand/decimal separators, decimals (W explicit; S currency-format templates incl. HTML/without-decimals) | missing | P1 | Money rendered ad hoc: `` `${currency} ${Math.round(n).toLocaleString()}` `` (`lib/free-shipping.ts:25`) and scattered `toLocaleString()` — locale of server/browser decides grouping; PKR 0-decimals vs USD 2-decimals not seller-controlled |
| F3 | Timezone (orders/analytics/sale & coupon schedules recorded in it) (S+W) | partial — **dead** | **P0** | Stored + 12-option list (`STORE_TIMEZONES`, default Asia/Karachi) but grep shows **no reader** outside `lib/store-settings.ts`/form/nav — dates render in server/browser TZ. Seller changing it changes nothing |
| F4 | Unit system metric/imperial + default weight unit kg/g/lb/oz (S; W weight+dimension units) | missing | **P1** | No unit fields; Product/Variant have no weight/dimensions at all (prisma) ⇒ per-kg shipping dead (parity 10 B7), no dimension unit cm/in |
| F5 | Date/time format, first day of week (W WP General; S locale-derived) | missing | P2 | No setting; formatting scattered |
| F6 | Store language / locale + RTL (S store language + Markets languages; W site language) | partial | P1 | Platform i18n en/ur + RTL exists (`lib/i18n.ts`, cookie toggle) but it's a visitor/platform preference, not a per-store default; storefront language not seller-set, no per-market language (B7) |
| F7 | Order ID format prefix/suffix around sequential number, start 1001 (S; W sequential-order-number ext) | missing | P1 | Number is `'SV-'+Date.now().toString(36)+random` (`app/api/s/[slug]/checkout/route.ts:89`) — unguessable (good for tracking) but not sequential/branded; no prefix/suffix setting; uniqueness is global (`Order.number @unique`) not per-store |
| F8 | Selling locations: all / specific / all-except countries (W; S Markets) | partial | P1 | Only via Markets configuration; no General-level restriction, and without Markets any country can order (parity 10 A7) |
| F9 | Shipping locations: ship-to = sell-to / specific / disable shipping (W; S shipping zones) | partial | P1 | Zones + markets cover part; no "disable shipping" (digital-only) switch, no General-level control |
| F10 | Default customer location: none / shop country / geolocate (+IP cache) (W; S Markets auto-redirect) | missing | P2 | No geolocation; market selection is manual/default only |
| F11 | Enable taxes toggle revealing Tax settings (W; S tax settings always) | integrated | — | `taxEnabled` + inclusive/on-shipping/region rates (`lib/tax-settings.ts`, form tax section); separate Taxes settings page in nav |
| F12 | Enable coupons toggle (W; S discounts always) | partial | P3 | Discounts exist; no master on/off to hide coupon field at checkout |
| F13 | Order processing: auto-fulfill line items / manual / partial; require confirmation step; auto-archive paid+fulfilled & fully-refunded (S General) | missing | P2 | No fulfillment/archiving settings; order status flow is manual-only |
| F14 | Settings search + section nav (S admin search; W tabs) | integrated | — | `components/settings-nav.tsx` searchable nav (General/Markets/Payments/Checkout/Shipping/Taxes/Domains/Notifications/Staff/Billing) + in-form section search (`store-settings-form.tsx`) — matches jan settings-search spec |
| F15 | Unsaved-changes/dirty state, save confirmation (S save bar; W save button) | integrated | — | Dirty detection + "You have unsaved changes" + saved message in form; domain actions save immediately with status message |

### G. Store lifecycle in/near General

| # | Feature | Status | Priority | Evidence |
|---|---|---|---|---|
| G1 | Pause storefront with message, checkout blocked, track-order still works (S Pause-and-Build/password; W coming-soon) | partial | P1 | `storeOpen/pausedMessage` (`lib/store-settings.ts`), enforced in `app/s/[storeSlug]/layout.tsx:15` + `lib/tenant.ts:37`. But layout replaces **whole** storefront incl. order tracking — jan batch 11 requires track-existing-order while paused; no scheduled reopen |
| G2 | Password-protect storefront pre-launch with visitor message (S Online Store preferences; W coming-soon plugins) | missing | P2 | Pause is all-or-nothing; no password bypass for preview sharing |
| G3 | Transfer store ownership to another user/org (S General > Transfer store; W change admin email/owner) | missing | P2 | Owner is `Store.ownerId`; no transfer invite/accept flow (staff roles exist, ownership doesn't move) |
| G4 | Close/delete store with confirm + data-export warning + domain-transfer-out warning (S cancel plan; W delete site) | partial | P1 | Delete exists: type-slug-to-confirm danger zone + DELETE API (form). No pre-delete export prompt, no domain warning (B10/D2), no grace/undo, no "close but keep data" state distinct from pause/suspend |
| G5 | Store activity log / resources / keyboard shortcuts (S General > Resources) | partial | P3 | `AuditLog` model exists (prisma) but no seller-facing activity view in General; no resources section |
| G6 | Plan display in General with correct billing state (S Plan settings) | partial | P2 | Read-only plan field says "Plans are assigned by the platform owner" — stale copy vs self-serve billing/trial (`lib/plan-state.ts`, `lib/plans.ts` "Everything included"); trial-end date not shown in General |
| G7 | **No plan gating** of domains/SSL/general features; free = 1 month then must buy | integrated | — | Domain API has no plan check; `lib/plans.ts` productLimit 0=unlimited, features "Everything included"; `lib/plan-state.ts` trialing = free month + grace. Keep it that way in every fix below — including D1/D4/D6 (registrar/mail costs are pass-through, never plan features) |

## Bugs / contradictions found (fix regardless of parity)

1. **Verified ≠ live (P0):** C1 — no Vercel attach ⇒ no cert, no serving, seller told "verified".
2. **Unknown host serves platform homepage (P0):** B14 — spec (jan 11) says plain 404.
3. **TXT instruction/verify mismatch for subdomains (P0):** B3 — `_storvia-verify` vs `_storvia-verify.<sub>`.
4. **TXT-only verification (P0):** B3 — ownership proof without traffic route must be separate states: `ownership-verified` vs `live`.
5. **Pending claim squats domain forever (P1):** B11 — add claim expiry (e.g. 7 days unverified ⇒ release) + reclaim flow.
6. **Admin sees Domains page, API 403s (P2):** B12 — align page gate to owner-only (jan staff spec) or allow admin.
7. **"Slug cannot change" vs rename works (P2):** A2 — fix copy; add old-slug 301 alias.
8. **Timezone + currency-symbol settings are dead/duplicated (P0/P1):** F3/F1 — wire or remove; never show a setting that does nothing (everything-working rule).
9. **HSTS includeSubDomains before wildcard subdomain HTTPS proven (P1):** C3/A1.
10. **Paused store blocks order tracking (P1):** G1 vs jan batch 11.

## Exact minimal implementation plan

Order = seller-visible dead-ends first. All steps free on all plans; trial stays 1 month (`lib/plan-state.ts` untouched). No demo store. Settings stay in Settings (minimal text, no explanations under buttons).

**Phase 1 — Make a connected domain actually live (P0, jan batch 11 completion)**
1. `lib/vercel-domains.ts` (server-only, env token/project id, never client): `attachDomain(domain)`, `detachDomain(domain)`, `domainStatus(domain)` via Vercel Domains API; idempotent (already-attached = ok).
2. Domain state machine in settings JSON (no migration yet): `none → pending-dns → ownership-verified → provisioning-ssl → live | failed(reason)`. `verify-domain` requires **both** ownership (TXT) **and** routing (CNAME/ALIAS detected) before attach; fix TXT host instruction to `_storvia-verify.<full-domain>` host part. On routing-verified: attach apex **and** www (B5), poll status in `GET /api/domains` (and trial-reminders cron piggyback for re-check B9), store `sslStatus`, `liveAt`.
3. `remove-domain`: detach both hosts first, then clear; confirm dialog in UI. Claim expiry: pending >7d auto-released on next claim attempt (B11).
4. Middleware: unknown non-platform host ⇒ plain 404 page (never platform home); custom-host platform paths (`/dashboard,/login,/owner…`) ⇒ 301 to platform host (B15); `/s/<slug>` on platform host ⇒ 301 to primary domain when `live` (A4/B4-minimal: single domain + its www/apex twin, twin 301s to chosen primary; primary choice = apex/www toggle in UI).
5. Canonical: `lib/seo.ts`/`lib/site-url.ts` take store primary domain when live (pass through storefront layout metadata, sitemap, OG, checkout success URL B17 — drop `/s/<slug>` prefix on custom host).
6. UI (`components/domain-settings.tsx`): one status line only — Waiting for DNS / Setting up SSL / Live / Problem: <one-line fix> — plus detected-vs-expected per record and CAA note (`letsencrypt.org` must be allowed) when SSL stalls >1h. Remove subdomain advertisement until wildcard DNS+cert verified in prod, or prove it and keep (A1/C7 decision by owner env, not code guess).
7. Tests: verified+attached serves home/product/checkout with valid cert; unverified/unknown 404; twin+`/s/` 301 to primary; dashboard on custom host 301s to platform; paused store on domain shows paused page but `/track` works (G1 fix in layout: exempt track route); remove detaches.

**Phase 2 — General settings that do something (P0/P1)**
8. Timezone: single formatter `lib/store-time.ts` using `settings.timezone` for dashboard orders/analytics/emails; expand list to full IANA via `Intl.supportedValuesOf('timeZone')`. (F3)
9. Currency: migrate settings currency to ISO code (map `Rs/$/€/£` → `PKR/USD/EUR/GBP` on read), delete `theme.currency` as source (derive from settings), warn + require confirm when changing after first order exists. Add format fields `currencyPosition, thousandSep, decimalSep, decimals` with one `formatMoney(settings, amount)` used storefront/cart/checkout/emails/invoices; defaults from ISO (PKR: left-space, `,`, `.`, 0). (F1/F2)
10. Structured address: add `company, state, postalCode` + country as ISO select (reuse `lib/markets.ts` COUNTRIES); keep free-text address line. Add `legalName, businessType, registrationId` beside existing `taxId`. (E4/E5)
11. Units: `unitSystem, weightUnit, dimensionUnit` in settings; `weightGrams, lengthMm…` nullable columns on Product/Variant (one Prisma migration) feeding per-kg shipping (closes parity-10 B7) and product page display. (F4)
12. Order ID: `orderPrefix, orderSuffix` settings + per-store sequence counter (atomic increment in checkout tx), display `PREFIX1001SUFFIX`, keep internal unguessable token for tracking links if needed; backfill counter from order count. (F7)
13. Contact split: `contactEmail` (required, verified by OTP link), `senderEmail`+`replyTo` (defaults contact), account email stays on User. Sender-auth panel: show SPF/DKIM/DMARC records to add + verify button reusing DNS TXT/CNAME checks (D6) — records depend on mail provider; if provider can't DKIM-sign per-domain, state that plainly instead of fake UI.

**Phase 3 — Parity completeness (P1/P2)**
14. Multi-domain: promote settings JSON to `StoreDomain` table (`domain unique, storeId, isPrimary, status, sslStatus, verifiedAt`) — only now, when >1 domain + per-market domains (B4/B7) are built; migrate existing single domain in. Per-market domain/subfolder + hreflang with Markets.
15. Selling/shipping locations + default customer location (none/shop/geolocate) in General, enforced at checkout independent of Markets (F8–F10); coupons master toggle (F12); order-processing defaults auto-fulfill/auto-archive/confirmation (F13).
16. Store password + preview link (G2); transfer ownership invite/accept with re-auth (G3); close-store flow with export + domain warnings + 30-day restore (G4); per-store favicon/social image in General (E7); per-store default language wired to i18n (F6); date format (F5).
17. Buy/transfer domain (D1/D2) only with a registrar reseller API + pass-through pricing shown upfront, WHOIS privacy, auto-renew toggle, DNS editor (D3), email forwarding (D4), expiry reminders (D7) — all plans, trial included; until then, connect-only with honest copy + MX-preservation warning (D5) in Phase 1 UI.

**Explicitly not copying:** Shopify plan-gating of domains/SSL, paid Pause-and-Build, BYO-cert ban as a *feature* (C4 is fine only because C1 is free/automatic), WooCommerce's host-dependent SSL lottery (Storvia provisions it).
# 18 — Reviews, Loyalty & Wishlist: Shopify + WooCommerce parity audit

Date: 2026-12-24. Scope: research + audit only, no code edits, no demo store.
Rule applied throughout: **every feature below is free on all Storvia plans;
the free plan itself lasts 1 month, then the seller must buy a plan** — no
feature is gated behind a higher plan. "App on/off" below means the seller's
own install toggle (`lib/apps.ts` `hasApp`), which is correct and must stay
plan-independent.

Status key: **integrated** = wired end-to-end in code · **partial** = some
layers exist, a user-visible path is missing/broken · **missing** = no code ·
**spec-only** = described in `enhancements*/`, `modules/`, `complete1000/` or
jan's shared specs but not in `app/ components/ lib/ prisma/`.
Priorities: P0 = broken promise / money or trust bug · P1 = core parity ·
P2 = competitive · P3 = nice-to-have.

## Sources (web research, Dec 2026)

- Shopify reviews apps (Judge.me/Yotpo/Loox-class; checked ProofBoost,
  Veristar, Evlop, Classic Ratings, TrueView, Froonze listings):
  https://apps.shopify.com/prod-veristar · https://apps.shopify.com/evlop-reviews ·
  https://apps.shopify.com/classic-ratings · https://www.froonze.com/froonze-shopify-product-reviews-app
- Shopify loyalty: Shopify has **no native points/tiers/referrals** (Dec 2026);
  native pieces are store credit, segments, segment discounts, Flow, Messaging
  birthday/VIP emails; Smile/Rivo/BON/LoyaltyLion add points, VIP tiers,
  referrals, widgets, POS: https://www.loyaltykit.dev/blog/does-shopify-have-a-loyalty-program/ ·
  https://ecomify.net/blogs/guides/shopify-loyalty-apps
- Shopify wishlist apps (WishBox, Wishlist+, Swym-class): guest lists, login
  sync, multiple named lists, share links, variant/qty, save-for-later,
  back-in-stock/price-drop/low-stock/reminder emails, demand analytics:
  https://apps.shopify.com/wishbox · https://tlxapps.com/pages/wishlist
- WooCommerce core reviews: enable per store/product, verified-owner label /
  verified-only, required stars, moderation approve/unapprove/reply/spam/trash,
  review-request email + "Review your order" page (beta):
  https://woocommerce.com/document/product-reviews/
- WooCommerce Reviews Pro / YITH Advanced Reviews: photo/video, Q&A/comments,
  helpful votes, flagging + auto-hide threshold, title/attachments, edit own
  review, featured/helpful pinning, sort/filter, reports, reCAPTCHA:
  https://woocommerce.com/document/woocommerce-product-reviews-pro/ ·
  https://docs.yithemes.com/yith-woocommerce-advanced-reviews-1-x/category/settings/
- WooCommerce loyalty (official Points & Rewards, YITH, WPLoyalty, MyRewards,
  Loyalty Press): earn per spend/product/category, signup/first-order/review/
  referral/birthday/daily-login, redeem cart discount/coupon/free product/free
  shipping, levels/roles, expiry, refund clawback, manual adjust, import/export,
  emails, per-product/category overrides: https://wordpress.org/plugins/woorewards/ ·
  https://woocommerce.com/document/points-and-rewards-for-woocommerce-by-wpgens/ ·
  https://woocommerce.com/document/loyalty-press-points-and-rewards/

Jan's shared specs (`~/workspace/side-chats/1da6e9fb-7bef-4758-a43b-fc42d71e507b/shared/`):
no dedicated reviews/loyalty/wishlist spec exists there — grep hits are only
"review" as in code-review notes, staff moderating review status
(`STORVIA-COMBINED-BATCH.md:441`) and account wishlist mentioned in passing
(`STORVIA-COMBINED-BATCH.md:1880`). So nothing below is "jan spec-only" except
where noted; `enhancements*/modules/` mentions were not treated as evidence of
integration.

## Current Storvia shape (evidence)

- Apps catalog has exactly three relevant toggles: `reviews`, `wishlist`,
  `loyalty` (+ separate `backinstock`) — `lib/apps.ts:5-14`. No plan check in
  `hasApp` — good, keep it that way.
- Schema: `Review` (storeId, productId, authorName, authorEmail, rating, title,
  body, status default `"approved"`, createdAt) `prisma/schema.prisma:252-266`;
  `Customer.points Int @default(0)` `:146`; `GiftCard` `:206-217`;
  `Discount` `:191-205`. **No** Wishlist, PointsLedger, Referral, ReviewMedia,
  Question, StoreCredit model.
- Reviews core is real: `lib/reviews.ts` (summary/distribution/recommend %,
  verified-buyer set from non-cancelled/refunded orders, email never leaked),
  `app/api/s/[slug]/reviews/route.ts` (GET filter/sort/paginate, POST
  rate-limited, one-per-email-per-product update, verified→approved else
  pending), `components/reviews-section.tsx`, product page + stars +
  JSON-LD aggregateRating (`app/s/[storeSlug]/product/[id]/page.tsx:25-66`,
  `lib/seo.ts:310-355`), collection stars (`components/product-card.tsx:12-13`),
  dashboard moderation via generic Crud (`app/dashboard/[storeSlug]/content/page.tsx:5-22`,
  status whitelist in `app/api/dashboard/[slug]/[resource]/[id]/route.ts:81`).
- Loyalty is **half-wired**: `lib/loyalty.ts` has config (earnPer/pointValue/
  minRedeem/maxRedeemPercent in `Store.settings.loyalty`), tiers, quote,
  atomic `redeemPoints`, manual `adjustPoints`; APIs exist
  (`app/api/s/[slug]/loyalty/route.ts`, `app/api/dashboard/[slug]/loyalty/route.ts`).
  But checkout **ignores the config and never redeems**: earn is hardcoded
  `Math.max(1, Math.floor(total/100))` after order creation, outside the order
  transaction, errors swallowed — `app/api/s/[slug]/checkout/route.ts:121-122`.
  Checkout schema has no points field (`:3-5`). No UI calls either loyalty API
  (grep: only the two route files reference them); dashboard app card just
  links to Customers (`components/apps.tsx:12`). Product badge also hardcodes
  /100 (`app/s/[storeSlug]/product/[id]/page.tsx:60`).
- Wishlist is **browser-only**: `components/wishlist.tsx` localStorage
  `storvia-wishlist-{slug}`, heart on product cards, header count
  (`components/store-chrome.tsx:23,43-54`), wishlist page reconciles against
  live catalog (current price/stock, prunes deleted, price-drop badge vs saved
  price, move one/all to cart, clear+undo) `app/s/[storeSlug]/wishlist/page.tsx`.
  No server model, no account sync, no share, no variant/qty (move-to-cart
  always `variant:''`, qty 1 — will fail/ambiguate for multi-variant products,
  cf. checkout "Choose a variant" guard).

---

## A. Reviews

| # | Feature (Shopify/Woo) | Status | Evidence | Pri |
|---|---|---|---|---|
| A1 | Star rating + title + body review on product page | integrated | schema:252; reviews-section.tsx; POST route | — |
| A2 | Enable/disable reviews per store | integrated | `hasApp 'reviews'` gate in API + product page | — |
| A3 | Enable/disable per product (Woo core) | missing | no product flag in schema | P2 |
| A4 | Average, count, distribution bars, recommend % | integrated | `lib/reviews.ts reviewSummary`; section UI filter by stars | — |
| A5 | Stars on collection/search cards | integrated | product-card.tsx:12-13 (needs reviews included by caller) | — |
| A6 | Sort newest/oldest/highest/lowest; filter by rating; pagination/load-more | integrated | reviews route GET; reviews-section | — |
| A7 | Sort by most-helpful / with-media / verified-first | missing | no helpful/media fields | P2 |
| A8 | Verified-buyer badge | integrated | `verifiedBuyerEmails` (excl. cancelled/refunded), publicReview | — |
| A9 | Verified-only reviewing option (Woo) | partial | unverified allowed but held pending; no seller setting to require verified | P1 |
| A10 | Moderation queue approve/hold/hide | integrated | content page + resource route status whitelist | — |
| A11 | Auto-approve rules (≥N stars, verified, keyword blocklist) | partial | verified auto-approves hardcoded; no seller rules/keywords | P1 |
| A12 | Spam protection (rate limit) | integrated | 3/hr per product+email, route POST | — |
| A13 | CAPTCHA / AI spam & sentiment moderation | missing | no captcha anywhere in review path | P2 |
| A14 | One review per buyer per product; resubmit updates | integrated | POST existing-email update | — |
| A15 | Edit/delete own review from account (Woo/YITH) | missing | update only by re-posting with same email (impersonation-safe only via pending) | P2 |
| A16 | Merchant reply public/private to review | missing | no reply field/UI | P1 |
| A17 | Photo reviews | missing | no media field/upload in schema or form | P1 |
| A18 | Video reviews / shoppable UGC widgets | missing | — | P3 |
| A19 | Review request email after fulfilment/delivery + reminder | missing | no review-request sender; mailer/templates exist for orders only | P1 |
| A20 | "Review your order" page: review all items in one submission, variant shown, skip, prefill update (Woo beta) | missing | — | P1 |
| A21 | One-tap star rating in email; WhatsApp/SMS request | missing | — | P2 |
| A22 | Incentive for review (discount/points, photo bonus) with disclosure | missing | no hook to Discount/loyalty | P2 |
| A23 | Product Q&A with voting + merchant/AI answer | missing | FAQ section is seller-authored only (`components/faq-section.tsx`) | P2 |
| A24 | Helpful up/down votes; report inappropriate + auto-hide threshold | missing | grep `helpful` = 0 hits | P2 |
| A25 | Featured/pinned reviews; testimonial carousel / review wall / all-reviews page | partial | seller-typed testimonials section exists (`lib/testimonials.ts`, layout grid/carousel/list) but not fed by real approved reviews; no all-reviews page | P1 |
| A26 | Store/brand reviews (not per product) | missing | Review.productId required | P2 |
| A27 | Google rich snippets JSON-LD aggregateRating + reviews | integrated | lib/seo.ts:338-355, only when app on, real data only | — |
| A28 | Google Shopping product-ratings feed; review syndication | missing | — | P3 |
| A29 | Import reviews CSV / from Judge.me/Yotpo/Loox/Woo; export CSV | missing | product CSV exists (`lib/product-csv`), no review CSV | P1 |
| A30 | Custom review questions (fit/quality scales) + filter by answer | missing | — | P3 |
| A31 | AI summary / topic filters / ask-the-reviews | missing | — | P3 |
| A32 | Review analytics (rating trend, response rate, per-product) | partial | content page shows totals/avg/distribution only | P2 |
| A33 | Bulk moderation, search/filter admin by product/rating/status, edit review | partial | generic Crud list + status only (`reviews:['status']`); no bulk/search/edit body | P1 |
| A34 | Block reviewer / blocklist for requests; flag email to seller on new/flagged review | missing | no notification on new pending review | P1 |
| A35 | Variant-level review display ("Size: M") | missing | no variantId on Review | P2 |
| A36 | Translation of reviews / multi-language widget | missing | — | P3 |
| A37 | Widget styling to theme (colors, layout list/grid/carousel) | partial | accent prop passed; single layout | P2 |
| A38 | Default status safety | partial | schema default `"approved"` — API overrides, but any other insert path publishes instantly; flip default to `pending` | P1 |

## B. Loyalty, points, referrals, store credit

| # | Feature | Status | Evidence | Pri |
|---|---|---|---|---|
| B1 | Earn points per amount spent | partial | checkout hardcodes 1/100 of **total** (incl. shipping/tax/COD fee, after gift card) :121; config `earnPer` ignored | P0 |
| B2 | Merchant-configurable earn/redeem rules | partial | `lib/loyalty.ts loyaltyConfig` + dashboard API PUT, but **no dashboard UI** and checkout/product badge ignore it | P0 |
| B3 | Redeem points at checkout (cart discount) | **missing in checkout** | `redeemPoints`/`quoteRedemption` exist, quote API exists, checkout schema/totals never call them; no checkout UI | P0 |
| B4 | Balance in customer account | integrated | customer-account.tsx:92, account API points | — |
| B5 | Balance lookup widget / loyalty hub page (ways to earn/redeem, history) | partial | GET balance by email exists; no storefront UI; email-only lookup leaks balance/tier to anyone who knows an email (rate-limited only) | P1 |
| B6 | Points history/ledger (earn/redeem/adjust/expire with reason, order link) | missing | only `Customer.points` integer; adjust reason only in activity log | P0* |
| B7 | Manual adjust points (grant/clawback) | partial | API + `adjustPoints` floored at 0; no UI | P1 |
| B8 | Liability/overview report (outstanding points, top members) | partial | dashboard loyalty GET computes it; no UI | P1 |
| B9 | VIP tiers (Bronze/Silver/Gold) | partial | `tierFor` on **current balance** — redeeming demotes you; no tier perks, no seller-configurable thresholds/names, no progress-to-next-tier UI | P1 |
| B10 | Tier perks: earn multiplier, tier discount, free shipping, early access, segment pricing | missing | tiers are labels only | P2 |
| B11 | Earn for signup/account creation | missing | — | P1 |
| B12 | Earn for first order / every order flat bonus | missing | — | P2 |
| B13 | Earn for product review (photo bonus) | missing | reviews↔loyalty not connected | P2 |
| B14 | Earn for birthday; birthday reward email | missing | no DOB field on Customer; grep birthday = 0 | P2 |
| B15 | Earn for newsletter signup, social follow/share, daily login/visit streak | missing | Subscriber model exists, unconnected | P3 |
| B16 | Referral program: personal link/code, friend discount, referrer reward on friend's first paid order, anti-cheat (self-referral, same email/device), referral dashboard | missing | grep referral = 0 in app/components/lib/schema | P1 |
| B17 | Redeem as coupon code / free product / free shipping / gift card | missing | only (unwired) cart-value quote; Discount/GiftCard models exist to build on | P2 |
| B18 | Points expiry (per-earn-lot or inactivity) + expiry reminder email | missing | impossible without ledger (B6) | P2 |
| B19 | Earn timing: pending until paid/delivered; no earn on cancelled/refunded; clawback on refund/cancel/return | missing | earns immediately at order creation incl. COD unpaid + Stripe `awaiting_payment`; no clawback anywhere (grep points in order-status paths = 0) | P0 |
| B20 | Redemption reversal on cancel/refund (give points back) | missing | redemption itself missing (B3); design together | P0 |
| B21 | Per-product/category earn overrides; exclude sale items/categories; earn caps | missing | — | P2 |
| B22 | Min redeem / max % of subtotal caps | partial | in config+quote, unenforced until B3 lands | P1 |
| B23 | Store credit / cashback balance (Shopify native) separate from points | missing | GiftCard is bearer-code, not per-customer credit; no storeCredit field | P2 |
| B24 | Gift cards (adjacent, already present) | integrated | GiftCard model, checkout decrement in tx, dashboard CRUD owner/admin-only | — |
| B25 | Points value in customer currency / multi-market conversion | missing | pointValue is bare number; markets convert prices but not points | P2 |
| B26 | Emails: points earned/redeemed, tier up, balance reminder, referral invite | missing | no loyalty templates | P2 |
| B27 | Import/export points & members CSV; retroactive points for past orders | partial | customers CSV export includes points (`lib/customers-list.ts:52`); no import/backfill | P2 |
| B28 | POS earn/redeem | missing | no POS in Storvia at all (out of area; note only) | P3 |
| B29 | Idempotency / double-earn guard | partial | duplicate-order guard returns before earn, but earn is outside tx + `.catch(()=>{})` — crash between order and earn loses points silently; no per-order earn record to reconcile | P1 |
| B30 | Customer segments by tier/points for campaigns | partial | customers list sorts by points; segment export exists; no tier segment | P2 |

\* B6 is P0-adjacent: without a ledger, B18/B19/B20/B29 cannot be made correct.

## C. Wishlist

| # | Feature | Status | Evidence | Pri |
|---|---|---|---|---|
| C1 | Save/remove heart on product cards; header count; wishlist page | integrated | wishlist.tsx, product-card, store-chrome, wishlist page | — |
| C2 | Guest wishlist (no account) | integrated | localStorage by design | — |
| C3 | Add-to-wishlist button on product page (with selected variant) | partial | `components/storefront-apps.tsx:15` button exists; variant not stored | P1 |
| C4 | Variant + quantity + note per saved item; change in list | missing | WishItem = id/title/price/image only | P1 |
| C5 | Move to cart one / all; clear with undo; sold-out state; live price refresh; prune deleted | integrated | WishlistViewFull | — |
| C6 | Account wishlist synced across devices; guest→login merge | missing | no server model/API; lost on browser clear / other device | P1 |
| C7 | Multiple named lists; move items between lists; list privacy | missing | single list | P2 |
| C8 | Share list by link / email / social (gift lists) | missing | — | P2 |
| C9 | Save-for-later from cart | missing | no wishlist refs in cart components | P2 |
| C10 | Price-drop badge on wishlist page | integrated | savedPrice vs live price in WishlistViewFull | — |
| C11 | Price-drop / low-stock / reminder **emails** | missing | in-page badge only; no email capture on wishlist | P1 |
| C12 | Back-in-stock alert for saved sold-out items | partial | separate `backinstock` app + StockAlert + notify emails exist (`lib/back-in-stock.ts`, `app/api/s/[slug]/back-in-stock/route.ts`) but wishlist doesn't subscribe the shopper or link to it | P1 |
| C13 | Merchant analytics: most-saved products/variants, saves→orders conversion, demand/restock report, CSV | missing | server has no wishlist data at all (consequence of C6) | P2 |
| C14 | Wishlist reminder campaign / discount code in alert email | missing | depends C6+C11 | P2 |
| C15 | Recently-viewed / recommendations from wishlist | partial | `recently` app exists separately; no wishlist-based recs | P3 |
| C16 | Stock/price shown, add-all, empty state | integrated | wishlist page | — |

Cross-cutting: none of A/B/C is plan-gated in code today (only seller app
toggles) — keep it that way; the 1-month free-plan limit is a plan-state
concern outside this area and must not be implemented as feature gates here.

---

## Exact minimal implementation plan (in order)

### Step 1 — P0: make loyalty money-correct (no schema change first)
1. `app/api/s/[slug]/checkout/route.ts`: add `loyaltyPoints: z.number().int().min(0).optional()`
   to schema; if `hasApp loyalty` and points>0, load customer by email, run
   `quoteRedemption(balance, requested, subtotalMarket, loyaltyConfig(store))`,
   subtract value in minor units like gift card (cap at totalMinor), inside the
   existing `$transaction` call `redeemPoints(tx, customer.id, q.points)`
   (throws `LOYALTY` → 400 "Not enough points"), record redeemed points+value
   on the order note/`discount` split (add `Order.pointsRedeemed Int @default(0)`,
   `Order.pointsEarned Int @default(0)` — only schema change in this step).
2. Earn: replace hardcoded line 121-122 with config: base =
   subtotal − discount − pointsValue (exclude shipping/tax/COD fee/gift-card
   portion), `pointsForAmount(base, cfg)`; write `pointsEarned` on order;
   award **only when payment is captured** — for COD/bank transfer award on
   order status → delivered/paid transition, for Stripe on paid webhook/
   confirmation; until then `pointsEarned` is pending. (If status-transition
   hook is too big for one round: award at creation but implement clawback in
   step 2 same round — do not ship one without the other.)
3. Product badge (`product/[id]/page.tsx:60`) and docs (`app/docs/api/page.tsx:46`)
   use `loyaltyConfig` instead of /100.
4. Checkout UI: points input + "Use max" shown when loyalty app on and balance
   lookup (authenticated account email, not free-typed) ≥ minRedeem; show
   discount row in estimated total like gift card; server quote is authority.
5. Dashboard UI page `/dashboard/[slug]/loyalty` consuming existing API:
   config form (4 fields), liability + top members, manual adjust with reason.
   Point `components/apps.tsx:12` loyalty card at it. Same for reviews card →
   content page reviews anchor (currently links to products, apps.tsx:10).

### Step 2 — P0/P1: points ledger + lifecycle
6. Schema: `PointsEntry {id, storeId, customerId, delta, balanceAfter, reason
   (earn|redeem|adjust|expire|clawback|referral|review|signup|birthday),
   orderId?, expiresAt?, createdAt}` + index `(storeId,customerId,createdAt)`;
   backfill one `adjust` opening entry per customer with points>0. All
   mutations (earn/redeem/adjust/clawback) write entry + update
   `Customer.points` in same tx. `adjustPoints` gains reason param (already
   passed to activity log).
7. Order cancel/refund/return path: clawback `pointsEarned` (floor balance
   at 0, record shortfall in entry reason), restore `pointsRedeemed`.
   Partial refund: proportional clawback by refunded/subtotal.
8. Tier by **lifetime earned** (sum of positive earn/referral entries), not
   balance: add `Customer.lifetimePoints` maintained in same tx, `tierFor`
   reads it; thresholds/names move into `settings.loyalty.tiers[]` with
   current defaults; account page shows tier + progress to next.

### Step 3 — P1: reviews completion (small, mostly no schema)
9. Schema additions to `Review`: `reply String @default("")`, `repliedAt
   DateTime?`, `media String @default("")` (JSON array of image URLs, max 4,
   reuse existing product-image upload validation), `variantTitle String
   @default("")`, `helpful Int @default(0)`; flip `status` default to
   `"pending"`. Settings in `Store.settings.reviews`: `{verifiedOnly,
   autoApproveMinStars, keywordBlocklist[], requestDelayDays}`.
10. POST: enforce verifiedOnly, keyword→pending/spam, auto-approve rule;
    accept media URLs (validate host like product images). New
    `POST /api/s/[slug]/reviews/helpful` (rate-limited, one per email/IP hash).
11. Dashboard: reviews tab with search/filter (status/rating/product), bulk
    approve/hide, reply box, settings form; email seller on new pending
    review (reuse `sendMail` + notifications settings).
12. Review requests: on order delivered/paid + `requestDelayDays`, send one
    email per order (template in `lib/email-templates.ts`, signed token link
    to `/s/[slug]/review-order?token=…` listing order items incl. variant,
    multi-submit, skip, prefill existing) + one reminder after 7 days if no
    review; track `Order.reviewRequestedAt/reviewRemindedAt`. Token = HMAC of
    order id+email with existing auth secret pattern; never expose email.
13. Import/export: `GET/POST /api/dashboard/[slug]/reviews-csv` using
    `lib/product-csv` conventions; columns product handle/id, author, email,
    rating, title, body, date, status, verified flag; import defaults pending
    unless verified flag + seller confirms. All-reviews page
    `/s/[slug]/reviews` + testimonial section source option `source:'reviews'`
    pulling approved ≥4★ real reviews.

### Step 4 — P1: wishlist server sync + alerts
14. Schema: `WishlistItem {id, storeId, customerId?, email?, productId,
    variantId?, qty, listName @default("Wishlist"), savedPrice, createdAt,
    @@unique([storeId,customerId,productId,variantId,listName])}`; API
    `app/api/s/[slug]/wishlist` GET/POST/DELETE keyed by customer account
    session (reuse account auth); guest localStorage merges on login
    (union, keep earliest savedPrice). Storefront keeps localStorage as
    cache/offline layer — same `wishKey`, sync in background.
15. WishItem gains `variantId/variantTitle/qty`; move-to-cart uses them
    (fixes multi-variant failure); product-page button saves selected variant.
16. Alerts: on product price decrease / restock (hooks where price/stock
    already change: dashboard product update + inventory route, same places
    back-in-stock notify fires), email wishlist owners with email on file
    (opt-out link, max 1 alert/product/day); sold-out saved item shows
    "Notify me" wired to existing `subscribeStockAlert`. Merchant report:
    dashboard wishlist card = most-saved products + saves count (query
    WishlistItem groupBy) — no new analytics infra.

### Step 5 — P1/P2: referrals + earn actions + store credit
17. Referral: `Customer.referralCode` (unique per store, generated lazily),
    `settings.loyalty.referral {friendPercent|friendAmount, referrerPoints,
    minOrder}`; `?ref=CODE` captured to cookie/localStorage, applied at
    checkout as one-time friend discount (server-validated, first order for
    that email in store, not self-referral by email), referrer points credited
    via ledger when friend's order is paid/delivered; account page shows link
    + referred count/earned. Anti-cheat v1: email + first-order + paid-only.
18. Earn actions via ledger: signup points (account creation), review points
    (on approval, photo bonus), birthday (add `Customer.birthday` month/day
    only + daily cron route reusing existing cron pattern; reward once/year).
    All amounts in `settings.loyalty.earnActions`, default 0 = off.
19. Store credit: `Customer.storeCredit Float @default(0)` + ledger reuse
    (`reason:'credit'` entries with currency delta — or separate
    `CreditEntry` if mixing units is confusing; prefer separate), checkout
    application mirroring gift-card tx decrement, dashboard issue/adjust,
    refund-to-credit option. This is Shopify-native parity; points remain.
20. Points expiry: `settings.loyalty.expiryMonths` (0=never); earn entries get
    `expiresAt`; daily cron expires oldest lots first (FIFO against redeems),
    reminder email 14 days before. Only after ledger (step 2) exists.

### Step 6 — P2/P3 backlog (explicitly later)
Q&A model, store reviews, custom questions, AI summary/moderation,
Google Shopping ratings feed, video reviews, multiple named/shareable lists
(schema in step 4 already allows `listName`; add share token table then),
save-for-later from cart, per-product/category earn overrides, redeem-for-
free-product/shipping rewards catalog, tier perks (earn multiplier first —
one config field applied in earn calc), review translation, POS.

### Verification for each step
- Loyalty: concurrent checkout double-spend test (two parallel POSTs, balance
  never negative), redeem+cancel restores points, refund claws back, config
  change reflected in badge/checkout/earn, tier survives redemption.
- Reviews: unverified stays pending, verified auto-approves, keyword held,
  request email token cannot review another order's items, CSV round-trip.
- Wishlist: guest→login merge no duplicates, variant item moves to cart,
  price-drop email sent once, other store's items never leak (storeId scope).
- Confirm no plan check added anywhere: grep new code for plan/tier-of-plan
  gating; only `hasApp` seller toggles + plan-state (1-month free) elsewhere.
# 19 — Subscriptions, Digital Products & Bookings parity (Shopify + WooCommerce vs Storvia)

Date: 2026-12-24. Area owner: parity24/19. Audit only — no code edited.
Rules applied throughout: **every feature free on all plans; free period = 1 month, then seller must buy a plan** (no feature gates, no caps by plan — only abuse/storage quotas, identical for all plans); **no demo store / no seeded demo products, services or subscribers**; minimal-text UI, settings in Settings, everything server-enforced, smooth animation, universal (works for any country/currency the seller sells to).

## Verdict in one paragraph

None of the three areas is usable by a seller today. **Subscriptions** and **digital downloads** exist only as unshipped specs (`enhancements/083.md`, `enhancements/084.md`, duplicated as `enhancements2/034.md` + `085.md`, plus jan's `digital-bundles-fraud.md`); there is no model, route, dashboard page, storefront widget or cron for either in `app/`, `lib/`, `components/` or `prisma/schema.prisma`. **Bookings** do not exist at all — zero hits for booking/appointment/bookable in code, enhancements, or jan specs. What does exist and must not be confused with parity: newsletter `Subscriber` (email list, not product subscription), Storvia's own platform plan/trial billing (`Store.plan/planStatus/trialStartedAt`, `Payment/Invoice/CheckoutSession` — seller paying Storvia, not buyers subscribing to a store), gift-card codes (seller-issued, not a buyable product), a `Digital Products` store-category label, and public image uploads (unsafe for paid files). The structural blocker shared by all three is the product model: `Product` has no kind/type, no `requiresShipping`, no untracked-stock flag, so checkout always demands an address, always charges shipping, and always decrements stock — a digital file, a service and a subscription box are all forced through the physical-parcel path. Fix that first (Phase 0), then digital (smallest, spec is nearly buildable), then subscriptions (COD/manual-renewal first, auto-charge only where a connected provider truly tokenises), then bookings (largest; calendar correctness is the risk).

## Sources (web research, Dec 2026)

- Shopify Subscriptions (free first-party app): weekly/monthly/yearly intervals as number+unit, %/amount/fixed-price discount, optional fixed billing weekday/day-of-month/annual date, order cap 2–1,000 then expired, physical+digital products, online store + POS, customer portal (pause/resume/skip/cancel/payment method/address), reminder email 3 days before charge, active/paused/cancelled analytics, CSV contract import, supported gateways only (Shopify Payments/Stripe/Adyen/Authorize.net/PayPal Express) — https://ecailab.app/en/shopify/subscriptions/ , https://macetric.com/shopify-subscriptions-app-explained/
- Shopify Digital Products (free first-party app): untick "physical product" → no shipping; per variant ≤50 files, ≤5 GB combined, ≤500 MB/file from product page, zip accepted, no bandwidth limit, delivery email auto-after-payment or manual-after-fulfilment per variant, download access limit per variant (unlimited default), link-type delivery (Notion/Drive/Dropbox/Canva/YouTube/Vimeo/Figma) — https://www.hopover.net/en/blog/squarespace-subscriptions-digital-products-to-shopify , https://stakk.store/blog/can-you-sell-digital-products-on-shopify , https://recurx.app/shopify-subscriptions-for-digital-products
- Shopify bookings: **no built-in booking/calendar** — apps add slot picker on product page, anti-double-booking, checkout payment in full or deposit or free, confirmation + Google/Outlook sync + reminders, Zoom/Meet links, group capacity, multi-day/rental, classes, ticketing/check-in, waitlists, packages, self-reschedule, staff/locations, custom questions, POS booking/check-in — https://ecomify.net/blogs/guides/shopify-booking-apps , https://apps.shopify.com/sf-booking-appointment , https://ecomm.design/best-appointment-booking-shopify-apps/ , https://hoppyapps.com/apps/appointment-bookings-app/
- WooCommerce core product types: simple/variable/grouped/external, **virtual** (no shipping fields, no shipping calculator) and **downloadable** (files, download limit, expiry; force-download hides URL, login-required option, unique-string filename, links on order-received page + confirmation email; virtual+downloadable auto-completes after payment) — https://www.godaddy.com/resources/skills/types-products-sell-with-woocommerce , https://woocommerce.com/posts/how-start-online-business/ , https://www.wpxpo.com/blog/wowstore/woocommerce-product-types/
- WooCommerce Subscriptions (paid extension): simple+variable subscriptions, billing interval/period + length (number of payments), free trial, sign-up fee, automatic vs manual renewal payments, downloadable products linked to subscriptions (native since 8.3.0), pause/cancel/switch upgrade-downgrade with proration (incl. sign-up-fee proration), failed-payment retry rules (~5 retries over ~7 days, off by default), customer retry email with manual pay link, suspension limits — https://woocommerce.com/product-update/adding-downloads-feature-to-woocommerce-subscriptions/ , https://www.churnstop.org/blog/woocommerce-subscriptions-settings-audit , https://wmd.hosting/en/blog/woocommerce-subscriptions-2026-recurring-billing-proration-dunning-and-sca-the-complete-guide
- WooCommerce Bookings (paid extension, ~$249/yr) + Memberships: bookable product type, fixed slots or customer-chosen duration, availability at store/product/resource level, buffers, participant limits, shared resources (staff/rooms/equipment), accommodation (multi-night) add-on, deposits/extras as separate extensions, Google Calendar sync (one calendar), not built for recurring events (pair with Subscriptions); memberships = plans restricting content/products with member discounts, expiry — https://www.wplegible.com/guides/how-to-sell-services-with-woocommerce/ , https://www.irurueta.com/ecommerce/woocommerce/subscriptions-memberships-and-bookings.html
- Jan specs audited: `~/workspace/side-chats/1da6e9fb-7bef-4758-a43b-fc42d71e507b/shared/digital-bundles-fraud.md` (batch 21: digital type, object storage, signed link email+account, expiry+max downloads, optional licence key, mixed-cart shipping; bundles; multi-location; fraud) and `uploads-object-storage.md` (referenced therein). No jan spec covers subscriptions or bookings — those are **missing** in jan's batch, spec-only only via Storvia's own `enhancements/083.md` (subscriptions) and **missing everywhere** (bookings).

## Current Storvia model (evidence)

```prisma
// prisma/schema.prisma — complete model list relevant here
model Product { id, storeId, collectionId?, title, slug, description, price Float,
  compareAt Float?, image, stock Int, sku, status, featured, variants[], reviews[] }
model Variant { id, productId, title, price Float, stock Int, sku }
model Order { …, status, paymentMethod="cod", paymentStatus, currency, marketCountry,
  subtotal, discount, shipping, tax, total, discountCode, giftCardCode, items[] }
model OrderItem { orderId, productId?, title, variant String, price, quantity } // no variantId, no properties
model Customer { storeId, name, email, phone, address, city, points } @@unique([storeId,email])
model Subscriber { storeId?, email, status }          // NEWSLETTER list only
model GiftCard { storeId, code, balance, initial, active, expiresAt }
model Store { …, plan, planStatus, trialStartedAt, currentPeriodEndsAt, apps String="[]", settings String="{}" }
model Payment/Invoice/CheckoutSession/WebhookEvent    // Storvia platform plan billing only
model StorePaymentConnection { storeId, provider, status, mode, encryptedCredentials, publicLabel }
model UploadedImage { storeId, mime, ext, size, data Bytes }  // public images only
// NO: SellingPlan, CustomerSubscription, DigitalAsset, DownloadGrant, LicenseKey,
//     Booking, BookingResource, AvailabilityRule, Membership, Course, Preorder
```

- Checkout (`app/api/s/[slug]/checkout/route.ts`): items are `{productId, variantId?, quantity}` only — no selling-plan, booking-slot or line-property field; `address`/`city` are **required** (`min(5)`/`min(2)`) for every order; every line stock-checked and transactionally decremented (`stock:{gte:quantity}` → decrement, else `STOCK:` error); shipping always quoted/charged unless free-shipping threshold; payment methods `cod|bank_transfer|safepay|payfast|jazzcash|easypaisa|raast|stripe`, Stripe = one-off Checkout Session `mode:'payment'` (`lib/payment-connections.ts:70,83`), no saved payment method, no `setup`/`off_session`, no recurring. Server recomputes all money in market minor units — keep that property in every phase below.
- Apps registry (`lib/apps.ts`): reviews, wishlist, loyalty, abandoned, freeshipping, recently, countdown, whatsapp, backinstock, quickbuy, … — **no subscriptions, digital-downloads or bookings app**; `enhancements2/033.md` (paid-app entitlement gating) must **not** be applied to these three: rule is everything free on all plans.
- Uploads (`lib/uploads.ts`): Vercel Blob with `x-vercel-blob-access:'public'` or Postgres bytes served by URL, image mime sniffing, quota 500 files / 200 MB per store. **Public-by-URL and image-only — must never hold a paid digital file**; digital needs private storage + signed, expiring, counted delivery (jan batch 21 + `uploads-object-storage.md`).
- Customer account exists (`app/s/[storeSlug]/account/page.tsx`, `app/api/s/[slug]/account/route.ts`, `lib/customer-account.ts`) but has no downloads, subscriptions or bookings section — it is the natural home for all three portals (plus signed token links for guests, per spec 083/084 pattern).
- Cron pattern exists and fails closed (`app/api/cron/abandoned-cart`, `trial-reminders`: Bearer `CRON_SECRET`, ≥16 chars, `timingSafeEqual` style) — reuse verbatim for renewal/reminder/dunning sweeps; Vercel Cron schedule in `vercel.json`.
- Email: `lib/mailer.ts` + `lib/email-templates.ts` (`sendStoreTemplate`, order_confirmation etc.) — renewal/download/booking emails are new templates in the same system, seller-editable, no new mailer.
- Money is `Float` on Product/Variant/Order — new money fields below use integer minor units (`…Minor Int`) + currency; do not add more Float money (coordinate conversion with billing/checkout areas, do not fork).

Status key: **integrated** = seller can use it end-to-end today · **partial** = exists but materially incomplete · **missing** = no code, no spec · **spec-only** = spec exists (enhancements/jan), not shipped.
Priority: **P0** blocks selling/trust/correctness · **P1** expected parity, sellers ask first · **P2** completeness · **P3** niche/Plus-tier, do last (still free for all plans when built).

## Exhaustive feature table

### A. Subscriptions — selling plans & product setup (S=Shopify, W=Woo)

| # | Feature | Status | Evidence in Storvia | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| A1 | Selling plan / subscription product attached to product+variant (S selling plan group, W simple/variable subscription) | spec-only | `enhancements/083.md` §1 `SubscriptionPlan{productId,interval,intervalCount,discountPercent,minCycles}`; nothing in schema/app/lib | **P0** | Ship 083 model, extended: `SellingPlan{id,storeId,productId,variantId?,name,interval:day\|week\|month\|year,intervalCount,pricingType:percent\|amount\|fixed,pricingValueMinor/percent,active,position}`; many plans per product, variant-scoped optional. Dashboard: product editor "Subscribe & save" rows (interval, discount) — minimal text. |
| A2 | One-time vs subscribe choice on product page with per-cycle price (S widget, W product page) | spec-only | 083 §5 radio sketch only; `components/storefront.tsx` has no plan picker | **P0** | Radio "One-time {price} / Every {n} {unit} — {planPrice} (−x%)" on product page + quick-buy; selection stored in cart line `{sellingPlanId}`; price always recomputed server-side at checkout (client price ignored, as today). |
| A3 | Interval flexibility: every N days/weeks/months/years (S/W) | spec-only | 083: day/week/month, count ≤12, no year | P1 | Add `year`, count ≤24; single `addInterval()` in `lib/subscriptions.ts` handling month-end clamp (Jan 31 → Feb 28) + store timezone; unit-test the clamp — renewal-date drift is the classic bug. |
| A4 | Fixed billing/delivery day (S: weekday / day-of-month / annual date) | missing | No spec | P2 | `SellingPlan.anchorDay Int?` (1–28 for month, 0–6 weekday); first renewal snapped to next anchor, then anchored; show "Renews on the 1st" in portal/email. |
| A5 | Discount types: % off, amount off, fixed subscription price (S); sale price per cycle (W) | spec-only | 083: `discountPercent` only | P1 | `pricingType` enum above; amount/fixed in minor units + store currency, converted per market like checkout does today; validate fixed < one-time price or warn (don't block — seller's choice). |
| A6 | First-order vs recurring discount (e.g. 20% first, 10% after; S/W via apps) | missing | — | P2 | `firstCyclePercent Int?`; cycle 1 uses it, later cycles use plan pricing; shown explicitly in widget + confirmation ("first order −20%, then −10%") — no surprise repricing. |
| A7 | Free trial (W; S via apps) | missing | Platform trial exists for sellers, not buyers | P1 | `trialDays Int @default(0)` on plan; subscription `status:'trialing'`, `trialEndsAt`; no charge/order until trial ends (digital access during trial = seller toggle); reminder email 3 days + 1 day before first charge. |
| A8 | Sign-up fee (W) | missing | — | P2 | `signupFeeMinor Int @default(0)` charged on cycle 1 only, line item "Sign-up fee"; proration on switch per B7. |
| A9 | Minimum cycles / commitment (S order cap inverse, W length) | spec-only | 083 `minCycles` + cancel blocked below it | P1 | Keep; enforce in portal + dashboard with plain message; seller can waive per subscription (dashboard override, audit-logged). |
| A10 | Maximum cycles / fixed length, then expires (S cap 2–1,000; W billing length) | missing | 083 has min only | P1 | `maxCycles Int?`; after last paid cycle `status:'expired'`, email buyer + seller; portal shows "3 of 6 deliveries left". |
| A11 | Prepaid plans: pay N cycles upfront at discount (S/W apps) | missing | — | P2 | Plan flag `prepaidCycles Int?`; cycle-1 order total = Σ cycles, renewals create fulfilment orders with `paymentStatus:'prepaid'`, no charge; refund = unused cycles (see B12). |
| A12 | Subscription-only product (no one-time option) (S/W) | missing | — | P2 | `Product.subscriptionOnly Boolean` (or plan flag); widget hides one-time radio; cart/checkout reject line without `sellingPlanId`. |
| A13 | Build-a-box / choose products each cycle (S/W apps) | missing | — | P3 | Skip v1. Later: `CustomerSubscription.items String` JSON editable in portal before cut-off; renewal order built from it. |
| A14 | Bundle subscription, full-bundle plan only (S) | spec-only | Jan bundle spec (`digital-bundles-fraud.md`), no code; bundle itself missing (parity01 A28) | P2 | After bundles ship: plan attaches to bundle product, renewal decrements components transactionally; no partial-bundle plans (matches S). |
| A15 | Digital/membership subscription (recurring access, not parcel) (S/W) | spec-only | 083 renewals always create COD parcel order; jan digital spec separate | P1 | Renewal branches on `Product.kind`: physical → fulfilment order; digital → new `DownloadGrant`/access extension (C-section); membership → extend `Membership.endsAt` (D-section). One renewal engine, three fulfilments. |
| A16 | Per-plan shipping: free / fixed / normal per cycle (S/W) | missing | Renewal order in 083 has no shipping/tax at all (`total=unitPrice*qty`) — silent undercharge | **P0** | Renewal order must run the **same** quote path as checkout (market, shipping zones, tax, COD fee) — extract `quoteOrder()` from checkout route and call it from both; plan flag `freeShipping Boolean`. Never hand-roll totals in the renewal job. |
| A17 | Quantity per subscription, editable (S/W portal) | spec-only | 083 `quantity` fixed at signup | P1 | Portal + dashboard quantity edit effective next cycle; stock re-checked at renewal. |
| A18 | Multiple subscriptions per customer, multiple lines per subscription (S contract lines, W) | spec-only | 083: one product per subscription | P2 | V1: many subscriptions per customer (already possible), one line each — state honestly. Later: `SubscriptionLine{subscriptionId,productId,variantId,qty,planId}` and one renewal order per subscription. |
| A19 | Subscription in cart with mixed one-time lines, one checkout (S/W) | missing | Checkout items have no plan field | **P0** | Cart/checkout line gains `sellingPlanId?`; order created for cycle 1, `CustomerSubscription` created in same transaction linked to that order; if payment fails/pending, subscription `status:'pending_payment'` until paid — never active-unpaid. |
| A20 | POS / in-person subscription sale (S) | missing | No POS in Storvia | P3 | Skip until POS exists; dashboard "create subscription for customer" (B10) covers phone/WhatsApp orders, which matter more for PK sellers. |

### B. Subscriptions — lifecycle, billing, portal, dunning

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| B1 | Renewal engine: due subscriptions → order each cycle, idempotent (S/W) | spec-only | 083 §2 `renewOnce` + `SubscriptionRenewal @@unique([subscriptionId,cycle])`, cron sketch | **P0** | Ship as specced (claim-cycle-first, P2002 = already done); cron hourly via existing fail-closed pattern + dashboard "Run renewals now" fallback; batch cap + `nextRenewalAt` index; catch-up: missed cycles create one order, not a burst (advance to next future date, note skipped). |
| B2 | Automatic card charge on renewal (S supported gateways, W auto renewals) | missing | Stripe one-off only (`mode:'payment'`); no saved PM anywhere | **P0** | Only where connected provider supports tokenised recurring (Stripe first): Checkout `mode:'subscription'` or SetupIntent + off-session PaymentIntent, store `providerCustomerId/providerPaymentMethodId` on subscription (never card data); webhook = source of truth for paid/failed. Where unsupported (COD/bank/JazzCash/Easypaisa/Raast today): **manual renewal** (B3) — UI must say "customer pays each cycle", never imply auto-charge. |
| B3 | Manual renewal: invoice/pay-link/COD order each cycle (W manual renewals) | spec-only | 083 renewal = pending COD order | **P0** | Default for PK: renewal creates order + email/WhatsApp-ready pay link (existing payment methods), `paymentStatus:'pending'`; unpaid after grace (seller-set days) → `on_hold`, no further fulfilment; COD = pay on delivery as today. |
| B4 | Failed-payment dunning: retries + emails + on-hold/cancel (W retry rules, S gateway retries) | missing | — | P1 | `SubscriptionRenewal{attempts,lastError,nextRetryAt}`; retry schedule seller-set (default 12h,12h,24h,48h,72h ≈ W), email from 2nd attempt with update-payment/pay-now link; after final failure → `on_hold` + seller alert; digital/membership access suspended on hold, restored on payment. |
| B5 | Pre-renewal reminder email (S: 3 days before; W via plugin) | missing | — | P1 | Template `subscription_reminder`, sent N days before (seller-set, default 3) with skip/pause/cancel links; idempotent per cycle (ledger flag) so cron overlap can't double-send. |
| B6 | Customer portal: pause, resume, skip next, cancel, change address, quantity, payment method, next date (S/W) | spec-only | 083 token-guarded pause/resume/cancel/skip API sketch; no UI, no address/qty/payment edit | **P0** | Account page section + signed token link for guests (hashed token, shown once, rotatable — 083 pattern); all actions effective next cycle unless stated; cancel honours min-cycles (A9) with save-offer slot (B11). |
| B7 | Switch plan/variant: upgrade/downgrade/frequency change with proration (W; S via apps) | missing | — | P2 | Portal "Change plan" among same product's plans/variants; upgrade: prorated difference charged now (auto) or added to next manual invoice; downgrade: credit to next cycle, no cash refund; sign-up fee not re-charged. Show exact amounts before confirm. |
| B8 | Pause limits: max suspensions, auto-resume date (W) | missing | 083 pause is indefinite, unlimited | P2 | Settings: `maxPauses`, pause-until date picker; auto-resume via renewal cron; paused subscriptions excluded from dunning/analytics-active. |
| B9 | Cancel: immediate vs end-of-cycle, reason capture (S/W) | spec-only | 083 immediate cancel only | P1 | Default end-of-cycle (access/deliveries already paid for continue), immediate as seller option; optional reason (one tap list, minimal text) stored for analytics; confirmation email with win-back slot (B11). |
| B10 | Merchant management: list/search/filter, edit, pause/cancel, create manually, next-order preview (S/W admin) | spec-only | 083 dashboard tab sketch (status/next/cycles, pause/cancel) | **P0** | Dashboard Subscriptions page: status filters, search email/product, detail drawer (history = renewal orders linked), manual create (phone order), edit next date/qty/address, waive min-cycles; every action audit-logged + store-scoped. |
| B11 | Cancellation save offer + win-back (W apps) | missing | — | P3 | On cancel click: offer pause or one-cycle discount once per subscription; win-back email + single-use coupon N days after cancel (reuse `Discount`, `usageLimit:1`). |
| B12 | Refunds on subscription orders incl. prepaid unused cycles (S/W) | partial | Order refunds exist generally (`lib/refunds.ts`); no subscription awareness | P1 | Refund of a renewal order offers "also pause/cancel subscription"; prepaid refund = unused cycles × cycle price, computed server-side, shown before confirm; digital access revoked per C14. |
| B13 | Out-of-stock at renewal: pause + notify, don't oversell (S/W) | spec-only | 083 pauses + pushes date on stock fail | P1 | Keep 083 behaviour + email buyer & seller, retry next day up to seller-set attempts, then stay paused; never create order against zero stock for tracked variants. |
| B14 | Price-change handling: existing subscribers keep snapshot or migrate with notice (S/W) | spec-only | 083 `unitPrice` snapshot, silent forever | P1 | Keep snapshot default; dashboard bulk "move subscribers to current price" with mandatory advance email (≥1 cycle notice) and portal banner; never reprice silently. |
| B15 | Subscription analytics: active/paused/cancelled, MRR, churn, LTV, upcoming renewals (S; W reports) | missing | Store analytics exist, no subscription metrics; owner MRR is platform-plan MRR (`lib/owner-revenue.ts:86` comment) — do not conflate | P1 | Dashboard cards from `CustomerSubscription`+renewals: active count, MRR (normalise intervals to monthly, minor units), churn % (cancelled/active start-of-period), renewals next 7/30 days, failed-payment count; CSV export via `lib/csv-export.ts`. |
| B16 | Import existing subscribers/contracts by CSV (S CSV import, W importer) | missing | Product CSV import exists (`lib/product-csv.ts`), no subscriber import | P2 | CSV: email, product SKU/slug, plan interval, qty, next date, address; preview→confirm like product import, per-row errors, no payment method imported (manual renewal until buyer adds one) — state that plainly. |
| B17 | Notifications set: welcome, renewal success/fail, pause/resume/cancel/expire, payment-method expiring (S/W emails) | missing | Only order_confirmation template today | P1 | Templates in `lib/email-templates.ts`, seller-editable, toggles in Settings → Notifications (existing `lib/notifications-settings.ts` pattern); card-expiry notice only where provider reports it. |
| B18 | Taxes/shipping/discounts/gift cards on renewals (S/W) | missing | 083 renewal total ignores all | **P0** | Falls out of A16 shared quote path; discount codes: cycle-1 only by default, seller toggle "apply every cycle"; gift card balance applied to manual renewal invoice if buyer chooses at pay-link. |
| B19 | Fraud/abuse: velocity, duplicate subscriptions, COD-refuser flag on renewal (W/S risk) | partial | Checkout rate-limit + jan fraud spec (batch 21) unshipped | P2 | Reuse checkout rate limits on subscribe endpoint; warn (not block) seller when same email/phone creates >N active subs or has refused COD before; never auto-cancel silently (jan rule). |

### C. Digital products & downloads

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| C1 | Digital/virtual product type: no shipping, no address, no stock (S untick physical, W virtual) | spec-only | Jan batch 21 + 084 `isDigital` + stock=9999 hack; schema has no kind/flags; checkout requires address+stock+shipping for all | **P0** | Phase-0 model: `Product.kind:String @default("physical")` (`physical\|digital\|service\|giftcard\|bundle`), `Variant.requiresShipping Boolean @default(true)`, `Variant.trackStock Boolean @default(true)`; checkout: address required only if any physical line, shipping only on physical lines, stock check/decrement only tracked lines. Reject the 9999-stock hack. |
| C2 | File upload to **private** storage, multiple files per product/variant (S ≤50 files/5 GB, W downloadable files) | spec-only | 084 single external `downloadUrl`; `enhancements2/085.md` `DigitalAsset` sketch; `lib/uploads.ts` is public+image-only | **P0** | `DigitalAsset{id,storeId,productId,variantId?,name,mime,size,storageKey,position}` in private object storage (jan `uploads-object-storage.md`); signed URL minted only at download time; caps identical all plans (e.g. 20 files/product, 500 MB/file — state honestly vs S 5 GB); virus/type allowlist + size check server-side. |
| C3 | Link-type delivery: Drive/Notion/YouTube/etc. instead of file (S) | spec-only | 084 `downloadUrl` is exactly this, but exposed-by-redirect | P1 | `DigitalAsset.kind:'file'\|'link'`, link stored private, delivered through same grant flow; warn seller link can be reshared — grant counting still applies to the click. |
| C4 | Delivery timing: auto after payment vs manual after fulfilment (S per variant; W auto-complete) | spec-only | 084 delivers on paid-like order status; COD orders aren't paid until delivery — gap | **P0** | Per product `deliveryTiming:'on_payment'\|'on_fulfilment'\|'immediate'`; COD digital = deliver on seller marking paid/delivered (never on order placed, else free files); card/bank-verified = on payment webhook; all-digital paid order auto-`fulfilled`. |
| C5 | Download grant: hashed token, expiry, max downloads, revoke/rotate (S access limit, W limit+expiry) | spec-only | 084 `DownloadGrant` + atomic claim + uniform 404 — buildable as written | **P0** | Ship 084 grant model extended per-asset (`assetId`), `maxDownloads Int?` (null=unlimited, S default), `expiresDays Int?` (null=never); atomic `updateMany` claim; refund/cancel/revoke blocks; resend rotates token. |
| C6 | Delivery email + thank-you page + customer-account downloads (S email, W order page+email+My Account) | spec-only | Jan: email + account; 084: email only; account page has no downloads | **P0** | All three surfaces from one grant list: confirmation email template `digital_delivery`, thank-you page shows buttons only if already paid, account "Downloads" section (remaining count/expiry per file); guest buyers use emailed token link. |
| C7 | Force-download / hide real file URL, unique filename (W) | spec-only | 084 redirects to real URL (leaks it) | P1 | Stream/proxy or 60-second signed URL with `Content-Disposition: attachment; filename="{title}-{random}.{ext}"`; real storage key never in any response; range-request support for large files if proxied. |
| C8 | Login-required downloads option (W) | missing | — | P2 | Store setting toggle; when on, grant link requires account session matching order email; default off (token link works — fewer support tickets). |
| C9 | Licence keys: pool of keys, assign on purchase, show in email/account (W plugins, jan optional field) | spec-only | Jan: "license key field optional" only | P1 | `LicenseKey{id,storeId,productId,key,status:available\|assigned\|revoked,orderItemId?,assignedAt}`; seller pastes keys (one per line) or auto-generate pattern; assign transactionally at delivery, low-pool alert to seller, never reuse a key; revoke on refund. |
| C10 | Per-variant digital files (S per variant, W downloadable variations) | spec-only | 085 assets per product; 084 per product | P1 | `DigitalAsset.variantId?` (null = all variants); grant issued for bought variant's assets + product-level assets. Depends on stable variant IDs (parity01 B18). |
| C11 | Mixed cart digital+physical: shipping/tax/address exact (S/W, jan) | spec-only | Jan spec; checkout today charges shipping + demands address always | **P0** | Falls out of C1; tax: digital taxed per store/market rule with `taxable` flag per variant; order page/email split "Delivered digitally" vs "Shipping" lines. |
| C12 | Free digital product / lead magnet (price 0, email capture) (S/W) | missing | Checkout min-order/stock logic assumes paid parcel | P2 | Price-0 digital checkout allowed with email only (no address/payment), grant issued immediately, optional newsletter opt-in checkbox (separate consent, reuse `Subscriber`); rate-limit + captcha-less velocity cap. |
| C13 | Digital product page UX: file type/size/pages, instant-delivery badge, no shipping info (S/W themes) | missing | Product page assumes parcel | P1 | Badge "Instant download", asset meta (format, size) from `DigitalAsset` (never the file), hide shipping estimator/weight, show licence terms link if set. |
| C14 | Refund/revoke access, chargeback handling (S/W) | spec-only | 084 blocks grant on cancelled/refunded order | P1 | Keep + licence-key revoke + membership/access end; partial refund of one line revokes only that line's grants (needs `orderItemId` on grant, not just order+product). |
| C15 | Download analytics + abuse signals: counts, IPs, sharing detection (W plugins) | missing | — | P2 | `DownloadEvent{grantId,ipHash,userAgentHash,createdAt}` (hashed, no raw IP retained); seller sees per-order download count/last time; flag grant used from many distinct hashes — warning only, seller decides. |
| C16 | Streaming/media access instead of download: video/audio course player (S/W apps) | missing | — | P3 | Skip v1 (link-type C3 covers YouTube/Vimeo/Drive); later signed streaming URLs + progress. Do not build a course LMS in this area (see D4). |
| C17 | Software updates: buyers get new file version (W download updates) | missing | — | P2 | Replacing asset file keeps `assetId`, bumps `version`; existing grants download latest; optional "update available" email to past buyers (seller-triggered, rate-limited). |
| C18 | EU/digital tax + withdrawal-consent checkbox (S/W tax) | missing | Store/market tax % only | P3 | `Product.digitalTaxNote` + checkout consent checkbox for immediate digital delivery when seller enables; actual VAT MOSS calculation = taxes area, not here. |
| C19 | Gift a digital product to another email (S/W apps) | missing | Gift cards exist, gifting doesn't | P3 | Checkout "gift to" email + message; grant issued to recipient, buyer gets receipt only. Reuse grant flow with `email=recipient`. |
| C20 | Import digital products/files from Shopify/Woo CSV (migration) | missing | Product CSV drops even variants/images (parity01) | P2 | CSV columns `kind,requires_shipping,download_url,download_limit,download_days`; files themselves can't migrate — import creates link-assets + report listing what seller must re-upload. Honest report, no silent loss. |

### D. Memberships, courses, pre-orders & adjacent types

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| D1 | Membership plan: paid access, member pricing, gated products/pages (W Memberships, S apps) | missing | Loyalty points app only (`lib/apps.ts`, `Customer.points`) | P2 | `MembershipPlan{id,storeId,name,priceMinor,interval,intervalCount,discountPercent}` + `Membership{customerId,planId,status,startsAt,endsAt,subscriptionId?}`; member discount applied server-side at checkout; gated products `Product.memberOnly Boolean` hidden/blocked for non-members; sell via A-section subscription or one-time. |
| D2 | Content gating: members-only pages/blog posts (W) | missing | `Page/BlogPost.published` only | P3 | `Page.memberOnly/BlogPost.memberOnly Boolean`; account session + active membership check; teaser + join button for others. |
| D3 | Trial/paid membership expiry, renewal, grace (W) | missing | — | P2 | Reuse subscription lifecycle (trial B/A7, dunning B4, grace days setting); access ends at `endsAt+grace`, email before expiry. |
| D4 | Online courses: lessons, drip, progress, certificates (W Sensei/LMS, S apps) | missing | — | P3 | Explicitly out of v1; digital delivery (C) + membership gating (D1/D2) cover "sell a course as files/links". Revisit only on seller demand — an LMS is its own area. |
| D5 | Pre-order: buy now, fulfil on release date, deposit or full (S/W apps) | missing | Back-in-stock notify only | P2 | `Product.preorderReleaseAt DateTime?`, `preorderDepositPercent Int?`; stock check bypassed with clear "Ships {date}" labelling everywhere (product/cart/email); release-day seller list + buyer email; balance charged/invoiced at release (manual pay-link unless auto-charge B2). |
| D6 | Gift-card **product**: buy denomination, recipient email, scheduled send (S; W gift-card plugins) | partial | `GiftCard` model + dashboard issue + checkout redemption integrated (`lib/gift-cards.ts`, `app/dashboard/[storeSlug]/giftcards`); not buyable | P1 | `kind:'giftcard'` product, denomination variants, checkout issues code per line in transaction, emails recipient (immediate or scheduled date), no shipping/stock/tax on purchase, tax on redemption per existing rule. |
| D7 | Donations / pay-what-you-want (W plugins, S apps) | missing | Fixed prices only | P3 | `Product.payWhatYouWant Boolean, minPriceMinor`; buyer-entered amount validated server-side ≥ min; digital/no-shipping default. |
| D8 | Rental product (returnable, deposit, duration pricing) (S/W booking apps) | missing | — | P3 | Model as booking resource with multi-day duration (E-section) + deposit (E11); no separate rental engine. |

### E. Bookings & appointments

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| E1 | Bookable service product: duration, price, location/virtual (W Bookings, S apps) | missing | No code/spec anywhere; `Staff` model exists (dashboard roles, not bookable people) | **P0** | `Product.kind:'service'` + `BookableService{productId,durationMinutes,bufferBeforeMin,bufferAfterMin,capacity,locationType:in_person\|virtual\|phone,locationText}`; price = per booking or per person flag. |
| E2 | Availability rules: weekly hours, date overrides, blackouts/holidays (W store/product/resource, S apps) | missing | — | **P0** | `AvailabilityRule{storeId,resourceId?,weekday,startMin,endMin}` + `AvailabilityOverride{date,closed,startMin?,endMin?}`; store timezone setting required (default from store settings, explicit picker — slot maths in store TZ, displayed in buyer TZ with both labelled). |
| E3 | Resources: staff/room/equipment, shared across services, customer picks or any (W resources, S staff) | missing | `Staff` is auth membership only | P1 | `BookingResource{id,storeId,name,kind:staff\|room\|equipment,capacity,active}` + join `ServiceResource{serviceId,resourceId}`; "Any available" assignment = first free resource, deterministic; resource capacity counts toward slot capacity. |
| E4 | Slot generation + picker UI: calendar, times, remaining places (W/S) | missing | — | **P0** | Server `GET /api/s/[slug]/availability?serviceId&from&to` returns slots computed from E2+E3−existing bookings−buffers; product page calendar (month → day → time chips), mobile-first, minimal text; never trust client-computed availability at checkout. |
| E5 | Anti-double-booking: transactional hold + confirm (W/S) | missing | Checkout transaction pattern exists for stock | **P0** | `Booking{…,startsAt,endsAt,status:held\|confirmed\|cancelled\|completed\|no_show,holdExpiresAt}`; checkout creates hold (10 min) inside transaction re-checking overlap+capacity (`SELECT … FOR UPDATE` equivalent via serialisable check on resource+time range index); payment success/COD-confirm → confirmed; expired holds released by cron + lazily on read. |
| E6 | Booking in normal cart/checkout/order (S/W: booking = order) | missing | Checkout items have no slot field | **P0** | Cart line `{productId,booking:{serviceId,resourceId?,startsAt,participants}}`; order created as today (revenue/customers/refunds unified), `Booking.orderId/orderItemId` linked; mixed cart service+physical allowed, shipping only physical lines (C11). |
| E7 | Fixed slots vs customer-chosen duration / multi-day (W; S multi-day/rental/tour) | missing | — | P1 | `durationMode:'fixed'\|'flexible'\|'days'`; flexible = buyer picks length from seller options with per-unit price; days = date-range picker, nightly/per-day price, check-in/out times (accommodation-lite, no channel manager). |
| E8 | Group/class bookings: capacity per slot, participants, per-person price (W participant limits, S group) | missing | — | P1 | `capacity` on service/resource (E1/E3), cart `participants` 1..remaining, price × participants if per-person; class roster in dashboard (E15). |
| E9 | Lead time, booking window, cut-off (W/S) | missing | — | P1 | Settings per service: `minLeadMinutes`, `maxAdvanceDays`, same-day cut-off time; enforced in availability API + checkout re-check. |
| E10 | Custom questions / intake form per service (S apps, W add-ons) | missing | Checkout fields are fixed | P2 | `BookableService.questions String` JSON `[{label,type:text\|select\|checkbox,required,options}]`; answers on `Booking.answers` JSON, shown dashboard + confirmation; no file-upload type v1. |
| E11 | Deposit / partial payment, pay remainder later, free booking (S/W deposits) | missing | Full-total checkout only | P1 | `depositType:'none'\|'percent'\|'fixed'`, amount due now vs at service; order records `depositMinor,balanceMinor`; balance pay-link emailed before/after; free service = price 0, no payment step, still anti-abuse rate-limit. |
| E12 | Confirmation + reminders email (SMS/WhatsApp later), .ics attachment (S/W) | missing | Email templates exist, no booking ones | **P0** | Templates `booking_confirmed/reminder/cancelled/rescheduled`; reminder offsets seller-set (default 24h+2h) via cron sweep, idempotent per booking+offset; `.ics` generated server-side attached/linked; WhatsApp = seller's own number deep-link in email v1 (no API dependency). |
| E13 | Calendar sync Google/Outlook two-way; Zoom/Meet link (S/W apps) | missing | — | P2 | V1: `.ics` + "Add to Google Calendar" link (no OAuth). V2: Google Calendar OAuth per resource (busy-times block availability, bookings pushed); virtual service: seller pastes meeting link or per-booking generated link only if provider connected — never fake a link. |
| E14 | Customer self-service: reschedule/cancel with policy window (S/W) | missing | — | P1 | Token link (hashed, as B6) + account section; seller policy: `cancelHoursBefore`, `rescheduleHoursBefore`, deposit refund rule; reschedule = atomic release+hold new slot; late cancel marks `late_cancelled`, deposit kept per policy, shown before booking. |
| E15 | Merchant calendar: day/week view, roster, manual booking, block time, check-in/no-show (W/S admin) | missing | — | **P0** | Dashboard Bookings page: agenda list + week grid (no heavy calendar dep), filter resource/service/status, manual create (phone/WhatsApp booking — essential PK flow), block-time = override (E2), mark completed/no-show, export CSV. |
| E16 | Recurring appointments (weekly lesson etc.) (S apps; W needs Subscriptions pairing) | missing | — | P2 | "Repeat weekly × N" at booking: creates N bookings, all-or-nothing availability check with clear partial-failure message; optionally tied to subscription (A) for payment — bookings and billing stay separate records. |
| E17 | Waitlist for full slots (S apps) | missing | Back-in-stock pattern exists for products | P2 | `BookingWaitlist{serviceId,startsAt,email,status}`; on cancellation, email first waitlisted with claim link expiring in X hours; reuse `StockAlert` pattern, new table. |
| E18 | Packages / session credits: buy 10, book against balance (S/W apps) | missing | — | P2 | `SessionPack{customerId,serviceId,totalCredits,usedCredits,expiresAt,orderId}`; booking with pack = no charge, credit decremented transactionally, restored on in-policy cancel; pack sold as digital-kind product (C) delivering credits, not files. |
| E19 | Extras/add-ons per booking with price (W extras, S add-ons) | missing | — | P2 | `ServiceExtra{id,serviceId,name,priceMinor,durationDeltaMin}`; selected extras on booking + order line amount server-computed; duration delta extends blocked time. |
| E20 | Multi-location services (S apps, W resources) | missing | Single store, no locations model | P3 | `BookingResource.locationText` + location filter on picker v1; true locations model belongs to inventory/locations area — do not fork it here. |
| E21 | Ticketing: QR ticket, check-in scan (S apps) | missing | — | P3 | Booking confirmation includes QR (booking id + signed token); dashboard check-in by code entry/search v1, camera scan later; one QR per participant for group bookings. |
| E22 | Booking analytics: utilisation, no-show rate, revenue per service/resource (S/W) | missing | — | P2 | Dashboard cards from `Booking`: bookings/revenue/no-show %/busiest slots, per service+resource; CSV export. |
| E23 | Timezone + DST correctness (all) | missing | No store timezone in booking context | **P0** | Store `timezone` setting (IANA, validated list), all `startsAt/endsAt` stored UTC, rules stored local-minutes + weekday, slot generation converts via TZ database (no fixed offsets); tests across DST boundary + Asia/Karachi (no DST) + a DST zone. |
| E24 | Booking policies text: cancellation, late, no-show shown pre-checkout (S/W) | partial | Policy pages exist (`lib/policies.ts`) | P1 | Per-service policy fields rendered on product page + checkout + confirmation; buyer acceptance checkbox when deposit taken. |

### F. Cross-cutting (all three areas)

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| F1 | Product kind model unblocking digital/service/subscription (S physical flag, W virtual) | missing | `Product` has no kind/flags (see evidence) | **P0** | Phase 0 below; one migration, defaults preserve current behaviour exactly for existing products. |
| F2 | Customer account hub: orders, downloads, subscriptions, bookings, membership (S customer accounts, W My Account) | partial | Account page/route exist, orders only | P1 | Tabs/sections added per phase; guest token links remain for every action (account optional — COD buyers often have none). |
| F3 | Search/filter/collections handle digital/service/subscription products (S/W) | partial | Shop search/filters exist for physical | P2 | Kind badge on cards, filter chip "Digital / Services / Subscribe & save"; sold-out logic respects `trackStock`/capacity, never shows service as out-of-stock. |
| F4 | SEO/structured data for service/digital/subscription offers (S/W) | partial | Product JSON-LD exists | P3 | `Offer` with `priceSpecification` for subscription, `Event`/`Service` schema for bookable where honest; no fake ratings/dates. |
| F5 | Apps-page presence: three built-in apps, free, toggleable (S/W app model) | missing | `lib/apps.ts` has none of the three | P1 | Add `subscriptions`, `digital-downloads`, `bookings` entries (free, all plans, no entitlement gate — reject `enhancements2/033.md` gating for these); toggle hides storefront UI, never deletes data or breaks existing subscribers/bookings/grants. |
| F6 | Settings placement: one Settings section per area (owner rule) | missing | Settings nav exists (`components/settings-nav.tsx`) | P1 | Settings → Subscriptions / Digital / Bookings for policy defaults (grace, reminders, download limits, cancel windows); per-product fields stay in product editor; minimal text, no explanation paragraphs under buttons. |
| F7 | Permissions: staff roles for subscriptions/downloads/bookings (S/W roles) | partial | `Staff.role` + requireStore role checks exist | P2 | Owner/admin: pricing, refunds, revoke, policy; staff: view, resend links, manual booking, check-in; enforce server-side per route, audit-log money/access actions. |
| F8 | Webhooks/API for subscription/download/booking events (S/W) | missing | No public API for these (docs pages exist) | P3 | After UI ships: signed webhooks `subscription.*`, `download.issued`, `booking.*` reusing platform webhook/idempotency pattern (`WebhookEvent`); document in `app/docs/api`. |
| F9 | Multi-currency/market correctness for renewals, deposits, digital (S Markets, W multi-currency) | partial | Checkout markets/minor-unit maths integrated; renewals don't exist | P1 | Subscription stores market+currency at signup; renewal quote in that market (A16); price snapshot in minor units; seller changing market rates never silently reprices existing subscribers (B14). |
| F10 | Data export: subscribers, grants, bookings CSV (S/W) | partial | CSV export infra integrated (`lib/csv-export.ts`, export-all route) | P2 | Add three exports, store-scoped, no tokens/keys/file URLs in export (licence keys masked except owner export with warning). |

## Exact minimal implementation plan (phased, in order)

**Phase 0 — Product kind foundation (P0, prerequisite for everything).**
Migration: `Product.kind String @default("physical")`, `Variant.requiresShipping Boolean @default(true)`, `Variant.trackStock Boolean @default(true)`, `OrderItem.variantId String?` + `OrderItem.properties String @default("{}")`. Checkout (`app/api/s/[slug]/checkout/route.ts`): address/city required only if any line `requiresShipping`; shipping quoted only then; stock check/decrement only `trackStock` lines; extract shared `quoteOrder(store, lines, market, …)` into `lib/checkout-quote.ts` used by checkout **and** renewals/deposits (A16/B18). Product editor: kind selector (Physical/Digital/Service/Gift card) setting flags; storefront: hide shipping UI for non-physical. Existing products unchanged (defaults = today's behaviour). Tests: mixed cart totals, all-digital no-address order, untracked-stock sale.

**Phase 1 — Digital downloads (P0/P1; spec 084 + jan batch 21, corrected).**
Models `DigitalAsset`, `DownloadGrant` (per asset+orderItem), `LicenseKey` (C2/C5/C9). Private object storage per jan `uploads-object-storage.md` — never `lib/uploads.ts` public path. `lib/digital.ts`: issue/rotate/revoke grants, licence assignment, delivery email; hook into payment-webhook + dashboard order-status change with `deliveryTiming` rule (C4 — COD delivers on paid/delivered only). Routes: dashboard asset CRUD + resend/revoke (owner/admin), public token download (atomic claim, signed URL/stream, uniform 404, rate-limit). UI: product editor digital section, thank-you + account downloads, instant-delivery badge. Strip asset storage keys/links from every public serializer (explicit selects). Reject 084's stock=9999 and redirect-to-real-URL.

**Phase 2 — Subscriptions, manual/COD first (P0).**
Models per 083 extended: `SellingPlan`, `CustomerSubscription` (+market/currency, provider ids nullable, status incl. `trialing|pending_payment|on_hold|expired`), `SubscriptionRenewal` ledger (+attempts/nextRetryAt). `lib/subscriptions.ts`: pricing, interval/anchor maths with month-end clamp, `renewOnce` via shared `quoteOrder`, dunning sweep, reminder sweep. Checkout line `sellingPlanId` (A19); product-page widget (A2); portal account section + token link (B6); dashboard list/detail/manual-create (B10); cron hourly (existing fail-closed pattern) + manual run button; email templates (B5/B17). Manual renewal (pay-link/COD) is the default and fully working without any card provider.

**Phase 3 — Auto-charge where truly supported (P0 honesty, P1 breadth).**
Stripe first via seller's connected keys (`StorePaymentConnection`): subscription checkout/setup + off-session renewal charge, signed idempotent webhooks, dunning retries (B4), payment-method update in portal. Other providers added only when their recurring/tokenisation API is verified per country — UI labels each method "Auto-charge" vs "Customer pays each cycle" truthfully. Platform plan billing (`Payment/Invoice`) stays separate; do not merge buyer subscriptions into it.

**Phase 4 — Bookings core (P0).**
Models `BookableService`, `BookingResource`, `ServiceResource`, `AvailabilityRule/Override`, `Booking` (hold/confirmed, UTC times, store timezone setting E23). Availability API + slot picker (E4), transactional hold in checkout (E5/E6), deposit/free (E11), confirmation/reminder emails + .ics (E12), dashboard agenda/manual booking/block time (E15), customer reschedule/cancel with policy (E14). Then P1/P2: group capacity, flexible/multi-day, questions, extras, waitlist, session packs, recurring appointments, calendar OAuth.

**Phase 5 — Memberships, gift-card product, pre-orders (P1/P2).**
Gift-card product first (small, reuses integrated `GiftCard`), then membership plans/gating on top of subscription engine (D1–D3), pre-orders (D5). Courses/LMS explicitly deferred (D4).

**Every phase:** free on all plans (no `plan` checks anywhere in these features; only the 1-month-free-then-buy store sellability rule that already exists), no demo/seed data, minimal-text UI with settings in Settings, server-side pricing/availability/access checks, store-scoped queries (`where:{storeId}`) + role gates, audit log on money/access actions, CSV export, and honest UI labels where a provider/country cannot auto-charge.

## Risks / do-not-claim list

- Do not claim "auto-billing" for COD/bank/JazzCash/Easypaisa/Raast renewals — they are manual until a verified recurring API is connected (B2/B3).
- Do not store paid files in public uploads or email direct file URLs — grant + signed delivery only (C2/C7).
- Do not deliver digital goods on unpaid COD orders (C4) — that is giving stock away.
- Do not announce bookings without timezone/DST tests and double-booking transaction tests (E5/E23) — a wrong slot is worse than no booking feature.
- Newsletter `Subscriber`, platform plan billing and gift-card codes are **not** subscriptions/digital/bookings parity; keep names distinct in UI ("Email subscribers" vs "Subscriptions").
# 20 — POS, B2B & Wholesale parity (Shopify + WooCommerce vs Storvia)

Date: 2026-12-24. Audit only — no code edited, no demo store.
Rules: **every feature free on all plans; free period = 1 month, then seller must buy a plan** (no POS-Pro/Plus-style gates, no catalog/company/register/staff caps by plan; only abuse quotas identical for all); minimal text, settings in Settings, server-enforced pricing/permissions; **no demo store, no seeded companies/products**.

## Verdict

This is Storvia's emptiest area. **POS does not exist in the shipped app** — only a complete spec (`enhancements/095.md`: grid+cart+%discount+cash/card, sale = `Order`) plus barcode labels (`enhancements/096.md`) and packing slips (`enhancements/098.md`), none integrated (no `app/dashboard/[storeSlug]/pos/`, no `app/api/dashboard/[slug]/pos/`, no `lib/barcode.ts`, no `pos_cash` anywhere in `app|lib|components`). **B2B/wholesale does not exist at all** — no company, catalog/price-list, quantity-rule, payment-terms, quote, draft-order, PO-number, credit-limit or buyer-approval model in `prisma/schema.prisma`, no app-catalog entry (`lib/apps.ts` has 10 apps, none POS/B2B), and no jan spec covers it (jan `shared/` audited: staff-roles, taxes-shipping-checkout, markets, billing, refunds-import, cod-inventory-email, etc. — zero POS/B2B/wholesale). What exists to build on: single-pool inventory with adjustments, staff owner/admin/staff, customer OTP accounts, discounts, gift cards, loyalty, markets (per-country currency/shipping/payment availability), COD/bank + connected providers, refunds-as-status, order email templates, product CSV. The one structural decision that makes both halves cheap: **one server pricing resolver** (`resolvePrice(store, variant, qty, buyerContext)`) used by storefront, checkout, POS, draft/quote and price-list export — never a second price path. Second: **locations** (one `Location` + per-location stock) unlock POS registers, pickup, transfers and B2B ship-from; ship POS v1 on the single pool first, add locations before multi-outlet claims.

Status: **integrated** usable end-to-end today · **partial** exists, materially incomplete · **missing** no code/spec · **spec-only** written spec, not shipped. Priority: **P0** blocks selling/trust · **P1** expected parity · **P2** completeness · **P3** niche/hardware/Plus-tier (still free when built).

## Sources (web, Dec 2026)

- Shopify POS features (omnichannel, multi-location inventory, staff PINs/roles/manager approvals/commissions, returns/exchanges, draft orders, smart grid, cash tracking, gift cards, split/partial payments, offline cash, hardware): https://www.shopify.com/pos/features
- Shopify B2B (companies/locations/buyer permissions, catalogs via B2B markets, customer-specific catalogs Plus, quantity rules, volume pricing, net terms/reminders/vaulted cards/ACH, drafts/invoices/reorders/PO numbers, company account requests, VAT invoices, Flow): https://www.shopify.com/solutions/b2b · https://help.shopify.com/en/manual/b2b/getting-started/features · https://www.shopify.com/enterprise/blog/shopify-plus-b2b
- Shopify B2B ordering (quick-order list per product, reorder, rep ordering via draft orders + assigned-location permissions, checkout-to-draft, quotes via drafts; SKU/CSV bulk, buyer-side approval, requisition lists = app/custom): https://www.uncap.com/post/shopify-b2b-quick-order-reorder-sales-rep · https://ecomnovo.com/blogs/news/shopify-b2b-ordering-workflows-quotes-approvals
- WooCommerce POS plugins (WCPOS/MultiPOS/OpenPOS: browser till, barcode/camera scan, offline queue+sync, registers/outlets, cash float/in-out/X-Z reports/blind close, split payments, thermal/cloud printers, cash drawer, customer display, cashier permissions/manager approval, label printing, WhatsApp/email receipts): https://wordpress.org/plugins/woocommerce-pos/ · https://wordpress.org/plugins/devdiggers-multipos-for-woocommerce/ · https://wpos.app/
- WooCommerce B2B/wholesale plugins (role/badge pricing per product/variant/category/storewide, tiered pricing, MOQ/pack sizes, registration+approval, hide prices/catalog mode, tax/VAT exemption + tax ID, payment/shipping by role, PO gateway + credit limits, quotes, quick-order form, requisition lists, printable/PDF price lists, CSV price import, visibility by role, B2B analytics): https://wordpress.org/plugins/nbkb-b2b-wholesale/ · https://b2bmanagers.com/extensions/b2b-managers-suite-for-woocommerce/ · https://vitewholesale.vitepos.com/ · https://woocommerce.com/document/discount-on-cart/
- Jan specs: `~/workspace/side-chats/1da6e9fb-7bef-4758-a43b-fc42d71e507b/shared/` (staff-roles-settings.md relevant; nothing POS/B2B). Internal specs: `enhancements/095.md` POS, `096.md` barcode labels, `098.md` packing slip.

## Current Storvia model (evidence)

```prisma
// prisma/schema.prisma — relevant models only; NO Location/Register/Company/Catalog/DraftOrder/Quote
Staff{id,storeId,userId?,email,role=staff,status=invited}            // :78  owner/admin/staff only
Product{id,storeId,title,price Float,compareAt?,stock Int,sku,status} // :102 single stock pool
Variant{id,productId,title,price Float,stock Int,sku}                 // :127 no barcode/cost/weight
Customer{id,storeId,name,email,phone,address,city,points}             // :136 no company/role/taxId/credit
Order{…,number,email,name,address,city,status,paymentMethod,paymentStatus,
      currency,marketCountry,subtotal,discount,shipping,tax,total,
      discountCode,giftCardCode,note,items[]}                          // :150 no channel/location/PO/dueDate/source
Discount{code,type,value,minOrder,usageLimit,usedCount,active,expiresAt} // :191 no customer/role scope
GiftCard{code,balance,initial,active,expiresAt}                        // :206
Invoice/Payment/CheckoutSession/StorePaymentConnection                 // :378-485 platform billing + seller providers
```

- Inventory: `lib/inventory.ts` (rows, low-stock=5, adjustment validation), `app/api/dashboard/[slug]/inventory/route.ts` (conditional adjust, no negative), dashboard `inventory/` page. One pool; `Product.stock = Σ Variant.stock`.
- Checkout: `app/api/s/[slug]/checkout/route.ts` re-prices server-side in a transaction, stock decrement, discount+gift-card, min-order (`settings.minOrderAmount`), company name is only an optional text field prepended to address (`lib/checkout-settings.ts:62-69`, `components/storefront.tsx:204`). Payments: COD/bank in `lib/checkout-payment.ts`; Safepay/PayFast/JazzCash/Easypaisa/Raast/Stripe availability by business country + market in `lib/markets.ts`, connections in `lib/payment-connections.ts`.
- Staff: `app/dashboard/[storeSlug]/staff/page.tsx` invite by email, roles `admin|staff`; `lib/auth.ts:29-38 requireStore` → owner/admin/staff. Granular matrix is jan spec-only (`staff-roles-settings.md`).
- Customers: OTP account `lib/customer-account.ts` (session cookie, profile, points); no address book, reorder, company switcher.
- Refunds: `lib/refunds.ts` — status `refunded|returned` + note/activity + optional restock; money moves outside Storvia, honestly labelled. No partial line-item refunds, exchanges, store credit.
- Money is `Float` everywhere — new POS/B2B money fields must be integer minor units; do not add more Float money (coordinate conversion with checkout/billing areas).

---

## A. POS — selling at the counter

| # | Feature (S=Shopify POS, W=Woo POS plugins) | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| A1 | POS screen: product/variant grid, search, cart, qty +/− (S/W) | spec-only | `enhancements/095.md` full route+screen; absent from `app/dashboard/[storeSlug]/` listing | P0 | Ship 095 as-is: `app/dashboard/[storeSlug]/pos/{page,PosScreen}.tsx` + `app/api/dashboard/[slug]/pos/route.ts`, sidebar link after Orders. No schema change v1. |
| A2 | Sale = real order, stock decremented atomically, idempotent retry (S/W) | spec-only | 095: `Order status:delivered, paymentMethod:pos_cash\|pos_card`, conditional decrement, idempotency-key receipt number | P0 | As specced; add `Order.channel` (`online\|pos\|draft\|b2b`) + `sourceRef` in same migration as B-phase so reports never parse `paymentMethod` strings. |
| A3 | Cash tender, change, quick-tender buttons (S/W) | partial (spec) | 095 tendered+change; no quick-tender denominations | P0 | 095 + 4 quick-tender chips (exact, next 100/500/1000) client-side only. |
| A4 | Card/wallet payment at till: own terminal recorded, integrated reader, Tap-to-Pay (S/W) | spec-only / missing | 095 `pos_card` = recorded only; no reader/terminal integration; seller providers exist online (`lib/payment-connections.ts`) | P0 record / P3 reader | V1: recorded card + provider label (manual terminal). Later: hosted payment link/QR from existing Safepay/PayFast/Stripe connection shown on customer screen; **no proprietary hardware**, no card data touches Storvia (PCI stays with provider). |
| A5 | Split payments / partial payment / deposit at till (S/W) | missing | Single `paymentMethod` string on Order | P1 | `OrderPayment{orderId,method,amountMinor,reference,createdBy,createdAt}`; POS accepts N tenders summing ≥ total (change from cash leg only); checkout/B2B reuse same table (deposits, net terms). Backfill one row per existing order lazily on read. |
| A6 | Custom sale / custom amount item, notes (S/W) | missing | 095 items must be products | P1 | Cart line `customTitle+priceMinor` → `OrderItem{productId:null,title,price}` (already nullable); staff cap = discount cap rule (A12). |
| A7 | Discounts at till: %/fixed, line vs order, coupon code, automatic (S/W) | partial (spec) | 095 order % only, >20% owner-only; coupons exist online (`lib/discounts.ts`) | P1 | Add fixed-amount + coupon-code redemption via existing `discounts.ts` evaluator; line discount stored on `OrderItem.discountMinor`. One discount stack rule shared with checkout: catalog price → line → order/coupon → gift card. |
| A8 | Gift cards sell + redeem at POS (S/W) | partial | `GiftCard` model + online redemption in checkout route; POS spec ignores it | P1 | POS tender type `gift_card` debiting balance in same tx (conditional `balance>=amount` update); sell = create GiftCard as cart line, code printed/emailed. |
| A9 | Loyalty earn/redeem at POS (S apps/W) | partial | `lib/loyalty.ts`, points on Customer, online earn in checkout | P2 | Attach customer (A11) → earn like checkout; redeem via existing quote helper as tender. |
| A10 | Taxes at till, tax-inclusive/exclusive, per-line tax, tax exemption (S/W) | partial | 095 uses `settings.taxPercent` flat; `lib/tax-settings.ts` online | P1 | Reuse tax-settings quote in POS route (same function as checkout); exemption flag from buyer context (B14) zeroes it with reason stored on order. |
| A11 | Customer attach/create at till, purchase history, notes (S/W) | partial | 095 name/phone text, walk-in `pos@slug.local`, no Customer row; Customer model + OTP account exist | P1 | Search customers by phone/email/name in POS; create inline; set `Order.customerId`. Walk-in stays anonymous. Never create fake-email Customer rows. |
| A12 | Staff PIN login, POS-only staff, roles/permissions, manager approval (S Pro/W) | partial | Staff invite+admin/staff integrated; no PIN, no per-action permissions; jan role matrix spec-only | P1 | `Staff.pinHash` + `permissions String` JSON (`pos.sell,pos.discount>X,pos.refund,pos.priceOverride,pos.cashOut,pos.closeRegister,inventory.adjust,…`); manager approval = admin/owner PIN entered in modal, audit-logged. Default presets: Cashier/Manager. No plan gate. |
| A13 | Sales attribution / commission per staff (S Pro/W) | missing | 095 note text `POS sale by email` only | P2 | `Order.soldByStaffId`; report = group-by in sales-report; commission % in Settings, computed in report only (no payroll). |
| A14 | Held/parked carts, saved carts, draft orders at POS, retrieve on another device (S/W) | missing | Cart is client state in 095 | P1 | Reuse DraftOrder (C1): `status:held, channel:pos`, auto-save on hold, list+resume+delete; expiry setting. |
| A15 | Returns/exchanges at POS, any location, restock choice, refund to original tender/store credit (S Pro/W) | partial | `lib/refunds.ts` whole-order status+restock, money outside; no exchange, no line items | P1 | Line-item return: `Return{orderId,items[],reason,restock,refundMethod}`; exchange = return + new POS sale linked by `exchangeOfId`, difference tendered/refunded; store credit = GiftCard issued. |
| A16 | Cancel/void sale, void payment (S Pro/W) | partial | Order status can become cancelled via dashboard; no void semantics/audit | P2 | Same-day void (permission + reason) restocks + reverses OrderPayments + audit; after close-of-day use return flow instead. |
| A17 | Receipts: print 58/80mm, email, SMS/WhatsApp, gift receipt, custom header/footer/logo (S/W) | missing | 095 shows receipt number on screen only; email templates exist (`lib/email-templates.ts`); packing slip spec-only 098 | P0 print/email | Printable receipt route (CSS `@media print`, 58/80/A4 width setting) + email via existing template sender; WhatsApp = `wa.me` share link with receipt URL (no API dependency). Gift receipt = same route `?gift=1` prices hidden. |
| A18 | Barcode scanning: USB/Bluetooth keyboard-wedge, camera scan, SKU search (S/W) | partial (spec) | 095 search matches title/SKU (typed scan lands in search box); no camera, no barcode field | P1 | Add `Product.barcode`/`Variant.barcode` (unique per store, nullable); POS search matches barcode exact-first + Enter adds top match (wedge scanners just type+Enter); camera via `BarcodeDetector` where available, graceful absence. |
| A19 | Barcode label printing, bulk labels (W; S app) | spec-only | `enhancements/096.md` Code128 SVG, no schema; `lib/barcode.ts` absent | P2 | Ship 096 after A18 so labels encode real barcode, fallback SKU. |
| A20 | Smart grid / quick keys, favourites, collections tabs, custom tiles (S/W) | missing | 095 plain grid, first 200 products | P2 | Pin products/collections per register in Settings JSON; grid tabs = collections; search remains primary. Cap grid payload, paginate. |
| A21 | Offline selling: cached catalog/customers, queued sales, sync, conflict handling (S/W) | missing | No service worker queue for POS (PWA spec in enhancements/069 only) | P2 | Phase 2: IndexedDB catalog snapshot + outbox with idempotency keys (A2 already makes replay safe); cash/recorded-card only offline, badge + pending count; stock conflicts surface as exception list, never silent oversell. Do not promise offline card capture. |
| A22 | Registers: multiple tills, register assignment, device pairing (S/W) | missing | No register concept | P2 | `Register{id,storeId,locationId,name}`; POS session picks register; orders/payments/cash sessions stamped with it. One auto-created default register so v1 UI stays invisible until a 2nd is added. |
| A23 | Cash management: opening float, cash in/out with reason, drawer count, X/Z reports, blind close, variance (S/W) | missing | Nothing | P1 | `CashSession{registerId,openedBy,openingFloatMinor,closedBy,countedMinor,expectedMinor,varianceMinor,status}` + `CashMovement{sessionId,type: in\|out\|sale\|refund,amountMinor,reason}`; expected = float + cash tenders − cash refunds ± movements; Z-report printable; blind-close setting hides expected until counted. |
| A24 | Locations/outlets: per-location stock, staff, prices?, tax, receipt identity (S/W) | missing | Single stock pool, single store identity | P1 | See C4 locations design. POS sells from its location's stock; online fulfilment location selectable. |
| A25 | Inventory at POS: receive stock, transfers, stock count/quick count, adjustments (S Pro/W) | partial | Adjustments integrated (`inventory/route.ts`); no receive/transfer/count | P1 | C5: `StockMovement` ledger + transfer/count/receive screens reusing adjustment tx. |
| A26 | Omnichannel: BOPIS pickup fulfilment in POS, ship-from-store, local delivery, buy-in-store-ship-home, endless aisle (S Pro) | missing | Orders have one status string; shipping zones exist online | P2 | Order fulfilment states + `fulfilmentType: ship\|pickup\|local_delivery\|pos`, pickup location + ready/picked-up timestamps + customer email; POS "Orders" tab lists pickup/ship queue for its location; endless aisle = POS cart → create online order shipped (draft→checkout link). |
| A27 | Order lookup/management in POS (S/W) | partial | Dashboard orders exist; POS spec has none | P1 | POS Orders tab: search by number/phone, view, reprint receipt, return (A15), fulfil pickup (A26). |
| A28 | Customer-facing display, tip prompt, signature (S/W) | missing | Nothing | P3 | Second-screen route paired by code showing cart/total + payment QR (A4); tips = optional %/amount line in Settings, stored on order. Signature skip. |
| A29 | Hardware: receipt printer, cash drawer kick, scanner, scale, customer pole (S/W) | missing | Browser only | P3 | Support via browser print (printer + drawer-kick ESC/POS through print driver where seller's printer does it) and wedge scanners (A18); document tested 58/80mm printers. No native drivers, no proprietary hardware sales. Weighted items: `soldByWeight` + decimal qty later if grocery demand. |
| A30 | POS reporting: daily sales by register/staff/payment/location, cash-flow, retail reports (S Pro/W) | partial | 095 today total; `lib/sales-report.ts` + analytics exist online | P1 | Extend sales report filters by channel/register/staff/payment/location; Z-report (A23) is the daily truth; CSV export reuse. |
| A31 | Age-restricted / restricted items, checkout validations (S) | missing | Nothing | P3 | Product flag `requiresApproval` → manager PIN (A12) at till + online checkout block by market if set. |
| A32 | Multi-currency POS, currency rounding (S Markets/W) | partial | Markets give per-country currency online; POS spec single currency | P3 | Register inherits location market currency; price resolver converts like checkout (`lib/markets.ts` minor units). Cash rounding setting per currency. |

## B. B2B / wholesale

| # | Feature (S=Shopify B2B, W=Woo B2B plugins) | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| B1 | Companies (business buyers) with multiple locations/branches (S; W company accounts/sub-accounts) | missing | Customer is a person; checkout `company` is address text | P0 | `Company{id,storeId,name,taxId,status,creditLimitMinor,termsDays,notes}` + `CompanyLocation{id,companyId,name,address,city,country,termsDays?,catalogId?,taxExempt,checkoutMode}`. Buyer = Customer linked via `CompanyContact{companyLocationId,customerId,role: buyer\|location_admin\|approver}`. |
| B2 | Buyer permissions: order, view prices, pay invoices, manage contacts, approve (S/W) | missing | Customer OTP account only | P1 | Contact role enum above enforced server-side in account/checkout APIs; location_admin invites contacts (email OTP reuses `lib/customer-account.ts`). |
| B3 | Company account request / wholesale registration + approval, custom fields (S/W) | missing | Public signup is for sellers; customer register is instant | P1 | Storefront `/wholesale/apply` form (company, tax ID, country, expected volume, custom fields from Settings JSON) → `Company.status:pending` → seller approve/reject email; approved buyer gets OTP login. Anti-spam: rate-limit + honeypot, reuse existing limiters. |
| B4 | Catalogs / price lists: custom prices + product availability per buyer group (S; W role pricing) | missing | One price per variant; discounts are codes | P0 | `Catalog{id,storeId,name,adjustType: percent\|fixed_prices,adjustValue,active}` + `CatalogPrice{catalogId,variantId,priceMinor}` + `CatalogProduct{catalogId,productId,available}` (absent = available unless catalog is allowlist mode). Assign catalog to company location directly (Shopify Plus behaviour, free here) and/or as store default-wholesale. Unlimited catalogs, all plans. |
| B5 | Role/tier pricing without company (W badges/roles; S via catalog) | missing | Loyalty tier is points only | P1 | Same Catalog assigned to a `CustomerGroup` (named tier) or individual Customer; resolution order: location catalog → customer catalog → group catalog → retail. One mechanism, three assignment targets — do not build separate role-pricing engine. |
| B6 | Volume/tiered pricing: quantity price breaks per variant/catalog (S/W) | missing | Nothing | P0 | `PriceBreak{catalogId,variantId,minQty,priceMinor}` (catalogId null = retail breaks); resolver picks highest break ≤ qty; product page + quick-order show break table when buyer context has breaks. |
| B7 | Quantity rules: MOQ, max, pack/increment per variant/catalog (S/W) | missing | Store-wide min order amount only (`settings.minOrderAmount`) | P0 | `QuantityRule{catalogId?,variantId,minQty,maxQty,increment}`; enforced in cart, checkout, POS, draft — one validator in pricing resolver; UI steppers snap to increment. |
| B8 | Minimum order value/qty per company/role, progress hint (W; S via rules) | partial | Global min amount enforced in checkout route | P1 | `CompanyLocation.minOrderMinor` overrides global; cart banner shows remaining. Same check function, buyer-aware. |
| B9 | Hidden wholesale prices / catalog mode: hide price+add-to-cart for guests/retail, private store (W; S B2B-only store) | missing | Storefront prices public | P1 | Settings: `wholesaleVisibility: public\|login_to_see_wholesale\|catalog_mode\|private_store`; server strips prices from payloads for unauthorised context (never CSS-hide); private store requires approved contact session for all product routes. |
| B10 | Product visibility by buyer: wholesale-only / retail-only / per-catalog availability (W/S) | missing | Product status active/draft only | P1 | `Product.audience: all\|retail\|wholesale` + CatalogProduct availability (B4); enforced in every storefront/search/POS query via one helper. |
| B11 | Quick order: variant grid per product (S) + storewide SKU/name form, bulk add (W; S app) | missing | Normal cart only | P1 | Storefront `/quick-order` page (approved buyers + retail if enabled): search/SKU rows, qty inputs, live resolved prices incl. breaks, add-all; product page variant table when variant count >1. CSV/paste-SKU import into cart (parse client, validate server). |
| B12 | Reorder from order history, requisition/saved lists (S/W) | missing | Customer account has orders view only | P1 | Reorder button clones items at **current** resolved prices with unavailable/price-changed flags; `SavedList{customerId/companyLocationId,name,items JSON}` CRUD in account. |
| B13 | PO number at checkout, on invoice/packing slip (S/W) | missing | Order.note only | P0 | `Order.poNumber` + `poRequired` per company location; shown in dashboard, invoice, packing slip, exports; optional uniqueness per company setting. |
| B14 | Tax/VAT: exemption per company/role, tax ID collection+validation format, ex-VAT price display, VAT invoice (S/W) | partial | Flat tax % online; no exemption/ID | P1 | `Company.taxId`, `CompanyLocation.taxExempt`; checkout collects tax ID when B2B; resolver zeroes tax with reason; price display setting incl/excl tax for wholesale context; invoice (C2) shows tax ID + tax breakdown. Format-check only (no external VIES dependency v1). |
| B15 | Payment terms: net 7/15/30/45/60/90, due on fulfilment, due dates, reminders, overdue (S/W PO gateway) | missing | PaymentStatus pending/paid only; Invoice model is platform billing | P0 | `Order.termsDays,dueAt,paymentStatus: unpaid\|partial\|paid\|overdue(derived)`; terms from company location or draft; reminder emails at due−3/due/+7 via existing mailer + scheduled job; seller AR list (unpaid B2B orders by due date) in dashboard. |
| B16 | Deposits, partial payments, pay-per-fulfilment, payment requests (S Plus/W) | missing | Single paymentMethod | P1 | OrderPayment table (A5) + `Order.depositPercent/depositDueMinor`; buyer pays balance from account via existing provider link/bank instructions; seller records manual payments. |
| B17 | Credit limit + outstanding balance enforcement (W; S via apps) | missing | Nothing | P1 | `Company.creditLimitMinor`; outstanding = Σ unpaid B2B order totals; checkout/draft-accept blocks or routes to approval when limit exceeded (setting); account shows balance+limit. |
| B18 | Draft orders: seller/rep creates, custom prices/discounts/shipping, send invoice/payment link, convert to order (S/W) | missing | Nothing (abandoned cart is shopper-side) | P0 | C1 DraftOrder design; pricing snapshot locked at send; accept → Order with stock decrement then (reserve-stock setting). |
| B19 | Checkout-to-draft / order approval by seller before fulfilment (S/W) | missing | Checkout creates order immediately | P1 | `CompanyLocation.checkoutMode: order\|draft_for_review`; draft submission emails seller; approve (→order, terms applied) / edit / reject with reason; buyer sees status in account. |
| B20 | Quotes / RFQ: buyer requests, seller counters (price/discount/shipping), expiry, accept→order, negotiation rounds (W; S via drafts) | missing | Nothing | P1 | Quote = DraftOrder `kind:quote` + `QuoteMessage`/counter history (price snapshot per round, expiry date); buyer accept converts; no separate quote engine. |
| B21 | Buyer-side approval: manager inside buyer company approves spend (W/S app) | missing | Nothing | P2 | Contact role `approver` + `CompanyLocation.approvalThresholdMinor`; orders above threshold wait `pending_buyer_approval`, approver notified, approve/reject in account. |
| B22 | Sales reps: assigned companies, scoped visibility, order on behalf, commission (S/W) | partial | Staff roles exist, unscoped | P2 | `StaffCompany{staffId,companyId}`; rep sees only assigned companies/orders/drafts (server filter); rep creates draft (B18) attributed `soldByStaffId`; commission report reuses A13. |
| B23 | Payment/shipping methods by company/role; disable coupons/COD for wholesale (W; S checkout customisation) | partial | Methods by market/country (`lib/markets.ts`); coupons global | P1 | `CompanyLocation.allowedPaymentMethods[]`, `couponsAllowed` flag; checkout filters methods + discount evaluator rejects codes for ineligible buyer context. Per-country seller payment options remain the outer constraint. |
| B24 | B2B shipping: per-company rates, free-over threshold, ship-to multiple addresses, split shipments (S/W) | partial | Shipping zones/rates + free-over online; one address per order | P2 | Company location addresses = ship-to picker at checkout; `freeOverMinor` override per location; split fulfilment = multiple `Fulfilment` rows per order (C3) — defer until A26. |
| B25 | Buyer portal/account: company switcher, orders, invoices, balances, pay now, addresses, contacts (S/W) | partial | OTP customer account: profile+orders+points | P1 | Extend account: location switcher (sets buyer context cookie), invoices/balance (B15/B16), saved lists (B12), address book (`CustomerAddress`), contact management for location_admin. |
| B26 | Printable/PDF price list per catalog, scheduled email (W) | missing | Product CSV export exists (retail) | P2 | Price-list route renders catalog-resolved prices (print CSS like receipt) + CSV export; email on demand via templates. Scheduled send later. |
| B27 | Bulk price import/export CSV incl. wholesale prices, breaks, MOQ (W/S) | partial | `lib/product-csv.ts` retail columns, lossy on variants | P1 | Extend CSV with `catalog:<name>` price columns + `moq,increment,breaks` columns; preview→confirm reuse; round-trip test. |
| B28 | B2B discounts: automatic/code discounts scoped to B2B market/company (S/W) | partial | Discount model unscoped | P2 | `Discount.scope: all\|retail\|wholesale` + optional catalogId; evaluator takes buyer context. Catalog pricing (B4) is primary; codes secondary. |
| B29 | Vaulted cards / saved payment methods, ACH/bank debit (S) | missing | Provider-hosted checkout only | P3 | Only via provider tokenisation (Stripe/Safepay saved methods) if seller connected; never store card data. Bank transfer + terms (B15) cover PK wholesale v1. |
| B30 | B2B analytics: revenue by company/catalog, top buyers, AR ageing, quote conversion (W/S) | partial | Store analytics + sales report retail | P2 | Report filters by channel/company/catalog; AR ageing buckets from dueAt; quote funnel counts. Reuse `lib/sales-report.ts` patterns. |
| B31 | Blended vs dedicated B2B storefront, B2B theme/quick-order sections (S Trade theme) | partial | Themes/sections exist retail | P2 | No separate store: buyer context changes prices/visibility on same storefront (B9/B10) + quick-order section type in sections builder. Dedicated store = seller creates second Storvia store (already possible). |
| B32 | Workflow automation for B2B: auto-approve, tag, invoice on fulfilment, reminders (S Flow/W) | partial | Email templates + activity log; no rules engine | P3 | Fixed automations only (approval emails, terms reminders B15, low-credit alert); general Flow-like builder is another parity area — do not fork here. |
| B33 | ERP/accounting sync, EDI, punchout (S/W apps) | missing | CSV export + webhooks exist elsewhere | P3 | Out of scope v1: order/company CSV + existing webhooks with B2B fields (poNumber, companyId, terms) documented for integrators. |

## C. Shared foundations (build once, both halves use)

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| C1 | Draft orders engine (POS hold, rep order, quote, checkout-to-draft) | missing | Nothing | P0 | `DraftOrder{id,storeId,kind: pos_hold\|rep\|quote\|checkout_review,companyLocationId?,customerId?,status: open\|sent\|accepted\|rejected\|expired,items JSON snapshot,subtotal/discount/shipping/tax/total Minor,termsDays,depositPercent,poNumber,expiresAt,createdByStaffId,convertedOrderId}`; one accept() path creates Order + decrements stock + writes OrderPayments. |
| C2 | Invoices: numbered, VAT-ready, PDF/print, email, pay link, credit notes | partial | `Invoice` model = platform plan billing (`prisma:398`), not seller→buyer; packing slip spec-only 098 | P1 | `SellerInvoice{id,storeId,orderId,number,issuedAt,dueAt,taxIdSnapshot,totalMinor,status}` generated from order/draft; print route (A4) + email template + pay link; credit note = negative invoice linked to return (A15). Rename/namespace clearly vs platform Invoice. |
| C3 | Fulfilments: partial/split, pickup, local delivery, ship-from location, tracking per parcel | partial | Order status string; shipping zones; courier work in jan specs | P2 | `Fulfilment{id,orderId,locationId,type,status,items JSON,tracking}`; order status derived. Needed by A26/B24; defer behind POS/B2B v1. |
| C4 | Locations + per-location inventory | missing | Single pool `Product/Variant.stock` | P1 | `Location{id,storeId,name,address,city,country,isDefault,fulfilsOnline,pickupEnabled}` + `LocationStock{locationId,variantId,qty}`; default location backfilled = current stock; `Variant.stock` becomes cached sum (keep column, update in same tx). Resolver/checkout allocate from chosen location; oversell guard = conditional decrement on LocationStock. |
| C5 | Stock ledger: movements, transfers, receiving, counts, adjustments with reason/user | partial | Adjustment endpoint, no ledger/history | P1 | `StockMovement{storeId,locationId,variantId,delta,reason: sale\|return\|adjust\|transfer_in\|transfer_out\|receive\|count,refId,staffId}` written in every stock tx; transfer = paired movements + in-transit state; count = set-to with variance report. |
| C6 | Purchase orders + suppliers (buy-side) | missing | Nothing | P2 | `Supplier` + `PurchaseOrder{supplierId,locationId,items,status,expectedAt}`; receive → C5 movements. Shopify/Woo both have via core/apps; after POS v1. |
| C7 | Granular staff permissions + audit log | partial | owner/admin/staff; `AuditLog` model exists; jan matrix spec-only | P1 | Ship jan matrix + POS/B2B permissions (A12) as `Staff.permissions` JSON with presets; audit POS voids/discounts/cash, price/catalog edits, credit/terms changes, approvals. |
| C8 | Pricing resolver + buyer context (single price path) | missing | Checkout re-prices retail inline; POS spec re-prices again | P0 | `lib/pricing.ts`: `resolveLines(store, items, ctx{channel,customerId,companyLocationId,catalogId,locationId}) → lines[{unitPriceMinor,rule,taxRate}], totals, violations[]` covering catalog/breaks/quantity rules/tax exemption/discount scope. Storefront display, checkout, POS, draft, quote, price list all call it. Client prices never trusted. |
| C9 | Order channel/source + attribution fields | missing | `paymentMethod` string abused as channel in 095 spec | P0 | `Order.channel,locationId,registerId,soldByStaffId,companyLocationId,poNumber,termsDays,dueAt` in first migration; backfill channel=online. |
| C10 | Notifications: receipt, invoice, quote, approval, terms reminders, pickup ready | partial | Email templates + mailer integrated | P1 | New template keys in existing system; WhatsApp via share links only (no unofficial API). Fail-closed: notification failure never blocks sale/order. |

---

## Exact minimal implementation plan (phased, each phase shippable)

**Phase 1 — POS v1 (no schema except C9-lite).** Ship `enhancements/095.md` verbatim + A3 quick tender, A17 receipt print/email, A11 customer attach, A18 barcode field+exact search, sidebar link. `Order.channel='pos'`, `soldByStaffId`. Verify: variant sale decrements variant+product; idempotent retry same receipt; staff >20% discount 403; cash<total 400; sale in Orders/reports as POS; receipt prints 80mm; cross-store product id rejected.
**Phase 2 — Pricing core + B2B v1.** Migration: Company, CompanyLocation, CompanyContact, Catalog, CatalogPrice, CatalogProduct, PriceBreak, QuantityRule, CustomerGroup (+assignment), Order B2B fields (C9), OrderPayment (A5). Build `lib/pricing.ts` (C8) and rewire checkout + POS + storefront price display through it (retail behaviour byte-identical when no catalog). Dashboard: Companies, Catalogs screens (minimal tables, settings in Settings). Storefront: wholesale apply (B3), buyer login context, catalog prices + breaks + MOQ enforcement, PO number, net terms + due date, tax exemption. Verify: retail shopper never sees wholesale price in HTML/API; MOQ/increment blocked server-side via direct API call; terms order dueAt correct; credit-limit block; cross-store company/catalog ids 404.
**Phase 3 — Drafts/quotes/approvals + AR.** DraftOrder (C1) powering rep orders, checkout-to-draft (B19), quotes (B20), POS hold (A14). SellerInvoice (C2), AR list + reminders (B15), deposits/partial payments (B16), buyer portal balances/pay-now (B25), quick order + reorder + saved lists (B11/B12). Verify: draft price locked at send; accept decrements once (double-accept idempotent); quote expiry; partial payments sum to paid; reminder job idempotent.
**Phase 4 — Locations, registers, cash.** Location/LocationStock (C4), StockMovement ledger + transfers/receive/count (C5), Register + CashSession/Movement + X/Z + blind close (A22/A23), staff PIN/permissions/manager approval (A12/C7), returns/exchanges line-item (A15), gift-card/loyalty tenders (A8/A9), split payments UI (A5). Verify: per-location oversell impossible under concurrent sales; Z variance math; void after close blocked; exchange difference tender correct.
**Phase 5 — Omnichannel + completeness.** Pickup/ship-from-store/local delivery fulfilment (A26/C3), POS orders tab (A27), offline queue (A21), smart grid (A20), barcode labels (A19, ship 096), price lists (B26), CSV wholesale columns (B27), B2B/POS reports (A30/B30), buyer-side approval (B21), sales-rep scoping (B22), purchase orders/suppliers (C6), customer display/tips (A28). Hardware beyond browser print/wedge scanner: document, don't build (A29).

**Guardrails every phase:** all features on all plans (only the 1-month free → paid-plan state gates the store, via existing plan-state; never per-feature); no demo store/seeded companies; server re-prices everything, client totals advisory; integer minor units for all new money; tenant-scope every query by `storeId` (company/catalog/location/register ids from another store = 404); audit-log money/permission actions; minimal text UI, configuration under Settings → POS / Settings → Wholesale.

## Priority summary

- **P0:** A1–A4(record), A17, B1, B4, B6, B7, B13, B15, B18, C1, C8, C9 — a till that sells and a wholesale buyer who sees their prices, MOQ, PO and net terms.
- **P1:** split/partial payments, cash sessions, locations, permissions/PIN, returns/exchanges, registration/approval, visibility, quick order/reorder, credit limits, checkout-to-draft, quotes, invoices/AR, buyer portal, stock ledger.
- **P2:** offline POS, smart grid, labels, omnichannel fulfilment, price lists, analytics, reps, buyer approval, suppliers/POs.
- **P3:** integrated card readers/Tap-to-Pay, customer display, vaulted cards/ACH, EDI/ERP, restricted items, multi-currency till.
# 21 — Fraud, Risk & Chargebacks parity (Shopify + WooCommerce vs Storvia)

Date: 2026-12-24. Area owner: parity24/21. Audit only — no code edited.
Rules applied throughout: **every feature free on all plans; free period = 1 month, then seller must buy a plan** (no fraud/dispute feature gates, no per-screening charge to seller, no plan-tier risk tools — Shopify gates recommendations by plan and Woo Anti-Fraud/MaxMind are paid; Storvia must not copy that); **no demo store / no seeded demo orders**; minimal text UI, settings in Settings, everything server-enforced; never auto-cancel silently (jan rule, below).

## Verdict in one paragraph

Storvia now has a **Phase-1 fraud layer** (`lib/fraud.ts`: explainable same-store risk flags — repeat refusal, velocity, identity churn, duplicate total, high-value first order, COD-after-refusal — pill on orders list, reasons on detail, seller-email/ActivityLog alert, warning-only; seller blocklist via `Customer.status` enforced at checkout/sign-in with session revoke). Still missing: allow lists, fraud rules engine, CheckoutAttempt/CAPTCHA velocity, provider risk signals, dispute/chargeback model, evidence flow, and the payment webhook explicitly *ignores* every event that is not paid/failed — so a Stripe `charge.dispute.created` is dropped on the floor and the seller finds out from their provider dashboard, if at all. What exists is generic abuse plumbing that happens to help: per-email + per-IP checkout rate limits, a 120-second duplicate-order guard, server-recomputed totals, signed/idempotent webhooks with exact amount match, COD min/max bounds, and rate-limited discount/gift-card guessing. Two structural facts shape the whole plan: **(1) Storvia is not the payment processor** — sellers connect their own Stripe/Safepay/PayFast/JazzCash/Easypaisa/Raast or take COD/bank transfer (`app/api/s/[slug]/checkout/route.ts:5`), so AVS/CVV/3DS/Radar live at the provider and Storvia's job is to *surface, store, and act on* their signals, never to fake its own card screening; and **(2) COD is the primary fraud surface** for its sellers (fake orders, refusal at door, phone churn), which neither Shopify nor WooCommerce solves well — jan's spec already points the right way (plain flags, seller decides). Chargeback *reimbursement* (Shopify Protect) is the one feature Storvia honestly cannot copy without holding seller funds/reserves; everything else in this file is buildable with three new tables and one pure scoring lib.

## Sources (web research, Dec 2026)

- Shopify fraud analysis: per-order indicators (AVS, CVV, card-country vs location, unusual device/network, multiple cards tried), low/medium/high recommendation, warning on Orders list + order-notification email, exclusions (test/free/gift-card/POS/B2B/subscription-renewal/draft orders), indicators Basic+, recommendations Grow+ or Shopify Payments — https://xceleratebrands.com/blogs/shopify-fraud-analysis-and-shopify-protect-for-risky-orders , https://www.shopify.com/blog/fraud-prevention
- Shopify Protect / prevention: 3D Secure, card-testing protection, proxy detection, near-certain-fraud decline before authorization, blocked checkouts view, Flow automation (tag/hold/cancel on risk), Rule Builder (custom rules → block / require 3DS / hold for review, test on past orders; waitlist, per-screening fee planned), Protect reimbursement of amount+fee for eligible US Shop Pay fraud/unrecognized chargebacks (fulfil ≤7 days, carrier in-transit ≤10 days, tracking required) — https://www.shopify.com/blog/fraud-prevention , https://www.webstairtechnology.com/shopify-fraud-protection-chargebacks/ , https://subscribfy.ai/blogs/shopify-fraud-prevention-built-in-tools-and-their-limits
- Shopify chargebacks/inquiries: inquiry (nothing taken) vs chargeback (amount+fee taken from payout), due date usually 7–21 days, decision up to ~75 days, Orders filter "Chargeback and inquiry status", issuer claim/response shown, auto-collected evidence + AI-written defense submitted on due date, add-evidence form (5,000-char text; PDF/JPEG/PNG, small per-file/total caps, ≤50 pages, one file per evidence type, no links/audio/video), submit-early locks edits, "not enough evidence" auto-accept, email notice to store contact, network dispute-resolution auto-refund, evidence-by-reason guidance, withdrawal-letter handling — https://help.shopify.com/en/manual/payments/chargebacks/chargebacks-in-admin , https://getdoorcheck.app/shopify-chargebacks-how-to-handle/ , https://rebutdesk.com/guides/shopify-chargeback
- WooPayments fraud protection: Basic vs Advanced, filters AVS mismatch, international IP, IP-vs-billing-country mismatch, billing≠shipping country, purchase-price threshold, order-items threshold, CVC check status; allowed/blocked outcome, blocked payments list, order left Pending Payment; Stripe Radar screening underneath — https://woocommerce.com/document/woopayments/fraud-and-disputes/fraud-protection/
- WooPayments/Stripe/PayPal disputes: processor decides, WooCommerce doesn't; Payments → Disputes sorted by deadline, order alert+note, email; accept vs challenge, one evidence submission, auto-submit saved evidence on deadline, auto-filled fields + reason/product-type evidence suggestions, cover letter, statuses Needs Response → Under Review → Won/Lost, $15 US dispute fee returned on win (WooPayments), Visa compliance +$500, 7–21 days to respond, 60–75 days to decision, file limits (PDF/JPEG/PNG, <4.5 MB combined) — https://aurajinn.com/woocommerce-chargebacks/ , https://chargewarden.com/blog/woopayments-dispute-guide , https://chargeback-staging.webflow.io/blog/woocommerce-chargebacks
- WooCommerce Anti-Fraud (OPMC) + ecosystem: weighted rules (0–10) → 0–100 risk %, medium/high thresholds, Low/Medium/High presets, pre-payment check, auto hold/cancel by score, rules (first-time buyer, billing≠shipping, phone-country mismatch, same IP different addresses, risky countries/email domains, order far above average, over max total, order-attempt + failed-payment limits), allow list (emails/IPs/roles), block list (emails/names/IPs, auto-block high-risk emails), checkout CAPTCHA (reCAPTCHA v2 / Turnstile), MaxMind minFraud Score/Insights/Factors + VPN/proxy/Tor signals, FraudLabs Pro, Trust Swiftly, SMS/PayPal email verification, logs, trusted-gateway skip — https://woocommerce.com/document/woocommerce-anti-fraud/ , https://woocommerce.com/document/woocommerce-anti-fraud/configuring-antifraud-settings-page/ , https://reverbico.com/blog/best-woocommerce-fraud-prevention-plugins/
- Prevention basics both platforms preach: billing descriptor matches storefront name, AVS/CVV/3DS on, clear policies/tracking/proof of delivery, early refund beats dispute — https://chargeback-staging.webflow.io/blog/woocommerce-chargebacks
- Jan specs audited: `~/workspace/side-chats/1da6e9fb-7bef-4758-a43b-fc42d71e507b/shared/digital-bundles-fraud.md` (batch 21: plain order risk flags — repeat COD refuser, many orders same phone/IP short window, address/phone mismatch patterns, high-value first order; warning only, never auto-cancel silently; checkout velocity limits) and `cod-inventory-email.md` (batch 17: COD confirmation state confirmed/refused/unreachable, refusal history per phone in same store, flag repeat refusers, duplicate same phone+total warned not blocked). No jan spec covers card risk, rules/blocklists, disputes/evidence, or provider signals — those are **missing**, not spec-only.

## Current Storvia model (evidence)

```prisma
// prisma/schema.prisma:150-179  Order { storeId, customerId?, number, email, name, phone,
//   address, city, status="pending", paymentMethod="cod", paymentStatus="pending",
//   currency, marketCountry, subtotal/discount/shipping/tax/total Float,
//   discountCode, giftCardCode, note, items, createdAt, updatedAt }
//   — NO risk level/score/flags, NO ip/device, NO billing address/country,
//     NO provider payment/charge/session id, NO tracking/carrier, NO dispute link.
// prisma/schema.prisma:136-149  Customer { storeId, name, email, phone, address, city, points }
//   — NO risk/trust fields, NO refusal count, NO block flag. @@unique([storeId,email])
// prisma/schema.prisma:378-396  Payment = PLATFORM plan billing only (storeId, planId, provider,
//   providerRef, amountMinor, refundedMinor, status) — not seller order payments.
// prisma/schema.prisma:427-435  WebhookEvent { provider, providerEventId, type, status, attempts }
// prisma/schema.prisma:464-483  StorePaymentConnection { storeId, provider, status, mode,
//   encryptedCredentials, publicLabel, lastVerifiedAt } — seller's own provider account.
```

- Grep proof of absence: `grep -rniE "fraud|chargeback|dispute|riskScore|avs|cvv|3ds|velocity|blocklist|card.?testing|inquiry|representment"` over `app/ components/ lib/ modules/ prisma/ enhancements*/` returns **zero** fraud/dispute code (only unrelated allowlist/proxy-header/cart-fingerprint hits). No `lib/fraud*`, `lib/risk*`, `lib/dispute*`; no dashboard route for risk/disputes (`app/dashboard/[storeSlug]/` has orders/customers/settings/… and nothing else relevant); no app in `lib/apps.ts` for fraud.
- Checkout (`app/api/s/[slug]/checkout/route.ts`): methods `cod|bank_transfer|safepay|payfast|jazzcash|easypaisa|raast|stripe` (:5); rate limit `checkout:<slug>:<email>` 10/hour (:12) + per-IP 60/min bucket in `lib/rate-limit.ts` `classifyApiRateLimit`; server-recomputed totals in minor units, client prices never trusted; duplicate guard: same store+email+phone+total+method+identical lines within 120 s returns existing order (:85-87); COD bounds via `lib/cod-settings.ts` (`codMinOrder/codMaxOrder/codFee`, settings JSON, no schema); Stripe = hosted Checkout Session redirect (`lib/payment-connections.ts:65` `createStripeCheckoutSession`) — card data never touches Storvia, and **no session/charge id is stored on the order**, so a later dispute cannot even be matched except by metadata order number. No CAPTCHA anywhere (grep: no captcha/turnstile/recaptcha in app/lib/components). No IP, user-agent, or device signal captured at checkout; `clientIp()` exists in `lib/rate-limit.ts` but is only used for rate buckets and discount guessing.
- Payment webhook (`app/api/webhooks/payments/[provider]/route.ts`): signed (real Stripe-Signature / generic HMAC), idempotent via `WebhookEvent @@unique([provider,providerEventId])`, exact amount+currency match against server total, sets `paymentStatus=paid|failed`. **Every other event type returns `{ok:true,ignored:true}`** — including all `charge.dispute.*`, `charge.refunded`, `payment_intent.*` risk/3DS outcomes. Generic (non-Stripe) providers only understand `{status:"paid"|"failed"}`.
- Orders UI: list filters by status + search only (`lib/orders-list.ts`: `q|status|sort|page`; statuses pending/confirmed/shipped/delivered/cancelled + refunded/returned via refund route); detail page (`app/dashboard/[storeSlug]/orders/[id]/page.tsx`) shows status pill, totals, refund action — no risk card, no payment-provider panel, no timeline of payment events. No `on-hold`/`processing`-review state a risk rule could park an order in (webhook sets `processing` on paid, but seller PATCH allowlist in `app/api/dashboard/[slug]/[resource]/[id]/route.ts:78` only accepts pending/confirmed/shipped/delivered/cancelled).
- Refunds (`lib/refunds.ts`, `app/api/dashboard/[slug]/orders/[id]/refund/route.ts`): records refund/return decision (status + note line + audit + optional restock), amount ≤ total, owner/admin only; header comment is honest — "COD/bank money moves outside Storvia; no gateway is charged back here." No provider refund API call, no partial-refund ledger (one terminal status flip), no link to disputes.
- Adjacent abuse controls that already work and should be reused, not rebuilt: DB-backed auth/OTP rate limits (`RateLimitBucket`, hashed keys — no raw email/IP stored), gift-card balance guessing 10/hour/IP (`app/api/s/[slug]/gift-card/route.ts:28`), discount guessing 30/hour/IP (`app/api/s/[slug]/discount/route.ts:29`), conditional stock/discount/gift decrements in one transaction (no oversell/overdraw), `AuditLog` + `logActivity`, order-confirmation + new-order seller emails (`notificationsFromSettings`).
- Plan gating: none found for orders/payments beyond `assertStoreWritable` (trial/paid state). Fraud/dispute features must stay that way — free on all plans, 1-month free period is the only gate.

Status key: **integrated** = seller can use it end-to-end today · **partial** = exists but materially incomplete · **missing** = no code, no spec · **spec-only** = jan spec exists, not shipped.
Priority: **P0** blocks trust/selling or loses seller money silently · **P1** expected parity, sellers ask first · **P2** completeness · **P3** niche/Plus-tier, do last (still free for all plans when built).

## Exhaustive feature table

### A. Checkout prevention (before an order exists)

| # | Feature (S=Shopify, W=Woo) | Status | Evidence in Storvia | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| A1 | Card-testing protection: velocity on failed payment attempts, many cards per IP/email (S built-in, W Radar/Anti-Fraud failed-payment limit) | partial | Only success-path limits: checkout 10/hr/email (`checkout/route.ts:12`), 60/min/IP (`lib/rate-limit.ts`). Failed Stripe attempts never reach Storvia (hosted page) and are not counted | P0 | `CheckoutAttempt{storeId,emailHash,ipHash,phoneHash,method,outcome,createdAt}` written on every checkout POST + Stripe `checkout.session.expired/async_payment_failed` webhook; velocity check in checkout route: ≥5 failed/1h per ipHash or emailHash → 429 + CAPTCHA challenge (A3). Hashes = sha256 with server salt, same pattern as `RateLimitBucket` |
| A2 | Proxy/VPN/Tor/datacenter-IP detection (S proxy detection, W MaxMind advanced signals) | missing | No IP captured at checkout at all | P2 | Optional seller-connected MaxMind key (Settings → Payments → Fraud, stored like `StorePaymentConnection` encrypted creds) OR free offline ASN-type list; result is one risk signal (B), never a hard block alone. No platform-paid lookup (cost), no plan gate |
| A3 | Checkout CAPTCHA / bot challenge, risk-triggered not always-on (W Anti-Fraud reCAPTCHA/Turnstile; S bot protection) | missing | Grep: no captcha/turnstile/recaptcha anywhere | P1 | Cloudflare Turnstile (free) with platform keys in env; render only when A1 velocity or B-score crosses threshold, verify server-side in checkout route before order create. Seller toggle in Settings, default on-triggered |
| A4 | Block near-certain fraud before authorization (S Protect) | missing | Nothing screens; Stripe Radar may block inside Stripe but Storvia neither configures nor sees it | P1 | Cannot replicate ML; honest equivalent = seller rules with `block` action (C) evaluated pre-order + surface provider outcome (H3). Never claim "AI blocks fraud" |
| A5 | Blocked-attempts view: what was stopped and why (S Abandoned checkouts → Blocked; W Payments → Blocked tab) | missing | Blocked/429 attempts leave no record | P1 | `CheckoutAttempt` (A1) with `outcome=blocked,reason`; Settings → Fraud → Blocked list (time, method, reason, masked email/phone). No raw IP shown |
| A6 | Velocity limits: orders per email/phone/IP in window (W Anti-Fraud order-attempt limits + presets; jan batch 21) | spec-only | jan `digital-bundles-fraud.md`: "many orders same phone/IP short window… Checkout velocity limits"; code has only fixed 10/hr/email | P0 | Seller-set limits in Settings → Fraud (defaults: 5 orders/hr/phone, 10/hr/IP, 10/hr/email), counted from `Order`+`CheckoutAttempt` by hash; action = hold-for-review (D4) or block, seller picks; warning-only default per jan |
| A7 | Duplicate / double-submit order guard (W jan batch: same phone+total warned not blocked) | partial | 120 s identical-lines guard returns existing order (`checkout/route.ts:85-87`); longer-window same phone+total not flagged | P1 | Keep guard; add B-signal `possible_duplicate` when same phoneHash+total within 24 h (different lines or after 120 s) — flag on order, never block |
| A8 | Min/max order value + item-count thresholds per method (W WooPayments price/items filters; S Rule Builder) | partial | COD min/max exists (`lib/cod-settings.ts`); no bounds for prepaid methods, no item-count bound | P2 | Generalize `cod-settings` pattern: `fraudSettings.maxOrderValue/maxItems` → above = hold-for-review signal, not silent block. Reuse settings-JSON storage |
| A9 | Country controls: sell-to countries, IP country vs billing/shipping mismatch, international-IP block (W filters; S indicators) | partial | Markets restrict shopper country + methods (`lib/markets.ts`, checkout :18-28); no IP geolocation, no billing country field | P1 | Capture `marketCountry` already stored; add IP-country via provider header (`cf-ipcountry`/`x-vercel-ip-country`, free, no lookup service) at checkout → signals `ip_country_mismatch` (vs marketCountry), `ip_outside_markets`. Block only if seller rule says so |
| A10 | Email/phone sanity: disposable-email domains, phone format/country match, risky domains (W Anti-Fraud) | missing | Zod email format only; phone free text ≤30 chars, never validated/normalized | P1 | Pure lib checks: disposable-domain list (bundled small list, update manually), phone normalize to E.164-ish digits + country-prefix vs marketCountry; signals only. Normalize phone once — COD refusal history (D2) depends on it |
| A11 | Gift-card / discount-code guessing protection (S/W abuse surface) | integrated | Gift-card 10/hr/IP, discount 30/hr/IP, conditional balance decrement in checkout transaction | — | Keep. Add both to `CheckoutAttempt` outcomes so A5 shows them |
| A12 | Account-takeover / credential stuffing on customer + seller login (S/W platform) | partial | DB-backed auth rate limits + OTP (`lib/auth-guard.ts`, `RateLimitBucket`); no CAPTCHA, no breached-password check | P2 | Turnstile (A3) on login after 5 failures; skip breached-password API (external cost/privacy) |

### B. Order risk scoring & indicators (after order placed, before fulfilment)

| # | Feature (S/W) | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| B1 | Per-order risk level low/medium/high with plain-language reasons (S fraud analysis; W Anti-Fraud 0–100 score + thresholds) | spec-only | jan batch 21 plain flags; `Order` has no risk fields; detail page has no risk card | P0 | `lib/fraud.ts` pure scorer: weighted signals → score 0–100 → level by seller thresholds (default medium ≥40, high ≥70). Store snapshot on order: `riskScore Int?, riskLevel String?, riskFlags String` (JSON `[{code,label,points}]`) so history survives rule changes. Show pill in orders list + reasons card on detail. Explainable only — no black box, per jan |
| B2 | Indicators: AVS result, CVV/CVC result, card country vs customer location, multiple cards tried, unusual device/network (S) | missing | No billing address/country captured; provider results never fetched/stored | P1 | From provider webhook/API where available (H3): store `avsResult,cvcResult,cardCountry,cardBrand,cardLast4` on order (never full PAN). Unavailable provider → show "not provided by <provider>", never invent. Multiple-cards = A1 attempt count |
| B3 | Signals from own data: first-time buyer, high-value first order, order far above store average, billing≠shipping, same IP many addresses, repeat email/phone velocity (W Anti-Fraud rules; jan) | spec-only | jan lists high-value first order + phone/IP velocity + address/phone mismatch; none computed; no billing address to compare | P0 | All computable from `Order`/`Customer` history in `lib/fraud.ts`: firstOrder, valueVsAverage (store 90-day AOV), phone/email/ip velocity, address≠customer-history-address, city/country mismatch. Billing≠shipping only if/when billing fields added (H2) — do not fake it from shipping address |
| B4 | Repeat COD refuser / refusal history flag (jan batches 17+21; neither S nor W has this) | spec-only | jan `cod-inventory-email.md` + `digital-bundles-fraud.md`; no confirmation/refusal state in code | P0 | See D1/D2 — this is Storvia's highest-value signal; weight it heaviest in B1 |
| B5 | Medium/high warning on orders list + highlighted in new-order email (S) | missing | Orders list has status tabs only (`lib/orders-list.ts`); seller email is plain text total/method | P1 | Risk pill column + `risk=high` filter in `lib/orders-list.ts`; seller new-order email adds one line `Risk: High — <top 2 reasons>` when medium/high. Minimal text, no new email type |
| B6 | Risk re-evaluation: on payment outcome, on provider signal arrival, manual re-check (S app assessments; W re-score) | missing | Score (once built) would be checkout-time only | P2 | Re-run `lib/fraud.ts` on paid/failed/dispute webhooks + "Re-check" button on order; append to `riskFlags` history with timestamp, keep original snapshot |
| B7 | Third-party scoring app assessments side-by-side (S fraud apps tab; W MaxMind/FraudLabs) | missing | No integration point | P3 | One optional seller-key integration slot (MaxMind minFraud Score) feeding B1 as a single labelled signal with its raw score shown. Seller's own key/cost, free on all plans; skip app-store abstraction |
| B8 | Exclusions: no score on test/free/gift-card-only/manual orders (S) | missing | No score exists to exclude | P2 | In scorer: total=0 or fully gift-card → level `none` with reason; test-mode provider orders labelled test, excluded from velocity/refusal stats |
| B9 | Customer risk profile: order count, refusal rate, dispute count, first/last seen, linked orders by phone/email/IP (S customer insights; W allow/block context) | partial | Customer page lists orders (`app/dashboard/[storeSlug]/customers/[id]/page.tsx`); no risk aggregates, no cross-identifier linking | P1 | Aggregate on customer page from orders by normalized phone/email hash: placed/delivered/refused/cancelled/disputed counts + refusal %. Same-store only — never cross-store sharing (privacy, I3) |

### C. Rules, blocklists, allowlists (seller control)

| # | Feature (S/W) | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| C1 | Custom fraud rules: signal → action block / hold for review / require verification / tag (S Rule Builder; W Advanced filters + Anti-Fraud weights) | missing | No rule model, no Settings → Fraud page | P1 | `FraudRule{storeId,signal,operator,value,action,enabled}` with fixed signal catalogue from B (no free-form code); evaluated in checkout (block/hold) and scorer (points). Settings → Fraud list, minimal rows. Free all plans, no per-screening fee (unlike S Rule Builder) |
| C2 | Rule test/backtest on past orders before enabling (S Rule Builder) | missing | — | P2 | "Test" button: run rule predicate over last 200 orders in memory, show match count + 5 examples. Pure function over stored flags — cheap once B1 snapshots exist |
| C3 | Block list: email, phone, IP, name, address, card fingerprint (W Anti-Fraud; S via apps/Flow) | missing | No list model; checkout checks nothing | P0 | `FraudListEntry{storeId,kind:email\|phone\|ip\|name,list:block\|allow,valueHash,valueMasked,reason,createdBy,createdAt}`; checkout checks block before order create → generic error (never reveal which entry matched). Card fingerprint only via provider (H3), P2 |
| C4 | Allow list / trusted customers bypass holds (W allow emails/IPs/roles) | missing | — | P1 | Same table, `list=allow`; allow beats score-hold but never beats provider decline or A1 hard velocity. One-tap "Trust this customer" on order/customer page |
| C5 | Auto-block after high-risk/refusal/dispute, seller opt-in (W auto-block high-risk emails) | missing | — | P2 | Settings toggle, default off: on 2nd refusal or lost fraud dispute → add phone/email to block list with reason + audit entry; seller can remove. Never silent — shows in A5/list with source |
| C6 | Presets Low/Medium/High protection (W Anti-Fraud presets; W WooPayments Basic/Advanced) | missing | — | P2 | Three preset buttons writing thresholds+velocity+rule defaults (C1/A6/B1); seller can then edit. Default = Medium, warning-only actions |
| C7 | Hold-for-review queue: orders parked, approve/reject, fulfilment blocked until decided (S Flow hold; W auto status by score) | missing | No hold status; seller PATCH rejects unknown statuses (`[resource]/[id]/route.ts:78`) | P0 | Add `on_hold` to order status enum + PATCH allowlist + list tab; high-risk (or rule action=hold) → `on_hold`; Approve → `pending/confirmed`, Reject → `cancelled` + restock (reuse refund-route conditional-flip pattern). Stock stays reserved while held |
| C8 | Auto-cancel / auto-refund high-risk, seller opt-in only (S Flow cancel; W hold/cancel score) | missing | jan explicitly: "never auto-cancel silently" | P2 | Opt-in rule action `cancel` (C1) + mandatory seller email + audit; default off everywhere. Prepaid auto-cancel must trigger provider refund (F5) or not be offered for that method |
| C9 | Manual capture / authorize-then-capture after review (S/W gateway feature) | missing | Stripe hosted session is immediate capture; no auth/capture split | P3 | Stripe: `capture_method=manual` option in Settings → Payments + Capture/Void buttons on held orders. Only where provider supports; label honestly per provider |
| C10 | Verification step-up: require 3DS, OTP to phone/email, or manual confirmation for risky orders (S Rule Builder 3DS action; W SMS/PayPal verification) | partial | Customer-account OTP exists (`app/api/s/[slug]/account/route.ts`); nothing at checkout | P1 | COD/high-value: optional phone OTP confirmation before order confirmed (D3). Card 3DS is provider-side (H1) — request via Stripe session options where supported, store outcome as B2 signal |

### D. COD & fake-order fraud (Storvia's core surface; S/W weak here)

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| D1 | COD confirmation state: pending / confirmed / refused / unreachable, with seller reminder (jan batch 17) | spec-only | jan `cod-inventory-email.md`; order status has no confirmation dimension | P0 | `Order.codConfirmation String @default("")` + buttons on order detail + list filter; auto-reminder = existing seller email/cron pattern after X hours unconfirmed (seller-set, default off). Refused → status cancelled + restock + D2 history |
| D2 | Refusal history per normalized phone (same store), repeat-refuser flag at review (jan 17+21) | spec-only | No phone normalization, no history | P0 | Normalize phone at checkout (A10), store `phoneNormalized` on order; scorer counts refused/unreachable for that phone in store → B4 signal + customer-page rate (B9) |
| D3 | Buyer confirmation before dispatch: OTP/link confirm for COD (anti-fake-order) | missing | Order confirmation email exists; no buyer action | P1 | Signed confirm link in order email/SMS-ready text: Confirm / Cancel buttons hitting token route (reuse recover-token pattern `app/api/s/[slug]/recover/route.ts`); sets D1 state. OTP variant P2 (SMS cost is seller's) |
| D4 | Fake-order patterns: gibberish name/address, phone = sequential/repeated digits, address too short, many orders one address many names | missing | Zod length checks only (name ≥2, address ≥5) | P1 | Pure heuristics in `lib/fraud.ts` as low-weight signals (never sole block reason): digit-pattern phone, vowel-less name, address without digit/area token. Tune conservative — false positives cost real COD sales |
| D5 | COD eligibility by risk: repeat refusers must prepay / partial advance (market practice PK) | missing | COD min/max by value only (`lib/cod-settings.ts`) | P1 | Settings toggle: phone with ≥N refusals → COD hidden for that checkout, prepaid/bank offered with plain message. Seller-set N, default off. This is a block-list consequence (C3), keep auditable |
| D6 | Courier refusal/return outcome feed-back into risk (jan courier batch: delivered/refused/returned + remittance) | spec-only | jan `courier-urdu.md`; no tracking/carrier fields on order | P2 | When courier area lands: `trackingNumber,carrier,deliveredAt,refusalReason` on order; refusal outcome writes D1/D2 automatically. Until then manual D1 buttons are the source — do not fake courier state |
| D7 | Address/phone change after order = re-flag (fraud + courier fraud) | partial | Seller can PATCH name/email/phone/address (`[resource]/[id]/route.ts:10`) with no re-score or audit of old value | P2 | On PATCH of contact fields: audit old→new (masked) + re-run scorer (B6) + flag `details_changed_after_order` |

### E. Chargebacks & disputes (provider-decided; Storvia must surface + help respond)

| # | Feature (S/W) | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| E1 | Dispute intake via webhook: created/updated/closed, inquiry vs chargeback, reason code, amount, fee, due date (S/W) | missing | Webhook ignores non-paid/failed events (`app/api/webhooks/payments/[provider]/route.ts` → `ignored:true`); no Dispute model | P0 | `Dispute{storeId,orderId?,provider,providerDisputeId,providerChargeId,kind:inquiry\|chargeback,reason,reasonCode,amountMinor,feeMinor,currency,status:needs_response\|under_review\|won\|lost\|accepted,evidenceDueBy,createdAt,closedAt}` `@@unique([provider,providerDisputeId])`; handle Stripe `charge.dispute.created/updated/closed/funds_withdrawn/funds_reinstated` + generic-provider dispute payload; idempotent via existing `WebhookEvent`. Match order by stored provider ids (H4) with metadata order-number fallback |
| E2 | Order paymentStatus reflects dispute: disputed / chargeback lost, funds withdrawn (S/W order alert+note) | missing | `paymentStatus` only pending/awaiting_payment/paid/failed | P0 | On E1: `paymentStatus=disputed`; on lost/accepted: `chargeback_lost`; on won: back to `paid`. Banner on order detail + list pill; never change fulfilment status automatically |
| E3 | Disputes list sorted by evidence deadline + deadline countdown (W Payments → Disputes; S Orders filter) | missing | No page | P0 | `app/dashboard/[storeSlug]/disputes/page.tsx` minimal table (order, reason, amount, due in X days, status) + orders-list `dispute=open` filter. Due <48 h highlighted |
| E4 | Seller notification on dispute open + deadline reminders (S email to store contact; W email) | partial | Seller email plumbing exists (`notificationsFromSettings`, `sendMail`); no dispute trigger | P0 | Email on created + reminders at 72 h/24 h before `evidenceDueBy` (cron route pattern like abandoned-cart); settings toggle default on. Plain text: order, amount, reason, due date, link |
| E5 | Accept dispute (concede) action (W accept; S auto-accept if no evidence) | missing | — | P1 | Button → provider API where supported (Stripe dispute close/accept) else record `accepted` locally + instruct seller it must also be accepted at provider — label which. Audit entry |
| E6 | Challenge/respond flow with saved draft, submit-now vs auto-submit on due date (S/W both) | missing | — | P0 | Dispute detail page: evidence form (F), draft saved to `Dispute.evidenceDraft` JSON, Submit → provider API (Stripe `POST /v1/disputes/:id` evidence) else export pack (F4); auto-submit cron on due date if draft exists and seller enabled it. Submitted = locked, shown as such |
| E7 | Issuer claim / customer-side reason shown to seller (S issuer claim/response) | missing | — | P2 | Store provider-supplied reason detail/evidence-received fields on `Dispute` when webhook/API provides; display verbatim labelled as bank's words |
| E8 | Fee + funds accounting: amount/fee withdrawn, reinstated on win, net loss (S payout deduction; W balance) | missing | Platform `Payment.refundedMinor` is plan billing, unrelated | P1 | Fields on `Dispute` (E1) + order-detail money line: disputed, fee, reinstated, net. No payout system exists — display only, never imply Storvia holds funds |
| E9 | Early-warning / inquiry deflection: refund before it becomes chargeback (S network resolution; Stripe EFW/RDR-type alerts) | missing | Refund record exists but unlinked to disputes | P2 | On inquiry/EFW event: prominent "Refund now to avoid chargeback" action (F5 provider refund); record outcome. Provider-dependent, label availability |
| E10 | Chargeback protection / reimbursement guarantee (S Protect; W none — NoFraud-type paid) | missing | Storvia holds no seller funds, has no reserve/insurance | P3 | **Do not build / do not claim.** Honest UI copy: disputes are decided by the bank via seller's provider. Revisit only if Storvia ever processes payments itself with reserves. Marking parity here would be a false promise |
| E11 | Dispute rate monitoring + provider-risk warning (S: high chargebacks → processing deactivated) | missing | No analytics on disputes | P2 | Settings → Fraud + analytics card: disputes/orders % 30/90 d, won/lost; warning text when >1% (card-network threshold territory) telling seller to check provider account health |
| E12 | Plan-billing disputes (seller disputes Storvia's own plan charge) | partial | Billing webhook exists (`app/api/webhooks/billing/[provider]/route.ts`); dispute events unhandled there too | P1 | Same E1 handling on billing webhook → owner-visible dispute + store `past_due`/paused per plan-state rules, never instant delete. Owner panel list minimal |

### F. Evidence & refunds (winning / avoiding disputes)

| # | Feature (S/W) | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| F1 | Auto-collected evidence pack: order, items, totals, customer, confirmation email, tracking, policies, risk signals (S auto-evidence; W auto-fill) | missing | Data exists scattered (order, policies pages, emails) but nothing assembles it | P0 | `lib/dispute-evidence.ts`: build structured pack from order+items+customer history+policies snapshot+tracking (D6 when present); prefill E6 form fields (product description, receipt, shipping carrier/tracking, customer email/phone, refund policy text) |
| F2 | Evidence-by-reason checklist: fraud / not received / not as described / cancelled / duplicate / unrecognized (S 7 categories; W reason suggestions) | missing | — | P1 | Static map reason→checklist in `lib/dispute-evidence.ts`, shown on dispute page; tick state saved in draft. Minimal text, no AI defense claim |
| F3 | Evidence file upload with provider limits (PDF/JPEG/PNG, size/page caps, one file per type) | partial | Upload infra exists (`UploadedImage`, `lib/uploads.ts`, magic-byte checks) but image-only, no dispute attachment | P1 | Reuse upload pipeline extended to PDF (magic-byte + size ≤ provider cap, e.g. total <4.5 MB); `DisputeEvidence{disputeId,kind,fileRef}`; validate before submit, show provider limits plainly |
| F4 | Export evidence pack (PDF/ZIP) for providers without API submission (Safepay/PayFast/local wallets) | missing | — | P1 | Generate printable HTML→PDF-ready pack + files list from F1/F3; seller uploads at provider. This is the honest path for non-Stripe providers — never claim submitted when only exported |
| F5 | Provider refund API (full/partial) from order page, incl. pre-dispute refund (S/W) | partial | Refund is record-only; comment admits money moves outside (`lib/refunds.ts`) | P0 | Stripe refund via seller creds (`POST /v1/refunds` with stored charge/payment-intent id H4), partial amounts with ledger `OrderRefund{orderId,amountMinor,reason,providerRefundId,status}` replacing single terminal flip; COD/bank stay record-only labelled as such; other providers as their APIs allow, else F4-style instruction |
| F6 | Refund/return policy + descriptor clarity to prevent "unrecognized" disputes (S/W guidance) | partial | Policies pages exist (`app/dashboard/[storeSlug]/policies`, storefront policy routes); no billing-descriptor setting/surface | P2 | Settings → Payments: show/set descriptor where provider API allows (Stripe account settings link-out otherwise) + one-line hint "match your store name"; policy snapshot attached to F1 automatically |
| F7 | Proof of delivery capture: tracking number, carrier, delivered timestamp, signature/photo (S/W evidence core) | missing | No tracking/carrier fields on `Order` (grep: none) | P1 | Add `carrier,trackingNumber,shippedAt,deliveredAt` (manual entry + courier area later D6); shipped email includes tracking; F1 pulls them. Without this, "product not received" disputes are unwinnable |
| F8 | Customer communication log as evidence (emails/chats, "customer never contacted us") | partial | Support tickets exist (`SupportTicket/Message`); order emails sent but not logged per order | P2 | Log order-related emails (confirmation/shipped) as `ActivityLog`/order timeline entries with timestamps; F1 includes timeline. Support-thread link if same email |
| F9 | Withdrawal handling: customer cancels dispute, upload bank letter, still submit evidence (S guidance) | missing | — | P3 | Checklist item (F2) + evidence kind `withdrawal_letter`; status stays open until provider confirms closed — UI says so |

### G. Automation, reporting, owner oversight

| # | Feature (S/W) | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| G1 | Automation on risk/dispute: tag, hold, cancel, email seller/customer, notify staff (S Flow; W status rules) | partial | Hard-coded emails only; no rule engine (C1 is the minimal version) | P2 | C1 actions + E4 notifications cover parity need; no general Flow clone. Staff notification = seller email list in settings |
| G2 | Fraud/dispute analytics: blocked attempts, risk distribution, refusal rate, dispute rate/win rate, COD vs prepaid loss (S Protect reporting; W logs; jan analytics batch) | spec-only | jan `analytics-export.md` lists refusal rate; analytics page has abandoned-cart "at risk" only | P1 | One Settings → Fraud summary card + analytics rows from `CheckoutAttempt/Order/Dispute` aggregates; CSV export reusing orders-export pattern. No new chart lib |
| G3 | Audit trail for every risk/rule/block/dispute action (S/W logs) | partial | `AuditLog` + `logActivity` exist; fraud actions don't exist yet to log | P1 | Every C/D/E action writes audit (actor, action, masked target); dispute/order timeline shows it. Reuse, don't build new log |
| G4 | Owner (platform) view: stores with extreme dispute/refusal/block rates, abuse of platform itself (fake stores, card testing against many stores) | partial | Owner orders/stores pages exist; no risk aggregates | P2 | Owner card: top stores by dispute rate + blocked attempts; platform-level velocity across stores by ipHash (A1 data) with owner-only block. Never expose one seller's customer data to another |
| G5 | Test mode: simulate risk flags + test dispute end-to-end (S test orders; Stripe test disputes) | partial | `StorePaymentConnection.mode=test` exists; no test dispute/risk tooling | P2 | Settings → Fraud "Send test dispute" creates local `Dispute` flagged test (excluded from stats) so seller learns flow; Stripe test-mode webhook events handled identically and labelled test |

### H. Provider signals & payment-method specifics

| # | Feature (S/W) | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| H1 | 3D Secure authentication + liability shift, outcome stored (S/W via gateway) | partial | Stripe hosted checkout may run 3DS inside Stripe; Storvia neither requests explicitly nor records outcome | P1 | Request 3DS where provider allows (Stripe session/payment options), store `threeDsResult` from webhook/charge fetch as B2 signal + F1 evidence. Copy must say bank decides challenge |
| H2 | Billing address/country capture separate from shipping (S/W checkout; AVS needs it) | missing | Checkout collects one address (shipping); `Order` has no billing fields | P1 | Optional billing fields at checkout when paying by card (default = shipping, one checkbox); store `billingCountry,billingPostal` only (minimize PII). Enables B3 billing≠shipping + AVS context |
| H3 | Provider risk outcome surfacing: Radar score/decision, AVS/CVC, card country/brand/last4, fingerprint (W Radar; S indicators) | missing | Webhook reads only amount/currency/metadata; charge object never fetched | P0 | On paid webhook (Stripe): fetch charge/payment-intent with seller creds, store B2 fields + `providerPaymentId/providerChargeId`; generic providers: accept optional risk fields in webhook payload, store if present. Display on order; feed scorer (B6) |
| H4 | Provider ids stored on order for matching disputes/refunds (prerequisite for E/F) | missing | Order stores no session/charge/payment id; matching is metadata order-number only | P0 | `Order.providerSessionId,providerPaymentId,providerChargeId` set at session create + webhook; backfill impossible for old orders — dispute matching falls back to metadata, then manual link UI (E1) |
| H5 | Wallet/local methods (JazzCash/Easypaisa/Raast/bank): fake-receipt / wrong-amount / reversed-transfer handling | partial | Methods listed at checkout; generic webhook paid/failed only; bank transfer is manual trust | P1 | Bank/wallet: seller "mark paid" requires reference entry + audit (check current flow); amount-mismatch already rejected on webhook; reversal event in generic payload → E1 dispute kind `reversal`. Never mark paid from buyer-uploaded screenshot alone — UI warning |
| H6 | Descriptor, statement name, support contact on receipt (prevention, F6) | missing | — | P2 | See F6 |

### I. Privacy, fairness, safety rails

| # | Feature | Status | Evidence | Pri | Exact minimal implementation |
|---|---|---|---|---|---|
| I1 | Data minimization: hashed IP/phone/email for velocity, no raw IP stored, no PAN ever (S/W processor model) | partial | `RateLimitBucket` already hashes; checkout stores raw email/phone/address (needed for fulfilment) | P0 | New fraud tables store hashes + masked display only; retention job deletes `CheckoutAttempt` >180 d; card data stays at provider — state in Settings → Fraud one line |
| I2 | No silent auto-cancel / no unexplained block to buyer (jan rule; fairness) | spec-only | jan: "Flag = warning only, seller decides; never auto-cancel silently" | P0 | Defaults warning/hold only; block actions are seller-opted (C1/C8) with seller email + audit; buyer sees generic message, seller sees exact reason |
| I3 | No cross-store customer blacklist sharing by default | missing | No lists exist yet | P1 | Lists/history strictly per-store (C3/B9). Platform-level sharing only for platform abuse (G4), owner-gated, never seller-visible customer data. Any future shared network needs explicit seller opt-in + legal review — out of scope |
| I4 | Staff permissions: who can view risk/disputes, edit lists/rules, submit evidence (S/W roles) | partial | Owner/admin vs staff allowlists exist (`[resource]/[id]/route.ts` staff = fulfilment only) | P1 | Risk view = staff ok; rules/lists/evidence-submit/accept-dispute = owner/admin; enforce server-side like refund route |
| I5 | Appeal/unblock path: buyer contact, seller one-tap unblock/trust | missing | — | P2 | Blocked message shows store contact; C4 trust action + list removal with audit. No buyer account appeal system |

## Exact minimal implementation plan (phases, in order)

**Phase 0 — prerequisites (no UI):** `Order` += `providerSessionId,providerPaymentId,providerChargeId,billingCountry,billingPostal,phoneNormalized,carrier,trackingNumber,shippedAt,deliveredAt,codConfirmation,riskScore,riskLevel,riskFlags`; phone normalization + IP-country capture in checkout route; store Stripe session id at create. (H4,H2,A9,A10,F7,D1 fields)

**Phase 1 — see risk (P0 core):** `lib/fraud.ts` pure scorer (B3/B4/D4 signals, weighted, explainable) + snapshot on order at checkout; risk pill + filter on orders list, reasons card on detail, high-risk line in seller email (B1,B5); `on_hold` status + approve/reject (C7); COD confirmation buttons + refusal history (D1,D2). Jan spec shipped as written: warning-only default.

**Phase 2 — stop repeat abuse:** `CheckoutAttempt` + velocity limits (A1,A6) + blocked list view (A5); `FraudListEntry` block/allow + checkout enforcement + trust/unblock actions (C3,C4,I5); Turnstile on trigger (A3); COD-prepay-required for repeat refusers (D5); Settings → Fraud page holding all of it (thresholds, velocity, lists, presets C6). All free, all plans.

**Phase 3 — disputes end-to-end:** `Dispute`+`DisputeEvidence`+`OrderRefund` tables; webhook dispute/refund/reversal handling Stripe + generic (E1,E2,H3,H5); disputes list/detail, notifications+reminders (E3,E4); evidence pack/checklist/upload/export (F1–F4); accept/challenge/submit + auto-submit draft (E5,E6); provider refund API (F5); billing-dispute handling for owner (E12).

**Phase 4 — completeness:** rules engine + backtest (C1,C2), auto-block/auto-cancel opt-ins (C5,C8), verification step-up (C10,D3), provider risk fetch + 3DS record (H1,H3), analytics + owner view (G2,G4,E11), test dispute (G5), optional MaxMind seller-key signal (B7), manual capture (C9).

**Explicitly not building:** chargeback reimbursement guarantee (E10 — no funds held), ML fraud model, cross-store blacklist network (I3), AI-written defense claims (F2 checklist instead), per-screening fees or plan-gated risk tiers.

**Tests each phase must pass:** scorer unit tests per signal + threshold boundaries; velocity/block enforcement at checkout API (not just UI); dispute webhook idempotency (replay = no-op), amount/fee/due-date parsing, order matching by provider id and metadata fallback; evidence submit locks draft; hold approve/reject restock exactly once (conditional flip); refusal history counts only same-store normalized phone; staff cannot edit rules/submit evidence (403); no raw IP/PAN in any new table; test-mode disputes excluded from stats.

## Priority summary

- **P0 (money/trust leaking now):** B1 risk score+reasons, B4/D1/D2 COD refusal system, C3 block list, C7 hold queue, A1/A6 velocity, E1–E4 dispute intake+alerts, E6 respond flow, F1 evidence pack, F5 provider refunds, H3/H4 provider ids+signals, I1/I2 rails.
- **P1 (parity sellers expect):** A3 CAPTCHA, A5 blocked view, A9/A10 country+email/phone signals, B2/B5/B9 indicators+customer profile, C1 rules, C4 allow list, C10/D3/D5 verification+COD gating, E5/E8 accept+fee accounting, E12 billing disputes, F2/F3/F4/F7 evidence completeness, G2/G3 reporting+audit, H1/H2/H5, I4 permissions.
- **P2:** A2/A8/A12, B6/B8, C2/C5/C6/C8, D6/D7, E7/E9/E11, F6/F8, G1/G4/G5, H6, I5.
- **P3 / not building:** B7 (seller-key only), C9, F9, E10 reimbursement (honest no).
# 22 — Notifications, templates & translations: Shopify + WooCommerce parity audit

Date: 2026-12-24. Scope: customer/staff/owner notifications, email-template
system, channels (email/SMS/WhatsApp/push/in-app), deliverability/logging, and
storefront/admin/checkout/email translations. No code edited, no demo store.
**Pricing rule applied throughout: every feature below is free on all plans;
the free period is 1 month, then a plan must be bought. No feature gating.**
Where a third party charges per message (SMS/WhatsApp/AI translation), the
seller connects their own provider account — the Storvia feature stays free.

Status key: **integrated** = trigger + send + UI wired in live code ·
**partial** = some layer exists but trigger/UI/channel missing or bypassed ·
**missing** = no code · **spec-only** = only in jan/enhancement specs.

## Verdict (read first)

Storvia has a good template *editor* and exactly **one** customer template
actually sent through it. `lib/email-templates.ts` defines 8 editable
templates, but a repo-wide grep for `sendStoreTemplate` finds a single caller:
order confirmation at checkout (`app/api/s/[slug]/checkout/route.ts:126`).
Shipped/delivered/cancelled/welcome/newsletter-welcome templates are editable
in the dashboard yet **never sent** — order status changes
(`app/api/dashboard/[slug]/[resource]/[id]/route.ts`, status-flip branch) and
refunds (`app/api/dashboard/[slug]/orders/[id]/refund/route.ts`) send nothing.
Staff-invite and back-in-stock emails *are* sent but hardcoded, ignoring the
seller's template edits and on/off toggle. Checkout also swallows mail errors
(`.catch(()=>{})`, checkout route:126-127), so SMTP failure is silent to the
seller despite `lib/mailer.ts` failing loudly by design.

Translations are earlier still: `lib/i18n.ts` is a ~60-key English/Urdu label
dictionary and `components/language-toggle.tsx` sets `lang/dir`, but **neither
is mounted anywhere** (no importer outside those two files). There is no store
language setting, no product/page/email translation storage, no language
selector, no hreflang, and Markets (`lib/markets.ts`) carries country/currency
only — no language per market. Jan's batch 17/19 specs
(`shared/cod-inventory-email.md`, `shared/courier-urdu.md`) already call for
exactly the missing pieces; they are spec-only today.

## Sources (web research)

- Shopify notifications overview / customer + staff + SMS + exchange:
  https://help.shopify.com/en/manual/fulfillment/setup/notifications ·
  SMS: https://help.shopify.com/en/manual/fulfillment/setup/notifications/sms-notifications
- Full Shopify customer-template inventory (41 templates + fulfillment request):
  https://github.com/kayluhb/shopify-blank-email-templates/blob/HEAD/README.md
- Shopify template editing levels, staff recipients, order summary:
  https://www.shopopsy.com/blog/shopify-notifications
- WooCommerce email list, sender options, global template, placeholders, hooks:
  https://woocommerce.com/posts/how-to-customize-emails-in-woocommerce/ ·
  https://www.wplegible.com/guides/how-to-customize-woocommerce-emails/
- Shopify Translate & Adapt / Markets languages, limits, hreflang, email
  localization: https://lokalize.app/blog/shopify-translate-and-adapt-review ·
  https://blog.smart-agent-blog.app/en/shopify-translate-adapt-limits ·
  https://appsentials.com/en/guides/shopify-markets-multilingual/
- WooCommerce multilingual (WPML/Polylang: products, checkout, emails in
  customer language, RTL, hreflang): https://www.cloudways.com/blog/woocommerce-multilingual/ ·
  https://athemeart.com/blog/wordpress-translation-plugins/

## A. Customer notifications (Shopify ∪ WooCommerce)

| Feature | Shopify / Woo | Status | Evidence in Storvia | Priority |
|---|---|---|---|---|
| Order confirmation | Both, cannot disable (Shopify) | **integrated** | Template + toggle + checkout send; but error swallowed, CTA is store home not order-status link, no line items/address/tax breakdown in variables | P0 fix |
| Order processing / on-hold (Woo) | Woo distinct emails | missing | Statuses exist in code, no templates/triggers | P1 |
| Order shipped / shipping confirmation (+tracking) | Both | **partial** | Template defined/editable; no sender; `Order` model has no carrier/tracking fields (`prisma/schema.prisma` Order), tracking only a `{{tracking_info}}` variable nobody fills | P0 |
| Shipping update (tracking changed) | Shopify | missing | No tracking fields to change | P2 |
| Out for delivery | Shopify | missing | No such status/template | P1 |
| Delivered / order completed | Both | **partial** | Template editable, never sent on status flip | P0 |
| Order cancelled | Both | **partial** | Template editable; cancel branch restocks but sends nothing | P0 |
| Order edited | Shopify | missing | No order-edit flow/email | P2 |
| Order invoice / draft-order invoice / payment link | Both (Woo Customer Invoice) | missing | No send-invoice action anywhere (grep: none) | P1 |
| Payment receipt (saved method charged) | Shopify | missing | Webhook updates paymentStatus, no email | P1 |
| Payment failed / pending / reminder (due date) | Shopify; Woo Failed Order (admin) | missing | `app/api/webhooks/payments/[provider]/route.ts` sets failed silently | P1 |
| Refund notification | Both | missing | Refund route records status/note/restock, sends nothing; no template key | P0 |
| Return requested/approved/received, exchange lifecycle | Shopify returns/exchange notifications | missing | Return = refund kind only; no customer email | P1 |
| Abandoned checkout recovery | Both (Shopify automation; Woo via extensions) | **integrated** (hardcoded) | `lib/abandoned-cart.ts` signed recovery link, cron sweep, stats; not in template editor, app-gated (`abandoned` app key), single email only, no delay/sequence settings in editor | P1 |
| Back-in-stock notify | Extensions both | **partial** | `lib/back-in-stock.ts` sends hardcoded mail on restock; ignores `back_in_stock` template edits/toggle | P0 |
| Gift card created / receipt to recipient | Shopify | missing | Gift cards CRUD only (`[resource]/route.ts:121`), no recipient email, no template | P1 |
| Store credit issued | Shopify | missing | No store-credit feature → build only with it | P3 |
| Customer account invite / welcome | Shopify; Woo New Account | **partial** | `welcome` template editable, never sent; storefront account is OTP-based (`app/api/s/[slug]/account/route.ts`) | P1 |
| Customer login code (passwordless) | Shopify new accounts | **integrated** (platform) | OTP mail via `lib/mailer.ts:sendOtpMail` + `lib/auth.ts`; hardcoded, not store-branded/templated | P2 |
| Password reset | Woo; Shopify legacy | **integrated** (platform) | Same OTP path (`purpose==='reset'`); seller/storefront branding absent | P2 |
| Contact customer (manual email from order/customer) | Shopify; Woo Customer Note | missing | No action in dashboard orders/customers | P1 |
| Email-marketing double opt-in confirmation | Shopify | missing | Subscribe route stores subscriber; no confirmation mail; `newsletter_welcome` template never sent | P1 |
| Newsletter welcome | Extensions | **partial** | Template only, no trigger on subscribe | P1 |
| Review request after delivery | Extensions both | missing | Reviews exist, no request email | P2 |
| Loyalty points earned/redeemed | Extensions | missing | Points credited at checkout silently | P3 |
| COD confirmation link (Confirm/Cancel, signed) | PK parity (jan batch 17) | **spec-only** | `shared/cod-inventory-email.md`; no token/route | P1 |
| Local pickup ready / picked up; local delivery updates | Shopify | missing | No pickup/delivery-method lifecycle to attach to | P3 |
| POS receipt / POS cart email / exchange receipt | Shopify POS | missing | No POS in Storvia → orphan templates not wanted | P3 |
| Fulfillment-service request | Shopify | missing | No third-party fulfillment assignment | P3 |
| Subscription renewal/failed payment | Both via apps | missing | No subscriptions feature | P3 |
| B2B company invite / order notifications | Shopify B2B | missing | No B2B feature | P3 |

## B. Staff, seller & platform-owner notifications

| Feature | Status | Evidence | Priority |
|---|---|---|---|
| New-order email to seller | **integrated** | Checkout send + toggle + one email field (`lib/notifications-settings.ts`, `components/settings-sections.tsx:NotificationsSettings`); **off by default** (`newOrderSeller===true`), hardcoded body, no order link/items | P0 default+template |
| Multiple recipients per event / staff-member recipients / role-based routing | missing | Single `sellerEmail` string; Shopify Add-recipient + Woo recipient lists absent | P1 |
| Cancelled/failed-order admin alerts (Woo) | missing | No triggers | P1 |
| Low-stock / out-of-stock alerts + daily digest | **spec-only** | Jan batch 17; owner bell counts low stock platform-wide only | P1 |
| Unconfirmed-COD reminder (4h) + dashboard badge | **spec-only** | Jan batch 17 | P1 |
| Daily/weekly store order summary (Shopify: Mon 9am default, switchable) | missing | No summary job (crons exist only for abandoned-cart + trial-reminders) | P2 |
| New return request / dispute updates to permitted staff | missing | No returns inbox/disputes | P2 |
| Import/export finished, bulk-action done | missing | Imports/exports are synchronous; no completion mail | P3 |
| Staff invite email | **partial** | Sent hardcoded (`[resource]/route.ts:127`); `staff_invite` template edits/toggle ignored | P0 |
| In-app seller notification bell/inbox (new order, low stock…) | missing | Bell exists only for platform owner (`components/owner-tools.tsx` + `app/api/owner/notifications/route.ts` counts); seller dashboard has toasts only (`components/toast.tsx`) | P1 |
| Owner announcements to sellers (in-app + email) | **integrated** | `lib/announcements.ts`, `app/api/owner/route.ts` broadcast | — |
| Owner newsletter campaigns + test send | **integrated** | `lib/newsletter-campaigns.ts`, `app/api/owner/newsletter/route.ts`; honest sent/failed counts | — |
| Store newsletter campaigns to subscribers | **integrated** | `[resource]/route.ts:98` bulk send, caps in `lib/tenant.ts`; unsubscribe endpoint `app/api/s/[slug]/unsubscribe/route.ts` | — |
| Trial reminders (free month ending) / plan-assigned mail | **integrated** | `app/api/cron/trial-reminders/route.ts`, `lib/plan-assign.ts`; hardcoded, not templated; verify 7/3/1-day cadence per jan spec | P2 |
| Support-ticket reply notifications (seller + owner) | partial | Tickets/messages models exist; no mail on reply found in sendMail grep | P2 |

## C. Template system itself

| Capability | Shopify / Woo | Status | Evidence | Priority |
|---|---|---|---|---|
| Per-store editable subject/body, enable/disable per template | Both | **integrated** | `lib/email-templates.ts` (settings-JSON, no migration), editor `components/email-templates.tsx`, API `app/api/dashboard/[slug]/email-templates/route.ts` (owner/admin save, rate-limited test) | — |
| Live preview with sample data + send test to me | Shopify preview/test; Woo preview newer | **integrated** | Debounced preview iframe, `[Test]` send, SMTP-not-configured warning | — |
| Variables/placeholders with insert buttons + unknown-var warning | Woo `{order_number}` etc; Shopify Liquid objects | **integrated** (small set) | 6 order vars + extras; no line-items loop, addresses, totals breakdown, tracking URL, order-status URL, discount/tax/shipping vars | P1 |
| Global brand: accent colour + sender/brand name | Both (logo + accent) | **partial** | Accent + fromName only; no logo/header image, footer text, font, background (Woo 9.8: logo width/alignment/font/colours sync-with-theme) | P1 |
| From address / reply-to per store; sender domain SPF/DKIM/DMARC status | Both | missing | Single platform SMTP `from` in `lib/mailer.ts`; jan batch 17 checklist spec-only. Sellers' customers reply to platform address — trust/deliverability risk | P1 |
| HTML/Liquid code edit; drag-drop block editor | Shopify Edit code; Woo block editor (alpha) + theme template override + hooks | missing | Plain-text body only, escaped rendering (safe, but no layout control). Keep plain-text default; code edit is P3, not parity-critical | P3 |
| Email format HTML/plain/multipart choice | Woo | **integrated** (auto) | `renderTemplate` always returns html+text; mailer sends both | — |
| Per-product purchase note in confirmation (Woo) | Woo | missing | No product field | P3 |
| Reset template to default; version history | Shopify revert | missing | Empty subject/body silently reverts (editor warns); no explicit reset/history | P2 |
| Conditional logic (e.g. COD vs prepaid instructions) | Shopify Liquid | **partial** | Only `{{payment_instructions}}` injected for bank transfer at checkout | P2 |
| Attachments (invoice PDF) | Extensions | missing | Mailer has no attachment support | P2 |
| Send log per order (to/template/status) + resend button | Jan batch 17; Woo via plugins | **spec-only** | No NotificationLog model; ActivityLog not used for sends; failures invisible (checkout catch) | P0 |
| Bounce/complaint handling + suppression list shared with campaigns | Jan batch 16/17 | **spec-only** | No webhook/suppression code (grep: none) | P2 |

## D. Channels beyond email

| Channel | Status | Evidence | Priority |
|---|---|---|---|
| SMS order confirmation (phone-only checkout) + shipping SMS | missing | No SMS provider code (grep twilio/vonage/sms: only sanitize allowlist). Shopify: free, uneditable, supported countries only. PK sellers need seller-connected provider (e.g. local gateway) — feature free, per-SMS cost seller's | P2 |
| WhatsApp transactional (order/COD/shipping via WhatsApp Business API templates) | missing | Only click-to-chat button (`lib/whatsapp.ts`, `components/whatsapp-button.tsx`) — inbound chat, not notifications. Highest-value channel for PK COD; needs seller-connected WABA + approved templates | P1 |
| Web push to seller (new order) / mobile push | missing | No service worker/VAPID code. Shopify mobile app push: new orders/fulfillments/critical | P2 |
| In-app inbox (seller) | missing | See B | P1 |
| Webhooks as notification channel (order events to seller systems) | partial | Payment webhooks inbound exist; outbound store webhooks are another parity area — cross-ref, don't duplicate | P2 |

## E. Translations & localization

| Capability | Shopify / Woo | Status | Evidence | Priority |
|---|---|---|---|---|
| UI label dictionary EN + Urdu, fallback to English | — | **partial** | `lib/i18n.ts` ~60 keys (nav/auth/storefront/checkout/status); most dashboard/storefront strings still hardcoded English, dictionary unused by pages | P0 |
| Language toggle mounted (dashboard + storefront), persisted | Both | **partial** | `components/language-toggle.tsx` complete (localStorage+cookie+dir) but imported nowhere | P0 |
| Store default language + enabled languages (publish/unpublish), up to 20 | Shopify Markets; Woo unlimited via plugins | missing | No language field in Store/settings schema; settings has no Languages page (`app/dashboard/[storeSlug]/settings/` list) | P1 |
| Language per market + country/language selector in header/footer | Shopify | missing | `lib/markets.ts` Market = country/currency/shipping/tax, no `language` | P1 |
| URL structure per language (`/ur/…`, subdomain, domain) + redirects | Both | missing | Storefront routes `/s/[storeSlug]/…` single-language | P2 |
| hreflang + self-canonical + international sitemap | Both auto | missing | `app/sitemap.ts` single-language; no hreflang grep hits | P2 |
| Product/collection/page/blog/policy/menu translations (side-by-side editor) | Translate & Adapt; WPML/Polylang | missing | No translation storage anywhere; jan batch 19: seller-entered content, no auto-translate surprises | P1 |
| Theme/storefront chrome strings fully translated | Both | missing | Only dictionary subset; theme sections text untranslatable | P1 |
| Checkout + order-status + account in customer language | Both (Shopify pre-translated ~33 langs) | missing | Checkout hardcoded English | P1 |
| Email notifications localized; sent in customer's checkout language | Both | missing | Templates single-language; Order/Customer have no `locale` field | P1 |
| CSV export/import of translations (all/untranslated/outdated) | Shopify | missing | — | P2 |
| Auto/AI translation (Shopify free 2–8 langs) + manual correction | Both | missing | Seller-connected provider or platform key later; feature free | P2 |
| Glossary / do-not-translate brand terms; outdated-translation flags | WPML etc | missing | — | P3 |
| Translated URL handles + SEO title/meta per language | Shopify | missing | — | P2 |
| Per-market content adaptation (spelling, images, logo per market) | Translate & Adapt | missing | — | P3 |
| RTL layout mirroring + Urdu font loading only when enabled | Woo plugins; jan batch 19 | **spec-only** | Toggle sets `dir=rtl` but no mirrored-layout audit/font; numbers/prices readability untested | P1 |
| Locale number/date/currency formatting | Both | **partial** | `lib/markets.ts:formatMoney` per currency; dates use `toLocaleDateString(undefined)` ad hoc, no store locale | P2 |
| Admin/dashboard language per user | Woo/WP user locale; jan batch 19 | **spec-only** | Toggle is per-browser only, unmounted | P2 |
| Customer preferred language stored on profile | Both | missing | Customer model: name/email/phone/address/city/points only | P2 |
| Translation API for apps/developers | Shopify GraphQL; WPML API | missing | — | P3 |

## Exact minimal implementation plan (no rewrites, settings-JSON first)

**Phase 1 — P0: make existing templates real (1 dispatcher, no schema change
except one log table).**
1. `lib/notify.ts` (new): `notifyOrder(store, order, key, extraVars)` wrapping
   `sendStoreTemplate`, building vars once (incl. new `order_url` =
   `/s/<slug>/track?…`, `items_text`, `shipping_address`, `tracking_info`).
   Never throws into checkout; writes a log row (step 4) on success *and*
   failure — remove silent `.catch(()=>{})` at checkout:126-127.
2. Wire triggers: status flip shipped/delivered/cancelled in
   `app/api/dashboard/[slug]/[resource]/[id]/route.ts` (after transaction
   commits, only on real transition); refund/return in refund route (new
   `order_refunded` + `return_approved` template keys in
   `lib/email-templates.ts`); subscribe → `newsletter_welcome`; account
   creation → `welcome`; staff invite and back-in-stock switch from hardcoded
   `sendMail` to `sendStoreTemplate` (respecting toggle/edits); abandoned-cart
   recovery becomes `abandoned_checkout` template (keep signed link var).
3. Notifications settings (`lib/notifications-settings.ts` +
   `components/settings-sections.tsx`): new-order email **on by default** to
   store owner; recipients become `string[]` (max 5) per event group
   (new order / cancelled / low stock); keep old keys readable for compat.
4. `NotificationLog` Prisma model (id, storeId, orderId?, channel, templateKey,
   to, status sent/failed/skipped, error, createdAt) + order-detail "Emails"
   list with Resend button. This is the only migration in Phase 1.
5. Mount `LanguageToggle` in dashboard layout + storefront chrome; route
   storefront/checkout/status strings through `t()`; add Urdu font
   (`next/font` Noto Nastaliq Urdu, loaded only when `ur`) and an RTL pass on
   checkout/cart/drawer. Acceptance: full Urdu RTL checkout places a COD order;
   prices/totals unchanged (jan batch 19 test).

**Phase 2 — P1: complete the template set + first real translations.**
6. New template keys + triggers: `order_processing`, `order_on_hold`,
   `out_for_delivery` (new status), `order_invoice` (manual Send-invoice action
   on order page, payment link var), `payment_failed`, `payment_receipt`
   (payment webhook), `gift_card` (recipient email on create/issue),
   `contact_customer` (manual compose from order/customer, Woo Customer Note),
   `cod_confirm` (signed 48h token route Confirm/Cancel, jan batch 17),
   `low_stock` seller digest (daily cron, threshold in settings).
7. Template system: logo URL + footer text + reply-to in
   `EmailTemplateSettings`; per-store From name already exists — add
   Settings → Notifications sender-domain checklist (SPF/DKIM/DMARC records to
   add + Verify button doing DNS TXT lookup, status Verified/Waiting).
8. Translations storage, minimal: `Store.settings.languages =
   {default:'en', enabled:['en','ur']}` and
   `settings.translations.ur = {products:{<id>:{title,description}},
   collections:{}, pages:{}, policies:{}}` with size caps, edited from a
   Settings → Languages page (side-by-side EN/UR fields per product/page).
   Storefront reads translation when locale cookie = ur, else falls back.
   Email templates gain `locales.ur.{subject,body}` per key in the existing
   editor (language tabs); `Order.locale` + `Customer.locale` columns capture
   checkout language; dispatcher picks that locale. Market gains optional
   `language` in `lib/markets.ts`; selector in storefront header.
   (Move translations to a `Translation` table only when JSON size bites —
   note the trigger: >~200 translated products/store.)

**Phase 3 — P2: channels + scale.**
9. WhatsApp transactional: seller connects own WhatsApp Business number/token
   (encrypted, never returned to browser — same pattern as payment
   connections); approved-template sends for order confirmation, COD confirm,
   shipped; per-event toggles in Notifications settings; log in
   NotificationLog with channel=`whatsapp`. SMS same shape, seller-connected
   gateway, phone-only-checkout confirmation first.
10. Web push for sellers (VAPID, service worker, new-order/low-stock);
    daily/weekly order summary email (cron + setting); bounce/complaint
    webhook → suppression list checked by campaigns + transactional;
    translation CSV export/import + optional AI auto-translate (seller key);
    `/ur/` URL prefix + hreflang/sitemap entries; reset-to-default per
    template; invoice PDF attachment.

**Explicitly not building (P3/orphans):** POS receipts, B2B, subscriptions,
store-credit, fulfillment-service and pickup templates until those parent
features exist; Liquid/HTML code editing and drag-drop email builder (plain
text + variables covers parity need safely); glossary/per-market media
adaptation. Revisit only with the parent feature.

## Acceptance checks for whoever implements

- Flip an order pending→shipped→delivered→cancelled (separate orders): exactly
  one email each, seller-edited wording, toggle off = none, log rows match.
- Refund, subscribe, staff invite, restock: template edits visibly change the
  sent mail (proves hardcoded bypasses are gone).
- Break SMTP: checkout still succeeds, seller sees failed log + dashboard
  warning — never silent.
- Urdu: toggle on storefront + dashboard, RTL checkout completes, confirmation
  email arrives in Urdu, English fallback for untranslated product.
- No plan check anywhere in the new code paths (free all plans, 1-month free
  period unchanged); no demo store used for testing.
# 23 — Import / Export / Migration / Backup parity (Shopify + WooCommerce vs Storvia)

Date: 2026-12-24. Research + code audit only; no code changed.
Rules applied throughout: **all features free on all plans; free plan = 1 month only, then seller must buy** (paused store keeps read-only + export, see §6); minimal text/UI, settings live in Settings; no demo store; no secrets in any export.

## 1. What the reference platforms actually offer

### Shopify (native)
- CSV export/import: products (variants, images by URL, metafields, SEO, tags, vendor/type, collection column), customers (tags/metafields optional; **no passwords, no total-spent/orders**), inventory by location (all-states vs available, on-hand current/new overwrite guard), orders export only (**no order CSV import in admin** — app/API only), discount codes, gift-card codes, financial data, URL redirects CSV, theme `.zip` download, original media files.
- Store Migration / Store Importer app (WooCommerce etc.): products → customers → historical orders order; 15 MB CSV caps; max options/variants caveats; imported orders fire notifications unless disabled.
- Duplicating/backing up a store is manual: CSVs + theme download; orders/discounts/gift cards/apps/settings/menus/pages do not transfer cleanly; backup/restore/undo/scheduled export is left to apps (Rewind, Matrixify, etc.: real-time/daily backups, single-item restore, dry-run import, scheduled FTP/Sheets sync, XLSX, column mapping, import undo snapshot).
- Bulk editor + bulk operations API for large catalogues; export delivered by email when large; selected/filtered/current-page export scopes.

### WooCommerce / WordPress (native + ecosystem)
- Native: product CSV importer/exporter (variations, match/update by ID or SKU, custom metadata option, categories/tags/images/attributes); WordPress Tools → Export XML (posts/pages/comments — explicitly **not** Woo orders/products/settings); personal-data export/erase tools; REST API batch for orders/customers.
- No native general CSV screens for orders/customers, no native backup: ecosystem plugins provide orders/customers/coupons/subscriptions/reviews/users import-export in CSV/XML/XLS(X)/JSON/TSV, column mapping, filters, templates, scheduled + FTP/SFTP/URL sources, bulk-update math rules (e.g. +10% price), history/debug logs, Shopify-CSV auto-detection; backup plugins (Jetpack VaultPress, UpdraftPlus, Duplicator…): real-time/daily off-site DB+files backup, one-click/partial restore that preserves newer orders, migration clone with URL search-replace, encryption, retention, pre-update safety backup, integrity checks, staging.
- Passwords: hashed values may move between WordPress sites, never plaintext; cross-platform = reset/invite flow.

### Storvia today (one-line verdict)
Product CSV round-trip + Shopify-product-CSV detection + theme JSON/Shopify-theme-zip conversion + products/orders/customers CSV export + one full-store JSON export are **integrated and owner/admin-gated, audit-logged, formula-safe**. Everything else — WooCommerce format, variants/collections in import, customer/order/discount/gift/page/blog/review/redirect import, restore of its own export, scheduled/automatic backup, import undo, duplicate/clone store, column mapping, XLSX, jobs/history, per-customer privacy export — is **missing or spec-only**. The single biggest gap: `export-all` is a one-way door (no restore), so it is portability, not backup.

## 2. Evidence map (current code)

| Area | Evidence |
|---|---|
| Product CSV format/parser | `lib/product-csv.ts` — 10 columns `title,description,price,compareAt,stock,sku,status,featured,image,slug`; RFC-4180-ish parser (quotes/CRLF/BOM), no dependency; caps `PRODUCT_IMPORT_MAX_ROWS=500`, `PRODUCT_IMPORT_MAX_BYTES=1_000_000`; Shopify detection = `handle`+`variant price`, aliases Body (HTML)/Variant Compare At Price/Variant Inventory Qty/Variant SKU/Image Src/Handle; extra Shopify variant/image rows **skipped** (`seenHandles`); HTML stripped from description |
| Product import API | `app/api/dashboard/[slug]/import-products/route.ts` — owner/admin, `assertStoreWritable`, rate-limit 10/hr/store, preview (`wouldCreate/wouldUpdate/errors≤20`, writes nothing), upsert by slug else SKU, creates single `Default` variant, updates lone variant on update, image URL validation, `logActivity('store.import-products')`, no plan cap |
| Product import UI | `components/product-import.tsx` — file → preview counts/errors → Confirm/Cancel, template download; mounted in `app/dashboard/[storeSlug]/products/page.tsx` (owner/admin only) |
| CSV exports (seller) | `app/api/dashboard/[slug]/[resource]/route.ts` resources `export-products` (10 cols, `take:10000`), `export-customers` (`name,email,phone,address,city,createdAt`, 10000), `export-orders` (filtered via `lib/orders-list.ts` `ordersWhere/ordersOrderBy`, 10000; columns number/name/email/phone/city/status/paymentMethod/subtotal/discount/shipping/tax/total/discountCode/createdAt — **no line items, address, paymentStatus, currency, giftCardCode, note**); owner/admin only, `csvCell` formula-safe, audit `store.export` with row count |
| CSV download safety | `lib/csv-export.ts` `csvDownloadResponse` — UTF-8 BOM (Urdu/Excel), sanitized filename, `Cache-Control: no-store`, `nosniff`; `lib/sanitize.ts:423` `csvCell` |
| Full export | `app/api/dashboard/[slug]/export-all/route.ts` — owner/admin, audit-logged, works paused/trial-expired, strips keys matching `token\|secret\|password\|api[_-]?key\|private`; JSON of store(name/slug/description/theme/sections/settings/apps) + products(+variants, ≤10000), collections(≤1000), orders(+items, ≤10000), customers(≤10000), discounts(≤1000), pages(≤1000), posts(≤1000), subscribers(≤10000). **Silent caps, no manifest/counts/checksum/version, no giftCards/reviews/staff/menus-as-entity/uploaded-image binaries/abandoned carts** |
| Export UI | `app/dashboard/[storeSlug]/settings/billing/page.tsx:42-47` “Export data”: Products/Orders/Customers CSV + All data JSON (misplaced under Billing; no Import entry, no backup/restore entry). Also products/orders/inventory pages + `components/customers-list.tsx:89-131` client-side visible-rows customers CSV |
| Theme import/export | `app/api/dashboard/[slug]/theme-import/route.ts` — Shopify theme `.zip` converter (section-type MAP, Liquid stripped, colors/fonts guessed, ≤25 MB zip/2000 files/50 MB unpacked, zip-bomb/traversal/symlink guards, mapped/unmapped report) + Storvia `theme.json` zip → returned as draft, nothing live written; `components/shopify-theme-editor.tsx:1244,1276` Export JSON (current + drafts); `components/theme-editor.tsx:137` `ShopifyImport`; docs `app/docs/themes/page.tsx`, `app/docs/api/page.tsx:31-34,66-67` |
| Inventory | `app/api/dashboard/[slug]/inventory/route.ts` — list/filter/summary + single set/delta adjustment (atomic, never negative, variant↔product stock resync, back-in-stock notify). No CSV, no locations model (`prisma/schema.prisma` Product/Variant have single `stock Int`) |
| Reports/owner exports | `app/api/dashboard/[slug]/analytics/route.ts`, `analytics/cohorts`, `sales-report` (CSV); owner: `app/api/owner/{orders,products,users,activity,revenue,analytics,analytics/cohorts}/route.ts` filtered CSV, owner-only |
| Schema available to move | `prisma/schema.prisma` models: Store, Staff, Collection, Product, Variant(title/price/stock/sku only — no option names/values, barcode, weight), Customer(name/email/phone/address/city/points — no tags/consent/notes), Order(+items, currency, marketCountry, paymentStatus, giftCardCode, note), Discount, GiftCard, Subscriber, Page, BlogPost, Review, AbandonedCart, UploadedImage(data Bytes in DB), ActivityLog/AuditLog. **No Redirect, Location, ImportJob, Backup, Trash/soft-delete (`deletedAt` absent), metafield/custom-field model** |
| Cron | `vercel.json` single cron `/api/cron/trial-reminders` daily; `app/api/cron/{trial-reminders,abandoned-cart}`. No backup/scheduled-export job exists |
| Spec-only sources | `enhancements/051.md` product CSV import, `052.md` product export (variant rows), `053.md` orders export, `109.md` store JSON backup (owner-only, confirm, rate-limit; “Restore is intentionally out of scope”), `108.md` reports export; jan `shared/refunds-import.md` (batch 13: template incl. tags, duplicate update-vs-skip choice default skip, background job+progress+report, image re-hosting), jan `shared/analytics-export.md` (batch 20: full export **zip, async, expiring 24 h download link**, works paused), jan `shared/p1-quick-fixes.md:5-10` (staff export 403 + audit — now integrated), jan `shared/plan-state.ts`/`README.md` (paused = read-only + export, data kept 90 days) |

## 3. Exhaustive feature list

Status: **integrated** = in code end-to-end · **partial** = exists with material gaps · **missing** = no code · **spec-only** = written spec, not in code. Priority: P0 = migration/backup promise breaks without it · P1 = expected parity · P2 = ecosystem-level/nice.

### A. Product catalogue import/export
| # | Feature (Shopify/Woo) | Status | Pri | Evidence / gap |
|---|---|---|---|---|
| A1 | Product CSV export, round-trip re-import | partial | P0 | 10 cols only; variants, collection, tags, vendor/type, SEO, weight, barcode, multiple images, compare-at per variant lost (`lib/product-csv.ts`, `[resource]/route.ts` export-products) |
| A2 | Product CSV import with preview/dry-run + per-row errors | integrated | — | `import-products/route.ts` preview; `components/product-import.tsx`; errors capped 20 shown |
| A3 | Template download | integrated | — | `components/product-import.tsx` TEMPLATE (client-side) |
| A4 | Update-existing by handle/SKU/ID; duplicate policy choice (update/skip/create) | partial | P1 | Upsert by slug→SKU always updates; no skip choice (jan batch 13 spec), no ID match |
| A5 | Variants import/export (option names/values, per-variant price/stock/SKU/image) | missing | P0 | Shopify extra rows skipped in `parseProductCsv`; Variant model has no option fields; export has no variant rows (spec `enhancements/052.md` only) |
| A6 | Multiple images per product + alt text/position | missing | P1 | Single `image` string |
| A7 | Collections/categories in product file + collection import/export | missing | P0 | No collection column; collections only inside export-all JSON |
| A8 | Tags, vendor, product type, SEO title/description, weight, barcode, taxable/shipping flags | missing | P1 | No columns; several fields absent from Product model entirely |
| A9 | Metafields/custom fields import/export | missing | P2 | No metafield model |
| A10 | Draft/active/archived status mapping | partial | P2 | active/draft; Shopify archived→draft |
| A11 | Bulk price/stock edit via spreadsheet (export→edit→import), bulk-update math rules (+10%) | partial | P1 | Works for 10 cols within 500-row cap; no math rules, no bulk editor grid |
| A12 | Delete/archive via import (status column / delete flag), import undo | missing | P1 | No delete semantics, no snapshot/undo |
| A13 | Large catalogue: >500 rows, >1 MB, background job, progress, email-when-ready | missing | P0 | Hard caps 500 rows/1 MB vs Shopify 15 MB; synchronous loop, one query per row |
| A14 | Image URL re-hosting to own storage on import | missing | P1 | URL kept as-is after validation; jan batch 13 spec only |

### B. Customers, orders, money records
| # | Feature | Status | Pri | Evidence / gap |
|---|---|---|---|---|
| B1 | Customers CSV export (all/selected/filtered, tags, consent, addresses) | partial | P1 | Server all-customers 6 cols ≤10000; client visible-rows export; no tags/consent/points/order-stats columns, no selection scope |
| B2 | Customers CSV import (Shopify + Woo formats, dedupe by email, tags/consent) | missing | P0 | No route/UI; single-customer upsert exists in `[resource]` POST only |
| B3 | Customer passwords migration | missing (by design: invite/reset) | P1 | No customer accounts/passwords in schema; needs invite-email flow on import, never plaintext/hash import from other platforms |
| B4 | Orders CSV export (line items one row per item, addresses, payment/fulfilment status, currency, transactions) | partial | P0 | Header-only rows, missing items/address/paymentStatus/currency/gift/note (see §2) |
| B5 | Historical orders import (migration; no notifications, no stock decrement, no payment capture) | missing | P0 | Shopify needs app/API for this; Storvia can beat it natively — currently nothing |
| B6 | Draft orders export/import | missing | P2 | No draft-order entity surfaced for export |
| B7 | Discount/coupon codes export + import | missing | P1 | In export-all JSON only; no CSV either way |
| B8 | Gift cards export (codes+balances) + import/recreate balances | missing | P1 | Not even in export-all; bearer-money handling needs owner-only + audit (already the pattern for giftcards resource) |
| B9 | Financial/payout/tax report exports | partial | P1 | Sales-report + analytics CSV integrated; tax/shipping/discount/gift-liability report set is jan batch 20 spec |
| B10 | Subscribers/newsletter export + import (consent status/date, source) | partial | P1 | Subscribers in export-all JSON; no CSV export/import, no consent fields in model |
| B11 | Reviews import/export (rating, author, date, product match, verified) | missing | P1 | Review model exists; absent from export-all |
| B12 | Abandoned carts / stock alerts export | missing | P2 | Models exist, not exported |
| B13 | Staff/users export + import/invite bulk | missing | P2 | Owner users CSV integrated (`app/api/owner/users`); seller staff list not exportable/importable |

### C. Content, theme, store structure
| # | Feature | Status | Pri | Evidence / gap |
|---|---|---|---|---|
| C1 | Pages + blog posts export | partial | P1 | Inside export-all JSON only, ≤1000 each, no CSV/round-trip |
| C2 | Pages + blog import (Shopify/Woo/WordPress XML) | missing | P1 | No importer |
| C3 | Menus/navigation export/import | partial | P2 | Menus ride inside theme JSON (`lib/menus.ts`); no standalone file |
| C4 | Theme export (download) + re-import to any store | integrated | — | `shopify-theme-editor.tsx` Export JSON; theme-import draft path; docs claim round-trip |
| C5 | Shopify theme `.zip` conversion import | integrated (converter) | — | `theme-import/route.ts`; Liquid never runs, unmapped sections reported — honest converter, keep labelling it so |
| C6 | WooCommerce/WordPress theme import | missing | P2 | No equivalent converter (low value; data migration matters more) |
| C7 | URL redirects: manager + CSV import/export + auto-redirect on slug change | missing | P0 | No Redirect model/route at all — SEO-critical for any migration; slug edits today break old URLs silently |
| C8 | Files/media library export (originals) + import | missing | P1 | `UploadedImage` Bytes in DB, not in export-all; product image URLs only |
| C9 | Store settings export/import (shipping, tax, checkout, markets, policies, email templates) | partial | P1 | Settings blob inside export-all; no import/restore, secrets stripped (correct) but no “reconnect payments” checklist |
| C10 | Duplicate/clone whole store (same account, new slug) | missing | P1 | Product/collection/page/section/theme duplicate exist; store duplicate does not |
| C11 | Transfer store to another account/owner | missing | P2 | No ownership-transfer flow found |

### D. Migration from other platforms
| # | Feature | Status | Pri | Evidence / gap |
|---|---|---|---|---|
| D1 | Shopify product CSV import | partial | P0 | Detected + mapped, but variants/collections/tags/SEO/images beyond first row dropped (A5–A8) |
| D2 | Shopify customers/orders/discounts/gift/redirects/pages/blog CSV import | missing | P0 | Only products + theme |
| D3 | WooCommerce product CSV import (native Woo export format) | missing | P0 | Woo headers (`Name, Regular price, Sale price, SKU, Stock, Images, Categories, Tags, Attribute…`) fail title/price check in `parseProductCsv` |
| D4 | WooCommerce orders/customers/coupons/reviews import (plugin CSV/XML) | missing | P0 | Nothing |
| D5 | Magento/BigCommerce/Wix/Squarespace/Etsy CSV import | missing | P2 | Generic column-mapping (E3) covers most without per-platform code |
| D6 | Guided migration wizard (source pick → upload set → mapping → preview counts → run → report) | missing | P0 | Single product file picker only |
| D7 | Migration report (created/updated/skipped/failed per entity, downloadable errors) | partial | P1 | Product import counts + ≤20 errors inline; no persisted report |
| D8 | Cutover helpers: import order products→customers→orders, suppress notifications/stock effects, final delta re-import (idempotent) | partial | P1 | Product upsert is idempotent; no wizard ordering, no delta mode for other entities |
| D9 | SEO preservation: keep handles/slugs, meta fields, redirect map generation from old URLs | partial | P0 | Handle→slug kept for products; no meta, no redirects (C7) |
| D10 | Domain move guidance/checklist in-product | missing | P2 | Docs/onboarding checklist only (verify in domains area) |

### E. Formats, sources, job engine
| # | Feature | Status | Pri | Evidence / gap |
|---|---|---|---|---|
| E1 | CSV (UTF-8 BOM, formula-safe) | integrated | — | `lib/csv-export.ts`, `csvCell` |
| E2 | XLSX import/export | missing | P1 | No dependency; spreadsheet users expect it (Woo/Shopify apps) |
| E3 | Column-mapping UI for arbitrary CSV (saved templates/mappings) | missing | P1 | Fixed headers + Shopify aliases only |
| E4 | XML / JSON / TSV import-export per entity | partial | P2 | JSON only as whole-store export; no per-entity JSON/XML |
| E5 | ZIP bundle (one file, CSV per entity + manifest) | spec-only | P1 | Jan batch 20; today single JSON |
| E6 | Import from URL / Google Sheets / Drive / Dropbox / FTP-SFTP | missing | P2 | Upload only |
| E7 | Scheduled/recurring import-export (supplier feed sync, nightly export) | missing | P2 | No job model/cron for it |
| E8 | Background jobs with progress, cancel, retry, history/logs | missing | P1 | Synchronous; ActivityLog records completion counts only |
| E9 | Export scopes: all / selected / filtered / date-range; column picker | partial | P1 | Orders filtered; products/customers all-only; no column picker, no date range UI |
| E10 | Async large export with expiring download link + email | spec-only | P1 | Jan batch 20 (24 h link); today synchronous ≤10000-row truncation, silent |
| E11 | API for import/export (documented, token auth) | partial | P2 | Session-auth routes documented in `app/docs/api`; no API keys/webhooks for sync |
| E12 | Validation quality: dry-run diff (create/update/delete per row), duplicate-in-file detection | partial | P1 | Counts-only preview; duplicate SKU/slug inside one file not pre-reported |

### F. Backup, restore, safety
| # | Feature | Status | Pri | Evidence / gap |
|---|---|---|---|---|
| F1 | Manual full-store backup download | partial | P0 | export-all JSON exists but incomplete (gift/reviews/images/staff), silently capped, no manifest/checksum/version, buried under Settings→Billing |
| F2 | Restore from own backup (same store rollback / new store) | missing | P0 | No import-all route; `enhancements/109.md` explicitly deferred restore |
| F3 | Automatic scheduled backup (daily, off-site/object storage, retention) | missing | P0 | No cron/job/storage; DB is single Postgres (platform-level PITR is owner infra, not seller-visible) |
| F4 | Pre-import / pre-bulk-edit safety snapshot + one-click undo | missing | P1 | Import writes immediately after preview; no snapshot |
| F5 | Point-in-time / single-item restore (product/order/page), version history | missing | P2 | No revisions model |
| F6 | Trash/soft-delete with restore window (products/pages/posts) | missing | P1 | Hard delete; no `deletedAt` |
| F7 | Backup integrity: manifest, counts, checksum, verify-on-restore, encryption option | partial (engine+tests Dec 25, not wired to export/restore — see addendum) | P1 | `lib/backup-manifest.ts`; encryption + restore route still missing |
| F8 | Partial restore (only products / only theme / only content), restore preserving newer orders | missing | P1 | Depends on F2 |
| F9 | Export while paused/trial-expired (data never hostage) | integrated | — | export-all + CSV exports have no writable gate; jan plan-state promise kept. Import correctly blocked when not writable (`assertStoreWritable`) |
| F10 | Audit log of every export/import/backup/restore (who, rows) | partial | P1 | Export/import/theme-import logged; no backup/restore events yet; owner activity CSV exists |
| F11 | Role gating: staff cannot export PII/money codes; owner/admin only | integrated | — | `[resource]/route.ts` gate + jan p1 fix; keep for every new entity (gift cards = owner-only) |
| F12 | Per-customer privacy export + erase/anonymise (GDPR-style, WordPress tools parity) | missing | P1 | No route; orders must anonymise, not vanish (tax records) |
| F13 | Platform-owner backup/export (all stores, disaster recovery runbook) | partial | P2 | Owner CSVs per entity; no full-platform backup/restore tooling in repo (infra-level, document separately) |

## 4. Exact minimal implementation plan

Design constraints: reuse `parseCsv`/`csvCell`/`csvDownloadResponse`/`requireStore`/`isOwnerAdmin`/`logActivity`/`rateLimit`; no new dependency except optionally `xlsx` (defer, E2) and reuse existing `adm-zip` (already in theme-import) for ZIP bundles; everything in **Settings → Import / Export** (one page, minimal text, move links out of Billing); all plans identical, paused store = export/backup download allowed, import/restore blocked until paid (F9 pattern).

### Phase 1 — P0: make migration real (products done properly + customers + orders + redirects)
1. **Schema** (`prisma/schema.prisma`, one migration): `Variant` add `option1/option2/option3 String @default("")`, `barcode`, `weight Float?`, `image`; `Product` add `tags, vendor, type, seoTitle, seoDescription` (strings, default ""); new `Redirect {id, storeId, fromPath, toPath, createdAt, @@unique([storeId,fromPath])}`; new `ImportJob {id, storeId, kind, source, status, counts Json, errors Json, createdBy, createdAt, finishedAt}` (history/report E7/E8-lite, synchronous execution first).
2. **`lib/product-csv.ts` v2**: keep old 10 columns working; add optional columns `collection,tags,vendor,type,seoTitle,seoDescription,weight,barcode,variantTitle/option1..3,variantPrice,variantStock,variantSku,images` (pipe-separated URLs). Shopify mode: group rows by handle → variants from Option1–3 Name/Value + Variant * columns, all Image Src rows collected, `Tags/Vendor/Type/SEO Title/SEO Description/Variant Grams/Variant Barcode` mapped. Woo mode: detect `Regular price`+`Name`; map Name/Description/Short description/Regular price/Sale price/SKU/Stock/Images/Categories(first→collection, rest→tags)/Tags/Published/Attribute 1 name+value(s) → variants. Raise caps to 15 MB / 5000 rows, chunked writes (batch `createMany`/transactions per 200).
3. **`import-products/route.ts`**: accept `mode: update|skip` (jan batch 13), write variants + collection (find-or-create by slug), persist `ImportJob` + full error list (downloadable), preview returns per-entity counts incl. variants/collections to create. UI: mode toggle + report link in `components/product-import.tsx`.
4. **New `lib/entity-csv.ts` + routes** `app/api/dashboard/[slug]/import-{customers,orders,discounts}/route.ts` (same preview→confirm, owner/admin, writable-gate, rate-limit, audit, ImportJob):
   - Customers: Storvia + Shopify (`First Name,Last Name,Email,Phone,Default Address… ,Tags,Accepts Email Marketing`) + Woo (`user_email,first_name,…billing_*`) aliases; dedupe/upsert by email; consent stored (add `Customer.tags, acceptsMarketing Boolean, marketingConsentAt DateTime?`); optional “send invite” checkbox (OTP login already exists — no passwords imported, B3).
   - Orders (historical): one row per line item grouped by order number/name; create order+items with original dates/status/paymentStatus/currency, link customer by email, **no stock decrement, no notifications, no payment calls**, idempotent by `(storeId, number)` — needs `Order @@unique([storeId,number])` replacing global `@unique` on number (check checkout number generation first). Shopify orders-export and Woo order-export column aliases.
   - Discounts: code/type/value/minOrder/usageLimit/expiresAt/active upsert by code.
5. **Redirects**: `app/api/dashboard/[slug]/redirects/route.ts` CRUD + CSV import/export (`from,to` / Shopify `Redirect from,Redirect to`); storefront middleware/route check on 404 paths under `/s/[slug]/…`; auto-create redirect when product/page/collection slug changes (in `[resource]/[id]` PATCH). Minimal UI list in Settings.
6. **Exports completed**: orders CSV one row per item + address/paymentStatus/currency/giftCardCode/note columns (keep old columns first for compatibility); products CSV gains new columns + variant rows; customers CSV gains tags/consent/points/orders-count/total-spent; new `export-{discounts,giftcards,subscribers,reviews,collections,redirects}` resources in `[resource]/route.ts` (giftcards owner-only, audit each). Remove silent truncation: if rows > cap, return `413` with “use All data” message until Phase 3 async export — never silently cut.

### Phase 2 — P0/P1: backup that can restore + clone
7. **Backup format v2** in `export-all/route.ts`: add `kind:"storvia-backup", version:2, exportedAt, counts:{…}, checksum` (sha256 of canonical payload), include giftCards, reviews, staff(emails/roles), redirects, abandonedCarts; uploaded images as URL list + optional `?images=zip` bundle via `adm-zip` (CSVs + `backup.json` + `images/`). Keep v1 JSON readable by restore.
8. **New `app/api/dashboard/[slug]/restore/route.ts`**: owner-only (stricter than admin: money codes inside), upload backup JSON/ZIP → validate kind/version/checksum → preview counts + conflicts → confirm with typed store slug → transactional import remapping all ids, upsert-by-natural-key (slug/email/code/number) so restore-into-same-store = rollback and restore-into-empty-store = clone; secrets/payment connections never restored (show “reconnect payments” note); audit + ImportJob row. Partial restore checkboxes: products/content/customers/orders/discounts+gift/theme+settings.
9. **Duplicate store**: `POST /api/dashboard/[slug]/duplicate` (owner) = create store + run restore-engine internally (exclude orders/customers optional checkbox, exclude staff/payments/domain), new slug required. Reuses step 8 code path — no second implementation.
10. **Safety snapshot**: before product/customer/order import and before restore, auto-create backup JSON stored server-side (`BackupSnapshot {id,storeId,kind,createdAt,expiresAt,data Json}` cap size, keep last 5, 30 days) + “Undo last import” button = restore snapshot (products/customers scope). Settings → Import/Export shows snapshot list + Download/Restore/Delete.
11. **Trash**: add `deletedAt DateTime?` to Product/Page/BlogPost/Collection; DELETE sets it, lists/storefront filter it out, Settings trash list restores/purges after 30 days (cron piggyback on trial-reminders route).

### Phase 3 — P1: jobs, formats, scheduled backup
12. **Async export/import jobs**: `ImportJob` gains `fileUrl/expiresAt`; large exports (>10000 rows) generated to object storage (jan uploads-object-storage spec) with 24 h signed link + email; imports >5000 rows processed in chunks with progress polling on the job row. (Vercel function limits: chunk + self-continuation via cron route `/api/cron/import-jobs`.)
13. **Scheduled automatic backup**: per-store toggle in Settings (daily/weekly), cron `/api/cron/backups` writes backup ZIP to object storage, retention 7 daily + 4 weekly, last-backup status + failure email to seller, one-click restore from list. Platform owner: document Postgres PITR + object-storage versioning runbook (F13) — infra, not seller UI.
14. **XLSX + column mapping**: add `xlsx` dependency; import accepts `.xlsx` (first sheet → rows → same parsers); mapping step only when headers unrecognised (dropdown per target field, save mapping per store in settings JSON). Export format picker CSV/XLSX on each entity.
15. **Content import**: pages/blog CSV+JSON import (title/slug/body/published/date) + WordPress XML (WXR) minimal parser for posts/pages; reviews CSV import (match product by slug/SKU, status default pending); subscribers CSV import/export with consent.
16. **Privacy tools**: customer detail → Export data (JSON of customer+orders+reviews+subscriber) and Erase (anonymise name/email/phone/address on customer+orders, keep totals) — owner/admin, audit-logged.

### Phase 4 — P2 (only after above): scheduled supplier-feed sync (URL source + cron + mapping template), FTP/SFTP/Google Sheets sources, metafields model + CSV columns, draft-order export, store ownership transfer, per-item version history, API keys for sync. Each is a separate spec; none blocks parity claim for typical Shopify/Woo sellers.

### UI (minimal, one place)
Settings → **Import / Export** page: three blocks — *Import* (entity select + file + preview/confirm + last jobs), *Export* (entity buttons CSV/XLSX + All data), *Backup* (Download backup, Restore, automatic backup toggle + snapshot list, Duplicate store). Remove export links from Settings→Billing (leave one link to this page). Products page keeps its Import/Export buttons (same components).

### Security / correctness rules for every step
Owner/admin for import/export, **owner-only** for gift-card export, backup download, restore, duplicate, erase; staff 403 server-side (jan p1). Audit-log who/store/entity/rows for every file in or out. Formula-injection-safe cells, BOM, no-store headers (existing helpers). Never export password hashes, OTPs, payment credentials, API keys (extend `stripSecrets` list + explicit field allowlists per entity instead of raw Prisma rows — export-all currently serialises full rows). Validate image URLs, cap file/row sizes, rate-limit, idempotent upserts, imported orders never trigger mail/stock/payment side-effects, restore never overwrites payment connections or plan state. Paused/trial-expired: export + backup download + duplicate-from-backup allowed; import/restore into a paused store blocked until paid (free month → must buy; data kept 90 days per jan plan-state).

### Tests (per phase, must pass before claiming parity)
Round-trip: export→wipe→import products (with variants/collections/images) identical counts/prices/stock; Shopify sample CSV (multi-variant, multi-image) and Woo sample CSV import correctly; customers dedupe + consent; historical orders import twice = no duplicates, no emails sent, stock unchanged; redirects CSV + slug-change auto-redirect 301s; backup→restore into new store (counts + checksum mismatch rejected + gift balances intact); undo snapshot after bad import; staff 403 on every export/import/restore; paused store export works, import blocked; 6000-row import completes via job; formula-injection cell neutralised; Urdu names survive Excel (BOM).

## 5. Priority summary
- **P0 now**: variants/collections/tags/SEO in product import-export, Woo product CSV, customers import, historical orders import + line-item orders export, discounts import/export, redirects (manager+CSV+auto), backup v2 complete + **restore**, large-file handling without silent truncation, guided import in Settings.
- **P1 next**: duplicate store, safety snapshot/undo, trash, scheduled automatic backup, async jobs + expiring links, XLSX + column mapping, pages/blog/reviews/subscribers/gift-card CSV, privacy export/erase, audit completeness.
- **P2 later**: scheduled feed sync/FTP/Sheets, metafields, draft orders, ownership transfer, version history, API keys, Magento/BigCommerce-specific importers (mapping covers most).

## 6. Sources
Shopify Help (inventory CSV, duplicate/backup store, product/customer/order export, migration/Store Importer) via: https://help.shopify.com/en/manual/inventory-and-locations/setup/inventory-csv · https://www.identixweb.com/shopify-to-shopify-migration/ · https://cloud-migrations.au/how-to/back-up-shopify-store.html · https://adplico.com/en/blog/migrate-from-shopify · https://neat.digital/blogs/blogs/shopify-store-backup-data-exit-plan-2026 · https://www.apexsofteng.com/guides/migrate-to-shopify-woocommerce-bigcommerce-magento · https://rizwanstrategy.com/blog/shopify-migration-services/ · https://shopicraft.io/blogs/the-shopify-insider/how-to-migrate-to-shopify · https://www.syntaqx.com/books/commerce/replatforming
WooCommerce/WordPress: https://gplwp.org/how-to/import-and-export-woocommerce-data/ · https://woocommerce.com/products/import-export-suite-for-woocommerce/ · https://www.wpxpo.com/blog/woocommerce-import-export-plugins/ · https://wordpress.org/plugins/wp-ultimate-exporter/ · https://woocommerce.com/document/backup-wordpress-content/ · https://woocommerce.com/posts/how-to-easily-backup-and-restore-woocommerce/ · https://jetpack.com/resources/how-to-backup-woocommerce/
App-ecosystem level (dry-run, undo, scheduling): https://bulkimageupload.com/blog/leaper-shopify-import-export-data-app/ · https://bulkvane.com/features/bulk-import-export · https://apps.shopify.com/dataease?surface_detail=trending&surface_intra_position=6&surface_intra_position=5&surface_type=home&surface_version=redesign
Code audited in `~/workspace/storvia` (files in §2) and jan specs in `~/workspace/side-chats/1da6e9fb-7bef-4758-a43b-fc42d71e507b/shared/` (`refunds-import.md`, `analytics-export.md`, `p1-quick-fixes.md`, `plan-state.ts`, `README.md`).
# Parity 24 — Mobile, Performance, Accessibility, Security

Date: 2026-12-24. Scope: Shopify + WooCommerce/WordPress parity for mobile UX/apps, performance/Core Web Vitals, accessibility (WCAG 2.2 AA), and security/compliance. Audit only — no code edited, no secrets read/repeated, no demo store proposed.

**Owner rules applied to every row:** all features free on all plans; free plan = first 1 month only, then a paid plan is required (existing `lib/plan-state.ts`); settings live in Settings; minimal text, no explanations under buttons; smooth animation; everything actually working, not spec-only. Priority: P0 = trust/safety/conversion blocker, P1 = parity gap users feel, P2 = polish/scale, P3 = defer/optional.

**Status key:** `integrated` = code present in `~/workspace/storvia` (not live/phone-verified by this audit) · `partial` = present but incomplete/inconsistent · `missing` = no code found · `spec-only` = only in jan specs (`~/workspace/side-chats/1da6e9fb-7bef-4758-a43b-fc42d71e507b/shared/`) or docs, not wired.

**Headline verdict:** Storvia is unusually strong on security headers/CSP, OTP hardening, rate limiting, sanitization, responsive CSS, focus/reduced-motion, and modal/dropdown keyboard support. The real parity gaps are: (1) no real-user Web Vitals / performance report and no image resizing pipeline for merchant images, (2) no TOTP/passkey 2FA, session/device list, CAPTCHA/bot defence beyond rate limits+honeypot, backups/restore, or fraud signals, (3) no PWA service worker/offline/push or native seller app, (4) accessibility is CSS/primitive-level with no alt-text field, no accessibility statement/checker, and unproven contrast in merchant themes, (5) global CSS/client providers loaded on every surface (bundle weight), (6) in-memory per-IP rate limit is per-instance (jan shared-store spec not fully integrated).

## Sources (web research, 2026-12-24)

- Shopify: PCI DSS Level 1 + SOC 2, 99.99% Plus uptime, free TLS, roles + two-step auth, WCAG 2.2 AA guiding standard with conformance reports — https://www.shopify.com/blog/website-management ; https://www.shopify.com/enterprise/blog/b2b-ecommerce-sites
- Shopify performance: global CDN (Cloudflare), HTTP/2-3, gzip/Brotli, browser caching, minified CSS/JS, image CDN resize/WebP-AVIF, Web Performance report (real-user LCP/INP/CLS, p75, by page type/URL, replaces old speed score Jan 2024) — https://heycarson.com/blog/optimizing-your-shopify-store-loading-speed/ ; https://www.codebymahesh.com/blog/shopify-store-speed ; https://hashdevelopers.com/blog/shopify-speed-optimisation-checklist/
- Shopify mobile: free admin app (orders/products/fulfil/theme, push: new orders/critical/fulfilments/mentions, biometric lock + auto-lock, staff see only permitted screens), POS app (PIN, roles, remote logout), Shop customer app — https://bilapro.com/how-do-i-download-and-use-the-shopify-mobile-app/ ; https://help.shopify.com/en/manual/sell-in-person/shopify-pos/login ; https://help.shopify.com/en/manual/sell-in-person/getting-started/securing-your-pos-setup
- WooCommerce performance: page cache excluding cart/checkout/account, Redis object cache, CDN, WebP/AVIF + resize, never lazy-load LCP image, width/height vs CLS, defer third-party scripts, HPOS, mobile PageSpeed per template — https://shahabshaheen.com/speed-up-woocommerce/ ; https://qilacloud.com/blog/speed-up-woocommerce-store/ ; https://mohamedelsaeed.com/en/woocommerce-speed-core-web-vitals-guide/
- WooCommerce/WordPress security: SSL everywhere, WAF + malware scan (Wordfence/Sucuri), TOTP 2FA for admins/shop managers, strong passwords, least-privilege roles, updates/staging, daily off-site backups + tested restore, tokenized PCI gateways + 3DS2, brute-force limits, vulnerability scanning — https://wprole.com/woocommerce-security-checklist-2026/ ; https://afcommerce.com/woocommerce/security-guide ; https://www.liquidweb.com/wordpress/woocommerce/security/
- WCAG 2.2 AA for shops: contrast 4.5:1/3:1, alt text, labels+autocomplete, keyboard/focus visible+not obscured (2.4.11), target ≥24px (2.5.8; 44px best practice), redundant entry (3.3.7), accessible auth (3.3.8), consistent help (3.2.6), dragging alternative (2.5.7), captions/pause, reflow 320px/200% zoom — https://pandus.online/en/wcag-2-2-checklist-online-shops ; https://www.fixreports.com/blog/wcag-2-2-checklist-online-stores
- CWV targets (both platforms): LCP ≤2.5s, INP ≤200ms, CLS ≤0.1 at p75 mobile; TTFB ≤600ms guide.

## A. Mobile

| # | Feature (Shopify / Woo) | Status | Evidence in Storvia | Pri | Exact minimal implementation plan |
|---|---|---|---|---|---|
| A1 | Responsive mobile-first storefront + admin | integrated | `app/responsive.css` (1024/820/640/380 breakpoints), `app/home-mobile.css`, `app/optimize.css`, viewport `device-width, viewportFit:cover` in `app/layout.tsx` | P0 | Keep; add device QA matrix 360×740/412×915/768/1024 screenshot script in `scripts/`; fail on horizontal scroll. |
| A2 | Touch targets ≥44px, no iOS input zoom | integrated | `app/accessibility.css:72,184`, `app/responsive.css:108-110`, `app/optimize.css` coarse-pointer block (44px, 16px inputs, 24px checkbox/radio) | P0 | Keep; extend audit to icon-only buttons <44px in dashboard tables (grep `aria-label` buttons), fix in `app/ui-fix.css`. |
| A3 | Safe-area / notch / dynamic viewport (dvh) | integrated | `app/responsive.css:148-193`, `app/optimize.css` sticky/drawer safe-area, `components/modal-drawer.module.css:13,62` | P1 | Keep; verify sticky-buy + cart drawer + checkout CTA on notched phone; no bottom menu re-added (owner removed it). |
| A4 | Mobile menu / nav (Shopify themes, Woo Storefront) | integrated | `components/home-client.tsx:90-93` (`aria-expanded/controls`), `components/store-chrome.tsx:25-28` mobile menu, swipeable pill row `app/responsive.css:66-72` | P1 | Keep; ensure storefront header search/cart/account reachable in ≤2 taps at 360px in every theme preset (`lib/themes.ts`). |
| A5 | Sticky add-to-cart / buy bar | integrated | `components/sticky-buy-bar.tsx:87` (`role=region`), `.sticky-buy` in `app/globals.css:43` + per-theme, safe-area in `app/optimize.css:106-109` | P1 | Keep; hide when main ATC in view (already ref-based), ensure it never obscures focused element (WCAG 2.4.11, scroll-padding in `app/optimize.css`). |
| A6 | Cart drawer, bottom-sheet modals | integrated | `components/cart-drawer.tsx`, `components/modal-drawer.tsx` (bottom-sheet phones, focus trap) | P1 | Keep; add swipe-to-dismiss only with tap alternative (2.5.7). |
| A7 | Mobile keyboards: inputMode/autocomplete/enterKeyHint | partial | Good: checkout/search/OTP `components/storefront.tsx:199-201`, `components/forms.tsx:69,115`, `app/s/[storeSlug]/shop/page.tsx:46`. Gaps: some email fields lack inputMode/labels e.g. `components/storefront-apps.tsx:59`, `components/reviews-section.tsx:92`, `components/customer-account.tsx:64` | P1 | Sweep all `<input>` in `components/`+`app/s/`: add `type/inputMode/autoComplete/enterKeyHint` + visible label; one PR, no schema change. |
| A8 | Product gallery pinch/zoom/swipe | partial | `components/product-gallery.tsx` hover zoom + tap lightbox; `.img.zoomed{scale(1.9)}`, disabled small screens `product-gallery.module.css:89`; no swipe between images/pinch found | P2 | Add touch swipe (pointer events) + prev/next buttons (keyboard/tap alternative) in `product-gallery.tsx`; keep zoom button labelled. |
| A9 | PWA install (manifest, icons, install prompt) | partial | `app/manifest.ts` (standalone, portrait, logo 1420px) + `lib/seo.ts:156`; no `beforeinstallprompt` UI, single icon size, theme_color mismatch (`#6d28d9` manifest vs `#fffdf6` layout) | P1 | Generate 192/512/maskable icons from `public/logo.webp` into `public/`; align theme_color; add dismissible install row in seller dashboard Settings only (minimal text). |
| A10 | Service worker: offline shell, cache, update prompt | missing | No `serviceWorker`/workbox anywhere; manifest only | P1 | Add `public/sw.js` (app-shell + static cache-first, network-first pages, never cache `/api/`, checkout, auth) + register in `app/layout.tsx` client island; versioned cache + "Update" toast via `components/toast.tsx`. Test offline storefront read, checkout still network-only. |
| A11 | Push notifications seller (new order/critical) — Shopify app / Woo app | missing | No PushManager/VAPID; notifications are in-app/email (`app/api/owner/notifications`, `lib/notifications-settings.ts`) | P1 | Web Push first (free): `PushSubscription` Prisma model, VAPID env, `app/api/push/subscribe`, send on order created/critical; Settings toggle per store; fallback email. Native app later (A13). |
| A12 | Customer order tracking / Shop-app-like surface | partial | `app/s/[storeSlug]/track`, `components/order-tracking.tsx`, recover/abandoned; no cross-store customer app, no delivery push | P2 | Keep web track; add push/email status changes using A11 infra + signed track link (already OTP/account patterns in `lib/customer-account.ts`). No separate customer app in minimal plan. |
| A13 | Native seller admin app iOS/Android (Shopify/Woo apps) | missing | Web dashboard only; responsive seller sidebar `app/optimize.css` sticky scroll row | P2 | Do not build native now: PWA (A9-A11) covers install/push/biometric-lock gap at zero store fees. Revisit only if push/PWA limits block sellers; then wrap same APIs. |
| A14 | Biometric app lock / auto-lock | missing | No WebAuthn/passkey/biometric code | P2 | With passkeys (D4): optional "Lock dashboard" requiring passkey re-auth after idle (Settings, seller+owner); web-only, no native dependency. |
| A15 | POS mobile (PIN, barcode scan, tap-to-pay) | missing | No POS routes/components; COD/bank/hosted payments only (`lib/checkout-payment.ts`) | P3 | Defer: out of current COD-first scope. Minimal future: `/dashboard/[slug]/pos` reusing products/orders + camera barcode (`BarcodeDetector`) + staff PIN hashed like OTP; card via hosted provider only. |
| A16 | Mobile dashboard data density (tables→cards) | partial | Tables scroll-x `app/responsive.css:33,105`; sticky seller/owner nav row `app/optimize.css`; dense owner/seller tables remain | P1 | Convert orders/products/customers lists to card rows ≤640px via CSS in `components/owner-orders.module.css`, `components/customers-list.module.css`, `components/products-page.css`; keep all columns/actions. |
| A17 | Offline/low-bandwidth tolerance (2G/3G PK shoppers) | partial | Lazy images, ISR home, compression; no data-saver, no image size variants (B4), global CSS 240KB in `app/*.css` | P0 | B4 image variants + B9 CSS split + A10 SW; respect `Save-Data` header to serve smaller hero (middleware/`lib/perf.ts`). |
| A18 | App deep links / share (WhatsApp etc.) | partial | `components/product-share.tsx`, `components/whatsapp-button.tsx`; no `/.well-known/assetlinks` (no native app) | P3 | Keep web share; add Web Share API fallback already pattern; no action until A13. |

## B. Performance

| # | Feature (Shopify / Woo) | Status | Evidence | Pri | Exact minimal plan |
|---|---|---|---|---|---|
| B1 | CDN + HTTP/2-3 + compression + browser cache | partial | Vercel hosting + `compress:true`, `poweredByHeader:false` `next.config.mjs`; static cache headers for images/themes/app-icons; uploads immutable `app/api/uploads/[...path]/route.ts:10`. No explicit CDN config in repo (platform-provided) | P1 | Verify live response headers (br/gzip, cache, HTTP version) once; add `Cache-Control` for `/_next/static` via platform default check; document in `README-DEPLOY.md`. No code if platform already serves. |
| B2 | Core Web Vitals targets LCP/INP/CLS p75 | partial | LCP care: hero eager+`fetchPriority=high` `components/hero-section.tsx`, product-card lazy/low + 800×600 `components/product-card.tsx`; CLS care: aspect-ratio/aspect placeholders; no measurement (B3) so unproven | P0 | B3 measurement first, then fix top template (home/store home/product/shop/checkout) to LCP≤2.5/INP≤200/CLS≤0.1 mobile p75. |
| B3 | Web performance report (real-user, by page type/URL/device) | missing | No `web-vitals`, `reportWebVitals`, PerformanceObserver, Sentry/PostHog in `package.json`/code | P0 | Add tiny client island using native `PerformanceObserver` (no dep): beacon LCP/CLS/INP/TTFB + template/device to `app/api/s/[slug]/funnel`-style route → new `WebVital` table (sampled, no PII); seller Analytics card + owner aggregate; 30-day p75. Free all plans. |
| B4 | Image CDN resize/format (WebP/AVIF, srcset/sizes) | partial | Config declares avif/webp + deviceSizes but `remotePatterns:[]` and **0 uses of `next/image`**; 63 raw `<img>`, merchant images unresized; uploads stored as-is (5MB cap `lib/product-images.ts`, quota `lib/uploads.ts`) | P0 | On upload: generate 360/720/1080 WebP variants (server image lib or Blob transform) + store variant URLs; `SafeImage` emits `srcSet/sizes`; remote URL images keep `<img>` (SSRF guard stays) but add width/height/aspect. Hero/product first image eager/high, rest lazy. |
| B5 | Lazy-load below fold, never LCP | integrated | 40 `loading="lazy"`, hero/full-theme eager (`components/full-theme-home.tsx`, `hero-section.tsx`), `components/safe-image.tsx` lazy+async default | P1 | Audit: blog hero eager w/o fetchPriority (`app/s/[storeSlug]/blog/[postSlug]/page.tsx:39`), collection banner lazy may be LCP (`shop/page.tsx:63`); set first-media eager/high per template. |
| B6 | Width/height / aspect-ratio (CLS) | partial | Product card 800×600, final-cta 1600×686, onboarding aspect 16/10; many section/blog/store images no dimensions (`app/s/[storeSlug]/page.tsx:46,58`, blog pages) | P0 | Require dimensions in `SafeImage` props (default 4/3 aspect box), add aspect-ratio CSS for section/blog/collection media in `storefront-home.css`; test CLS in B3. |
| B7 | Font optimisation (subset, swap, preload, few weights) | partial | System stack `Inter,system-ui…` in `app/globals.css:1` (no webfont load for platform = fast); theme serif `Cormorant Garamond` referenced, Google Fonts allowed in CSP `next.config.mjs`; no `next/font`, no preload/subset evidence | P2 | Keep system for platform; for themes use `next/font/google` subset+`display:swap` only for chosen theme font, max 2 weights; remove unused font families from globals. |
| B8 | JS bundle: code-split, defer third-party (pixels/chat) | partial | Next code-splits routes; 108 `'use client'` files; pixels `components/pixels.tsx`, `tiktok-pixel.tsx`, funnel tracker; no bundle budget/analyser | P1 | Add `@next/bundle-analyzer` dev-only check in CI script; dynamic-import theme editor/charts/modal-heavy dashboard widgets; load pixels after idle/`requestIdleCallback`, dedupe Meta/TikTok/GA. Budget: storefront JS gzip target set from first measurement. |
| B9 | CSS weight / per-surface split | partial | `app/layout.tsx` imports 12 global CSS for every route; `app/*.css` ≈240KB total (globals 41K, home 35K…); jan homepage-performance spec: split marketing/storefront/dashboard | P0 | Move dashboard-only + home-only CSS out of root layout into route-group layouts (`app/page.tsx` already imports home CSS; dashboard/owner/storefront layouts import theirs); keep accessibility/responsive/optimize global. Measure CSS bytes per template before/after. |
| B10 | ISR/static marketing, no blank first paint | integrated | `app/page.tsx` `revalidate=3600`, first-paint visible overrides, jan batch 12 comments; `app/loading.tsx` + 12 route `loading.tsx` skeletons | P0 | Extend ISR to pricing/themes/docs/blog index if still dynamic; keep reveal visible-by-default + `prefers-reduced-motion`; throttled-4G + JS-off test per jan spec. |
| B11 | Storefront page cache / ISR with invalidation | partial | Storefront pages DB-driven; public API cache helpers `lib/perf.ts` CACHE + some routes (domains resolve SWR, RSS 300s); dashboard/owner APIs no-store correctly; no storefront HTML ISR/tag invalidation found | P1 | Add `revalidate=60` + tag invalidation on product/theme/settings save for store home/shop/product/blog (never cart/checkout/account — Woo rule); stale-while-revalidate; price/stock rechecked server-side at checkout (already server total). |
| B12 | API/DB: pagination, indexes, parallel queries | integrated | `lib/perf.ts` bounded pagination (max 100), 21 `@@index` in `prisma/schema.prisma`, `parallel()` helper | P1 | Add slow-query log threshold + index review for orders/products/customers list filters; cursor pagination for large lists if offset pages >20. |
| B13 | Object/edge cache (Redis) for hot reads | missing | In-memory maps only (domain cache `middleware.ts` 5min, rate-limit buckets); no Redis/Upstash | P2 | Only if B3/TTFB shows need: cache store-by-slug/theme/plans in shared store (same infra as D9 shared rate limit); TTL 60s + invalidate on save. |
| B14 | Speculation/prefetch, early hints | partial | Next `Link` prefetch default; `X-DNS-Prefetch-Control: off` in `next.config.mjs`; no preconnect to image/pixel hosts | P2 | Add `preconnect` only for hosts actually used per page (fonts/pixels when enabled); keep DNS-prefetch off otherwise; test INP/LCP delta. |
| B15 | Minify/tree-shake, modern JS | integrated | Next 15 build defaults; `reactStrictMode:true` | P2 | Keep; add build output size check to release checklist (B8). |
| B16 | Third-party app/script governance (Shopify app embeds) | partial | Apps catalogue `lib/apps.ts`, storefront apps `components/storefront-apps.tsx`, pixels; custom sections HTML/CSS only, JS stripped (`lib/sanitize.ts`, CSP) — safer than Woo plugins | P1 | In Apps settings show per-app script weight/on-off (embed toggle); uninstall removes embed (verify); never allow merchant JS (keep current rule). |
| B17 | Uptime/status, error monitoring, alerting | missing | `app/error.tsx`, `global-error.tsx`, activity/audit logs; no Sentry/uptime/status page found | P0 | Free tier error capture (or self-hosted beacon to `AuditLog`): client+server errors with release tag, owner alert email on spike; public `/status` simple page; uptime check on home+checkout API. No PII in payloads. |
| B18 | Load/spike readiness (sale traffic, checkout queue) | partial | Rate limits, bounded pagination, serverless Vercel+Postgres; no load test, no queue (Shopify Plus 10k checkouts/min is aspirational, not minimal) | P2 | k6/Artillery script in `scripts/` for store home/product/checkout COD at agreed concurrency; fix DB pool/index hotspots found; document limits honestly. |
| B19 | Search performance (predictive, indexed) | partial | `components/store-search.tsx` combobox, `app/api/s/[slug]/search`, `lib/search.ts`; DB search, no dedicated index | P2 | Add trigram/full-text index on product title/SKU per store if search p95 slow in B3/B17; debounce+abort already pattern to verify. |
| B20 | Video/media performance (poster, lazy, no autoplay cost) | partial | CSP media-src https/blob; custom HTML caps media `storefront-home.css:190`; no video component/transcoding found | P2 | Seller video = external embed facade (poster, click-to-load, captions link C11); never autoplay with sound; lazy iframe. |


## C. Accessibility (WCAG 2.2 AA; Shopify guiding standard, Woo theme/plugin responsibility)

| # | Feature | Status | Evidence | Pri | Exact minimal plan |
|---|---|---|---|---|---|
| C1 | Skip link, landmarks, page language/title | partial | `SkipLink` + `#main-content` `app/layout.tsx`, `<html lang="en">`; landmarks vary by surface; store language/RTL not in html lang | P1 | Set `lang`/`dir` from store settings in `app/s/[storeSlug]/layout.tsx` (Urdu RTL support); ensure one `main`, header/nav/footer landmarks per template; unique titles via `lib/seo.ts`. |
| C2 | Keyboard: all controls, visible focus, not obscured | integrated | `app/accessibility.css` focus-visible 3px, forced-colors, scroll-padding `app/optimize.css`; modal trap/Escape/restore `components/modal-drawer.tsx`; custom select arrows/Escape/activedescendant `components/custom-select.tsx:77-111`; search combobox `components/store-search.tsx:60` | P0 | Keyboard-only pass: home/store/checkout/dashboard/theme editor; fix any div-onClick without button role; sticky bars must not cover focus (2.4.11). |
| C3 | Screen-reader: aria labels, live regions, status | partial | 306 `aria-label` uses; `components/accessibility.tsx` LiveRegion/announce/Field; toast/modal labelled; icon buttons mostly labelled | P1 | Audit icon-only buttons + charts (`components/owner-charts.tsx` needs text/table alternative) + canvas/decor `aria-hidden`; cart count/total changes announced via LiveRegion. |
| C4 | Alt text: product/media alt field + decorative empty | partial | Product card alt=title, hero alt="" or store name; 40 `alt=""`; **no alt field in Prisma** (image String only, schema:97,113,247,366); blog/section images alt="" even when informative | P0 | Add `imageAlt` to Product/Collection/BlogPost/Page media (migration), alt input in product/media editor with title fallback, decorative toggle; render alt in card/gallery/blog/sections; checker flags missing (C13). |
| C5 | Contrast 4.5:1 text / 3:1 UI, merchant themes | partial | `lib/accessibility.ts` contrastRatio/Warning/readableOn exists but `contrastWarning` has **no callers** found; `app/accessibility.css` helpers + prefers-contrast/forced-colors; glass/lime/gold themes unproven | P0 | Wire `contrastWarning` into theme editor (`components/theme-colors-fonts.tsx`) on save (warn, auto-fix button using readableOn); audit all presets in `lib/themes.ts` + owner themes; fix placeholders/badges/prices. |
| C6 | Forms: labels, errors, instructions, autocomplete | partial | `Field` component wires label/describedby/invalid `components/accessibility.tsx:69-94`; checkout/auth labelled; gaps A7 (placeholder-only fields) | P0 | A7 sweep + error summary with focus move on checkout/auth submit; errors in text not colour only; `aria-invalid` everywhere via Field. |
| C7 | Accessible auth (3.3.8): paste, password managers, OTP autofill | integrated | OTP `autoComplete="one-time-code"`, numeric inputMode, paste not blocked (forms.tsx, forgot-password); password fields standard | P1 | Verify no paste blocking anywhere; add `autoComplete="current-password/new-password"` audit on login/signup/reset/owner-login. |
| C8 | Redundant entry (3.3.7): reuse address/details | partial | Checkout single form `components/storefront.tsx`; customer account exists; billing=shipping copy not evidenced (COD-first, bank transfer) | P2 | Prefill checkout from customer account/last order (consented), same-address default; never re-ask email/phone in same flow. |
| C9 | Target size ≥24px (2.5.8), spacing | integrated | 44px targets A2; checkbox/radio 24px coarse; pill links 36px in optimize.css (above 24) | P1 | Check quantity steppers, swatches, pagination, table row actions ≥24px + spacing; fix in ui-fix.css. |
| C10 | Reduced motion, pause/stop moving content | partial | `prefers-reduced-motion` in accessibility/animations/modal CSS, `usePrefersReducedMotion` `components/accessibility.tsx:103`; marquee/carousel/count-up/hero zoom exist (`marquee-strip`, `full-themes.css` ft-zoom, animated-counter) | P1 | Ensure marquee/carousel pause on hover/focus + reduced-motion off; count-ups start at final value (jan homepage spec); no autoplay video. |
| C11 | Captions/transcripts for video/audio | missing | No video caption support found (B20) | P2 | Video section requires captions URL/transcript field; embed facade shows captions note; audio none. |
| C12 | Reflow 320px / 200% zoom, text spacing | partial | Responsive to 380px, overflow-x clip, wrap rules `app/optimize.css`; zoom not disabled in viewport (good); 320px/200% untested | P1 | Test 320px + 200% zoom home/store/checkout/dashboard; fix tables (A16) and sticky bars; no `user-scalable=no` ever. |
| C13 | Accessibility checker for sellers (Shopify guidance / Woo plugins) | missing | Contrast lib unused (C5); no alt/label/heading checker UI | P1 | Settings → Accessibility card: run server checks (missing alt C4, contrast C5, empty headings/links in pages/sections, image size B4) with fix links; minimal text, free all plans. |
| C14 | Accessibility statement + feedback route | missing | No `/accessibility` page; support exists `app/support` | P1 | Add platform `/accessibility` (standard, known limits, contact) + per-store statement page template in policies (`app/s/[storeSlug]/policies`); consistent help location (3.2.6) in footer. |
| C15 | Consistent help/navigation (3.2.6, 3.2.3) | partial | Footer/support/WhatsApp patterns; store themes vary | P2 | Same relative order: help/contact/policies in every theme footer (`components/store-chrome.tsx`); verify presets. |
| C16 | Dragging alternative (2.5.7): theme editor, reorder, sliders | partial | Theme editor drag-drop exists (`components/shopify-theme-editor.tsx`, sections-builder); keyboard reorder not evidenced | P1 | Add up/down buttons + keyboard move for sections/products/menus reorder; price/range sliders get number inputs. |
| C17 | Colour-independent meaning (sale, stock, status, charts) | partial | Badges/status text generally present; charts colour-based | P2 | Status/stock/sale always text+icon not colour only; chart data table toggle (C3). |
| C18 | Dark mode / forced colours / high contrast | partial | `colorScheme:'light'` layout, forced-colors CSS in accessibility.css; luxe dark theme exists; no user dark toggle | P3 | Keep light platform (owner design); ensure forced-colors pass; store themes keep seller choice. No platform dark mode in minimal plan. |
| C19 | Language/RTL/Urdu accessibility | partial | i18n `lib/i18n.ts`, language toggle; html lang fixed en (C1) | P1 | C1 lang/dir + Urdu font stack fallback; numbers/dates locale format in checkout/track. |
| C20 | Accessibility conformance testing (axe, SR, keyboard) in CI | missing | No axe/playwright/pa11y in package.json; manual CSS only | P0 | Add axe-core check script for key templates (home, store, product, checkout, login, dashboard) in CI/local `scripts/`; fail on critical; manual NVDA/VoiceOver + keyboard checklist per release. |

## D. Security & compliance

| # | Feature (Shopify / Woo) | Status | Evidence | Pri | Exact minimal plan |
|---|---|---|---|---|---|
| D1 | HTTPS/TLS everywhere, HSTS, secure cookies | integrated | HSTS 2yr+subdomains, upgrade-insecure prod `next.config.mjs`; session cookie httpOnly/secure-prod/SameSite=Lax `lib/session-security.ts`; custom domains verified-only `middleware.ts`, `lib/store-domains.ts` | P0 | Verify custom-domain TLS issuance/renewal runbook; add preload only after subdomain audit. Never claim cert for unverified domain. |
| D2 | Security headers + CSP (XSS defence) | integrated | CSP allowlist (pixels/fonts only) + `report-uri /api/csp-report` (shared-limited, directive+origin logged), nosniff, frame DENY/ancestors none, COOP, referrer, permissions-policy, X-Permitted-Cross-Domain-Policies, Origin-Agent-Cluster `next.config.mjs`; sanitizer `lib/sanitize.ts` | P0 | Tighten `unsafe-inline` script via nonce when Next setup allows (test pixels). CORP deliberately omitted: would block platform images on custom domains. |
| D3 | Password hashing, strength, reset | partial | bcryptjs dep, password strength UI `components/signup-password-strength.tsx`, forgot/reset OTP routes; breached-password check not found | P1 | Enforce min length server-side (zod schemas), check HaveIBeenPwned k-anonymity on signup/reset (free, no password sent), generic reset responses (no account oracle). |
| D4 | Two-step auth: TOTP / passkey / recovery codes (Shopify 2-step, Woo 2FA plugins) | missing | Email OTP login exists (`app/api/auth/otp-login`) but that is passwordless login, not second factor on password login; no totp/webauthn/passkey code | P0 | Add TOTP (RFC6238, no dep or small lib) + recovery codes hashed, optional per user, required option for owner/admin in Settings; passkey (WebAuthn) phase 2 reusing same step-up gate for payout/billing/settings changes. Free all plans. |
| D5 | Email OTP hardening | integrated | `lib/auth.ts`: 6-digit randomInt, HMAC-SHA256(secret, email:purpose:code), 10min expiry, 5 attempts atomic + code burned on 5th failure, malformed codes rejected pre-DB, 5/hour + 60s cooldown shared all callers under per-email advisory lock (parallel issuance cannot bypass), fail-closed prod without SMTP, dev code only in development | P0 | Ensure real-mail delivery verified end-to-end (known open item) before claiming OTP works. Note: HMAC change invalidates codes issued before deploy (10-min window). |
| D6 | Session management: expiry, revoke, device list | partial | Merchant JWT HS256 pinned iss/aud/exp 7d + tokenVersion (logout/reset/suspend revoke all); customer JWT now carries `tv` vs `Customer.tokenVersion` — logout, seller revoke-sessions and block all kill live sessions (`lib/customer-account.ts`, customer detail UI) | P1 | Remaining: session/device list, idle timeout, per-device revoke (needs Session registry). |
| D7 | RBAC least privilege: owner/seller/staff/customer | partial | Owner role DB-only `lib/owner-role.ts`, staff admin/staff `app/dashboard/[storeSlug]/staff/page.tsx:24,62`, `lib/tenant.ts isOwnerAdmin`, requireStore tenant check; only 2 staff roles vs Shopify granular permissions / Woo roles+capabilities | P0 | Add granular permission flags on Staff (orders/products/customers/settings/billing/export) enforced server-side in dashboard APIs; default staff = orders+products only; export PII owner/admin only + audit (jan p1-quick-fixes #1-2 verify wired). |
| D8 | Tenant isolation / IDOR protection | partial | requireStore/tenant helpers, store-scoped queries pattern, domain resolve verified-only; no automated cross-tenant test suite found | P0 | Add integration tests: staff of store A cannot read/write store B resources/exports/uploads/settings (every dashboard `[resource]` route); DTO selects so list APIs never return bank/token/payment config (jan spec). |
| D9 | Rate limiting / brute-force / credential stuffing | partial | Shared DB `RateLimitBucket` sliding-window limiter (`lib/auth-guard.ts sharedRateLimited`, hashed keys, identity+IP buckets) now covers auth/OTP, checkout, discount/gift-card guessing, tracking, search, customer-account OTP, CSP reports; middleware per-IP in-memory baseline on all APIs; IP trust explicit via `TRUST_PROXY` (default: Vercel headers on Vercel, else last XFF only — cf/x-real-ip ignored, `trustedHost` for CSRF/domain) | P0 | Remaining: middleware layer is per-instance (edge, no Prisma); other low-risk routes still in-memory; DB-error fallback is in-memory (logged), not fail-closed. |
| D10 | Bot/CAPTCHA (Shopify bot protection, Woo plugins) | partial | Honeypot newsletter `components/newsletter-section.tsx:26,47`; rate limits; no Turnstile/hCaptcha/reCAPTCHA | P1 | Add Cloudflare Turnstile (free) invisible/managed on signup, OTP request, checkout, subscribe, support — only after risk threshold (failed attempts) to keep friction/accessibility (C7); server verify + fail closed on auth. |
| D11 | CSRF protection | integrated | SameSite=Lax + same-origin Origin/Sec-Fetch-Site check for cookie mutations, webhook/cron exempt `middleware.ts crossSiteMutation` | P0 | Keep; add tests for cross-site POST to dashboard/auth/checkout = 403. |
| D12 | Input validation, SQLi, XSS, CSV injection | integrated | Zod dep + `lib/validation*.ts`, Prisma parameterized, `lib/sanitize.ts` HTML/CSS/header/CSV cell, mail header CRLF guard `lib/mailer.ts:19` | P0 | Keep; fuzz custom-section CSS scope escape + sibling exfiltration tests (jan p1 #7); ensure every API route uses shared validation (grep routes without zod/validation). |
| D13 | File upload security | integrated | Magic-byte sniff, SVG rejected, 5MB, quota 500/200MB, random keys, Blob or DB storage, sniffed MIME `lib/product-images.ts`, `lib/uploads.ts`; jan uploads spec largely wired | P0 | Add max dimensions/pixel count + EXIF strip on variant generation (B4); orphan delete on product/store delete; direct-to-Blob signed upload if >4.5MB needed. |
| D14 | Secrets/config fail-closed, no hardcoded owner | partial | AUTH_SECRET ≥32 enforced, OTP/SMTP fail-closed, owner DB role; jan security-fixes `assertProductionConfig` spec — verify startup/health wiring; build runs `prisma db push` (`package.json` build + `scripts/db-push.mjs`) vs jan p1 #8 migrations | P0 | Wire production config assert into health route + deploy check (names only, never values); replace db-push-on-build with reviewed migrations + backup-before-migrate; grep repo for owner email/secrets in CI. |
| D15 | Audit/activity log | integrated | `ActivityLog`+`AuditLog` models, `lib/activity.ts`, owner activity UI/API, logActivity auth/owner actions | P1 | Ensure sensitive actions all logged: login/OTP fail, staff/role change, export, payout/bank change, plan/billing, domain, theme publish; seller-visible store activity in Settings; retention policy. |
| D16 | Backups + tested restore (Woo daily off-site; Shopify platform) | missing | No backup/restore code/runbook found; export-all exists (`app/api/dashboard/[slug]/export-all`) | P0 | Provider automated Postgres backups (daily, PITR if available) + weekly encrypted export to separate storage; documented restore drill quarterly into staging; seller one-click store export (already export-all) scheduled email optional. Never claim backup until restore tested. |
| D17 | Malware/WAF/DDoS (Wordfence/Sucuri/Cloudflare; Shopify platform) | partial | Vercel platform + rate limits + CSP/sanitize; no WAF rules, malware scan, vulnerability scan in repo | P1 | Enable platform WAF/bot rules if available free; dependency audit (`npm audit`) + Dependabot-style update PRs in CI; upload AV scan only if non-image files ever allowed (currently images only). |
| D18 | Dependency / platform patching, staging | partial | Next 15.1/React 19/Prisma 6 pinned in package.json; no staging/update workflow evidenced | P1 | Monthly dependency update + staging deploy + smoke tests (login/checkout/upload) before prod; pin + lockfile already present. |
| D19 | PCI DSS: never touch card data, hosted/tokenized checkout, 3DS | partial | COD/bank-first, hosted providers listed `lib/checkout-payment.ts` (Safepay/PayFast/JazzCash/Easypaisa/Raast/Stripe), signed idempotent webhooks `app/api/webhooks/*`; no card fields found (good); no PCI attestation/SAQ docs, Stripe PK availability constraint known | P0 | Keep card data off Storvia entirely (hosted checkout/fields from provider only); document SAQ-A eligibility + script inventory on payment pages (PCI DSS 4.0 6.4.3/11.6.1) via CSP D2; require 3DS where provider supports; never add raw card form. |
| D20 | Fraud/risk signals (Shopify fraud analysis, Woo anti-fraud) | partial | `lib/fraud.ts` explainable scorer (repeat refusal/cancel, velocity 24h/7d, phone/email churn, duplicate total, high-value first order, COD-after-refusal, weak phone, disposable email) from same-store history; pill on orders list, reasons card on detail, seller email + ActivityLog at checkout, warning-only never auto-block; seller blocklist enforced (`Customer.status`) | P1 | Remaining fraud phases: CheckoutAttempt velocity/CAPTCHA, rules engine, provider signals, disputes/evidence (see fraud section). |
| D21 | Privacy: consent, data export/delete, retention (GDPR/CCPA-ish) | partial | Policies pages, unsubscribe, export-all, subscriber double opt-in per jan spec (verify), trial data kept 90d `lib/plan-state.ts`; cookie consent + customer data request/delete not evidenced | P1 | Cookie/pixel consent banner per store (pixels off until consent where required), customer export/delete request flow in Settings, retention jobs for OTP/logs/abandoned carts; privacy policy template updated. |
| D22 | Email security: SPF/DKIM/DMARC, unsubscribe, anti-spam | partial | Nodemailer SMTP, header sanitization, unsubscribe route, newsletter campaigns; DNS auth + double opt-in verify | P1 | Document/verify SPF/DKIM/DMARC for sending domain; double opt-in before campaigns, per-subscriber unsubscribe token, bounce/complaint handling; rate-limit subscribe (D9/D10). |
| D23 | Webhook security: signature, idempotency, replay | integrated | Billing/payment webhooks signed+idempotent+server price/total comments `app/api/webhooks/billing/[provider]/route.ts`, `payments/[provider]/route.ts`, WebhookEvent model | P0 | Add replay window + event-id dedupe tests per provider; alert owner on repeated signature failures (B17). |
| D24 | Domain/DNS security: verification, takeover prevention | integrated | Verified domains only resolve, 5min cache, slug regex `middleware.ts`; domain settings UI `components/domain-settings.tsx` | P1 | Periodic re-verify TXT/CNAME, alert + unpublish on loss; prevent slug/domain reuse cooldown after deletion. |
| D25 | Admin/owner separation + bootstrap | integrated | Separate `/owner-login`, owner DB role, bootstrap token verify `lib/owner-role.ts`/`lib/auth.ts` re-export, middleware owner redirect | P0 | Require D4 2FA for owner; owner actions audit D15; no owner signup (keep). |
| D26 | Security disclosure / trust page | missing | No security.txt / trust page found | P2 | Add `/.well-known/security.txt` (contact, expiry) + `/security` page (TLS, PCI hosted, backups once D16 real, 2FA once D4 real — only claim shipped items). |
| D27 | SOC2/ISO/compliance claims | missing | No evidence; Shopify SOC2/PCI L1 not claimable by Storvia | P3 | Do not claim certifications. Minimal: internal controls checklist from D-rows; revisit only with enterprise demand + budget. |
| D28 | Spam/content abuse: reviews, subscribe, support | partial | Reviews/subscribe/support rate limits + honeypot; no moderation queue/spam scoring evidenced | P1 | Review moderation default-on option, link/velocity spam rules, support ticket rate limit per jan LIMITS; seller blocklist D20 shared. |

## Jan spec-only / verify-wired list (do not announce as shipped)

- `homepage-performance.md` (batch 12): largely wired for home ISR/first-paint (`app/page.tsx`); bundle split per surface + Lighthouse proof still open → B9/B2.
- `rate-limit-shared.ts`: shared-store limiter spec; current per-IP layer is in-memory, OTP caps DB-backed → D9 partial.
- `security-fixes.ts` / `otp-hardening.ts`: OTP + fail-closed largely wired in `lib/auth.ts`; `assertProductionConfig` startup wiring + sellable-store gate on every shopper write to verify → D14/D8.
- `uploads-object-storage.md`: Blob/DB storage wired in `lib/uploads.ts`; direct signed upload, EXIF/dimensions, orphan sweep open → D13/B4.
- `p1-quick-fixes.md`: staff CSV PII, stores DTO leak, suspended-store writes, newsletter double opt-in, CSS scope escape, db-push-on-build — each needs a wired-or-not test before claiming → D7/D8/D21/D12/D14.

## Minimal implementation order (exact, free on all plans, 1-month free trial unchanged)

1. **P0 trust:** D4 TOTP+recovery (owner/admin first), D9 shared DB rate limits, D7 granular staff permissions + D8 cross-tenant tests, D16 backups + restore drill, D14 migrations/config assert, B17 error/uptime alerts.
2. **P0 conversion:** B3 Web Vitals beacon+report, B4 image variants+srcset, B6 dimensions, B9 CSS per-surface split, B5 LCP audit fixes.
3. **P0 accessibility:** C4 alt field, C5 contrast wiring in theme editor, C6/A7 form sweep, C20 axe script + keyboard/SR pass.
4. **P1 mobile:** A9 PWA icons/install, A10 service worker, A11 web push new-order, A16 mobile card tables, A8 gallery swipe.
5. **P1 security/privacy:** D6 sessions list, D10 Turnstile risk-based, D20 COD risk badge/blocklist, D21 consent + data requests, D22 email DNS/double opt-in verify, C13/C14 accessibility checker+statement, B11 storefront ISR, B8 bundle budget.
6. **P2/P3:** A13 native app (only if PWA insufficient), A15 POS, D27 certifications — explicitly deferred, not promised.

**Acceptance for every row:** shipped = code + test on phone (360px) + desktop + keyboard, seller/owner role check, and (performance rows) B3 p75 before/after. Spec, screenshot, or desktop-only check does not close a row.

## POS / B2B basics (implemented 2026-12-24, code — not yet live-verified)

Free on all plans (no plan gating added). Additive Prisma only: `Company`, `PriceList`, `PriceListItem`; `Order.channel` (`online`|`pos`), `Order.companyId?`, `Order.posRef? @unique` (POS idempotency), `Customer.companyId?`. Deploy applies via existing build `prisma generate` + `db push`.

| # | Feature (Shopify POS / B2B) | Status | Evidence | Remaining |
|---|---|---|---|---|
| POS1 | POS screen: search/SKU, product+variant tap-to-add, qty steppers, stock shown, out-of-stock disabled | integrated (code) | `app/dashboard/[storeSlug]/pos/page.tsx`, `components/pos-screen.tsx`; sidebar Sell → POS | Phone/desktop visual check; barcode-camera scan, receipt print/email, offline mode, register/shift + cash drawer, multi-location — not built |
| POS2 | POS create order: server-recomputed prices, conditional stock decrement (no oversell vs checkout), merged duplicate lines, sellable-store gate | integrated (code) | `app/api/dashboard/[slug]/pos/route.ts` POST; order `channel:'pos'`, `status:'delivered'`, number `POS-…`, items snapshot | Live order + stock test on deployed DB |
| POS3 | Tender: cash (+tendered/change, short-cash rejected), card, bank; manual % till discount; optional customer name/email/phone (upserts Customer) | integrated (code) | `lib/pos-b2b.ts` (`posTotals`,`cashChange`), POS route/screen; `paymentStatus:'paid'` | Card = recorded only (no terminal/reader integration); split tender, gift-card/discount-code at till — not built |
| POS4 | Staff can run till; double-tap/retry = one order | integrated (code) | `requireStore` any member for POS; `posRef=storeId:idempotencyKey` unique + dup return; `logActivity pos.sale` | Granular staff permissions still D7 |
| B2B1 | Company accounts: name/email/phone/tax ID, payment terms days, assigned price list; CRUD owner/admin only | integrated (code) | `app/dashboard/[storeSlug]/b2b/page.tsx`, `components/b2b-manager.tsx`, `app/api/dashboard/[slug]/b2b/route.ts`; sidebar Sell → B2B | Company contacts/locations, buyer login/catalog visibility, approval flow, credit limit — not built |
| B2B2 | Price lists: % off everything + fixed per-product prices (fixed wins), store-scoped validation, edit replaces items in tx | integrated (code) | `PriceList`/`PriceListItem`, `lib/pos-b2b.ts resolveUnitPrice` (shared till preview + API recompute) | Variant-level and quantity-break pricing, catalogs per market/currency — not built; storefront B2B pricing not applied (POS only) |
| B2B3 | Sell to company at POS with list prices; net terms invoice (`b2b_net`, paymentStatus pending, due date in note), unpaid net-terms list + total on B2B page | integrated (code) | POS company picker + `paymentMethodError`/`netTermsDueDate`; B2B page open-net-orders section; mark paid via Orders | Draft orders/quotes, partial payments, overdue reminders, statements — not built |
| B2B4 | Delete company/list keeps orders (SetNull FKs); cross-store refs rejected | integrated (code) | Schema FKs; B2B route `ownList`/`validItems` store checks | — |

**Verification owed before claiming live:** `prisma validate/generate` + `tsc`/build (local `npx prisma` engine fetch hit ECONNRESET 2026-12-24; use local `node_modules/.bin/prisma`), deploy (db push adds tables), then on live: create price list + company, POS cash sale (stock decrements, order in Orders), net-terms sale (pending + due date), staff-role till access, 360px check.

## Homepage performance / honesty round (24 Dec 2026, this agent)

Already wired before this round (verified in code, not re-claimed as new):
home ISR `revalidate=3600` + first-paint-visible overrides (`app/page.tsx`),
honest pricing (Growth Rs 1,499 / Pro Rs 3,499 on cards, everything
included, free 1 month then request-in-Support, no fake checkout —
`components/pricing-glass.tsx`), no store showcase on homepage, hero
"Demo data" tags, blog/faq ISR 3600.

Shipped this round:
- **LCP/logo:** `public/logo.webp` is 1420x1420 / 102 KB but displays at
  30-52px everywhere. Added `public/logo-96.webp` (1.8 KB) +
  `public/logo-192.webp` (4.3 KB); all small display sites swapped
  (home nav + hero dash, `components/ui.tsx` Logo, footer, owner/seller
  sidebars, loading, owner-login). Full-size kept for manifest/OG/favicon.
  Nav logo gets `fetchPriority="high"` + dimensions.
- **CLS:** intrinsic `width`/`height` + `decoding="async"` on every
  homepage image (hero order thumbs, theme preview/grid, gallery, cards,
  why/newsletter) and theme showcase images in `home-client.tsx`.
- **Bundle:** `PricingGlass` had `'use client'` with zero hooks — now a
  server component, out of the JS bundle. `NewsletterForm` extracted from
  14.8 KB `components/forms.tsx` (auth/validation/router) into
  `components/newsletter-form.tsx` (re-exported from forms for compat);
  homepage loads it and `FaqSection` via `next/dynamic` (SSR HTML kept,
  JS code-split below the fold).
- **Showcase honesty:** `components/featured-stores.tsx` (still NOT on
  homepage) now only qualifies stores with >=3 active products AND a
  seller-written description (>=20 chars), renders nothing unless >=3
  such stores exist, copy changed from "Real stores, live right now" to
  "Stores selling on Storvia" — test stores can never pass as proof if
  re-added.
- **Static:** `/docs` and `/terms` pinned `force-static` (were static by
  default; pin prevents silent dynamic regression).

Still open (not claimed): Lighthouse/Web-Vitals p75 proof on a real phone,
per-surface CSS split (layout ships 12 global CSS files to every page),
srcset/image variants for `home-*.webp` gallery images, bundle budget CI.
Verify: transpile syntax check passed on all touched files; full
`tsc --noEmit` timed out under parallel-agent load — rerun before deploy.

---

## Apps / API / webhooks / pixels round (2026-12-24)

Shipped in code (needs `prisma db push` on deploy — build already runs it;
not yet live-verified against production DB):

| Area | Status | Evidence |
|---|---|---|
| Developer API keys | done | `ApiKey` model (sha256 hash only, shown once, prefix, scopes `read:products/orders/customers`, `write:orders/products`, expiry, revoke, last-used); Settings → Developer UI; owner/admin only; 20/store cap |
| Public REST API v1 | done | `GET /api/v1/:slug/products\|orders\|customers[/:id]`, `PATCH orders/:id {status}`, `PATCH products/:id {price,stock,status}`; key bound to one store (slug mismatch = 403), scope-checked, 600/hr/key; API cancel/reactivate refused (dashboard restores stock/money transactionally) |
| Outbound webhooks, signed | done | `WebhookSubscription`+`WebhookDelivery`; events `order.created/updated/refunded`, `product.created/updated/deleted`, `customer.created`, `webhook.test`; `X-Storvia-Signature: t=…,v1=HMAC-SHA256(secret,"t.body")`; delivery log, 6 attempts exponential backoff, auto-disable after 25 failures, test-send, enable/disable/delete in Settings → Developer |
| Webhook SSRF guard | done | https-only, private/loopback/link-local IPs + `.local/.internal` blocked at save, DNS re-resolution private-IP check at delivery, no redirects, 6s timeout |
| Webhook retry cron | partial | `/api/cron/webhooks` (CRON_SECRET, fail-closed) + daily Vercel cron (Hobby-safe); sub-daily retries need external pinger or Pro cron — first attempt is immediate, retries may wait for daily cron |
| Pixels (Meta/TikTok/GA4/GTM) | done (verified) | Validated IDs only (`lib/pixel-ids.ts`), public-settings allowlist (CAPI token never to storefront), PageView+SPA, ViewContent, AddToCart, InitiateCheckout, Purchase/CompletePayment deduped per order |
| Meta CAPI Purchase | done | Server event at checkout with `eventId=purchase-<number>` matching browser `eventID` (Meta dedupes); hashed email/phone. TikTok/GA server events: not done (no token field) |
| App install effects | verified all 10 | reviews (section+API 403 when off), wishlist (buttons/nav/page 404), loyalty (badge+points at checkout), abandoned (capture+recovery, API skip), freeshipping (header/cart/checkout bar + misconfig warning), recently (row+API gate), countdown (banner+settings gate), whatsapp (button+settings gate), backinstock (form+403), quickbuy (sticky bar). Install/uninstall owner/admin, owner-disabled apps blocked (`isAppEnabled`) |

Still open: GraphQL API, OAuth app marketplace/third-party app install,
webhook secret rotation UI (delete+recreate today), per-key IP allowlist,
TikTok Events API / GA4 Measurement Protocol server events, sub-daily
webhook retry schedule on Hobby. Docs: `/docs/api` updated.
Verify: pure-logic test (HMAC, SSRF matrix, key hash/scopes) passed;
`tsc --noEmit` clean for touched files (pre-existing errors in
`app/s/[storeSlug]/search/page.tsx`, `components/store-analytics.tsx` from
parallel work); `prisma validate/generate` blocked by engine-download
network reset in this VM — rerun on deploy.

## Notifications/email implementation (Dec 24, this round)
- Templates editor verified + fixed: test send now uses the store's connected
  mail (was platform-only), is logged, and returns an honest 502 instead of a
  500 when sending fails; accent default aligned to lime (#4d7c0f); templates
  with no automatic trigger (welcome, order_placed, trial_reminder, billing,
  otp) now say so in their description instead of implying they send.
  Newly wired to editable templates: order_refund (refund route),
  staff_invite, back_in_stock. Already wired: order_confirmation/shipped/
  delivered/cancelled, newsletter_welcome/alert, abandoned recovery.
- Send log: `EmailLog` now surfaced in Settings → Notifications (counts +
  status filter, last 100): sent/failed/dev/skipped/suppressed. Template
  sends log skipped (disabled) and suppressed too; campaign, test, seller
  new-order alert and abandoned sends log per recipient.
- Suppression: new `EmailSuppression` model (unsubscribe|bounce|complaint|
  manual), enforced in `sendStoreTemplate`, store campaigns and abandoned
  recovery. Marketing blocked by all reasons; transactional blocked only by
  bounce/complaint. Unsubscribe page adds a row; re-subscribe clears only
  unsubscribe rows. Dashboard add/remove in Settings → Notifications.
  Still open: bounce/complaint webhook ingestion (rows are manual today).
- SMS/WhatsApp honest settings: preferences saved in Settings →
  Notifications with explicit "not connected — needs your own provider
  account, saving sends nothing" copy. No fake automation. Working today:
  WhatsApp chat button + one-tap wa.me order update/COD links.
- Courier booking basics: new `CourierBooking` model + order-page card
  (TCS/Leopards/PostEx/Trax/M&P/CallCourier/self/other), manual booking
  record with tracking/AWB, fee, COD amount, status lifecycle
  (booked→…→delivered/returned), optional mark-shipped + shipped email with
  real tracking_info, WhatsApp update link; delivered mirrors to order.
  Honest limit: no courier API booking/labels/status-sync yet — seller books
  in their own courier account. Schema ships via build `prisma db push`.

## 07 implementation update — discounts/gift-cards depth (24 Dec 2026)

Shipped in code (free on all plans; schema additive via build `prisma db push`;
local `prisma generate` blocked by engine-download ECONNRESET, so live/phone
verification still owed — do not announce live until a real order checks out):

- **Engine** `lib/discounts.ts`: `evaluateDiscountV2` + `resolveDiscounts` —
  kinds order/products/BXGY(BOGO)/shipping × method code/automatic; scoped
  product/collection, per-item fixed, exclude-sale/exclude-products, minQty,
  maxOrder, maxDiscount cap, startsAt, eligible emails (incl. `*@domain`),
  first-order-only, countries. BXGY same-pool sets consume buy+get units,
  different-pool per buy set, cheapest get-items, get %/fixed.
- **Combine rules**: per-discount `combine{product,order,shipping}`; pair stacks
  only if both opt in to each other's class; max 1 shipping discount; otherwise
  best saving wins, dropped codes reported. Product/BXGY first, order % on
  remaining subtotal, shipping last (no double-discount).
- **Per-customer limits**: `perCustomerLimit` + `DiscountRedemption` rows;
  counted by email OR phone in preview + checkout, rechecked inside checkout
  tx under a Postgres advisory lock; cancel deletes redemption (use returned),
  reactivate recreates it.
- **Free shipping discount**: kind=shipping, %/fixed off quoted fee (100% =
  free), combines per rules, not consumed when shipping already free.
- **Multi-code**: checkout/preview accept `discountCodes[]` (≤5) + legacy
  singular; invalid entered code = 400, valid-but-outcombined proceeds with
  better saving + `droppedDiscounts` in response.
- **Money split (Phase 0 P0)**: `Order.promoDiscount/shippingDiscount/
  giftCardAmount` + `OrderDiscount` rows; legacy `discount = promo + gift`
  (shipping discount excluded, `Order.shipping` is net). Analytics/sales
  report/discounts dashboard sum promo+shipping, gift redeemed separate.
  Cancel restores discount uses AND gift balance independently (else-if bug
  fixed), incl. legacy fallback.
- **Gift balance**: multi-card checkout/preview (`giftCardCodes[]` ≤10),
  `OrderGiftCard{amount,baseAmount}`, `GiftCardLedger`
  (issue/redeem/adjust/cancel_restore/reactivate) with balanceAfter chain,
  dashboard balance adjust incl. zero + history table, masked code in list,
  recipient name/email/message fields, customer balance page
  `/s/[slug]/gift-card`. Remaining balance returned per card at checkout.
- **Dashboard**: discounts form gains method/kind/BXGY buy-get/scope IDs/
  combine/per-customer/eligibility (+ product/collection ID reference);
  automatic discounts need title, code=null. Storefront checkout probes
  automatics, shows each applied discount, net shipping after shipping
  discount, comma-separated multi code/gift entry.
- **Tests**: `node scripts/check-discounts.mjs` — 13 assertions PASS
  (scoped/per-item/BOGO/BXGY-diff/free-shipping/per-customer/combine/
  no-combine-best/ship+order/multi-gift/ledger/form encoding); fuller 21-case
  run during development also PASS. Targeted tsc clean except CSS-module
  types (next-env); full tsc + prisma generate not completable on this VM.
- Still missing from §07: sellable gift-card product/denominations + delivery
  email (D2/D5), bundles (E*), bulk codes/shareable QR (share link exists via
  `?discount=`), quantity-break tiers, refund-to-gift-card.

## Cart/checkout exact-total / notes / gift / tip / idempotency / stale round (24 Dec 2026, retry)
- **Idempotency (08 A4 done):** checkout client sends `idempotencyKey` (uuid bound to cart+email+method+total+extras signature; stable across retries of the same payload, fresh when it changes). `Order.checkoutKey` + `@@unique([storeId,checkoutKey])`; replay returns the original order (`duplicate/idempotentReplay`) before rate-limit/sellable checks, unique-race (P2002) also replays. The 120s heuristic duplicate guard now applies only to keyless clients, so a genuine repeat order with a new key is never swallowed. Known limit: Stripe replay returns the order without a fresh `redirectUrl` (session URL is not stored) — pay-now retry is still D5.
- **Tip (08 A17 done):** Settings → Checkout: enable, label, up to 5 preset % (default 5/10/15), custom amount toggle. Preset = % of discounted merchandise subtotal in market minor units (`tipMinorFor`, `lib/checkout-settings.ts`); custom capped at that subtotal. Stored `Order.tip/tipMinor`, shown in checkout summary, confirmation, order detail.
- **Gift:** gift message + gift wrap (fee in base currency, 0 = free) settings, checkout UI, `Order.giftMessage/giftWrap/giftWrapFee`; wrap fee joins the exact total before gift cards so a gift card can pay it. Gift-card redemption itself was already integrated (A7).
- **Notes:** cart-page note (`showCartNote` setting, localStorage per store) carried into checkout, merged into `Order.note` deduped (`Cart note: …` when different from the checkout note); cleared on order/clear-cart.
- **Exact total:** `Order.codFee` column (no longer buried as `[COD fee: …]` in the note); server asserts minor-unit invariant subtotal−discount+shipping+taxAdded+codFee+tip+giftWrap−gift = total before creating the order; `paidMinor/giftCardMinor` now use exact gift minor sum. `orderTotalsMismatch` includes codFee/tip/giftWrapFee and parses the legacy note fee, ending false mismatch warnings on COD-fee orders.
- **Stale:** checkout revalidates price/stock/availability against `/api/s/[slug]/cart` again at submit (not only on entry/cross-tab sync) and aborts with a review-the-new-total message if anything changed; server rejects tip/gift/cart-note extras if the seller disabled them after the page loaded (stale settings), with a refresh message. Defaults keep existing stores unchanged (tip/gift off, cart note on).
- Verified: prisma generate OK (local engines), 17-assertion unit run over settings/tip/total helpers pass; full `tsc` clean for touched files (1 pre-existing in-progress error in `app/dashboard/[storeSlug]/layout.tsx` from a concurrent round). Not live/phone-verified; DB needs `prisma db push` on deploy (build script already does it).

## Implementation log — staff roles / invite expiry / settings merge+search / audit (Dec 24, §16 Phase 0+2+3, §17 F14)
- **Hierarchy owner > admin > staff** (`lib/staff-roles.ts`, server-enforced): admin now really can invite/edit/suspend/remove plain staff (was UI-claimed, API owner-only 403); admin can never invite/promote/demote/remove an admin, nobody edits/removes themselves, owner-email invite blocked, last-admin demote/suspend blocked for admin actors (owner exempt — owner always exists). Staff page role options match actor.
- **P0 gates:** back-in-stock GET/POST + analytics-funnel JSON now owner/admin (were any-member: requester emails, funnel); staff product-create rejects price/compareAt/stock/variants (draft shell only, matching PATCH); sidebar hides all owner/admin pages from plain staff (was 3 items).
- **Invite expiry/lifecycle:** `Staff.invitedById/inviteExpiresAt/lastActiveAt/suspendedAt` (+index); invite/re-invite resets `status='invited'` with +7d expiry and resends; `requireStore` rejects + marks expired invites, suspended blocked, `lastActiveAt` throttled 1h, unknown roles normalize to staff; PATCH staff `status` invited(resend)/active/suspended; staff page shows expiry/last-active + suspended/expired counts. Legacy invited rows without expiry grandfathered.
- **Audit:** `ActivityLog.storeId/resource/resourceId` (+index), `logActivity(...,scope)`; new seller log `GET /api/dashboard/[slug]/activity` + Settings → Activity page (owner/admin whole store, staff own-only, search, CSV export; legacy rows matched by `<slug> ` detail prefix); missing emitters added: discounts/giftcards.create, customers/products update (price/stock old→new), staff role/status old→new, back-in-stock send; settings/markets/checkout/section/export emitters store-scoped.
- **Settings merge/search:** `mergeSettingsBlob` is now a deep merge (nested `checkout:{tip}` no longer wipes sibling keys; arrays/null replace, undefined skipped, proto keys dropped at depth); settings search is token-AND any-order (`lib/settings-search.ts`) in Settings nav + General form sections; nav gains Redirects + Activity.
- Verified: 26-assertion unit run (hierarchy matrix, expiry, deep merge incl. proto-pollution, search) pass; full `tsc` shows no errors in touched files (concurrent-round errors elsewhere: digital-files/inventory-locations/account/storefront). `prisma generate` locally blocked by engine-download ECONNRESET — schema change needs generate + `db push` on deploy (build script does both). Not live/phone-verified. Not done from §16: custom/predefined job roles, ownership transfer, collaborator/API tokens, TOTP/passkeys (Phases 1/4/5).

## Implementation — digital / bundles / subscriptions / preorders / memberships basics (Dec 24)
- **Model:** `Product.kind` physical|digital|bundle|membership + `memberOnly`, `membershipPlanId`, `digitalDelivery`, `preorderReleaseAt`, `preorderDepositPercent`; new `DigitalAsset`, `BundleItem`, `SellingPlan`, `CustomerSubscription`, `SubscriptionRenewal`, `MembershipPlan`, `Membership`, `PreorderReservation`; `DownloadGrant` merged with the account-downloads grant (one table: account grants `assetId=''`, token grants carry `tokenHash/downloadsLeft/expiresAt/revokedAt`, `@@unique([orderItemId,assetId])`). `DigitalFile` (account library) also delivers via token grant; setting it marks the product digital.
- **Checkout/cart/storefront:** digital/membership no shipping/no stock/no address; bundle stock = scarcest component, components decremented in the checkout tx (restocked on cancel); preorder bypasses stock, deposit % charged now + balance recorded; selling-plan radio on product page (server-priced, trial cycle 0); member-only gate + member % discount; cart revalidation preserves plan/deposit pricing.
- **Delivery/activation:** grants emailed only when paid (webhook), seller confirms/delivers (COD/bank), `immediate`, or free — never unpaid COD. Token download = atomic claim, limit/expiry/revoke, uniform 404. Cancel revokes grants/subscriptions/memberships/preorders.
- **Subscriptions:** manual renewal only (honest label everywhere; no auto-charge claim) — cron `/api/cron/subscriptions` (daily, CRON_SECRET fail-closed) + dashboard "Run renewals now"; idempotent cycle claim, catch-up = one order, stock-out retries next day, min/max cycles, trial, pause/resume/skip/cancel via emailed manage token (`/s/<slug>/subscriptions`) and dashboard.
- **Memberships/preorders:** plan + membership product purchase starts/extends membership, member discount at checkout, expiry sweep; preorder release sweep emails balance due.
- **Seller UI:** Dashboard → Digital & subscriptions (owner/admin; hidden from staff) — type, files, bundle contents, plans, subscribers, membership plans/members, preorders, grant revoke, run renewals.
- **Verified:** `scripts/check-product-types.mjs` 18 PASS (month-end clamp, plan price, bundle availability, deposit split). Full `tsc` clean in touched files (one concurrent syntax error in `lib/loyalty.ts`, not this area). `prisma generate`/`db push` need deploy network (build script does both). Not live/phone-verified.
- **Not done:** private file upload storage (https link assets only), auto-charge/tokenised renewals, licence keys, per-variant asset UI (model supports), account-page downloads for token grants (account library covers DigitalFile), subscription analytics/CSV, build-a-box, membership content gating.

## Implementation — owner billing provider connect / trial pause enforcement+backfill / invoices / pending queue (Dec 24)
- **Already present (verified, not rebuilt):** provider-agnostic core (`lib/billing.ts`: server price map Rs 1,499/3,499 minor units, session-bound signed webhooks, idempotent WebhookEvent, amount check), adapters Safepay/PayFast/Stripe hosted + bank manual (`lib/billing-server.ts`, encrypted owner keys in PlatformSetting, env fallback), plan state machine (`lib/plan-state.ts`: 30d free, 7d grace, pause read-only+export, 90d data, pending protection 7d), owner pending queue + verify/reject, seller billing page, trial cron + reminders.
- **Pause enforcement completed:** `assertStoreWritable` (402) added to every mutating dashboard route that lacked it — abandoned-cart, back-in-stock, checkout-settings, countdown, email-connection, email-templates, header-footer, inventory (bulk/locations/transfers/main), loyalty, markets, meta-pixel, notifications, payments, settings-section, shipping-zones, store-settings, theme-import, theme-update, upload, whatsapp. Deliberately still open while paused: billing (pay to restore), orders/refunds/returns fulfilment, exports/reads, delete-own-store. Storefront pause + checkout sellable gate already existed.
- **Backfill:** `scripts/backfill-trial.mjs` now idempotent (paid legacy first +30d active, legacy trialing from launch, paymentPendingSince + pausedAt stamps) and wired into `scripts/db-push.mjs` after schema push on every deploy (non-fatal; cron backstop). Cron fixed: paid-plan legacy rows no longer downgraded to trialing; pending stamp added.
- **Pending queue:** duplicate manual claim (same reference) = one row; verifying/hosted-verified supersedes other pending claims in the same tx (stale claim can never extend a second month); manual verify updates the pending row itself (reference kept on verified payment); seller Billing shows pending-confirming banner; owner queue shows live-while-pending-until date; reject emails seller; owner Payments history table (incl. superseded/rejected/refunded) now rendered.
- **Invoices:** printable invoice pages seller (`/dashboard/<slug>/settings/billing/invoice/<id>`, store-scoped) + owner (`/owner/billing/invoice/<id>`), linked from both invoice lists; receipt email on first invoice creation only (webhook replay/re-verify never re-sends), best-effort after tx.
- **Provider connect:** mode is a Test/Live select (was blind password field), bank instructions textarea, format validation (Stripe sk_/rk_/whsec_, bank instructions ≥10 chars), Test button — Stripe real read-only balance ping, Safepay/PayFast honest "proven by first signed webhook" (no fake verified), rate-limit 20/hr on owner billing actions, audit on test.
- **Refunds:** Stripe `charge.refunded` parsed (cumulative `amount_refunded` → delta in core, replay = no-op, cap vs original), `Payment.providerAltRef` (payment_intent, additive + index) for refund matching, `recordRefund` sets refundedMinor + refunded/partially_refunded; plan not auto-paused (owner decides). Safepay/PayFast refund webhooks still not parsed (format unverified).
- Verified: tsc clean in touched files (concurrent-round errors elsewhere incl. `lib/loyalty.ts`); node assertion run over plan-state + cumulative-refund core pass; scripts `node --check` pass. `prisma generate`/`validate` blocked locally by engine-download ECONNRESET — deploy build runs generate + db push + backfill. Not live/phone-verified; real provider keys + signed webhook + real-mail OTP still unproven. Growth-vs-Pro difference remains owner's pending decision (both everything-included; Pro copy = scale/priority support only).

## Implementation — reviews / loyalty / wishlist / recently-viewed / back-in-stock depth (Dec 24)
- **Reviews:** per-product on/off (A26, editor checkbox + API/page gate); helpful votes (`Review.helpfulCount`, atomic, IP+review 1/day, localStorage once); merchant public reply (`reply/replyAt`, Content editor, shown under review); search + verified-only filter + most-helpful sort; spam heuristics (links/phone/repeat) hold even verified reviews for moderation; honest "awaiting moderation" message; review incentive points (A22, merchant-set `loyalty.reviewPoints`, verified+approved only, once per review via ledger, disclosed on the form).
- **Loyalty:** redemption finally wired into checkout (was quote-only): `loyaltyPoints` tender capped by config, spent atomically in the order tx, exact-total invariant updated, earn uses merchant config (was hardcoded /100) on merchandise paid; `LoyaltyLedger` (earn/redeem/adjust/review/cancel-restore/clawback) + `Order.loyaltyPointsRedeemed/Discount/Earned`; cancel restores redeemed + claws back earned (floored, idempotent), un-cancel re-applies in-tx; checkout widget (balance by email, tier progress, stale-quote invalidation); merchant panel on Customers (liability, tiers, rules incl. review points, adjust, ledger); signed-in-only history in balance API.
- **Wishlist:** bounded resolver endpoint (page no longer ships whole catalog); variant-pinned items + variant picker on move-to-cart; sort (saved/drops/price/name); share link (`?share=id~variant`) with import-merge; validated/deduped/capped storage (`lib/wishlist.ts`); ratings on saved cards. Account-synced wishlist (concurrent round) preserved.
- **Recently viewed:** resolver returns ratings and only listed+live products (hidden/unlisted/scheduled no longer resurface); per-item remove from history.
- **Back in stock:** rewritten from raw SQLite SQL (`?`/DATETIME — could never run on live Postgres) to Prisma; per-variant alerts (`StockAlert.variantId/variantTitle`, unique per product+variant+email) with variant picker shown when any variant is sold out, variant alerts fire only when that variant returns; shopper unsubscribe; merchant demand panel on Inventory (waiting per product/variant, notify-now, remove; owner/admin + pause gates).
- Verified: prisma validate (dummy PG URL) + generate OK with local engines; pure-helper unit run (wishlist/recently) pass; full `tsc --noEmit` clean. DB needs `prisma db push` on deploy (build script does it). Not live/phone-verified; real-mail back-in-stock/review-incentive delivery unproven.
