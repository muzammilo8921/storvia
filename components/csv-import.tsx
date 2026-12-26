'use client';
// Two-step CSV import/migration (FEATURE-PARITY E1–E7): pick file ->
// server preview (source detected: Storvia/Shopify/WooCommerce, counts,
// sample, per-row errors, warnings — nothing written) -> confirm.
// Duplicate policy + product partial-update / order stock options are
// chosen before confirm and re-previewed, so counts always match.
// Orders are create-only: existing order numbers are always skipped,
// never updated, so orders get no policy toggle.
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

export type CsvImportKind = 'products' | 'orders' | 'customers';
const SOURCE_LABEL: Record<string, string> = {
  storvia: 'Storvia CSV', shopify: 'Shopify CSV', woocommerce: 'WooCommerce CSV',
};

export function CsvImport({ slug, kind, template }: {
  slug: string; kind: CsvImportKind; template?: string;
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [csv, setCsv] = useState('');
  const [preview, setPreview] = useState<any>(null);
  const [policy, setPolicy] = useState<'update' | 'skip'>(kind === 'orders' ? 'skip' : 'update');
  const [partial, setPartial] = useState(false);
  const [decrementStock, setDecrementStock] = useState(false);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');

  async function post(previewOnly: boolean, nextPolicy = policy, nextPartial = partial, nextDecrement = decrementStock, text = csv) {
    const body: any = { csv: text, preview: previewOnly,
      duplicatePolicy: kind === 'orders' ? 'skip' : nextPolicy };
    if (kind === 'products') body.partial = nextPartial;
    if (kind === 'orders') body.decrementStock = nextDecrement;
    let url = `/api/dashboard/${slug}/import-${kind}`;
    if (kind === 'customers') {
      url = `/api/dashboard/${slug}/crm`;
      body.action = previewOnly ? 'import-preview' : 'import';
      delete body.preview;
    }
    const r = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Import failed.');
    return d;
  }
  async function onFile(file: File) {
    if (busy) return;
    if (file.size > 2_000_000) { setErr('CSV is too large (max 2 MB).'); return; }
    setBusy(true); setMsg(''); setErr(''); setPreview(null);
    try {
      const text = await file.text(); setCsv(text);
      setPreview(await post(true, policy, partial, decrementStock, text));
    } catch (e: any) { setErr(e?.message || 'Could not read that file.'); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ''; }
  }
  async function repreview(next: Partial<{ policy: 'update' | 'skip'; partial: boolean; decrementStock: boolean }>) {
    const p = next.policy ?? policy, pa = next.partial ?? partial, de = next.decrementStock ?? decrementStock;
    setPolicy(p); setPartial(pa); setDecrementStock(de);
    if (!csv || busy) return;
    setBusy(true); setErr('');
    try { setPreview(await post(true, p, pa, de)); }
    catch (e: any) { setErr(e?.message || 'Preview failed.'); }
    finally { setBusy(false); }
  }
  async function confirm() {
    if (busy || !csv) return;
    setBusy(true); setErr('');
    try {
      const d = await post(false);
      setMsg(`Imported${d.source ? ` (${SOURCE_LABEL[d.source] || d.source})` : ''}: ${d.created} created` +
        (kind === 'orders' ? '' : `, ${d.updated} updated`) +
        (d.skipped ? `, ${d.skipped} skipped` : '') +
        (d.duplicates ? `, ${d.duplicates} duplicate row(s) merged` : '') + '.' +
        (d.errors?.length ? ` Errors: ${d.errors.join(' ')}` : '') +
        (d.warnings?.length ? ` Notes: ${d.warnings.join(' ')}` : ''));
      setPreview(null); setCsv(''); router.refresh();
    } catch (e: any) { setErr(e?.message || 'Import failed.'); }
    finally { setBusy(false); }
  }
  function downloadTemplate() {
    if (!template) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([template], { type: 'text/csv' }));
    a.download = `storvia-${kind}-template.csv`; a.click();
    URL.revokeObjectURL(a.href);
  }
  // Urdu/PK phone preview: show how local numbers will be read before import.
  const phonePreview = (() => {
    if (!csv || kind === 'products') return null;
    const lines = csv.split(/\r?\n/).filter(Boolean);
    if (lines.length < 2) return null;
    const head = lines[0].split(',').map((h) => h.trim().toLowerCase().replace(/["\ufeff]/g, ''));
    const idx = head.findIndex((h) => ['phone','mobile','whatsapp','contact','فون','موبائل','نمبر'].some((k) => h.includes(k)));
    if (idx < 0) return null;
    const norm = (v: string) => { const d = v.replace(/[^\d+]/g, '');
      if (/^03\d{9}$/.test(d)) return '+92' + d.slice(1);
      if (/^923\d{9}$/.test(d)) return '+' + d;
      return d; };
    const vals = lines.slice(1, 200).map((l) => (l.split(',')[idx] || '').replace(/"/g, '').trim()).filter(Boolean);
    const bad = vals.filter((v) => !/^\+?\d{10,15}$/.test(norm(v)));
    return { sample: vals.slice(0, 3).map((v) => `${v} → ${norm(v)}`), total: vals.length, bad: bad.length };
  })();
  const unit = kind === 'products'
    ? `${preview?.products ?? 0} products · ${preview?.variants ?? 0} variants · ${preview?.images ?? 0} images`
    : kind === 'orders'
    ? `${preview?.orders ?? 0} orders · ${preview?.items ?? 0} items · total ${Number(preview?.grandTotal || 0).toLocaleString()}`
    : `${preview?.customers ?? 0} customers`;

  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', gap: 6, maxWidth: 560 }}>
      <span className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn small secondary" disabled={busy}
          onClick={() => fileRef.current?.click()}>
          {busy ? 'Working…' : 'Import CSV'}
        </button>
        {template && <button type="button" className="btn small secondary" onClick={downloadTemplate}>Template</button>}
        <input ref={fileRef} type="file" accept=".csv,text/csv" hidden
          aria-label={`Upload ${kind} CSV (Storvia, Shopify or WooCommerce)`}
          onChange={e => { const f = e.target.files?.[0]; if (f) onFile(f); }} />
      </span>
      {preview && (
        <span role="status" style={{ fontSize: 13, display: 'grid', gap: 6 }}>
          <span>
            <b>{SOURCE_LABEL[preview.source] || preview.source}</b> · {unit} ·{' '}
            {kind === 'orders'
              ? `${preview.wouldCreate} new · ${preview.wouldSkip} skipped (existing orders are never updated)`
              : `${preview.wouldCreate} new · ${preview.wouldUpdate} updated · ${preview.wouldSkip} skipped`}
            {kind === 'orders' && preview.mergedDuplicateRows
              ? ` · ${preview.mergedDuplicateRows} repeated row(s) merged` : ''}
            {preview.newCollections?.length ? ` · new collections: ${preview.newCollections.join(', ')}` : ''}
          </span>
          {preview.sample?.length > 0 && (
            <span className="muted">
              {preview.sample.map((s: any, i: number) => (
                <span key={i} style={{ display: 'block' }}>
                  {s.title || s.number || s.name}
                  {s.email ? ` · ${s.email}` : ''}
                  {s.variants !== undefined ? ` · ${s.variants} variant(s), ${s.images} image(s)` : ''}
                  {s.items !== undefined ? ` · ${s.items} item(s), ${s.currency} ${Number(s.total).toLocaleString()}` : ''}
                  {s.exists ? (kind === 'orders' || policy === 'skip'
                    ? ' · already exists — will be skipped'
                    : ' · already exists — will be updated') : ''}
                  {s.savedAs ? ` · saved as ${s.savedAs}` : ''}
                </span>
              ))}
            </span>
          )}
          {phonePreview && <span>📱 Phone check (فون نمبر): {phonePreview.sample.join(' · ') || 'no numbers found'}
            {phonePreview.bad > 0 ? ` — ⚠ ${phonePreview.bad} of ${phonePreview.total} look invalid, check before import.` : ` — ${phonePreview.total} number(s) look OK.`}</span>}
          {preview.warnings?.length > 0 && <span>Notes: {preview.warnings.join(' ')}</span>}
          {preview.errors?.length > 0 && (
            <span style={{ color: '#991b1b' }}>Row errors: {preview.errors.join(' ')}</span>
          )}
          <span className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="muted">Existing:</span>
            {kind === 'orders' && <span>Skip — order import is create-only</span>}
            {kind !== 'orders' && (['update', 'skip'] as const).map(p => (
              <button key={p} type="button" className="pill" aria-pressed={policy === p} disabled={busy}
                style={policy === p ? { background: 'var(--accent,#7c3aed)', color: '#fff' } : undefined}
                onClick={() => repreview({ policy: p })}>
                {p === 'update' ? 'Update' : 'Skip'}
              </button>
            ))}
            {kind === 'products' && (
              <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                <input type="checkbox" checked={partial} disabled={busy}
                  onChange={e => repreview({ partial: e.target.checked })} />
                Sirf file wale columns update (price/stock CSV ke liye)
              </label>
            )}
            {kind === 'orders' && (
              <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                <input type="checkbox" checked={decrementStock} disabled={busy}
                  onChange={e => repreview({ decrementStock: e.target.checked })} />
                Reduce stock
              </label>
            )}
          </span>
          <span className="row" style={{ gap: 8 }}>
            <button type="button" className="btn small" disabled={busy} onClick={confirm}>Confirm import</button>
            <button type="button" className="btn small secondary" disabled={busy}
              onClick={() => { setPreview(null); setCsv(''); }}>Cancel</button>
          </span>
        </span>
      )}
      {msg && <span className="muted" role="status" style={{ fontSize: 13 }}>{msg}</span>}
      {err && <span role="alert" style={{ color: '#991b1b', fontSize: 13, fontWeight: 600 }}>{err}</span>}
    </span>
  );
}
