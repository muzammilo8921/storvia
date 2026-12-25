import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { UPLOAD_MIME_BY_EXT } from '@/lib/product-images';
import { verifyImage } from '@/lib/image-verify';
import { prisma } from '@/lib/prisma';
import {jsonRoute} from '@/lib/api-error';

export const runtime = 'nodejs';

const headers=(mime:string,len:number)=>({
  'Content-Type':mime,'Content-Length':String(len),
  'Cache-Control':'public, max-age=31536000, immutable',
  'X-Content-Type-Options':'nosniff',
  'Content-Security-Policy':"default-src 'none'; sandbox",
});

// Serves durable uploads: /api/uploads/<id>.<ext> from Postgres
// (lib/uploads.ts; Vercel Blob uploads return their CDN URL directly and
// never hit this route). Legacy /api/uploads/<storeId>/<name> local files
// are still read when present. Strict segment whitelists make path
// traversal impossible; content type comes from the sniffed type recorded
// at upload time, never the request.
async function GETHandler(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path: parts } = await params;
  if (!Array.isArray(parts)) return new Response('Not found', { status: 404 });
  if (parts.length === 1) {
    const m = /^([A-Za-z0-9_-]+)\.(png|jpg|gif|webp|avif)$/.exec(parts[0] || '');
    if (!m) return new Response('Not found', { status: 404 });
    const row = await (prisma as any).uploadedImage.findUnique({ where: { id: m[1] } }).catch(() => null);
    // Only verified, ready, DB-backed rows serve. Quarantined/pending rows
    // and Blob rows (empty data, CDN url) are never served from here.
    if (!row || row.ext !== m[2] || (row.status && row.status !== 'ready') || (row.storage && row.storage !== 'db'))
      return new Response('Not found', { status: 404 });
    const data = new Uint8Array(row.data);
    if (!data.length) return new Response('Not found', { status: 404 });
    return new Response(data as any, { headers: headers(UPLOAD_MIME_BY_EXT[row.ext] || row.mime, data.length) });
  }
  if (parts.length !== 2) return new Response('Not found', { status: 404 });
  const [storeId, name] = parts;
  const m = /^[a-z0-9]+-[a-f0-9]+\.(png|jpg|gif|webp|avif)$/.exec(name || '');
  if (!/^[A-Za-z0-9_-]+$/.test(storeId || '') || !m) return new Response('Not found', { status: 404 });
  try {
    // Legacy local files predate verification: serve only if they still
    // pass structural verification, and serve the metadata-stripped bytes.
    const raw = new Uint8Array(await readFile(path.join(process.cwd(), 'uploads', storeId, name)));
    const verified = verifyImage(raw);
    if (!verified.ok || verified.sniffed.ext !== m[1]) return new Response('Not found', { status: 404 });
    return new Response(verified.bytes as any, { headers: headers(UPLOAD_MIME_BY_EXT[m[1]], verified.bytes.length) });
  } catch { return new Response('Not found', { status: 404 }); }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
