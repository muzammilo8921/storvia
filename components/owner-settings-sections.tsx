'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {toast} from './toast';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';

/* Owner → Settings sections: Payments, Email/OTP, Owners.
   Secrets are write-only here: fields start blank, are never prefilled,
   and are cleared after every save. */
const chip = (ok: boolean): React.CSSProperties => ({
  display: 'inline-block', padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700,
  background: ok ? 'rgba(34,197,94,.14)' : 'rgba(239,68,68,.14)', color: ok ? '#15803d' : '#b91c1c',
});
const row: React.CSSProperties = {display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center'};
const grid2: React.CSSProperties = {display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(220px,100%),1fr))', gap: 10};

async function post(url: string, body: any) {
  let r: Response;
  try {
    r = await fetch(url, {method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(body)});
  } catch { throw new Error(NETWORK_ERROR('Owner settings save')); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(humanError({status: r.status, server: d.error || d.mailDetail,
    action: 'Owner settings save', permissionFrom: 'an owner account',
    dataSafe: 'Your previously saved owner settings are unchanged.'}));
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
      if (fresh?.providers) setProviders(fresh.providers.filter((x: any) => x.id === 'stripe'));
      router.refresh();
    } catch (e: any) { toast.error(e.message); }
    setBusy('');
  }
  return (
    <section className="card" style={{marginTop: 18}}>
      {providers.filter((p: any) => p.id === 'stripe').length === 0 &&
        <p className="muted" style={{margin: 0}}>Stripe abhi set nahi. Keys yahin paste karein.</p>}
      <div className="owner-payments-grid">
        {providers.filter((p:any)=>p.id==='stripe').map((p: any) => (
          <div key={p.id} className="owner-payment-card" style={{border: '1px solid rgba(190,242,100,.8)', borderRadius: 16, padding: 16,
            background: 'rgba(255,255,255,.65)'}}>
            <div style={{...row, justifyContent: 'space-between'}}>
              <b>{p.label}</b>
              <span style={chip(!!p.connected)}>{p.connected ? 'Keys saved · Not tested' : 'Not set'}</span>
            </div>
            {p.connected && <p className="muted" style={{fontSize: 12, margin: '6px 0'}}>
              {p.source === 'saved' ? 'Saved here' : 'From server env'}{p.mode === 'test' ? ' · test mode' : ''}
              {' '}— next step: press Test (password chahiye). Test kamyab ho tab hi paisa lena proven hai.</p>}
            <p className="muted" style={{fontSize: 12, wordBreak: 'break-all', margin: '6px 0'}}>
              Payment updates address: {typeof window !== 'undefined' ? window.location.origin : ''}/api/webhooks/billing/stripe</p>
            <div style={{display: 'grid', gap: 8, marginTop: 10}}>
              {p.fields.map((label: string, i: number) => {
                const key = p.id + ':' + i; const fk = (p.fieldKeys || [])[i];
                if (fk === 'mode') return (
                  <select key={key} className="input" aria-label={`${p.label} mode`}
                    value={vals[key] || p.mode || 'live'}
                    onChange={e => setVals(v => ({...v, [key]: e.target.value}))}>
                    <option value="live">Live</option><option value="test">Test</option>
                  </select>);
                return (
                  <input key={key} className="input" type="password" autoComplete="off"
                    placeholder={p.connected ? `${label} (saved — paste to change)` : label}
                    aria-label={`${p.label} ${label}`}
                    value={vals[key] || ''}
                    onChange={e => setVals(v => ({...v, [key]: e.target.value}))} />);
              })}
            </div>
            <div style={{...row, marginTop: 12}}>
              <input className="input" style={{flex: '1 1 220px'}} type="password"
                autoComplete="current-password" placeholder="Your password (to save)"
                aria-label="Your password" value={pw} onChange={e => setPw(e.target.value)} />
              <button type="button" className="btn small" disabled={!!busy || !pw} onClick={() => {
                const values: Record<string, string> = {};
                (p.fieldKeys || []).forEach((k: string, i: number) => {
                  values[k] = vals[p.id + ':' + i] ??
                    (k === 'mode' ? (p.mode || 'live') : '');
                });
                act({action: 'connect', provider: p.id, values, password: pw}, p.id);
              }}>{p.connected ? 'Update' : 'Connect'}</button>
              {p.connected && <button type="button" className="btn small secondary" disabled={!!busy || !pw}
                onClick={() => act({action: 'test', provider: p.id, password: pw}, p.id)}>Test</button>}
              {p.connected && p.source === 'saved' &&
                <button type="button" className="btn small secondary" disabled={!!busy || !pw}
                  onClick={() => act({action: 'disconnect', provider: p.id, password: pw}, p.id)}>Disconnect</button>}
            </div>
          </div>
        ))}
      </div>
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
        <b>{mail?.user || mail?.fromEmail || 'Koi email set nahi'}</b>
        <span style={chip(!!mail?.configured)}>
          {mail?.configured ? `On · ${mail.provider}${mail.source === 'saved' ? ' · saved here' : ' · server env'}` : 'Not set up'}
        </span>
      </div>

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
        <button type="button" className="btn small" disabled={busy || !pw} onClick={() => run({
          action: 'mail.save', password: pw,
          mail: provider === 'smtp'
            ? {provider, host, port: Number(port), user, pass: secret, fromName}
            : {provider, fromEmail, apiKey: secret, fromName},
        })}>Save email</button>
        <button type="button" className="btn small secondary" disabled={busy || !pw} onClick={async () => {
          setBusy(true); setMsg('');
          try {
            const d = await post('/api/owner/settings', {action: 'testEmail', password: pw});
            setMsg(`Test email sent via ${d.via} to ${d.to} — check inbox/spam.`);
            toast.success('Test email sent');
          } catch (e: any) { setMsg(e.message); toast.error(e.message); }
          setBusy(false);
        }}>Send test email</button>
        {mail?.source === 'saved' &&
          <button type="button" className="btn small secondary" disabled={busy || !pw}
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
      <p className="muted" style={{marginTop: 0}}>Add by email — pehle wo sign up + email verify karein, phir yahan add karein.</p>
      <div style={{display: 'grid', gap: 8}}>
        {owners.map((o: any) => (
          <div key={o.id} style={{...row, justifyContent: 'space-between',
            border: '1px solid rgba(190,242,100,.8)', borderRadius: 14, padding: '10px 14px',
            background: 'rgba(255,255,255,.65)'}}>
            <span><b>{o.name || o.email}</b>{o.primary ? ' · primary' : ''}
              {o.email === meEmail ? ' · you' : ''}
              <br /><span className="muted" style={{fontSize: 13}}>{o.email}</span>{' '}
              <span style={chip(o.verified && o.status !== 'suspended')}>
                {o.status === 'suspended' ? 'Suspended' : o.verified ? 'Verified' : 'Unverified'}</span></span>
            {!o.primary && o.email !== meEmail &&
              <button type="button" className="btn small secondary" disabled={busy || !pw}
                title={pw ? undefined : 'Pehle neeche apna password likhein'}
                onClick={() => run({action: 'owner.remove', id: o.id, password: pw})}>Remove</button>}
          </div>
        ))}
      </div>
      <div style={{...row, marginTop: 14}}>
        <input className="input" style={{flex: '2 1 220px'}} type="email" placeholder="Owner email"
          aria-label="Owner email" value={email} onChange={e => setEmail(e.target.value)} />
        <input className="input" style={{flex: '1 1 200px'}} type="password" autoComplete="current-password"
          placeholder="Your password (to save)" aria-label="Your password"
          value={pw} onChange={e => setPw(e.target.value)} />
        <button type="button" className="btn small" disabled={busy || !email || !pw}
          onClick={() => run({action: 'owner.add', email, password: pw})}>Add owner</button>
      </div>
    </section>
  );
}

/* My password: OTP code to the owner's own email, then new password.
   Uses the existing forgot/reset endpoints — on success every session
   is revoked server-side, so send the owner back to owner login. */
export function OwnerPasswordSection({meEmail}: {meEmail: string}) {
  const router = useRouter();
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState(''); const [pw1, setPw1] = useState(''); const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  async function sendCode() {
    setBusy(true); setMsg('');
    try {
      await post('/api/auth/forgot-password', {email: meEmail});
      setSent(true); setMsg(`Code ${meEmail} par bhej diya — inbox/spam check karein.`);
      toast.success('Code sent');
    } catch (e: any) { setMsg(e.message); toast.error(e.message); }
    setBusy(false);
  }
  async function change() {
    if (pw1.length < 8) { setMsg('Password kam az kam 8 characters ho.'); return; }
    if (pw1 !== pw2) { setMsg('Dono passwords same nahi hain.'); return; }
    setBusy(true); setMsg('');
    try {
      await post('/api/auth/reset-password', {email: meEmail, code, password: pw1});
      toast.success('Password badal gaya — dobara login karein');
      router.push('/owner-login'); router.refresh();
    } catch (e: any) { setMsg(e.message); toast.error(e.message); setBusy(false); }
  }
  return (
    <section className="card" style={{marginTop: 18}}>
      <p style={{marginTop: 0}}><b>{meEmail}</b></p>
      {!sent ? (
        <button type="button" className="btn small" disabled={busy || !meEmail} onClick={sendCode}>
          {busy ? 'Bhej raha hai…' : 'Email par code bhejein'}</button>
      ) : (<>
        <div style={{...row, width: '100%'}}>
          <input className="input" style={{flex: '1 1 140px'}} inputMode="numeric" autoComplete="one-time-code"
            placeholder="6-digit code" aria-label="6-digit code" value={code}
            onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
          <input className="input" style={{flex: '2 1 200px'}} type="password" autoComplete="new-password"
            placeholder="New password (8+)" aria-label="New password" value={pw1}
            onChange={e => setPw1(e.target.value)} />
          <input className="input" style={{flex: '2 1 200px'}} type="password" autoComplete="new-password"
            placeholder="New password again" aria-label="Confirm new password" value={pw2}
            onChange={e => setPw2(e.target.value)} />
          <button type="button" className="btn small" disabled={busy || code.length !== 6 || !pw1 || !pw2}
            onClick={change}>{busy ? 'Saving…' : 'Password badlein'}</button>
        </div>
        <button type="button" className="btn small secondary" style={{marginTop: 10}}
          disabled={busy} onClick={sendCode}>Code dobara bhejein</button>
      </>)}
      {msg && <p role="status" style={{fontSize: 13}}>{msg}</p>}
    </section>
  );
}

/* Owner integrations: Vercel domains/SSL, Blob image storage, site/domain.
   All from this panel — no code, no env, no redeploy. Secrets write-only. */
export function OwnerIntegrationsSection({initial}: {initial: any}) {
  const router = useRouter();
  const [st, setSt] = useState<any>(initial || {});
  const [vals, setVals] = useState<Record<string, string>>({});
  const [live, setLive] = useState(!!initial?.site?.subdomainsLive);
  const [pw, setPw] = useState(''); const [busy, setBusy] = useState('');
  const v = (k: string, fb = '') => vals[k] ?? fb;
  const set = (k: string, val: string) => setVals(x => ({...x, [k]: val}));
  async function act(body: any, key: string) {
    setBusy(key);
    try {
      const d = await post('/api/owner/settings', body);
      if (d.integrations) setSt(d.integrations);
      toast.success(d.message || 'Saved.'); setPw(''); router.refresh();
    } catch (e: any) { toast.error(e.message); }
    setBusy('');
  }
  const card = (title: string, ok: boolean, source: string, children: any, group: string, values: any) => (
    <section className="card" style={{marginTop: 14}}>
      <div style={{...row, justifyContent: 'space-between'}}>
        <b>{title}</b>
        <span style={chip(ok)}>{ok ? 'Set · Not tested' : 'Not set'}{source === 'env' ? ' · server se' : source === 'saved' ? ' · panel se' : ''}</span>
      </div>
      <div style={{display: 'grid', gap: 8, marginTop: 10}}>{children}</div>
      <div style={{...row, marginTop: 12}}>
        <button type="button" className="btn small" disabled={!!busy || !pw}
          onClick={() => act({action: 'integration.save', group, values, password: pw}, group + 'save')}>
          {busy === group + 'save' ? 'Saving…' : 'Save'}</button>
        <button type="button" className="btn small ghost" disabled={!!busy || !pw}
          onClick={() => act({action: 'integration.test', group, password: pw}, group + 'test')}>
          {busy === group + 'test' ? 'Testing…' : 'Test'}</button>
        {source === 'saved' && <button type="button" className="btn small ghost" disabled={!!busy || !pw}
          onClick={() => act({action: 'integration.clear', group, password: pw}, group + 'clear')}>Remove</button>}
      </div>
    </section>
  );
  return (<>
    <section className="card" style={{marginTop: 18}}>
      <b>Apna password</b>
      <p className="muted" style={{fontSize: 12.5, margin: '6px 0 10px'}}>
        Har integration yahin se lagegi — coding ya server setting nahi chahiye. Save ke liye password likhein.</p>
      <input className="input" type="password" autoComplete="current-password"
        placeholder="Your password (to save)" aria-label="Your password"
        value={pw} onChange={e => setPw(e.target.value)} />
    </section>
    {card('Vercel — domains & SSL', !!st.vercel?.configured, st.vercel?.source || 'none', <>
      <input className="input" type="password" autoComplete="off" aria-label="Vercel token"
        placeholder={st.vercel?.hasToken ? 'Vercel token (saved — paste to change)' : 'Vercel token'}
        value={v('vToken')} onChange={e => set('vToken', e.target.value)} />
      <div style={grid2}>
        <input className="input" aria-label="Vercel project ID" placeholder="Project ID"
          value={v('vProject', st.vercel?.projectId || '')} onChange={e => set('vProject', e.target.value)} />
        <input className="input" aria-label="Vercel team ID" placeholder="Team ID (agar team hai)"
          value={v('vTeam', st.vercel?.teamId || '')} onChange={e => set('vTeam', e.target.value)} />
      </div>
      <p className="muted" style={{fontSize: 12.5, margin: 0}}>Seller ka custom domain verify hote hi SSL khud lag jayega.</p>
    </>, 'vercel', {token: v('vToken'), projectId: v('vProject', st.vercel?.projectId || ''), teamId: v('vTeam', st.vercel?.teamId || '')})}
    {card('Image storage — Vercel Blob', !!st.blob?.configured, st.blob?.source || 'none', <>
      <input className="input" type="password" autoComplete="off" aria-label="Blob token"
        placeholder={st.blob?.hasToken ? 'Blob token (saved — paste to change)' : 'Blob token (vercel_blob_rw_…)'}
        value={v('bToken')} onChange={e => set('bToken', e.target.value)} />
      <p className="muted" style={{fontSize: 12.5, margin: 0}}>
        {st.blob?.backend === 'blob' ? 'Nayi images Blob storage par jati hain.' : 'Abhi images database mein save hoti hain — token lagayein to Blob par jayengi.'}</p>
    </>, 'blob', {token: v('bToken')})}
    {card('Site & domain', !!st.site?.siteUrl, st.site?.source || 'none', <>
      <input className="input" aria-label="Site URL" placeholder="Site URL — https://storvia.example.com"
        value={v('sUrl', st.site?.siteUrl || '')} onChange={e => set('sUrl', e.target.value)} />
      <div style={grid2}>
        <input className="input" aria-label="Platform domain" placeholder="Platform domain — storvia.app"
          value={v('sDomain', st.site?.platformDomain || '')} onChange={e => set('sDomain', e.target.value)} />
        <input className="input" aria-label="CNAME target" placeholder="CNAME target"
          value={v('sCname', st.site?.cnameTarget || '')} onChange={e => set('sCname', e.target.value)} />
      </div>
      <label style={{...row, fontSize: 13.5}}>
        <input type="checkbox" checked={live} onChange={e => setLive(e.target.checked)} />
        Store subdomain live hai (slug.domain)
      </label>
    </>, 'site', {siteUrl: v('sUrl', st.site?.siteUrl || ''), platformDomain: v('sDomain', st.site?.platformDomain || ''),
      cnameTarget: v('sCname', st.site?.cnameTarget || ''), subdomainsLive: live})}
    <section className="card" style={{marginTop: 14}}>
      <b>Baaki owner integrations</b>
      <p className="muted" style={{fontSize: 12.5, margin: '6px 0 0'}}>
        Stripe subscription ke liye Payments tab, OTP email ke liye Email / OTP tab — wo bhi yahin panel se lagte hain.
        Seller ki integrations (payment methods, store email, pixels, WhatsApp, API) unke apne panel mein hain.</p>
    </section>
  </>);
}
