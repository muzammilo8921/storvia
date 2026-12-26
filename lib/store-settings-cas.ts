// Presence-aware, compare-and-swap writes for the Store.settings JSON
// blob. Two failure modes this closes:
// - Lost update: routes merged over the settings snapshot taken at auth
//   time and wrote unconditionally, so two concurrent saves (checkout +
//   taxes, two tabs) silently clobbered each other's keys.
// - Defaults wiping stored values: normalizers fill omitted fields with
//   defaults, so a partial save must merge ONLY the keys present in the
//   request over the fresh stored blob first, then normalize the merged
//   result (defaults then apply only to never-stored fields).
// The write is a CAS on the exact previous settings string (and theme
// string when the mutation also writes theme); on contention the
// mutation re-runs against the fresh row, bounded, then 409.
import {prisma} from './prisma';
import {parseJSON} from './utils';

export type SettingsMutation<T> =
  | {settings: Record<string, any>; extra?: Record<string, any>; value: T}
  | {error: string; status?: number};

export async function updateStoreSettingsCas<T>(
  storeId: string,
  mutate: (fresh: {
    store: any;
    settings: Record<string, any>;
  }) => SettingsMutation<T>,
): Promise<{ok: true; value: T; settings: Record<string, any>}
  | {ok: false; error: string; status: number}> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const store: any = await prisma.store.findUnique({where: {id: storeId}});
    if (!store) return {ok: false, error: 'Store not found.', status: 404};
    const settingsRaw = store.settings ?? '';
    const parsed = parseJSON<any>(settingsRaw, {});
    const settings = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed : {};
    const out = mutate({store, settings});
    if ('error' in out)
      return {ok: false, error: out.error, status: out.status || 400};
    const writesTheme = !!out.extra && 'theme' in out.extra;
    const claimed = await prisma.store.updateMany({
      where: {
        id: storeId, settings: settingsRaw,
        ...(writesTheme ? {theme: store.theme ?? ''} : {}),
      } as any,
      data: {settings: JSON.stringify(out.settings), ...(out.extra || {})} as any,
    });
    if (claimed.count === 1)
      return {ok: true, value: out.value, settings: out.settings};
    // Someone else saved in between: re-merge over their fresh blob.
  }
  return {ok: false, status: 409,
    error: 'Settings were just changed in another tab. Reload and save again.'};
}

/** Only the keys actually present (own property, not undefined) in a
 *  request object — the presence patch. Omitted = keep stored, never
 *  reset to a normalizer default. */
export function presentPatch<T extends Record<string, any>>(
  obj: unknown, keys?: readonly string[],
): Record<string, any> {
  const out: Record<string, any> = {};
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out;
  for (const k of keys || Object.keys(obj as any)) {
    if (Object.prototype.hasOwnProperty.call(obj, k)
      && (obj as any)[k] !== undefined)
      out[k] = (obj as any)[k];
  }
  return out;
}
