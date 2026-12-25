import {NextResponse} from 'next/server';

/**
 * JSON-error wrapper for API route handlers: an unhandled throw (DB hiccup,
 * provider failure) must return `{error}` JSON with a 500, never Next's HTML
 * error page (clients parse JSON; HTML breaks them and can leak stack detail
 * in dev). The real error is logged server-side only — never echoed, since
 * Prisma/provider messages carry schema, hosts and query detail.
 * Usage: `export const GET = jsonRoute(async (req, ctx) => { ... })` or wrap
 * an existing handler declaration. Responses the handler returns itself
 * (JSON, redirects, file downloads) pass through untouched.
 */
export function jsonRoute<A extends unknown[]>(
  handler: (...args: A) => Promise<Response> | Response,
): (...args: A) => Promise<Response> {
  return async (...args: A) => {
    try {
      return await handler(...args);
    } catch (e) {
      console.error('[api] unhandled route error:', e instanceof Error ? e.message : e);
      return NextResponse.json(
        {error: 'Something went wrong. Please try again.'},
        {status: 500, headers: {'Cache-Control': 'no-store'}},
      );
    }
  };
}

/**
 * For catches that mix intentional validation errors (thrown by our lib code
 * with user-facing text) with infrastructure errors (Prisma/provider, whose
 * messages leak schema/hosts): pass through only short, single-line messages
 * with no infrastructure markers; everything else becomes the fallback.
 */
export function safeErrorMessage(e: unknown, fallback: string): string {
  const m = e instanceof Error ? e.message : '';
  if (!m || m.length > 200 || /[\r\n]/.test(m)) return fallback;
  if (/prisma|P\d{4}\b|invocation|ECONN|ENOTFOUND|ETIMEDOUT|node_modules|\/home\/|passwordHash|invalid `/i.test(m))
    return fallback;
  return m;
}
