// Tokenised digital delivery. Uniform 404 for bad/expired/revoked/
// exhausted grants so tokens cannot be probed.
import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {claimDownload} from '@/lib/product-types-server';
import {isHttpsUrl} from '@/lib/product-types';
import {sharedRateLimited} from '@/lib/auth-guard';
import {jsonRoute} from '@/lib/api-error';
import {isNonConsumingRequest,nonConsumingResponse,consumingHeadResponse} from '@/lib/prefetch-guard';

async function GETHandler(req: Request, {params}: {params: Promise<{slug: string; token: string}>}) {
  // dec30-next79: HEAD/prefetch/embed must not burn a finite grant
  // (mail scanners prefetch emailed links) — checked before the
  // rate bucket and any token lookup, so no oracle, no lockout.
  if (isNonConsumingRequest(req)) return nonConsumingResponse(req);
  const {slug, token} = await params;
  if (await sharedRateLimited(req, 'download:' + slug, token.slice(0, 16), 30, 3600_000))
    return NextResponse.json({error: 'Too many attempts. Try later.'}, {status: 429});
  const store = await prisma.store.findUnique({where: {slug}, select: {id: true, status: true}});
  // Suspended store delivers nothing (uniform 404, grant NOT consumed:
  // check before claimDownload so unsuspension restores the download).
  if (!store || store.status !== 'active') return NextResponse.json({error: 'Not found'}, {status: 404});
  const hit = await claimDownload(store.id, token);
  // Seller-set file URL: https only, never javascript:/data:/protocol-relative.
  if (hit && !isHttpsUrl(hit.url))
    return NextResponse.json({error: 'This download link is invalid, expired or used up. Contact the store.'}, {status: 404});
  if (!hit) return NextResponse.json({error: 'This download link is invalid, expired or used up. Contact the store.'}, {status: 404});
  const res = NextResponse.redirect(hit.url, 302);
  res.headers.set('Cache-Control', 'no-store');
  res.headers.set('Referrer-Policy', 'no-referrer');
  return res;
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const HEAD=consumingHeadResponse;
