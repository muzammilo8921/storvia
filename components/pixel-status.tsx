'use client';
// Live format status for pixel fields, using the same validators as the
// storefront loader and server save (lib/pixel-ids) — never disagree.
import { PIXEL_FIELDS } from '@/lib/pixel-ids';

export function PixelStatus(props: {
  metaPixelId?: string; tiktokPixelId?: string; gaId?: string; gtmId?: string;
}) {
  const rows = PIXEL_FIELDS.filter(f => (props as any)[f.key] !== undefined).map(f => {
    const value = String((props as any)[f.key] || '').trim();
    return { ...f, value, ok: !!value && f.valid(value) };
  });
  const bothGoogle = rows.find(r => r.key === 'gaId')?.ok && rows.find(r => r.key === 'gtmId')?.ok;
  return (
    <div aria-live="polite" style={{ marginTop: 12, display: 'grid', gap: 6 }}>
      {rows.map(r => (
        <div key={r.key} id={`pixel-status-${r.key}`} style={{ fontSize: 13, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <b style={{ minWidth: 120 }}>{r.label}</b>
          {!r.value
            ? <span className="muted">○ Not set</span>
            : r.ok
              ? <span style={{ padding: '1px 10px', borderRadius: 99, fontSize: 12, background:'rgba(217,119,6,.14)', color:'#b45309', fontWeight:700 }}>● Set · Not tested — format looks right</span>
              : <span className="error" role="alert" style={{ padding: '1px 10px', borderRadius: 99, fontSize: 12 }}>
                  ⚠ Won&apos;t load — should look like {r.example}</span>}
        </div>
      ))}
      {bothGoogle && <p className="muted" style={{ fontSize: 13, margin: 0 }}>
        GA4 + GTM both on: add GA4 in one place only, or purchases count twice.</p>}
    </div>
  );
}
