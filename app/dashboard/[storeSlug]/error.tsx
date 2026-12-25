'use client';

import { useEffect } from 'react';
import ErrorPage, { retryButtonStyle } from '../../../components/error-page';

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error('[storvia] segment error', error); }, [error]);
  return (
    <ErrorPage code="500" compact title="Dashboard hit a snag" message="This dashboard page failed to load. Your store data is safe in the database — retry, or return home and open the dashboard again." digest={error.digest}>
      <button type="button" onClick={() => reset()} style={retryButtonStyle}>Try again</button>
    </ErrorPage>
  );
}
