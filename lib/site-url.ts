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
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL}`
      : 'http://localhost:3000');
  try {
    const u = new URL(raw);
    // Production: an http:// public origin downgrades every emailed
    // token link (unsubscribe, billing, recovery) to cleartext. Upgrade
    // the scheme, keep the configured host; localhost stays as-is.
    if (process.env.NODE_ENV === 'production' && u.protocol === 'http:'
      && u.hostname !== 'localhost' && u.hostname !== '127.0.0.1')
      u.protocol = 'https:';
    return u.origin;
  } catch {
    return 'http://localhost:3000';
  }
}
