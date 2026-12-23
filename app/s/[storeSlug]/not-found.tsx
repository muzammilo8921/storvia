import type { Metadata } from 'next';
import { StoreNotFound } from '../../../components/store-not-found';
export const metadata: Metadata = {
  title: 'Page not found',
  robots: { index: false, follow: false },
};
export default function NotFound() {
  return <StoreNotFound />;
}
