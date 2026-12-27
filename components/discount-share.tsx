'use client';
// Share-link landing: remember the code, then send the shopper to checkout
// (cart has items) or the shop — DiscountApply auto-applies it at checkout.
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { discountStorageKey } from './discount-apply';

export function DiscountShare({ slug, code }: { slug: string; code: string }) {
  const router = useRouter();
  useEffect(() => {
    try { localStorage.setItem(discountStorageKey(slug), code); } catch {}
    let hasCart = false;
    try { hasCart = (JSON.parse(localStorage.getItem(`storvia-cart-${slug}`) || '[]') as unknown[]).length > 0; } catch {}
    router.replace(`/s/${slug}/${hasCart ? 'checkout' : 'shop'}?discount=${encodeURIComponent(code)}`);
  }, [slug, code, router]);
  return (
    <div className="card" style={{ maxWidth: 420, margin: 'clamp(16px,6vw,48px) auto', textAlign: 'center' }} aria-busy="true">
      <p style={{ margin: 0, overflowWrap: 'anywhere' }}>🎟️ <b>{code}</b></p>
      <p className="muted">Code lag raha hai — checkout par discount khud lag jayega…</p>
    </div>
  );
}
export default DiscountShare;
