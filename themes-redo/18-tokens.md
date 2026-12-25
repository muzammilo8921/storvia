# Storvia Themes Redo — 18. Design Tokens

Scope: palette, typography, radius, and button tokens for the nine themes
`zero`, `minimal`, `bold`, `elegant`, `fresh`, `luxe`, `rose`, `market`,
`studio`. This is a token specification only — it changes no shared code.
Apply a theme by setting `data-theme="<name>"` on the storefront root; every
theme exposes the **same token names**, so components never branch on theme.

## 1. Token contract (identical names in every theme)

```css
--color-bg            /* page background */
--color-surface       /* cards, panels, header */
--color-surface-2     /* inset / alternate section background */
--color-text          /* primary text */
--color-muted         /* secondary text — still AA on bg and surface */
--color-border        /* decorative hairlines only (see §3) */
--color-border-strong /* inputs, secondary buttons, dividers that carry meaning */
--color-accent        /* primary action / link colour */
--color-accent-hover
--color-on-accent     /* text/icon on --color-accent */
--color-accent-soft   /* badge / chip / selected background; pair with --color-text */
--color-focus         /* focus ring */
--font-display, --font-body
--radius-sm, --radius-md, --radius-lg, --radius-xl, --radius-pill
--btn-radius, --btn-height, --btn-padding-x, --btn-font-size,
--btn-font-weight, --btn-letter-spacing, --btn-text-transform,
--btn-border-width, --btn-shadow, --btn-shadow-hover
```

Rules for implementers:

- Never hard-code a hex in a component; if a colour is missing, add a token
  to all nine themes, not a one-off value.
- Text on `--color-accent-soft` is always `--color-text`, never the accent.
- Gradients (studio, rose) are decoration only. Text and buttons always sit
  on the solid `--color-accent` so the contrast figures below hold.
- Seller customisation may override `--color-accent` only; the platform must
  then recompute `--color-on-accent` (black or white, whichever passes AA)
  and reject an accent that fails 4.5:1 against both.

## 2. Shared scale (all themes)

Typography sizes are shared; only family, weight, tracking, and case vary.

| Token | Size / line-height | Use |
|---|---|---|
| `--text-display` | `clamp(2.5rem, 6vw, 4.5rem)` / 1.05 | hero headline |
| `--text-h1` | `clamp(2rem, 4vw, 3rem)` / 1.1 | page title |
| `--text-h2` | `clamp(1.5rem, 3vw, 2.25rem)` / 1.15 | section title |
| `--text-h3` | `1.25rem` / 1.3 | card title |
| `--text-body` | `1rem` / 1.6 | body copy |
| `--text-small` | `0.875rem` / 1.5 | meta, captions |
| `--text-price` | `1.125rem` / 1.3, weight 700 | prices (tabular-nums) |

- Load at most two families per theme, `font-display: swap`, weights listed
  per theme only. Every stack ends in a system fallback so first paint never
  waits on a webfont.
- Prices, quantities, and totals: `font-variant-numeric: tabular-nums`.

Button anatomy (shared; per-theme values in §5):

| Size | Height | Padding-x | Font |
|---|---|---|---|
| sm | 36px | 14px | 0.8125rem |
| md (default) | 44px (`--btn-height`) | `--btn-padding-x` | `--btn-font-size` |
| lg | 52px | 32px | 1rem |

- Minimum touch target 44×44px (sm is desktop/dense-admin only).
- Primary: `background: var(--color-accent)`, `color: var(--color-on-accent)`,
  border `var(--btn-border-width) solid transparent` (bold/luxe use a visible
  border colour instead — see their blocks), hover `--color-accent-hover`,
  active: same as hover + `translateY(1px)` (bold: shadow collapses instead).
- Secondary: `background: var(--color-surface)`, `color: var(--color-text)`,
  `border: 1px solid var(--color-border-strong)`; hover
  `background: var(--color-surface-2)`.
- Ghost/link: transparent, `color: var(--color-accent)`, underline on hover.
  Accent-on-bg contrast is ≥ 4.69:1 in every theme, so ghost buttons and
  inline links pass AA as normal text.
- Focus (all variants): `outline: 2px solid var(--color-focus);
  outline-offset: 2px`. Never remove it; `--color-focus` is ≥ 4.69:1 on bg.
- Disabled: `opacity: .45; cursor: not-allowed`, no hover change. Keep the
  label readable — do not also switch it to `--color-muted`.
- Transition: `background-color, box-shadow, transform 160ms ease`;
  honour `prefers-reduced-motion` by dropping transform/shadow animation.

## 3. Contrast method and rules

Ratios below are WCAG 2.1 relative-luminance contrast, computed from the hex
values in this file. Targets: normal text ≥ 4.5:1 (AA), large text and
non-text UI (focus ring, input borders) ≥ 3:1.

- Every theme passes AA for text/bg, muted/bg, muted/surface,
  on-accent/accent, on-accent/accent-hover, and accent/bg (links/ghost).
- `--color-border` is a decorative hairline (1.16–1.92:1, except bold where it
  is the design itself at 17.74:1). It must never be the only cue for an
  input, button, selected state, or table structure — use
  `--color-border-strong` (≥ 4.55:1 on bg in every theme) for those.
- Placeholder text uses `--color-muted`, not a lighter grey.
- Sale/success text: `#B91C1C` / `#15803D` on light surfaces (6.47:1 /
  5.02:1 on white); on luxe use `#FCA5A5` / `#86EFAC` on `--color-bg`.
  Never signal sale/stock state by colour alone — keep the label text.

## 4. At-a-glance comparison

| Theme | Mood | bg | accent | Display font | Card radius | Button |
|---|---|---|---|---|---|---|
| zero | neutral, no colour | `#FFFFFF` | `#09090B` | Inter | 12px | 8px, flat black |
| minimal | warm, quiet, airy | `#FAFAF8` | `#292524` | Inter (500) | 20px | pill, flat |
| bold | loud, neo-brutalist | `#FFFFFF` | `#DC2626` | Archivo 800 caps | 4px, 2px border | 4px, hard shadow |
| elegant | ivory + antique gold | `#FDFBF7` | `#8A6D3B` | Playfair Display | 8px | 2px, tracked caps |
| fresh | green, rounded, friendly | `#F0FDF4` | `#15803D` | Nunito 800 | 24px | pill, soft shadow |
| luxe | dark, champagne gold | `#0C0A09` | `#C9A86A` | Playfair Display caps | 4px | 0px, tracked caps |
| rose | blush, romantic | `#FFF7F8` | `#BE123C` | Fraunces | 28px | pill, soft shadow |
| market | dense commerce | `#F8FAFC` | `#C2410C` | Inter 700 | 10px | 10px, flat |
| studio | creative violet | `#FAFAFF` | `#6D28D9` | Space Grotesk | 16px | 12px, offset shadow |

---

## 5. Themes

### 5.1 zero — colourless baseline

Intent: pure black/white/grey. The default for sellers who bring their own
product photography; nothing in the chrome competes with it.

```css
[data-theme="zero"] {
  --color-bg: #FFFFFF;        --color-surface: #FFFFFF;
  --color-surface-2: #F4F4F5; --color-text: #09090B;
  --color-muted: #52525B;     --color-border: #E4E4E7;
  --color-border-strong: #71717A;
  --color-accent: #09090B;    --color-accent-hover: #27272A;
  --color-on-accent: #FFFFFF; --color-accent-soft: #F4F4F5;
  --color-focus: #09090B;
  --font-display: "Inter", system-ui, sans-serif;
  --font-body: "Inter", system-ui, sans-serif;
  --radius-sm: 6px; --radius-md: 8px; --radius-lg: 12px;
  --radius-xl: 16px; --radius-pill: 999px;
  --btn-radius: 8px; --btn-height: 44px; --btn-padding-x: 22px;
  --btn-font-size: 0.9375rem; --btn-font-weight: 600;
  --btn-letter-spacing: 0; --btn-text-transform: none;
  --btn-border-width: 1px; --btn-shadow: none; --btn-shadow-hover: none;
}
```

- Type: Inter 400/500/600/700; display weight 700, tracking `-0.02em`;
  eyebrow labels 0.75rem, weight 600, tracking `0.08em`, uppercase, muted.
- Radius: cards `--radius-lg`, inputs `--radius-md`, images `--radius-lg`,
  chips `--radius-pill`. No shadows anywhere; separation by border/surface-2.
- Buttons: flat black primary, white secondary with border-strong, ghost is
  underlined black text. Hover only lightens the black — no lift.

Contrast: text/bg **19.90**, muted/bg **7.73**, muted/surface **7.73**,
on-accent/accent **19.90**, on-accent/hover **14.89**, accent/bg **19.90**,
text/accent-soft **18.10**, border-strong/bg **4.83**. All AA; text pairs AAA.

### 5.2 minimal — warm and quiet

Intent: warm off-white, stone neutrals, generous whitespace, light heading
weights. For home, skincare, stationery, slow-living brands.

```css
[data-theme="minimal"] {
  --color-bg: #FAFAF8;        --color-surface: #FFFFFF;
  --color-surface-2: #F1EFE9; --color-text: #1C1917;
  --color-muted: #57534E;     --color-border: #E7E5E4;
  --color-border-strong: #78716C;
  --color-accent: #292524;    --color-accent-hover: #44403C;
  --color-on-accent: #FFFFFF; --color-accent-soft: #E7E5E4;
  --color-focus: #292524;
  --font-display: "Inter", system-ui, sans-serif;
  --font-body: "Inter", system-ui, sans-serif;
  --radius-sm: 10px; --radius-md: 14px; --radius-lg: 20px;
  --radius-xl: 28px; --radius-pill: 999px;
  --btn-radius: 999px; --btn-height: 46px; --btn-padding-x: 28px;
  --btn-font-size: 0.9375rem; --btn-font-weight: 500;
  --btn-letter-spacing: 0.01em; --btn-text-transform: none;
  --btn-border-width: 1px; --btn-shadow: none; --btn-shadow-hover: none;
}
```

- Type: Inter 400/500/600; display weight **500**, tracking `-0.015em`,
  line-height 1.15 (calmer than the shared scale); body 400. Sentence case
  everywhere, including buttons.
- Radius: cards `--radius-lg` (20px), images `--radius-lg`, inputs
  `--radius-md`, buttons/chips pill. Shadow: none; cards sit on bg with a
  hairline border, or on surface-2 sections with no border.
- Buttons: pill, stone-black primary; secondary is transparent with
  border-strong (not white-filled) to keep the airy feel; ghost muted→text
  on hover with underline.

Contrast: text/bg **16.73**, text/surface **17.49**, muted/bg **7.30**,
muted/surface **7.63**, on-accent/accent **15.17**, on-accent/hover **10.27**,
accent/bg **14.52**, text/accent-soft **13.93**, border-strong/bg **4.59**.
All AA; text pairs AAA.

### 5.3 bold — loud, neo-brutalist

Intent: thick black borders, hard offset shadows, signal red, highlight
yellow. For streetwear, drops, youth brands. Yellow `#FACC15` is a highlight/
badge fill only, always with `#111827` text (11.58:1) — never white text,
never a button background for the primary action.

```css
[data-theme="bold"] {
  --color-bg: #FFFFFF;        --color-surface: #FFFFFF;
  --color-surface-2: #FEF9C3; --color-text: #111827;
  --color-muted: #374151;     --color-border: #111827;
  --color-border-strong: #111827;
  --color-accent: #DC2626;    --color-accent-hover: #B91C1C;
  --color-on-accent: #FFFFFF; --color-accent-soft: #FEE2E2;
  --color-focus: #111827;
  --font-display: "Archivo", "Inter", system-ui, sans-serif;
  --font-body: "Inter", system-ui, sans-serif;
  --radius-sm: 0px; --radius-md: 4px; --radius-lg: 4px;
  --radius-xl: 8px; --radius-pill: 999px;
  --btn-radius: 4px; --btn-height: 48px; --btn-padding-x: 26px;
  --btn-font-size: 0.9375rem; --btn-font-weight: 800;
  --btn-letter-spacing: 0.04em; --btn-text-transform: uppercase;
  --btn-border-width: 2px;
  --btn-shadow: 4px 4px 0 #111827; --btn-shadow-hover: 2px 2px 0 #111827;
}
```

- Type: Archivo 700/800/900 display, uppercase, tracking `-0.01em`,
  line-height 1.0; Inter 400/600/700 body. Prices Archivo 800.
- Radius: near-square everywhere; cards 4px with `2px solid --color-border`
  and `box-shadow: 6px 6px 0 #111827`; inputs 4px, 2px border. Chips may be
  pill with 2px border. Surface-2 (pale yellow) for promo strips.
- Buttons: red primary with 2px black border + hard shadow; hover shifts
  `translate(2px,2px)` as the shadow shrinks to `--btn-shadow-hover`; active
  `translate(4px,4px)`, shadow none. Secondary: white fill, same border/
  shadow. Ghost: black uppercase text, 3px red underline offset 4px.

Contrast: text/bg **17.74**, muted/bg **10.31**, on-accent/accent **4.83**,
on-accent/hover **6.47**, accent/bg **4.83**, text/accent-soft **14.52**,
text/yellow `#FACC15` **11.58**, border/bg **17.74**. All AA (primary button
is the tightest pair — do not lighten the red).

### 5.4 elegant — ivory and antique gold

Intent: serif display, hairlines, small tracked-caps labels. For jewellery,
bridal, fragrance, premium homeware. Gold is used dark (`#8A6D3B`) so it can
carry text and buttons, not just decoration.

```css
[data-theme="elegant"] {
  --color-bg: #FDFBF7;        --color-surface: #FFFFFF;
  --color-surface-2: #F5F0E6; --color-text: #1F1B16;
  --color-muted: #6B6257;     --color-border: #E8DFD0;
  --color-border-strong: #8A6D3B;
  --color-accent: #8A6D3B;    --color-accent-hover: #755A2E;
  --color-on-accent: #FFFFFF; --color-accent-soft: #F3EAD3;
  --color-focus: #8A6D3B;
  --font-display: "Playfair Display", Georgia, serif;
  --font-body: "Jost", "Inter", system-ui, sans-serif;
  --radius-sm: 2px; --radius-md: 4px; --radius-lg: 8px;
  --radius-xl: 12px; --radius-pill: 999px;
  --btn-radius: 2px; --btn-height: 46px; --btn-padding-x: 30px;
  --btn-font-size: 0.8125rem; --btn-font-weight: 600;
  --btn-letter-spacing: 0.14em; --btn-text-transform: uppercase;
  --btn-border-width: 1px; --btn-shadow: none; --btn-shadow-hover: none;
}
```

- Type: Playfair Display 500/600 display, tracking `0`, line-height 1.15;
  italic Playfair for pull-quotes only. Jost 400/500 body. Eyebrows/buttons
  tracked caps in accent or muted.
- Radius: restrained — cards 8px, images 4px (or 0 for full-bleed), inputs
  2px. Shadow: `0 1px 2px rgb(31 27 22 / .04)` at most; prefer hairlines.
- Buttons: gold primary, small tracked caps; secondary transparent with
  1px gold border and gold text (accent/bg 4.69:1 passes AA), hover fills
  accent-soft; ghost gold text with hairline underline.

Contrast: text/bg **16.56**, text/surface **17.12**, muted/bg **5.79**,
muted/surface **5.98**, on-accent/accent **4.85**, on-accent/hover **6.45**,
accent/bg **4.69**, text/accent-soft **14.28**, border-strong/bg **4.69**.
All AA (accent pairs are the tightest — do not lighten the gold).

### 5.5 fresh — green and rounded

Intent: organic, friendly, soft. For food, grocery, plants, wellness,
kids. Rounded everything; the only theme where display type is rounded sans.

```css
[data-theme="fresh"] {
  --color-bg: #F0FDF4;        --color-surface: #FFFFFF;
  --color-surface-2: #DCFCE7; --color-text: #052E16;
  --color-muted: #365314;     --color-border: #BBF7D0;
  --color-border-strong: #15803D;
  --color-accent: #15803D;    --color-accent-hover: #166534;
  --color-on-accent: #FFFFFF; --color-accent-soft: #DCFCE7;
  --color-focus: #15803D;
  --font-display: "Nunito", "Inter", system-ui, sans-serif;
  --font-body: "Nunito Sans", "Inter", system-ui, sans-serif;
  --radius-sm: 12px; --radius-md: 16px; --radius-lg: 24px;
  --radius-xl: 32px; --radius-pill: 999px;
  --btn-radius: 999px; --btn-height: 48px; --btn-padding-x: 28px;
  --btn-font-size: 1rem; --btn-font-weight: 800;
  --btn-letter-spacing: 0; --btn-text-transform: none;
  --btn-border-width: 1px;
  --btn-shadow: 0 6px 16px rgb(21 128 61 / .25);
  --btn-shadow-hover: 0 8px 20px rgb(21 128 61 / .30);
}
```

- Type: Nunito 700/800/900 display, tracking `-0.01em`; Nunito Sans
  400/600/700 body. Sentence case; friendly microcopy fits this theme.
- Radius: cards 24px, images 24px, inputs 16px, buttons/chips pill.
  Card shadow `0 2px 12px rgb(5 46 22 / .06)`; sections alternate bg /
  surface-2 with `--radius-xl` inset panels.
- Buttons: pill green primary with soft green shadow, hover darkens and
  lifts `translateY(-1px)`; secondary white with border-strong green text
  `#166534`; ghost green text, underline on hover. Quantity steppers pill.

Contrast: text/bg **14.24**, text/surface **14.91**, muted/bg **8.34**,
muted/surface **8.73**, on-accent/accent **5.02**, on-accent/hover **7.13**,
accent/bg **4.79**, text/accent-soft **13.57**, border-strong/bg **4.79**.
All AA.

### 5.6 luxe — dark with champagne gold

Intent: near-black ground, champagne accent, serif caps, square corners.
For watches, perfume, premium fashion. The only dark theme — check imagery
and third-party widgets (maps, payment frames) against the dark surface.

```css
[data-theme="luxe"] {
  --color-bg: #0C0A09;        --color-surface: #1C1917;
  --color-surface-2: #292524; --color-text: #FAFAF9;
  --color-muted: #D6D3D1;     --color-border: #44403C;
  --color-border-strong: #A8A29E;
  --color-accent: #C9A86A;    --color-accent-hover: #D8BC82;
  --color-on-accent: #1C1917; --color-accent-soft: #292524;
  --color-focus: #C9A86A;
  --font-display: "Playfair Display", Georgia, serif;
  --font-body: "Inter", system-ui, sans-serif;
  --radius-sm: 0px; --radius-md: 2px; --radius-lg: 4px;
  --radius-xl: 8px; --radius-pill: 999px;
  --btn-radius: 0px; --btn-height: 48px; --btn-padding-x: 32px;
  --btn-font-size: 0.8125rem; --btn-font-weight: 600;
  --btn-letter-spacing: 0.16em; --btn-text-transform: uppercase;
  --btn-border-width: 1px; --btn-shadow: none; --btn-shadow-hover: none;
}
```

- Type: Playfair Display 500/600 display; hero may be uppercase with
  tracking `0.06em`. Inter 400/500 body; eyebrows tracked caps in accent.
  Body text is `--color-text`; `--color-muted` is still 11.74:1 on surface,
  so it is safe for long copy, not just captions.
- Radius: square buttons/inputs, cards 4px, images 2px. No shadows —
  elevation is surface → surface-2 plus hairline border. Optional 1px gold
  rule under section titles (`--color-accent`, decorative).
- Buttons: champagne primary with near-black text, square, tracked caps;
  hover lightens to `--color-accent-hover` (contrast rises, see below).
  Secondary: transparent, 1px champagne border, champagne text, hover fills
  surface-2. Ghost: champagne text, underline on hover. Inputs: surface
  fill, border-strong, text `--color-text`.

Contrast: text/bg **18.92**, text/surface **16.74**, muted/bg **13.26**,
muted/surface **11.74**, on-accent/accent **7.74**, on-accent/hover **9.52**,
accent/bg **8.74**, text/accent-soft **14.52**, border-strong/bg **7.83**.
All AA; most pairs AAA. Do not put white text on the champagne accent
(≈2.2:1 — fails); on-accent is always the near-black.

### 5.7 rose — blush and deep rose

Intent: soft pink ground, deep rose action colour, serif display with
rounded cards. For beauty, gifts, flowers, occasion wear. The accent is
deliberately deep (`#BE123C`) — pastel pink buttons with white text fail AA
and are not used anywhere in this theme.

```css
[data-theme="rose"] {
  --color-bg: #FFF7F8;        --color-surface: #FFFFFF;
  --color-surface-2: #FFE4E6; --color-text: #4C0519;
  --color-muted: #8A3A4F;     --color-border: #FECDD3;
  --color-border-strong: #BE123C;
  --color-accent: #BE123C;    --color-accent-hover: #9F1239;
  --color-on-accent: #FFFFFF; --color-accent-soft: #FFE4E6;
  --color-focus: #BE123C;
  --font-display: "Fraunces", Georgia, serif;
  --font-body: "Nunito Sans", "Inter", system-ui, sans-serif;
  --radius-sm: 14px; --radius-md: 20px; --radius-lg: 28px;
  --radius-xl: 36px; --radius-pill: 999px;
  --btn-radius: 999px; --btn-height: 48px; --btn-padding-x: 30px;
  --btn-font-size: 0.9375rem; --btn-font-weight: 700;
  --btn-letter-spacing: 0.01em; --btn-text-transform: none;
  --btn-border-width: 1px;
  --btn-shadow: 0 6px 18px rgb(190 18 60 / .22);
  --btn-shadow-hover: 0 8px 22px rgb(190 18 60 / .28);
}
```

- Type: Fraunces 500/600 display (soft optical sizes), tracking `-0.01em`;
  Nunito Sans 400/600/700 body. Italic Fraunces for gift messages/quotes.
- Radius: the roundest theme — cards 28px, images 20px, inputs 20px,
  buttons/chips pill. Card shadow `0 4px 20px rgb(76 5 25 / .06)`;
  surface-2 for gift/occasion panels.
- Buttons: pill deep-rose primary with soft rose shadow, hover darkens +
  `translateY(-1px)`; secondary white with border-strong and rose text;
  ghost rose text, underline on hover. Badges: accent-soft fill, text colour.

Contrast: text/bg **14.83**, text/surface **15.64**, muted/bg **7.11**,
muted/surface **7.50**, on-accent/accent **6.29**, on-accent/hover **8.02**,
accent/bg **5.96**, text/accent-soft **13.02**, border-strong/bg **5.96**.
All AA.

### 5.8 market — dense, deal-driven commerce

Intent: marketplace density — compact cards, strong prices, orange action,
teal secondary (`#0F766E`, white text 5.47:1) for "add"/utility actions,
green price/success `#15803D` (5.02:1 on white), red sale `#DC2626`
(4.83:1 on white). For general stores, electronics, multi-category sellers.

```css
[data-theme="market"] {
  --color-bg: #F8FAFC;        --color-surface: #FFFFFF;
  --color-surface-2: #FFEDD5; --color-text: #0F172A;
  --color-muted: #475569;     --color-border: #CBD5E1;
  --color-border-strong: #64748B;
  --color-accent: #C2410C;    --color-accent-hover: #9A3412;
  --color-on-accent: #FFFFFF; --color-accent-soft: #FFEDD5;
  --color-focus: #C2410C;
  --font-display: "Inter", system-ui, sans-serif;
  --font-body: "Inter", system-ui, sans-serif;
  --radius-sm: 6px; --radius-md: 8px; --radius-lg: 10px;
  --radius-xl: 14px; --radius-pill: 999px;
  --btn-radius: 10px; --btn-height: 44px; --btn-padding-x: 20px;
  --btn-font-size: 0.9375rem; --btn-font-weight: 700;
  --btn-letter-spacing: 0; --btn-text-transform: none;
  --btn-border-width: 1px; --btn-shadow: none; --btn-shadow-hover: none;
}
```

- Type: Inter 400/600/700/800; display weight 800, tracking `-0.02em`;
  body line-height 1.5 (denser than shared 1.6). Prices `--text-price`
  weight 800; strikethrough compare-at price in muted. Badges 0.6875rem,
  weight 700, uppercase.
- Radius: cards 10px, images 8px, inputs 8px, buttons 10px, chips pill.
  Card shadow `0 1px 3px rgb(15 23 42 / .08)`, hover `0 4px 14px
  rgb(15 23 42 / .12)` — hover shadow only on pointer-fine devices.
- Buttons: orange primary ("Buy now"), teal secondary fill `#0F766E` with
  white text ("Add to cart") — market is the one theme whose secondary is a
  filled colour; outline secondary (border-strong) for tertiary actions.
  Ghost orange text. Sticky mobile buy-bar uses primary at lg height.
  Note: brighter orange `#EA580C` with white text is ≈3.5:1 and must not be
  substituted for the accent.

Contrast: text/bg **17.06**, text/surface **17.85**, muted/bg **7.24**,
muted/surface **7.58**, on-accent/accent **5.18**, on-accent/hover **7.31**,
accent/bg **4.95**, text/accent-soft **15.58**, border-strong/bg **4.55**,
white/teal `#0F766E` **5.47**. All AA.

### 5.9 studio — creative violet

Intent: design-studio feel — grotesque display type, violet accent, offset
shadow, slightly asymmetric corners on media. For art, prints, fashion
labels, digital goods. A violet→fuchsia gradient may decorate hero
backgrounds/badges, but buttons and text always use solid `--color-accent`.

```css
[data-theme="studio"] {
  --color-bg: #FAFAFF;        --color-surface: #FFFFFF;
  --color-surface-2: #EDE9FE; --color-text: #1E1B4B;
  --color-muted: #433D5E;     --color-border: #DDD6FE;
  --color-border-strong: #7C3AED;
  --color-accent: #6D28D9;    --color-accent-hover: #5B21B6;
  --color-on-accent: #FFFFFF; --color-accent-soft: #EDE9FE;
  --color-focus: #6D28D9;
  --font-display: "Space Grotesk", "Inter", system-ui, sans-serif;
  --font-body: "Inter", system-ui, sans-serif;
  --radius-sm: 8px; --radius-md: 12px; --radius-lg: 16px;
  --radius-xl: 24px; --radius-pill: 999px;
  --btn-radius: 12px; --btn-height: 46px; --btn-padding-x: 26px;
  --btn-font-size: 0.9375rem; --btn-font-weight: 700;
  --btn-letter-spacing: 0.01em; --btn-text-transform: none;
  --btn-border-width: 1px;
  --btn-shadow: 0 8px 20px rgb(109 40 217 / .25);
  --btn-shadow-hover: 0 10px 24px rgb(109 40 217 / .32);
}
```

- Type: Space Grotesk 500/700 display, tracking `-0.02em`; Inter
  400/500/600 body. Mono accents (prices/SKUs/eyebrows) may use
  `ui-monospace, "SF Mono", monospace` at 0.8125rem — no extra webfont.
- Radius: cards 16px, inputs 12px, buttons 12px, chips pill; product media
  may use asymmetric `border-radius: 16px 16px 16px 4px` as the signature
  detail (media only, never on text containers or focusable elements).
  Card shadow `0 2px 16px rgb(30 27 75 / .07)`.
- Buttons: violet primary with soft violet shadow, hover darkens +
  `translateY(-1px)`; secondary white with border-strong and violet text;
  ghost violet text, underline on hover.

Contrast: text/bg **15.36**, text/surface **15.99**, muted/bg **9.76**,
muted/surface **10.16**, on-accent/accent **7.10**, on-accent/hover **8.98**,
accent/bg **6.83**, text/accent-soft **13.47**, border-strong/bg **5.48**.
All AA.

---

## 6. Implementation checklist

1. One `[data-theme="…"]` block per theme containing exactly the tokens in
   §1 — no extra component selectors in the token layer.
2. Components reference tokens only; grep for hex values outside the token
   blocks should return nothing except the documented market teal/price/sale
   colours and bold yellow, which should also become tokens
   (`--color-secondary`, `--color-highlight`) if a second theme needs them.
3. Verify each theme at 360px and 1280px: hero, product grid, product page,
   cart drawer, checkout form (inputs use border-strong + focus ring),
   badges, sale price, disabled button, footer.
4. Keyboard pass per theme: focus ring visible on bg, surface, and
   surface-2; luxe ring is champagne on near-black (8.74:1).
5. If a seller overrides the accent, recompute on-accent and re-check the
   three accent pairs (on-accent/accent, accent/bg, focus/bg) before saving.
