'use client';
// Product image field (complete100 #031): upload a file (drag-drop or picker)
// OR paste an image URL. Uploads go to /api/dashboard/[slug]/upload, which
// magic-byte-checks and stores the file; the returned /api/uploads/… URL is
// what gets saved on Product.image, exactly like a pasted remote URL.
import { useEffect, useId, useRef, useState } from 'react';
import { useConfirm } from './modal-drawer';
import { MAX_PRODUCT_IMAGE_BYTES, PRODUCT_IMAGE_ACCEPT, isValidProductImageUrl } from '@/lib/product-images';

export function ProductImageField({ slug, value: valueRaw, onChange }: {
  slug: string; value: string; onChange: (v: string) => void;
}) {
  const value = typeof valueRaw === 'string' ? valueRaw : ''; // corrupt value crashed on .trim()
  const inputRef = useRef<HTMLInputElement>(null);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const confirmDialog = useConfirm();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [broken, setBroken] = useState(false);
  const [drag, setDrag] = useState(false);
  const lock = useRef(false); // double drop uploaded twice, slower one won
  const valueRef = useRef(value); valueRef.current = value;
  const preview = value.trim() && isValidProductImageUrl(value) ? value.trim() : '';
  // Parent swapping in another product's image kept the old image's
  // "Preview failed" (and upload error) over the new, valid one.
  useEffect(() => { setBroken(false); setErr(''); }, [value]);

  async function upload(file: File | undefined) {
    if (!file || lock.current) return; lock.current = true;
    const sentValue = valueRef.current;
    setErr(''); setBroken(false);
    // Some phone pickers hand over a valid image with an empty MIME
    // type; the extension decides then (server magic-byte-checks).
    const extOk = /\.(png|jpe?g|webp|gif|avif)$/i.test(file.name);
    if (!file.type.startsWith('image/') && !(!file.type && extOk)) { setErr('That is not an image file.'); lock.current = false; if (inputRef.current) inputRef.current.value = ''; return; }
    if (file.size === 0) { setErr('That image file is empty - pick it again.'); lock.current = false; if (inputRef.current) inputRef.current.value = ''; return; }
    if (file.size > MAX_PRODUCT_IMAGE_BYTES) { setErr(`Image is too large (max ${MAX_PRODUCT_IMAGE_BYTES / 1024 / 1024} MB).`); lock.current = false; if (inputRef.current) inputRef.current.value = ''; return; }
    setBusy(true);
    try {
      const fd = new FormData(); fd.append('file', file);
      const r = await fetch(`/api/dashboard/${slug}/upload`, { method: 'POST', body: fd });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d?.ok !== true || typeof d?.url !== 'string' || !d.url) // ok:'false' + ghost url replaced the image
        throw new Error(typeof d?.error === 'string' ? d.error : `Upload failed (${r.status})`);
      // URL typed while uploading is newer work — never overwrite it.
      if (valueRef.current !== sentValue)
        setErr('Upload finished, but you typed a different URL meanwhile — your typing is kept. Upload again to use the uploaded image.');
      else onChange(d.url);
    } catch (e: any) { setErr(e.message || 'Upload failed.'); }
    finally { lock.current = false; setBusy(false); if (inputRef.current) inputRef.current.value = ''; }
  }

  return <div>
    <label htmlFor={`prod-image-url-${uid}`}>Product image — upload or paste a URL</label>
    <div
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false);
        // Dropping several images silently kept the first.
        if ((e.dataTransfer.files?.length || 0) > 1) { setErr('Drop one image only - nothing changed.'); return; }
        upload(e.dataTransfer.files?.[0]); }}
      style={{ border: `2px dashed ${drag ? '#6d28d9' : '#d1d5db'}`, borderRadius: 14, padding: 14,
        background: drag ? 'rgba(109,40,217,.06)' : 'transparent' }}>
      <div className="row" style={{ alignItems: 'center', gap: 14 }}>
        {preview && !broken
          ? <img src={preview} alt="" onError={() => setBroken(true)}
              style={{ width: 84, height: 84, objectFit: 'cover', borderRadius: 12 }} />
          : <div style={{ width: 84, height: 84, borderRadius: 12, background: '#f3f4f6',
              display: 'grid', placeItems: 'center', color: '#9ca3af', fontSize: 13, textAlign: 'center' }}>
              {broken ? 'Preview failed' : 'No image'}</div>}
        <div style={{ flex: 1, minWidth: 200 }}>
          <div className="row">
            <button type="button" className="btn secondary small" style={{ minHeight: 44 }} disabled={busy}
              onClick={() => inputRef.current?.click()}>{busy ? 'Uploading…' : 'Upload image'}</button>
            {value && <button type="button" className="btn secondary small" style={{ minHeight: 44 }} disabled={busy}
              onClick={async () => { if (lock.current) return; lock.current = true;
                try { // One accidental tap beside Upload lost an
                // uploaded URL that exists nowhere else in the form.
                if (await confirmDialog({ title: 'Remove this image?', description: 'The image link is cleared from the form. Nothing is saved until you save the product.', confirmLabel: 'Remove image', cancelLabel: 'Keep image', danger: true })) { onChange(''); setBroken(false); setErr(''); } }
                finally { lock.current = false; } }}>Remove</button>}
          </div>
          <p className="muted" style={{ fontSize: 13, margin: '8px 0 0' }}>
            Drag &amp; drop here, or upload PNG/JPG/WebP/GIF/AVIF up to {MAX_PRODUCT_IMAGE_BYTES / 1024 / 1024} MB.
            {broken && ' This URL did not load as an image — check it before saving.'}
          </p>
          <input ref={inputRef} type="file" accept={PRODUCT_IMAGE_ACCEPT} hidden aria-label="Upload product image"
            onChange={(e) => { const f = e.target.files?.[0];
            // Clear on every pick so re-choosing a rejected file fires.
            e.target.value = ''; upload(f); }} />
        </div>
      </div>
      <input id={`prod-image-url-${uid}`} className="input" style={{ marginTop: 12 }} inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={value} placeholder="…or paste an image URL: https://…"
        onChange={(e) => { onChange(e.target.value); setBroken(false); setErr(''); }} />
    </div>
    {err && <div className="error" style={{ marginTop: 8 }}>{err}</div>}
  </div>;
}
