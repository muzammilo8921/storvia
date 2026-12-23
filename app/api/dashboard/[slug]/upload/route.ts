import { NextResponse } from 'next/server';
import { requireStore, rateLimit } from '@/lib/auth';
import { MAX_PRODUCT_IMAGE_BYTES, sniffImageType, isValidProductImageUrl, productImageError } from '@/lib/product-images';
import { storeUploadedImage, uploadQuotaError } from '@/lib/uploads';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// POST multipart {file} -> durable storage (Vercel Blob when
// BLOB_READ_WRITE_TOKEN is set, else Postgres — never ephemeral local disk)
// and returns {ok,url}. POST JSON {url} -> validates/normalizes a remote image
// URL without fetching it (no SSRF surface). Store members only (requireStore).
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireStore(slug);
  if (!ctx) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  if (!rateLimit(`upload:${ctx.store.id}:${(ctx.user as any).id}`, 60, 10 * 60_000))
    return NextResponse.json({ error: 'Too many uploads. Wait a few minutes and try again.' }, { status: 429 });

  const type = req.headers.get('content-type') || '';
  if (type.includes('application/json')) {
    const body = await req.json().catch(() => null);
    const url = typeof body?.url === 'string' ? body.url.trim() : '';
    if (!url || !isValidProductImageUrl(url))
      return NextResponse.json({ error: productImageError(url) }, { status: 400 });
    return NextResponse.json({ ok: true, url });
  }

  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) return NextResponse.json({ error: 'Choose an image file to upload.' }, { status: 400 });
  if (file.size === 0) return NextResponse.json({ error: 'That file is empty.' }, { status: 400 });
  if (file.size > MAX_PRODUCT_IMAGE_BYTES)
    return NextResponse.json({ error: `Image is too large (max ${MAX_PRODUCT_IMAGE_BYTES / 1024 / 1024} MB).` }, { status: 413 });

  const bytes = new Uint8Array(await file.arrayBuffer());
  const sniffed = sniffImageType(bytes);
  if (!sniffed)
    return NextResponse.json({ error: 'Only PNG, JPG, WebP, GIF or AVIF images can be uploaded.' }, { status: 415 });

  const quota = await uploadQuotaError(ctx.store.id, file.size);
  if (quota) return NextResponse.json({ error: quota }, { status: 413 });
  try {
    const stored = await storeUploadedImage(ctx.store.id, bytes, sniffed);
    return NextResponse.json({ ok: true, url: stored.url, size: file.size, mime: sniffed.mime });
  } catch (e) {
    console.error('[upload] durable storage failed:', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Upload failed. Try again, or paste an image URL.' }, { status: 502 });
  }
}
