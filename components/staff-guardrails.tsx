'use client';
// Seller human POV: sharing presets in plain words + one-tap ex-staff revoke.
// Server still enforces owner>admin>staff; suspend/delete revoke API keys +
// webhooks server-side. Invite links expire in 48 hours.
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useConfirm } from '@/components/modal-drawer';
import { staffAccessLabel, staffGuardrailActions, staffRoleLabel, staffRowState } from './staff-actions';

type Row = { id: string; email: string; role: string; status: string; suspendedAt?: string | null; inviteExpiresAt?: string | null };

export function StaffGuardrails({ slug, rows, myRole, myEmail }: { slug: string; rows: Row[]; myRole: string; myEmail?: string }) {
  const router = useRouter();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(''); // one row at a time: a second row's tap overwrote the first result
  const [result, setResult] = useState<{id:string;ok:boolean;text:string}|null>(null);
  const acting = useRef(false); // lock from first tap: busy was set after the confirm, so two rows queued two dialogs and both ran
  // Corrupt rows (null, object email/status) crashed the tab (next64).
  const seenStaff = new Set<string>();
  const risky = (Array.isArray(rows) ? rows : [])
    // Duplicate id ghost row (next84): same person listed twice,
    // second copy suspended/admin with its own Suspend/Remove.
    .filter((r: any) => r && typeof r === 'object' && typeof r.id === 'string' && r.id
      && typeof r.email === 'string' && !seenStaff.has(r.id) && !!seenStaff.add(r.id))
    .map((r: any) => ({ ...r, role: typeof r.role === 'string' ? r.role : '',
      status: typeof r.status === 'string' ? r.status : '',
      inviteExpiresAt: typeof r.inviteExpiresAt === 'string' ? r.inviteExpiresAt : null,
      suspendedAt: r.suspendedAt ?? null })); // suspended ex-staff must stay removable here too
  // dec31-next142: gate each button by its API predicate (own row,
  // admin-on-admin/corrupt, owner status-PATCH on corrupt role all
  // 403'd behind a live-looking button). Display-only.
  const guardActions = staffGuardrailActions(risky, myRole, myEmail);
  // dec31-next144: corrupt role/status named as unknown, never the
  // stored word ("Owner"/"Admin"/"Superuser") auth grants nothing for.
  const roleLabel = (r: Row) => staffRoleLabel(r.role);
  const expired = (r: Row) => staffRowState(r) === 'expired';
  async function call(r: Row, method: string, body?: any) {
    const id = r.id;
    const res = await fetch(`/api/dashboard/${slug}/staff/${id}`, {
      method, headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined });
    const d = await res.json().catch(() => ({}));
    // Empty-200/ok:'false' claimed suspended/removed/invite sent (next64).
    // Echo naming another person/status claimed this one suspended
    // (next75); DELETE has no echo field beyond ok (residual).
    const echoOk = method === 'DELETE'
      || (d?.data?.id === id && d?.data?.email === r.email
        && d?.data?.status === body?.status);
    if (!res.ok || d?.ok !== true || !echoOk) throw new Error(res.ok ? 'unconfirmed'
      : (typeof d?.error==='string'&&d.error) || (typeof d?.message==='string'&&d.message) || 'Failed');
  }
  async function suspend(r: Row) {
    if (acting.current) return; acting.current = true;
    try { await suspendInner(r); } finally { acting.current = false; }
  }
  async function suspendInner(r: Row) {
    if (!(await confirm({ title: `Suspend ${r.email} now?`,
      description: 'They lose dashboard access immediately, and their API keys and order updates stop. You can unsuspend later (they must sign in again).',
      confirmLabel: 'Suspend now', danger: true }))) return;
    setBusy(r.id); setResult(null);
    try { await call(r, 'PATCH', { status: 'suspended' }); setResult({id:r.id,ok:true,text:`${r.email} suspended — access revoked.`}); router.refresh(); }
    catch (e:any) { setResult({id:r.id,ok:false,text:e?.message==='unconfirmed'?'Suspend could not be confirmed — check the list before trying again.':'Could not suspend — nothing changed. Try again.'}); } finally { setBusy(''); }
  }
  async function unsuspend(r: Row) {
    if (acting.current) return; acting.current = true;
    try { await unsuspendInner(r); } finally { acting.current = false; }
  }
  async function unsuspendInner(r: Row) {
    if (!(await confirm({ title: `Unsuspend ${r.email}?`,
      description: 'They get dashboard access back straight away and must sign in again. Their old API keys and order updates do not come back.',
      confirmLabel: 'Unsuspend', danger: false }))) return;
    setBusy(r.id); setResult(null);
    try { await call(r, 'PATCH', { status: 'active' }); setResult({id:r.id,ok:true,text:`${r.email} unsuspended — they can sign in again.`}); router.refresh(); }
    catch (e:any) { setResult({id:r.id,ok:false,text:e?.message==='unconfirmed'?'Unsuspend could not be confirmed — check the list before trying again.':'Could not unsuspend — nothing changed. Try again.'}); } finally { setBusy(''); }
  }
  async function resend(r: Row) {
    if (acting.current) return; acting.current = true;
    try { await resendInner(r); } finally { acting.current = false; }
  }
  async function resendInner(r: Row) {
    // dec31-next148: this PATCH only resets status/expiry — it sends
    // no mail (staff_invite mail lives in the POST invite only), so
    // claiming a fresh invite went out was false. Renew honestly;
    // a real resend mail needs an API change.
    if (!(await confirm({ title: `Renew the invite for ${r.email}?`,
      description: 'This resets the 48-hour expiry. No email is sent by this button — tell them to sign in with this email.',
      confirmLabel: 'Renew invite', danger: false }))) return;
    setBusy(r.id); setResult(null);
    try { await call(r, 'PATCH', { status: 'invited' }); setResult({id:r.id,ok:true,text:`Invite renewed for ${r.email} — expires in 48 hours. No email was sent; tell them to sign in with this email.`}); router.refresh(); }
    catch (e:any) { setResult({id:r.id,ok:false,text:e?.message==='unconfirmed'?'Invite renewal could not be confirmed — check the list before trying again.':'Could not renew the invite — nothing changed. Try again.'}); } finally { setBusy(''); }
  }
  async function revoke(r: Row) {
    if (acting.current) return; acting.current = true;
    try { await revokeInner(r); } finally { acting.current = false; }
  }
  async function revokeInner(r: Row) {
    if (!(await confirm({ title: `Remove ${r.email} forever?`,
      description: staffRowState(r) === 'invited'
        ? 'This cancels their pending invite (invites expire in 48 hours anyway).'
        : 'Account access, API keys and order updates stop at once. This cannot be undone — re-invite if they return.',
      confirmLabel: 'Remove forever', danger: true }))) return;
    setBusy(r.id); setResult(null);
    try { await call(r, 'DELETE'); setResult({id:r.id,ok:true,text:`${r.email} removed.`}); router.refresh(); }
    catch (e:any) { setResult({id:r.id,ok:false,text:e?.message==='unconfirmed'?'Remove could not be confirmed — check the list before trying again.':'Could not remove — nothing changed. Try again.'}); } finally { setBusy(''); }
  }
  return <div className="card" style={{ marginBottom: 16 }}>
    <b>Who can do what</b>
    <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginTop: 10, overflowX: 'visible' }}>
      <span className="pill">👑 Owner — everything, billing, staff</span>
      <span className="pill">🛠 Admin — products, prices, discounts, orders, staff (not owner)</span>
      <span className="pill">📦 Staff — orders + draft products only, no prices/codes</span>
    </div>
    <p className="muted" style={{ fontSize: 13 }}>Invite expires in <b>48 hours</b>. Give the lowest role that works.
      {myRole !== 'owner' && ' Only the owner can add or remove admins.'}</p>
    {risky.length > 0 && <div style={{ display: 'grid', gap: 8 }}>
      {risky.map((r, ix) => { const a = guardActions[ix]; return <div key={r.id} className="row between" style={{ flexWrap: 'wrap', gap: 8, overflowX: 'visible' }}>
        <span style={{overflowWrap:'anywhere'}}><b>{r.email}</b> <span className="muted">· {roleLabel(r)} · {staffAccessLabel(r)}
            {staffRowState(r) === 'invited' && r.inviteExpiresAt && !isNaN(+new Date(r.inviteExpiresAt))
              ? ` · expires ${new Date(r.inviteExpiresAt).toLocaleDateString('en-GB',{day:'numeric',month:'short'})}, ${new Date(r.inviteExpiresAt).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}` : ''}</span></span>
        <span className="row" style={{ gap: 8 }}>
          {a.canStatus && staffRowState(r) === 'active' && <button type="button" className="btn secondary small" style={{minHeight:44}} disabled={!!busy} onClick={() => suspend(r)}>Suspend now</button>}
          {a.canStatus && staffRowState(r) === 'suspended' && <button type="button" className="btn secondary small" style={{minHeight:44}} disabled={!!busy} onClick={() => unsuspend(r)}>Unsuspend</button>}
          {a.canStatus && (staffRowState(r) === 'invited' || expired(r)) && <button type="button" className="btn secondary small" style={{minHeight:44}} disabled={!!busy} onClick={() => resend(r)}>Renew invite</button>}
          {a.canRemove && <button type="button" className="btn danger small" style={{minHeight:44}} disabled={!!busy} onClick={() => revoke(r)}>
            {expired(r) ? 'Remove expired invite' : staffRowState(r) === 'invited' ? 'Cancel invite' : staffRowState(r) === 'suspended' ? 'Remove (ex-staff)' : 'Remove'}</button>}
          {a.note && <span className="muted crud-note140">{a.note}</span>}
        </span>
        {result&&result.id===r.id&&<span role={result.ok?'status':'alert'}
          style={{flexBasis:'100%',fontSize:13,fontWeight:600,...(result.ok?{}:{color:'#b91c1c'})}}>{result.text}</span>}
      </div>; })}
    </div>}
    {result&&!risky.some((r)=>r.id===result.id)&&<p role={result.ok?'status':'alert'}
      style={{fontSize:13,fontWeight:600,...(result.ok?{}:{color:'#b91c1c'})}}>{result.text}</p>}
  </div>;
}
