'use client';
// Product CSV import (owner/admin only — server enforces it too). Two-step:
// pick file -> preview counts/errors -> confirm. Shopify CSV works too.
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

const TEMPLATE = 'title,description,price,compareAt,stock,sku,status,featured,image,slug\n' +
  'Example product,Short description,1999,2499,10,SKU-1,active,false,,example-product\n';

export function ProductImport({ slug }: { slug: string }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [csv, setCsv] = useState('');
  const [preview, setPreview] = useState<any>(null);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');

  async function post(body: any) {
    const r = await fetch(`/api/dashboard/${slug}/import-products`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Import failed.');
    return d;
  }
  async function onFile(file: File) {
    if (busy) return;
    if (file.size > 1_000_000) { setErr('CSV is too large (max 1 MB).'); return; }
    setBusy(true); setMsg(''); setErr(''); setPreview(null);
    try {
      const text = await file.text(); setCsv(text);
      setPreview(await post({ csv: text, preview: true }));
    } catch (e: any) { setErr(e?.message || 'Could not read that file.'); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ''; }
  }
  async function confirm() {
    if (busy || !csv) return;
    setBusy(true); setErr('');
    try {
      const d = await post({ csv });
      setMsg(`Imported: ${d.created} created, ${d.updated} updated.` +
        (d.errors?.length ? ` Skipped: ${d.errors.join(' ')}` : ''));
      setPreview(null); setCsv(''); router.refresh();
    } catch (e: any) { setErr(e?.message || 'Import failed.'); }
    finally { setBusy(false); }
  }
  function template() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([TEMPLATE], { type: 'text/csv' }));
    a.download = 'storvia-products-template.csv'; a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', gap: 6 }}>
      <span className="row" style={{ gap: 8 }}>
        <button type="button" className="btn small secondary" disabled={busy}
          onClick={() => fileRef.current?.click()}>
          {busy ? 'Working…' : 'Import CSV'}
        </button>
        <button type="button" className="btn small secondary" onClick={template}>Template</button>
        <input ref={fileRef} type="file" accept=".csv,text/csv" hidden aria-label="Upload product CSV"
          onChange={e => { const f = e.target.files?.[0]; if (f) onFile(f); }} />
      </span>
      {preview && (
        <span role="status" style={{ fontSize: 13 }}>
          {preview.wouldCreate} new · {preview.wouldUpdate} updated
          {preview.errors?.length ? ` · skipped: ${preview.errors.join(' ')}` : ''}{' '}
          <button type="button" className="btn small" disabled={busy} onClick={confirm}>Confirm import</button>{' '}
          <button type="button" className="btn small secondary" disabled={busy}
            onClick={() => { setPreview(null); setCsv(''); }}>Cancel</button>
        </span>
      )}
      {msg && <span className="muted" role="status" style={{ fontSize: 13 }}>{msg}</span>}
      {err && <span role="alert" style={{ color: '#991b1b', fontSize: 13, fontWeight: 600 }}>{err}</span>}
    </span>
  );
}
