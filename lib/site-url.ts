import {isLoopbackHost} from './url-guard'; // shared loopback set incl. mapped IPv6 ::ffff:7f00:1 (inline sets missed it)
/** Canonical public origin for sitemap.xml / robots.txt (no trailing slash).
 * Set NEXT_PUBLIC_APP_URL (or APP_URL / NEXT_PUBLIC_URL) in production,
 * e.g. https://storvia.example.com — falls back to localhost for dev. */
export function siteUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    // Production with no configured origin: the deployment's own Vercel
    // host over https, never http://localhost in emailed token links.
    (process.env.NODE_ENV === 'production'
      && (process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL)
      ? `https://${(process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || '').replace(/^https?:\/\//,'').split('/')[0]}`
      : 'http://localhost:3000');
  const rawVercelHost = (process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || '')
    .replace(/^https?:\/\//,'').split('/')[0].split(':')[0].toLowerCase(); // strip any port
  // Strict hostname labels: the old [a-z0-9.-]+ waved through "a..b" /
  // "-x-" shapes that mint a broken (or lookalike) public origin.
  const vercelHost = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(rawVercelHost)
    ? rawVercelHost : '';
  try {
    const u = new URL(raw);
    // Only http(s) origins are ever legitimate: a configured ftp:// or
    // javascript: value previously passed through as the public origin
    // of every emailed token/billing link.
    if (u.protocol !== 'http:' && u.protocol !== 'https:')
      throw new Error('bad scheme');
    // Production: an http:// public origin downgrades every emailed
    // token link (unsubscribe, billing, recovery) to cleartext. Upgrade
    // the scheme, keep the configured host; localhost stays as-is.
    // Loopback is the whole 127/8 + *.localhost + [::1] (URL hostname
    // keeps IPv6 brackets) — the old localhost/127.0.0.1 list let a
    // configured https://127.0.0.2 / https://x.localhost origin strand
    // every emailed token link on the recipient's machine, while the
    // billing/payment gates (next26) already refused the same hosts.
    // Trailing dot: https://localhost. / x.localhost. is the same
    // loopback host but dodged every check above (webhook/delivery
    // validators already strip it); 0/8 strands links like 0.0.0.0.
    const host = u.hostname.toLowerCase().replace(/\.+$/, '');
    const loopback = isLoopbackHost(host);
    if (process.env.NODE_ENV === 'production' && u.protocol === 'http:' && !loopback)
      u.protocol = 'https:';
    // Production loopback origin (https://localhost included) strands
    // every emailed token/billing link on the recipient's own machine;
    // billing already refuses it. Prefer the deployment's real host.
    if (process.env.NODE_ENV === 'production' && vercelHost && loopback)
      return `https://${vercelHost}`;
    // Production nonstandard port (batch63): https://host:8443 as the
    // canonical origin put every emailed token/billing link on a
    // non-canonical origin (billing/payment gates already refuse it,
    // so links disagreed with checkout). Prefer the deployment host;
    // else canonicalise to the bare https origin. Dev loopback ports
    // (localhost:3000) are untouched.
    if (process.env.NODE_ENV === 'production' && u.port && !loopback) {
      if (vercelHost) return `https://${vercelHost}`;
      u.port = '';
    }
    // Userinfo in a configured origin is never legitimate in a link.
    if (u.username || u.password) { u.username = ''; u.password = ''; }
    return u.origin;
  } catch {
    // Invalid configured origin in production: the deployment's own
    // https host, never http://localhost in a payable/emailed link.
    if (process.env.NODE_ENV === 'production' && vercelHost)
      return `https://${vercelHost}`;
    return 'http://localhost:3000';
  }
}
