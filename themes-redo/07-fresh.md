# 07 — Fresh (redo): Apothecary Market

**Scope:** spec + drop-in CSS only. No shared files edited. Integrator applies.
**Direction:** Aesop-*inspired* restraint (warm parchment, hairlines, small-caps
labels, editorial still-life, rectangular controls) crossed with an organic
market (harvest index numbers, kraft/paper tones, produce-and-pantry honesty).
Inspiration only — no Aesop copy, logo, product names, photography, or layout
replication. All words below are original placeholder direction for sellers.

## 1. What changes vs current Fresh

| Current | Redo |
|---|---|
| Lime `#84cc16/#a3e635`, seed-dot backdrop, blobs | Warm parchment `#f4f1e8`, flat paper, no pattern |
| Floating pill header, leaf emoji in logo/announce | Flat hairline header, no emoji anywhere |
| Leaf-shaped cards (`38px 10px`), dotted stitching | Square-ish `2px` corners, 1px hairline borders |
| Gradient pill buttons, springy bounce, rotated price badge | Flat moss rectangle buttons, calm 240ms ease, plain price |
| Trebuchet, 900-weight tight headings | Serif display + humanist sans, regular/medium weights |
| Full-bleed hero, white text over photo | Split hero: text on paper left, still-life right |
| Citrus/lime marquee | Quiet small-caps index strip between hairlines |

Character in one line: **a calm apothecary shelf meets a Saturday market stall** —
measured, tactile, unhurried. Suits skincare, pantry/grocery, honey, tea/coffee,
home goods, wellness. Still works for general stores; nothing is food-specific
in the chrome.

## 2. Tokens

```css
--fr-paper:#f4f1e8;    /* page ground — warm parchment, never pure white */
--fr-paper-2:#ece7d9;  /* alt section ground, image well */
--fr-surface:#faf8f1;  /* cards, inputs */
--fr-ink:#2b2a24;      /* warm charcoal — all body text, prices */
--fr-muted:#6b6656;    /* secondary text (≥4.5:1 on paper) */
--fr-line:#d8d2c0;     /* hairlines */
--fr-moss:#43543a;     /* primary — buttons, header rule, footer panel */
--fr-moss-deep:#33422c;/* button hover, newsletter ground */
--fr-sage:#7d8b6f;     /* decorative only, never body text */
--fr-amber:#96682a;    /* amber-glass accent: labels, index numbers, stars */
--fr-clay:#9c5138;     /* sale / sold-out / error text only */
--fr-cream:#f7f3e8;    /* text on moss/ink */
--fr-radius:2px;
--fr-ease:cubic-bezier(.22,1,.36,1);
--fr-serif:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;
--fr-sans:"Avenir Next","Segoe UI",Inter,system-ui,-apple-system,sans-serif;
```

Rules: amber and sage are accents, never paragraph text. No gradients except a
barely-there image shade. No shadows except one soft card hover shadow. Seller
colour edits in the theme editor should remap `--fr-moss`/`--fr-amber` only —
paper/ink/line stay fixed or the theme stops reading as itself.

### Preset replacement (`lib/themes.ts`, integrator)

```ts
{key:'fresh',name:'Fresh',desc:'Apothecary market: warm parchment, hairlines, serif display, moss and amber, still-life hero.',
 theme:{preset:'fresh',primary:'#43543a',accent:'#96682a',background:'#f4f1e8',
 text:'#2b2a24',font:"'Avenir Next','Segoe UI',Inter,system-ui,sans-serif",
 headerStyle:'classic',cardStyle:'sharp',radius:2,heroImage:'/themes/fresh.webp'}}
```

Note: `cardStyle:'sharp'` + `radius:2` (was `round`/`38`) — existing stores that
already saved Fresh keep old stored colours/radius until the preset is
re-applied or migrated; CSS below uses fixed tokens so the look still lands.

## 3. Typography

- **Display (h1, section h2, banner h2):** serif, weight 500, `letter-spacing:-.01em`,
  line-height 1.08. Italicise one word maximum per headline if seller copy allows
  (`em` is styled italic amber-free, same ink).
- **Body/UI:** sans 15–16px, line-height 1.65, weight 400; product titles 500.
- **Labels/kickers/nav/buttons:** sans 11–12px, weight 600, uppercase,
  `letter-spacing:.16em`. This small-caps label is the theme's main signature.
- **Prices:** sans 15px weight 600 ink; compare-at muted, struck through.
  Never a badge, pill, or rotated sticker.
- Numbers (index, ratings, totals): `font-variant-numeric:tabular-nums`.

## 4. Layout — full page, section by section

Same DOM as `components/full-theme-home.tsx`; CSS-only restyle, no markup change.

1. **Announce bar** — moss ground, cream 11px small-caps, one line, no emoji.
2. **Header** — paper ground, sticky, 1px bottom hairline, 64px. Logo serif
   20px weight 500 (seller logo image: square, no ring). Nav small-caps ink,
   hover = amber underline offset 4px, no pill fills. Cart/account plain text
   or line icons. No floating pill, no blur.
3. **Hero (split)** — paper ground. Left 54%: kicker (store name, amber
   small-caps with 24px rule before it), serif h1 `clamp(40px,5.4vw,68px)`,
   sub in muted 17px max 44ch, CTA row: solid moss rectangle + text-link
   secondary with underline (not a ghost pill). Right 46%: full-height
   still-life image, square corners, hairline left edge. Min-height
   `min(78vh,680px)`. Mobile: image becomes a 46vh top block, copy below.
4. **Index strip (marquee)** — hairlines top/bottom, small-caps muted items,
   `·` separators, slow 40s drift, pauses on hover. Reads as a market index
   (delivery / COD / returns), not a promo ticker.
5. **Categories** — section head: amber index number `01` + serif h2 left,
   small-caps "View all" right, hairline under head. 4-col grid, gap 20px.
   Tile: 4/5 image on paper-2 well, below-image label plate (surface ground,
   hairline top): small-caps title left, index `No. 01` right in amber.
   Hover: image scales 1.04 over 700ms, label underline. No overlay pills.
6. **Featured products** — head as above (`02`). 4-col grid (2 mobile).
   Card: surface ground, hairline border, 2px radius, image 1/1 on paper-2
   well (`object-fit:cover`), body padding 16px 18px 18px: title 15px/500,
   short description muted 13px (2-line clamp), stars amber 12px + count
   muted, price row plain. Hover: border darkens to sage, image 1.04,
   **no lift, no rotate**. Sold-out = clay small-caps text, not a pill.
7. **Banner** — split like hero but reversed weight: paper-2 ground panel,
   image right 44%, copy left: kicker, serif h2, one moss button. Square
   corners, hairline border. No dark overlay, no white-on-photo text.
8. **Testimonials** — head (`03`), 3-col. Quote card: transparent ground,
   hairline top rule 2px moss, padding-top 20px, serif italic quote 19px,
   amber stars small, name small-caps muted. No boxes, no shadows.
9. **Newsletter** — deep-moss panel, cream serif h2, cream/70 sub, inline
   form: transparent input with cream hairline border + cream button with
   moss text (inverts on hover). Square corners. Left-aligned, not centred.
10. **Footer** — ink ground `#23231d`, cream text, hairline column rules,
    column headings amber small-caps, links cream/75 → cream + underline.
    Bottom row: muted small print. No rounded top, no dotted border.

**Inner pages** (shop, product, cart, checkout, search, blog, account,
wishlist, policies) inherit via the generic selectors in §7: `.card`,
`.input`, `.btn`, `.pill`, `.badge`, tables, `.sticky-buy`, `.store-hero`.
Product page: gallery on paper-2 well, hairline thumb borders, serif title,
small-caps option labels, moss add-to-cart full-width rectangle, sticky-buy
as a flat paper bar with top hairline (not a floating pill). Checkout inputs
boxed hairline on surface, focus = 1px moss outline offset 0. Empty states:
serif line + muted sub + text-link, no illustration needed.

## 5. Imagery direction (regenerate `/themes/fresh.webp` + preview)

Original still-life, no brand references: amber glass bottles, ceramic bowls,
linen, stone or pale wood surface, a few green leaves / citrus / grain as
props, soft side daylight, muted warm palette matching tokens, generous
negative space, subject right-of-centre for hero crop, no text, no people,
no logos. Category/product demo images: same ground and light so the grid
reads as one shelf. Alt text describes the scene, never "Aesop-style".

## 6. Motion & interaction

- Reveal: fade + 14px rise, 700ms `--fr-ease`, staggered ≤80ms. Once.
- Hover transitions 240ms; image zoom 700ms. No bounce, spring, rotate,
  parallax, floating badges, pulsing dots, or blob morphs.
- Focus-visible: 2px solid amber, offset 2px, on every interactive element.
- `prefers-reduced-motion`: all animation/transition off, marquee static.
- RTL: logical properties (`inset-inline-*`, `margin-inline-*`) so the split
  hero/banner mirror; index numbers stay LTR tabular.
- Touch targets ≥44px; nav collapses per existing storefront behaviour.

## 7. Drop-in CSS

Integrator: delete the old Fresh blocks first (`app/globals.css` Fresh section
~lines 183–232, `full-themes.css` lines 88–91 and the `/* fresh … */`
fragments from ~line 1823), then paste this at the **end** of
`app/s/[storeSlug]/full-themes.css`. Specificity uses `.sv-storefront.theme-fresh`
so it also wins over `storefront-home.css` lift/zoom defaults if any old
fragment survives. No `!important` except where inline styles must be beaten
(price colour, announce/footer grounds set inline elsewhere).

```css
/* ===== Fresh redo — Apothecary Market (07) ===== */
.sv-storefront.theme-fresh{
  --fr-paper:#f4f1e8;--fr-paper-2:#ece7d9;--fr-surface:#faf8f1;
  --fr-ink:#2b2a24;--fr-muted:#6b6656;--fr-line:#d8d2c0;
  --fr-moss:#43543a;--fr-moss-deep:#33422c;--fr-sage:#7d8b6f;
  --fr-amber:#96682a;--fr-clay:#9c5138;--fr-cream:#f7f3e8;
  --fr-radius:2px;--fr-ease:cubic-bezier(.22,1,.36,1);
  --fr-serif:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;
  --fr-sans:"Avenir Next","Segoe UI",Inter,system-ui,-apple-system,sans-serif;
  background:var(--fr-paper);color:var(--fr-ink);
  font-family:var(--fr-sans);font-size:16px;line-height:1.65;
  font-variant-numeric:tabular-nums;
}
.sv-storefront.theme-fresh ::selection{background:#ddd3b8;color:var(--fr-ink)}
.sv-storefront.theme-fresh :focus-visible{outline:2px solid var(--fr-amber);outline-offset:2px}
.sv-storefront.theme-fresh .muted{color:var(--fr-muted)}
.sv-storefront.theme-fresh main h1,.sv-storefront.theme-fresh main h2{
  font-family:var(--fr-serif);font-weight:500;letter-spacing:-.01em;color:var(--fr-ink)}
.sv-storefront.theme-fresh main h1 em,.sv-storefront.theme-fresh main h2 em{font-style:italic}

/* Announce + header */
.sv-storefront.theme-fresh .announce{background:var(--fr-moss)!important;color:var(--fr-cream)!important;
  font-size:11px;font-weight:600;letter-spacing:.16em;text-transform:uppercase;padding:10px 16px;text-align:center}
.sv-storefront.theme-fresh .announce::before,.sv-storefront.theme-fresh .announce::after{content:none}
.sv-storefront.theme-fresh .header{position:sticky;top:0;z-index:50;background:var(--fr-paper);
  border-bottom:1px solid var(--fr-line);backdrop-filter:none;padding:0}
.sv-storefront.theme-fresh .header-in{max-width:1280px;margin:0 auto;height:64px;padding:0 clamp(16px,4vw,40px)}
.sv-storefront.theme-fresh .logo{font-family:var(--fr-serif);font-size:21px;font-weight:500;
  letter-spacing:.01em;color:var(--fr-ink)}
.sv-storefront.theme-fresh .logo::before{content:none}
.sv-storefront.theme-fresh .logo img{border-radius:var(--fr-radius);border:0}
.sv-storefront.theme-fresh .nav{gap:28px;color:var(--fr-ink);font-size:12px;font-weight:600;
  letter-spacing:.16em;text-transform:uppercase}
.sv-storefront.theme-fresh .nav a{padding:6px 0;border-radius:0;text-decoration:none;
  border-bottom:1px solid transparent;transition:border-color .24s,color .24s}
.sv-storefront.theme-fresh .nav a:hover{background:none;color:var(--fr-moss);border-bottom-color:var(--fr-amber)}

/* Buttons + inputs (all pages) */
.sv-storefront.theme-fresh .btn,.sv-storefront.theme-fresh .ft-btn{
  display:inline-flex;align-items:center;justify-content:center;gap:10px;
  background:var(--fr-moss);color:var(--fr-cream);border:1px solid var(--fr-moss);
  border-radius:var(--fr-radius);padding:14px 30px;font-family:var(--fr-sans);
  font-size:12px;font-weight:600;letter-spacing:.16em;text-transform:uppercase;
  text-decoration:none;box-shadow:none;cursor:pointer;
  transition:background .24s var(--fr-ease),color .24s var(--fr-ease)}
.sv-storefront.theme-fresh .btn:hover,.sv-storefront.theme-fresh .ft-btn:hover{
  background:var(--fr-moss-deep);color:var(--fr-cream);transform:none;box-shadow:none}
.sv-storefront.theme-fresh .btn:active,.sv-storefront.theme-fresh .ft-btn:active{transform:none}
.sv-storefront.theme-fresh .btn.small{padding:10px 20px}
.sv-storefront.theme-fresh .btn.secondary,.sv-storefront.theme-fresh .ft-btn-ghost{
  background:transparent;color:var(--fr-ink);border-color:var(--fr-line);backdrop-filter:none}
.sv-storefront.theme-fresh .btn.secondary:hover,.sv-storefront.theme-fresh .ft-btn-ghost:hover{
  background:var(--fr-surface);border-color:var(--fr-sage);color:var(--fr-ink)}
.sv-storefront.theme-fresh .header .btn{background:transparent!important;color:var(--fr-ink)!important;
  border-color:var(--fr-line);padding:10px 20px}
.sv-storefront.theme-fresh .header .btn:hover{background:var(--fr-moss)!important;color:var(--fr-cream)!important}
.sv-storefront.theme-fresh .input,.sv-storefront.theme-fresh select.input,
.sv-storefront.theme-fresh textarea.input{
  background:var(--fr-surface);border:1px solid var(--fr-line);border-radius:var(--fr-radius);
  padding:13px 16px;font-family:var(--fr-sans);font-size:15px;color:var(--fr-ink)}
.sv-storefront.theme-fresh .input:focus{outline:1px solid var(--fr-moss);border-color:var(--fr-moss)}
.sv-storefront.theme-fresh label{font-size:11px;font-weight:600;letter-spacing:.16em;
  text-transform:uppercase;color:var(--fr-muted)}
.sv-storefront.theme-fresh .pill{background:transparent;border:1px solid var(--fr-line);
  border-radius:var(--fr-radius);color:var(--fr-muted);font-size:11px;font-weight:600;
  letter-spacing:.14em;text-transform:uppercase;padding:4px 10px}
.sv-storefront.theme-fresh .badge{background:var(--fr-moss);color:var(--fr-cream);
  border-radius:var(--fr-radius);font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase}
.sv-storefront.theme-fresh .card{background:var(--fr-surface);border:1px solid var(--fr-line);
  border-radius:var(--fr-radius);box-shadow:none}
.sv-storefront.theme-fresh .stars{color:var(--fr-amber);letter-spacing:2px}

/* Home rhythm */
.sv-storefront.theme-fresh .ft-home{display:grid;gap:clamp(56px,8vw,96px);counter-reset:fr-sec}
.sv-storefront.theme-fresh .ft-sec{display:grid;gap:28px}
.sv-storefront.theme-fresh .ft-head{display:flex;align-items:baseline;justify-content:space-between;
  gap:16px;padding-bottom:16px;border-bottom:1px solid var(--fr-line)}
.sv-storefront.theme-fresh .ft-head h2{font-size:clamp(26px,3.4vw,38px);margin:0;line-height:1.1}
.sv-storefront.theme-fresh .ft-head h2::before{counter-increment:fr-sec;
  content:counter(fr-sec,decimal-leading-zero);display:inline-block;margin-inline-end:18px;
  font-family:var(--fr-sans);font-size:12px;font-weight:600;letter-spacing:.16em;color:var(--fr-amber);
  vertical-align:super}
.sv-storefront.theme-fresh .ft-head a{font-size:12px;font-weight:600;letter-spacing:.16em;
  text-transform:uppercase;color:var(--fr-ink);text-decoration:none;white-space:nowrap}
.sv-storefront.theme-fresh .ft-head a:hover{color:var(--fr-moss);text-decoration:underline;
  text-decoration-color:var(--fr-amber);text-underline-offset:5px}
.sv-storefront.theme-fresh .ft-kicker{font-size:11px;font-weight:600;letter-spacing:.2em;
  text-transform:uppercase;color:var(--fr-amber);margin:0 0 18px}

/* Hero — split, text on paper */
.sv-storefront.theme-fresh .ft-hero{position:relative;isolation:isolate;overflow:hidden;
  display:flex;align-items:center;min-height:min(78vh,680px);
  background:var(--fr-paper);border:1px solid var(--fr-line);border-radius:var(--fr-radius)}
.sv-storefront.theme-fresh .ft-hero-img{position:absolute;top:0;bottom:0;inset-inline-end:0;
  width:46%;height:100%;object-fit:cover;z-index:0;animation:none;
  border-inline-start:1px solid var(--fr-line)}
.sv-storefront.theme-fresh .ft-hero-shade{display:none}
.sv-storefront.theme-fresh .ft-hero-copy{position:relative;z-index:1;max-width:560px;
  padding:clamp(36px,6vw,72px);color:var(--fr-ink);animation:none}
.sv-storefront.theme-fresh .ft-hero .ft-kicker{display:flex;align-items:center;gap:14px}
.sv-storefront.theme-fresh .ft-hero .ft-kicker::before{content:"";width:28px;height:1px;background:var(--fr-amber)}
.sv-storefront.theme-fresh .ft-hero h1{font-size:clamp(40px,5.4vw,68px);line-height:1.06;margin:0 0 20px}
.sv-storefront.theme-fresh .ft-sub{font-size:17px;line-height:1.65;color:var(--fr-muted);
  max-width:44ch;margin:0 0 36px;opacity:1}
.sv-storefront.theme-fresh .ft-cta{display:flex;align-items:center;gap:28px;flex-wrap:wrap}
.sv-storefront.theme-fresh .ft-hero .ft-btn-ghost{border:0;border-bottom:1px solid var(--fr-ink);
  border-radius:0;padding:6px 0;background:transparent}
.sv-storefront.theme-fresh .ft-hero .ft-btn-ghost:hover{background:transparent;color:var(--fr-moss);
  border-bottom-color:var(--fr-amber)}

/* Index strip */
.sv-storefront.theme-fresh .ft-marquee{overflow:hidden;border-block:1px solid var(--fr-line);
  padding:14px 0;color:var(--fr-muted)}
.sv-storefront.theme-fresh .ft-marquee-track{display:flex;width:max-content;animation:ft-scroll 44s linear infinite}
.sv-storefront.theme-fresh .ft-marquee:hover .ft-marquee-track{animation-play-state:paused}
.sv-storefront.theme-fresh .ft-marquee-set{display:flex;gap:36px;padding-inline-end:36px;
  font-size:11px;font-weight:600;letter-spacing:.18em;text-transform:uppercase;white-space:nowrap}
.sv-storefront.theme-fresh .ft-marquee-set i{font-style:normal;font-size:0;margin-inline-start:36px}
.sv-storefront.theme-fresh .ft-marquee-set i::after{content:"·";font-size:13px;color:var(--fr-amber)}

/* Categories — label plate under image */
.sv-storefront.theme-fresh .ft-cats{display:grid;grid-template-columns:repeat(4,1fr);gap:20px;counter-reset:fr-cat}
.sv-storefront.theme-fresh .ft-cat{position:relative;display:flex;flex-direction:column;
  aspect-ratio:auto;border:1px solid var(--fr-line);border-radius:var(--fr-radius);
  background:var(--fr-surface);overflow:hidden;text-decoration:none;animation:none}
.sv-storefront.theme-fresh .ft-cat img{position:static;width:100%;aspect-ratio:4/5;object-fit:cover;
  background:var(--fr-paper-2);transition:transform .7s var(--fr-ease)}
.sv-storefront.theme-fresh .ft-cat:hover img{transform:scale(1.04)}
.sv-storefront.theme-fresh .ft-cat span{position:static;display:flex;justify-content:space-between;
  align-items:baseline;gap:10px;padding:14px 16px;border-top:1px solid var(--fr-line);
  background:var(--fr-surface);backdrop-filter:none;color:var(--fr-ink);
  font-size:12px;font-weight:600;letter-spacing:.16em;text-transform:uppercase;border-radius:0}
.sv-storefront.theme-fresh .ft-cat span::after{counter-increment:fr-cat;
  content:"No. " counter(fr-cat,decimal-leading-zero);color:var(--fr-amber);
  font-size:11px;letter-spacing:.12em;white-space:nowrap}
.sv-storefront.theme-fresh .ft-cat:hover span{text-decoration:underline;
  text-decoration-color:var(--fr-amber);text-underline-offset:5px}

/* Product cards (home + shop + search + wishlist) */
.sv-storefront.theme-fresh .ft-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:20px}
.sv-storefront.theme-fresh .ft-cell{animation:none}
.sv-storefront.theme-fresh .product-card{background:var(--fr-surface);border:1px solid var(--fr-line);
  border-radius:var(--fr-radius);overflow:hidden;box-shadow:none;height:100%;
  transition:border-color .24s var(--fr-ease)}
.sv-storefront.theme-fresh .product-card:hover{transform:none;box-shadow:none;border-color:var(--fr-sage)}
.sv-storefront.theme-fresh .product-card::after{display:none}
.sv-storefront.theme-fresh .product-card img{width:100%;height:auto;aspect-ratio:1/1;object-fit:cover;
  background:var(--fr-paper-2);border-bottom:1px solid var(--fr-line);
  transition:transform .7s var(--fr-ease)}
.sv-storefront.theme-fresh .ft-grid .product-card:hover img,
.sv-storefront.theme-fresh .product-card:hover img{transform:scale(1.04)}
.sv-storefront.theme-fresh .product-body{padding:16px 18px 18px}
.sv-storefront.theme-fresh .product-body>b{font-size:15px;font-weight:500;color:var(--fr-ink);line-height:1.4}
.sv-storefront.theme-fresh .product-body .row{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
.sv-storefront.theme-fresh .product-body .row b{color:var(--fr-ink)!important;background:none;
  padding:0;border-radius:0;font-size:15px;font-weight:600;transform:none}
.sv-storefront.theme-fresh .product-body .row s{color:var(--fr-muted);font-size:14px}
.sv-storefront.theme-fresh .product-body .pill{border:0;padding:0;color:var(--fr-clay)}

/* Banner — paper-2 split */
.sv-storefront.theme-fresh .ft-banner{position:relative;isolation:isolate;overflow:hidden;
  display:flex;align-items:center;min-height:380px;background:var(--fr-paper-2);
  border:1px solid var(--fr-line);border-radius:var(--fr-radius)}
.sv-storefront.theme-fresh .ft-banner-img{position:absolute;top:0;bottom:0;inset-inline-end:0;
  width:44%;height:100%;object-fit:cover;z-index:0;border-inline-start:1px solid var(--fr-line);
  transition:transform .9s var(--fr-ease)}
.sv-storefront.theme-fresh .ft-banner:hover .ft-banner-img{transform:scale(1.03)}
.sv-storefront.theme-fresh .ft-banner::after{display:none}
.sv-storefront.theme-fresh .ft-banner-copy{position:relative;z-index:1;max-width:540px;
  padding:clamp(36px,6vw,64px);color:var(--fr-ink)}
.sv-storefront.theme-fresh .ft-banner-copy h2{font-size:clamp(30px,4vw,46px);line-height:1.1;margin:0 0 28px}

/* Testimonials — ruled, boxless */
.sv-storefront.theme-fresh .ft-quotes{display:grid;grid-template-columns:repeat(3,1fr);gap:clamp(24px,4vw,48px)}
.sv-storefront.theme-fresh .ft-quote{margin:0;padding:22px 0 0;background:transparent;border:0;
  border-top:2px solid var(--fr-moss);border-radius:0;animation:none;transition:none}
.sv-storefront.theme-fresh .ft-quote:hover{transform:none;box-shadow:none}
.sv-storefront.theme-fresh .ft-stars{color:var(--fr-amber);font-size:12px;letter-spacing:3px;margin-bottom:14px}
.sv-storefront.theme-fresh .ft-quote blockquote{font-family:var(--fr-serif);font-style:italic;
  font-size:19px;line-height:1.55;font-weight:400;margin:0 0 16px;color:var(--fr-ink)}
.sv-storefront.theme-fresh .ft-quote figcaption{font-size:11px;font-weight:600;letter-spacing:.16em;
  text-transform:uppercase;color:var(--fr-muted);opacity:1}

/* Newsletter — deep moss panel, left aligned */
.sv-storefront.theme-fresh .ft-news{background:var(--fr-moss-deep);color:var(--fr-cream);
  border:0;border-radius:var(--fr-radius);padding:clamp(40px,6vw,72px);text-align:start}
.sv-storefront.theme-fresh .ft-news h2{font-family:var(--fr-serif);font-weight:500;
  font-size:clamp(28px,3.6vw,42px);color:var(--fr-cream);margin:0 0 12px}
.sv-storefront.theme-fresh .ft-news p{color:rgba(247,243,232,.75);margin:0;max-width:48ch}
.sv-storefront.theme-fresh .ft-news-row{display:flex;gap:0;flex-wrap:wrap;margin-top:28px;max-width:560px}
.sv-storefront.theme-fresh .ft-news-row .input{flex:1;min-width:220px;max-width:none;
  background:transparent;border:1px solid rgba(247,243,232,.45);color:var(--fr-cream)}
.sv-storefront.theme-fresh .ft-news-row .input::placeholder{color:rgba(247,243,232,.55)}
.sv-storefront.theme-fresh .ft-news-row .input:focus{outline:1px solid var(--fr-cream);border-color:var(--fr-cream)}
.sv-storefront.theme-fresh .ft-news .ft-btn{background:var(--fr-cream);color:var(--fr-moss-deep);
  border-color:var(--fr-cream)}
.sv-storefront.theme-fresh .ft-news .ft-btn:hover{background:transparent;color:var(--fr-cream)}

/* Legacy inner hero + sticky buy + tables */
.sv-storefront.theme-fresh .store-hero{border:1px solid var(--fr-line);border-radius:var(--fr-radius);
  min-height:440px;box-shadow:none}
.sv-storefront.theme-fresh .store-hero .shade{background:linear-gradient(90deg,rgba(244,241,232,.94),rgba(244,241,232,.35))}
.sv-storefront.theme-fresh .store-hero .content{padding:clamp(32px,6vw,64px);max-width:620px;color:var(--fr-ink)}
.sv-storefront.theme-fresh .store-hero h1{font-size:clamp(36px,5vw,60px);color:var(--fr-ink)}
.sv-storefront.theme-fresh .store-hero h1::before{content:none}
.sv-storefront.theme-fresh .store-hero p{color:var(--fr-muted);font-size:17px;font-weight:400}
.sv-storefront.theme-fresh .sticky-buy{background:var(--fr-paper);border:0;border-top:1px solid var(--fr-line);
  border-radius:0;box-shadow:none}
.sv-storefront.theme-fresh main table{width:100%;border-collapse:collapse;font-size:15px}
.sv-storefront.theme-fresh main th{font-size:11px;font-weight:600;letter-spacing:.16em;
  text-transform:uppercase;color:var(--fr-muted);text-align:start;padding:12px 10px;
  border-bottom:1px solid var(--fr-line)}
.sv-storefront.theme-fresh main td{padding:14px 10px;border-bottom:1px solid var(--fr-line);vertical-align:top}

/* Footer */
.sv-storefront.theme-fresh .footer{background:#23231d!important;color:rgba(247,243,232,.75);
  border-top:0;border-radius:0;margin-top:clamp(72px,10vw,120px);padding:64px 0 32px}
.sv-storefront.theme-fresh .footer b{color:var(--fr-amber)!important;font-size:11px!important;
  font-weight:600;letter-spacing:.18em;text-transform:uppercase}
.sv-storefront.theme-fresh .footer a{color:rgba(247,243,232,.75);text-decoration:none}
.sv-storefront.theme-fresh .footer a:hover{color:var(--fr-cream);text-decoration:underline;
  text-decoration-color:var(--fr-amber);text-underline-offset:5px}

/* Reveal — quiet */
.sv-storefront.theme-fresh .ft-reveal{animation:fr-rise .7s var(--fr-ease) both}
@keyframes fr-rise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}

/* Responsive */
@media (max-width:960px){
  .sv-storefront.theme-fresh .ft-grid{grid-template-columns:repeat(3,1fr)}
  .sv-storefront.theme-fresh .ft-cats{grid-template-columns:repeat(2,1fr)}
}
@media (max-width:760px){
  .sv-storefront.theme-fresh .ft-home{gap:52px}
  .sv-storefront.theme-fresh .ft-hero{flex-direction:column;align-items:stretch;min-height:0}
  .sv-storefront.theme-fresh .ft-hero-img{position:static;width:100%;height:46vh;
    border-inline-start:0;border-bottom:1px solid var(--fr-line);order:-1}
  .sv-storefront.theme-fresh .ft-hero-copy{padding:32px 24px 40px;max-width:none}
  .sv-storefront.theme-fresh .ft-banner{flex-direction:column;align-items:stretch;min-height:0}
  .sv-storefront.theme-fresh .ft-banner-img{position:static;width:100%;height:38vh;
    border-inline-start:0;border-bottom:1px solid var(--fr-line);order:-1}
  .sv-storefront.theme-fresh .ft-banner-copy{padding:32px 24px 40px;max-width:none}
  .sv-storefront.theme-fresh .ft-grid{grid-template-columns:repeat(2,1fr);gap:14px}
  .sv-storefront.theme-fresh .ft-quotes{grid-template-columns:1fr;gap:32px}
  .sv-storefront.theme-fresh .ft-news-row .ft-btn{width:100%}
  .sv-storefront.theme-fresh .header-in{height:58px}
  .sv-storefront.theme-fresh .logo{font-size:19px}
}
@media (max-width:420px){
  .sv-storefront.theme-fresh .ft-cats{gap:12px}
  .sv-storefront.theme-fresh .product-body{padding:12px 14px 14px}
  .sv-storefront.theme-fresh .btn,.sv-storefront.theme-fresh .ft-btn{padding:13px 22px}
}
@media (prefers-reduced-motion:reduce){
  .sv-storefront.theme-fresh .ft-reveal,.sv-storefront.theme-fresh .ft-marquee-track{animation:none}
  .sv-storefront.theme-fresh .ft-cat img,.sv-storefront.theme-fresh .product-card img,
  .sv-storefront.theme-fresh .ft-banner-img{transition:none}
  .sv-storefront.theme-fresh .ft-cat:hover img,.sv-storefront.theme-fresh .product-card:hover img,
  .sv-storefront.theme-fresh .ft-banner:hover .ft-banner-img{transform:none}
}
```

## 8. Integrator checklist

1. Replace the `fresh` preset in `lib/themes.ts` (§2); regenerate
   `/themes/fresh.webp` + `preview-fresh.webp` per §5.
2. Delete old Fresh CSS blocks (listed in §7), paste §7 CSS at end of
   `full-themes.css`. Confirm no `🌿/🍃`, lime hexes, or `fr-blob/fr-pulse`
   keyframes remain reachable under `.theme-fresh`.
3. Verify at 1280 / 768 / 390 / 360px: hero split → stacked, category label
   plates, 2-col product grid, newsletter button full-width on mobile,
   header nav, footer columns. Check shop, product, cart, checkout, search,
   blog, account, wishlist, policies for stray pill/gradient styles.
4. Contrast spot-check: muted on paper, cream on moss-deep, amber used only
   for labels/index/stars. Keyboard-tab the whole home page for amber focus.
5. RTL smoke test (Urdu/Arabic locale): hero image mirrors, index numbers
   and prices stay readable, marquee direction acceptable.
6. Existing Fresh stores: decide re-apply vs migrate stored
   `primary/accent/background/radius/cardStyle`; CSS tokens make the new
   look land either way, but editor swatches will show old lime until then.

**Do not:** add leaf/blob/emoji motifs, gradient or pill buttons, dotted
stitching, rotated badges, bounce motion, white-on-photo hero text, or any
Aesop wording, names, or imagery. If it looks like a juice-bar promo, it's
wrong; if it looks like a quiet shelf label, it's right.
