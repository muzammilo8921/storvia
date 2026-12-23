'use client';
// Refund / return action (owner/admin only — the server enforces it too).
// Records status + amount + reason and optionally restocks; COD/bank money
// itself is returned outside Storvia.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import CustomSelect from './custom-select';

export function OrderRefund({ slug, id, status, total }: {
  slug: string; id: string; status: string; total: number;
}) {
  const router = useRouter();
  const [kind, setKind] = useState<'refund' | 'return'>('refund');
  const [amount, setAmount] = useState(String(total));
  const [reason, setReason] = useState('');
  const [restock, setRestock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  if (['cancelled', 'refunded', 'returned'].includes(status)) return null;

  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (busy) return;
    setBusy(true); setMsg(''); setErr('');
    try {
      const r = await fetch(`/api/dashboard/${slug}/orders/${id}/refund`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, amount: Number(amount), reason, restock: kind === 'return' ? true : restock }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(d.error || 'Could not save.'); return; }
      setMsg(kind === 'return' ? 'Return recorded and items restocked.' : 'Refund recorded.');
      router.refresh();
    } catch { setErr('Network error — nothing was saved.'); }
    finally { setBusy(false); }
  }

  return (
    <div className="card" style={{ marginTop: 18 }}>
      <h3 style={{ marginTop: 0 }}>Refund / return</h3>
      <p className="muted" style={{ fontSize: 13 }}>
        Records the refund or return on this order. Return the money to the
        customer yourself (cash / bank) — Storvia does not move COD money.
      </p>
      {msg && <div className="success">{msg}</div>}
      {err && <div className="error" role="alert">{err}</div>}
      <form onSubmit={submit}>
        <div className="form-grid">
          <div><label>Type</label>
            <CustomSelect className="input" value={kind} onChange={e => setKind(e.target.value as any)}>
              <option value="refund">Refund</option>
              <option value="return">Return (restocks items)</option>
            </CustomSelect></div>
          <div><label>Amount (max {total})</label>
            <input className="input" type="number" min={0} max={total} step="0.01" required
              value={amount} onChange={e => setAmount(e.target.value)} /></div>
        </div>
        <label>Reason</label>
        <input className="input" required maxLength={300} placeholder="e.g. Damaged item"
          value={reason} onChange={e => setReason(e.target.value)} />
        {kind === 'refund' && (
          <label style={{ display: 'flex', gap: 10, alignItems: 'center', margin: '12px 0', cursor: 'pointer' }}>
            <input type="checkbox" checked={restock} onChange={e => setRestock(e.target.checked)}
              style={{ width: 20, height: 20 }} />
            <span>Also put items back in stock</span>
          </label>
        )}
        <button className="btn" disabled={busy} style={{ marginTop: 12 }}>
          {busy ? 'Saving…' : kind === 'return' ? 'Record return' : 'Record refund'}
        </button>
      </form>
    </div>
  );
}
