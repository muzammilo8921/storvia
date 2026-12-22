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
      const product = pathname.match(new RegExp(`^/s/${slug}/product/([^/]+)`));
      if (product) once(`pr:${product[1]}`, 'product_view', { productId: decodeURIComponent(product[1]) });
      if (pathname === `${base}/checkout`) once('checkout', 'checkout_start');
      if (pathname === `${base}/confirmation`) {
        const order = new URLSearchParams(window.location.search).get('order') || 'placed';
        once(`purchase:${order}`, 'purchase');
      }
    }

    const readQty = () => {
      try {
        const items = JSON.parse(localStorage.getItem(`storvia-cart-${slug}`) || '[]');
        return Array.isArray(items) ? items.reduce((a, i) => a + (Number(i?.quantity) || 0), 0) : 0;
      } catch { return 0; }
    };
    if (cartQty.current === null) cartQty.current = readQty();
    const onCart = () => {
      const q = readQty();
      if (cartQty.current !== null && q > cartQty.current) send('add_to_cart');
      cartQty.current = q;
    };
    window.addEventListener('storvia-cart', onCart);
    return () => window.removeEventListener('storvia-cart', onCart);
  }, [pathname, slug]);

  return null;
}
