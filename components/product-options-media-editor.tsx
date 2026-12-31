'use client';
// Options / swatches / gallery editor (FEATURE-PARITY §01 B1/B2/B23/B27,
// C1/C3/C5/C8). Sits under the variants textarea in the product form:
// define up to 3 option axes, generate every combination into the variant
// lines (keeping price/stock/SKU of combinations that already exist),
// bulk-set price/stock, and manage ordered gallery media with alt text and
// an optional variant link. First gallery image is the featured image.
import { useEffect, useId, useRef, useState } from 'react';
import { useConfirm } from './modal-drawer';
import CustomSelect from './custom-select';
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
  /* Video errors sat in `note` under the bulk row, a whole variant
     table above the video field — read as nothing happening. */
  const [videoNote, setVideoNote] = useState('');
  const confirmDialog = useConfirm();
  const galleryRef = useRef<HTMLLabelElement>(null);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');

  const setAxis = (i: number, axis: ProductOption) => {
    setNote(''); // "N variants generated" must not ride over new edits
    onOptions(options.map((a, j) => (j === i ? axis : a)));
  };
  const setValues = (i: number, text: string) => {
    const prev = new Map(options[i].values.map((v) => [v.value.toLowerCase(), v]));
    /* "S, S" made two identical variants + duplicate swatch keys. */
    const seen = new Set<string>();
    const values = text.split(',').map((s) => s.trim()).filter(Boolean)
      .filter((value) => !seen.has(value.toLowerCase()) && seen.add(value.toLowerCase()))
      .map((value) => prev.get(value.toLowerCase()) || { value });
    setAxis(i, { ...options[i], values });
  };
  const setSwatch = (i: number, value: string, color: string) =>
    setAxis(i, {
      ...options[i],
      values: options[i].values.map((v) =>
        v.value === value ? { ...v, color: color || undefined } : v),
    });

  async function generate() {
    const axes = options.filter((a) => a.name.trim() && a.values.length);
    if (!axes.length) { setNote('Add an option with values first (e.g. Size: S, M, L).'); return; }
    const existing = new Map(
      parseVariantLines(variantsText).variants.map((v) => [v.title.toLowerCase(), v]));
    const combos = generateCombinations(axes);
    /* Regenerating silently deleted hand-typed variant lines that are
       not a combination (custom bundle, gift wrap…) with their
       price/stock/SKU. Ask, naming how many go. */
    const comboTitles = new Set(combos.map((c) => combinationTitle(c, axes).toLowerCase()));
    const dropped = [...existing.values()].filter((v) => !comboTitles.has(v.title.toLowerCase()));
    if (dropped.length && !await confirmDialog({
      title: `Replace ${dropped.length} variant line${dropped.length === 1 ? '' : 's'}?`,
      description: `${dropped.map((v) => v.title).join(', ')} ${dropped.length === 1 ? 'is' : 'are'} not in these options and will be removed, with price/stock/SKU. Nothing is saved until you save the product.`,
      confirmLabel: 'Generate anyway', cancelLabel: 'Keep my lines', danger: true })) return;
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

  // Structured per-variant fields (SKU / barcode / weight / gallery image)
  // over the same lines the textarea edits — one source of truth.
  const parsedLines = parseVariantLines(variantsText);
  // Simple product (no variant lines): one implicit Default variant so its
  // barcode/weight/photo are still editable; first edit writes the line.
  const syntheticDefault = !parsedLines.error && parsedLines.variants.length === 0;
  const variantRows = parsedLines.error ? [] : syntheticDefault
    ? [{ title: 'Default', price: Number(price) || 0,
        stock: Math.max(0, Math.floor(Number(stock)) || 0), sku: '', barcode: '', weightKg: 0 }]
    : parsedLines.variants;
  function setVariantField(i: number, patch: Record<string, unknown>) {
    const next = variantRows.map((v, j) => (j === i ? { ...v, ...patch } : v));
    onVariants(formatVariants(next as any));
  }
  const galleryImages = media.filter((m) => m.kind === 'image');

  function bulkApply() {
    const { variants, error } = parseVariantLines(variantsText);
    if (error || !variants.length) { setNote(error || 'No variants to update. Generate or type variants first.'); return; }
    /* Both boxes empty still said "Updated N variants" — nothing had
       changed. A negative/garbled price silently zeroed every variant. */
    if (!bulkPrice.trim() && !bulkStock.trim()) {
      setNote('Type a price or stock first — nothing changed.'); return; }
    // Stock 1.5 silently floored to 1 and a 999,999,999,999 price
    // applied to every variant (next91 probe): whole stock, sane cap.
    const priceOk = !bulkPrice.trim() || (Number.isFinite(Number(bulkPrice)) && Number(bulkPrice) >= 0 && Number(bulkPrice) <= 10000000);
    const stockOk = !bulkStock.trim() || (Number.isInteger(Number(bulkStock)) && Number(bulkStock) >= 0 && Number(bulkStock) <= 999999);
    if (!priceOk || !stockOk) {
      setNote(!priceOk ? 'Price must be between 0 and 10,000,000 — nothing changed.'
        : 'Stock must be a whole number up to 999,999 — nothing changed.'); return; }
    const next = variants.map((v) => ({
      ...v,
      price: bulkPrice.trim() === '' ? v.price : Number(bulkPrice),
      stock: bulkStock.trim() === '' ? v.stock : Math.floor(Number(bulkStock)),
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

  // Enter in bulk/video/alt/SKU boxes was dead (next91 probe) inside
  // the product form: route it to that box's own action, never save.
  const addVideo=()=>{
    if (!parseExternalVideo(videoUrl)) { setVideoNote('Paste a YouTube or Vimeo link.'); return; }
    /* A duplicate cleared the box exactly like a success. */
    if (media.some((m) => m.url === videoUrl.trim())) {
      setVideoNote('That video is already in the gallery.'); return; }
    setMedia([...media, { kind: 'external', url: videoUrl.trim(), alt: '' }]);
    setVideoUrl(''); setVideoNote('');};
  const onEnter=(e:any)=>{
    if(e.key!=='Enter'||e.nativeEvent?.isComposing)return;
    const t=e.target as HTMLElement;
    if(t.tagName!=='INPUT')return;
    e.preventDefault();
    const kind=t.getAttribute('data-enter');
    if(kind==='bulk')bulkApply();
    else if(kind==='video')addVideo();};
  const wheelBlur=(e:any)=>e.currentTarget.blur();
  return <div style={{ display: 'grid', gap: 16 }} onKeyDown={onEnter}>
    <div role="group" aria-labelledby={`prod-options-label-${uid}`}>
      <label id={`prod-options-label-${uid}`}>Options (up to {MAX_OPTIONS} — e.g. Size, Colour)</label>
      {options.map((axis, i) => (
        <div key={i} style={{ display: 'grid', gap: 6, marginBottom: 10 }}>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <input className="input" style={{ width: 160 }} aria-label="Option name"
              placeholder="Size" value={axis.name}
              onChange={(e) => setAxis(i, { ...axis, name: e.target.value })} />
            <AxisValuesInput axis={axis} onText={(text) => setValues(i, text)} />
            <button type="button" className="btn secondary small" style={{ minHeight: 44 }}
              onClick={async (e) => {
                /* One tap beside the values box discarded the axis and
                   its swatch colours, no undo in the form. */
                if ((axis.name.trim() || axis.values.length) && !await confirmDialog({
                  title: `Remove ${axis.name.trim() || 'this option'}?`,
                  description: 'Its values and swatch colours go. Variant lines stay until you generate again. Nothing is saved until you save the product.',
                  confirmLabel: 'Remove option', cancelLabel: 'Keep it', danger: true })) return;
                const row = (e.currentTarget as HTMLElement).closest('div');
                onOptions(options.filter((_, j) => j !== i)); setNote('');
                setTimeout(() => row?.parentElement?.querySelector('button')?.focus(), 50);
              }}>Remove</button>
          </div>
          {axis.values.length > 0 && (
            <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
              <span className="muted" style={{ fontSize: 12 }}>Swatches:</span>
              {axis.values.map((v) => (
                <label key={v.value} className="row" style={{ gap: 4, alignItems: 'center', fontSize: 12 }}>
                  <input type="color" aria-label={`Swatch colour for ${v.value}`}
                    value={v.color || '#ffffff'}
                    onChange={(e) => setSwatch(i, v.value, e.target.value)}
                    style={{ width: 44, height: 44, padding: 0, border: 'none', background: 'none', cursor: 'pointer' }} />
                  {v.value}
                  {v.color && <button type="button" className="btn secondary small"
                    aria-label={`Clear swatch colour for ${v.value}`}
                    style={{ minWidth: 44, minHeight: 44 }}
                    onClick={() => setSwatch(i, v.value, '')}>×</button>}
                </label>
              ))}
            </div>
          )}
        </div>
      ))}
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        {options.length < MAX_OPTIONS && (
          <button type="button" className="btn secondary small" style={{ minHeight: 44 }}
            onClick={(e) => { onOptions([...options, { name: '', values: [] }]);
              const root=(e.currentTarget as HTMLElement).closest('div');
              setTimeout(()=>{const inputs=root?.parentElement?.parentElement
                ?.querySelectorAll('input[aria-label="Option name"]');
                inputs?.[inputs.length-1]?.scrollIntoView({block:'center'});
                (inputs?.[inputs.length-1] as HTMLElement)?.focus();},50);}}>+ Add option</button>
        )}
        <button type="button" className="btn small" style={{ minHeight: 44 }} onClick={generate}>Generate variants</button>
      </div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 10, alignItems: 'center' }}>
        <span className="muted" style={{ fontSize: 12 }}>Set for all variants:</span>
        <input className="input" style={{ width: 110 }} type="number" inputMode="decimal" min={0} placeholder="Price" data-enter="bulk" onWheel={wheelBlur}
          aria-label="Bulk price" value={bulkPrice} onChange={(e) => { setBulkPrice(e.target.value); setNote(''); }} />
        <input className="input" style={{ width: 110 }} type="number" inputMode="numeric" min={0} placeholder="Stock" data-enter="bulk" onWheel={wheelBlur}
          aria-label="Bulk stock" value={bulkStock} onChange={(e) => { setBulkStock(e.target.value); setNote(''); }} />
        <button type="button" className="btn secondary small" style={{ minHeight: 44 }} onClick={bulkApply}>Apply</button>
      </div>
      {note && <p className="muted" role="status" style={{ fontSize: 12 }}>{note}</p>}
    </div>

    {variantRows.length > 0 && (
      <div role="group" aria-labelledby={`prod-variant-details-label-${uid}`} style={{ overflowX:'visible' }}>
        <label id={`prod-variant-details-label-${uid}`}>Variant details — SKU, barcode, weight, photo</label>
        {/* Fixed layout + fluid inputs: fixed 130+150+90+170px columns
            pushed the table past a 360px phone. */}
        <table style={{ tableLayout: 'fixed', width: '100%' }}>
          <thead><tr>
            <th style={{ textAlign: 'left' }}>Variant</th><th>SKU</th><th>Barcode</th>
            <th>Weight (kg)</th><th>Photo</th>
          </tr></thead>
          <tbody>
            {variantRows.map((v, i) => (
              <tr key={`${v.title}-${i}`}>
                <td>{v.title}</td>
                <td>{syntheticDefault
                  ? <span className="muted" style={{ fontSize: 12 }}>Product SKU above</span>
                  : <input className="input" aria-label={`SKU for ${v.title}`} maxLength={80}
                      autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false}
                      style={{ width: '100%', minWidth: 0 }}
                      value={v.sku || ''} onChange={(e) => setVariantField(i, { sku: e.target.value })} />}</td>
                <td><input className="input" style={{ width: '100%', minWidth: 0 }} aria-label={`Barcode for ${v.title}`} maxLength={20}
                  inputMode="numeric" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="EAN / UPC / GTIN"
                  value={v.barcode || ''} onChange={(e) => setVariantField(i, { barcode: e.target.value.trim() })} /></td>
                <td><VariantWeightInput title={v.title} weightKg={v.weightKg || 0}
                  onWeight={(w) => setVariantField(i, { weightKg: w })} /></td>
                <td>
                  <CustomSelect className="input" style={{ width: '100%', minWidth: 0 }} aria-label={`Photo for ${v.title}`}
                    value={v.image || ''}
                    onChange={(e) => setVariantField(i, { image: e.target.value })}>
                    <option value="">Gallery / main photo</option>
                    {v.image && !galleryImages.some((m) => m.url === v.image) &&
                      <option value={v.image}>Current photo</option>}
                    {galleryImages.map((m, j) => (
                      <option key={m.url} value={m.url}>{m.alt || `Gallery photo ${j + 1}`}</option>))}
                  </CustomSelect>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted" style={{ fontSize: 12 }}>
          Barcodes must be unique in this store; 8/12/13/14-digit GTIN/EAN/UPC check digits are verified on save.
          Weight 0 uses the product weight. Add photos in the gallery below, then pick one per variant here.
        </p>
      </div>
    )}

    <div role="group" aria-labelledby={`prod-gallery-label-${uid}`}>
      <label ref={galleryRef} tabIndex={-1} id={`prod-gallery-label-${uid}`}>Gallery — photos &amp; video (first photo is the main image, up to {MAX_MEDIA})</label>
      {media.map((m, i) => (
        <div key={`${m.url}-${i}`} className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
          {m.kind === 'image'
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={m.url} alt="" width={48} height={48} style={{ objectFit: 'cover', borderRadius: 10 }} />
            : <span className="pill">▶ Video</span>}
          <input className="input" style={{ flex: 1, minWidth: 160 }} placeholder="Alt text (describe the photo)" maxLength={200}
            aria-label="Alt text" value={m.alt}
            onChange={(e) => setMedia(media.map((x, j) => j === i ? { ...x, alt: e.target.value } : x))} />
          <input className="input" style={{ width: 170 }} placeholder="Variant (optional)" maxLength={120}
            aria-label="Show for variant" value={m.variantTitle || ''}
            onChange={(e) => setMedia(media.map((x, j) => j === i ? { ...x, variantTitle: e.target.value || undefined } : x))} />
          <button type="button" className="btn secondary small" aria-label="Move earlier" data-move={`${i}-earlier`}
            style={{ minWidth: 44, minHeight: 44 }}
            disabled={i === 0} onClick={(e) => { moveMedia(i, -1);
              // Moving to the top disables this button under focus.
              const root=(e.currentTarget as HTMLElement).closest('div')?.parentElement;
              setTimeout(()=>root?.querySelector<HTMLElement>(`[data-move="${i-1}-later"]`)?.focus(),50); }}>↑</button>
          <button type="button" className="btn secondary small" aria-label="Move later" data-move={`${i}-later`}
            style={{ minWidth: 44, minHeight: 44 }}
            disabled={i === media.length - 1} onClick={(e) => { moveMedia(i, 1);
              const root=(e.currentTarget as HTMLElement).closest('div')?.parentElement;
              setTimeout(()=>root?.querySelector<HTMLElement>(`[data-move="${i+1}-earlier"]`)?.focus(),50); }}>↓</button>
          <button type="button" className="btn secondary small" style={{ minHeight: 44 }}
            onClick={async () => {
              /* Remove sits beside Move: one mis-tap lost the photo,
                 its alt text and variant link, and silently promoted
                 the next photo to main image. */
              if (!await confirmDialog({
                title: 'Remove this from the gallery?',
                description: `${m.kind === 'image' ? 'The photo' : 'The video'}${m.alt ? ` “${m.alt}”` : ''} and its text go${i === 0 && m.kind === 'image' ? '; the next photo becomes the main image' : ''}. Nothing is saved until you save the product.`,
                confirmLabel: 'Remove', cancelLabel: 'Keep it', danger: true })) return;
              setMedia(media.filter((_, j) => j !== i));
              setTimeout(() => galleryRef.current?.focus(), 50);
            }}>Remove</button>
        </div>
      ))}
      {media.length < MAX_MEDIA && <>
        <ProductImageField slug={slug} value="" onChange={(url) => {
          if (url && !media.some((m) => m.url === url)) setMedia([...media, { kind: 'image', url, alt: '' }]);
        }} />
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <input className="input" style={{ flex: 1, minWidth: 220 }} data-enter="video" maxLength={500}
            inputMode="url" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
            placeholder="YouTube or Vimeo link" aria-label="Video link"
            aria-describedby={videoNote ? 'gallery-video-note' : undefined}
            value={videoUrl} onChange={(e) => { setVideoUrl(e.target.value); setVideoNote(''); }} />
          <button type="button" className="btn secondary small" style={{ minHeight: 44 }} onClick={addVideo}>Add video</button>
        </div>
        {videoNote && <p id="gallery-video-note" role="alert"
          style={{ margin: '8px 0 0', fontSize: 13, color: '#b45309', fontWeight: 600 }}>{videoNote}</p>}
      </>}
    </div>
  </div>;
}

/** Weight keeps raw text while typing: value={weightKg || ''} ate the
 *  "0" of 0.5 (0 is falsy), so a half-kilo variant could not be typed. */
function VariantWeightInput({ title, weightKg, onWeight }:
  { title: string; weightKg: number; onWeight: (w: number) => void }) {
  const [text, setText] = useState(weightKg ? String(weightKg) : '');
  useEffect(() => {
    if (Math.max(0, Number(text) || 0) !== weightKg) setText(weightKg ? String(weightKg) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weightKg]);
  return <input className="input" style={{ width: '100%', minWidth: 0 }} type="number" inputMode="decimal" min={0} step="any"
    onWheel={(e)=>e.currentTarget.blur()}
    aria-label={`Weight kg for ${title}`} value={text}
    onChange={(e) => { setText(e.target.value); onWeight(Math.max(0, Number(e.target.value) || 0)); }} />;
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
