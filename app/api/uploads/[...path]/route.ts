import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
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
const notFound=()=>new Response('Not found',{status:404,
  headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});

/** AVIF structural verification cannot strip metadata boxes, so an AVIF
 *  carrying an Exif/XMP item is refused outright rather than served with
 *  possible GPS/location data. (Other formats are stripped by
 *  verifyImage: JPEG APP1/APP13/COM, PNG eXIf/text, WebP EXIF/XMP.) */
function avifHasMetadata(b:Uint8Array):boolean{
  // dec30-next89: aligned with lib/image-verify — lowercase 'exif'
  // item and uuid/loci boxes are metadata too, not just exact 'Exif'.
  const s=Buffer.from(b).toString('latin1').toLowerCase();
  return s.includes('exif')||s.includes('application/rdf+xml')
    ||s.includes('uuid')||s.includes('loci');
}

/** Serve ONLY verified, metadata-stripped bytes whose sniffed type matches
 *  the claimed extension; any mismatch is a uniform 404. Legacy rows/files
 *  predate verification, so stored bytes are never trusted as-is. */
function serveVerified(raw:Uint8Array,ext:string){
  const verified=verifyImage(raw);
  if(!verified.ok||verified.sniffed.ext!==ext)return notFound();
  if(ext==='avif'&&avifHasMetadata(verified.bytes))return notFound();
  return new Response(verified.bytes as any,
    {headers:headers(UPLOAD_MIME_BY_EXT[ext],verified.bytes.length)});
}

// Serves durable uploads: /api/uploads/<id>.<ext> from Postgres
// (lib/uploads.ts; Vercel Blob uploads return their CDN URL directly and
// never hit this route). Legacy /api/uploads/<storeId>/<name> local files
// are still read when present. Strict segment whitelists make path
// traversal impossible; content type comes from the sniffed type, never
// the request.
async function GETHandler(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path: parts } = await params;
  if (!Array.isArray(parts)) return notFound();
  if (parts.length === 1) {
    const m = /^([A-Za-z0-9_-]+)\.(png|jpg|gif|webp|avif)$/.exec(parts[0] || '');
    if (!m) return notFound();
    const row = await (prisma as any).uploadedImage.findUnique({ where: { id: m[1] } }).catch(() => null);
    // ONLY explicitly ready + DB-backed rows serve. Legacy rows with null/
    // empty status or storage (pre-verification era) previously slipped
    // through `(row.status && row.status!=='ready')` and served raw bytes
    // including EXIF/GPS. Null is not ready: fail closed with 404.
    if (!row || row.ext !== m[2] || row.status !== 'ready' || row.storage !== 'db')
      return notFound();
    // Recorded mime must agree with the extension; disagreement means the
    // row is corrupt/tampered — uniform 404, never guess a content type.
    if (row.mime !== UPLOAD_MIME_BY_EXT[row.ext]) return notFound();
    const data = new Uint8Array(row.data);
    if (!data.length) return notFound();
    if (row.size && row.size !== data.length) return notFound();
    if (row.sha256 && createHash('sha256').update(data).digest('hex') !== row.sha256)
      return notFound();
    // Re-verify + strip on serve: even a ready row whose bytes somehow
    // carry EXIF/XMP/comments (legacy import, manual DB edit) is served
    // cleaned, and a sniffed-type mismatch is 404.
    return serveVerified(data, m[2]);
  }
  if (parts.length !== 2) return notFound();
  const [storeId, name] = parts;
  const m = /^[a-z0-9]+-[a-f0-9]+\.(png|jpg|gif|webp|avif)$/.exec(name || '');
  if (!/^[A-Za-z0-9_-]+$/.test(storeId || '') || !m) return notFound();
  try {
    const raw = new Uint8Array(await readFile(path.join(process.cwd(), 'uploads', storeId, name)));
    return serveVerified(raw, m[1]);
  } catch { return notFound(); }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
