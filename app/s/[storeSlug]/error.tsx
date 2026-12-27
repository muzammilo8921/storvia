'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import ErrorPage, { retryButtonStyle } from '../../../components/error-page';

/** Shopper-facing store error: Roman, and every exit stays inside this
 * store (store home / order tracking) — never the Storvia platform
 * home, seller dashboard or signup, which only confuse a buyer. */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const pathname = usePathname() || '';
  const slug = pathname.match(/^\/s\/([^/]+)/)?.[1] || '';
  useEffect(() => { console.error('[storvia] segment error', error); }, [error]);
  return (
    <ErrorPage
      code="500"
      compact
      roman
      showPlatformLinks={false}
      homeHref={slug ? `/s/${slug}` : '/'}
      homeLabel="Store par wapas jayein"
      secondaryHref={slug ? `/s/${slug}/track` : '/faq'}
      secondaryLabel="Order track karein"
      title="Store khulne mein masla aa gaya"
      message="Ye safha load nahi ho saka. Dobara koshish karein — agar aap order kar rahay thay, to dobara order karne se pehle apna order track karke dekh lein, taake do order na ban jayein."
      digest={error.digest}
    >
      <button type="button" onClick={() => reset()} style={retryButtonStyle}>Dobara koshish karein</button>
    </ErrorPage>
  );
}
