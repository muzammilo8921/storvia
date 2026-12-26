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
 * messages leak schema/hosts/PII): pass through ONLY canned allowlisted
 * phrasing. A message must match a known validation shape, use a plain
 * charset, and carry no PII-shaped content (email, phone/long digit run,
 * URL, token-like string, quoted user input); anything else — including a
 * well-meant lib message that interpolates a customer email/name — becomes
 * the caller's fallback. Add new shapes here deliberately, never widen to
 * "any short message".
 */
const SAFE_SHAPES: RegExp[] = [
  /^(Invalid|Unknown|Bad|Missing|Enter|Add|Choose|Select)\b[^@]*\.?$/i,
  /^[A-Za-z][A-Za-z ]{0,40} (not found|is required|is too (long|short|large|small)|must be .{1,80}|cannot .{1,80}|already exists|is not (available|allowed|active|pending))\.?$/i,
  /^[A-Za-z][A-Za-z ]{0,40} (failed|mismatch|pending)\.?$/i,
  /^(Owner billing is Stripe only|Card payment (could not start|is not connected)|No active subscription|Plan switch failed|Cancel failed|Provider returned no checkout session|Subscription binding pending|Binding mismatch|Payment (not pending|reference mismatch)|Mode changed: paste the matching webhook signing secret too|Stripe (secret|webhook) key must start with [a-z_, ]+|Customer not found in this store|Store not found|Invalid adjustment)\.?$/i,
  /^Add: [A-Za-z][A-Za-z, ]{0,80}\.$/,
  /^[A-Z][A-Z_]{2,30}$/, // internal sentinel codes (e.g. LOYALTY) mapped by callers
];
const PII_SHAPE =
  /@|https?:\/\/|www\.|\b\d{7,}\b|\+?\d(?:[\s-]?\d){8,}|\b(?:whsec|sk|rk|pk)_[A-Za-z0-9_-]{6,}|\b[A-Za-z0-9_-]{32,}\b|["'`<>]|prisma|P\d{4}\b|invocation|ECONN|ENOTFOUND|ETIMEDOUT|node_modules|\/home\/|passwordHash/i;

export function safeErrorMessage(e: unknown, fallback: string): string {
  const m = e instanceof Error ? e.message.trim() : '';
  if (!m || m.length > 160 || /[\r\n]/.test(m)) return fallback;
  if (PII_SHAPE.test(m)) return fallback;
  if (!/^[A-Za-z0-9][A-Za-z0-9 ,.:;()'’/_-]*$/.test(m)) return fallback;
  return SAFE_SHAPES.some((re) => re.test(m)) ? m : fallback;
}
