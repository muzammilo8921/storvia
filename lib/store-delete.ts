import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import {prisma} from './prisma';
import {authSecret} from './session-security';
import {logActivity} from './auth';
import {domainOf,domainHosts,domainClaimedByOther,slugHistoryOf,SLUG_RESERVATION_MS,withDomainClaimLock} from './store-domains';
import {detachDomainHosts} from './vercel-domains';
import {deleteBlobUrls} from './uploads';
import {maskedActorIdentity} from './whatsapp-otp-shared'; // dec31-next117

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
  historySlugs: string[]; customDomain: string;
  /** Blob URL count at capture only — the URLs themselves are written
   *  chunked+encrypted into purge markers inside the delete tx (see
   *  assertCapturesFresh), never held as one unbounded in-memory list. */
  blobCount: number;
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
    select: {id: true, slug: true, settings: true, owner: {select: {email: true, emailVerifiedAt: true}}},
  });
  if (!store) return null;
  const blobCount = await (prisma as any).uploadedImage.count({
    where: {storeId, storage: 'blob', url: {not: ''}}});
  return {
    storeId: store.id,
    slug: store.slug,
    // dec31-next117: marker owner= is parsed for the slug-reclaim
    // exception (verified-only since next116) — an unverified given
    // email there handed the exception to the claimed victim, and
    // the reserved address embedded the full phone in the marker.
    ownerEmail: store.owner?.emailVerifiedAt ? String(store.owner.email || '').toLowerCase() : '',
    // Only still-live reservations: copying expired history into the
    // delete marker re-reserved long-freed slugs for another 30 days.
    historySlugs: slugHistoryOf(store.settings)
      .filter(h => Date.now() - Date.parse(h.at) < SLUG_RESERVATION_MS)
      .map(h => h.slug),
    customDomain: domainOf(store).customDomain || '',
    blobCount,
    settings: store.settings || '',
  };
}

/** Blob purge markers: URLs are paged (500/chunk) inside the delete
 *  tx and stored AES-256-GCM-encrypted in activityLog rows
 *  (action 'store.deleted.blobs', detail 'store=<id> v1:…'), so memory
 *  stays bounded however many uploads a store has, the purge list
 *  survives the cascade delete, and quarantined/pending CDN URLs are
 *  never plaintext in the owner-visible activity log. Cleanup deletes
 *  each chunk's objects, then its marker; a failed chunk keeps its
 *  marker for a later retry instead of leaking untracked objects. */
const blobPurgeKey = () =>
  createHash('sha256').update(authSecret() + ':blob-purge:v1').digest();
function encryptBlobChunk(storeId: string, urls: string[]): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', blobPurgeKey(), iv);
  c.setAAD(Buffer.from(storeId));
  const ct = Buffer.concat([c.update(JSON.stringify(urls), 'utf8'), c.final()]);
  return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'),
    ct.toString('base64url')].join(':');
}
function decryptBlobChunk(storeId: string, enc: string): string[] | null {
  try {
    const [v, iv, tag, ct] = enc.split(':');
    if (v !== 'v1') return null;
    const d = createDecipheriv('aes-256-gcm', blobPurgeKey(), Buffer.from(iv, 'base64url'));
    d.setAAD(Buffer.from(storeId));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    const urls = JSON.parse(Buffer.concat(
      [d.update(Buffer.from(ct, 'base64url')), d.final()]).toString('utf8'));
    return Array.isArray(urls) ? urls.filter(u => typeof u === 'string') : null;
  } catch { return null; }
}

/** Inside the delete tx: pin each capture to the live row (exact slug
 *  + settings) under the per-store upload lock, and write blob purge
 *  markers page by page so uploads landing after capture are purged
 *  too, not leaked. Throws STORE_CHANGED on drift — caller rolls back
 *  (markers included) and retries. */
export async function assertCapturesFresh(
  tx: any, caps: StoreDeleteCapture[], actorEmail = 'system',
): Promise<void> {
  for (const cap of caps) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${cap.storeId}))`;
    const fresh = await tx.store.findUnique({
      where: {id: cap.storeId}, select: {slug: true, settings: true},
    });
    if (!fresh || fresh.slug !== cap.slug || (fresh.settings || '') !== cap.settings)
      throw Object.assign(new Error('Store changed while deleting. Reload and try again.'), {code: 'STORE_CHANGED'});
    let after = '';
    cap.blobCount = 0;
    for (;;) {
      const page = await tx.uploadedImage.findMany({
        where: {storeId: cap.storeId, storage: 'blob', url: {not: ''},
          ...(after ? {id: {gt: after}} : {})},
        select: {id: true, url: true}, orderBy: {id: 'asc'}, take: 500,
      });
      if (!page.length) break;
      const urls: string[] = [...new Set<string>(page.map((u: any) => u.url as string))];
      cap.blobCount += urls.length;
      await tx.activityLog.create({data: {
        actor: maskedActorIdentity(actorEmail), action: 'store.deleted.blobs',
        detail: `store=${cap.storeId} ${encryptBlobChunk(cap.storeId, urls)}`,
      }});
      if (page.length < 500) break;
      after = page[page.length - 1].id;
    }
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
      actor: maskedActorIdentity(actorEmail), action: 'store.deleted',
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
    let detachAttempted = false;
    try {
      const detachNotes = await withDomainClaimLock(async tx => {
        const inner: string[] = [];
        // One total scan+detach budget under the global lock (see
        // app/api/domains detachIfOrphaned): scan time counts, so
        // lock-hold cannot pass the 30s tx timeout after detaching.
        const lockStart = Date.now();
        if (await domainClaimedByOther(cap.customDomain, cap.storeId, tx, Date.now() + 10_000)) return inner; // batch64 scan deadline under lock
        const left = 15_000 - (Date.now() - lockStart);
        if (left < 1_000) {
          inner.push(`domain ${cap.customDomain} detach not attempted (detach budget exhausted by the claim check) — remove it in the Vercel project settings if still attached`);
          return inner;
        }
        detachAttempted = true;
        inner.push(...await detachDomainHosts(domainHosts(cap.customDomain), left));
        return inner;
      }, 30_000);
      notes.push(...detachNotes);
    } catch (e:any) {
      const lockTimeout=['P2028','P2034','55P03'].includes(e?.code)
        ||/transaction.*(timeout|timed out)|advisory|lock timeout/i.test(String(e?.message||''));
      console.error('[store-delete] detach lock failed:', e?.code||'', e instanceof Error ? e.message : e);
      notes.push(detachAttempted
        ? `domain ${cap.customDomain} detach attempted but result unconfirmed (${lockTimeout?'lock/transaction timed out':'claim check failed after detach'}) — check the Vercel project settings and remove it there if still attached`
        : `domain ${cap.customDomain} detach not attempted (${lockTimeout?'domain lock busy — lock wait timed out':'claim check failed'}) — remove it in the Vercel project settings if still attached`);
    }
  }
  // Purge blob objects chunk by chunk from the encrypted markers
  // written in the delete tx; each marker is deleted only after its
  // objects are gone, so a failure leaves a retryable record.
  {
    // Attempt each marker ONCE per cleanup call: the old loop
    // re-fetched from the head while any chunk progressed, so a
    // marker whose row-delete kept failing (objects already gone)
    // looped forever, and poison chunks were recounted every pass.
    // Failed/poison markers stay for the cron sweep; notes say so.
    let remaining = 0, poison = 0, listFailed = false;
    const attempted = new Set<string>();
    for (;;) {
      const markers = await (prisma as any).activityLog.findMany({
        where: {action: 'store.deleted.blobs',
          detail: {startsWith: `store=${cap.storeId} `},
          ...(attempted.size ? {id: {notIn: [...attempted]}} : {})},
        select: {id: true, detail: true}, orderBy: {id: 'asc'}, take: 20,
      }).catch((e:any) => { listFailed = true;
        console.error('[store-delete] cleanup marker list failed:',e?.code||'',
          e instanceof Error?e.message:e);
        return null; });
      if (!markers) break;
      if (!markers.length) break;
      for (const m of markers) {
        attempted.add(m.id);
        const urls = decryptBlobChunk(cap.storeId,
          String(m.detail).slice(`store=${cap.storeId} `.length));
        if (!urls) { poison++; remaining++; continue; }
        let ok = false;
        for (let attempt = 0; attempt < 3 && !ok; attempt++) {
          if (attempt) await sleep(300 * attempt);
          ok = await deleteBlobUrls(urls).catch(() => false);
        }
        if (ok) {
          // Exact reread pin (id+detail): a marker row changed since the
          // list must not be deleted on this chunk's success.
          const del = await (prisma as any).activityLog.deleteMany(
            {where: {id: m.id, detail: m.detail}}).catch(() => ({count: 0}));
          if (!del.count) remaining++; // objects gone, marker kept for sweep
        } else remaining++;
      }
    }
    if (listFailed)
      notes.push('blob purge markers could not be listed (kept for retry)');
    else if (remaining !== 0)
      notes.push(`${remaining} blob purge chunk(s) may remain on CDN (markers kept for retry${poison ? `; ${poison} unreadable — AUTH_SECRET rotated?` : ''})`);
    else if (!opts.markerWritten && cap.blobCount > 0)
      notes.push(`${cap.blobCount} blob image(s) may remain on CDN`);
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
    await assertCapturesFresh(tx, [cap], actorEmail);
    const del = await tx.store.deleteMany({
      where: {id: storeId, slug: cap.slug, settings: cap.settings},
    });
    if (!del.count) throw Object.assign(new Error('Store changed while deleting. Reload and try again.'), {code: 'STORE_CHANGED'});
  }, {maxWait: 15_000, timeout: 60_000});
  return cleanupDeletedStore(cap, actorEmail, {markerWritten: true})
    .catch((e:any) => {console.error('[store-delete] cleanup failed:',cap.slug,e?.code||'',e instanceof Error?e.message:e);
     return [`cleanup incomplete for ${cap.slug} — domain/blob purge kept for retry`]});
}

/** Blob purge sweep (batch59 pending loop): markers whose cleanup
 *  failed at delete time had no retry job — CDN objects leaked until
 *  someone noticed. One bounded pass over the oldest markers: decrypt,
 *  delete objects, delete marker only on success. Undecryptable or
 *  failed markers stay for the next run (counted, cursor-skipped so
 *  poison at the head cannot block newer purges).
 *  Wired into the daily media-gc cron. */
export async function sweepBlobPurgeMarkers(
  opts: {limit?: number; deadlineMs?: number} = {},
): Promise<{markers: number; purged: number; failed: number; undecryptable: number; listFailed: boolean}> {
  const limit = Math.min(100, Math.max(1, opts.limit ?? 50));
  const deadline = Date.now() + (opts.deadlineMs ?? 120_000);
  // Cursor past poison: taking only the oldest `limit` markers meant
  // `limit` undecryptable/failed markers at the head blocked every
  // newer purge forever. Page through up to 10x examined markers,
  // purging up to `limit` successes; poison stays, counted, skipped.
  let purged = 0, failed = 0, undecryptable = 0, examined = 0, listFailed = false;
  let after = '';
  while (purged < limit && examined < limit * 10 && Date.now() <= deadline) {
    const markers = await (prisma as any).activityLog.findMany({
      where: {action: 'store.deleted.blobs', ...(after ? {id: {gt: after}} : {})},
      select: {id: true, detail: true}, orderBy: {id: 'asc'},
      take: Math.min(50, limit * 10 - examined),
    }).catch((e:any) => { listFailed = true;
      console.error('[store-delete] blob sweep list failed:', e?.code||'', e instanceof Error?e.message:e);
      return null; });
    if (!markers) break; // list failure is NOT "no markers": caller reports partial
    if (!markers.length) break;
    for (const m of markers) {
      after = m.id; examined++;
      if (purged >= limit || Date.now() > deadline) break;
      const match = /^store=([A-Za-z0-9_-]+) (v1:.+)$/.exec(String(m.detail || ''));
      const urls = match ? decryptBlobChunk(match[1], match[2]) : null;
      if (!urls) { undecryptable++; continue; }
      const ok = await deleteBlobUrls(urls, Math.max(1, deadline - Date.now())).catch(() => false); // chunk fetch capped by remaining budget (batch65)
      if (ok) {
        const del = await (prisma as any).activityLog.deleteMany(
          {where: {id: m.id, detail: m.detail}}).catch(() => ({count: 0}));
        if (del.count) purged++; else failed++;
      } else failed++;
    }
    if (markers.length < 50) break;
  }
  if (failed || undecryptable || listFailed)
    console.error('[store-delete] blob sweep incomplete:', {purged, failed, undecryptable, examined, listFailed});
  return {markers: examined, purged, failed, undecryptable, listFailed};
}
