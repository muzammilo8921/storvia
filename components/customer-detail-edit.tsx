'use client';
// Customer detail actions (agent 40): edit contact fields / delete via the
// existing dashboard resource API. dec31-next121: PATCH customers is
// owner/admin only too (the old comment claimed any role) — staff got a
// full edit form that always 403'd. canManage=false locks the form
// view-only; delete/block/sign-out stay canDelete-gated.
import { useRef, useState } from 'react';
import {humanError} from '@/lib/human-status';
import { useRouter } from 'next/navigation';
import { useConfirm } from './modal-drawer';
import { toast } from './toast';
import { PhoneInput } from './country-select';
import { useUnsavedGuard } from './use-unsaved-guard';
import { SaveStatus } from './save-status';

type Customer = { id: string; name: string; email: string; phone: string; address: string; city: string; status?: string };

export function CustomerDetailEdit({ slug, customer, canDelete, canManage = true }: { slug: string; customer: Customer; canDelete: boolean; canManage?: boolean }) {
  const router = useRouter();
  const confirmDialog = useConfirm();
  const str=(v:any)=>typeof v==='string'?v:'';
  const initial = { name: str(customer?.name), email: str(customer?.email), phone: str(customer?.phone), address: str(customer?.address), city: str(customer?.city) };
  const [form, setForm] = useState(initial);
  const [snap, setSnap] = useState(JSON.stringify(initial));
  const dirty = JSON.stringify(form) !== snap;
  const [err, setErr] = useState<{zone:'form'|'actions';text:string}|null>(null); const [busy, setBusy] = useState(false);
  const [fieldErr, setFieldErr] = useState<{name?:string;email?:string}>({});
  // Sidebar/bottom-nav leave used to discard typed contact edits silently.
  useUnsavedGuard(canManage && dirty, 'customer edits');
  const set = (k: keyof Customer) => (e: any) => { setForm(f => ({ ...f, [k]: e.target.value })); setErr(null); };
  const lockRef = useRef(false);

  async function save(e: any) {
    e.preventDefault(); if (lockRef.current || !dirty) return;
    if (!form.name.trim()) { setFieldErr({name:'Name cannot be empty.'}); document.getElementById('cust-name')?.focus(); return; }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) { setFieldErr({email:'That email does not look complete — check it, then save.'}); document.getElementById('cust-email')?.focus(); return; }
    setFieldErr({});
    lockRef.current = true; setBusy(true); setErr(null);
    const data = {...form,name:form.name.trim(),email:form.email.trim(),city:form.city.trim(),address:form.address.trim()};
    const id = customer.id;
    try {
      const r = await fetch(`/api/dashboard/${encodeURIComponent(slug)}/customers/${encodeURIComponent(id)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
      });
      const d = await r.json().catch(() => ({}));
      // ok:"false"/empty-200 baselined the sent copy as Saved (dirty
      // gone) though nothing was confirmed — require real ok:true.
      // Echo naming another customer did the same (next75): the echo
      // must be this customer with the sent fields (email lowercased
      // server-side).
      const echoOk = d?.data?.id === id
        && d.data.name === data.name
        && d.data.email === data.email.toLowerCase().trim().replace(/\.+$/, '')
        && d.data.phone === data.phone && d.data.address === data.address
        && d.data.city === data.city;
      if (r.ok && d?.ok === true && echoOk) { setSnap(JSON.stringify(data)); setForm(data); router.refresh();
        // Save disables itself once clean; focus fell to body.
        [300,800].forEach(ms=>setTimeout(()=>document.getElementById('cust-save-status')?.focus(),ms)); }
      else setErr({zone:'form',text:r.ok?'Customer update could not be confirmed — your edits are kept; check the details before saving again.':humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Customer update'})});
    } catch {
      // Network failure: keep typed values so the seller can retry.
      setErr({zone:'form',text:'Could not reach the server. Check your connection and try again.'});
    } finally { setBusy(false); lockRef.current = false; }
  }

  async function del() {
    if (lockRef.current) return; lockRef.current = true;
    const ok = await confirmDialog({ title: `Delete ${customer.name}?`,
      description: 'Their past orders stay, unlinked from this profile. This cannot be undone.',
      confirmLabel: 'Delete customer', cancelLabel: 'Keep customer', danger: true });
    if (!ok) { lockRef.current = false; return; }
    setBusy(true); setErr(null);
    try {
      const r = await fetch(`/api/dashboard/${encodeURIComponent(slug)}/customers/${encodeURIComponent(customer.id)}`, { method: 'DELETE' });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d?.ok === true) { toast.success('Customer deleted.'); router.push(`/dashboard/${encodeURIComponent(slug)}/customers`); }
      else { setErr({zone:'actions',text:r.ok?'Delete could not be confirmed — the customer may still be here; refresh before deleting again.':humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Customer update'})}); }
    } catch {
      setErr({zone:'actions',text:'Could not reach the server. Check your connection and try again.'});
    } finally { setBusy(false); lockRef.current = false; }
  }

  async function act(body: any, msg: string, preLocked = false) {
    if (!preLocked) { if (lockRef.current) return; lockRef.current = true; }
    setBusy(true); setErr(null);
    try {
      const r = await fetch(`/api/dashboard/${encodeURIComponent(slug)}/customers/${encodeURIComponent(customer.id)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const d = await r.json().catch(() => ({}));
      // Echo for another customer / still-active claimed blocked
      // (next75).
      const echoOk = d?.data?.id === customer.id
        && (body.status === undefined || d.data.status === body.status);
      if (r.ok && d?.ok === true && echoOk) { toast.success(msg); router.refresh();
        [300,800].forEach(ms=>setTimeout(()=>document.getElementById('cust-actions')?.focus(),ms)); }
      else setErr({zone:'actions',text:r.ok?'That change could not be confirmed — refresh to see the current state before trying again.':humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Customer update'})});
    } catch { setErr({zone:'actions',text:'Could not reach the server. Check your connection and try again.'}); }
    finally { setBusy(false); lockRef.current = false; }
  }
  const blocked = customer.status === 'blocked';
  return <form onSubmit={save} noValidate
    aria-readonly={!canManage || undefined}
    onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing
      &&(e.target as HTMLElement).tagName==='INPUT'){e.preventDefault();
      e.currentTarget.requestSubmit();}}}>
    {!canManage&&<p className="muted" role="status">Customer details are view-only for staff — editing is owner/admin only.</p>}
    <fieldset disabled={!canManage} style={{border:0,padding:0,margin:0,minWidth:0}}>
    <div className="form-grid">
      <div><label htmlFor="cust-name">Name</label><input dir="auto" id="cust-name" className="input" style={{minHeight:48}} autoComplete="off" maxLength={120} required value={form.name} aria-invalid={!!fieldErr.name} aria-describedby={fieldErr.name?'cust-name-err':undefined} onChange={e=>{set('name')(e);setFieldErr(f=>({...f,name:undefined}));}} />{fieldErr.name&&<p id="cust-name-err" role="alert" style={{color:'#dc2626',fontSize:13,margin:'6px 0 0'}}>{fieldErr.name}</p>}</div>
      <div><label htmlFor="cust-email">Email</label><input id="cust-email" className="input" style={{minHeight:48}} type="email" inputMode="email" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={200} required value={form.email} aria-invalid={!!fieldErr.email} aria-describedby={fieldErr.email?'cust-email-err':undefined} onChange={e=>{set('email')(e);setFieldErr(f=>({...f,email:undefined}));}} />{fieldErr.email&&<p id="cust-email-err" role="alert" style={{color:'#dc2626',fontSize:13,margin:'6px 0 0'}}>{fieldErr.email}</p>}</div>
      <div><label htmlFor="cust-phone">Phone</label><PhoneInput id="cust-phone" ariaLabel="Phone" autoComplete="off" value={form.phone} onChange={(v) => { setForm((f: any) => ({ ...f, phone: v })); setErr(null); }} /></div>
      <div><label htmlFor="cust-city">City</label><input dir="auto" id="cust-city" className="input" style={{minHeight:48}} autoComplete="off" maxLength={120} value={form.city} onChange={set('city')} /></div>
      <div style={{ gridColumn: '1/-1' }}><label htmlFor="cust-address">Address</label><input dir="auto" id="cust-address" className="input" style={{minHeight:48}} autoComplete="off" maxLength={500} value={form.address} onChange={set('address')} /></div>
    </div>
    </fieldset>
    {err?.zone === 'form' && <div className="error" role="alert" style={{marginTop:16}}>{err.text}</div>}
    <div className="row" style={{ marginTop: 16, flexWrap: 'wrap', gap: 8 }}>
      {canManage&&<button className="btn" style={{minHeight:44}} disabled={busy || !dirty} aria-busy={busy}>{busy ? 'Saving…' : 'Save changes'}</button>}
      <span id="cust-save-status" tabIndex={-1} style={{outline:'none'}}><SaveStatus busy={busy} dirty={dirty} /></span>
      {dirty && <button type="button" className="btn secondary" style={{minHeight:44}} disabled={busy}
        onClick={async () => { if (lockRef.current) return; lockRef.current = true; try { if (await confirmDialog({ title: 'Discard your unsaved customer edits?',
          description: 'What you typed above will be thrown away and the saved details shown again.',
          confirmLabel: 'Discard edits', cancelLabel: 'Keep editing', danger: true })) {
          setForm(JSON.parse(snap)); setErr(null); setFieldErr({});
          [300,800].forEach(ms=>setTimeout(()=>document.getElementById('cust-name')?.focus(),ms)); } } finally { lockRef.current = false; } }}>Undo edits</button>}
      {canDelete && <button type="button" className="btn danger" style={{minHeight:44}} disabled={busy || dirty} onClick={del}>Delete customer</button>}
    </div>
    {dirty && <p className="muted" style={{fontSize:13}}>Save or undo them before blocking, deleting or signing this customer out.</p>}
    {canDelete && <div id="cust-actions" tabIndex={-1} className="row" style={{ marginTop: 12, outline:'none' }}>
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
    {canManage&&<p className="muted" style={{ fontSize: 13 }}>Changing the email re-links future checkouts to this profile; past orders keep the email they were placed with.</p>}
  </form>;
}
