'use client';
// Abandoned-cart recovery actions in the relevant place (Orders page).
// Reuses the existing /abandoned-cart API + lib (send / sendAll / dismiss);
// the full list stays in Apps. Owner/admin only — the page only renders
// this for them, and the API re-checks.
import { useRef, useState } from 'react';
import {humanError} from '@/lib/human-status';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useConfirm } from './modal-drawer';
import { money } from '@/lib/utils';

export type AbandonedRow = {
  id: string; email: string; total: number; emailedAt: string | null;
  createdAt: string; items: { title: string; quantity: number }[];
};

export default function AbandonedActions({ slug, carts, currency, installed, waiting, recoverable }: {
  slug: string; carts: AbandonedRow[]; currency: string;
  installed: boolean; waiting: number; recoverable: number;
}) {
  const router = useRouter();
  const confirm = useConfirm();
  const [busy, setBusy] = useState('');
  const acting = useRef(false); // lock from first tap: busy was set after the confirm, so a double-tap queued two dialogs and both sent
  // Result sits in the row tapped (or by Send-all), never toast-only far away.
  const [result, setResult] = useState<{key:string;text:string;error?:boolean}|null>(null);
  if (!carts.length) return null;

  async function act(body: Record<string, unknown>, label: string) {
    if (acting.current) return; acting.current = true;
    try { await actInner(body, label); } finally { acting.current = false; }
  }
  async function actInner(body: Record<string, unknown>, label: string) {
    if (body.action === 'sendAll' && !(await confirm({
      title: `Email all ${waiting} waiting customers?`,
      description: 'Each waiting customer gets one recovery email now. Customers already emailed are not emailed again.',
      confirmLabel: 'Send to all', cancelLabel: 'Not yet',
    }))) return;
    if (body.action === 'send' && body.force && !(await confirm({
      title: 'Email this customer again?',
      description: 'They already got a recovery email for this cart. Sending again can feel like spam.',
      confirmLabel: 'Send again', cancelLabel: 'Keep it',
    }))) return;
    if (body.action === 'dismiss' && !(await confirm({
      title: 'Dismiss this cart?', danger: true,
      description: 'It leaves the waiting list and no recovery email will be sent for it.',
      confirmLabel: 'Dismiss', cancelLabel: 'Keep it',
    }))) return;
    setBusy(label); setResult(null);
    try {
      const r = await fetch(`/api/dashboard/${slug}/abandoned-cart`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d?.ok === false) { setResult({key:label,error:true,text:humanError({status:r.status,server:d.error,action:'Recovery email',dataSafe:'Nothing was sent or changed.'})}); return; }
      const m = d.dev ? 'No mail is connected yet — nothing was actually sent. Connect mail in Settings → Integrations first.'
        : body.action === 'sendAll' && typeof d.sent !== 'number' ? 'Sent, but the count could not be confirmed — check the list before sending again.'
        : body.action === 'sendAll' ? `Recovery emails sent: ${d.sent}${d.failed ? `, failed: ${d.failed}` : ''}`
        : body.action === 'dismiss' ? 'Cart dismissed.' : 'Recovery email sent.';
      setResult({key:label,text:m,error:!!d.dev});
      router.refresh();
    } catch { setResult({key:label,error:true,text:'Network error — nothing was sent or changed.'}); }
    finally { setBusy(''); }
  }

  return (
    <div className="card" style={{ marginTop: 18 }}>
      <div className="row between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <h3 style={{ margin: 0 }}>Abandoned checkouts</h3>
        <span className="muted">{waiting} waiting · {money(recoverable, currency)} recoverable</span>
      </div>
      {!installed
        ? <p className="muted" style={{ marginBottom: 0 }}>
            Install the Abandoned Cart Email app in{' '}
            <Link className="btn secondary small" style={{ minHeight: 44 }} href={`/dashboard/${slug}/apps`}>Open Apps</Link>{' '}to send recovery emails.</p>
        : <>
          <p className="muted" style={{ fontSize: 12.5, margin: '10px 0 0' }}>Showing the latest {carts.length} here — the full list is in Apps.</p>
          {result && result.key!=='all' && !carts.some((c)=>result.key===c.id||result.key===`d-${c.id}`) &&
            <p className={result.error?'error':'muted'} role={result.error?'alert':'status'} style={{margin:'10px 0 0',overflowWrap:'anywhere'}}>{result.text}</p>}
          <table style={{ marginTop: 6, tableLayout: 'fixed', width: '100%' }}><tbody>
            {carts.map((c) => (
              <tr key={c.id}>
                <td style={{ overflowWrap: 'anywhere' }}>{c.email}<br /><span className="muted" style={{ fontSize: 12 }}>
                  {c.items.map((i) => `${i.title} × ${i.quantity}`).join(', ') || 'Items not listed'}
                  {' · left '}{new Date(c.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                  {c.emailedAt ? ` · emailed ${new Date(c.emailedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : ' · not emailed yet'}</span></td>
                <td><b>{money(c.total, currency)}</b></td>
                <td><div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <button className="btn secondary small" style={{ minHeight: 44 }} disabled={!!busy}
                    onClick={() => act({ action: 'send', id: c.id, force: !!c.emailedAt }, c.id)}>
                    {busy === c.id ? 'Sending…' : c.emailedAt ? 'Resend recovery' : 'Send recovery'}</button>
                  <button className="btn secondary small" style={{ minHeight: 44 }} disabled={!!busy}
                    onClick={() => act({ action: 'dismiss', id: c.id }, `d-${c.id}`)}>{busy === `d-${c.id}` ? 'Dismissing…' : 'Dismiss'}</button>
                </div>
                {result && (result.key===c.id||result.key===`d-${c.id}`) &&
                  <p className={result.error?'error':'muted'} role={result.error?'alert':'status'} style={{margin:'8px 0 0',overflowWrap:'anywhere'}}>{result.text}</p>}
                </td>
              </tr>
            ))}
          </tbody></table>
          <div className="row" style={{ marginTop: 12, flexWrap: 'wrap', gap: 8 }}>
            {waiting > 0 && <button className="btn small" style={{ minHeight: 44 }} disabled={!!busy}
              onClick={() => act({ action: 'sendAll' }, 'all')}>
              {busy === 'all' ? 'Sending…' : `Send recovery to all ${waiting} waiting`}</button>}
            <Link className="btn secondary small" style={{ minHeight: 44 }} href={`/dashboard/${slug}/apps`}>All abandoned carts</Link>
          </div>
          {result?.key==='all' &&
            <p className={result.error?'error':'muted'} role={result.error?'alert':'status'} style={{margin:'10px 0 0',overflowWrap:'anywhere'}}>{result.text}</p>}
        </>}
    </div>
  );
}
