'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {toast} from './toast';

/* Owner → Settings sections: Payments, Email/OTP, Owners.
   Secrets are write-only here: fields start blank, are never prefilled,
   and are cleared after every save. */
const chip = (ok: boolean): React.CSSProperties => ({
  display: 'inline-block', padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700,
  background: ok ? 'rgba(34,197,94,.14)' : 'rgba(239,68,68,.14)', color: ok ? '#15803d' : '#b91c1c',
});
const row: React.CSSProperties = {display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center'};
const grid2: React.CSSProperties = {display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 10};

async function post(url: string, body: any) {
  const r = await fetch(url, {method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(body)});
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || d.mailDetail || 'Could not save.');
  return d;
}

export function OwnerPaymentsSection({initial}: {initial: any[]}) {
  const router = useRouter();
  const [providers, setProviders] = useState<any[]>(initial || []);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [pw, setPw] = useState(''); const [busy, setBusy] = useState('');
  async function act(body: any, key: string) {
    setBusy(key);
    try {
      const d = await post('/api/owner/billing', body);
      toast.success(d.message || 'Saved.'); setPw(''); setVals({});
      const fresh = await fetch('/api/owner/settings').then(r => r.json()).catch(() => null);
      if (fresh?.providers) setProviders(fresh.providers);
      router.refresh();
    } catch (e: any) { toast.error(e.message); }
    setBusy('');
  }
  return (
    <section className="card" style={{marginTop: 18}}>
      <h2 style={{marginTop: 0}}>Stripe — subscription billing</h2>
      <p className="muted" style={{marginTop: 0}}>Only Stripe here: users pay their Storvia subscription. Store payment methods are set by each seller in their own panel.</p>
      <div className="owner-payments-grid">
        {providers.filter((p:any)=>p.id==='stripe').map((p: any) => (
          <div key={p.id} className="owner-payment-card" style={{border: '1px solid rgba(190,242,100,.8)', borderRadius: 16, padding: 16,
            background: 'rgba(255,255,255,.65)'}}>
            <div style={{...row, justifyContent: 'space-between'}}>
              <b>{p.label}</b>
              <span style={chip(!!p.connected)}>{p.connected ? 'Connected' : 'Not connected'}</span>
            </div>
            {p.connected && <p className="muted" style={{fontSize: 12, margin: '6px 0'}}>
              {p.source === 'saved' ? 'Saved here' : 'From server env'}{p.mode === 'test' ? ' · test mode' : ''}</p>}
            {p.id !== 'bank_transfer' && (
              <p className="muted" style={{fontSize: 12, wordBreak: 'break-all', margin: '6px 0'}}>
                Webhook: {typeof window !== 'undefined' ? window.location.origin : ''}/api/webhooks/billing/{p.id}</p>)}
            <div style={{display: 'grid', gap: 8, marginTop: 10}}>
              {p.fields.map((label: string, i: number) => {
                const key = p.id + ':' + i; const fk = (p.fieldKeys || [])[i];
                if (fk === 'mode') return (
                  <select key={key} className="input" aria-label={`${p.label} mode`}
                    value={vals[key] || p.mode || 'live'}
                    onChange={e => setVals(v => ({...v, [key]: e.target.value}))}>
                    <option value="live">Live</option><option value="test">Test</option>
                  </select>);
                if (p.id === 'bank_transfer') return (
                  <textarea key={key} className="input" rows={3} aria-label={label}
                    placeholder="Bank, account title, IBAN / account number"
                    value={vals[key] ?? p.instructions ?? ''}
                    onChange={e => setVals(v => ({...v, [key]: e.target.value}))} />);
                return (
                  <input key={key} className="input" type="password" autoComplete="off"
                    placeholder={p.connected ? `${label} (saved — paste to change)` : label}
                    aria-label={`${p.label} ${label}`}
                    value={vals[key] || ''}
                    onChange={e => setVals(v => ({...v, [key]: e.target.value}))} />);
              })}
            </div>
            <div style={{...row, marginTop: 12}}>
              <button type="button" className="btn small" disabled={!!busy} onClick={() => {
                const values: Record<string, string> = {};
                (p.fieldKeys || []).forEach((k: string, i: number) => {
                  values[k] = vals[p.id + ':' + i] ??
                    (k === 'mode' ? (p.mode || 'live') : k === 'instructions' ? (p.instructions || '') : '');
                });
                act({action: 'connect', provider: p.id, values, password: pw}, p.id);
              }}>{p.connected ? 'Update' : 'Connect'}</button>
              {p.connected && <button type="button" className="btn small secondary" disabled={!!busy}
                onClick={() => act({action: 'test', provider: p.id}, p.id)}>Test</button>}
              {p.connected && p.source === 'saved' &&
                <button type="button" className="btn small secondary" disabled={!!busy}
                  onClick={() => act({action: 'disconnect', provider: p.id, password: pw}, p.id)}>Disconnect</button>}
            </div>
          </div>
        ))}
      </div>
      <input className="input" style={{maxWidth: 320, marginTop: 14}} type="password"
        autoComplete="current-password" placeholder="Your password (to save payments)"
        aria-label="Your password" value={pw} onChange={e => setPw(e.target.value)} />
    </section>
  );
}

export function OwnerMailSection({initial}: {initial: any}) {
  const router = useRouter();
  const [mail, setMail] = useState<any>(initial);
  const [provider, setProvider] = useState(initial?.provider || 'smtp');
  const [host, setHost] = useState(initial?.host || 'smtp.gmail.com');
  const [port, setPort] = useState(String(initial?.port || 587));
  const [user, setUser] = useState(initial?.user || '');
  const [fromEmail, setFromEmail] = useState(initial?.fromEmail || '');
  const [fromName, setFromName] = useState(initial?.fromName || 'Storvia');
  const [secret, setSecret] = useState(''); const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  async function run(body: any) {
    setBusy(true); setMsg('');
    try {
      const d = await post('/api/owner/settings', body);
      if (d.mail) setMail(d.mail);
      setSecret(''); setPw('');
      toast.success(d.message || 'Saved.'); router.refresh();
      return d;
    } catch (e: any) { toast.error(e.message); setMsg(e.message); }
    finally { setBusy(false); }
  }
  return (
    <section className="card" style={{marginTop: 18}}>
      <div style={{...row, justifyContent: 'space-between'}}>
        <h2 style={{margin: 0}}>Email / OTP</h2>
        <span style={chip(!!mail?.configured)}>
          {mail?.configured ? `On · ${mail.provider}${mail.source === 'saved' ? ' · saved here' : ' · server env'}` : 'Not set up'}
        </span>
      </div>
      <p className="muted">OTP codes are sent from this email. Change it here anytime — no redeploy.</p>
      <div style={grid2}>
        <label>Send with
          <select className="input" value={provider} onChange={e => setProvider(e.target.value)}>
            <option value="smtp">Gmail / SMTP</option>
            <option value="brevo">Brevo (free)</option>
            <option value="resend">Resend</option>
          </select></label>
        <label>Sender name
          <input className="input" value={fromName} onChange={e => setFromName(e.target.value)} /></label>
        {provider === 'smtp' ? <>
          <label>Email
            <input className="input" type="email" autoComplete="off" placeholder="you@gmail.com"
              value={user} onChange={e => setUser(e.target.value)} /></label>
          <label>App password
            <input className="input" type="password" autoComplete="off"
              placeholder={mail?.source === 'saved' ? 'Saved — paste to change' : '16-character app password'}
              value={secret} onChange={e => setSecret(e.target.value)} /></label>
          <label>SMTP host
            <input className="input" value={host} onChange={e => setHost(e.target.value)} /></label>
          <label>Port
            <select className="input" value={port} onChange={e => setPort(e.target.value)}>
              <option value="587">587</option><option value="465">465</option><option value="2525">2525</option>
            </select></label>
        </> : <>
          <label>Verified sender email
            <input className="input" type="email" autoComplete="off" placeholder="you@gmail.com"
              value={fromEmail} onChange={e => setFromEmail(e.target.value)} /></label>
          <label>API key
            <input className="input" type="password" autoComplete="off"
              placeholder={mail?.source === 'saved' ? 'Saved — paste to change' : 'Paste API key'}
              value={secret} onChange={e => setSecret(e.target.value)} /></label>
        </>}
      </div>
      {provider === 'smtp' && host.includes('gmail') &&
        <p className="muted" style={{fontSize: 13}}>Gmail: Google Account → Security → App passwords. Use the 16-character app password, never the normal password.</p>}
      <div style={{...row, marginTop: 12}}>
        <input className="input" style={{maxWidth: 280}} type="password" autoComplete="current-password"
          placeholder="Your password (to save)" aria-label="Your password"
          value={pw} onChange={e => setPw(e.target.value)} />
        <button type="button" className="btn small" disabled={busy} onClick={() => run({
          action: 'mail.save', password: pw,
          mail: provider === 'smtp'
            ? {provider, host, port: Number(port), user, pass: secret, fromName}
            : {provider, fromEmail, apiKey: secret, fromName},
        })}>Save email</button>
        <button type="button" className="btn small secondary" disabled={busy} onClick={async () => {
          setBusy(true); setMsg('');
          try {
            const d = await post('/api/owner/settings', {action: 'testEmail'});
            setMsg(`Test email sent via ${d.via} to ${d.to} — check inbox/spam.`);
            toast.success('Test email sent');
          } catch (e: any) { setMsg(e.message); toast.error(e.message); }
          setBusy(false);
        }}>Send test email</button>
        {mail?.source === 'saved' &&
          <button type="button" className="btn small secondary" disabled={busy}
            onClick={() => run({action: 'mail.clear', password: pw})}>Remove saved</button>}
      </div>
      {msg && <p role="status" style={{fontSize: 13}}>{msg}</p>}
    </section>
  );
}

export function OwnerOwnersSection({initial, meEmail}: {initial: any[]; meEmail: string}) {
  const router = useRouter();
  const [owners, setOwners] = useState<any[]>(initial || []);
  const [email, setEmail] = useState(''); const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  async function run(body: any) {
    setBusy(true);
    try {
      const d = await post('/api/owner/settings', body);
      if (d.owners) setOwners(d.owners);
      setEmail(''); setPw(''); toast.success(d.message || 'Saved.'); router.refresh();
    } catch (e: any) { toast.error(e.message); }
    setBusy(false);
  }
  return (
    <section className="card" style={{marginTop: 18}}>
      <h2 style={{marginTop: 0}}>Owners</h2>
      <p className="muted" style={{marginTop: 0}}>Owners can open this panel. Add by email — they sign up and verify first.</p>
      <div style={{display: 'grid', gap: 8}}>
        {owners.map((o: any) => (
          <div key={o.id} style={{...row, justifyContent: 'space-between',
            border: '1px solid rgba(190,242,100,.8)', borderRadius: 14, padding: '10px 14px',
            background: 'rgba(255,255,255,.65)'}}>
            <span><b>{o.name || o.email}</b>{o.primary ? ' · primary' : ''}
              {o.email === meEmail ? ' · you' : ''}
              <br /><span className="muted" style={{fontSize: 13}}>{o.email}</span></span>
            {!o.primary && o.email !== meEmail &&
              <button type="button" className="btn small secondary" disabled={busy}
                onClick={() => run({action: 'owner.remove', id: o.id, password: pw})}>Remove</button>}
          </div>
        ))}
      </div>
      <div style={{...row, marginTop: 14}}>
        <input className="input" style={{maxWidth: 300}} type="email" placeholder="Owner email"
          aria-label="Owner email" value={email} onChange={e => setEmail(e.target.value)} />
        <input className="input" style={{maxWidth: 280}} type="password" autoComplete="current-password"
          placeholder="Your password (to save)" aria-label="Your password"
          value={pw} onChange={e => setPw(e.target.value)} />
        <button type="button" className="btn small" disabled={busy || !email}
          onClick={() => run({action: 'owner.add', email, password: pw})}>Add owner</button>
      </div>
    </section>
  );
}
