// Generated app icons (agent 093): one distinct glass-gradient squircle icon
// per catalog app in public/app-icons/<key>.svg (unique gradient + glyph),
// replacing the shared generic line icon. Unknown/future apps fall back to
// default.svg so a new catalog entry never renders a broken image.
//
// r2-059 (icons quality): the SVGs draw their squircle inset (rect 4,4 88x88
// in a 96 viewBox) with transparent corners, so a CSS box-shadow on the <img>
// cast a larger, squarer shadow than the visible icon — a boxy halo floating
// behind each glyph on the light glass cards. filter: drop-shadow follows the
// SVG's alpha shape instead, so the shadow hugs the actual squircle. The icon
// is also decorative at both call sites (apps.tsx / owner-apps.tsx render the
// app name as the adjacent <h3>), so alt="… icon" only duplicated that heading
// for screen readers; it is now aria-hidden with empty alt. `name` stays in
// the props API for call-site compatibility / future standalone use.
const KNOWN = new Set([
  'reviews', 'wishlist', 'loyalty', 'abandoned', 'freeshipping',
  'recently', 'countdown', 'whatsapp', 'backinstock', 'quickbuy',
]);
export function appIconSrc(key: string) {
  return `/app-icons/${KNOWN.has(key) ? key : 'default'}.svg`;
}
export function AppIcon({ appKey, size = 52 }: { appKey: string; name?: string; size?: number }) {
  return (
    <img
      src={appIconSrc(appKey)}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      draggable={false}
      style={{
        display: 'block',
        flex: 'none',
        userSelect: 'none',
        filter: 'drop-shadow(0 6px 14px rgba(15,23,42,.28))',
      }}
    />
  );
}
