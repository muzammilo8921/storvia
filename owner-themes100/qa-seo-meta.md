# QA — SEO / meta (owner login + 6 full themes)

Baseline is already strong: `lib/seo.ts` (`buildMetadata`, `storeMetadata`,
`privatePageMetadata`, JSON-LD), `app/robots.ts`, `app/sitemap.ts`,
`app/manifest.ts`, `lib/site-url.ts`. Theme/owner work must not regress it.
Rule: **visual rebuild changes markup only — never titles, canonicals, robots.**

## 1. Owner login must stay invisible to search (critical gap)

- `app/owner-login/page.tsx` already: `metadata=privatePageMetadata('Owner login')`
  → `noindex,nofollow` via `lib/seo.ts:414`. Keep exactly; no OG image/description
  that advertises the route, no canonical (buildMetadata omits it when no `path`).
- `app/robots.ts` disallows `/owner/` but **not** `/owner-login` (`/owner/` prefix
  does not match it). Do NOT "fix" by adding it to `disallow`: a blocked URL's
  `noindex` is never read, and the bare URL can still be indexed if linked.
  Correct combo = crawlable + `noindex` meta + zero internal links.
- Belt-and-braces: add response header in `middleware.ts` (or `next.config.mjs`
  `headers()`) so even non-HTML/redirect responses carry it:
  ```ts
  // matcher: ['/owner-login','/owner/:path*']
  res.headers.set('X-Robots-Tag','noindex, nofollow, noarchive');
  res.headers.set('Cache-Control','private, no-store'); // OTP/setup pages
  ```
- Same check for first-time setup / OTP step if it gets its own route
  (e.g. `/owner-login/setup`): `privatePageMetadata(...)`, never in sitemap,
  never linked from homepage/footer/`app/page.tsx`, no `?next=` open-redirect
  reflected into canonical/OG (there must be none).
- `app/owner/layout.tsx` already noindexes the whole `/owner` tree — keep it
  above the new sidebar so every child inherits it; don't add per-page
  `metadata` under `app/owner/**` that drops `robots`.
- Verify: `curl -s $BASE/owner-login | grep -i 'robots\|canonical\|og:'`
  → only `noindex,nofollow`; `curl -sI` shows `X-Robots-Tag`; absent from
  `/sitemap.xml` and from homepage HTML (`grep -r owner-login app/page.tsx components/`).

## 2. Storefront themes: metadata is theme-independent

- Source of truth stays `app/s/[storeSlug]/layout.tsx:generateMetadata`
  → `storeMetadata(store)` (title/description from `settingsObj.seoTitle/
  seoDescription`, canonical `/s/<slug>`, closed/suspended ⇒ `noindex`).
  `components/full-theme-home.tsx` and per-theme components must export **no**
  `metadata` and render no `<title>/<meta>` — one head, all 6 themes identical.
- OG image fallback: `storeMetadata` uses `store.themeObj.heroImage`, else
  `/logo.webp`. After rebuild every preset sets `heroImage:/themes/<key>.webp`
  (`lib/themes.ts`), so shares show the theme art — assert for all 6 keys
  (minimal,bold,elegant,fresh,luxe,rose) that the file exists in
  `public/themes/` and `absUrl()` yields an absolute URL (needs
  `NEXT_PUBLIC_APP_URL` set in prod; `lib/site-url.ts` fallback = localhost
  would poison canonicals/OG/sitemap — QA the deployed env, not just code).
- Preview/draft rendering (`FullThemeHome preview` prop, theme-editor iframe,
  any `?theme=`/`?preview=1`): canonical must still point at clean `/s/<slug>`
  (never the query URL), and preview-only routes get `noindex`. Switching a
  store's theme must not change its URL, title, or sitemap entry.
- `app/sitemap.ts` already lists active stores `/s/<slug>`, `/shop`, products,
  pages, posts; excludes cart/checkout/account/etc. (also disallowed in
  robots). Themes add no new indexable routes — if a theme adds e.g.
  `/s/<slug>/collections/<x>`, it must be added to sitemap + canonical or
  `noindex`ed; no orphan indexable pages.

## 3. Semantic markup inside each full-page theme (ranking + a11y)

Per theme (header→hero→categories→featured→banner→testimonials→newsletter→footer):
- Exactly **one `<h1>`** (store name or hero headline) per store home; section
  titles `<h2>`, product names `<h3>`; no heading skips for font size — use CSS.
  Header logo/store name must not be a second `<h1>` on inner pages.
- Landmarks: `<header> <nav aria-label="Store"> <main> <footer>` once each
  (`components/store-chrome.tsx` + layout `<main className="container">`);
  theme sections are `<section aria-labelledby="…-h2">`, not nested `<main>`.
- Images: hero `<img alt="<store> — <theme hero description>">`, product
  `alt={product.title}`, category `alt={collection.name}`; purely decorative
  (marquee repeats, parallax blobs, testimonial avatars w/ name beside) `alt=""`
  + `aria-hidden="true"` on duplicated marquee track so text isn't read/indexed twice.
- Every product/category card is a real `<a href="/s/<slug>/product/<id>">`
  (crawlable), not `onClick`/div; link text = product name (not "Shop now" ×8).
- Newsletter: `<label htmlFor>` (or `aria-label`), `type="email"`,
  `autoComplete="email"`; testimonials are `<blockquote>` — **no invented
  `aggregateRating`/review JSON-LD** (lib/seo.ts rule: real data only).
- Keep existing JSON-LD: `storeJsonLd` in layout, product/blog/page schema in
  their routes; optionally add `ItemList` of featured products on home using
  `safeJsonLd` from `lib/seo.ts` — real titles/URLs/prices only.

## 4. Performance meta (Core Web Vitals = SEO)

- Hero is LCP: `fetchPriority="high"`, no `loading="lazy"`, explicit
  `width/height` (or aspect-ratio) on all `/themes/*.webp` + `/products/*.webp`
  to prevent CLS from stagger/reveal animations; below-fold sections
  `loading="lazy" decoding="async"`.
- Scroll-reveal must not hide content from crawlers/no-JS: initial state via
  JS-added class, or `opacity` animation with content in DOM — never
  `display:none`/conditional render until intersection. Respect
  `prefers-reduced-motion` (also stops marquee/parallax).
- Fonts: `googleFontsHref` in store layout — ensure `display=swap` and
  `preconnect` to `fonts.googleapis.com`/`fonts.gstatic.com`; max 2 families/theme.
- Root `app/layout.tsx` viewport (`themeColor:#fffdf6`, light) stays; if luxe
  (dark) storefront wants dark chrome, override `themeColor` in store
  `generateMetadata` per preset — do not change platform default.

## 5. Acceptance checklist (run per theme + owner)

```bash
for k in minimal bold elegant fresh luxe rose; do test -f public/themes/$k.webp || echo MISSING $k; done
curl -s $BASE/s/<slug> | grep -oE '<title>[^<]*|rel="canonical"[^>]*|property="og:(title|image)"[^>]*|name="robots"[^>]*'
curl -s $BASE/robots.txt; curl -s $BASE/sitemap.xml | grep -c 'owner'   # expect 0
```
- [ ] View-source each theme: 1×`<h1>`, canonical = `/s/<slug>`, OG image absolute & 200.
- [ ] `/owner-login`, `/owner`, setup/OTP: `noindex` + `X-Robots-Tag`, not in sitemap, no inbound links.
- [ ] Closed/suspended store still `noindex` in every theme; cart/checkout/search unchanged.
- [ ] Lighthouse SEO = 100, no CLS from hero/marquee, mobile (360px) tap targets ≥44px.
- [ ] Share-preview (OG debugger) shows theme image + store title, not Storvia logo.
