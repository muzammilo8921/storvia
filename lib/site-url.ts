/** Canonical public origin for sitemap.xml / robots.txt (no trailing slash).
 * Set NEXT_PUBLIC_APP_URL (or APP_URL / NEXT_PUBLIC_URL) in production,
 * e.g. https://storvia.example.com — falls back to localhost for dev. */
export function siteUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    'http://localhost:3000';
  try {
    return new URL(raw).origin;
  } catch {
    return 'http://localhost:3000';
  }
}
