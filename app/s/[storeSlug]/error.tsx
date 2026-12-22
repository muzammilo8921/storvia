'use client';

import { useEffect } from 'react';
import ErrorPage, { retryButtonStyle } from '../../../components/error-page';

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error('[storvia] segment error', error); }, [error]);
  return (
    <ErrorPage code="500" compact title="This store hit a snag" message="The storefront failed to load. Please try again — if you were placing an order, check your confirmation before ordering twice." digest={error.digest}>
      <button type="button" onClick={() => reset()} style={retryButtonStyle}>Try again</button>
    </ErrorPage>
  );
}
