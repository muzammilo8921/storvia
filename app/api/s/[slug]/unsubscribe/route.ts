import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sharedRateLimited } from '@/lib/auth-guard';
import { clientIp } from '@/lib/rate-limit';
import { applyUnsubscribe } from '@/lib/marketing';
import {jsonRoute} from '@/lib/api-error';
import {readFormDataCapped,readJsonCapped} from '@/lib/capped-body';

// Store unsubscribe — signed token, POST only, mirroring the platform
// route. No bare-email path (anyone could unsubscribe anyone), and the
// token is accepted in the POST body only: a bare token in a URL
// mutating on GET is prefetched by mail scanners and leaks via logs /
// referrers. The one exception is RFC 8058 one-click, where mail
// clients POST `List-Unsubscribe=One-Click` (form body) to the
// List-Unsubscribe URL — still a POST, still the signed token.
// A suspended store must still honour opt-outs: suspension blocks
// selling, never a recipient's right to stop marketing mail.

// GET never mutates and never validates the token (no validity oracle):
// it only tells the caller a confirmation POST is required. Humans land
// on /s/<slug>/unsubscribe, which POSTs after an explicit tap.
async function GETHandler() {
  return NextResponse.json(
    { ok: true, confirmRequired: true,
      message: 'Open the unsubscribe page from your email and confirm to unsubscribe.' },
    { headers: { 'Cache-Control': 'no-store' } });
}

async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  // No status filter: suspended stores still process opt-outs.
  const store = await prisma.store.findUnique({ where: { slug }, select: { id: true } });
  if (!store) return NextResponse.json({ error: 'Store not found' }, { status: 404 });
  if (await sharedRateLimited(null, 'store-unsubscribe-ip:' + slug, clientIp(req.headers), 60, 3600_000))
    return NextResponse.json({ error: 'Too many attempts. Try again later.' }, { status: 429 });
  const contentType = req.headers.get('content-type') || '';
  let token = '';
  if (contentType.includes('application/x-www-form-urlencoded') ||
      contentType.includes('multipart/form-data')) {
    // RFC 8058 one-click: token rides the List-Unsubscribe URL, the form
    // body must carry the one-click marker.
    const form = await readFormDataCapped(req, 16_384); // public: streamed cap, chunked-safe
    if (String(form?.get('List-Unsubscribe') || '') !== 'One-Click')
      return NextResponse.json({ error: 'This unsubscribe link is invalid or expired.' }, { status: 400 });
    token = new URL(req.url).searchParams.get('t') || '';
  } else {
    const body: any = (await readJsonCapped(req,16384)) ?? {};
    token = typeof body?.token === 'string' ? body.token : '';
  }
  if (!token || token.length > 2000)
    return NextResponse.json(
      { error: 'Use the unsubscribe link in one of our emails to unsubscribe.' },
      { status: 400 });
  const r = await applyUnsubscribe({ storeId: store.id, token });
  if (!r.ok) return NextResponse.json({ error: 'This unsubscribe link is invalid or expired.' }, { status: 400 });
  return NextResponse.json({ ok: true });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
