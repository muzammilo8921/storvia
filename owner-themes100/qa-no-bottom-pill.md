# QA — NO bottom pill menu (owner + 6 themes)

## Rule / scope
- No fixed/sticky bottom pill/tab/ARC nav anywhere: `/`, `/owner-login`,
  `/owner/**`, `/s/[storeSlug]/**` for themes
  `minimal|bold|elegant|fresh|luxe|rose`.
- Navigation lives only in top header (`.header`, homepage `.sv-navwrap>.sv-nav`
  sticky-top pill is allowed — it is NOT bottom) + normal in-flow footer.
- Pill-shaped buttons/labels are fine (`.ft-btn`, `.ft-cat span`, `.pill`);
  only a bottom-anchored navigation container fails.

## Current repo state (checked 2026-12-22, grep only)
- No bottom-pill component/selector exists: no `BottomNav|bottom-nav|pill-nav`
  in `app/**`/`components/**`. Removal already documented in
  `app/optimize.css:2` and `app/home-mobile.css:1` ("REMOVED — no reserved stack").
- `app/s/[storeSlug]/full-themes.css:103` mobile block adds no bottom nav;
  `.ft-home/.ft-hero/.ft-marquee/.ft-cats/.ft-grid/.ft-banner/.ft-quotes/.ft-news`
  are all in-flow. Keep it that way in the rebuild.
- Storefront shell `app/s/[storeSlug]/layout.tsx:22-36`: `.sv-storefront.theme-<preset>`
  > `AnnouncementBar` + `StoreHeader` + `main.container` + `StoreFooter`.
  Do not insert any nav between `</main>` and `StoreFooter` or after it.
- Residuals that can LOOK like / reserve space for a pill — clean or verify:
  1. `app/home.css:42` `.sv-top{position:fixed;bottom:96px}` (back-to-top) —
     overridden to `bottom:calc(16px+env(safe-area-inset-bottom))` in
     `app/optimize.css` + `app/home-mobile.css`. Single round button = OK,
     but it must not grow links/labels; hide in short landscape (already done).
  2. `app/accessibility.css:67` `html{scroll-padding-bottom:112px}` + stale
     "bottom pill nav" comment — reduce to `24px` (match `app/optimize.css:5`,
     which loads later in `app/layout.tsx` and currently wins). Dead reserve
     space = phantom pill gap at page end / anchor jumps.
  3. Stale comments mentioning pill nav (`app/scroll-spy.css:2`,
     `components/modal-drawer.tsx:33`, `components/cursor-glow.tsx:11`,
     `components/scroll-spy.tsx:40`) — update so nobody re-adds it; z-index
     notes (pill=90) must not be reused for a new bottom bar.
- NOT violations (do not delete): product-only `.sticky-buy`
  (`components/sticky-buy-bar.tsx`, rendered only in
  `app/s/[storeSlug]/product/[id]/page.tsx:63` behind `quickbuy` app,
  `position:sticky;bottom:12px` in `app/globals.css:42`), checkout sticky CTA
  (`app/s/[storeSlug]/checkout/checkout-glass.css:41`), WhatsApp float
  (`components/whatsapp-button.tsx`, app-gated), toasts/modals/drawers.
  QA must still confirm none of these render on theme home / owner pages.

## Static gate (run before merge; expect only allowlisted hits)
```bash
cd ~/workspace/storvia
grep -RniE "bottom[-_ ]?(pill|nav|tab|menu)|pill[-_ ]?nav|BottomNav|MobileNav|arc-nav" \
  --include="*.tsx" --include="*.css" app components   # expect: comments only, then 0
grep -RnE "position:\s*fixed" --include="*.css" app components
# allowlist: .sv-home::before, .sv-progress(top), .sv-top, modal/drawer,
# gallery, cursor-glow, theme-editor, skip-link. Anything new + bottom = FAIL.
grep -RnE "padding-bottom:\s*(9[0-9]|1[0-9]{2})px|scroll-padding-bottom:\s*(9[0-9]|1[0-9]{2})px" \
  --include="*.css" app   # expect: 0 (no reserved pill stack)
```

## Runtime gate (each theme × 360×740, 412×915, 768×1024, 1440×900)
Routes: `/s/<slug>` (set preset per theme), `/s/<slug>/shop`, `/`, `/owner-login`, `/owner`.
Scroll top → middle → very bottom; screenshot bottom viewport. Assert in console:
```js
// FAIL if any visible fixed/sticky element hugs the bottom edge with >=2 links
[...document.querySelectorAll('body *')].filter(el=>{
  const s=getComputedStyle(el),r=el.getBoundingClientRect();
  return ['fixed','sticky'].includes(s.position)&&r.height>0&&r.width>120
    &&Math.abs(innerHeight-r.bottom)<40&&el.querySelectorAll('a,button').length>=2
    &&!el.closest('.sticky-buy,.modal,.drawer,[role=dialog]');
}).map(el=>el.className) // expect []
document.querySelector('.sv-storefront')?.className // theme-<preset> present
```
- Footer fully visible at scroll end: last footer link tappable, not covered
  by `.sv-top`/WhatsApp float; no ~100px dead gap under footer.
- Header nav reachable on mobile (burger/menu in `StoreHeader`), cart +
  search + account in header only — nothing duplicated at bottom.
- Keyboard: Tab to last footer link — focus not obscured (scroll-padding fix).
- Safe-area: notched device/emulator — footer padding =
  `calc(22px + env(safe-area-inset-bottom))` (`app/optimize.css` `.footer`),
  no extra pill-height padding on `body/.sv-home/.sv-storefront`.
- Owner: `/owner-login` and `/owner` sidebar (`.dash .osb`, sticky-top row on
  mobile per `app/optimize.css`) never collapse into a bottom pill; logout
  stays in sidebar.

## If a pill reappears
Delete the component + its CSS + reserved `padding-bottom` together; never
ship a `display:none` kill-switch as the fix (dead DOM still focusable/AT-visible
if toggled). Re-run static + runtime gates on all 6 themes before sign-off.

## Sign-off checklist
- [ ] Static greps clean (allowlist only)  - [ ] 6 themes × 4 viewports pass
- [ ] `/`, `/owner-login`, `/owner` pass   - [ ] Footer end reachable, no dead gap
- [ ] `.sticky-buy` only on product page   - [ ] Stale pill comments removed
