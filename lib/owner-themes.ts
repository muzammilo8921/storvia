import {z} from 'zod';
import {prisma} from './prisma';
import {THEME_PRESETS} from './themes';
import {parseJSON, slugify} from './utils';
import {strictNumber} from './validation';

/** Owner themes management (complete100/019).
 * Built-in presets live in lib/themes.ts. Owner edits (rename/recolor/disable),
 * custom themes and the platform default are persisted as one JSON document in
 * PlatformSetting[key=owner_themes_catalog] — no schema change, real DB state.
 * Store.theme is a JSON string; its `preset` field drives usage stats. */
export const OWNER_THEMES_KEY = 'owner_themes_catalog';

const hex = z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, 'Use a #rrggbb colour');
export const themeTokensSchema = z.object({
  primary: hex, accent: hex, background: hex, text: hex,
  font: z.string().trim().min(1).max(120),
  headerStyle: z.enum(['classic', 'dark', 'centered', 'minimal']),
  cardStyle: z.enum(['soft', 'sharp', 'round', 'flat']),
  radius: strictNumber(z.number().int().min(0).max(40)), /* z.coerce: true->1, ''/null->0 */
});
export type ThemeTokens = z.infer<typeof themeTokensSchema>;

export const themeInputSchema = z.object({
  name: z.string().trim().min(2).max(60),
  desc: z.string().trim().max(200).default(''),
  theme: themeTokensSchema,
});
export type ThemeInput = z.infer<typeof themeInputSchema>;

export interface OwnerTheme {
  key: string; name: string; desc: string; builtin: boolean;
  enabled: boolean; isDefault: boolean; usage: number; version: number;
  theme: ThemeTokens & {preset: string};
}
interface CatalogDoc {
  custom: {key: string; name: string; desc: string; theme: ThemeTokens}[];
  overrides: Record<string, {name?: string; desc?: string; theme?: ThemeTokens}>;
  disabled: string[];
  defaultKey: string;
  versions: Record<string, number>;
}
const emptyDoc = (): CatalogDoc => ({custom: [], overrides: {}, disabled: [], defaultKey: 'minimal', versions: {}});

async function readDoc(client: any = prisma): Promise<CatalogDoc> {
  // No catch-to-emptyDoc: a failed read read as "no custom themes,
  // nothing disabled", and mutateCatalog then wrote that empty doc
  // back over the real catalog (custom themes + disabled list wiped,
  // success claimed). Throw — mutation aborts, catalog intact.
  {
    const row = await client.platformSetting.findUnique({where: {key: OWNER_THEMES_KEY}});
    // Corrupt/non-object doc must not read as {}: mutateCatalog would
    // write the empty doc back over custom themes/disabled/default
    // (DB-read arm was fixed; corrupt JSON was not). Throw, doc intact.
    let parsed: Partial<CatalogDoc> = {};
    if (String(row?.value || '').trim()) {
      let v: any; try { v = JSON.parse(row.value); } catch { v = null; }
      if (!v || typeof v !== 'object' || Array.isArray(v))
        throw new Error('Theme catalog data is corrupted. Contact support before saving.');
      parsed = v;
    }
    // Dedupe custom keys (first wins) + disabled: a duplicated key would
    // make two catalog rows share one identity/default slot.
    const seen = new Set<string>();
    const custom = (Array.isArray(parsed.custom) ? parsed.custom : [])
      .filter(c => c && typeof c.key === 'string' && !seen.has(c.key) && seen.add(c.key));
    return {
      custom,
      overrides: parsed.overrides && typeof parsed.overrides === 'object' ? parsed.overrides : {},
      disabled: [...new Set(Array.isArray(parsed.disabled) ? parsed.disabled.map(String) : [])],
      defaultKey: typeof parsed.defaultKey === 'string' ? parsed.defaultKey : 'minimal',
      versions: parsed.versions && typeof parsed.versions === 'object' ? parsed.versions : {},
    };
  }
}
async function writeDoc(doc: CatalogDoc, client: any = prisma) {
  const value = JSON.stringify(doc);
  await client.platformSetting.upsert({
    where: {key: OWNER_THEMES_KEY},
    create: {key: OWNER_THEMES_KEY, value},
    update: {value},
  });
}

/**
 * Catalog lock: every owner-theme mutation runs in ONE transaction under
 * a per-catalog advisory lock, reading and writing the JSON doc inside
 * it. Without this, two owners (primary + added) acting at once lost
 * each other's writes and could break exactly-one-default (e.g. delete
 * racing setDefault, disable racing activate). The doc is also
 * normalised to exactly one enabled default before each mutation.
 */
async function mutateCatalog<T extends {ok: boolean}>(
  fn: (doc: CatalogDoc, themes: OwnerTheme[], usage: {byKey: Record<string, number>}) => T | Promise<T>,
): Promise<T> {
  return (prisma as any).$transaction(async (tx: any) => {
    await tx.$executeRawUnsafe(
      'SELECT pg_advisory_xact_lock(hashtext($1))', 'storvia-owner-themes-catalog');
    const doc = await readDoc(tx);
    const usage = await themeUsage(tx);
    const themes = buildThemes(doc, usage.byKey);
    // Persist exactly-one-enabled-default (buildThemes already resolved
    // the effective default for display; make the stored doc match).
    const eff = themes.find(t => t.isDefault);
    if (eff) doc.defaultKey = eff.key;
    const result = await fn(doc, themes, usage);
    if (result.ok) await writeDoc(doc, tx);
    return result;
  });
}

/** Usage = stores whose saved theme JSON has preset === key (unknown/customised counted separately). */
export async function themeUsage(client: any = prisma): Promise<{byKey: Record<string, number>; total: number; customised: number}> {
  const stores = await client.store.findMany({select: {theme: true}});
  const byKey: Record<string, number> = {};
  let customised = 0;
  for (const s of stores) {
    const preset = parseJSON<any>(s.theme, {})?.preset;
    if (typeof preset === 'string' && preset) byKey[preset] = ((Object.prototype.hasOwnProperty.call(byKey,preset)?byKey[preset]:0) || 0) + 1; // dec30-next78: preset='constructor' read a function count
    else customised++;
  }
  return {byKey, total: stores.length, customised};
}

function buildThemes(doc: CatalogDoc, byKey: Record<string, number>): OwnerTheme[] {
  const themes: OwnerTheme[] = [];
  for (const p of THEME_PRESETS) {
    const o = doc.overrides[p.key] || {};
    const tokens = themeTokensSchema.safeParse({...p.theme, ...(o.theme || {})});
    themes.push({
      key: p.key, name: o.name || p.name, desc: o.desc ?? p.desc, builtin: true,
      enabled: !doc.disabled.includes(p.key), isDefault: doc.defaultKey === p.key,
      usage: (Object.prototype.hasOwnProperty.call(byKey,p.key)?byKey[p.key]:0) || 0, version: (Object.prototype.hasOwnProperty.call(doc.versions,p.key)?doc.versions[p.key]:0) || 1,
      theme: {...(tokens.success ? tokens.data : (p.theme as ThemeTokens)), preset: p.key},
    });
  }
  for (const c of doc.custom) {
    const tokens = themeTokensSchema.safeParse(c.theme);
    if (!tokens.success) continue;
    themes.push({
      key: c.key, name: c.name, desc: c.desc, builtin: false,
      enabled: !doc.disabled.includes(c.key), isDefault: doc.defaultKey === c.key,
      usage: (Object.prototype.hasOwnProperty.call(byKey,c.key)?byKey[c.key]:0) || 0, version: (Object.prototype.hasOwnProperty.call(doc.versions,c.key)?doc.versions[c.key]:0) || 1, theme: {...tokens.data, preset: c.key},
    });
  }
  // Default must always resolve to exactly one enabled theme.
  if (!themes.some(t => t.key === doc.defaultKey && t.enabled)) {
    const fallback = themes.find(t => t.enabled) || themes[0];
    if (fallback) themes.forEach(t => (t.isDefault = t.key === fallback.key));
  }
  return themes;
}

export async function getOwnerThemes(): Promise<{themes: OwnerTheme[]; defaultKey: string; totalStores: number; customised: number}> {
  const [doc, usage] = await Promise.all([readDoc(), themeUsage()]);
  const themes = buildThemes(doc, usage.byKey);
  return {themes, defaultKey: themes.find(t => t.isDefault)?.key || doc.defaultKey,
    totalStores: usage.total, customised: usage.customised};
}

/** Enabled presets for store-facing pickers (integration point for theme-editor). */
export async function getEnabledThemePresets() {
  const {themes} = await getOwnerThemes();
  return themes.filter(t => t.enabled).map(t => ({key: t.key, name: t.name, desc: t.desc, version: t.version,
    theme: {...t.theme, heroImage: THEME_PRESETS.find(p => p.key === t.key)?.theme.heroImage || '/themes/minimal.webp'}}));
}

/** One theme by key without scanning every store (theme-update check). */
export async function getOwnerThemeByKey(key: string): Promise<OwnerTheme | null> {
  const doc = await readDoc();
  const preset = THEME_PRESETS.find(p => p.key === key);
  const custom = doc.custom.find(c => c.key === key);
  if (!preset && !custom) return null;
  const override = preset ? ((Object.prototype.hasOwnProperty.call(doc.overrides,key)?doc.overrides[key]:undefined) || {}) : {};
  const raw = preset ? {...preset.theme, ...(override.theme || {})} : custom!.theme;
  const tokens = themeTokensSchema.safeParse(raw);
  return {
    key, name: override.name || preset?.name || custom!.name,
    desc: override.desc ?? preset?.desc ?? custom!.desc,
    builtin: !!preset, enabled: !doc.disabled.includes(key),
    isDefault: doc.defaultKey === key, usage: 0, version: (Object.prototype.hasOwnProperty.call(doc.versions,key)?doc.versions[key]:0) || 1,
    theme: {...(tokens.success ? tokens.data : (raw as ThemeTokens)), preset: key},
  };
}

type Result = {ok: true; message: string} | {ok: false; error: string};
const fail = (error: string): Result => ({ok: false, error});

export async function createOwnerTheme(input: unknown, duplicateOf?: string): Promise<Result & {key?: string}> {
  const parsed = themeInputSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message || 'Invalid theme.');
  return mutateCatalog((doc, themes) => {
    let key = slugify(parsed.data.name) || 'theme';
    // Unique inside the lock: concurrent creates cannot mint one key twice.
    while (themes.some(t => t.key === key) || doc.custom.some(c => c.key === key))
      key = `${slugify(parsed.data.name) || 'theme'}-${Math.random().toString(36).slice(2, 6)}`;
    doc.custom.push({key, name: parsed.data.name, desc: parsed.data.desc, theme: parsed.data.theme});
    doc.versions[key] = 1;
    return {ok: true as const, key, message: duplicateOf ? `Duplicated as \u201c${parsed.data.name}\u201d.` : `Theme \u201c${parsed.data.name}\u201d created.`};
  });
}

export async function updateOwnerTheme(key: string, input: unknown): Promise<Result> {
  const parsed = themeInputSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message || 'Invalid theme.');
  return mutateCatalog(doc => {
    const custom = doc.custom.find(c => c.key === key);
    if (custom) Object.assign(custom, {name: parsed.data.name, desc: parsed.data.desc, theme: parsed.data.theme});
    else if (THEME_PRESETS.some(p => p.key === key))
      doc.overrides[key] = {name: parsed.data.name, desc: parsed.data.desc, theme: parsed.data.theme};
    else return fail('Theme not found.');
    doc.versions[key] = ((Object.prototype.hasOwnProperty.call(doc.versions,key)?doc.versions[key]:0) || 1) + 1;
    return {ok: true as const, message: `Default theme \u201c${parsed.data.name}\u201d saved as v${doc.versions[key]}. Active stores keep their snapshot; sellers see \u201cUpdate available\u201d and update themselves.`};
  });
}

export async function deleteOwnerTheme(key: string): Promise<Result> {
  return mutateCatalog((doc, _themes, usage) => {
    if (!doc.custom.some(c => c.key === key))
      return fail('Built-in themes cannot be deleted \u2014 disable or reset them instead.');
    if (doc.defaultKey === key) return fail('This is the platform default theme. Set another default first.');
    const used = (Object.prototype.hasOwnProperty.call(usage.byKey,key)?usage.byKey[key]:0) || 0;
    if (used > 0) return fail(`${used} store(s) still use this theme. Re-assign them first, or disable it.`);
    doc.custom = doc.custom.filter(c => c.key !== key);
    doc.disabled = doc.disabled.filter(k => k !== key);
    delete doc.versions[key];
    return {ok: true as const, message: 'Custom theme deleted.'};
  });
}

export async function toggleOwnerTheme(key: string, enabled: boolean): Promise<Result> {
  return mutateCatalog((doc, themes) => {
    if (!themes.some(t => t.key === key)) return fail('Theme not found.');
    if (!enabled && doc.defaultKey === key) return fail('The default theme cannot be disabled. Set another default first.');
    if (!enabled && themes.filter(t => t.enabled).length <= 1) return fail('At least one theme must stay enabled.');
    doc.disabled = enabled ? doc.disabled.filter(k => k !== key) : [...new Set([...doc.disabled, key])];
    return {ok: true as const, message: enabled ? 'Theme enabled for stores.' : 'Theme disabled \u2014 hidden from pickers; existing stores are unchanged.'};
  });
}

export async function setDefaultTheme(key: string): Promise<Result> {
  return mutateCatalog((doc, themes) => {
    const t = themes.find(x => x.key === key);
    if (!t) return fail('Theme not found.');
    if (!t.enabled) return fail('Enable the theme before making it the default.');
    doc.defaultKey = key; // exactly one default: single field, under lock
    return {ok: true as const, message: `\u201c${t.name}\u201d is now the default theme for new stores.`};
  });
}

export async function resetOwnerTheme(key: string): Promise<Result> {
  return mutateCatalog(doc => {
    if (!THEME_PRESETS.some(p => p.key === key)) return fail('Only built-in themes can be reset.');
    delete doc.overrides[key];
    doc.versions[key] = ((Object.prototype.hasOwnProperty.call(doc.versions,key)?doc.versions[key]:0) || 1) + 1;
    doc.disabled = doc.disabled.filter(k => k !== key);
    return {ok: true as const, message: 'Built-in theme restored to its original design.'};
  });
}

/** Owner edits DEFAULTS only — never applies a theme to an active store.
 * A store updates only when its own seller clicks Update (theme-update API). */
export async function assignThemeToStore(_storeId: string, _key: string): Promise<Result> {
  return fail('Owner edits default themes only. Stores update when their seller clicks Update.');
}
