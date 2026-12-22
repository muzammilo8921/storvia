import type { MetadataRoute } from 'next';
import { SITE_DESCRIPTION, SITE_NAME } from '@/lib/seo';

/** Web app manifest (/manifest.webmanifest) — lets browsers offer
 *  "Install Storvia" and gives search/social crawlers the canonical
 *  app name, description and icon. Values mirror lib/seo.ts (single
 *  source of truth) and the root viewport themeColor in app/layout.tsx;
 *  background stays white to match the light white-glass UI. The icon
 *  is the real generated logo (public/logo.webp, 1600x1600). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${SITE_NAME} — Build your store`,
    short_name: SITE_NAME,
    description: SITE_DESCRIPTION,
    id: '/',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#ffffff',
    theme_color: '#6d28d9',
    lang: 'en',
    categories: ['business', 'shopping', 'productivity'],
    icons: [
      {
        src: '/logo.webp',
        sizes: '1600x1600',
        type: 'image/webp',
        purpose: 'any',
      },
    ],
  };
}
