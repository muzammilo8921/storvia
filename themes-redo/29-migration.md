# 29 — Migration, version bump & theme-update flow (zero / market / studio)

Read-only inspection, 2026-12-24. Scope: existing-store compatibility when the
catalog goes from 6 builtins (`minimal, bold, elegant, fresh, luxe, rose`) to 9
(+ `zero, market, studio`), how versions must bump for the redo, and the
seller update flow. Editor/token integration is `22-editor.md`; this file is
the migration contract. No shared files were edited for this note.

State at inspection (parallel round, re-verify before integrating): `zero` had
already landed in `lib/themes.ts` (hero still `/themes/bold.webp` — point it at
`/themes/zero.webp`), in the two hardcoded lists below, and its assets existed;
`market`/`studio` assets existed but the presets did not yet.

## 1. Headline: additive keys need no data migration

- Builtins live in code (`lib/themes.ts` `THEME_PRESETS`). Owner state is one
  JSON doc, `PlatformSetting[key=owner_themes_catalog]`
  (`lib/owner-themes.ts`): `{custom[], overrides{}, disabled[], defaultKey,
  versions{}}`. No Prisma schema change, no backfill, no bulk rewrite of
  `Store.theme`, `StoreTheme` payloads, or snapshots.
- A new builtin with no doc entry resolves as **enabled, version 1, no
  override** (`getOwnerThemes` / `getOwnerThemeByKey`). `defaultKey` stays
  whatever the owner set (`minimal` if never touched); adding keys never
  changes the default, and `getOwnerThemes` already re-points an
  unresolvable/disabled default to the first enabled theme in memory.
- Existing stores are snapshots: `Store.theme` JSON carries `preset`,
  `themeVersion`, tokens, and seller content; the storefront renders from the
  snapshot plus the `theme-<preset>` class (`app/s/[storeSlug]/layout.tsx:41`).
  Nothing about adding keys touches them. Usage stats count the `preset`
  string (`themeUsage()`), so new keys start at 0 and old counts are intact.
- Owner still edits **defaults only**: `assignThemeToStore` always refuses.
  A store changes only when its seller applies a preset in the editor or
  publishes a theme-update draft (§4). Keep that rule for the new keys.

### The one preflight that can break this: custom-key collision

Before this round an owner could create a custom theme named e.g. "Zero";
`createOwnerTheme` slugifies the name and only suffixes on collision with
themes existing *at creation time*, so a custom `zero`/`market`/`studio` may
already sit in the doc. If it does, adding the builtin creates duplicate keys
with split behaviour: `getOwnerThemes` lists both, `getOwnerThemeByKey`
prefers the builtin, but `updateOwnerTheme`/`deleteOwnerTheme` check custom
first, and `disabled[]`/`versions{}` are shared. Stores with
`preset:'zero'` would silently switch meaning.

- Preflight (read-only, before deploy): check the catalog doc's `custom[].key`
  and distinct store `preset` values for `zero|market|studio`. Expected: none.
- If found: rename the custom key (e.g. `zero-custom`) in the doc **and** in
  affected stores' `preset` in one transaction, or block the rollout until
  the owner renames it. Do not ship duplicate keys.
- Going forward: reserve builtin keys in `createOwnerTheme` (suffix if the
  slug matches any `THEME_PRESETS` key — the existing collision check does
  this automatically once the presets exist; just don't remove it).

## 2. What "compatible" actually requires (silent-fallback traps)

New keys degrade to Minimal wherever a six-key list is hardcoded. These must
move in the same deploy as the presets, or existing behaviour for the new
keys is wrong from day one (details in `22-editor.md` §1/§3):

| Place | Failure for `market`/`studio` if missed |
|---|---|
| `app/api/dashboard/[slug]/theme-update/route.ts:32` `BUILTIN` | Update draft hero forced to `/themes/minimal.webp` |
| `components/owner-themes.tsx:18` preview list | Token mock instead of screenshot |
| `components/full-theme-home.tsx:28` preset list | Home coerced to `ft-minimal`, layout class stays `theme-market` (split identity) |
| `lib/theme-images.ts` | Minimal preview in editor grid / onboarding |
| `lib/theme-demo-products.ts:61` | Minimal demo products seeded |
| `public/themes/` | Needs `<key>.webp` + `preview-<key>.webp` per key |
| `lib/owner-themes.ts:113` `getEnabledThemePresets` hero fallback | Custom themes get Minimal hero (pre-existing; carry real `heroImage`) |
| `app/docs/themes`, `app/page.tsx` theme count | Stale docs/marketing (cosmetic) |

Prefer deriving these from `THEME_PRESETS` over extending each literal list —
three lists already needed the same edit for `zero` in this round.
`auth-intent` and onboarding validation already read `THEME_PRESETS`, so
`?theme=market` works once the preset exists; category `suggestedTheme`
values (`lib/store-categories.ts`, `lib/onboarding.ts`) may optionally point
some categories at the new keys, but no existing value becomes invalid.

Two compat notes for stores already live:

- **CSS/asset replacement is a live change, version or not.** Redesigning the
  six themes under their existing keys changes every store on that key at
  deploy via `full-themes.css`, and replacing `/themes/<key>.webp` changes
  stock heroes immediately, while token snapshots stay old until the seller
  publishes an update. That may be exactly what the redo wants — but decide
  it explicitly; the banner (§4) only governs tokens. Versioned asset
  filenames avoid cache staleness (`20-previews.md`).
- **Customised stores are out of the update path by design.**
  `preset:'custom'`, unknown, or missing presets get no banner
  (`getOwnerThemeByKey` → null → `updateAvailable:false`), except missing
  preset is treated as `minimal` in theme-update status. Leave as is; do not
  "helpfully" migrate them.

## 3. Version bump: code-side floor, resolved everywhere

Today the catalog version is only `versions[key] || 1` in the DB doc.
`updateOwnerTheme` and `resetOwnerTheme` increment it; create sets 1;
toggle/setDefault/duplicate-of-builtin don't bump the source. A code-only
redo therefore bumps nothing and no banner fires.

Contract for the redo:

1. **Add `version` to each preset in `lib/themes.ts`** (the floor):
   redesigned six → `2`; brand-new `market`/`studio` → `1`; `zero` → `1`
   only if no store could have applied it before its final tokens/CSS ship,
   otherwise `2` (it was already exposed mid-round — check usage; if in
   doubt, `2` costs one dismissible banner).
2. **Resolved version = `max(doc.versions[key] || 1, preset.version || 1)`**
   in `getOwnerThemes`, `getOwnerThemeByKey`, and `getEnabledThemePresets`.
   Custom themes keep doc-only versions (no floor; collision rule in §1
   prevents inheriting a builtin floor).
3. **Owner mutations increment from the resolved value**, not
   `(doc.versions[key] || 1) + 1`. Otherwise: floor 2, no doc entry, owner
   edits → writes 2, and stores that applied the redo at v2 never see the
   owner's edit. `updateOwnerTheme`/`resetOwnerTheme` must write
   `resolved + 1`. Reset also deletes the override and re-enables, as today.
4. **Rule going forward:** any shipped token/CSS change to a key after stores
   could have applied it bumps that preset's floor by 1 in the same deploy.
   Never reuse or lower a version. Owner edits between deploys live in the
   doc and stay ahead via `max()`.
5. Known accepted gap: a theme the owner already edited to v≥2 gets no redo
   banner (floor 2 ≤ doc version) — correct, because the owner override
   tokens mask the new preset tokens anyway; only the CSS changes under
   them (§2). If the owner wants sellers offered the new look, Reset (bump
   to resolved+1, override gone) is the lever.
6. Don't conflate with `StoreTheme.version` (draft optimistic-concurrency)
   or the export format `version:1` (`22-editor.md` §1).

### Stamp the version at store creation (currently missing)

`themeForStore` (`lib/onboarding.ts:73`) copies raw preset tokens and stamps
**no `themeVersion`**, so new stores read as v1, ignore owner
overrides/disabled/default, and — once floors land — a store created today
on a redesigned theme would immediately banner "v1 → v2" for the theme it
was just born with. Fix in the same round: creation resolves the chosen key
through the catalog (`getOwnerThemeByKey`), uses its tokens, and stamps
`themeVersion: <resolved version>`. Same for the editor's raw-`THEME_PRESETS`
fallback path, which stamps `p.version || 1` — with floors in the presets
that fallback becomes correct automatically. `applyPreset` already stamps
`p.version` from `getEnabledThemePresets`.

## 4. Update flow (existing, keep; verify against new keys)

1. Owner edits a default (or a floor bump ships) → resolved version rises.
   Live stores unchanged; owner message already says so.
2. Seller opens Dashboard → Theme: `ThemeUpdateBanner` GETs
   `/api/dashboard/[slug]/theme-update`. Status compares store
   `themeVersion || 1` vs resolved default version for the store's current
   `preset`; banner shows only if the theme exists, is enabled, and
   default > store. Disabled theme ⇒ no banner, POST refused — existing
   stores on it keep their snapshot (toggle semantics, unchanged).
3. Seller confirms ("Review update") → POST (owner/admin role +
   `assertStoreWritable` enforced) merges
   `{...storeTheme, ...defaultTokens, preset, themeVersion: defaultVersion}`
   preserving seller content: `heroTitle/heroSub/heroText`, custom
   (non-`/themes/`) `heroImage`, `announcement(+On)`, `currency`,
   `header/footer`, `themeName`, `published(+At)`; sections carried over.
   Stock hero becomes `/themes/<preset>.webp` — the `BUILTIN` list in §2 is
   what makes this right for `market`/`studio`.
4. The merge lands as a **draft** (`createDraft`, activity-logged
   `theme.update.draft`); live theme untouched. Seller reviews in the
   editor and Publishes; publish snapshots the old live theme, demotes it
   to a kept draft, and writes the `Store.theme` cache atomically
   (`lib/theme-drafts.ts` `publishTheme`). Rollback = restore snapshot /
   re-publish the demoted draft. `normalizeThemePayload` must allowlist any
   genuinely new token keys or the draft silently strips them.
5. Dismissal ("Later") is per store+version in localStorage
   (`storvia:<slug>:theme-update-dismissed`): a dismissed v2 re-banners only
   at v3. Fine as is.
6. Rough edges to fix or consciously accept:
   - **Duplicate drafts:** until the seller publishes, store version stays
     old, so reloading re-shows the banner and each POST creates another
     update draft (cap 20 drafts/store, then POST errors). Dedupe: if an
     unpublished draft already carries this `preset`+`themeVersion`, return
     it instead of creating a new one.
   - **No cross-key migration offer:** the banner only ever updates the
     store's current preset. Moving a `minimal` store to `zero` is a manual
     editor apply (confirm → draft → publish), which is the right consent
     model; don't add owner-pushed re-theming.
   - Banner copy shows raw `v<store> → v<default>`; with floors, first redo
     banner reads v1 → v2 for the six, which is accurate.

## 5. If keys are ever renamed/retired later (not this round)

Not needed for additive `zero/market/studio`, but the cheap insurance is to
never delete a key that stores reference: without an alias map
(`oldKey → newKey` resolved in `getOwnerThemeByKey`, theme-update, usage
counting, editor active-check, `full-theme-home`, images/demo products) and
a lazy, idempotent doc remap of `defaultKey/disabled/overrides/versions`,
retiring a key strands its stores (no banner, split usage, orphaned owner
state) while their `theme-<old>` CSS class points at a deleted block. Keep
old CSS + images until usage hits zero. Full sketch: `22-editor.md` §4.

## 6. QA checklist for the integrating agent

- Preflight §1 returns no custom/store `zero|market|studio` collisions
  (or the rename path was taken); catalog shows 9 builtins + customs,
  default unchanged, new keys enabled at v1, usage 0.
- Existing store on each old key: storefront unchanged pre-publish except
  intended CSS/asset redo; banner v1 → v2; update draft preserves hero
  text/custom hero, announcement, currency, header/footer, sections;
  publish applies new tokens; snapshot restore rolls back.
- New store created on `zero`/`market`/`studio` (and on a redesigned key):
  correct tokens, hero, demo products, preview; `themeVersion` stamped at
  resolved version; **no** immediate update banner.
- Owner edits `market` → v2 → store on market banners v1 → v2; owner edits
  a floored key with no doc version → writes floor+1 (not floor); Reset
  bumps and re-enables; Disable hides from picker + suppresses banner,
  existing store untouched; Set default affects new stores only.
- Editor apply of each new key: correct thumbnail, active ✓, draft-only
  until Publish, `theme-<key>` CSS in preview matches storefront.
- Dismiss banner → stays dismissed for that version, returns on next bump;
  repeated "Review update" does not pile up duplicate drafts (or the
  accepted behaviour is documented); draft-cap error message is plain.
- `preset:'custom'`/unknown/missing store: no crash, no banner (missing →
  minimal path as today), owner usage counts it as customised.
