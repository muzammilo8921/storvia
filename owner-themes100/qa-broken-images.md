# QA — Broken images (owner + 6 full themes)

## Verified inventory (repo check)
- `public/themes/{minimal,bold,elegant,fresh,luxe,rose}.webp` — all 6 exist;
  `lib/themes.ts` + `lib/theme-images.ts` point at exactly these paths.
- `public/products/*.webp` — 24 files (classic-t-shirt, wireless-headphones,
  ceramic-vase-set, vitamin-c-serum, etc.); `lib/onboarding.ts` builds
  `/products/<name>.webp`, `components/full-theme-home.tsx` FALLBACK_CATS uses 4.
- `public/product-placeholder.webp` and `public/logo.webp` exist.
- No hardcoded external image URLs in app/components/lib (only seller-entered
  fields), so breakage risk = seller/DB URLs + missing local files, not hotlinks.

## Already safe — keep, don't regress
- `components/safe-image.tsx` (`SafeImage`): empty/failed src → placeholder,
  alt cleared + `aria-hidden` on fallback, no error loop.
- Used by: `product-card.tsx`, `hero-section.tsx` (fallback `/themes/minimal.webp`),
  `full-theme-home.tsx` hero/categories/collections/banner (fallback
  `/themes/<preset>.webp` → minimal, placeholder for collections).
- `product-gallery.tsx` + `product-image-field.tsx`: own `onError` → broken state.
- `wishlist.tsx`: placeholder when `i.image` empty (but not on load error — fix).

## Gaps: raw `<img>` with seller/DB src, no onError (broken icon + alt text)
Swap each for `SafeImage` (client comp; server pages just import it):
- `app/s/[storeSlug]/page.tsx:46,58,65` section image, logo strip
- `app/s/[storeSlug]/shop/page.tsx:62` collection banner (`styles.colBannerImg`)
- `app/s/[storeSlug]/blog/page.tsx:33`, `blog/[postSlug]/page.tsx:39,63`
- `components/categories-section.tsx:68`, `featured-collection.tsx:26`
- `components/store-chrome.tsx:36` header logo → fallback must hide img so
  text logo (`header.logoText||storeName`) shows, not placeholder box
- `components/cart-drawer.tsx:185`, `store-search.tsx:87`,
  `sticky-buy-bar.tsx:95`, `storefront-apps.tsx:23,39`, `wishlist.tsx:39`
- Theme previews (local paths, low risk, still swap): `onboarding.tsx:162`,
  `theme-editor.tsx:50,82`, `shopify-theme-editor.tsx:443,543,590,671,715,1048`
- Static local imgs (`/logo.webp` in `ui.tsx`, `owner-sidebar.tsx`,
  `owner-login-form.tsx:51`, `app/page.tsx` home-*.webp): acceptable raw,
  but owner-login logo must never show broken icon — use SafeImage there.

## Harden SafeImage (two real bugs)
1. `failed` never resets: if `src` prop changes after a failure (theme switch
   minimal→rose, product edit), fallback sticks forever.
2. If fallback itself 404s, broken icon returns. Hide instead.
```tsx
'use client';
import {useEffect,useState} from 'react';
export function SafeImage({src,fallback='/product-placeholder.webp',alt='',...rest}:
 {src?:string|null;fallback?:string;alt?:string}&React.ImgHTMLAttributes<HTMLImageElement>){
 const clean=src?.trim()||null;
 const [stage,setStage]=useState(0); // 0 src, 1 fallback, 2 hide
 useEffect(()=>setStage(0),[clean,fallback]);
 if(stage===2) return null; // parent keeps gradient/aspect box, no hole
 const useFb=!clean||stage===1;
 return <img {...rest} src={useFb?fallback:clean} alt={useFb?'':alt}
  aria-hidden={useFb||undefined} onError={()=>setStage(s=>s+1)}/>;
}
```
Callers: wrap hero/banner/category imgs in a div with `aspect-ratio` +
theme gradient background, so stage-2 hide still looks designed (all 6 themes:
header, hero, categories, featured, banner, testimonials avatars if any).

## CSS background images can't onError — avoid for theme/DB imagery
- Existing: `app/home.css` url(/home-10/12/14.webp) — local, verify in audit below.
- New theme sections: never `background-image:url(<seller or preset>)`;
  use `<SafeImage class=bg>` + gradient behind (pattern in `hero-section.tsx`).
  Marquee/parallax layers likewise `<img>`, not CSS url, so fallback applies.

## Input-side prevention (seller fields)
- On save (product/collection/section/logo APIs): trim; accept only
  `https://…` or leading `/`; reject `http://` (mixed content = blocked =
  broken), `data:` over size cap, whitespace-only → store `null`.
- `product-image-field.tsx` already previews + flags broken: block save
  while `broken` is true, same check in collections/header-footer editors.

## QA pass (manual, per theme × mobile 360px + desktop)
Seed one store per preset with: product image = `https://invalid.example/x.jpg`,
empty image, whitespace image, deleted `/products/gone.webp`, heroImage 404,
logoImage 404, collection image 404. Then check no broken icon/alt text/layout
shift on: `/s/<slug>` (hero/categories/featured/banner), `/s/<slug>/shop`,
product page + gallery + sticky bar, cart drawer, search dropdown, wishlist,
blog list/post, theme-editor + onboarding previews, `/owner-login` logo.
Also: switch theme in editor after a failure (bug 1), slow-3G throttle
(placeholder/gradient shows, no jump — width/height or aspect-ratio set),
transparent PNG logo, huge 4000px image (object-fit cover, capped height).

## Repeatable audit (run before ship; no build needed)
```bash
cd ~/workspace/storvia
# every local /…webp referenced in code must exist in public/
grep -RhoE "'/[A-Za-z0-9_./-]+\.webp'" app components lib | tr -d "'" | sort -u |
  while read p; do [ -f "public$p" ] || echo "MISSING $p"; done
# raw img tags still lacking fallback (review each hit)
grep -RIn '<img' app components --include='*.tsx' | grep -v SafeImage
```
Pass criteria: zero MISSING, zero raw seller-src `<img>`, seeded-bad-URL store
renders placeholder/gradient everywhere on all 6 themes.
