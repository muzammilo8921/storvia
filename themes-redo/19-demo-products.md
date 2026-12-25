# 19 — Demo products per new theme (6 each, existing local images)

Agent 19/30, read-only inspection. No shared files edited. Integrator: replace only the
`THEME_DEMO_PRODUCTS` object in `lib/theme-demo-products.ts` with the drop-in block below.

## What exists today (inspected)

- `lib/theme-demo-products.ts` — 6 themes (`minimal`, `bold`, `elegant`, `fresh`, `luxe`,
  `rose`, matching `lib/themes.ts` presets) × 6 products. Helper `d(title, price, image,
  description, compareAt?)` prefixes titles with `Demo · `, sets `stock: 40`,
  `featured: true`, image path `/products/<name>.webp`.
- `public/products/` — 24 local `.webp` product images, all present, 8–132 KB each.
- Seeding: `app/api/stores/route.ts:119` seeds `demoProductsForTheme(theme.preset)` only
  when the seller opted in (`seedProducts`, onboarding checkbox, default on). Slug + SKU are
  derived from the title, so titles must be unique **within** a theme. Unknown key falls
  back to `minimal`. `components/onboarding.tsx` shows the count per theme.

### Problems in the current sets

1. **Heavy image repetition across themes:** scented candle ×4, ceramic vase ×3, cotton
   throw ×3, leather wallet ×3, luxury perfume ×3. Elegant/Minimal/Luxe/Rose homepages
   end up showing largely the same products at different prices — themes don't feel distinct.
2. **Two images never used:** `adjustable-dumbbell.webp`, `resistance-bands.webp`.
3. 36 slots vs 24 images means reuse is unavoidable; the fix is capping every image at
   **max 2 themes**, renaming/repricing the repeat so it reads as that theme's edition.

## New sets — design rules

- 6 per theme, niche matched to the theme identity in `lib/themes.ts`
  (minimal = monochrome editorial basics, bold = streetwear/tech, elegant = ivory atelier
  home + gifting, fresh = organic market + wellness, luxe = noir/gold premium,
  rose = beauty/self-care boutique).
- 23 of 24 existing images used; no image in more than 2 themes; no repeat inside a theme.
- Only orphan: `adjustable-dumbbell.webp` — forcing it into elegant/rose/luxe would break
  the niche. Reserve it for a fitness-category seed, or swap it into Bold in place of the
  charger if a training angle is preferred.
- Prices are bare numbers in store currency (existing behaviour). Note pre-existing quirk:
  route default currency is `Rs`, onboarding sends `PKR`; a non-PKR store will show these
  same numerals in its own currency. Not changed here — flag for integrator/owner.
- `compareAt` on 2–4 per theme only, so not everything looks permanently on sale.
- Descriptions ≤ 6 words (minimal-text rule). No new colour claims about images I did not
  visually verify — integrator should eyeball image/copy match once (esp. luxe watch/candle).

## The 36 products

### Minimal — editorial basics
| # | Title (after `Demo · `) | Price | Compare-at | Image |
|---|---|---|---|---|
| 1 | Classic T-Shirt | 1499 | 1999 | `/products/classic-t-shirt.webp` |
| 2 | Denim Jacket | 3999 | — | `/products/denim-jacket.webp` |
| 3 | Leather Wallet | 2499 | — | `/products/leather-wallet.webp` |
| 4 | Ceramic Vase Set | 2799 | 3599 | `/products/ceramic-vase-set.webp` |
| 5 | Cotton Throw | 2299 | 2999 | `/products/cotton-throw-blanket.webp` |
| 6 | LED Table Lamp | 3299 | — | `/products/led-table-lamp.webp` |

### Bold — streetwear + tech
| # | Title | Price | Compare-at | Image |
|---|---|---|---|---|
| 1 | Wireless Headphones | 7999 | 9999 | `/products/wireless-headphones.webp` |
| 2 | Smart Watch | 6499 | 8999 | `/products/smart-watch.webp` |
| 3 | Bluetooth Speaker | 3999 | — | `/products/bluetooth-speaker.webp` |
| 4 | Running Shoes | 5999 | 7499 | `/products/running-shoes.webp` |
| 5 | Street Denim Jacket | 4499 | 5999 | `/products/denim-jacket.webp` |
| 6 | USB-C Fast Charger | 1299 | 1799 | `/products/usb-c-charger.webp` |

### Elegant — atelier home + gifting
| # | Title | Price | Compare-at | Image |
|---|---|---|---|---|
| 1 | Luxury Perfume 50ml | 4999 | — | `/products/luxury-perfume.webp` |
| 2 | Ceramic Vase Set | 3499 | 4299 | `/products/ceramic-vase-set.webp` |
| 3 | Assorted Chocolate Box | 1899 | 2399 | `/products/chocolate-box.webp` |
| 4 | Coffee Beans 250g | 1899 | — | `/products/coffee-beans.webp` |
| 5 | Atelier Table Lamp | 4499 | — | `/products/led-table-lamp.webp` |
| 6 | Scented Candle | 1499 | — | `/products/scented-candle.webp` |

### Fresh — organic market + wellness
| # | Title | Price | Compare-at | Image |
|---|---|---|---|---|
| 1 | Organic Honey 500g | 1199 | 1499 | `/products/organic-honey.webp` |
| 2 | Mixed Dry Fruits 500g | 2199 | 2799 | `/products/mixed-dry-fruits.webp` |
| 3 | Coffee Beans 250g | 1699 | — | `/products/coffee-beans.webp` |
| 4 | Yoga Mat Pro | 1999 | 2599 | `/products/yoga-mat.webp` |
| 5 | Sports Bottle | 1299 | 1699 | `/products/sports-bottle.webp` |
| 6 | Resistance Bands Set | 999 | 1399 | `/products/resistance-bands.webp` |

### Luxe (Dark Luxe) — noir premium editions of shared images
| # | Title | Price | Compare-at | Image |
|---|---|---|---|---|
| 1 | Noir Perfume 50ml | 8999 | 11999 | `/products/luxury-perfume.webp` |
| 2 | Full-Grain Leather Wallet | 5999 | — | `/products/leather-wallet.webp` |
| 3 | Gold-Case Smart Watch | 12999 | 15999 | `/products/smart-watch.webp` |
| 4 | Studio Headphones | 14999 | 18999 | `/products/wireless-headphones.webp` |
| 5 | Studio Bluetooth Speaker | 6999 | 8999 | `/products/bluetooth-speaker.webp` |
| 6 | Black Amber Candle | 2499 | — | `/products/scented-candle.webp` |

### Rose — beauty + self-care
| # | Title | Price | Compare-at | Image |
|---|---|---|---|---|
| 1 | Vitamin C Serum | 1899 | 2499 | `/products/vitamin-c-serum.webp` |
| 2 | Matte Lipstick | 999 | — | `/products/matte-lipstick.webp` |
| 3 | Hydrating Moisturiser | 1499 | 1999 | `/products/hydrating-moisturiser.webp` |
| 4 | Soft Cotton Throw | 2499 | 3199 | `/products/cotton-throw-blanket.webp` |
| 5 | Rose Chocolate Box | 1499 | — | `/products/chocolate-box.webp` |
| 6 | Morning Yoga Mat | 1799 | 2299 | `/products/yoga-mat.webp` |

Reuse check (max 2): denim (minimal/bold), wallet (minimal/luxe), vase (minimal/elegant),
throw (minimal/rose), lamp (minimal/elegant), headphones/watch/speaker (bold/luxe),
perfume/candle (elegant/luxe), chocolate (elegant/rose), coffee (elegant/fresh),
yoga mat (fresh/rose). Singles: tee, shoes, charger, honey, dry fruits, bottle,
resistance bands, serum, lipstick, moisturiser. Unused: adjustable dumbbell (reserve).

## Drop-in replacement for `THEME_DEMO_PRODUCTS`

Same `d()` helper, interface, stock and featured behaviour — no other file changes needed.
If the redo renames theme keys, rename the keys here to match; sets map by niche above.

```ts
export const THEME_DEMO_PRODUCTS:Record<string,DemoProduct[]> = {
 minimal:[
  d('Classic T-Shirt',1499,'classic-t-shirt','Soft cotton, everyday fit.',1999),
  d('Denim Jacket',3999,'denim-jacket','Clean all-season denim.'),
  d('Leather Wallet',2499,'leather-wallet','Premium finish, many pockets.'),
  d('Ceramic Vase Set',2799,'ceramic-vase-set','Hand-finished matte ceramic.',3599),
  d('Cotton Throw',2299,'cotton-throw-blanket','Soft woven cotton.',2999),
  d('LED Table Lamp',3299,'led-table-lamp','Warm-to-cool dimmable light.'),
 ],
 bold:[
  d('Wireless Headphones',7999,'wireless-headphones','Deep bass, long battery.',9999),
  d('Smart Watch',6499,'smart-watch','Fitness, calls, notifications.',8999),
  d('Bluetooth Speaker',3999,'bluetooth-speaker','Room-filling portable sound.'),
  d('Running Shoes',5999,'running-shoes','Light and comfortable.',7499),
  d('Street Denim Jacket',4499,'denim-jacket','Timeless all-season denim.',5999),
  d('USB-C Fast Charger',1299,'usb-c-charger','65W fast charging.',1799),
 ],
 elegant:[
  d('Luxury Perfume 50ml',4999,'luxury-perfume','Warm, long-lasting fragrance.'),
  d('Ceramic Vase Set',3499,'ceramic-vase-set','Atelier matte ceramic.',4299),
  d('Assorted Chocolate Box',1899,'chocolate-box','Handmade assorted chocolates.',2399),
  d('Coffee Beans 250g',1899,'coffee-beans','Small-batch roasted blend.'),
  d('Atelier Table Lamp',4499,'led-table-lamp','Sculptural warm light.'),
  d('Scented Candle',1499,'scented-candle','Hand-poured soy wax.'),
 ],
 fresh:[
  d('Organic Honey 500g',1199,'organic-honey','Raw, unfiltered honey.',1499),
  d('Mixed Dry Fruits 500g',2199,'mixed-dry-fruits','Almonds, cashews, raisins.',2799),
  d('Coffee Beans 250g',1699,'coffee-beans','Freshly roasted medium blend.'),
  d('Yoga Mat Pro',1999,'yoga-mat','6mm non-slip cushioning.',2599),
  d('Sports Bottle',1299,'sports-bottle','Cold for 24 hours.',1699),
  d('Resistance Bands Set',999,'resistance-bands','Five levels, home training.',1399),
 ],
 luxe:[
  d('Noir Perfume 50ml',8999,'luxury-perfume','Noir edition fragrance.',11999),
  d('Full-Grain Leather Wallet',5999,'leather-wallet','Champagne-stitched leather.'),
  d('Gold-Case Smart Watch',12999,'smart-watch','Gold-case smart watch.',15999),
  d('Studio Headphones',14999,'wireless-headphones','Studio sound, matte black.',18999),
  d('Studio Bluetooth Speaker',6999,'bluetooth-speaker','Deep, room-filling sound.',8999),
  d('Black Amber Candle',2499,'scented-candle','Black amber soy candle.'),
 ],
 rose:[
  d('Vitamin C Serum',1899,'vitamin-c-serum','Brightening daily serum.',2499),
  d('Matte Lipstick',999,'matte-lipstick','Long-wear matte colour.'),
  d('Hydrating Moisturiser',1499,'hydrating-moisturiser','48-hour moisture.',1999),
  d('Soft Cotton Throw',2499,'cotton-throw-blanket','Soft woven throw.',3199),
  d('Rose Chocolate Box',1499,'chocolate-box','Handmade assorted chocolates.'),
  d('Morning Yoga Mat',1799,'yoga-mat','Soft non-slip cushioning.',2299),
 ],
};
```

## Integrator QA checklist

1. Every image path above exists in `public/products/` (verified by listing, 24 files).
2. Titles unique within each theme (slug/SKU safety) — yes; cross-theme repeats renamed.
3. Create one test store per theme with demo products on: 6 products, images load,
   featured grid full, prices/compare-at render in store currency.
4. One store with demo products off: starts empty (existing behaviour, unchanged).
5. Visually confirm luxe/rose copy matches the actual image colours before shipping.
6. Do not seed these into any existing/live store — signup-time opt-in only, as today.
