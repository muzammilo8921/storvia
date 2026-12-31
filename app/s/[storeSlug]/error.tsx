'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import ErrorPage, { retryButtonStyle } from '../../../components/error-page';

/** Shopper-facing store error: Roman, and every exit stays inside this
 * store (store home / order tracking) — never the Storvia platform
 * home, seller dashboard or signup, which only confuse a buyer. */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const pathname = usePathname() || '';
  const seg = pathname.match(/^\/s\/([^/]+)/)?.[1] || '';
  let slug='';try{slug=decodeURIComponent(seg)}catch{slug=''} // dec30-next85 encoded/backslash slug href se bahar le jata tha
  if(!/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(slug))slug='';
  const slugPath=slug?encodeURIComponent(slug):'';
  useEffect(() => { console.error('[storvia] segment error', error); }, [error]);
  return (
    <ErrorPage
      code="500"
      compact
      roman
      showPlatformLinks={false}
      homeHref={slugPath ? `/s/${slugPath}` : '/'}
      homeLabel="Store par wapas jayein"
      secondaryHref={slugPath ? `/s/${slugPath}/track` : '/faq'}
      secondaryLabel="Order track karein"
      title="Store khulne mein masla aa gaya"
      message="Ye safha load nahi ho saka. Dobara koshish karein — agar aap order kar rahay thay, to dobara order karne se pehle apna order track karke dekh lein, taake do order na ban jayein."
      digest={error.digest}
    >
      <button type="button" onClick={() => reset()} style={retryButtonStyle}>Dobara koshish karein</button>
    </ErrorPage>
  );
}
