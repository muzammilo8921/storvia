'use client';
// DiscountTools — generate a code + copy shareable auto-apply links.
// Glass/minimal: reuses the dashboard .card/.btn glass styles, no new CSS.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useConfirm } from '@/components/modal-drawer';
import { toast } from '@/components/toast';
export type DiscountSummary = { id: string; code?: string | null; title?: string | null; active: boolean;
  type?: string; value?: number; maxDiscount?: number | null; usageLimit?: number | null };

function randomCode() {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const buf = new Uint8Array(6);
  crypto.getRandomValues(buf);
  return 'SAVE-' + [...buf].map(b => alphabet[b % alphabet.length]).join('');
}

export function DiscountTools({ slug, codes, discounts = [] }: { slug: string; codes: string[]; discounts?: DiscountSummary[] }) {
  const router = useRouter(); const confirm = useConfirm(); const [pausing, setPausing] = useState(false);
  const live = discounts.filter((d) => d.active);
  const uncapped = live.filter((d) => d.type === 'percent' && (d.value || 0) >= 50 && !d.maxDiscount && !d.usageLimit);
  async function pauseAll() {
    if (!live.length || pausing) return;
    if (!(await confirm({ title: `Pause all ${live.length} live discount${live.length > 1 ? 's' : ''}?`,
      description: 'Codes stop working at checkout immediately. Nothing is deleted — turn each back on when ready.',
      confirmLabel: 'Pause all', danger: true }))) return;
    setPausing(true); let done = 0;
    for (const d of live) {
      const r = await fetch(`/api/dashboard/${slug}/discounts/${d.id}`, { method: 'PATCH',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ active: false }) }).catch(() => null);
      if (r?.ok) done++;
    }
    setPausing(false);
    toast[done === live.length ? 'success' : 'error'](`${done} of ${live.length} discounts paused.`);
    router.refresh();
  }
  const [generated, setGenerated] = useState('');
  const [copied, setCopied] = useState('');
  const copy = async (text: string, key: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(''), 1600); } catch { /* clipboard blocked */ }
  };
  const shareUrl = (code: string) =>
    `${typeof window !== 'undefined' ? window.location.origin : ''}/s/${slug}/discount/${encodeURIComponent(code)}`;
  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <div className="row between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <b>Generate code</b>
        <span className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {generated && <code className="pill">{generated}</code>}
          <button type="button" className="btn secondary small" onClick={() => setGenerated(randomCode())}>Generate</button>
          {generated && (
            <button type="button" className="btn secondary small" onClick={() => copy(generated, 'gen')}>
              {copied === 'gen' ? 'Copied ✓' : 'Copy'}
            </button>
          )}
        </span>
      </div>
      {uncapped.length > 0 && <p role="alert" style={{ color: '#b91c1c', fontWeight: 700, fontSize: 13 }}>
        ⚠ {uncapped.map((d) => d.code || d.title || 'Discount').join(', ')}: 50%+ off with no max cap and no usage limit — one big order can take a huge amount off. Add a cap.</p>}
      {live.length > 0 && <div className="row" style={{ gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
        <button type="button" className="btn danger small" disabled={pausing} onClick={pauseAll}>
          {pausing ? 'Pausing…' : `⏸ Pause all ${live.length} live discounts (kill switch)`}</button>
        <span className="muted" style={{ fontSize: 13 }}>Leaked code? Pause first, fix after.</span>
      </div>}
      {codes.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <p className="muted" style={{ margin: '0 0 8px' }}>Share link — code applies itself at checkout</p>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {codes.map(code => (
              <button key={code} type="button" className="btn secondary small" onClick={() => copy(shareUrl(code), code)}>
                {copied === code ? 'Copied ✓' : `Copy ${code} link`}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
export default DiscountTools;
