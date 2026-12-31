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

export default function AbandonedActions({ slug, carts: cartsRaw, currency, installed, waiting, recoverable }: {
  slug: string; carts: AbandonedRow[]; currency: string;
  installed: boolean; waiting: number; recoverable: number;
}) {
  // Corrupt rows (null, object email/items, text total) crashed Orders.
  // dec30-next93: same cart listed twice (double send/dismiss rows),
  // '2.5 waiting', Rs -100 recoverable, 'Kurta x 1.5', Rs -500 as fact.
  const waitingN = Number.isFinite(waiting) ? Math.max(0, Math.trunc(waiting)) : 0;
  const recoverableN = Number.isFinite(recoverable) ? Math.max(0, recoverable) : 0;
  const currencyS = typeof currency === 'string' && currency ? currency : 'PKR';
  const seenCart = new Set<string>();
  const carts: AbandonedRow[] = (Array.isArray(cartsRaw) ? cartsRaw : [])
    .filter((c: any) => c && typeof c === 'object' && typeof c.id === 'string' && !seenCart.has(c.id) && seenCart.add(c.id))
    .map((c: any) => ({ id: c.id, email: typeof c.email === 'string' ? c.email : '',
      total: Number.isFinite(c.total) ? Math.max(0, c.total) : 0,
      emailedAt: typeof c.emailedAt === 'string' && !isNaN(+new Date(c.emailedAt)) ? c.emailedAt : null,
      createdAt: typeof c.createdAt === 'string' && !isNaN(+new Date(c.createdAt)) ? c.createdAt : '',
      items: (Array.isArray(c.items) ? c.items : []).filter((i: any) => i && typeof i === 'object')
        .map((i: any) => ({ title: typeof i.title === 'string' ? i.title : 'Item',
          quantity: Number.isFinite(i.quantity) ? Math.max(1, Math.trunc(i.quantity)) : 1 })) }));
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
      title: `Email all ${waitingN} waiting customers?`,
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
      const r = await fetch(`/api/dashboard/${encodeURIComponent(slug)}/abandoned-cart`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const d = await r.json().catch(() => ({}));
      // ok:"false"/empty-200 read "Recovery email sent."/"Cart dismissed."
      if (!r.ok || d?.ok !== true) { setResult({key:label,error:true,text:humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Recovery email',dataSafe:'Nothing was sent or changed.'})}); return; }
      const sentN = Number.isFinite(d.sent) ? Math.max(0, Math.min(waitingN, Math.trunc(d.sent))) : null;
      const failedN = Number.isFinite(d.failed) ? Math.max(0, Math.trunc(d.failed)) : 0;
      const m = d.dev === true ? 'No mail is connected yet — nothing was actually sent. Connect mail in Settings → Integrations first.'
        : body.action === 'sendAll' && sentN === null ? 'Sent, but the count could not be confirmed — check the list before sending again.'
        : body.action === 'sendAll' ? `Recovery emails sent: ${sentN}${failedN ? `, failed: ${failedN}` : ''}`
        : body.action === 'dismiss' ? 'Cart dismissed.' : 'Recovery email sent.';
      setResult({key:label,text:m,error:d.dev === true});
      router.refresh();
    } catch { setResult({key:label,error:true,text:'Network error — nothing was sent or changed.'}); }
    finally { setBusy(''); }
  }

  return (
    <div className="card" style={{ marginTop: 18 }}>
      <div className="row between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <h3 style={{ margin: 0 }}>Abandoned checkouts</h3>
        <span className="muted">{waitingN} waiting · {money(recoverableN, currencyS)} recoverable</span>
      </div>
      {!installed
        ? <p className="muted" style={{ marginBottom: 0 }}>
            Install the Abandoned Cart Email app in{' '}
            <Link className="btn secondary small" style={{ minHeight: 44 }} href={`/dashboard/${encodeURIComponent(slug)}/apps`}>Open Apps</Link>{' '}to send recovery emails.</p>
        : <>
          <p className="muted" style={{ fontSize: 12.5, margin: '10px 0 0' }}>Showing the latest {carts.length} here — the full list is in Apps.</p>
          {result && result.key!=='all' && !carts.some((c)=>result.key===c.id||result.key===`d-${c.id}`) &&
            <p className={result.error?'error':'muted'} role={result.error?'alert':'status'} style={{margin:'10px 0 0',overflowWrap:'anywhere'}}>{result.text}</p>}
          <table style={{ marginTop: 6, tableLayout: 'fixed', width: '100%' }}><tbody>
            {carts.map((c) => (
              <tr key={c.id}>
                <td style={{ overflowWrap: 'anywhere' }}>{c.email}<br /><span className="muted" style={{ fontSize: 12 }}>
                  {c.items.map((i) => `${i.title} × ${i.quantity}`).join(', ') || 'Items not listed'}
                  {c.createdAt ? ` · left ${new Date(c.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : ''}
                  {c.emailedAt ? ` · emailed ${new Date(c.emailedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : ' · not emailed yet'}</span></td>
                <td><b>{money(c.total, currencyS)}</b></td>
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
            {waitingN > 0 && <button className="btn small" style={{ minHeight: 44 }} disabled={!!busy}
              onClick={() => act({ action: 'sendAll' }, 'all')}>
              {busy === 'all' ? 'Sending…' : `Send recovery to all ${waitingN} waiting`}</button>}
            <Link className="btn secondary small" style={{ minHeight: 44 }} href={`/dashboard/${encodeURIComponent(slug)}/apps`}>All abandoned carts</Link>
          </div>
          {result?.key==='all' &&
            <p className={result.error?'error':'muted'} role={result.error?'alert':'status'} style={{margin:'10px 0 0',overflowWrap:'anywhere'}}>{result.text}</p>}
        </>}
    </div>
  );
}
