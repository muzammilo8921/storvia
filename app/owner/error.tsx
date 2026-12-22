'use client';

import { useEffect } from 'react';
import ErrorPage, { retryButtonStyle } from '../../components/error-page';

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error('[storvia] segment error', error); }, [error]);
  return (
    <ErrorPage code="500" compact title="Owner panel hit a snag" message="This owner-panel page failed to load. Platform data is safe — retry, and use the reference below if it persists." digest={error.digest}>
      <button type="button" onClick={() => reset()} style={retryButtonStyle}>Try again</button>
    </ErrorPage>
  );
}
