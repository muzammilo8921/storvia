import {z} from 'zod';
import {prisma} from './prisma';

/** The platform owner. OWNER_EMAIL in .env.local overrides, but this account
 *  must always be OWNER even if the env var is lost (see complete100/013.md
 *  for the one-line lib/auth.ts patch that consumes this constant). */
export const PLATFORM_OWNER_EMAIL = 'muzammilhussain7143@gmail.com'; // canonical, see lib/owner-role.ts — env cannot replace it

const onOff = z.enum(['on', 'off']);
export const platformSettingsSchema = z.object({
  siteName: z.string().trim().min(1).max(60),
  supportEmail: z.union([z.literal(''), z.string().trim().email().max(200)]),
  maintenance: onOff,
  maintenanceMessage: z.string().trim().max(300),
  signupOpen: onOff,
  announcementBar: z.string().trim().max(300),
});
export type PlatformSettings = z.infer<typeof platformSettingsSchema>;
export const SETTING_KEYS = Object.keys(platformSettingsSchema.shape) as (keyof PlatformSettings)[];

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  siteName: 'Storvia',
  supportEmail: PLATFORM_OWNER_EMAIL,
  maintenance: 'off',
  maintenanceMessage: 'Storvia is briefly down for maintenance. Please check back soon.',
  signupOpen: 'on',
  announcementBar: '',
};

/** Validate one key/value (used to lock down the legacy setting.save action). */
export function validateSetting(key: string, value: string): {ok: true; value: string} | {ok: false; error: string} {
  if (!(SETTING_KEYS as string[]).includes(key)) return {ok: false, error: `Unknown setting: ${key}`};
  const field = platformSettingsSchema.shape[key as keyof PlatformSettings];
  const parsed = field.safeParse(value);
  return parsed.success ? {ok: true, value: parsed.data as string} : {ok: false, error: `Invalid value for ${key}.`};
}

/** Read all settings merged over defaults. Fail-open: a DB error returns
 *  defaults so a settings read can never take the whole site down. */
export async function getPlatformSettings(): Promise<PlatformSettings> {
  try {
    const rows = await prisma.platformSetting.findMany({where: {key: {in: SETTING_KEYS as string[]}}});
    const merged: Record<string, string> = {...DEFAULT_PLATFORM_SETTINGS};
    for (const r of rows) if (validateSetting(r.key, r.value).ok) merged[r.key] = r.value;
    return merged as PlatformSettings;
  } catch {
    return {...DEFAULT_PLATFORM_SETTINGS};
  }
}

/** Atomically save a partial batch. Rejects unknown keys / invalid values
 *  before writing anything, so a bad field never half-saves. */
export async function savePlatformSettings(input: unknown):
  Promise<{ok: true; settings: PlatformSettings; changed: string[]} | {ok: false; error: string}> {
  const parsed = platformSettingsSchema.partial().strict().safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {ok: false, error: `Invalid ${issue?.path.join('.') || 'settings'}: ${issue?.message || 'check values'}`};
  }
  const entries = Object.entries(parsed.data).filter(([, v]) => v !== undefined) as [string, string][];
  if (!entries.length) return {ok: false, error: 'Nothing to save.'};
  await prisma.$transaction(entries.map(([key, value]) =>
    prisma.platformSetting.upsert({where: {key}, update: {value}, create: {key, value}})));
  return {ok: true, settings: await getPlatformSettings(), changed: entries.map(([k]) => k)};
}

export const isMaintenanceOn = async () => (await getPlatformSettings()).maintenance === 'on';
export const isSignupOpen = async () => (await getPlatformSettings()).signupOpen === 'on';
