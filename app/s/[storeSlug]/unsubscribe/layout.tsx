import { privatePageMetadata } from '@/lib/seo';
// Page is a client component, so its noindex metadata lives here
// (was inheriting the store homepage metadata + canonical).
export const metadata = privatePageMetadata('Unsubscribe');
export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
