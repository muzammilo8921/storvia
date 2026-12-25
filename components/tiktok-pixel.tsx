'use client';
// TikTok Pixel connect — gap coverage (feature 068). Mounted in the storefront
// layout next to <PixelScripts/>. The shared funnel in components/pixels.tsx
// already handles: base loader + ttq.page(), SPA pageviews, ViewContent,
// InitiateCheckout, CompletePayment, and AddToCart from the main product
// button (trackAddToCart in components/storefront.tsx).
// What it misses: adds from the sticky buy bar and wishlist "move to cart",
// which only call setCart(). This component diffs the cart on 'storvia-cart'
// and fires ttq AddToCart for those, suppressing itself when trackCommerce
// just fired for the same product (window.__svAtc marker) so the main button
// never double-counts. Cart-page quantity edits are excluded by pathname.
// No-ops unless the merchant connected a valid TikTok Pixel ID in
// Dashboard -> Settings -> Pixels & analytics.
import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { getCart } from './storefront';
import {
  validTikTokPixelId, isoCurrency, toContents, cartValue, addedLines, type CartLine,
} from '@/lib/tiktok-pixel';

export function TikTokPixelConnect({ pixelId, slug, currency }: {
  pixelId?: string; slug: string; currency?: string;
}) {
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  pathRef.current = pathname;
  const prevCart = useRef<CartLine[] | null>(null);
  const connected = validTikTokPixelId(pixelId);
  const cur = isoCurrency(currency);

  useEffect(() => {
    if (!connected) return;
    prevCart.current = getCart(slug) as CartLine[]; // seed: pre-filled cart never fires
    const timers: ReturnType<typeof setTimeout>[] = [];
    const onCart = () => {
      const next = getCart(slug) as CartLine[];
      const added = prevCart.current ? addedLines(prevCart.current, next) : [];
      prevCart.current = next;
      if (!added.length) return;
      const path = pathRef.current || '';
      // Own store only: a cart event for this slug must never fire on
      // another store's pages (ttq is page-global across SPA navigation).
      const m = path.match(/^\/s\/([^/]+)/);
      if (m && m[1] !== slug) return;
      if ((window as any).__svPixelBlocked) return;
      if (!/\/(product|wishlist)(\/|$)/.test(path)) return; // sticky bar / wishlist only
      // Main AddToCart dispatches 'storvia-cart' BEFORE trackAddToCart runs,
      // so wait briefly, then skip anything the shared funnel already sent.
      timers.push(setTimeout(() => {
        try {
          const w: any = window;
          const marker = w.__svAtc;
          const covered = marker && Date.now() - marker.ts < 1500
            && (!marker.slug || marker.slug === slug)
            ? added.filter(l => !marker.ids?.includes(l.productId)) : added;
          const tt = w.ttq?.instance && pixelId ? w.ttq.instance(pixelId) : w.ttq;
          if (covered.length && tt?.track) {
            tt.track('AddToCart', {
              contents: toContents(covered), content_type: 'product',
              value: cartValue(covered), currency: cur,
            });
          }
        } catch { /* pixel must never break the shop */ }
      }, 400));
    };
    window.addEventListener('storvia-cart', onCart);
    return () => {
      window.removeEventListener('storvia-cart', onCart);
      timers.forEach(clearTimeout);
    };
  }, [connected, slug, cur, pixelId]);

  return null;
}
