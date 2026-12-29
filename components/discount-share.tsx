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
      <p className="muted">Code yaad kar liya hai — checkout par cart is code ke qabil hua to discount lag jayega, warna wahan wajah saaf likhi aayegi. COD par bhi chalega — aam cheezon par email lazmi nahi, download/membership/subscription ke liye email chahiye hoga.</p>
      <p style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', margin: '14px 0 0' }}>
        <a className="btn" style={{ minHeight: 52, alignItems: 'center' }} href={`/s/${slug}/checkout?discount=${encodeURIComponent(code)}`}>Checkout par jayein</a>
        <a className="btn secondary" style={{ minHeight: 52, alignItems: 'center' }} href={`/s/${slug}/shop?discount=${encodeURIComponent(code)}`}>Shopping karein</a>
      </p>
      <p className="muted" style={{ fontSize: 13, marginTop: 10 }}>Page khud na badlay to upar wala button dabayein — code yaad rakha gaya hai.</p>
    </div>
  );
}
export default DiscountShare;
