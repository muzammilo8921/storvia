'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { setCart } from './storefront';

/** Landing for the recovery-email link: restores the abandoned cart
 *  (live prices/stock from the server) into this browser, then checkout. */
export function AbandonedRecover({ slug }: { slug: string }) {
  const router = useRouter();
  const token = useSearchParams().get('t') || '';
  const [err, setErr] = useState('');
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const r = await fetch(`/api/s/${slug}/recover?t=${encodeURIComponent(token)}`);
        const d = await r.json().catch(() => ({}));
        if (!live) return;
        if (!r.ok || !Array.isArray(d.items) || !d.items.length) {
          setErr(d.error || 'This recovery link is invalid or expired.');
          return;
        }
        setCart(slug, d.items);
        router.replace(`/s/${slug}/checkout`);
      } catch {
        if (live) setErr('Something went wrong restoring your cart. Please try again.');
      }
    })();
    return () => { live = false; };
  }, [slug, token, router]);
  return (
    <div className="card" style={{ textAlign: 'center', padding: 50 }}>
      {err ? (
        <>
          <h2>Cart could not be restored</h2>
          <p className="muted">{err}</p>
          <Link className="btn" href={`/s/${slug}/shop`}>Continue shopping</Link>
        </>
      ) : (
        <>
          <h2>Restoring your cart…</h2>
          <p className="muted">One moment, we are bringing your items back.</p>
        </>
      )}
    </div>
  );
}
