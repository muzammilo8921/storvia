'use client';
// Landing for signed email links: confirm-subscription + unsubscribe.
// Button POSTs the token (never auto-act on GET — mail scanners prefetch).
import { useEffect, useState } from 'react';
import Link from 'next/link';

export function MarketingConsent({ mode, apiUrl, backHref, backLabel }: {
  mode: 'confirm' | 'unsubscribe'; apiUrl: string; backHref: string; backLabel: string;
}) {
  const [token, setToken] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setToken(q.get('t') || '');
  }, []);
  const isConfirm = mode === 'confirm';
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (busy) return;
    setBusy(true); setErr('');
    try {
      const r = await fetch(apiUrl, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) setMsg(isConfirm
        ? (d.already ? 'You are already subscribed.' : 'Subscription confirmed. Welcome!')
        : 'You have been unsubscribed. You will not receive marketing email from this list.');
      else setErr(d.error || 'Something went wrong. Please try again.');
    } catch { setErr('Network error. Please try again.'); }
    setBusy(false);
  }
  return <div className="card" style={{ maxWidth: 520, margin: '40px auto' }}>
    <h1 style={{ marginTop: 0 }}>{isConfirm ? 'Confirm subscription' : 'Unsubscribe'}</h1>
    {msg ? <><div className="success" role="status">{msg}</div>
      <p><Link href={backHref} style={{ fontWeight: 700 }}>{backLabel}</Link></p></>
    : <form onSubmit={submit}>
      <p className="muted">{isConfirm
        ? 'Tap below to confirm you want to receive these emails.'
        : 'Tap below to stop marketing emails from this list. Order emails still arrive.'}</p>
      {err && <div className="error" role="alert">{err}</div>}
      {!token && <div className="error" role="alert">{isConfirm
        ? 'This link is missing its confirmation code. Subscribe again to get a new email.'
        : 'This link is missing its unsubscribe code. Use the unsubscribe link in one of our emails.'}</div>}
      <button className="btn" disabled={busy || !token}
        style={{ marginTop: 16, width: '100%', justifyContent: 'center' }}>
        {busy ? 'Please wait…' : isConfirm ? 'Confirm subscription' : 'Unsubscribe'}
      </button>
    </form>}
  </div>;
}
