# 25 — Cart / Checkout / Account theming (trust & usability first)

Scope: how the 6 presets (minimal, bold, elegant, fresh, luxe, rose — `lib/themes.ts`)
and seller-custom colors may style cart drawer, cart page, checkout, confirmation,
track, and customer account. Spec only; no code in this file.

## 1. Current state (audited 2026-12-24)

- Layout already stamps the contract: `.sv-storefront.theme-{preset}.cardstyle-{style}.headerstyle-{style}`
  plus `--sv-accent/--sv-primary/--sv-surface/--sv-muted/--sv-button-text/--sv-radius`
  (`app/s/[storeSlug]/layout.tsx:41`), colors sanitized in `lib/theme-editor.ts`
  (`sanitizeColorsFonts`, `contrastRatio` already exists).
- **Checkout ignores the theme.** `checkout/checkout-glass.css` hardcodes light
  white glass + lime (`#65a30d/#84cc16`, text `#111827`) for every store: a Dark
  Luxe or Rose store visibly "leaves the shop" at the payment step — the worst
  possible place for a brand discontinuity (reads as a redirect/phishing page).
- Cart page has no scoped CSS; it inherits global `.btn` (purple `#6d28d9` hover,
  `app/globals.css:2`) and inline hex (`borderBottom:#f0eef7`, discount rows
  `color:#65a30d` in `components/storefront.tsx`). Cart drawer + trust badges +
  customer account modules likewise hardcode lime/amber glass
  (`cart-drawer.module.css`, `trust-badges.module.css`, `customer-account.module.css`).
- Good things to preserve: `TrustBadges` honesty rule (badge only if the method
  is actually enabled; no invented "secure checkout"/returns claims), place-order
  button carries the exact amount (`placeOrderAmount`/`placeOrderPayOnDelivery`),
  `aria-live` total + error, autocomplete attributes, 44px radio rows, sticky
  mobile place-order, reduced-motion block, checkout settings server-enforced
  (`lib/checkout-settings.ts` — theming must never re-hide what it enforces).

## 2. The one rule: expression dial

Theme personality is loudest where money is *considered*, quietest where money
is *committed*. Same tokens everywhere; only intensity changes.

| Surface | Dial | Theme may express | Theme must not |
|---|---|---|---|
| Cart drawer + cart page | Full | surface, radius, heading font, accent, borders/shadows, empty-state art | hide/reorder totals, shrink steppers, recolor Remove as primary |
| Checkout | Restrained | accent tint, radius (clamped), heading font, surface, selected-option ring | background patterns/gradients behind form, decorative borders (bold 3px+offset shadow), uppercase/italic labels, animation on totals or errors |
| Confirmation / track | Medium | success medallion in accent, surface, radius | imply payment received when state is `awaiting` (keep ✓/…/! semantics + `stateNote`) |
| Account (OTP, orders, wishlist, downloads, returns) | Medium | surface, radius, accent chips/avatar, status pill tints | recolor status meanings, hide expiry/limit states, decorative OTP boxes that break paste/autofill |

## 3. Token contract (no hardcoded hex in these surfaces)

Derive everything from layout vars; add semantic tokens computed once in layout
(or a `checkoutTokens(theme)` helper beside `sanitizeColorsFonts`):

```css
--sv-cta-bg        /* accent, contrast-corrected (see §4) */
--sv-cta-text      /* buttonText, or auto black/white */
--sv-field-bg      /* surface */
--sv-field-border  /* color-mix(in srgb, var(--sv-muted) 35%, var(--sv-surface)) */
--sv-selected-bg   /* color-mix(in srgb, var(--sv-accent) 8%, var(--sv-surface)) */
--sv-selected-ring /* accent at full strength, ≥3:1 vs surface */
--sv-hairline      /* color-mix(in srgb, var(--sv-muted) 18%, transparent) */
--sv-radius-field  /* clamp(8px, var(--sv-radius), 16px) — fresh/rose 34–38px pill fields look toy-like and clip text */
--sv-radius-card   /* clamp(10px, var(--sv-radius), 24px) */
--sv-success / --sv-danger / --sv-warning  /* FIXED platform semantics, never theme-derived */
```

- Success/danger/warning are platform constants (e.g. `#15803d/#b91c1c/#b45309`
  on light, lightened equivalents on dark surfaces via a `data-sv-dark` flag
  from background luminance). A Rose store's error must still read as error,
  not as brand pink; discount/loyalty/gift-card rows use `--sv-success`, not
  lime `#65a30d` and not accent.
- Replace every inline hex in `CartView`/`CheckoutForm` (`#f0eef7`, `#65a30d`)
  and module CSS lime with these tokens. `FreeShippingBar` already takes
  `accent` — switch it to `--sv-cta-bg` so the bar and CTA always match.
- Glass/blur: allowed on drawer + cart cards only where surface is light;
  checkout cards are solid `--sv-surface` (blur over patterned theme backgrounds
  kills field-border contrast and looks unstable while typing/scrolling).

## 4. Contrast guardrails (seller colors can't break checkout)

Run at theme-save (editor warning) **and** at render (silent correction), using
existing `contrastRatio()`:

- Body/label text vs surface ≥ 4.5:1; muted (totals captions, estimates) ≥ 4.5:1
  — muted is information here, not decoration. Placeholder ≥ 3:1 and never the
  only label.
- CTA text vs `--sv-cta-bg` ≥ 4.5:1. If seller accent fails with their
  `buttonText`, flip text to black/white whichever passes; if accent itself is
  too light vs surface (<3:1, e.g. Bold `#ffd400` on white), darken accent for
  CTA/ring only (keep bright accent for badges/decoration). Bold preset: CTA
  stays yellow with black text + black border — that already passes.
- Focus ring: 2px `--sv-selected-ring` + 2px offset, visible on every field,
  radio card, stepper, chip. Never `outline:none` without replacement
  (current `.sv-checkout .input:focus` shadow-only ring is too faint on tinted
  surfaces — keep shadow, add outline).
- Editor: when correction kicks in, show one plain line ("Button color adjusted
  for readability at checkout") — no silent brand change, no blocking save.

## 5. Per-preset expression at checkout

| Preset | Checkout look | Watch-out |
|---|---|---|
| minimal | white surface, hairlines, square-ish fields (radius clamp min 8px still), black CTA | don't let flatness erase field borders — `--sv-field-border` mandatory |
| bold | white surface, 2px black field borders, yellow CTA/black text, headings uppercase | no offset shadows, no skew, no striped bg behind form; labels sentence-case |
| elegant | ivory surface `#fffdf7`, gold ring, serif headings only | gold `#a67c2e` as small text fails 4.5:1 — gold for rings/rules, body stays `#2b2318`; labels sans |
| fresh | pale green tint surface, leaf-green CTA, rounded cards | radius clamp (38→16 fields); dotted stitching banned on form cards |
| luxe | **dark checkout**: `#1c1c1c` cards on `#111`, champagne ring, gold-gradient CTA w/ black text | fields must be visibly lighter than card; muted `#a8a29e` ok ≥4.5 on `#1c1c1c`; success/danger use dark variants; trust badges re-tinted, not white glass |
| rose | blush tint surface, deep-rose CTA `#9d174d`, pill CTA ok | accent pink `#ec4899` too light for CTA text/ring — use primary; no scallop/lace edges on form; error red must differ from brand rose (icon + text, not color alone) |

Account + cart follow the same table at medium/full dial (bold may keep offset
shadows on cart cards; luxe account cards dark; rose empty-cart may be cute —
checkout empty/closed states may not).

## 6. Trust rules (theming must never manufacture trust)

1. Badges only for enabled methods (keep `TrustBadges` contract); theme styles
   the chip, never adds claims. No SSL/secure/verified/returns badges, no fake
   payment-brand logos, no countdown/scarcity in cart or checkout.
2. Totals are plain and complete: subtotal, discount (code shown), loyalty,
   gift card (••last4), COD fee, tip, gift wrap, shipping (or Free), tax
   (label + rate + included/excluded), grand total — same order every theme,
   `font-variant-numeric: tabular-nums`, total row visually strongest element
   after CTA. Nothing fee-like may be muted below 4.5:1 or collapsed/hidden.
3. Place-order label always includes exact amount + method semantics
   ("Place order — Rs X" / pay-on-delivery variant). Disabled state must say
   why nearby (terms unchecked, COD min/max, no delivery to city, checkout
   closed) — theme may not fade disabled CTA below legibility or hide the reason.
4. Payment option cards: name + consequence in plain text (COD fee, bank
   details block, provider unavailable reason). Selected = ring + tint + radio
   filled (not color alone). Bank details/COD instructions in a calm
   `--sv-selected-bg` panel, monospace for account numbers, copy-friendly
   (selectable text, no image of details).
5. Store identity continuity: store name/logo + "Checkout" heading, back-to-cart
   link, and the same header/footer chrome as the shop (already via layout).
   No theme may strip chrome at checkout to look like a payment gateway.
6. Errors: summary at top (`role=alert`, keep) + field-level message + red
   border + icon; focus moves to first invalid field. Success/notice
   (`checkoutNotice`) styled as info, not success-green, unless it is one.
7. OTP/account: "no password needed" explanation stays; code input keeps
   `autocomplete=one-time-code`, single field (paste-friendly), resend cooldown
   visible. Sign-out and destructive actions (clear cart, remove, wishlist
   remove) never styled as primary CTA; clear-cart keeps danger outline +
   undo where drawer already provides it.

## 7. Usability invariants (all themes, all viewports)

- Touch targets ≥44px (steppers, radios, chips, remove); quantity input ≥44px
  tall; inputs `font-size ≥16px` (no iOS zoom), labels always visible above
  fields, required vs optional in text (existing pattern), autocomplete/inputMode
  attributes untouched by theming.
- Layout: desktop form + sticky summary card (keep `top:88px`); mobile single
  column, summary collapsible but total + CTA sticky bottom with
  `env(safe-area-inset-bottom)` padding, never covering the last field or the
  WhatsApp button (hide/offset WhatsApp on checkout — it overlaps sticky CTA).
- No layout shift when totals recalc (reserve rows / min-height), no animated
  number counting on money, transitions ≤200ms on selection/hover only,
  `prefers-reduced-motion` kills entrance animations (keep existing block,
  extend to cart/account modules).
- RTL/Urdu: logical properties (`margin-inline-start`, `text-align:start`),
  `<bdi>` around money (already present — keep in every new row), Nastaliq
  line-height bump for labels; theme heading fonts never apply to Urdu labels.
- Long content: product titles/variants wrap (`overflow-wrap:anywhere` in
  drawer already), prices never wrap mid-number (`white-space:nowrap` +
  tabular), summary rows stack label-over-amount under 360px instead of
  squeezing.

## 8. Implementation shape (for the integrating agent)

1. `lib/theme-editor.ts`: add token derivation + contrast correction (§3–4),
   exported for layout; unit-check the 6 presets + 8 palettes pass §4.
2. `app/s/[storeSlug]/layout.tsx`: stamp semantic tokens + `data-sv-dark`.
3. Replace `checkout-glass.css` with token-based `checkout.css` scoped
   `.sv-checkout`; add `.sv-cart` / `.sv-account` scopes (page wrappers in
   `cart/page.tsx`, `account/page.tsx` — currently bare `<div>`/component).
4. De-hex: `components/storefront.tsx` inline styles, `cart-drawer.module.css`,
   `trust-badges.module.css`, `customer-account.module.css`,
   `checkout-estimated-total.module.css`, confirmation page inline styles.
5. Preset checkout overrides live with other preset CSS in `app/globals.css`
   under `.theme-{preset} .sv-checkout …`, restrained-dial only (§5).
6. No changes to: field order, checkout settings enforcement, payment logic,
   cart storage keys, OTP flow. Theming is CSS + token derivation only.

## 9. QA matrix / acceptance

- 6 presets × {drawer, cart, checkout, confirmation, account-signed-out,
  account-signed-in} × {360×740, 390×844, 1280} × {empty, 1 item, many items,
  discount+gift+loyalty applied, COD blocked, no-delivery city, terms required,
  error submit, dark luxe, Urdu RTL}.
- Contrast script over presets + palettes + 3 adversarial seller colors
  (near-white accent, accent = background, muted = surface) — all §4 floors pass
  after correction, editor warning shown.
- Keyboard-only checkout completion; focus visible at every step; screen reader
  hears total change + error summary.
- Acceptance: a shopper moving shop → cart → checkout → confirmation never sees
  a surface that looks like a different business; no fee/total/reason is ever
  hidden, faded, or recolored by theme; every preset is recognizably itself
  at cart and recognizably *calm* at checkout.
