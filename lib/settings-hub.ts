import {prisma} from './prisma';
import {encryptCredentials, decryptCredentials} from './payment-connections';
import {SETTINGS_CATALOG, settingById} from './settings-catalog';

/** Owner Settings hub storage: all 1000 catalog settings in PlatformSetting.
 *  Plain values -> key "settingsHub" (JSON). Secret values -> key
 *  "settingsHubSecrets" (AES-256-GCM via encryptCredentials), decrypted
 *  only server-side, never returned to the browser (only "is set"). */
const PLAIN_KEY = 'settingsHub';
const SECRET_KEY = 'settingsHubSecrets';
export type HubValue = string | boolean;

async function readPlain(): Promise<Record<string, HubValue>> {
  try {
    const row = await prisma.platformSetting.findUnique({where: {key: PLAIN_KEY}});
    const v = row?.value ? JSON.parse(row.value) : {};
    return v && typeof v === 'object' ? v : {};
  } catch { return {}; }
}
async function readSecrets(): Promise<Record<string, string>> {
  try {
    const row = await prisma.platformSetting.findUnique({where: {key: SECRET_KEY}});
    return (row?.value && decryptCredentials(row.value)) || {};
  } catch { return {}; }
}

export async function getHubState() {
  const [values, secrets] = await Promise.all([readPlain(), readSecrets()]);
  const configured = SETTINGS_CATALOG.filter(s =>
    s.type === 'secret' ? !!secrets[s.id]
      : values[s.id] !== undefined && values[s.id] !== '' && values[s.id] !== false).length;
  return {values, secretsSet: Object.keys(secrets).filter(k => secrets[k]), configured, total: SETTINGS_CATALOG.length};
}

/** Read one setting in server code (integration point for features). */
export async function getHubSetting(id: string): Promise<HubValue | undefined> {
  const s = settingById(id);
  if (!s) return undefined;
  if (s.type === 'secret') return (await readSecrets())[id] || undefined;
  return (await readPlain())[id];
}
export const hubOn = async (id: string) => (await getHubSetting(id)) === true;

export async function saveHubValues(input: Record<string, unknown>) {
  const [plain, secrets] = await Promise.all([readPlain(), readSecrets()]);
  const changed: string[] = [];
  for (const [id, raw] of Object.entries(input || {})) {
    const s = settingById(id);
    if (!s) return {ok: false as const, error: `Unknown setting: ${id}`};
    if (s.type === 'secret') {
      const v = String(raw ?? '');
      if (v === '') continue;                       // blank keeps saved secret
      if (v === '__clear__') { delete secrets[id]; }
      else {
        if (v.length > 500) return {ok: false as const, error: `${s.name} is too long.`};
        secrets[id] = v;
      }
      changed.push(id); continue;
    }
    if (s.type === 'toggle') {
      if (typeof raw !== 'boolean') return {ok: false as const, error: `${s.name} must be on/off.`};
      plain[id] = raw;
    } else {
      const v = String(raw ?? '').trim();
      if (v.length > 1000) return {ok: false as const, error: `${s.name} is too long.`};
      if (v && s.type === 'number' && Number.isNaN(Number(v)))
        return {ok: false as const, error: `${s.name} must be a number.`};
      if (v && s.type === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v))
        return {ok: false as const, error: `${s.name} must be a valid email.`};
      if (v && s.type === 'url' && !/^https?:\/\//i.test(v))
        return {ok: false as const, error: `${s.name} must start with http:// or https://`};
      if (v && s.type === 'color' && !/^#[0-9a-f]{6}$/i.test(v))
        return {ok: false as const, error: `${s.name} must be a color like #22c55e.`};
      if (v === '') delete plain[id]; else plain[id] = v;
    }
    changed.push(id);
  }
  if (!changed.length) return {ok: false as const, error: 'Nothing to save.'};
  await prisma.$transaction([
    prisma.platformSetting.upsert({where: {key: PLAIN_KEY},
      update: {value: JSON.stringify(plain)}, create: {key: PLAIN_KEY, value: JSON.stringify(plain)}}),
    prisma.platformSetting.upsert({where: {key: SECRET_KEY},
      update: {value: encryptCredentials(secrets)}, create: {key: SECRET_KEY, value: encryptCredentials(secrets)}}),
  ]);
  return {ok: true as const, changed, state: await getHubState()};
}
