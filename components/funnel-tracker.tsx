'use client';
import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

/** First-party funnel tracker: page/product/checkout/purchase from the
 *  route, add_to_cart from the existing `storvia-cart` event (only when the
 *  cart quantity actually grows). Anonymous per-tab session id; no PII. */
export function FunnelTracker({ slug }: { slug: string }) {
  const pathname = usePathname() || '';
  const sent = useRef<Set<string>>(new Set());
  const cartQty = useRef<number | null>(null);
  const cartItems = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    const sessionId = () => {
      try {
        const k = `storvia-funnel-${slug}`;
        let v = sessionStorage.getItem(k);
        if (!v) {
          v = (crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`).replace(/[^A-Za-z0-9_-]/g, '');
          sessionStorage.setItem(k, v);
        }
        return v;
      } catch { return 'anon-session'; }
    };
    const send = (step: string, extra: Record<string, unknown> = {}) => {
      try {
        fetch(`/api/s/${encodeURIComponent(slug)}/funnel`, {
          method: 'POST', keepalive: true,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ step, sessionId: sessionId(), path: pathname, ...extra }),
        }).catch(() => {});
      } catch { /* tracking must never break the storefront */ }
    };
    const once = (dedupe: string, step: string, extra?: Record<string, unknown>) => {
      if (sent.current.has(dedupe)) return;
      sent.current.add(dedupe); send(step, extra);
    };

    const base = `/s/${slug}`;
    if (pathname === base || pathname.startsWith(`${base}/`)) {
      once(`pv:${pathname}`, 'page_view');
      const product = pathname.match(new RegExp(`^/s/${slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/product/([^/]+)`));
      if (product) { let pid = product[1]; try { pid = decodeURIComponent(product[1]); } catch { /* malformed % escape: keep raw */ } once(`pr:${product[1]}`, 'product_view', { productId: pid }); }
      if (pathname === `${base}/checkout`) once('checkout', 'checkout_start');
      if (pathname === `${base}/confirmation`) {
        const qs = new URLSearchParams(window.location.search);
        const order = qs.get('order') || '';
        // Purchase counts only with the signed order proof from checkout;
        // visiting /confirmation alone must not fake a conversion.
        if (order && qs.get('proof'))
          once(`purchase:${order}`, 'purchase', { order, proof: qs.get('proof') });
      }
    }

    const readCart = (): { productId?: string; quantity?: number }[] => {
      try {
        const items = JSON.parse(localStorage.getItem(`storvia-cart-${slug}`) || '[]');
        return Array.isArray(items) ? items : [];
      } catch { return []; }
    };
    const qtyOf = (items: { quantity?: number }[]) =>
      items.reduce((a, i) => a + (Number(i?.quantity) || 0), 0);
    if (cartQty.current === null) {
      const items = readCart();
      cartQty.current = qtyOf(items);
      cartItems.current = new Map(items.filter((i) => i.productId)
        .map((i) => [i.productId as string, Number(i.quantity) || 0]));
    }
    const onCart = () => {
      const items = readCart();
      const q = qtyOf(items);
      if (cartQty.current !== null && q > cartQty.current) {
        // Attribute to the product whose quantity grew (per-product funnel).
        const prev = cartItems.current;
        const grown = items.find((i) => i.productId &&
          (Number(i.quantity) || 0) > (prev.get(i.productId) || 0));
        send('add_to_cart', grown?.productId ? { productId: grown.productId } : {});
      }
      cartQty.current = q;
      cartItems.current = new Map(items.filter((i) => i.productId)
        .map((i) => [i.productId as string, Number(i.quantity) || 0]));
    };
    window.addEventListener('storvia-cart', onCart);
    return () => window.removeEventListener('storvia-cart', onCart);
  }, [pathname, slug]);

  return null;
}
