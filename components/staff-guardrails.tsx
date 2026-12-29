'use client';
// Seller human POV: sharing presets in plain words + one-tap ex-staff revoke.
// Server still enforces owner>admin>staff; suspend/delete revoke API keys +
// webhooks server-side. Invite links expire in 48 hours.
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useConfirm } from '@/components/modal-drawer';

type Row = { id: string; email: string; role: string; status: string; inviteExpiresAt?: string | null };

export function StaffGuardrails({ slug, rows, myRole }: { slug: string; rows: Row[]; myRole: string }) {
  const router = useRouter();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(''); // one row at a time: a second row's tap overwrote the first result
  const [result, setResult] = useState<{id:string;ok:boolean;text:string}|null>(null);
  const acting = useRef(false); // lock from first tap: busy was set after the confirm, so two rows queued two dialogs and both ran
  const risky = rows; // suspended ex-staff must stay removable here too
  const expired = (r: Row) => r.status === 'expired'
    || (r.status === 'invited' && !!r.inviteExpiresAt && new Date(r.inviteExpiresAt).getTime() < Date.now());
  async function call(id: string, method: string, body?: any) {
    const r = await fetch(`/api/dashboard/${slug}/staff/${id}`, {
      method, headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d?.ok === false) throw new Error((typeof d?.error==='string'&&d.error) || (typeof d?.message==='string'&&d.message) || 'Failed');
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
    try { await call(r.id, 'PATCH', { status: 'suspended' }); setResult({id:r.id,ok:true,text:`${r.email} suspended — access revoked.`}); router.refresh(); }
    catch { setResult({id:r.id,ok:false,text:'Could not suspend — nothing changed. Try again.'}); } finally { setBusy(''); }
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
    try { await call(r.id, 'PATCH', { status: 'active' }); setResult({id:r.id,ok:true,text:`${r.email} unsuspended — they can sign in again.`}); router.refresh(); }
    catch { setResult({id:r.id,ok:false,text:'Could not unsuspend — nothing changed. Try again.'}); } finally { setBusy(''); }
  }
  async function resend(r: Row) {
    if (acting.current) return; acting.current = true;
    try { await resendInner(r); } finally { acting.current = false; }
  }
  async function resendInner(r: Row) {
    if (!(await confirm({ title: `Send ${r.email} a fresh invite?`,
      description: 'A new invite link replaces the old one and expires in 48 hours.',
      confirmLabel: 'Send fresh invite', danger: false }))) return;
    setBusy(r.id); setResult(null);
    try { await call(r.id, 'PATCH', { status: 'invited' }); setResult({id:r.id,ok:true,text:`Fresh invite sent to ${r.email} — expires in 48 hours.`}); router.refresh(); }
    catch { setResult({id:r.id,ok:false,text:'Could not resend the invite — nothing changed. Try again.'}); } finally { setBusy(''); }
  }
  async function revoke(r: Row) {
    if (acting.current) return; acting.current = true;
    try { await revokeInner(r); } finally { acting.current = false; }
  }
  async function revokeInner(r: Row) {
    if (!(await confirm({ title: `Remove ${r.email} forever?`,
      description: r.status === 'invited'
        ? 'This cancels their pending invite (invites expire in 48 hours anyway).'
        : 'Account access, API keys and order updates stop at once. This cannot be undone — re-invite if they return.',
      confirmLabel: 'Remove forever', danger: true }))) return;
    setBusy(r.id); setResult(null);
    try { await call(r.id, 'DELETE'); setResult({id:r.id,ok:true,text:`${r.email} removed.`}); router.refresh(); }
    catch { setResult({id:r.id,ok:false,text:'Could not remove — nothing changed. Try again.'}); } finally { setBusy(''); }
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
      {risky.map((r) => <div key={r.id} className="row between" style={{ flexWrap: 'wrap', gap: 8, overflowX: 'visible' }}>
        <span style={{overflowWrap:'anywhere'}}><b>{r.email}</b> <span className="muted">· {r.role === 'admin' ? 'Admin' : r.role === 'owner' ? 'Owner' : 'Staff'} · {expired(r) ? 'invite expired — no access' : r.status === 'invited' ? 'invite sent — not joined yet' : r.status === 'active' ? 'has access' : r.status === 'suspended' ? 'suspended — no access' : r.status}
            {r.status === 'invited' && !expired(r) && r.inviteExpiresAt
              ? ` · expires ${new Date(r.inviteExpiresAt).toLocaleDateString('en-GB',{day:'numeric',month:'short'})}, ${new Date(r.inviteExpiresAt).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}` : ''}</span></span>
        <span className="row" style={{ gap: 8 }}>
          {r.status === 'active' && <button type="button" className="btn secondary small" style={{minHeight:44}} disabled={!!busy} onClick={() => suspend(r)}>Suspend now</button>}
          {r.status === 'suspended' && <button type="button" className="btn secondary small" style={{minHeight:44}} disabled={!!busy} onClick={() => unsuspend(r)}>Unsuspend</button>}
          {(r.status === 'invited' || expired(r)) && <button type="button" className="btn secondary small" style={{minHeight:44}} disabled={!!busy} onClick={() => resend(r)}>Resend invite</button>}
          <button type="button" className="btn danger small" style={{minHeight:44}} disabled={!!busy} onClick={() => revoke(r)}>
            {expired(r) ? 'Remove expired invite' : r.status === 'invited' ? 'Cancel invite' : r.status === 'suspended' ? 'Remove (ex-staff)' : 'Remove'}</button>
        </span>
        {result&&result.id===r.id&&<span role={result.ok?'status':'alert'}
          style={{flexBasis:'100%',fontSize:13,fontWeight:600,...(result.ok?{}:{color:'#b91c1c'})}}>{result.text}</span>}
      </div>)}
    </div>}
    {result&&!risky.some((r)=>r.id===result.id)&&<p role={result.ok?'status':'alert'}
      style={{fontSize:13,fontWeight:600,...(result.ok?{}:{color:'#b91c1c'})}}>{result.text}</p>}
  </div>;
}
