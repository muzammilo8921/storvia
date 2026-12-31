/** dec30-next91: natija (error/kamyabi) form ke upar likha jata tha,
 * button neeche — mobile par shopper ko kuch badla nazar nahi aata tha,
 * wo dobara dabata tha (duplicate order/review/return ka darr).
 * Natija screen par na ho to wahan le jao + focus karo; pehle se
 * dikh raha ho to page hilao mat. */
export function revealShopperResult(id: string) {
  if (typeof document === 'undefined') return;
  const go = (tries: number) => {
    const el = document.getElementById(id);
    if (!el) { if (tries > 0) setTimeout(() => go(tries - 1), 200); return; }
    const r = el.getBoundingClientRect();
    if (r.top < 0 || r.bottom > window.innerHeight) {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
    }
    el.focus({ preventScroll: true });
  };
  requestAnimationFrame(() => setTimeout(() => go(3), 30));
}
