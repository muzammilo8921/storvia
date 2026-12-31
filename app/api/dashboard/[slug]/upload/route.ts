import { NextResponse } from 'next/server';
import {logEvent} from '@/lib/observability'; // dec31-next143
import {assertStoreWritable, isOwnerAdmin} from '@/lib/tenant';
import { requireStore } from '@/lib/auth';
import { sharedRateLimited } from '@/lib/auth-guard';
import { prisma } from '@/lib/prisma';
import { MAX_PRODUCT_IMAGE_BYTES, isValidProductImageUrl, productImageError } from '@/lib/product-images';
import { verifyImage } from '@/lib/image-verify';
import { storeVerifiedImage, quarantineUpload, deleteUpload, storageConfig, uploadUsage } from '@/lib/uploads';
import {jsonRoute} from '@/lib/api-error';
import {isUploadReferenced} from '@/lib/media-gc';
import {readFormDataCapped,readJsonCapped} from '@/lib/capped-body';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Uploads (jan uploads-object-storage + parity C11/C12):
//  GET    -> storage backend (honest config), quota usage, recent uploads
//  POST multipart {file} -> structural verify (magic bytes + full format
//    walk + dimension/pixel caps + EXIF/metadata strip); failures are
//    quarantined (recorded, never served, count toward quota), successes
//    go to Vercel Blob or Postgres — never ephemeral local disk.
//  POST JSON {url} -> validates a remote image URL without fetching it.
//  DELETE ?id= -> delete own upload (+ Blob object); blocked while a
//    product still uses it. Owner/admin only (plain staff cannot delete).
async function GETHandler(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireStore(slug);
  if (!ctx) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  const [usage, uploads] = await Promise.all([
    uploadUsage(ctx.store.id),
    (prisma as any).uploadedImage.findMany({
      where: { storeId: ctx.store.id }, orderBy: { createdAt: 'desc' }, take: 100,
      select: { id: true, status: true, storage: true, url: true, ext: true, size: true, width: true, height: true, quarantineReason: true, createdAt: true },
    }).catch((e:any) => {logEvent('error','upload.list_failed',{err:e?.code||'',message:e instanceof Error?e.message:String(e)});return []}),
  ]);
  return NextResponse.json({
    ok: true, storage: await storageConfig(), usage,
    // Only ready rows expose a URL: a pending blob row carries its
    // deterministic pre-PUT URL before the object exists — handing it
    // out let sellers attach an empty/not-yet file GC later reaps.
    uploads: uploads.map((u: any) => ({ ...u, url: u.status === 'ready'
      ? (u.url || (u.storage === 'db' ? `/api/uploads/${u.id}.${u.ext}` : '')) : '' })),
  });
}

async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireStore(slug);
  if (!ctx) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  const __pw=assertStoreWritable(ctx.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
  if (await sharedRateLimited(null, 'upload', `${ctx.store.id}:${(ctx.user as any).id}`, 60, 10 * 60_000))
    return NextResponse.json({ error: 'Too many uploads. Wait a few minutes and try again.' }, { status: 429 });

  // Reject oversize bodies BEFORE multipart/JSON parsing buffers them
  // (declared length; the per-file size check below still decides).
  const declared = Number(req.headers.get('content-length') || 0);
  if (declared > MAX_PRODUCT_IMAGE_BYTES + 65_536)
    return NextResponse.json({ error: `Image is too large (max ${MAX_PRODUCT_IMAGE_BYTES / 1024 / 1024} MB).` }, { status: 413 });
  const type = req.headers.get('content-type') || '';
  if (type.includes('application/json')) {
    const body = await readJsonCapped(req,16384);
    const url = typeof body?.url === 'string' ? body.url.trim() : '';
    if (!url || !isValidProductImageUrl(url))
      return NextResponse.json({ error: productImageError(url) }, { status: 400 });
    return NextResponse.json({ ok: true, url });
  }

  const form = await readFormDataCapped(req, MAX_PRODUCT_IMAGE_BYTES + 65_536); // streamed cap: chunked body cannot bypass declared-length check
  const file = form?.get('file');
  if (!(file instanceof File)) return NextResponse.json({ error: 'Choose an image file to upload.' }, { status: 400 });
  if (file.size === 0) return NextResponse.json({ error: 'That file is empty.' }, { status: 400 });
  if (file.size > MAX_PRODUCT_IMAGE_BYTES)
    return NextResponse.json({ error: `Image is too large (max ${MAX_PRODUCT_IMAGE_BYTES / 1024 / 1024} MB).` }, { status: 413 });

  const bytes = new Uint8Array(await file.arrayBuffer());
  const verified = verifyImage(bytes);
  if (!verified.ok) {
    const quarantineId = await quarantineUpload(ctx.store.id, bytes, verified.sniffed, verified.reason)
      .catch((e:any) => {logEvent('error','upload.quarantine_failed',{message:e instanceof Error?e.message:String(e)});return null});
    return NextResponse.json(
      { error: verified.reason, quarantined: !!quarantineId, quarantineId },
      { status: verified.sniffed ? 422 : 415 },
    );
  }
  try {
    const stored = await storeVerifiedImage(ctx.store.id, verified.bytes, verified.sniffed, verified.width, verified.height, verified.stripped);
    return NextResponse.json({
      ok: true, id: stored.id, url: stored.url, storage: stored.storage,
      size: verified.bytes.length, mime: verified.sniffed.mime,
      width: stored.width, height: stored.height,
      ...(stored.stripped.length ? { strippedMetadata: stored.stripped } : {}),
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Upload failed. Try again, or paste an image URL.';
    const quota = /limit reached/i.test(message);
    // Storage misconfiguration (local-disk selected, Blob token missing/
    // malformed) must reach the seller/owner verbatim: masking it as a
    // generic failure hides that uploads are paused and files are NOT
    // being saved anywhere. Other storage errors stay generic.
    const config = /UPLOAD_STORAGE|Blob token|local disk|object storage/i.test(message);
    if (!quota) logEvent('error','upload.storage_failed',{message});
    return NextResponse.json(
      { error: quota || config ? message : 'Upload failed. Try again, or paste an image URL.' },
      { status: quota ? 413 : config ? 503 : 502 });
  }
}

async function DELETEHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireStore(slug);
  if (!ctx) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  // Deleting store media is destructive — plain staff may upload, not delete.
  if (!isOwnerAdmin(ctx.role)) return NextResponse.json({ error: 'Owner/admin only.' }, { status: 403 });
  const __pw=assertStoreWritable(ctx.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
  const id = new URL(req.url).searchParams.get('id') || '';
  if (!/^[A-Za-z0-9_-]+$/.test(id)) return NextResponse.json({ error: 'Upload id required.' }, { status: 400 });
  const row = await (prisma as any).uploadedImage.findFirst({ where: { id, storeId: ctx.store.id } }).catch(() => null);
  if (!row) return NextResponse.json({ error: 'Upload not found.' }, { status: 404 });
  // In use anywhere (product image/media/options, variant, collection,
  // page/blog, theme/sections/settings, draft themes, saved sections)?
  // Checking only Product.image let deletes break theme/gallery images.
  // Unknown (query failure) counts as in use — never delete blind.
  const inUse = await isUploadReferenced(row).catch(() => true);
  if (inUse)
    return NextResponse.json({ error: 'This image is still used somewhere in your store (product, theme, page or blog). Remove it there first, then delete it here.' }, { status: 409 });
  const { blobDeleted, skipped } = await deleteUpload(row);
  if (skipped) return NextResponse.json({ error: 'This image changed just now. Refresh and try again.' }, { status: 409 });
  return NextResponse.json({ ok: true, ...(blobDeleted === false ? { warning: 'Removed from Storvia, but the object-storage copy could not be deleted — check BLOB_READ_WRITE_TOKEN.' } : {}) });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
export const DELETE=jsonRoute(DELETEHandler);
