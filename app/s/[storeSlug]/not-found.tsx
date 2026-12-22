import type { Metadata } from 'next';
import ErrorPage from '../../../components/error-page';

export const metadata: Metadata = {
  title: 'Store not found — Storvia',
  robots: { index: false, follow: false },
};

export default function StoreNotFound() {
  return (
    <ErrorPage
      code="404"
      title="Store not found"
      message="This store doesn't exist, is unpublished, or the product link has changed. Check the store address, or discover other stores on Storvia."
    />
  );
}
