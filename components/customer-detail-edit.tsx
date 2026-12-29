'use client';
// Customer detail actions (agent 40): edit contact fields / delete via the
// existing dashboard resource API. PATCH customers is allowed for any store
// role; DELETE customers is owner/admin only server-side, so the button is
// only rendered for those roles (canDelete) and errors are surfaced, not hidden.
import { useRef, useState } from 'react';
import {humanError} from '@/lib/human-status';
import { useRouter } from 'next/navigation';
import { useConfirm } from './modal-drawer';
import { toast } from './toast';
import { PhoneInput } from './country-select';
import { useUnsavedGuard } from './use-unsaved-guard';
import { SaveStatus } from './save-status';

type Customer = { id: string; name: string; email: string; phone: string; address: string; city: string; status?: string };

export function CustomerDetailEdit({ slug, customer, canDelete }: { slug: string; customer: Customer; canDelete: boolean }) {
  const router = useRouter();
  const confirmDialog = useConfirm();
  const initial = { name: customer.name, email: customer.email, phone: customer.phone, address: customer.address, city: customer.city };
  const [form, setForm] = useState(initial);
  const [snap, setSnap] = useState(JSON.stringify(initial));
  const dirty = JSON.stringify(form) !== snap;
  const [err, setErr] = useState<{zone:'form'|'actions';text:string}|null>(null); const [busy, setBusy] = useState(false);
  const [fieldErr, setFieldErr] = useState<{name?:string;email?:string}>({});
  // Sidebar/bottom-nav leave used to discard typed contact edits silently.
  useUnsavedGuard(dirty, 'customer edits');
  const set = (k: keyof Customer) => (e: any) => { setForm(f => ({ ...f, [k]: e.target.value })); setErr(null); };
  const lockRef = useRef(false);

  async function save(e: any) {
    e.preventDefault(); if (lockRef.current || !dirty) return;
    if (!form.name.trim()) { setFieldErr({name:'Name cannot be empty.'}); document.getElementById('cust-name')?.focus(); return; }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) { setFieldErr({email:'That email does not look complete — check it, then save.'}); document.getElementById('cust-email')?.focus(); return; }
    setFieldErr({});
    lockRef.current = true; setBusy(true); setErr(null);
    const data = form; const id = customer.id;
    try {
      const r = await fetch(`/api/dashboard/${slug}/customers/${id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d?.ok !== false) { setSnap(JSON.stringify(data)); router.refresh(); } else setErr({zone:'form',text:humanError({status:r.status,server:d.error,action:'Customer update'})});
    } catch {
      // Network failure: keep typed values so the seller can retry.
      setErr({zone:'form',text:'Could not reach the server. Check your connection and try again.'});
    } finally { setBusy(false); }
  }

  async function del() {
    if (lockRef.current) return; lockRef.current = true;
    const ok = await confirmDialog({ title: `Delete ${customer.name}?`,
      description: 'Their past orders stay, unlinked from this profile. This cannot be undone.',
      confirmLabel: 'Delete customer', cancelLabel: 'Keep customer', danger: true });
    if (!ok) { lockRef.current = false; return; }
    setBusy(true); setErr(null);
    try {
      const r = await fetch(`/api/dashboard/${slug}/customers/${customer.id}`, { method: 'DELETE' });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d?.ok !== false) { toast.success('Customer deleted.'); router.push(`/dashboard/${slug}/customers`); }
      else { setErr({zone:'actions',text:humanError({status:r.status,server:d.error,action:'Customer update'})}); }
    } catch {
      setErr({zone:'actions',text:'Could not reach the server. Check your connection and try again.'});
    } finally { setBusy(false); }
  }

  async function act(body: any, msg: string, preLocked = false) {
    if (!preLocked) { if (lockRef.current) return; lockRef.current = true; }
    setBusy(true); setErr(null);
    try {
      const r = await fetch(`/api/dashboard/${slug}/customers/${customer.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d?.ok !== false) { toast.success(msg); router.refresh(); } else setErr({zone:'actions',text:humanError({status:r.status,server:d.error,action:'Customer update'})});
    } catch { setErr({zone:'actions',text:'Could not reach the server. Check your connection and try again.'}); }
    finally { setBusy(false); lockRef.current = false; }
  }
  const blocked = customer.status === 'blocked';
  return <form onSubmit={save} noValidate>
    <div className="form-grid">
      <div><label htmlFor="cust-name">Name</label><input id="cust-name" className="input" style={{minHeight:48}} autoComplete="name" required value={form.name} aria-invalid={!!fieldErr.name} aria-describedby={fieldErr.name?'cust-name-err':undefined} onChange={e=>{set('name')(e);setFieldErr(f=>({...f,name:undefined}));}} />{fieldErr.name&&<p id="cust-name-err" role="alert" style={{color:'#dc2626',fontSize:13,margin:'6px 0 0'}}>{fieldErr.name}</p>}</div>
      <div><label htmlFor="cust-email">Email</label><input id="cust-email" className="input" style={{minHeight:48}} type="email" autoComplete="email" required value={form.email} aria-invalid={!!fieldErr.email} aria-describedby={fieldErr.email?'cust-email-err':undefined} onChange={e=>{set('email')(e);setFieldErr(f=>({...f,email:undefined}));}} />{fieldErr.email&&<p id="cust-email-err" role="alert" style={{color:'#dc2626',fontSize:13,margin:'6px 0 0'}}>{fieldErr.email}</p>}</div>
      <div><label>Phone</label><PhoneInput value={form.phone} onChange={(v) => { setForm((f: any) => ({ ...f, phone: v })); setErr(null); }} /></div>
      <div><label htmlFor="cust-city">City</label><input id="cust-city" className="input" style={{minHeight:48}} autoComplete="address-level2" value={form.city} onChange={set('city')} /></div>
      <div style={{ gridColumn: '1/-1' }}><label htmlFor="cust-address">Address</label><input id="cust-address" className="input" style={{minHeight:48}} autoComplete="street-address" value={form.address} onChange={set('address')} /></div>
    </div>
    {err?.zone === 'form' && <div className="error" role="alert" style={{marginTop:16}}>{err.text}</div>}
    <div className="row" style={{ marginTop: 16, flexWrap: 'wrap', gap: 8 }}>
      <button className="btn" style={{minHeight:44}} disabled={busy || !dirty} aria-busy={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
      <SaveStatus busy={busy} dirty={dirty} />
      {dirty && <button type="button" className="btn secondary" style={{minHeight:44}} disabled={busy}
        onClick={async () => { if (lockRef.current) return; lockRef.current = true; try { if (await confirmDialog({ title: 'Discard your unsaved customer edits?',
          description: 'What you typed above will be thrown away and the saved details shown again.',
          confirmLabel: 'Discard edits', cancelLabel: 'Keep editing', danger: true })) {
          setForm(JSON.parse(snap)); setErr(null); setFieldErr({}); } } finally { lockRef.current = false; } }}>Undo edits</button>}
      {canDelete && <button type="button" className="btn danger" style={{minHeight:44}} disabled={busy || dirty} onClick={del}>Delete customer</button>}
    </div>
    {dirty && <p className="muted" style={{fontSize:13}}>Save or undo them before blocking, deleting or signing this customer out.</p>}
    {canDelete && <div className="row" style={{ marginTop: 12 }}>
      <button type="button" className="btn secondary small" style={{minHeight:44}} disabled={busy || dirty}
        onClick={async () => { if (lockRef.current) return; lockRef.current = true; if (await confirmDialog({ title: `Sign ${customer.name} out everywhere?`, description: 'They will need a fresh sign-in code on every device. Their account and orders stay.', confirmLabel: 'Sign out everywhere', cancelLabel: 'Keep signed in' })) act({ revokeSessions: true }, 'Signed out everywhere.', true); else lockRef.current = false; }}>Sign out everywhere</button>
      {blocked
        ? <button type="button" className="btn secondary small" style={{minHeight:44}} disabled={busy || dirty}
            onClick={() => act({ status: 'active' }, 'Customer unblocked.')}>Unblock customer</button>
        : <button type="button" className="btn danger small" style={{minHeight:44}} disabled={busy || dirty}
            onClick={async () => { if (lockRef.current) return; lockRef.current = true; if (await confirmDialog({ title: `Block ${customer.name}?`, description: 'They cannot sign in or place new orders with this email, and they are signed out everywhere now.', confirmLabel: 'Block', cancelLabel: 'Cancel', danger: true })) act({ status: 'blocked' }, 'Customer blocked.', true); else lockRef.current = false; }}>Block customer</button>}
      {blocked && <span className="pill" style={{ background: '#fee2e2', color: '#991b1b' }}>Blocked</span>}
    </div>}
    {err?.zone === 'actions' && <div className="error" role="alert" style={{marginTop:12}}>{err.text}</div>}
    <p className="muted" style={{ fontSize: 13 }}>Changing the email re-links future checkouts to this profile; past orders keep the email they were placed with.</p>
  </form>;
}
