import type { Metadata } from 'next';
import ErrorPage from '../components/error-page';

export const metadata: Metadata = {
  title: 'Page not found — Storvia',
  description: 'The page you are looking for does not exist on Storvia.',
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <ErrorPage
      code="404"
      title="This page wandered off"
      message="The page you are looking for doesn't exist, was moved, or the store link may have changed. Check the address, or head back home to keep shopping and selling."
    />
  );
}
