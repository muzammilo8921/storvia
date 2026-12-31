/** Maintenance-mode gate (dec31-next119, Sebastián role).
 *
 * Owner Settings promised "Visitors will see the maintenance message
 * instead of the site" / "On — site paused", but isMaintenanceOn had
 * zero callers: turning it on paused nothing — storefronts, checkout,
 * signups and dashboards all stayed live while the owner believed the
 * platform was down (exactly when an emergency pause matters).
 *
 * Enforcement lives in middleware (every page + API, platform and
 * custom-domain hosts alike), which asks /api/maintenance (Node +
 * Prisma, strict settings read) with the same 5s in-instance cache the
 * domain/redirect resolvers use. Pure + edge-safe so middleware and
 * the probe share one definition.
 *
 * Exempt (exact shapes, never broad prefixes a future route could
 * hide under): the owner panel + owner login (the owner must be able
 * to turn it back off; requireOwner still gates inside), logout,
 * signed payment/billing webhooks (money already in flight must
 * settle), secret-gated cron, health, CSP reports, and the resolve
 * endpoint itself. Everything else — visitors, shoppers, sellers,
 * signups, checkout — gets 503 with the owner's message. */

const EXEMPT_EXACT = new Set([
  '/owner-login',
  '/api/auth/owner-login',
  '/api/auth/logout',
  '/api/health',
  '/api/maintenance',
  '/api/csp-report',
]);

export function isMaintenanceExempt(pathname: unknown): boolean {
  const p = typeof pathname === 'string' ? pathname : '';
  if (EXEMPT_EXACT.has(p)) return true;
  if (p === '/owner' || p.startsWith('/owner/')) return true;
  if (p.startsWith('/api/owner/')) return true;
  // Signed webhooks / secret-gated cron: single job/provider segment
  // required, so bare /api/webhooks or /api/cron stay gated.
  if (/^\/api\/webhooks\/(payments|billing)\/[^/]+$/.test(p)) return true;
  if (/^\/api\/cron\/[^/]+$/.test(p)) return true;
  return false;
}

export const DEFAULT_MAINTENANCE_MESSAGE =
  'Storvia is briefly down for maintenance. Please check back soon.';

/** Owner message, trimmed + capped; blank/corrupt falls back. */
export function maintenanceMessage(raw: unknown): string {
  const v = typeof raw === 'string' ? raw.trim().slice(0, 300) : '';
  return v || DEFAULT_MAINTENANCE_MESSAGE;
}

export function escapeMaintenanceHtml(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
