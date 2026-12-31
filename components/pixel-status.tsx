'use client';
// Live format status for pixel fields, using the same validators as the
// storefront loader and server save (lib/pixel-ids) — never disagree.
import { PIXEL_FIELDS } from '@/lib/pixel-ids';

export function PixelStatus(props: {
  metaPixelId?: string; tiktokPixelId?: string; gaId?: string; gtmId?: string;
}) {
  const rows = PIXEL_FIELDS.filter(f => (props as any)[f.key] !== undefined).map(f => {
    // Corrupt non-text value (object) read "Won't load" though the
    // seller typed nothing (next84); only text counts as set.
    const raw = (props as any)[f.key];
    const value = typeof raw === 'string' ? raw.trim().slice(0, 120) : '';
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
              ? <span style={{ padding: '1px 10px', borderRadius: 99, fontSize: 13, background:'rgba(217,119,6,.14)', color:'#b45309', fontWeight:700 }}>● Set · Not tested — format looks right</span>
              : <span className="error" role="alert" style={{ padding: '1px 10px', borderRadius: 99, fontSize: 13 }}>
                  ⚠ Won&apos;t load — should look like {r.example}</span>}
        </div>
      ))}
      {bothGoogle && <p className="muted" style={{ fontSize: 13, margin: 0 }}>
        GA4 + GTM both on: add GA4 in one place only, or purchases count twice.</p>}
      {rows.find(r => r.key === 'gtmId')?.ok && <p className="muted" style={{ fontSize: 13, margin: 0 }}>
        GTM loads only on your own domain address, not on the Storvia /s/ address —
        a tag container can run code, so it never runs where Storvia sign-ins live.
        Connect a custom domain to use GTM.</p>}
    </div>
  );
}
