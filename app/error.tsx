'use client';

import { useEffect } from 'react';
import ErrorPage, { retryButtonStyle } from '../components/error-page';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[storvia] route error', error);
  }, [error]);

  return (
    <ErrorPage
      code="500"
      title="Something went wrong"
      message="An unexpected error stopped this page from loading. Your store, products and orders are safe — try again, and contact support with the reference below if it keeps happening."
      digest={error.digest}
    >
      <button type="button" onClick={() => reset()} style={retryButtonStyle}>
        Try again
      </button>
    </ErrorPage>
  );
}
