import {z} from 'zod';
import {prisma} from './prisma';
import {THEME_PRESETS} from './themes';
import {parseJSON, slugify} from './utils';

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
  radius: z.coerce.number().int().min(0).max(40),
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
  enabled: boolean; isDefault: boolean; usage: number;
  theme: ThemeTokens & {preset: string};
}
interface CatalogDoc {
  custom: {key: string; name: string; desc: string; theme: ThemeTokens}[];
  overrides: Record<string, {name?: string; desc?: string; theme?: ThemeTokens}>;
  disabled: string[];
  defaultKey: string;
}
const emptyDoc = (): CatalogDoc => ({custom: [], overrides: {}, disabled: [], defaultKey: 'minimal'});

async function readDoc(): Promise<CatalogDoc> {
  try {
    const row = await prisma.platformSetting.findUnique({where: {key: OWNER_THEMES_KEY}});
    const parsed = parseJSON<Partial<CatalogDoc>>(row?.value, {});
    return {
      custom: Array.isArray(parsed.custom) ? parsed.custom : [],
      overrides: parsed.overrides && typeof parsed.overrides === 'object' ? parsed.overrides : {},
      disabled: Array.isArray(parsed.disabled) ? parsed.disabled.map(String) : [],
      defaultKey: typeof parsed.defaultKey === 'string' ? parsed.defaultKey : 'minimal',
    };
  } catch { return emptyDoc(); }
}
async function writeDoc(doc: CatalogDoc) {
  const value = JSON.stringify(doc);
  await prisma.platformSetting.upsert({
    where: {key: OWNER_THEMES_KEY},
    create: {key: OWNER_THEMES_KEY, value},
    update: {value},
  });
}

/** Usage = stores whose saved theme JSON has preset === key (unknown/customised counted separately). */
export async function themeUsage(): Promise<{byKey: Record<string, number>; total: number; customised: number}> {
  const stores = await prisma.store.findMany({select: {theme: true}});
  const byKey: Record<string, number> = {};
  let customised = 0;
  for (const s of stores) {
    const preset = parseJSON<any>(s.theme, {})?.preset;
    if (typeof preset === 'string' && preset) byKey[preset] = (byKey[preset] || 0) + 1;
    else customised++;
  }
  return {byKey, total: stores.length, customised};
}

export async function getOwnerThemes(): Promise<{themes: OwnerTheme[]; defaultKey: string; totalStores: number; customised: number}> {
  const [doc, usage] = await Promise.all([readDoc(), themeUsage()]);
  const themes: OwnerTheme[] = [];
  for (const p of THEME_PRESETS) {
    const o = doc.overrides[p.key] || {};
    const tokens = themeTokensSchema.safeParse({...p.theme, ...(o.theme || {})});
    themes.push({
      key: p.key, name: o.name || p.name, desc: o.desc ?? p.desc, builtin: true,
      enabled: !doc.disabled.includes(p.key), isDefault: doc.defaultKey === p.key,
      usage: usage.byKey[p.key] || 0,
      theme: {...(tokens.success ? tokens.data : (p.theme as ThemeTokens)), preset: p.key},
    });
  }
  for (const c of doc.custom) {
    const tokens = themeTokensSchema.safeParse(c.theme);
    if (!tokens.success) continue;
    themes.push({
      key: c.key, name: c.name, desc: c.desc, builtin: false,
      enabled: !doc.disabled.includes(c.key), isDefault: doc.defaultKey === c.key,
      usage: usage.byKey[c.key] || 0, theme: {...tokens.data, preset: c.key},
    });
  }
  // Default must always resolve to an enabled theme.
  if (!themes.some(t => t.key === doc.defaultKey && t.enabled)) {
    const fallback = themes.find(t => t.enabled) || themes[0];
    if (fallback) { themes.forEach(t => (t.isDefault = t.key === fallback.key)); doc.defaultKey = fallback.key; }
  }
  return {themes, defaultKey: doc.defaultKey, totalStores: usage.total, customised: usage.customised};
}

/** Enabled presets for store-facing pickers (integration point for theme-editor). */
export async function getEnabledThemePresets() {
  const {themes} = await getOwnerThemes();
  return themes.filter(t => t.enabled).map(t => ({key: t.key, name: t.name, desc: t.desc, theme: t.theme}));
}

type Result = {ok: true; message: string} | {ok: false; error: string};
const fail = (error: string): Result => ({ok: false, error});

export async function createOwnerTheme(input: unknown, duplicateOf?: string): Promise<Result & {key?: string}> {
  const parsed = themeInputSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message || 'Invalid theme.');
  const doc = await readDoc();
  const {themes} = await getOwnerThemes();
  let key = slugify(parsed.data.name);
  if (themes.some(t => t.key === key)) key = `${key}-${Math.random().toString(36).slice(2, 6)}`;
  doc.custom.push({key, name: parsed.data.name, desc: parsed.data.desc, theme: parsed.data.theme});
  await writeDoc(doc);
  return {ok: true, key, message: duplicateOf ? `Duplicated as “${parsed.data.name}”.` : `Theme “${parsed.data.name}” created.`};
}

export async function updateOwnerTheme(key: string, input: unknown): Promise<Result> {
  const parsed = themeInputSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message || 'Invalid theme.');
  const doc = await readDoc();
  const custom = doc.custom.find(c => c.key === key);
  if (custom) Object.assign(custom, {name: parsed.data.name, desc: parsed.data.desc, theme: parsed.data.theme});
  else if (THEME_PRESETS.some(p => p.key === key))
    doc.overrides[key] = {name: parsed.data.name, desc: parsed.data.desc, theme: parsed.data.theme};
  else return fail('Theme not found.');
  await writeDoc(doc);
  return {ok: true, message: `Theme “${parsed.data.name}” saved. Stores already using it keep their saved colours until re-applied.`};
}

export async function deleteOwnerTheme(key: string): Promise<Result> {
  const doc = await readDoc();
  if (!doc.custom.some(c => c.key === key))
    return fail('Built-in themes cannot be deleted — disable or reset them instead.');
  if (doc.defaultKey === key) return fail('This is the platform default theme. Set another default first.');
  const usage = (await themeUsage()).byKey[key] || 0;
  if (usage > 0) return fail(`${usage} store(s) still use this theme. Re-assign them first, or disable it.`);
  doc.custom = doc.custom.filter(c => c.key !== key);
  doc.disabled = doc.disabled.filter(k => k !== key);
  await writeDoc(doc);
  return {ok: true, message: 'Custom theme deleted.'};
}

export async function toggleOwnerTheme(key: string, enabled: boolean): Promise<Result> {
  const doc = await readDoc();
  const {themes} = await getOwnerThemes();
  if (!themes.some(t => t.key === key)) return fail('Theme not found.');
  if (!enabled && doc.defaultKey === key) return fail('The default theme cannot be disabled. Set another default first.');
  if (!enabled && themes.filter(t => t.enabled).length <= 1) return fail('At least one theme must stay enabled.');
  doc.disabled = enabled ? doc.disabled.filter(k => k !== key) : [...new Set([...doc.disabled, key])];
  await writeDoc(doc);
  return {ok: true, message: enabled ? 'Theme enabled for stores.' : 'Theme disabled — hidden from pickers; existing stores are unchanged.'};
}

export async function setDefaultTheme(key: string): Promise<Result> {
  const doc = await readDoc();
  const {themes} = await getOwnerThemes();
  const t = themes.find(x => x.key === key);
  if (!t) return fail('Theme not found.');
  if (!t.enabled) return fail('Enable the theme before making it the default.');
  doc.defaultKey = key;
  await writeDoc(doc);
  return {ok: true, message: `“${t.name}” is now the default theme for new stores.`};
}

export async function resetOwnerTheme(key: string): Promise<Result> {
  const doc = await readDoc();
  if (!THEME_PRESETS.some(p => p.key === key)) return fail('Only built-in themes can be reset.');
  delete doc.overrides[key];
  doc.disabled = doc.disabled.filter(k => k !== key);
  await writeDoc(doc);
  return {ok: true, message: 'Built-in theme restored to its original design.'};
}

/** Apply a catalog theme to a store, preserving the store's own hero/announcement/currency text. */
export async function assignThemeToStore(storeId: string, key: string): Promise<Result> {
  const {themes} = await getOwnerThemes();
  const t = themes.find(x => x.key === key);
  if (!t) return fail('Theme not found.');
  if (!t.enabled) return fail('That theme is disabled.');
  const store = await prisma.store.findUnique({where: {id: storeId}, select: {id: true, name: true, theme: true}});
  if (!store) return fail('Store not found.');
  const current = parseJSON<any>(store.theme, {});
  const merged = {...current, ...t.theme, preset: t.key};
  await prisma.store.update({where: {id: store.id}, data: {theme: JSON.stringify(merged)}});
  return {ok: true, message: `“${t.name}” applied to ${store.name}.`};
}
