// Loading states for Storvia: spinner, shimmer skeletons and full-page
// fallbacks used by Next.js route `loading.tsx` boundaries and by any
// client component waiting on a fetch. Pure presentational (no hooks),
// so it is safe in Server Components, Suspense fallbacks and client code.
// Self-contained styles: no globals.css dependency, nothing to conflict with.
import type { CSSProperties, ReactNode } from 'react';

/* Keyframes are namespaced sv-load-*: the old sv-pulse collided with
   home.css's box-shadow ring pulse (whichever <style> landed last won
   globally, so the homepage live-dot / this logo pulse could swap
   animations), and sv-shimmer/sv-spin duplicated animations.css.
   Shimmer sweeps a ::after with transform (compositor-only) instead of
   animating background-position, which repainted every skeleton block
   on every frame — dashboard/owner loading screens show dozens. */
const KEYFRAMES = `
@keyframes sv-load-spin{to{transform:rotate(360deg)}}
@keyframes sv-load-shimmer{from{transform:translateX(-100%)}to{transform:translateX(100%)}}
@keyframes sv-load-pulse{0%,100%{opacity:1}50%{opacity:.45}}
@keyframes sv-load-fadein{from{opacity:0}to{opacity:1}}
.sv-loading-fade{animation:sv-load-fadein .2s ease both}
.sv-settings-skel{display:grid;grid-template-columns:minmax(0,240px) minmax(0,1fr);gap:20px;align-items:start;min-width:0;position:relative}
@media(max-width:860px){.sv-settings-skel{grid-template-columns:minmax(0,1fr)}}
.sv-skel,.sv-skel-dark{position:relative;overflow:hidden;border-radius:10px}
.sv-skel{background:#eceaf4}
.sv-skel-dark{background:rgba(255,255,255,.08)}
.sv-skel::after,.sv-skel-dark::after{content:"";position:absolute;inset:0;animation:sv-load-shimmer 1.4s ease-in-out infinite}
.sv-skel::after{background:linear-gradient(90deg,transparent,rgba(255,255,255,.65),transparent)}
.sv-skel-dark::after{background:linear-gradient(90deg,transparent,rgba(255,255,255,.12),transparent)}
@media (prefers-reduced-motion:reduce){.sv-skel::after,.sv-skel-dark::after,.sv-loading-fade,.sv-loading-pulse{animation:none}.sv-spinner{animation-duration:2.4s}}
`;

export function LoadingStyles() {
  return <style href="sv-loading" precedence="default" dangerouslySetInnerHTML={{ __html: KEYFRAMES }} />;
}

/** Accessible spinner. `label` is announced to screen readers. */
export function Spinner({ size = 20, label = 'Loading', color = '#6d28d9' }: { size?: number; label?: string; color?: string }) {
  return (
    <span role="status" aria-label={label} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      <LoadingStyles />
      <span
        className="sv-spinner"
        aria-hidden="true"
        style={{
          width: size, height: size, borderRadius: '50%', flexShrink: 0,
          border: `${Math.max(2, Math.round(size / 8))}px solid rgba(109,40,217,.18)`,
          borderTopColor: color, animation: 'sv-load-spin .7s linear infinite',
        }}
      />
    </span>
  );
}

/** One shimmer block. Pass width/height (px or CSS string). */
export function Skeleton({ width = '100%', height = 16, radius, dark, style }: {
  width?: number | string; height?: number | string; radius?: number; dark?: boolean; style?: CSSProperties;
}) {
  return (
    <>
      <LoadingStyles />
      <div aria-hidden="true" className={dark ? 'sv-skel-dark' : 'sv-skel'}
        style={{ width, height, borderRadius: radius, ...style }} />
    </>
  );
}

export function SkeletonText({ lines = 3, dark }: { lines?: number; dark?: boolean }) {
  return (
    <div aria-hidden="true" style={{ display: 'grid', gap: 10 }}>
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} dark={dark} height={14} width={i === lines - 1 ? '62%' : '100%'} />
      ))}
    </div>
  );
}

export function SkeletonCard({ dark }: { dark?: boolean }) {
  return (
    <div aria-hidden="true" style={{
      background: dark ? 'rgba(255,255,255,.05)' : '#fff',
      border: `1px solid ${dark ? 'rgba(255,255,255,.1)' : '#eceaf4'}`,
      borderRadius: 18, padding: 24, display: 'grid', gap: 14,
    }}>
      <Skeleton dark={dark} width={46} height={46} radius={13} />
      <Skeleton dark={dark} width="55%" height={20} />
      <SkeletonText dark={dark} lines={2} />
    </div>
  );
}

/** KPI stat row placeholder (dashboard / owner analytics). */
export function SkeletonKpis({ count = 4, dark }: { count?: number; dark?: boolean }) {
  return (
    <div aria-hidden="true" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(200px,100%),1fr))', gap: 18, margin: '24px 0' }}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} style={{
          background: dark ? 'rgba(255,255,255,.05)' : '#fff',
          border: `1px solid ${dark ? 'rgba(255,255,255,.1)' : '#eceaf4'}`,
          borderRadius: 18, padding: 24, display: 'grid', gap: 12,
        }}>
          <Skeleton dark={dark} width="45%" height={13} />
          <Skeleton dark={dark} width="65%" height={32} />
          <Skeleton dark={dark} width="35%" height={12} />
        </div>
      ))}
    </div>
  );
}

/** Table placeholder (orders, products, users, stores…). */
export function SkeletonTable({ rows = 6, cols = 4, dark }: { rows?: number; cols?: number; dark?: boolean }) {
  return (
    <div aria-hidden="true" style={{
      background: dark ? 'rgba(255,255,255,.05)' : '#fff',
      border: `1px solid ${dark ? 'rgba(255,255,255,.1)' : '#eceaf4'}`,
      borderRadius: 18, padding: 24, display: 'grid', gap: 16,
    }}>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols},minmax(0,1fr))`, gap: 16 }}>
        {Array.from({ length: cols }).map((_, i) => <Skeleton key={i} dark={dark} height={12} width="60%" />)}
      </div>
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} style={{ display: 'grid', gridTemplateColumns: `repeat(${cols},minmax(0,1fr))`, gap: 16, borderTop: `1px solid ${dark ? 'rgba(255,255,255,.08)' : '#f0eef7'}`, paddingTop: 16 }}>
          {Array.from({ length: cols }).map((_, c) => (
            <Skeleton key={c} dark={dark} height={14} width={c === 0 ? '80%' : '55%'} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Product-grid placeholder for storefront / shop pages. */
export function SkeletonProductGrid({ count = 8 }: { count?: number }) {
  return (
    <div aria-hidden="true" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(240px,100%),1fr))', gap: 20 }}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} style={{ background: '#fff', border: '1px solid #eceaf4', borderRadius: 18, overflow: 'hidden' }}>
          <Skeleton height={240} radius={0} />
          <div style={{ padding: 16, display: 'grid', gap: 10 }}>
            <Skeleton width="70%" height={16} />
            <Skeleton width="40%" height={14} />
            <Skeleton width="100%" height={38} radius={12} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Button that shows a spinner + busy label while an action runs.
 *  Usage: <LoadingButton loading={busy} onClick={save}>Save</LoadingButton> */
export function LoadingButton({ loading, children, loadingLabel = 'Please wait…', ...props }:
  { loading?: boolean; loadingLabel?: string; children: ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...props} disabled={loading || props.disabled} aria-busy={loading || undefined}
      className={props.className ?? 'btn'} style={{ opacity: loading ? 0.75 : undefined, cursor: loading ? 'wait' : undefined, ...props.style }}>
      {loading ? <><Spinner size={16} color="#fff" label={loadingLabel} />{loadingLabel}</> : children}
    </button>
  );
}

/** Full-page glass loading screen (marketing / auth routes). */
export function PageLoading({ label = 'Loading Storvia…' }: { label?: string }) {
  return (
    <main className="sv-loading-fade" role="status" aria-busy="true" aria-label={label} style={{
      minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24,
      background: 'radial-gradient(700px 400px at 50% 0,#ecfccb,transparent),#fffdf6',
    }}>
      <div style={{
        background: '#fff',
        border: '1px solid rgba(255,255,255,.7)', borderRadius: 24, padding: '36px 44px',
        boxShadow: '0 18px 50px rgba(120,100,40,.16)', display: 'grid', justifyItems: 'center', gap: 16,
      }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="sv-loading-pulse" src="/logo-192.webp" alt="" width={52} height={52} style={{ borderRadius: 14, objectFit: 'cover', animation: 'sv-load-pulse 1.6s ease-in-out infinite' }} />
        <Spinner size={26} label={label} />
        <p style={{ margin: 0, color: '#6b7280', fontWeight: 600, fontSize: 14 }}>{label}</p>
      </div>
    </main>
  );
}

/** Dashboard / owner-panel placeholder: heading + KPIs + table.
 *  Rendered inside the existing sidebar layout by route loading.tsx files. */
export function DashboardLoading({ label = 'Loading your dashboard…', dark }: { label?: string; dark?: boolean }) {
  return (
    <div className="sv-loading-fade" role="status" aria-busy="true" aria-label={label} style={{ padding: 'clamp(16px,4vw,30px)', minWidth: 0, position: 'relative' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <Skeleton dark={dark} width="min(220px,70%)" height={30} />
        <Spinner size={18} label={label} />
      </div>
      <Skeleton dark={dark} width="min(320px,85%)" height={15} style={{ marginTop: 12 }} />
      <SkeletonKpis dark={dark} />
      <SkeletonTable dark={dark} />
      <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{label}</span>
    </div>
  );
}

/** dec31-next142 (reel micro-interaction 1): Settings placeholder in
 *  the exact Settings shape — tab rail + one .card (radius 18,
 *  padding 24, same border as globals .card) — crossfading in over
 *  200ms, instead of the dashboard KPI/table shape flashing inside
 *  Settings and shifting the rail on arrival. Reduced-motion: the
 *  fade/shimmer are already disabled above. */
export function SettingsLoading({ label = 'Loading settings…', rail = true }: { label?: string; rail?: boolean }) {
  return (
    <div className="sv-loading-fade sv-settings-skel" role="status" aria-busy="true" aria-label={label}
      style={rail ? undefined : { gridTemplateColumns: 'minmax(0,1fr)' }}>
      <LoadingStyles />
      {rail && <div aria-hidden="true" style={{ display: 'grid', gap: 8, minWidth: 0 }}>
        <Skeleton width="55%" height={22} style={{ marginBottom: 8 }} />
        <Skeleton height={44} radius={12} />
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} height={44} radius={12} width={i % 3 === 2 ? '82%' : '100%'} />
        ))}
      </div>}
      <div style={{ display: 'grid', gap: 14, minWidth: 0 }}>
        <Skeleton width="min(220px,70%)" height={30} />
        <div aria-hidden="true" style={{
          background: '#fff', border: '1px solid #eceaf4', borderRadius: 18,
          padding: 24, display: 'grid', gap: 14,
        }}>
          <Skeleton width="40%" height={18} />
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} style={{ display: 'grid', gap: 8 }}>
              <Skeleton width="28%" height={12} />
              <Skeleton height={46} radius={12} />
            </div>
          ))}
          <Skeleton width={120} height={46} radius={12} />
        </div>
      </div>
      <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{label}</span>
    </div>
  );
}

/** Storefront placeholder: hero + product grid. */
export function StorefrontLoading({ label = 'Loading store…' }: { label?: string }) {
  return (
    <main className="sv-loading-fade" role="status" aria-busy="true" aria-label={label} style={{ maxWidth: 1180, margin: '0 auto', padding: '28px 20px 70px' }}>
      <Skeleton height="clamp(220px,45vw,420px)" radius={24} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '34px 0 20px' }}>
        <Skeleton width={200} height={28} />
        <Spinner size={18} label={label} />
      </div>
      <SkeletonProductGrid />
    </main>
  );
}

const glassPanel: CSSProperties = {
  background: 'rgba(255,255,255,.65)', backdropFilter: 'blur(14px)', WebkitBackdropFilter: 'blur(14px)',
  border: '1px solid rgba(255,255,255,.7)', borderRadius: 20, padding: 24,
  boxShadow: '0 14px 40px rgba(109,40,217,.10)', display: 'grid', gap: 14, alignContent: 'start', minWidth: 0,
};
const srOnly: CSSProperties = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' };

/** Product-page placeholder: gallery left, buy panel right (stacks on mobile).
 *  Replaces the storefront hero+grid fallback on /s/<store>/product/<id>,
 *  which flashed the wrong layout and shifted content on arrival. */
export function ProductLoading({ label = 'Loading product…' }: { label?: string }) {
  return (
    <main className="sv-loading-fade" role="status" aria-busy="true" aria-label={label}
      style={{ maxWidth: 1180, margin: '0 auto', padding: '28px 20px 70px', position: 'relative' }}>
      <Skeleton width="min(240px,70%)" height={14} style={{ marginBottom: 20 }} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(340px,100%),1fr))', gap: 28, alignItems: 'start' }}>
        <div style={{ display: 'grid', gap: 12, minWidth: 0 }}>
          <Skeleton height="clamp(280px,50vw,520px)" radius={24} />
          <div style={{ display: 'flex', gap: 12 }}>
            {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} width={72} height={72} radius={14} />)}
          </div>
        </div>
        <div style={glassPanel}>
          <Skeleton width="35%" height={13} />
          <Skeleton width="85%" height={30} />
          <Skeleton width="45%" height={24} />
          <SkeletonText lines={3} />
          <div style={{ display: 'flex', gap: 10 }}>
            {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} width={64} height={38} radius={12} />)}
          </div>
          <Skeleton height={50} radius={14} />
          <Skeleton height={50} radius={14} />
        </div>
      </div>
      <span style={srOnly}>{label}</span>
    </main>
  );
}

/** Cart / checkout placeholder: line items or form fields left, summary right. */
export function CheckoutLoading({ label = 'Loading checkout…', cart = false }: { label?: string; cart?: boolean }) {
  return (
    <main className="sv-loading-fade" role="status" aria-busy="true" aria-label={label}
      style={{ maxWidth: 1180, margin: '0 auto', padding: '28px 20px 70px', position: 'relative' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 22 }}>
        <Skeleton width="min(220px,70%)" height={30} />
        <Spinner size={18} label={label} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(340px,100%),1fr))', gap: 28, alignItems: 'start' }}>
        <div style={glassPanel}>
          {cart
            ? Array.from({ length: 3 }).map((_, i) => (
              <div key={i} style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                <Skeleton width={72} height={72} radius={14} style={{ flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0, display: 'grid', gap: 8 }}>
                  <Skeleton width="70%" height={15} />
                  <Skeleton width="40%" height={13} />
                </div>
                <Skeleton width={64} height={16} />
              </div>
            ))
            : Array.from({ length: 5 }).map((_, i) => (
              <div key={i} style={{ display: 'grid', gap: 8 }}>
                <Skeleton width="30%" height={12} />
                <Skeleton height={46} radius={12} />
              </div>
            ))}
        </div>
        <div style={glassPanel}>
          <Skeleton width="50%" height={20} />
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 16 }}>
              <Skeleton width="45%" height={14} />
              <Skeleton width={64} height={14} />
            </div>
          ))}
          <Skeleton height={50} radius={14} style={{ marginTop: 6 }} />
        </div>
      </div>
      <span style={srOnly}>{label}</span>
    </main>
  );
}

/** Shop / search / blog / wishlist placeholder: heading + toolbar + card
 *  grid, no hero. These pages previously fell back to StorefrontLoading,
 *  flashing a hero block they don't have and shifting the grid down. */
export function StoreGridLoading({ label = 'Loading…' }: { label?: string }) {
  return (
    <main className="sv-loading-fade" role="status" aria-busy="true" aria-label={label}
      style={{ maxWidth: 1180, margin: '0 auto', padding: '28px 20px 70px', position: 'relative' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 18 }}>
        <Skeleton width="min(200px,60%)" height={34} />
        <Spinner size={18} label={label} />
      </div>
      <div style={{ display: 'flex', gap: 10, marginBottom: 24, maxWidth: 520 }}>
        <Skeleton height={44} radius={12} style={{ flex: 1, minWidth: 0 }} />
        <Skeleton width={96} height={44} radius={12} style={{ flexShrink: 0 }} />
      </div>
      <SkeletonProductGrid />
      <span style={srOnly}>{label}</span>
    </main>
  );
}
