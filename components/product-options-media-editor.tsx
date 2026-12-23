'use client';
// Options / swatches / gallery editor (FEATURE-PARITY §01 B1/B2/B23/B27,
// C1/C3/C5/C8). Sits under the variants textarea in the product form:
// define up to 3 option axes, generate every combination into the variant
// lines (keeping price/stock/SKU of combinations that already exist),
// bulk-set price/stock, and manage ordered gallery media with alt text and
// an optional variant link. First gallery image is the featured image.
import { useEffect, useState } from 'react';
import { ProductImageField } from '@/components/product-image-field';
import {
  MAX_OPTIONS, MAX_MEDIA, generateCombinations, combinationTitle,
  parseExternalVideo, type ProductOption, type ProductMedia,
} from '@/lib/product-options';
import { parseVariantLines, formatVariants } from '@/lib/products';

export function ProductOptionsMediaEditor({ slug, options, media, variantsText, price, stock,
  onOptions, onMedia, onVariants, onFeaturedImage }: {
  slug: string;
  options: ProductOption[]; media: ProductMedia[]; variantsText: string;
  price: string; stock: string;
  onOptions: (o: ProductOption[]) => void;
  onMedia: (m: ProductMedia[]) => void;
  onVariants: (text: string) => void;
  onFeaturedImage: (url: string) => void;
}) {
  const [videoUrl, setVideoUrl] = useState('');
  const [bulkPrice, setBulkPrice] = useState('');
  const [bulkStock, setBulkStock] = useState('');
  const [note, setNote] = useState('');

  const setAxis = (i: number, axis: ProductOption) =>
    onOptions(options.map((a, j) => (j === i ? axis : a)));
  const setValues = (i: number, text: string) => {
    const prev = new Map(options[i].values.map((v) => [v.value.toLowerCase(), v]));
    const values = text.split(',').map((s) => s.trim()).filter(Boolean)
      .map((value) => prev.get(value.toLowerCase()) || { value });
    setAxis(i, { ...options[i], values });
  };
  const setSwatch = (i: number, value: string, color: string) =>
    setAxis(i, {
      ...options[i],
      values: options[i].values.map((v) =>
        v.value === value ? { ...v, color: color || undefined } : v),
    });

  function generate() {
    const axes = options.filter((a) => a.name.trim() && a.values.length);
    if (!axes.length) { setNote('Add an option with values first (e.g. Size: S, M, L).'); return; }
    const existing = new Map(
      parseVariantLines(variantsText).variants.map((v) => [v.title.toLowerCase(), v]));
    const combos = generateCombinations(axes);
    const lines = combos.map((combo) => {
      const title = combinationTitle(combo, axes);
      const old = existing.get(title.toLowerCase());
      return old
        ? { ...old, title }
        : { title, price: Number(price) || 0, stock: Math.floor(Number(stock)) || 0, sku: '' };
    });
    onVariants(formatVariants(lines as any));
    setNote(`${lines.length} variant${lines.length === 1 ? '' : 's'} generated. Edit price/stock/SKU in the lines above, then save.`);
  }

  function bulkApply() {
    const { variants, error } = parseVariantLines(variantsText);
    if (error || !variants.length) { setNote(error || 'No variants to update. Generate or type variants first.'); return; }
    const next = variants.map((v) => ({
      ...v,
      price: bulkPrice.trim() === '' ? v.price : Math.max(0, Number(bulkPrice) || 0),
      stock: bulkStock.trim() === '' ? v.stock : Math.max(0, Math.floor(Number(bulkStock)) || 0),
    }));
    onVariants(formatVariants(next as any));
    setNote(`Updated ${next.length} variants. Save the product to apply.`);
  }

  const setMedia = (next: ProductMedia[]) => {
    onMedia(next.slice(0, MAX_MEDIA));
    const first = next.find((m) => m.kind === 'image');
    onFeaturedImage(first ? first.url : '');
  };
  const moveMedia = (i: number, dir: -1 | 1) => {
    const next = [...media]; const j = i + dir;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    setMedia(next);
  };

  return <div style={{ display: 'grid', gap: 16 }}>
    <div>
      <label>Options (up to {MAX_OPTIONS} — e.g. Size, Colour)</label>
      {options.map((axis, i) => (
        <div key={i} style={{ display: 'grid', gap: 6, marginBottom: 10 }}>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <input className="input" style={{ width: 160 }} aria-label="Option name"
              placeholder="Size" value={axis.name}
              onChange={(e) => setAxis(i, { ...axis, name: e.target.value })} />
            <AxisValuesInput axis={axis} onText={(text) => setValues(i, text)} />
            <button type="button" className="btn secondary small"
              onClick={() => onOptions(options.filter((_, j) => j !== i))}>Remove</button>
          </div>
          {axis.values.length > 0 && (
            <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
              <span className="muted" style={{ fontSize: 12 }}>Swatches:</span>
              {axis.values.map((v) => (
                <label key={v.value} className="row" style={{ gap: 4, alignItems: 'center', fontSize: 12 }}>
                  <input type="color" aria-label={`Swatch colour for ${v.value}`}
                    value={v.color || '#ffffff'}
                    onChange={(e) => setSwatch(i, v.value, e.target.value)}
                    style={{ width: 28, height: 28, padding: 0, border: 'none', background: 'none', cursor: 'pointer' }} />
                  {v.value}
                  {v.color && <button type="button" className="btn secondary small"
                    onClick={() => setSwatch(i, v.value, '')}>×</button>}
                </label>
              ))}
            </div>
          )}
        </div>
      ))}
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        {options.length < MAX_OPTIONS && (
          <button type="button" className="btn secondary small"
            onClick={() => onOptions([...options, { name: '', values: [] }])}>+ Add option</button>
        )}
        <button type="button" className="btn small" onClick={generate}>Generate variants</button>
      </div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 10, alignItems: 'center' }}>
        <span className="muted" style={{ fontSize: 12 }}>Set for all variants:</span>
        <input className="input" style={{ width: 110 }} type="number" min={0} placeholder="Price"
          aria-label="Bulk price" value={bulkPrice} onChange={(e) => setBulkPrice(e.target.value)} />
        <input className="input" style={{ width: 110 }} type="number" min={0} placeholder="Stock"
          aria-label="Bulk stock" value={bulkStock} onChange={(e) => setBulkStock(e.target.value)} />
        <button type="button" className="btn secondary small" onClick={bulkApply}>Apply</button>
      </div>
      {note && <p className="muted" role="status" style={{ fontSize: 12 }}>{note}</p>}
    </div>

    <div>
      <label>Gallery — photos &amp; video (first photo is the main image, up to {MAX_MEDIA})</label>
      {media.map((m, i) => (
        <div key={`${m.url}-${i}`} className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
          {m.kind === 'image'
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={m.url} alt="" width={48} height={48} style={{ objectFit: 'cover', borderRadius: 10 }} />
            : <span className="pill">▶ Video</span>}
          <input className="input" style={{ flex: 1, minWidth: 160 }} placeholder="Alt text (describe the photo)"
            aria-label="Alt text" value={m.alt}
            onChange={(e) => setMedia(media.map((x, j) => j === i ? { ...x, alt: e.target.value } : x))} />
          <input className="input" style={{ width: 170 }} placeholder="Variant (optional)"
            aria-label="Show for variant" value={m.variantTitle || ''}
            onChange={(e) => setMedia(media.map((x, j) => j === i ? { ...x, variantTitle: e.target.value || undefined } : x))} />
          <button type="button" className="btn secondary small" aria-label="Move earlier"
            disabled={i === 0} onClick={() => moveMedia(i, -1)}>↑</button>
          <button type="button" className="btn secondary small" aria-label="Move later"
            disabled={i === media.length - 1} onClick={() => moveMedia(i, 1)}>↓</button>
          <button type="button" className="btn secondary small"
            onClick={() => setMedia(media.filter((_, j) => j !== i))}>Remove</button>
        </div>
      ))}
      {media.length < MAX_MEDIA && <>
        <ProductImageField slug={slug} value="" onChange={(url) => {
          if (url && !media.some((m) => m.url === url)) setMedia([...media, { kind: 'image', url, alt: '' }]);
        }} />
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <input className="input" style={{ flex: 1, minWidth: 220 }}
            placeholder="YouTube or Vimeo link" aria-label="Video link"
            value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} />
          <button type="button" className="btn secondary small" onClick={() => {
            if (!parseExternalVideo(videoUrl)) { setNote('Paste a YouTube or Vimeo link.'); return; }
            if (!media.some((m) => m.url === videoUrl.trim()))
              setMedia([...media, { kind: 'external', url: videoUrl.trim(), alt: '' }]);
            setVideoUrl('');
          }}>Add video</button>
        </div>
      </>}
    </div>
  </div>;
}

/** Comma-separated values input that keeps the seller's raw text while
 *  typing (a controlled join(', ') would eat the comma they just typed). */
function AxisValuesInput({ axis, onText }: { axis: ProductOption; onText: (t: string) => void }) {
  const joined = axis.values.map((v) => v.value).join(', ');
  const [text, setText] = useState(joined);
  useEffect(() => {
    const parsed = text.split(',').map((x) => x.trim()).filter(Boolean).join(', ');
    if (parsed !== joined) setText(joined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joined]);
  return <input className="input" style={{ flex: 1, minWidth: 200 }}
    aria-label={`${axis.name || 'Option'} values`} placeholder="S, M, L" value={text}
    onChange={(e) => { setText(e.target.value); onText(e.target.value); }} />;
}
