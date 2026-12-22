'use client';
// r4-031 — live format status for the "Pixels & analytics" settings fields.
// Why: the settings API accepts any letters/numbers/-/_ ID for Meta/GA/GTM,
// but components/pixels.tsx (PixelScripts) only loads a script when the ID
// matches that provider's real format — so a mistyped ID saved "successfully"
// and then silently never tracked anything. This list mirrors the exact
// loader regexes in pixels.tsx so the merchant sees, while typing, whether
// each ID will actually load on the storefront. Pure/presentational: it
// receives the form's current (possibly unsaved) values, so wording says
// "format OK / won't load", never "connected".
type Row = { label: string; value: string; valid: boolean; expect: string };

export function PixelStatus({ metaPixelId, tiktokPixelId, gaId, gtmId }: {
  metaPixelId?: string; tiktokPixelId?: string; gaId?: string; gtmId?: string;
}) {
  // Same checks as PixelScripts in components/pixels.tsx (GA/GTM are
  // upper-cased there before testing, so do the same here).
  const rows: Row[] = [
    { label: 'Meta Pixel', value: String(metaPixelId || '').trim(),
      valid: /^\d{5,20}$/.test(String(metaPixelId || '').trim()),
      expect: 'numbers only, e.g. 123456789012345' },
    { label: 'TikTok Pixel', value: String(tiktokPixelId || '').trim(),
      valid: /^[A-Za-z0-9]{10,40}$/.test(String(tiktokPixelId || '').trim()),
      expect: 'the ~20-character ID from TikTok Ads Manager → Assets → Events' },
    { label: 'Google Analytics (GA4)', value: String(gaId || '').trim(),
      valid: /^(G|GT|AW)-[A-Za-z0-9-]{4,30}$/i.test(String(gaId || '').trim()),
      expect: 'a Measurement ID starting G-, e.g. G-XXXXXXXXXX (old UA- IDs do not load)' },
    { label: 'Google Tag Manager', value: String(gtmId || '').trim(),
      valid: /^GTM-[A-Za-z0-9]{4,20}$/i.test(String(gtmId || '').trim()),
      expect: 'a container ID starting GTM-, e.g. GTM-XXXXXXX' },
  ];
  return (
    <ul aria-live="polite" style={{ listStyle: 'none', margin: '14px 0 0', padding: 0, display: 'grid', gap: 6 }}>
      {rows.map(r => (
        <li key={r.label} style={{ fontSize: 13, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'baseline' }}>
          <b style={{ minWidth: 168 }}>{r.label}</b>
          {!r.value
            ? <span className="muted">○ Not set — nothing loads for this provider.</span>
            : r.valid
              ? <span className="success" style={{ padding: '1px 10px', borderRadius: 99, fontSize: 12 }}>
                  ● Format OK — loads on your storefront once settings are saved.</span>
              : <span className="error" role="alert" style={{ padding: '1px 10px', borderRadius: 99, fontSize: 12 }}>
                  ⚠ This ID will not load, even after saving — expected {r.expect}.</span>}
        </li>
      ))}
    </ul>
  );
}
