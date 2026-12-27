import {prisma} from './prisma';
import {logActivity} from './auth';
import {domainOf,domainHosts,domainClaimedByOther,slugHistoryOf,SLUG_RESERVATION_MS,withDomainClaimLock} from './store-domains';
import {detachDomain} from './vercel-domains';
import {deleteBlobUrls} from './uploads';

/**
 * Store deletion cleanup (batch54, atomicity next19). A bare
 * prisma.store.delete cascades DB rows but left three things behind:
 *  - the slug: instantly squattable by another store, inheriting the
 *    deleted store's shared links/QR/customers (rename reserves the old
 *    slug 30 days; deletion reserved nothing);
 *  - the custom domain: still attached to hosting with a live cert;
 *  - Blob images: public CDN copies lived forever (rows cascade, the
 *    objects do not), including quarantined/pending uploads.
 * Capture before the delete, clean up after it.
 *
 * Atomicity: the slug-reservation marker is written in the SAME
 * transaction as the store/user delete, under the slug-claim lock
 * create+rename take — a marker write failure rolls the delete back
 * (retryable) instead of freeing the slug, and no concurrent create
 * can squat the slug between delete and marker. Capture failures
 * throw BEFORE anything is deleted for the same reason: deleting
 * without a capture silently leaked slug/domain/Blobs. Post-delete
 * cleanup (detach/Blob) retries, and failures are logged + returned
 * as notes, never swallowed as success.
 */
export type StoreDeleteCapture = {
  storeId: string; slug: string; ownerEmail: string;
  historySlugs: string[]; customDomain: string; blobUrls: string[];
  /** Exact settings snapshot: slug history + domain live in it, so a
   *  rename/domain change after capture must abort (recapture), not
   *  delete on stale reservation/detach state. */
  settings: string;
};

/** Null only when the store is already gone (idempotent retry).
 *  DB/capture errors throw so the caller aborts before deleting. */
export async function captureStoreForDelete(storeId: string): Promise<StoreDeleteCapture | null> {
  const store: any = await prisma.store.findUnique({
    where: {id: storeId},
    select: {id: true, slug: true, settings: true, owner: {select: {email: true}}},
  });
  if (!store) return null;
  const uploads = await blobUrlsOf(prisma, storeId);
  return {
    storeId: store.id,
    slug: store.slug,
    ownerEmail: String(store.owner?.email || '').toLowerCase(),
    // Only still-live reservations: copying expired history into the
    // delete marker re-reserved long-freed slugs for another 30 days.
    historySlugs: slugHistoryOf(store.settings)
      .filter(h => Date.now() - Date.parse(h.at) < SLUG_RESERVATION_MS)
      .map(h => h.slug),
    customDomain: domainOf(store).customDomain || '',
    blobUrls: uploads,
    settings: store.settings || '',
  };
}

/** All Blob URLs for a store, cursor-paginated by id: offset paging
 *  skips/duplicates rows when uploads land or vanish mid-scan, and a
 *  silent cap leaked every object past it. Errors throw (fail closed:
 *  abort before delete, retry) — a partial list would delete the
 *  store and leak the rest with no record of their URLs. */
export async function blobUrlsOf(client: any, storeId: string): Promise<string[]> {
  const urls: string[] = [];
  let after = '';
  for (;;) {
    const page = await client.uploadedImage.findMany({
      where: {storeId, storage: 'blob', url: {not: ''}, ...(after ? {id: {gt: after}} : {})},
      select: {id: true, url: true}, orderBy: {id: 'asc'}, take: 1000,
    });
    urls.push(...page.map((u: any) => u.url));
    if (page.length < 1000) return urls;
    after = page[page.length - 1].id;
  }
}

/** Inside the delete tx: pin each capture to the live row (exact slug
 *  + settings) under the per-store upload lock, and refresh Blob URLs
 *  so uploads landing after capture are purged too, not leaked.
 *  Throws STORE_CHANGED on drift — caller rolls back and retries. */
export async function assertCapturesFresh(tx: any, caps: StoreDeleteCapture[]): Promise<void> {
  for (const cap of caps) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${cap.storeId}))`;
    const fresh = await tx.store.findUnique({
      where: {id: cap.storeId}, select: {slug: true, settings: true},
    });
    if (!fresh || fresh.slug !== cap.slug || (fresh.settings || '') !== cap.settings)
      throw Object.assign(new Error('Store changed while deleting. Reload and try again.'), {code: 'STORE_CHANGED'});
    cap.blobUrls = [...new Set([...cap.blobUrls, ...(await blobUrlsOf(tx, cap.storeId))])];
  }
}

/** Marker detail parsed by slugReservedByOther — keep slug=/history=/
 *  owner= tokens space-separated, slug first with a trailing space. */
export function slugReservationMarker(cap: StoreDeleteCapture): string {
  const history = [...new Set(cap.historySlugs.filter(s => s && s !== cap.slug))];
  return `slug=${cap.slug} ${history.length ? `history=${history.join(',')} ` : ''}owner=${cap.ownerEmail || '-'}`;
}

/** Write reservation markers inside the caller's delete transaction,
 *  under the slug-claim lock. Call BEFORE the delete in the same tx. */
export async function writeSlugReservationMarkers(
  tx: any, caps: StoreDeleteCapture[], actorEmail: string,
): Promise<void> {
  if (!caps.length) return;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'storvia:slug-claim'}))`;
  for (const cap of caps)
    await tx.activityLog.create({data: {
      actor: actorEmail, action: 'store.deleted',
      detail: slugReservationMarker(cap).slice(0, 500),
    }});
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Run AFTER the store row is gone (marker already written in-tx when
 *  markerWritten). Detaches the domain if unclaimed and deletes Blob
 *  objects, each with retries. Returns human notes for the log. */
export async function cleanupDeletedStore(
  cap: StoreDeleteCapture, actorEmail: string,
  opts: {markerWritten?: boolean} = {},
): Promise<string[]> {
  const notes: string[] = [];
  if (!opts.markerWritten)
    await logActivity(actorEmail, 'store.deleted', slugReservationMarker(cap));
  if (cap.customDomain) {
    // Claim check + detach under the domain-claim lock: outside it a
    // store claiming+verifying the host between check and detach
    // would be taken offline by this cleanup. Lock/DB failure means
    // detach is NOT attempted and the note says so (never success).
    try {
      const detachNotes = await withDomainClaimLock(async tx => {
        const inner: string[] = [];
        if (await domainClaimedByOther(cap.customDomain, cap.storeId, tx)) return inner;
        for (const host of domainHosts(cap.customDomain)) {
          let r = {ok: false, detail: ''};
          for (let attempt = 0; attempt < 3 && !r.ok; attempt++) {
            if (attempt) await sleep(300 * attempt);
            r = await detachDomain(host).catch(() => ({ok: false, detail: ''}));
          }
          if (!r.ok) inner.push(`domain ${host} detach failed${r.detail ? `: ${r.detail}` : ''}`);
        }
        return inner;
      }, 60_000);
      notes.push(...detachNotes);
    } catch (e) {
      console.error('[store-delete] detach lock failed:', e instanceof Error ? e.message : e);
      notes.push(`domain ${cap.customDomain} detach not attempted (lock unavailable) — remove it in the Vercel project settings if still attached`);
    }
  }
  if (cap.blobUrls.length) {
    let ok = false;
    for (let attempt = 0; attempt < 3 && !ok; attempt++) {
      if (attempt) await sleep(300 * attempt);
      ok = await deleteBlobUrls(cap.blobUrls).catch(() => false);
    }
    if (!ok) notes.push(`${cap.blobUrls.length} blob image(s) may remain on CDN`);
  }
  if (notes.length) {
    console.error('[store-delete] cleanup incomplete:', cap.slug, notes.join('; '));
    await logActivity(actorEmail, 'store.deleted.cleanup', `${cap.slug}: ${notes.join('; ')}`);
  }
  return notes;
}

/** Capture + atomic delete+marker + cleanup for a single store.
 *  Already-gone store is a no-op success (delete retry). Throws if
 *  capture or the delete transaction fails — nothing is half-deleted
 *  and the caller can retry. Cleanup never throws. */
export async function deleteStoreCleanly(
  storeId: string, actorEmail: string, opts: {expectedSlug?: string} = {},
): Promise<string[]> {
  const cap = await captureStoreForDelete(storeId);
  if (!cap) return [];
  // Exact-slug reread, fail closed: the seller typed this slug to
  // confirm; if the store was renamed since the confirm screen loaded,
  // deleting on the stale confirmation destroys a differently-named
  // store than the one confirmed. assertCapturesFresh then pins the
  // same slug+settings inside the delete tx.
  if (opts.expectedSlug && cap.slug !== opts.expectedSlug)
    throw Object.assign(new Error('Store address changed. Reload and confirm again.'), {code: 'STORE_CHANGED'});
  await prisma.$transaction(async tx => {
    await writeSlugReservationMarkers(tx, [cap], actorEmail);
    await assertCapturesFresh(tx, [cap]);
    const del = await tx.store.deleteMany({
      where: {id: storeId, slug: cap.slug, settings: cap.settings},
    });
    if (!del.count) throw Object.assign(new Error('Store changed while deleting. Reload and try again.'), {code: 'STORE_CHANGED'});
  }, {maxWait: 15_000, timeout: 30_000});
  return cleanupDeletedStore(cap, actorEmail, {markerWritten: true}).catch(() => []);
}
