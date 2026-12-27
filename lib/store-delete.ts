import {prisma} from './prisma';
import {logActivity} from './auth';
import {domainOf,domainHosts,domainClaimedByOther,slugHistoryOf} from './store-domains';
import {detachDomain} from './vercel-domains';
import {deleteBlobUrls} from './uploads';

/**
 * Store deletion cleanup (batch54). A bare prisma.store.delete cascades
 * DB rows but left three things behind:
 *  - the slug: instantly squattable by another store, inheriting the
 *    deleted store's shared links/QR/customers (rename reserves the old
 *    slug 30 days; deletion reserved nothing);
 *  - the custom domain: still attached to hosting with a live cert;
 *  - Blob images: public CDN copies lived forever (rows cascade, the
 *    objects do not), including quarantined/pending uploads.
 * Capture before the delete, clean up after it. Cleanup is best-effort
 * and logged — it never resurrects or blocks the deletion itself.
 */
export type StoreDeleteCapture = {
  storeId: string; slug: string; ownerEmail: string;
  historySlugs: string[]; customDomain: string; blobUrls: string[];
};

export async function captureStoreForDelete(storeId: string): Promise<StoreDeleteCapture | null> {
  const store: any = await prisma.store.findUnique({
    where: {id: storeId},
    select: {id: true, slug: true, settings: true, owner: {select: {email: true}}},
  }).catch((e:any) => {console.error('[store-delete] capture failed:',e instanceof Error?e.message:e);return null});
  if (!store) return null;
  // Paginate: a silent take:5000 cap leaked every Blob object past it.
  const uploads: {url:string}[] = [];
  for (let skip = 0; ; skip += 1000) {
    const page = await (prisma as any).uploadedImage.findMany({
      where: {storeId, storage: 'blob', url: {not: ''}},
      select: {url: true}, orderBy: {id: 'asc'}, skip, take: 1000,
    }).catch((e:any) => {console.error('[store-delete] blob capture failed:',e instanceof Error?e.message:e);return null});
    if (!page) break;
    uploads.push(...page);
    if (page.length < 1000) break;
  }
  return {
    storeId: store.id,
    slug: store.slug,
    ownerEmail: String(store.owner?.email || '').toLowerCase(),
    historySlugs: slugHistoryOf(store.settings).map(h => h.slug),
    customDomain: domainOf(store).customDomain || '',
    blobUrls: uploads.map((u: any) => u.url),
  };
}

/** Run AFTER the store row is gone. Writes the slug-reservation marker
 *  slugReservedByOther reads, detaches the domain if unclaimed, and
 *  deletes Blob objects. Returns human notes for the activity log. */
export async function cleanupDeletedStore(
  cap: StoreDeleteCapture, actorEmail: string,
): Promise<string[]> {
  const notes: string[] = [];
  const history = [...new Set(cap.historySlugs.filter(s => s && s !== cap.slug))];
  // Marker format is parsed by slugReservedByOther — keep slug=/history=/
  // owner= tokens space-separated, slug first with a trailing space.
  await logActivity(actorEmail, 'store.deleted',
    `slug=${cap.slug} ${history.length ? `history=${history.join(',')} ` : ''}owner=${cap.ownerEmail || '-'}`);
  if (cap.customDomain) {
    const claimed = await domainClaimedByOther(cap.customDomain, cap.storeId).catch(() => true);
    if (!claimed) {
      for (const host of domainHosts(cap.customDomain)) {
        // Re-check the claim right before each detach (apex + www twin):
        // another store may have claimed+verified the host since the
        // first check, and detaching then would take THEIR store offline.
        if (await domainClaimedByOther(cap.customDomain, cap.storeId).catch(() => true)) break;
        let r = await detachDomain(host).catch(() => ({ok: false, detail: ''}));
        if (!r.ok) r = await detachDomain(host).catch(() => ({ok: false, detail: ''})); // one retry
        if (!r.ok) notes.push(`domain ${host} detach failed`);
      }
    }
  }
  if (cap.blobUrls.length) {
    const ok = await deleteBlobUrls(cap.blobUrls).catch(() => false);
    if (!ok) notes.push(`${cap.blobUrls.length} blob image(s) may remain on CDN`);
  }
  if (notes.length)
    await logActivity(actorEmail, 'store.deleted.cleanup', `${cap.slug}: ${notes.join('; ')}`);
  return notes;
}

/** Capture + delete + cleanup for a single store. Throws if the store
 *  row cannot be deleted (caller reports); cleanup never throws. */
export async function deleteStoreCleanly(storeId: string, actorEmail: string): Promise<void> {
  const cap = await captureStoreForDelete(storeId);
  await prisma.store.delete({where: {id: storeId}});
  if (cap) await cleanupDeletedStore(cap, actorEmail).catch(() => []);
}
