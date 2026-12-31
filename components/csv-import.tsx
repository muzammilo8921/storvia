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
import { humanError, NETWORK_ERROR } from '@/lib/human-status';
import { useUnsavedGuard } from './use-unsaved-guard';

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
  const [errAt, setErrAt] = useState<'file'|'confirm'>('file');
  const [fileName, setFileName] = useState('');
  const [stale, setStale] = useState(false);
  const [resultNotes, setResultNotes] = useState<string[]>([]);
  // Same-tick double-tap: `busy` is state, Confirm import fired twice.
  const lock = useRef(false);
  const pendingRef = useRef<null | { policy: 'update' | 'skip'; partial: boolean; decrementStock: boolean }>(null);

  // A checked preview that was never imported vanished on sidebar /
  // bottom-nav leave — re-picking and re-checking the file was on you.
  useUnsavedGuard(!!csv, 'import preview');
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
    // ok:"false" preview showed junk counts; ok:"false"+created read
    // "Imported: 2 created" and cleared the file — require ok:true.
    if (!r.ok || d.ok !== true) throw new Error(r.ok
      ? `${previewOnly?'Preview':'Import'} didn't go through — it could not be confirmed. Check before importing again, a second import may duplicate rows.`
      : humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:previewOnly?'Preview import':'Import',dataSafe:'Nothing was imported or changed.'}));
    if (previewOnly) { // corrupt preview fields crashed the render
      // Preview identity (next79): a ghost source / 999-row counts
      // rendered as this file's preview with Confirm enabled.
      const intOk=(v:any)=>typeof v==='number'&&Number.isInteger(v)&&v>=0;
      const unitCount=kind==='products'?d.products:kind==='orders'?d.orders:d.customers;
      if(!['storvia','shopify','woocommerce'].includes(d.source)
        ||!intOk(d.wouldCreate)||!intOk(d.wouldUpdate)||!intOk(d.wouldSkip)
        ||!intOk(unitCount)||d.wouldCreate+d.wouldUpdate>unitCount)
        throw new Error("Preview didn't go through — it could not be confirmed. Check before importing again, a second import may duplicate rows.");
      const num=(v:any)=>typeof v==='number'&&Number.isFinite(v)?v:0;
      const strs=(v:any)=>Array.isArray(v)?v.filter((x:any)=>typeof x==='string'):[];
      return {...d,source:typeof d.source==='string'?d.source:'',products:num(d.products),
       variants:num(d.variants),images:num(d.images),orders:num(d.orders),items:num(d.items),
       grandTotal:num(d.grandTotal),customers:num(d.customers),wouldCreate:num(d.wouldCreate),
       wouldUpdate:num(d.wouldUpdate),wouldSkip:num(d.wouldSkip),
       totalRows:num(d.totalRows),mergedDuplicateRows:num(d.mergedDuplicateRows),newCollections:strs(d.newCollections),
       warnings:strs(d.warnings),errors:strs(d.errors),
       sample:(Array.isArray(d.sample)?d.sample:[]).filter((x:any)=>x&&typeof x==='object')
        .map((x:any)=>({title:typeof x.title==='string'?x.title:undefined,
         number:typeof x.number==='string'||typeof x.number==='number'?x.number:undefined,
         name:typeof x.name==='string'?x.name:undefined,email:typeof x.email==='string'?x.email:undefined,
         variants:typeof x.variants==='number'?x.variants:undefined,
         images:typeof x.images==='number'?x.images:undefined,
         items:typeof x.items==='number'?x.items:undefined,
         currency:typeof x.currency==='string'?x.currency:'',total:num(x.total),
         exists:x.exists===true,savedAs:typeof x.savedAs==='string'?x.savedAs:undefined}))};
    }
    return d;
  }
  async function onFile(file: File) {
    if (lock.current) return;
    // A rejected pick after a finished import left "Imported: …" sitting
    // over the new error, as if this file had imported too.
    if (!/\.csv$/i.test(file.name) && file.type && !file.type.includes('csv')) {
      setMsg(''); setResultNotes([]);
      setErrAt('file'); setErr('That is not a CSV file - export a .csv and try again.'); return; }
    if (file.size > 2_000_000) { setMsg(''); setResultNotes([]);
      setErrAt('file'); setErr('CSV is too large (max 2 MB). Split it into smaller files.'); return; }
    // A 0-byte CSV went to the server and came back as a generic
    // preview failure; name it here, before any request.
    if (file.size === 0) { setMsg(''); setResultNotes([]);
      setErrAt('file'); setErr('That CSV file is empty - export it again and try again.'); return; }
    lock.current = true;
    setBusy(true); setMsg(''); setErr(''); setPreview(null); setStale(false);
    setResultNotes([]); setFileName(file.name);
    try {
      const text = await file.text(); setCsv(text);
      setPreview(await post(true, policy, partial, decrementStock, text));
    } catch (e: any) { setErrAt('file'); setErr(e?.message && e.message.includes("didn't go through") ? e.message : NETWORK_ERROR('Preview import')); setCsv(''); }
    finally { lock.current = false; setBusy(false); if (fileRef.current) fileRef.current.value = ''; }
  }
  async function repreview(next: Partial<{ policy: 'update' | 'skip'; partial: boolean; decrementStock: boolean }>) {
    const p = next.policy ?? policy, pa = next.partial ?? partial, de = next.decrementStock ?? decrementStock;
    setPolicy(p); setPartial(pa); setDecrementStock(de);
    if (!csv) return;
    // Option tapped during a preview: counts on screen were for the
    // old option but Confirm would import with the new one. Queue the
    // latest choice and re-check it before Import unlocks.
    if (lock.current) { pendingRef.current = { policy: p, partial: pa, decrementStock: de }; setStale(true); return; }
    lock.current = true;
    setBusy(true); setErr('');
    try { setPreview(await post(true, p, pa, de)); setStale(false); }
    catch (e: any) { setStale(true); setErrAt('confirm');
      setErr((e?.message && e.message.includes("didn't go through") ? e.message : NETWORK_ERROR('Preview import'))
        + ' The counts below are from before this change, so Import is paused - tap the option again to re-check.'); }
    finally { lock.current = false; setBusy(false);
      const pend = pendingRef.current; pendingRef.current = null;
      if (pend) void repreview(pend); }
  }
  async function confirm() {
    if (lock.current || !csv) return;
    lock.current = true;
    setBusy(true); setErr('');
    try {
      const d = await post(false);
      // Confirm identity (next79): created:2.5/updated:-1/skipped:999
      // under a ghost source read "Imported" and cleared the file.
      const intOk=(v:any)=>typeof v==='number'&&Number.isInteger(v)&&v>=0;
      const cap=Math.max(preview?.totalRows||0,
        kind==='products'?preview?.products||0:kind==='orders'?preview?.orders||0:preview?.customers||0);
      if (!intOk(d.created) || !intOk(d.updated)
        || (d.skipped!==undefined&&!intOk(d.skipped))
        || (d.duplicates!==undefined&&!intOk(d.duplicates))
        || d.source!==preview?.source
        || (cap>0&&d.created+d.updated+(d.skipped||0)>cap))
        throw new Error("Import didn't go through — it could not be confirmed. Check before importing again, a second import may duplicate rows.");
      const src=typeof d.source==='string'?d.source:'';
      setMsg(`Imported${src ? ` (${SOURCE_LABEL[src] || src})` : ''}: ${d.created} created` +
        (kind === 'orders' ? '' : `, ${d.updated} updated`) +
        (Number.isFinite(d.skipped)&&d.skipped ? `, ${d.skipped} skipped` : '') +
        (Number.isFinite(d.duplicates)&&d.duplicates ? `, ${d.duplicates} duplicate row(s) merged` : '') + '.');
      setResultNotes([...(Array.isArray(d.errors)?d.errors:[]).filter((x:any)=>typeof x==='string').map((x:string)=>'Skipped: '+x),
        ...(Array.isArray(d.warnings)?d.warnings:[]).filter((x:any)=>typeof x==='string')]);
      setPreview(null); setCsv(''); setFileName(''); router.refresh();
    } catch (e: any) { setErrAt('confirm'); setErr(e?.message && e.message.includes("didn't go through") ? e.message : NETWORK_ERROR('Import')); }
    finally { lock.current = false; setBusy(false); }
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
        <button type="button" className="btn small secondary" style={{minHeight:44}} disabled={busy}
          onClick={() => fileRef.current?.click()}>
          {busy ? 'Working…' : 'Import CSV'}
        </button>
        {template && <button type="button" className="btn small secondary" style={{minHeight:44}} onClick={downloadTemplate}>Template</button>}
        <input ref={fileRef} type="file" accept=".csv,text/csv" hidden
          aria-label={`Upload ${kind} CSV (Storvia, Shopify or WooCommerce)`}
          onChange={e => { const f = e.target.files?.[0];
            // Clear on every pick: a rejected file left in the hidden
            // input meant re-choosing it fired no change (dead button).
            e.target.value = ''; if (f) onFile(f); }} />
      </span>
      {err && errAt === 'file' && <span role="alert" style={{ color: '#991b1b', fontSize: 13, fontWeight: 600 }}>{err}</span>}
      {preview && (
        <span role="status" style={{ fontSize: 13, display: 'grid', gap: 6 }}>
          <span>
            {fileName&&<><b>{fileName}</b> · </>}<b>{SOURCE_LABEL[preview.source] || preview.source}</b> · {unit} ·{' '}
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
          {preview.warnings?.length > 0 && <span>Notes ({preview.warnings.length}): {preview.warnings.slice(0,5).join(' ')}
            {preview.warnings.length>5?` Showing first 5 of ${preview.warnings.length}.`:''}</span>}
          {preview.errors?.length > 0 && (
            <span style={{ color: '#991b1b' }}>{preview.errors.length} row{preview.errors.length===1?'':'s'} will be skipped: {preview.errors.slice(0,5).join(' ')}
            {preview.errors.length>5?` Showing first 5 of ${preview.errors.length}.`:''}</span>
          )}
          <span className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="muted">Existing:</span>
            {kind === 'orders' && <span>Skip — order import is create-only</span>}
            {kind !== 'orders' && (['update', 'skip'] as const).map(p => (
              <button key={p} type="button" className="pill" aria-pressed={policy === p} disabled={busy}
                style={{ minHeight: 44, padding: '0 16px', ...(policy === p ? { background: 'var(--accent,#7c3aed)', color: '#fff' } : {}) }}
                onClick={() => repreview({ policy: p })}>
                {p === 'update' ? 'Update' : 'Skip'}
              </button>
            ))}
            {kind === 'products' && (
              <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', minHeight: 44, cursor: 'pointer' }}>
                <input type="checkbox" style={{width:20,height:20}} checked={partial} disabled={busy}
                  onChange={e => repreview({ partial: e.target.checked })} />
                Only update the columns in the file (for price/stock CSVs)
              </label>
            )}
            {kind === 'orders' && (
              <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', minHeight: 44, cursor: 'pointer' }}>
                <input type="checkbox" style={{width:20,height:20}} checked={decrementStock} disabled={busy}
                  onChange={e => repreview({ decrementStock: e.target.checked })} />
                Reduce stock
              </label>
            )}
          </span>
          <span className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="button" className="btn small" style={{minHeight:44}}
              disabled={busy||stale||!((preview.wouldCreate||0)+(preview.wouldUpdate||0))} onClick={confirm}>
              {busy?'Working…':'Confirm import'}</button>
            <button type="button" className="btn small secondary" style={{minHeight:44}} disabled={busy}
              onClick={() => { setPreview(null); setCsv(''); setFileName(''); setErr(''); setStale(false); }}>Cancel</button>
            {!stale&&!((preview.wouldCreate||0)+(preview.wouldUpdate||0))&&
              <span role="status">Nothing new to import - every row would be skipped.</span>}
            {stale&&<span role="status">Counts need a re-check before importing.</span>}
          </span>
          {err && errAt === 'confirm' && <span role="alert" style={{ color: '#991b1b', fontSize: 13, fontWeight: 600 }}>{err}</span>}
        </span>
      )}
      {msg && <span className="success" role="status" style={{ fontSize: 13 }}>{msg}</span>}
      {resultNotes.length>0&&<span role="status" style={{fontSize:13}}>
        {resultNotes.slice(0,5).join(' ')}
        {resultNotes.length>5?` Showing first 5 of ${resultNotes.length} notes.`:''}</span>}
      {err && errAt === 'confirm' && !preview && <span role="alert" style={{ color: '#991b1b', fontSize: 13, fontWeight: 600 }}>{err}</span>}
    </span>
  );
}
