import {NextResponse} from 'next/server';

/**
 * Safe-method consumption guard for stateful emailed-link GETs
 * (dec30-next79): token download (burns downloadsLeft), account
 * download (burns downloadsUsed) and payment-retry (mints a provider
 * session) are GETs because they ride in email links — but a HEAD
 * (Next auto-HEAD invokes the GET handler when no HEAD is exported),
 * a browser/scanner prefetch or prerender, or a subresource embed
 * (<img src>) must never spend the grant / mint the session before
 * the buyer actually clicks. Unsubscribe and subscribe-confirm
 * already refuse GET mutation for this scanner reason; consuming
 * GETs get the same protection without breaking the emailed link:
 * a real click is a document navigation (or a header-less client).
 *
 * Fail-closed only on positive signals: HEAD, a prefetch/prerender
 * purpose header, or a subresource Sec-Fetch-Dest. Absent headers
 * (non-browser clients, older browsers) pass, as before.
 */
const SUBRESOURCE_DESTS = new Set([
  'image', 'script', 'style', 'font', 'media', 'audio', 'video',
  'object', 'embed', 'iframe', 'frame', 'worker', 'serviceworker',
  'sharedworker', 'manifest', 'track', 'xslt',
]);

export function isNonConsumingRequest(req: Request): boolean {
  if (req.method === 'HEAD') return true;
  const purpose = [
    req.headers.get('sec-purpose'),
    req.headers.get('purpose'),
    req.headers.get('x-purpose'),
    req.headers.get('x-moz'),
  ].filter(Boolean).join(' ').toLowerCase();
  if (purpose.includes('prefetch') || purpose.includes('prerender')) return true;
  const dest = (req.headers.get('sec-fetch-dest') || '').trim().toLowerCase();
  return SUBRESOURCE_DESTS.has(dest);
}

/** Uniform refusal: no token/order validity oracle, nothing consumed,
 *  no rate bucket burned (callers check this first). */
export function nonConsumingResponse(req: Request): NextResponse {
  const head = req.method === 'HEAD';
  return NextResponse.json(
    {error: 'Open this link directly to continue.'},
    {status: head ? 405 : 403,
     headers: {'Cache-Control': 'no-store', ...(head ? {Allow: 'GET'} : {})}});
}

/** Explicit HEAD for consuming GET routes: never the auto-HEAD
 *  fallthrough into the GET handler. */
export function consumingHeadResponse(): NextResponse {
  return NextResponse.json(
    {error: 'Open this link directly to continue.'},
    {status: 405, headers: {'Cache-Control': 'no-store', Allow: 'GET'}});
}
