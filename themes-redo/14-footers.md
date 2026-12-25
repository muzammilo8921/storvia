# 14 — Footers (per theme)

Scope: spec only. Applies to `StoreFooter` (`components/store-chrome.tsx`), presets in `lib/themes.ts`: `minimal · bold · elegant · fresh · luxe · rose`.
Hook: `<footer class="sv-foot" data-theme="{preset}">`. Seller overrides win: `footer.background` → `--foot-bg`, `footer.textColor` → `--foot-fg`. No other inline colour.

## Shared rules (all themes)

- Full-width always: `width:100%;margin-inline:calc(50% - 50vw)` if parent is padded, else `margin-inline:0`. Background/edge decoration spans viewport; inner `.sv-foot-in{max-width:1280px;margin-inline:auto;padding-inline:clamp(20px,5vw,64px)}`.
- Minimal text, fixed anatomy, nothing added: store name · about (≤2 lines, `line-clamp:2`) · link columns (seller `columns`/footer menu, max 4) · Pages (if any) · contact line (address·city·phone·public email only — never account/owner email, never owner-login link) · Policies / Track / Unsubscribe / Accessibility · socials (text links) · © year store · Powered by Storvia (if enabled) · newsletter only if enabled.
- Empty column/section = not rendered (no empty grid track). No headings with no links. No explanations under links/buttons.
- Links: `min-height:44px` tap area on mobile (padding, not font-size), `:focus-visible{outline:2px solid currentColor;outline-offset:3px}`, hover = theme accent only, no layout shift.
- Logical properties only (`margin-inline`, `padding-inline`, `inset-inline`) for Urdu/RTL. `overflow-x:clip` on footer (giant names must never scroll page).
- Responsive: `≥1024px` theme layout below · `640–1023px` 2-col link grid, brand full row · `<640px` 1 col, brand → newsletter → links (2-col mini-grid if ≥4 links) → contact → legal; legal wraps, never truncates.
- Motion: hover transitions `160ms ease` only; `@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}`. No marquee/auto-scroll.
- Contrast: body text ≥4.5:1, large name ≥3:1 on its background, in every theme below.

```css
.sv-foot{--foot-bg:var(--theme-primary);--foot-fg:#fff;--foot-muted:color-mix(in srgb,var(--foot-fg) 72%,transparent);
 --foot-line:color-mix(in srgb,var(--foot-fg) 18%,transparent);width:100%;background:var(--foot-bg);color:var(--foot-fg);
 font-family:var(--theme-font);overflow-x:clip}
.sv-foot a{color:inherit;text-decoration:none}
.sv-foot h3{font-size:11px;letter-spacing:.18em;text-transform:uppercase;margin:0 0 14px}
.sv-foot nav{display:grid;gap:2px}.sv-foot nav a{padding-block:5px;font-size:14px;line-height:1.45}
.sv-foot-legal{border-top:1px solid var(--foot-line);padding-block:18px 26px;font-size:12.5px;color:var(--foot-muted);
 display:flex;flex-wrap:wrap;gap:8px 22px;align-items:center}
```

---

## 1. Minimal — white editorial index

Identity: no filled block. White page continues; one hairline, index-table columns, square corners, uppercase micro-type. Store name small, left — whitespace is the design.

```css
.sv-foot[data-theme=minimal]{--foot-bg:#fff;--foot-fg:#111;--foot-muted:#6b6b6b;--foot-line:#e5e5e5;
 border-top:1px solid #111;border-radius:0}
.sv-foot[data-theme=minimal] .sv-foot-in{padding-block:56px 0}
.sv-foot[data-theme=minimal] .sv-foot-grid{display:grid;grid-template-columns:2fr repeat(4,1fr);gap:40px}
.sv-foot[data-theme=minimal] .sv-foot-name{font-size:15px;font-weight:700;letter-spacing:.22em;text-transform:uppercase}
.sv-foot[data-theme=minimal] .sv-foot-about{font-size:13.5px;line-height:1.7;color:var(--foot-muted);max-width:34ch;margin-top:14px}
.sv-foot[data-theme=minimal] nav a{font-size:12px;letter-spacing:.14em;text-transform:uppercase;padding-block:7px}
.sv-foot[data-theme=minimal] nav a:hover{text-decoration:underline;text-underline-offset:4px}
.sv-foot[data-theme=minimal] input{border:0;border-bottom:1px solid #111;border-radius:0;background:transparent;padding:10px 0}
.sv-foot[data-theme=minimal] button{background:#0a0a0a;color:#fff;border-radius:0;letter-spacing:.14em;text-transform:uppercase;font-size:11px;padding:12px 18px}
```
Mobile: grid → `1fr 1fr`, brand spans both, hairlines between rows (`border-top:1px solid var(--foot-line)` per column).

## 2. Bold — black slab, hazard top edge, giant name

Identity: thick black border-top with yellow hazard stripe, store name at viewport scale in italic uppercase, hard offset shadows. Only theme with a giant name at top.

```css
.sv-foot[data-theme=bold]{--foot-bg:#0a0a0a;--foot-fg:#fff;--foot-muted:#c9c9c9;--foot-line:#333;border-top:4px solid #0a0a0a}
.sv-foot[data-theme=bold]::before{content:"";display:block;height:14px;
 background:repeating-linear-gradient(-45deg,#ffd400 0 18px,#0a0a0a 18px 36px)}
.sv-foot[data-theme=bold] .sv-foot-name{font-size:clamp(44px,9vw,128px);font-weight:900;font-style:italic;
 text-transform:uppercase;line-height:.92;letter-spacing:-.02em;white-space:nowrap;padding-block:34px 8px}
.sv-foot[data-theme=bold] .sv-foot-grid{display:grid;grid-template-columns:1.4fr repeat(4,1fr);gap:36px;padding-block:28px 44px;
 border-top:3px solid #fff}
.sv-foot[data-theme=bold] h3{color:#ffd400;font-size:12px}
.sv-foot[data-theme=bold] nav a{font-weight:700;text-transform:uppercase;font-size:13px}
.sv-foot[data-theme=bold] nav a:hover{background:#ffd400;color:#0a0a0a;box-shadow:4px 4px 0 #fff}
.sv-foot[data-theme=bold] form{background:#ffd400;color:#0a0a0a;border:3px solid #fff;box-shadow:8px 8px 0 #fff;padding:18px}
.sv-foot[data-theme=bold] input{border:3px solid #0a0a0a;border-radius:0;background:#fff;color:#0a0a0a;padding:11px 12px}
.sv-foot[data-theme=bold] button{background:#0a0a0a;color:#ffd400;border-radius:0;font-weight:900;text-transform:uppercase;padding:12px 18px}
.sv-foot[data-theme=bold] .sv-foot-legal{border-top:3px solid #fff}
```
Giant name: `aria-hidden` duplicate only if name already in brand block; else it *is* the brand heading. Long names: `font-size` clamps down via `cqw`/JS-free `clamp` + `overflow:hidden;text-overflow:clip` — never wrap to 3 lines, never shrink below 40px (allow 2 lines).

## 3. Elegant — ivory atelier, centred serif

Identity: everything centred, Playfair, double gold rule top and bottom, columns as centred lists separated by vertical hairlines. No filled dark block.

```css
.sv-foot[data-theme=elegant]{--foot-bg:#faf6ee;--foot-fg:#2b2318;--foot-muted:#7a6a52;--foot-line:#ddd0b8;text-align:center}
.sv-foot[data-theme=elegant]::before{content:"";display:block;border-top:1px solid #a67c2e;
 box-shadow:0 4px 0 -3px #a67c2e;height:5px} /* double rule */
.sv-foot[data-theme=elegant] .sv-foot-in{padding-block:64px 0}
.sv-foot[data-theme=elegant] .sv-foot-name{font-family:'Playfair Display',Georgia,serif;font-size:clamp(30px,4vw,44px);
 font-weight:500;letter-spacing:.04em}
.sv-foot[data-theme=elegant] .sv-foot-about{font-style:italic;color:var(--foot-muted);max-width:52ch;margin:14px auto 0;line-height:1.8}
.sv-foot[data-theme=elegant] .sv-foot-grid{display:flex;justify-content:center;gap:0;margin-top:44px}
.sv-foot[data-theme=elegant] .sv-foot-col{padding-inline:clamp(20px,4vw,52px)}
.sv-foot[data-theme=elegant] .sv-foot-col+.sv-foot-col{border-inline-start:1px solid var(--foot-line)}
.sv-foot[data-theme=elegant] h3{color:#a67c2e;letter-spacing:.3em}
.sv-foot[data-theme=elegant] nav a{font-size:14.5px;padding-block:6px}
.sv-foot[data-theme=elegant] nav a:hover{color:#a67c2e;font-style:italic}
.sv-foot[data-theme=elegant] form{max-width:460px;margin:40px auto 0;display:flex}
.sv-foot[data-theme=elegant] input{flex:1;border:1px solid #c9b88f;border-radius:999px 0 0 999px;background:#fffdf8;padding:12px 18px;text-align:start}
.sv-foot[data-theme=elegant] button{background:#3e3428;color:#faf6ee;border-radius:0 999px 999px 0;letter-spacing:.16em;text-transform:uppercase;font-size:11px;padding-inline:22px}
.sv-foot[data-theme=elegant] .sv-foot-legal{justify-content:center;border-top:1px solid var(--foot-line)}
```
Mobile: columns stack, vertical hairlines removed, `border-top` hairline per column; newsletter stays one pill row (input `min-width:0`).

## 4. Fresh — deep-green field, scalloped top, leaf pills

Identity: organic. Scallop/wave top edge into the page, dotted stitch dividers, leaf-radius (`38px 6px`) newsletter card, lime accents. Rounded, friendly, left-aligned.

```css
.sv-foot[data-theme=fresh]{--foot-bg:#365314;--foot-fg:#f7fee7;--foot-muted:#d9f99d;--foot-line:rgba(247,254,231,.28);
 margin-top:28px;position:relative}
.sv-foot[data-theme=fresh]::before{content:"";position:absolute;inset-inline:0;top:-27px;height:28px;background:var(--foot-bg);
 -webkit-mask:radial-gradient(circle at 14px 28px,transparent 13px,#000 14px) 0 0/28px 28px repeat-x;
 mask:radial-gradient(circle at 14px 28px,transparent 13px,#000 14px) 0 0/28px 28px repeat-x} /* scallops */
.sv-foot[data-theme=fresh] .sv-foot-in{padding-block:52px 0}
.sv-foot[data-theme=fresh] .sv-foot-grid{display:grid;grid-template-columns:1.6fr repeat(4,1fr);gap:36px}
.sv-foot[data-theme=fresh] .sv-foot-name{font-size:26px;font-weight:800;letter-spacing:-.01em}
.sv-foot[data-theme=fresh] .sv-foot-name::after{content:"●";color:#a3e635;font-size:12px;margin-inline-start:8px;vertical-align:super}
.sv-foot[data-theme=fresh] h3{color:#bef264;letter-spacing:.14em}
.sv-foot[data-theme=fresh] nav a{border-radius:999px;padding:7px 12px;margin-inline-start:-12px;width:fit-content}
.sv-foot[data-theme=fresh] nav a:hover{background:#65a30d;color:#fff}
.sv-foot[data-theme=fresh] form{background:#f7fee7;color:#1a2e05;border:2px dashed #65a30d;
 border-radius:38px 6px 38px 6px;padding:20px}
.sv-foot[data-theme=fresh] input{border:2px solid #d9f99d;border-radius:999px;padding:11px 16px;background:#fff;width:100%}
.sv-foot[data-theme=fresh] button{background:#65a30d;color:#fff;border-radius:999px;font-weight:800;padding:12px 22px;margin-top:10px}
.sv-foot[data-theme=fresh] .sv-foot-legal{border-top:2px dotted var(--foot-line)}
```
Scallop colour must follow `--foot-bg` override (mask uses background, so it does). If mask unsupported: flat top, no gap (`@supports not (mask:…)::before{display:none}` + `margin-top:0`).

## 5. Dark Luxe — noir, gold hairline, outlined giant name at base

Identity: near-black, champagne hairlines, letterspaced serif, centred. Giant name is a faint outline watermark *behind/below* legal row — opposite placement to Bold.

```css
.sv-foot[data-theme=luxe]{--foot-bg:#0d0d0d;--foot-fg:#f5f5f4;--foot-muted:#a8a29e;--foot-line:rgba(212,175,55,.35);
 border-top:1px solid #d4af37;text-align:center;position:relative}
.sv-foot[data-theme=luxe] .sv-foot-in{padding-block:72px 0;position:relative;z-index:1}
.sv-foot[data-theme=luxe] .sv-foot-name{font-family:'Playfair Display',Georgia,serif;font-size:clamp(28px,3.6vw,40px);
 letter-spacing:.34em;text-transform:uppercase;text-indent:.34em} /* optical centre */
.sv-foot[data-theme=luxe] .sv-foot-about{color:var(--foot-muted);max-width:50ch;margin:16px auto 0;line-height:1.85;font-size:14px}
.sv-foot[data-theme=luxe] .sv-foot-grid{display:flex;justify-content:center;flex-wrap:wrap;gap:28px clamp(36px,6vw,84px);margin-top:48px}
.sv-foot[data-theme=luxe] h3{color:#d4af37;letter-spacing:.32em;text-indent:.32em}
.sv-foot[data-theme=luxe] nav a{font-size:13.5px;letter-spacing:.08em;color:#e7e5e4;padding-block:6px}
.sv-foot[data-theme=luxe] nav a:hover{color:#d4af37}
.sv-foot[data-theme=luxe] form{max-width:480px;margin:44px auto 0;display:flex;border:1px solid var(--foot-line)}
.sv-foot[data-theme=luxe] input{flex:1;min-width:0;background:transparent;border:0;color:#f5f5f4;padding:14px 18px;text-align:start}
.sv-foot[data-theme=luxe] button{background:linear-gradient(135deg,#b8912f,#d4af37 55%,#f0d98c);color:#111;border:0;
 letter-spacing:.2em;text-transform:uppercase;font-size:11px;font-weight:700;padding-inline:24px}
.sv-foot[data-theme=luxe] .sv-foot-giant{font-family:'Playfair Display',Georgia,serif;font-size:clamp(64px,13vw,190px);
 line-height:.8;letter-spacing:.12em;text-transform:uppercase;white-space:nowrap;color:transparent;
 -webkit-text-stroke:1px rgba(212,175,55,.28);padding-top:36px;user-select:none;pointer-events:none}
.sv-foot[data-theme=luxe] .sv-foot-legal{justify-content:center}
```
Giant is decorative: `aria-hidden="true"`, real name stays in brand heading. No `-webkit-text-stroke` → fallback `color:rgba(212,175,55,.14)`.

## 6. Rose — blush gradient, lace edge, inset glass panel

Identity: soft romantic. Lace scallop top, pink gradient field, content inside one frosted glass panel (only theme with inset panel), heart separators in legal row, gradient pill button.

```css
.sv-foot[data-theme=rose]{--foot-bg:#fff1f6;--foot-fg:#500724;--foot-muted:#9d4a6b;--foot-line:rgba(157,23,77,.16);
 background:linear-gradient(180deg,#fff7fa,#ffe4ef 55%,#ffd3e4);margin-top:24px;position:relative}
.sv-foot[data-theme=rose]::before{content:"";position:absolute;inset-inline:0;top:-19px;height:20px;
 background:radial-gradient(circle at 10px 20px,#fff7fa 9px,transparent 10px) 0 0/20px 20px repeat-x} /* lace */
.sv-foot[data-theme=rose] .sv-foot-in{padding-block:44px 34px}
.sv-foot[data-theme=rose] .sv-foot-panel{background:rgba(255,255,255,.62);backdrop-filter:blur(14px);
 border:1px solid rgba(255,255,255,.9);border-radius:34px;box-shadow:0 24px 60px rgba(236,72,153,.18);
 padding:clamp(28px,4vw,48px)}
.sv-foot[data-theme=rose] .sv-foot-grid{display:grid;grid-template-columns:1.6fr repeat(4,1fr);gap:34px}
.sv-foot[data-theme=rose] .sv-foot-name{font-family:'Playfair Display',Georgia,serif;font-style:italic;
 font-size:clamp(28px,3.4vw,38px);color:#9d174d}
.sv-foot[data-theme=rose] h3{color:#ec4899;letter-spacing:.2em}
.sv-foot[data-theme=rose] nav a{font-size:14px;padding-block:6px;border-radius:999px}
.sv-foot[data-theme=rose] nav a:hover{color:#9d174d;text-decoration:underline wavy #f9a8d4 1.5px;text-underline-offset:5px}
.sv-foot[data-theme=rose] form{display:flex;gap:8px;margin-top:16px}
.sv-foot[data-theme=rose] input{flex:1;min-width:0;border:1.5px solid #fbcfe8;border-radius:999px;background:#fff;padding:12px 18px}
.sv-foot[data-theme=rose] button{background:linear-gradient(135deg,#ec4899,#9d174d);color:#fff;border:0;border-radius:999px;
 font-weight:700;padding:12px 22px;box-shadow:0 10px 24px rgba(236,72,153,.35)}
.sv-foot[data-theme=rose] .sv-foot-legal{border-top:1px solid var(--foot-line);justify-content:center;text-align:center}
.sv-foot[data-theme=rose] .sv-foot-legal>*+*::before{content:"♥";color:#f472b6;font-size:9px;margin-inline-end:22px;vertical-align:2px}
```
Seller `background` override replaces gradient (`background:var(--foot-bg)` when override set); lace colour then matches override. `backdrop-filter` unsupported → panel `background:rgba(255,255,255,.88)`.

---

## Distinctness check (no two alike)

| Theme | Field | Name treatment | Layout | Signature edge/detail |
|---|---|---|---|---|
| Minimal | white, none | small uppercase left | index grid | single black hairline |
| Bold | black slab | giant italic top | grid under name | hazard stripe, offset shadows |
| Elegant | ivory | centred serif | centred, vertical rules | double gold rule |
| Fresh | deep green | bold + lime dot | left grid | scallop top, dashed leaf card |
| Luxe | noir | letterspaced serif + outline giant base | centred flex | gold hairline, gold gradient button |
| Rose | blush gradient | italic serif pink | grid in glass panel | lace top, ♥ separators |

## Acceptance

- [ ] Each preset footer recognisable from screenshot alone (field + name + edge differ, not colour only).
- [ ] Full-bleed at 360 / 390 / 768 / 1280 / 1920px; no horizontal scroll; giant names clipped, not wrapped badly.
- [ ] Seller config respected: columns/menu, pages, contact, socials, newsletter on/off, copyright, powered-by, bg/text overrides.
- [ ] No personal/owner email, no owner-login, no empty columns/headings, no text beyond anatomy above.
- [ ] Keyboard focus visible; tap targets ≥44px mobile; RTL (Urdu) mirrors via logical properties; reduced-motion honoured.
