import type { MetadataRoute } from 'next';
import { siteUrl } from '@/lib/site-url';

export const dynamic = 'force-dynamic';

/** robots.txt — public storefront/marketing pages crawlable; owner, seller
 * dashboard, API, auth and per-visitor storefront pages (cart/checkout/
 * account/wishlist/track/recover/confirmation/search) kept out of indexes. */
export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/api/',
        '/dashboard/',
        '/owner/',
        '/login',
        '/signup',
        '/owner-login',
        '/forgot-password',
        '/onboarding',
        '/support',
        '/s/*/account',
        '/s/*/cart',
        '/s/*/checkout',
        '/s/*/confirmation',
        '/s/*/recover',
        '/s/*/search',
        '/s/*/track',
        '/s/*/wishlist',
        '/s/*/unsubscribe',
      ],
    },
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
