import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { UPLOAD_MIME_BY_EXT } from '@/lib/product-images';
import { prisma } from '@/lib/prisma';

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
export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path: parts } = await params;
  if (!Array.isArray(parts)) return new Response('Not found', { status: 404 });
  if (parts.length === 1) {
    const m = /^([A-Za-z0-9_-]+)\.(png|jpg|gif|webp|avif)$/.exec(parts[0] || '');
    if (!m) return new Response('Not found', { status: 404 });
    const row = await (prisma as any).uploadedImage.findUnique({ where: { id: m[1] } }).catch(() => null);
    if (!row || row.ext !== m[2]) return new Response('Not found', { status: 404 });
    const data = new Uint8Array(row.data);
    return new Response(data, { headers: headers(UPLOAD_MIME_BY_EXT[row.ext] || row.mime, data.length) });
  }
  if (parts.length !== 2) return new Response('Not found', { status: 404 });
  const [storeId, name] = parts;
  const m = /^[a-z0-9]+-[a-f0-9]+\.(png|jpg|gif|webp|avif)$/.exec(name || '');
  if (!/^[A-Za-z0-9_-]+$/.test(storeId || '') || !m) return new Response('Not found', { status: 404 });
  try {
    const data = await readFile(path.join(process.cwd(), 'uploads', storeId, name));
    return new Response(new Uint8Array(data), { headers: headers(UPLOAD_MIME_BY_EXT[m[1]], data.length) });
  } catch { return new Response('Not found', { status: 404 }); }
}
