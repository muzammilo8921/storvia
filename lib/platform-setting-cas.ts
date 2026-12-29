import {prisma} from './prisma';

/**
 * Compare-and-swap mutation of one PlatformSetting JSON/encrypted doc
 * (dec29-next54). These docs (app catalog overrides, platform
 * integrations, owner billing credentials) were read-modify-write via
 * upsert: two concurrent owner actions each read the same prev doc and
 * the later upsert silently overwrote the earlier one — a disabled app
 * came back enabled, a cleared Blob/Stripe credential resurrected from
 * a concurrent group save's blank-means-keep prev, a site save vanished.
 * Same value-CAS pattern newsletter-campaigns already uses: write only
 * if the row still holds the exact value we read; on a miss re-read and
 * re-apply the mutation to the fresh doc (bounded retries, then an
 * honest conflict error — never a silent overwrite).
 *
 * `fn` receives the current raw value (null = no row) and returns the
 * new raw value, or null to delete the row. It may be called more than
 * once (once per attempt) and must be pure apart from validation
 * throws, which abort the mutation with nothing written.
 */
export async function mutatePlatformSetting(
  key: string,
  fn: (raw: string | null) => string | null,
  attempts = 6,
): Promise<string | null> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const row = await prisma.platformSetting.findUnique({where: {key}});
    const raw = row?.value ?? null;
    const next = fn(raw);
    if (next === raw) return raw;
    if (next === null) {
      if (raw === null) return null;
      const r = await prisma.platformSetting.deleteMany({where: {key, value: raw}});
      if (r.count === 1) return null;
      continue; // someone saved meanwhile: re-read, delete the fresh doc
    }
    if (raw === null) {
      try {
        await prisma.platformSetting.create({data: {key, value: next}});
        return next;
      } catch (e: any) {
        if (e?.code === 'P2002') continue; // concurrent create won: CAS over it
        throw e;
      }
    }
    const r = await prisma.platformSetting.updateMany({
      where: {key, value: raw}, data: {value: next}});
    if (r.count === 1) return next;
  }
  throw new Error('Settings changed at the same time. Reload and try again.');
}

/** Delete a PlatformSetting doc without resurrecting/being overwritten
 *  by a concurrent save: CAS on the exact value read, retrying over
 *  fresher docs until the clear lands (clear intent wins). */
export async function clearPlatformSetting(key: string): Promise<void> {
  await mutatePlatformSetting(key, () => null);
}
