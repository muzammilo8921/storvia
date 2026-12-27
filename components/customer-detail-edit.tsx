'use client';
// Customer detail actions (agent 40): edit contact fields / delete via the
// existing dashboard resource API. PATCH customers is allowed for any store
// role; DELETE customers is owner/admin only server-side, so the button is
// only rendered for those roles (canDelete) and errors are surfaced, not hidden.
import { useState } from 'react';
import {humanError} from '@/lib/human-status';
import { useRouter } from 'next/navigation';
import { useConfirm } from './modal-drawer';
import { toast } from './toast';
import { PhoneInput } from './country-select';

type Customer = { id: string; name: string; email: string; phone: string; address: string; city: string; status?: string };

export function CustomerDetailEdit({ slug, customer, canDelete }: { slug: string; customer: Customer; canDelete: boolean }) {
  const router = useRouter();
  const confirmDialog = useConfirm();
  const initial = { name: customer.name, email: customer.email, phone: customer.phone, address: customer.address, city: customer.city };
  const [form, setForm] = useState(initial);
  const [snap, setSnap] = useState(JSON.stringify(initial));
  const dirty = JSON.stringify(form) !== snap;
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k: keyof Customer) => (e: any) => { setForm({ ...form, [k]: e.target.value }); setErr(''); };

  async function save(e: any) {
    e.preventDefault(); if (busy || !dirty) return;
    if (!form.name.trim()) { setErr('Name cannot be empty.'); return; }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) { setErr('That email does not look complete — check it, then save.'); return; }
    setBusy(true); setErr('');
    const data = form; const id = customer.id;
    try {
      const r = await fetch(`/api/dashboard/${slug}/customers/${id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { setSnap(JSON.stringify(form)); toast.success('Customer saved.'); router.refresh(); } else setErr(humanError({status:r.status,server:d.error,action:'Customer update'}));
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
      else { const d = await r.json().catch(() => ({})); setErr(humanError({status:r.status,server:d.error,action:'Customer update'})); }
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
      if (r.ok) { toast.success(msg); router.refresh(); } else setErr(humanError({status:r.status,server:d.error,action:'Customer update'}));
    } catch { setErr('Could not reach the server. Check your connection and try again.'); }
    finally { setBusy(false); }
  }
  const blocked = customer.status === 'blocked';
  return <form onSubmit={save}>
    {err && <div className="error" role="alert">{err}</div>}
    <div className="form-grid">
      <div><label htmlFor="cust-name">Name</label><input id="cust-name" className="input" style={{minHeight:48}} autoComplete="name" required value={form.name} onChange={set('name')} /></div>
      <div><label htmlFor="cust-email">Email</label><input id="cust-email" className="input" style={{minHeight:48}} type="email" autoComplete="email" required value={form.email} onChange={set('email')} /></div>
      <div><label>Phone</label><PhoneInput value={form.phone} onChange={(v) => { setForm((f: any) => ({ ...f, phone: v })); setErr(''); }} /></div>
      <div><label htmlFor="cust-city">City</label><input id="cust-city" className="input" style={{minHeight:48}} autoComplete="address-level2" value={form.city} onChange={set('city')} /></div>
      <div style={{ gridColumn: '1/-1' }}><label htmlFor="cust-address">Address</label><input id="cust-address" className="input" style={{minHeight:48}} autoComplete="street-address" value={form.address} onChange={set('address')} /></div>
    </div>
    <div className="row" style={{ marginTop: 16, flexWrap: 'wrap', gap: 8 }}>
      <button className="btn" style={{minHeight:44}} disabled={busy || !dirty} aria-busy={busy}>{busy ? 'Saving…' : dirty ? 'Save changes' : 'Saved ✓'}</button>
      {dirty && <button type="button" className="btn secondary" style={{minHeight:44}} disabled={busy}
        onClick={() => { setForm(JSON.parse(snap)); setErr(''); }}>Undo edits</button>}
      {canDelete && <button type="button" className="btn danger" style={{minHeight:44}} disabled={busy || dirty} onClick={del}>Delete customer</button>}
    </div>
    {dirty && <p className="muted" role="status" style={{fontSize:13}}>Unsaved edits — save or undo them before blocking, deleting or signing this customer out.</p>}
    {canDelete && <div className="row" style={{ marginTop: 12 }}>
      <button type="button" className="btn secondary small" style={{minHeight:44}} disabled={busy || dirty}
        onClick={async () => { if (await confirmDialog({ title: `Sign ${customer.name} out everywhere?`, description: 'They will need a fresh sign-in code on every device. Their account and orders stay.', confirmLabel: 'Sign out everywhere', cancelLabel: 'Keep signed in' })) act({ revokeSessions: true }, 'Signed out everywhere.'); }}>Sign out everywhere</button>
      {blocked
        ? <button type="button" className="btn secondary small" style={{minHeight:44}} disabled={busy || dirty}
            onClick={() => act({ status: 'active' }, 'Customer unblocked.')}>Unblock customer</button>
        : <button type="button" className="btn danger small" style={{minHeight:44}} disabled={busy || dirty}
            onClick={async () => { if (await confirmDialog({ title: `Block ${customer.name}?`, description: 'They cannot sign in or place new orders with this email, and they are signed out everywhere now.', confirmLabel: 'Block', cancelLabel: 'Cancel', danger: true })) act({ status: 'blocked' }, 'Customer blocked.'); }}>Block customer</button>}
      {blocked && <span className="pill" style={{ background: '#fee2e2', color: '#991b1b' }}>Blocked</span>}
    </div>}
    <p className="muted" style={{ fontSize: 13 }}>Changing the email re-links future checkouts to this profile; past orders keep the email they were placed with.</p>
  </form>;
}
