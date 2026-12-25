# 22 — Theme editor / owner catalog integration for new keys + versioning

Read-only inspection, 2026-12-24. No shared files edited. Scope: how new/redesigned
theme keys flow through the seller editor, the owner catalog, and the three
version systems, and what must change together so a new key never silently
degrades to Minimal.

## 1. Current architecture (verified in code)

### Source of truth — one small file, untyped tokens
- `lib/themes.ts` (9 lines): `THEME_PRESETS` = 6 builtins
  (`minimal, bold, elegant, fresh, luxe, rose`), each
  `{key, name, desc, theme:any}` where `theme` carries only
  `preset, primary, accent, background, text, font, headerStyle, cardStyle,
  radius, heroImage`. No `surface/buttonText/muted/headingFont`/sizes — those
  exist in `defaultTheme` (`lib/utils.ts:6`, preset `minimal`) and in the
  editor (`lib/theme-editor.ts` `COLOR_FIELDS`/`FONT_OPTIONS`), but presets
  don't set them.
- Storefront identity is the CSS class `theme-<preset>`:
  `app/s/[storeSlug]/layout.tsx:41` (every page) and editor preview
  `components/shopify-theme-editor.tsx:1195`. The actual per-theme CSS
  (`.theme-minimal` … `.theme-rose`, 3,541 lines) lives in
  `app/s/[storeSlug]/full-themes.css`, imported only by the storefront home
  page and by the editor — other storefront pages get the class but not the
  stylesheet.

### Owner catalog — JSON doc, no table, defaults only
- `lib/owner-themes.ts`: builtins from `THEME_PRESETS` merged with one
  `PlatformSetting[key=owner_themes_catalog]` JSON doc
  `{custom[], overrides{}, disabled[], defaultKey='minimal', versions{}}`.
  No Prisma schema change is needed to add builtin keys or fields.
- `themeTokensSchema` (zod) is the choke point: exactly 8 fields
  (`primary, accent, background, text, font, headerStyle∈4, cardStyle∈4,
  radius 0–40`). Zod strips unknown keys, so **any extra token added to a
  preset in `lib/themes.ts` is silently dropped** on every owner-catalog path
  (`getOwnerThemes`, `getOwnerThemeByKey`, create/update/duplicate). Only
  `heroImage` is re-attached afterwards, in `getEnabledThemePresets()`, by
  looking the key up in `THEME_PRESETS` (fallback `/themes/minimal.webp` —
  owner-custom themes therefore always get the Minimal hero).
- Owner edits defaults only, by design: `assignThemeToStore` always refuses;
  update/reset bump `versions[key]`, toggle/setDefault do not. Usage stats
  count stores by the `preset` string inside `Store.theme` JSON.
- Owner UI `components/owner-themes.tsx` + `app/owner/themes/page.tsx` +
  `app/api/owner/themes/route.ts` (actions create/update/duplicate/delete/
  toggle/setDefault/reset/assign). Form edits only 4 colors + font (its own
  6-font list, vs 16 in `FONT_OPTIONS`) + header/card/radius. Preview:
  hardcoded key list → static `/themes/preview-<key>.webp`; anything else gets
  a token mock. Note: while editing a builtin, `Preview` receives
  `preset: editing`, so it shows the static screenshot, **not** the live edits.

### Seller editor
- `app/dashboard/[storeSlug]/theme/page.tsx` loads
  `getEnabledThemePresets()` (owner-enabled only) and passes `presets` to
  `ShopifyThemeEditor`; if that call fails/returns empty the editor falls back
  to raw `THEME_PRESETS` (`shopify-theme-editor.tsx:150`) — which resurrects
  owner-disabled themes. `components/theme-editor.tsx` is a legacy editor,
  imported nowhere, still reading `THEME_PRESETS` directly.
- Preset grid (`:760-770`): thumbnail via `themeImage(p.key)`
  (`lib/theme-images.ts`, fallback = Minimal preview — a new key without an
  entry shows Minimal's screenshot), active state `theme.preset===p.key`.
- `applyPreset` (`:447-453`): merges `{...d.theme, ...p.theme, themeName,
  themeVersion: p.version||1}`, preserving a custom (non-`/themes/`) hero
  image and all sections; lands in the draft, live only on Publish. Because
  it's a merge, tokens a preset doesn't define (today: `surface, buttonText,
  muted, headingFont`, sizes) **leak from the previously applied preset**.
- Drafts: `lib/theme-drafts.ts` `normalizeThemePayload` allowlists theme keys
  (`preset` capped at 40 chars, `themeVersion` numeric passthrough, unknown
  keys dropped, but seeded from `baseTheme` so base keys persist);
  `lib/custom-theme.ts` import/export mirrors the same allowlist and reports
  unknown keys as notes. Export format has its own `version: 1`.

### Three separate version systems — do not conflate
1. **Catalog version**: `versions[key]` int in the owner doc (default 1);
   store stamps `theme.themeVersion` when applying a preset in the editor or
   via theme-update. `ThemeUpdateBanner` +
   `app/api/dashboard/[slug]/theme-update/route.ts` compare them; seller
   clicks → update merged over their content (hero/announcement/currency/
   header/footer/themeName preserved) → saved as a **draft** for review →
   Publish. Live theme never changes silently. Dismissal is per-version in
   localStorage.
2. **Draft row version**: `StoreTheme.version`, optimistic-concurrency
   counter (+1 per autosave/publish), also revokes preview links. Unrelated
   to catalog version.
3. **Export format version**: `format:'storvia-theme', version:1`.

### Consumers that bypass the owner catalog entirely
These read `THEME_PRESETS` raw, so owner disable/override/default/version do
not reach them, and a key added only to the catalog won't appear:
- Onboarding picker + validation: `components/onboarding.tsx:50,142,177`;
  `lib/onboarding.ts:74 themeForStore()` (also **does not stamp
  `themeVersion`** — new stores read as v1, and get builtin tokens even if the
  owner recolored the default; called from `app/api/stores/route.ts:97`,
  which also ignores `defaultKey`).
- Marketing home: `app/page.tsx:47-48,117` (preview img `/themes/preview-<key>.webp`, theme count).
- Deep-link intent: `lib/auth-intent.ts:19,37` (unknown key dropped).
- Docs: `app/docs/themes/page.tsx:15` hardcodes the six keys.

### Hardcoded six-key lists (new key = silent Minimal fallback)
| File | Behaviour for unknown/new key |
|---|---|
| `components/owner-themes.tsx:18` | token-mock preview instead of screenshot |
| `app/api/dashboard/[slug]/theme-update/route.ts:32` | hero forced to `/themes/minimal.webp` |
| `components/full-theme-home.tsx:28` | preset coerced to `minimal` (hero/banner), while layout class stays `theme-<key>` — split identity |
| `lib/theme-images.ts` | Minimal preview image |
| `lib/theme-demo-products.ts:61` | Minimal demo products |
| `public/themes/` | needs `<key>.webp` + `preview-<key>.webp` (12 files today) |

## 2. Recommendation: keep keys stable if at all possible
Redesigning the six themes **under their existing keys** needs zero key
migration: catalog doc, `disabled/defaultKey/versions/overrides`, usage
stats, store snapshots, CSS class, images, demo products all keep working.
Only tokens + `full-themes.css` + preview/hero images change. Renaming or
replacing keys is the expensive path (§4) and buys nothing user-visible —
names/descs are already editable in the owner catalog.

## 3. Integration plan for new keys (additive) / richer tokens

Order matters; items 1–3 are the silent-failure traps.

1. **Extend the token schema first** (`lib/owner-themes.ts`): add the new
   tokens as *optional* zod fields (`surface, buttonText, muted,
   headingFont`, optionally `bodySize/headingSize/headingWeight`) so old
   custom themes/overrides in the DB doc still parse. Fill missing values
   from the builtin preset, then `sanitizeColorsFonts`. Until this lands,
   richer presets lose everything beyond the 8 fields in the editor picker,
   owner UI, and theme-update merge — while onboarding (raw presets) would
   show them, creating a split-brain look.
2. **Complete token set per preset** in `lib/themes.ts` (type `theme`
   properly instead of `any`), and make `applyPreset` reset-then-merge
   (defaults → preset → preserved content fields, mirroring theme-update)
   so no token leaks between presets.
3. **Carry preview/hero in the catalog payload**: add `previewImage` (and
   real `heroImage`) to `getEnabledThemePresets()`/`OwnerTheme` instead of
   the `THEME_PRESETS` lookup + Minimal fallback; editor grid and owner
   `Preview` consume it; delete the hardcoded key list in
   `owner-themes.tsx` and fix edit-mode preview to render live tokens for
   builtins too. Add `<key>.webp` + `preview-<key>.webp` +
   `THEME_IMAGES` + demo-products entries per new key.
4. **Route bypass consumers through the catalog** (or consciously accept the
   split): onboarding picker/`themeForStore` should use enabled presets,
   honour `defaultKey`, and stamp `themeVersion`; homepage and
   `auth-intent` likewise. At minimum stamp the version at store creation —
   otherwise every future catalog bump falsely flags brand-new stores, or
   (today) new stores silently miss owner recolors.
5. **Editor fallback**: on `getEnabledThemePresets()` failure, fall back to
   enabled-only behaviour (e.g. last-known/minimal) rather than all raw
   presets, so disabled themes don't reappear. Delete or update legacy
   `components/theme-editor.tsx`.
6. **Owner form**: add the new token fields (or explicitly preserve
   unedited extended tokens on save — today update replaces the override
   wholesale; builtin fallback in `getOwnerThemes` masks this for builtins,
   but owner-custom themes would lose extended tokens on any edit).
   Use `FONT_OPTIONS` instead of the local 6-font list.
7. **Allowlists**: add any genuinely new theme keys to
   `normalizeThemePayload` (theme-drafts), `validateThemeJson` +
   `AI_THEME_PROMPT` (custom-theme), and `app/docs/themes` — otherwise
   drafts/imports strip them. Keep `preset` ≤40 chars; keys slug-safe
   (`theme-<key>` class + file names).
8. **CSS**: `.theme-<key>` block in `full-themes.css` (editor imports the
   same file, so preview parity is automatic), and decide whether
   non-home storefront pages should import it — currently they don't.

## 4. If keys are renamed/replaced: alias migration (required)
Stores keep `preset:'<old>'` in their snapshot forever; without aliases the
update banner goes silent (`getOwnerThemeByKey` → null), usage splits,
`defaultKey/disabled/versions/overrides` orphan, and `full-theme-home`
coerces to Minimal while the CSS class points at a deleted block.
Minimum viable migration:
- `THEME_KEY_ALIASES: Record<oldKey,newKey>` in `lib/themes.ts`; resolve in
  `getOwnerThemeByKey`, theme-update status, editor active check,
  `full-theme-home`, `themeImage`, demo products, `auth-intent`.
- Lazy doc migration in `readDoc()`: remap `defaultKey`, `disabled`,
  `overrides`, `versions` keys once (idempotent), or resolve on read.
- Usage counting: count alias stores under the new key.
- Keep old `.theme-<old>` CSS + images until stores migrate via update
  draft (their snapshot class changes only when they publish an update or
  re-apply a preset).

## 5. Versioning the redo itself
- A code-only redesign does **not** bump `versions[key]` (it lives in the DB
  doc), so no "Update available" banner fires — yet the storefront look
  changes immediately on deploy via `full-themes.css` for every store on
  that key, while their token snapshot stays old. Decide explicitly which
  behaviour is wanted; don't let it happen by accident.
- Cleanest: give each preset a code-side `version` in `lib/themes.ts` and
  resolve catalog version as `max(doc.versions[key]||1, preset.version)`;
  `updateOwnerTheme`/`resetOwnerTheme` increment from that resolved value.
  Shipping the redo as preset `version:2` then (a) banners every existing
  store v1→v2, (b) update lands as reviewable draft with new tokens merged
  over seller content, (c) owner edits continue from v3. No DB write needed
  at deploy.
- Caveats: banner only checks the store's *current* preset; stores that
  customised away (`preset:'custom'`/missing) never see it — acceptable,
  they're not on the theme. Dismissed-version localStorage means a seller
  who dismissed v2 won't be re-prompted until v3. Theme-update hero logic
  (`BUILTIN` list) must use catalog `heroImage` per §3.3 or new keys get
  the Minimal hero in their update draft.
- `deleteOwnerTheme` leaves `versions[key]` orphaned; re-creating the same
  slug resets to 1 (create overwrites) — harmless today, but with code-side
  version floors, ensure a recreated custom key can't inherit a builtin's
  floor (slug collision suffix already prevents exact builtin keys).

## 6. QA checklist for the integrating agent
- New key appears: owner catalog (screenshot preview, usage 0, set-default,
  disable hides from editor picker + onboarding), editor preset grid
  (correct thumbnail, active ✓, apply → draft only, publish → live),
  homepage, docs.
- Owner recolors new key → version +1 → existing store banners → update
  draft preserves hero text/image, announcement, sections, header/footer →
  publish applies; dismiss → no re-banner for that version.
- Extended tokens survive: preset → editor apply → autosave → publish →
  storefront; owner edit → catalog → picker; export JSON → import draft.
- Unknown/legacy key store: no crash, no Minimal screenshot masquerading as
  the theme, update path behaves per §4.
- `getEnabledThemePresets` failure path does not resurrect disabled themes.
