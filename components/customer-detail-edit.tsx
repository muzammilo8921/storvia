'use client';
// Customer detail actions (agent 40): edit contact fields / delete via the
// existing dashboard resource API. PATCH customers is allowed for any store
// role; DELETE customers is owner/admin only server-side, so the button is
// only rendered for those roles (canDelete) and errors are surfaced, not hidden.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useConfirm } from './modal-drawer';
import { toast } from './toast';
import { PhoneInput } from './country-select';

type Customer = { id: string; name: string; email: string; phone: string; address: string; city: string; status?: string };

export function CustomerDetailEdit({ slug, customer, canDelete }: { slug: string; customer: Customer; canDelete: boolean }) {
  const router = useRouter();
  const confirmDialog = useConfirm();
  const [form, setForm] = useState({ name: customer.name, email: customer.email, phone: customer.phone, address: customer.address, city: customer.city });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k: keyof Customer) => (e: any) => setForm({ ...form, [k]: e.target.value });

  async function save(e: any) {
    e.preventDefault(); if (busy) return; setBusy(true); setErr('');
    const data = form; const id = customer.id;
    try {
      const r = await fetch(`/api/dashboard/${slug}/customers/${id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { toast.success('Customer saved.'); router.refresh(); } else setErr(d.error || 'Failed to save');
    } catch {
      // Network failure: keep typed values so the seller can retry.
      setErr('Could not reach the server. Check your connection and try again.');
    } finally { setBusy(false); }
  }

  async function del() {
    if (busy) return;
    const ok = await confirmDialog({ title: `Delete ${customer.name}?`,
      description: 'Their past orders stay, unlinked from this profile. This cannot be undone.',
      confirmLabel: 'Delete customer', cancelLabel: 'Keep customer', danger: true });
    if (!ok) return;
    setBusy(true); setErr('');
    try {
      const r = await fetch(`/api/dashboard/${slug}/customers/${customer.id}`, { method: 'DELETE' });
      if (r.ok) { toast.success('Customer deleted.'); router.push(`/dashboard/${slug}/customers`); }
      else { const d = await r.json().catch(() => ({})); setErr(d.error || 'Delete failed'); }
    } catch {
      setErr('Could not reach the server. Check your connection and try again.');
    } finally { setBusy(false); }
  }

  async function act(body: any, msg: string) {
    if (busy) return; setBusy(true); setErr('');
    try {
      const r = await fetch(`/api/dashboard/${slug}/customers/${customer.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { toast.success(msg); router.refresh(); } else setErr(d.error || 'Failed');
    } catch { setErr('Could not reach the server. Check your connection and try again.'); }
    finally { setBusy(false); }
  }
  const blocked = customer.status === 'blocked';
  return <form onSubmit={save}>
    {err && <div className="error" role="alert">{err}</div>}
    <div className="form-grid">
      <div><label>Name</label><input className="input" required value={form.name} onChange={set('name')} /></div>
      <div><label>Email</label><input className="input" type="email" required value={form.email} onChange={set('email')} /></div>
      <div><label>Phone</label><PhoneInput value={form.phone} onChange={(v) => setForm((f: any) => ({ ...f, phone: v }))} /></div>
      <div><label>City</label><input className="input" value={form.city} onChange={set('city')} /></div>
      <div style={{ gridColumn: '1/-1' }}><label>Address</label><input className="input" value={form.address} onChange={set('address')} /></div>
    </div>
    <div className="row" style={{ marginTop: 16 }}>
      <button className="btn" disabled={busy} aria-busy={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
      {canDelete && <button type="button" className="btn danger" disabled={busy} onClick={del}>Delete customer</button>}
    </div>
    {canDelete && <div className="row" style={{ marginTop: 12 }}>
      <button type="button" className="btn secondary small" disabled={busy}
        onClick={() => act({ revokeSessions: true }, 'All sessions revoked.')}>Revoke sessions</button>
      {blocked
        ? <button type="button" className="btn secondary small" disabled={busy}
            onClick={() => act({ status: 'active' }, 'Customer unblocked.')}>Unblock customer</button>
        : <button type="button" className="btn danger small" disabled={busy}
            onClick={async () => { if (await confirmDialog({ title: `Block ${customer.name}?`, description: 'They cannot sign in or place new orders with this email, and live sessions end now.', confirmLabel: 'Block', cancelLabel: 'Cancel', danger: true })) act({ status: 'blocked' }, 'Customer blocked.'); }}>Block customer</button>}
      {blocked && <span className="pill" style={{ background: '#fee2e2', color: '#991b1b' }}>Blocked</span>}
    </div>}
    <p className="muted" style={{ fontSize: 13 }}>Changing the email re-links future checkouts to this profile; past orders keep the email they were placed with.</p>
  </form>;
}
