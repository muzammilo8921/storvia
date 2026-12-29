'use client';
import {useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {SaveStatus} from './save-status';
import {useConfirm} from './modal-drawer';
import {useUnsavedGuard} from './use-unsaved-guard';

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
  if (!r.ok) throw new Error(humanError({status: r.status, server: d.error,
    action: 'Owner settings save', permissionFrom: 'an owner account',
    dataSafe: 'Your previously saved owner settings are unchanged.'}));
  return d;
}

// One inline result by the buttons that were tapped — these sections
// used to say the same thing in a toast AND a line, or toast-only.
const Res = ({res}: {res: {msg: string; err: string} | null}) => !res ? null : <>
  {res.msg && <p role="status" style={{color: '#15803d', fontWeight: 650, fontSize: 13.5}}>{res.msg}</p>}
  {res.err && <p role="alert" style={{color: '#b91c1c', fontWeight: 650, fontSize: 13.5}}>{res.err}</p>}</>;

export function OwnerPaymentsSection({initial}: {initial: any[]}) {
  const router = useRouter(); const confirm = useConfirm();
  const [providers, setProviders] = useState<any[]>(initial || []);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [pw, setPw] = useState(''); const [busy, setBusy] = useState('');
  const [res, setRes] = useState<{msg: string; err: string} | null>(null);
  useUnsavedGuard(!!pw || Object.values(vals).some(v => v !== ''), 'payment keys');
  const lockRef = useRef(false); const pwRef = useRef(''); pwRef.current = pw;
  const valsRef = useRef(vals); valsRef.current = vals;
  async function act(body: any, key: string) {
    if (lockRef.current) return; lockRef.current = true;
    const sentPw = pwRef.current, sentVals = {...valsRef.current};
    setBusy(key); setRes(null);
    try {
      const d = await post('/api/owner/billing', body);
      setRes({msg: d.message || 'Saved.', err: ''});
      // Only clear what was sent — keys/password typed during the
      // save are newer work, not part of it.
      if (pwRef.current === sentPw) setPw('');
      setVals(v => Object.fromEntries(Object.entries(v).filter(([k, val]) => sentVals[k] !== val)));
      const fresh = await fetch('/api/owner/settings').then(r => r.json()).catch(() => null);
      if (fresh?.providers) setProviders(fresh.providers.filter((x: any) => x.id === 'stripe'));
      router.refresh();
    } catch (e: any) { setRes({msg: '', err: e.message}); }
    lockRef.current = false; setBusy('');
  }
  return (
    <section className="card" style={{marginTop: 18}}>
      <Res res={res}/>
      {providers.filter((p: any) => p.id === 'stripe').length === 0 &&
        <p className="muted" style={{margin: 0}}>Stripe is not set yet. Paste its keys here.</p>}
      <div className="owner-payments-grid">
        {providers.filter((p:any)=>p.id==='stripe').map((p: any) => (
          <div key={p.id} className="owner-payment-card" style={{border: '1px solid rgba(190,242,100,.8)', borderRadius: 16, padding: 16,
            background: 'rgba(255,255,255,.65)'}}>
            <div style={{...row, justifyContent: 'space-between'}}>
              <b>{p.label}</b>
              <span style={chip(!!p.connected)}>{p.connected ? 'Keys saved · Not tested' : 'Not set'}</span>
            </div>
            {p.connected && <p className="muted" style={{fontSize: 12, margin: '6px 0'}}>
              {p.source === 'saved' ? 'Saved here' : 'From server settings'}{p.mode === 'test' ? ' · test mode' : ''}
              {' '}— press Test next. Taking money is only proven once a test passes.</p>}
            <p className="muted" style={{fontSize: 12, wordBreak: 'break-all', margin: '6px 0'}}>
              Payment updates address: {typeof window !== 'undefined' ? window.location.origin : ''}/api/webhooks/billing/stripe</p>
            <div style={{display: 'grid', gap: 8, marginTop: 10}}>
              {p.fields.map((label: string, i: number) => {
                const key = p.id + ':' + i; const fk = (p.fieldKeys || [])[i];
                if (fk === 'mode') return (
                  <select key={key} className="input" aria-label={`${p.label} mode`}
                    value={vals[key] || p.mode || 'live'}
                    onChange={e => { setRes(null); setVals(v => ({...v, [key]: e.target.value})); }}>
                    <option value="live">Live</option><option value="test">Test</option>
                  </select>);
                return (
                  <input key={key} className="input" type="password" autoComplete="off"
                    placeholder={p.connected ? `${label} (saved — paste to change)` : label}
                    aria-label={`${p.label} ${label}`}
                    value={vals[key] || ''}
                    onChange={e => { setRes(null); setVals(v => ({...v, [key]: e.target.value})); }} />);
              })}
            </div>
            <div style={{...row, marginTop: 12}}>
              <input className="input" style={{flex: '1 1 220px'}} type="password"
                autoComplete="current-password" placeholder="Your password (to save)"
                aria-label="Your password" value={pw} onChange={e => setPw(e.target.value)} />
              <button type="button" className="btn small" style={{minHeight:48}}
                disabled={!!busy || !pw || (p.connected && !Object.entries(vals).some(([k,v])=>k.startsWith(p.id+':')&&v!==''&&v!==(p.mode||'live')))} onClick={() => {
                const values: Record<string, string> = {};
                (p.fieldKeys || []).forEach((k: string, i: number) => {
                  values[k] = vals[p.id + ':' + i] ??
                    (k === 'mode' ? (p.mode || 'live') : '');
                });
                act({action: 'connect', provider: p.id, values, password: pw}, p.id);
              }}>{p.connected ? 'Update' : 'Connect'}</button>
              {p.connected && <button type="button" className="btn small secondary" style={{minHeight:48}}
                disabled={!!busy || !pw || Object.entries(vals).some(([k,v])=>k.startsWith(p.id+':')&&v!==''&&v!==(p.mode||'live'))}
                onClick={() => act({action: 'test', provider: p.id, password: pw}, p.id)}>Test</button>}
              {p.connected && p.source === 'saved' &&
                <button type="button" className="btn small secondary" style={{minHeight:48}} disabled={!!busy || !pw}
                  onClick={async () => { if (lockRef.current) return; lockRef.current = true;
                    try { if (await confirm({title:'Disconnect Stripe?',danger:true,
                    description:'Card payment for plans stops until keys are saved again.',
                    confirmLabel:'Disconnect',cancelLabel:'Keep connected'})) {
                    lockRef.current = false;
                    await act({action: 'disconnect', provider: p.id, password: pw}, p.id); } }
                    finally { lockRef.current = false; } }}>Disconnect</button>}
              {!pw && <span className="muted" style={{fontSize:13}}>Type your password first.</span>}
              {p.connected && Object.entries(vals).some(([k,v])=>k.startsWith(p.id+':')&&v!==''&&v!==(p.mode||'live')) &&
                <span className="muted" style={{fontSize:13}}>Unsaved key changes — Test uses the saved keys, so save first.</span>}
              <SaveStatus busy={!!busy} savedLabel={p.connected?'Keys saved':'Not set yet'}
                dirty={Object.entries(vals).some(([k,v])=>k.startsWith(p.id+':')&&v!==''&&v!==(p.mode||'live'))}/>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function OwnerMailSection({initial}: {initial: any}) {
  const router = useRouter(); const confirm = useConfirm();
  const [mail, setMail] = useState<any>(initial);
  const [provider, setProvider] = useState(initial?.provider || 'smtp');
  const [host, setHost] = useState(initial?.host || 'smtp.gmail.com');
  const [port, setPort] = useState(String(initial?.port || 587));
  const [user, setUser] = useState(initial?.user || '');
  const [fromEmail, setFromEmail] = useState(initial?.fromEmail || '');
  const [fromName, setFromName] = useState(initial?.fromName || 'Storvia');
  const [secret, setSecret] = useState(''); const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  const mailSnap = () => JSON.stringify({provider,host,port,user,fromEmail,fromName});
  const [savedSnap, setSavedSnap] = useState(mailSnap);
  const mailDirty = !!secret || mailSnap() !== savedSnap;
  useUnsavedGuard(mailDirty || !!pw, 'email settings');
  const emailBad = provider === 'smtp'
    ? (!!user && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(user.trim()))
    : (!!fromEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(fromEmail.trim()));
  const lockRef = useRef(false);
  const secretRef = useRef(''); secretRef.current = secret;
  const pwRef = useRef(''); pwRef.current = pw;
  const formRef = useRef(''); formRef.current = mailSnap();
  async function run(body: any) {
    if (lockRef.current) return; lockRef.current = true;
    const sentSecret = secretRef.current, sentPw = pwRef.current, sentForm = formRef.current;
    setBusy(true); setMsg('');
    try {
      const d = await post('/api/owner/settings', body);
      if (d.mail) setMail(d.mail);
      if (body.action === 'mail.save') setSavedSnap(sentForm);
      if (body.action === 'mail.clear' && formRef.current === sentForm) {
        // Removed settings must not stay filled in as a ghost form
        // that looks saved and cannot be re-saved (not dirty).
        setProvider('smtp'); setHost('smtp.gmail.com'); setPort('587');
        setUser(''); setFromEmail(''); setFromName('Storvia');
        setSavedSnap(JSON.stringify({provider:'smtp',host:'smtp.gmail.com',port:'587',user:'',fromEmail:'',fromName:'Storvia'}));
      }
      if (secretRef.current === sentSecret) setSecret('');
      if (pwRef.current === sentPw) setPw('');
      setMsg(d.message || 'Saved.'); router.refresh();
      return d;
    } catch (e: any) { setMsg(e.message); }
    finally { lockRef.current = false; setBusy(false); }
  }
  return (
    <section className="card" style={{marginTop: 18}}>
      <div style={{...row, justifyContent: 'space-between'}}>
        <b>{mail?.user || mail?.fromEmail || 'No email set yet'}</b>
        <span style={chip(!!mail?.configured)}>
          {mail?.configured ? `Set · Not tested${mail.source === 'saved' ? ' · saved here' : ' · server settings'}` : 'Not set up'}
        </span>
      </div>

      <div style={grid2}>
        <label>Send with
          <select className="input" value={provider} onChange={e => { setMsg(''); setProvider(e.target.value); }}>
            <option value="smtp">Gmail / SMTP</option>
            <option value="brevo">Brevo (free)</option>
            <option value="resend">Resend</option>
          </select></label>
        <label>Sender name
          <input className="input" value={fromName} onChange={e => { setMsg(''); setFromName(e.target.value); }} /></label>
        {provider === 'smtp' ? <>
          <label>Email
            <input className="input" id="own-mail-email" type="email" autoComplete="off" placeholder="you@gmail.com"
              aria-invalid={emailBad || undefined} aria-describedby={emailBad ? 'own-mail-email-err' : undefined}
              value={user} onChange={e => { setMsg(''); setUser(e.target.value); }} />
            {emailBad && <span id="own-mail-email-err" role="alert" style={{color: '#b91c1c', fontWeight: 650, fontSize: 13}}>That email looks incomplete — check it before saving.</span>}</label>
          <label>App password
            <input className="input" type="password" autoComplete="off"
              placeholder={mail?.source === 'saved' ? 'Saved — paste to change' : '16-character app password'}
              value={secret} onChange={e => { setMsg(''); setSecret(e.target.value); }} /></label>
          <label>SMTP host
            <input className="input" value={host} onChange={e => { setMsg(''); setHost(e.target.value); }} /></label>
          <label>Port
            <select className="input" value={port} onChange={e => { setMsg(''); setPort(e.target.value); }}>
              <option value="587">587</option><option value="465">465</option><option value="2525">2525</option>
            </select></label>
        </> : <>
          <label>Verified sender email
            <input className="input" id="own-mail-email" type="email" autoComplete="off" placeholder="you@gmail.com"
              aria-invalid={emailBad || undefined} aria-describedby={emailBad ? 'own-mail-email-err' : undefined}
              value={fromEmail} onChange={e => { setMsg(''); setFromEmail(e.target.value); }} />
            {emailBad && <span id="own-mail-email-err" role="alert" style={{color: '#b91c1c', fontWeight: 650, fontSize: 13}}>That email looks incomplete — check it before saving.</span>}</label>
          <label>API key
            <input className="input" type="password" autoComplete="off"
              placeholder={mail?.source === 'saved' ? 'Saved — paste to change' : 'Paste API key'}
              value={secret} onChange={e => { setMsg(''); setSecret(e.target.value); }} /></label>
        </>}
      </div>
      {provider === 'smtp' && host.includes('gmail') &&
        <p className="muted" style={{fontSize: 13}}>Gmail: Google Account → Security → App passwords. Use the 16-character app password, never the normal password.</p>}
      <div style={{...row, marginTop: 12}}>
        <input className="input" style={{maxWidth: 280}} type="password" autoComplete="current-password"
          placeholder="Your password (to save)" aria-label="Your password"
          value={pw} onChange={e => setPw(e.target.value)} />
        <button type="button" className="btn small" style={{minHeight:48}} disabled={busy || !pw || !mailDirty || emailBad} onClick={() => run({
          action: 'mail.save', password: pw,
          mail: provider === 'smtp'
            ? {provider, host, port: Number(port), user, pass: secret, fromName}
            : {provider, fromEmail, apiKey: secret, fromName},
        })}>Save email</button>
        <button type="button" className="btn small secondary" style={{minHeight:48}} disabled={busy || !pw || mailDirty} onClick={async () => {
          if (lockRef.current) return; lockRef.current = true;
          setBusy(true); setMsg('');
          try {
            const d = await post('/api/owner/settings', {action: 'testEmail', password: pw});
            setMsg('Test email sent — check your inbox and spam folder.');
          } catch (e: any) { setMsg(e.message); }
          lockRef.current = false; setBusy(false);
        }}>Send test email</button>
        {mail?.source === 'saved' &&
          <button type="button" className="btn small secondary" style={{minHeight:48}} disabled={busy || !pw}
            onClick={async () => { if (lockRef.current) return; lockRef.current = true;
              try { if (await confirm({title:'Remove saved email settings?',danger:true,
              description:'Login codes and store email stop sending until email is set up again.',
              confirmLabel:'Remove',cancelLabel:'Keep them'})) {
              lockRef.current = false;
              await run({action: 'mail.clear', password: pw}); } }
              finally { lockRef.current = false; } }}>Remove saved</button>}
        {!pw && <span className="muted" style={{fontSize:13}}>Type your password first.</span>}
        {mailDirty && <span className="muted" style={{fontSize:13}}>Unsaved changes — the test uses the saved email, so save first.</span>}
        <SaveStatus busy={busy} dirty={mailDirty}
          savedLabel={mail?.configured?'Email saved':'Not set yet'}/>
      </div>
      {msg && <p role="status" style={{fontSize: 13}}>{msg}</p>}
    </section>
  );
}

export function OwnerOwnersSection({initial, meEmail}: {initial: any[]; meEmail: string}) {
  const router = useRouter(); const confirm = useConfirm();
  const [err, setErr] = useState('');
  const [owners, setOwners] = useState<any[]>(initial || []);
  const [email, setEmail] = useState(''); const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{msg: string; err: string} | null>(null);
  useUnsavedGuard(!!email || !!pw, 'owner changes');
  const lockRef = useRef(false);
  const emailRef = useRef(''); emailRef.current = email;
  const pwRef = useRef(''); pwRef.current = pw;
  async function run(body: any) {
    if (lockRef.current) return; lockRef.current = true;
    const sentEmail = emailRef.current, sentPw = pwRef.current;
    setBusy(true); setRes(null);
    try {
      const d = await post('/api/owner/settings', body);
      if (d.owners) setOwners(d.owners);
      // Typed-next email/password survive; only the sent ones clear.
      if (emailRef.current === sentEmail) setEmail('');
      if (pwRef.current === sentPw) setPw('');
      setRes({msg: d.message || 'Saved.', err: ''}); router.refresh();
    } catch (e: any) { setRes({msg: '', err: e.message}); }
    lockRef.current = false; setBusy(false);
  }
  return (
    <section className="card" style={{marginTop: 18}}>
      <p className="muted" style={{marginTop: 0}}>Add by email — they sign up and verify their email first, then add them here.</p>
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
              <button type="button" className="btn small secondary" style={{minHeight:48}} disabled={busy || !pw}
                onClick={async () => { if (lockRef.current) return; lockRef.current = true;
                  try { if (await confirm({title:`Remove owner ${o.email}?`,danger:true,
                  description:'They lose owner access straight away. Their normal account stays.',
                  confirmLabel:'Remove owner',cancelLabel:'Keep owner'})) {
                  lockRef.current = false;
                  await run({action: 'owner.remove', id: o.id, password: pw}); } }
                  finally { lockRef.current = false; } }}>Remove</button>}
          </div>
        ))}
      </div>
      <Res res={res}/>
      <div style={{...row, marginTop: 14, alignItems: 'flex-start'}}>
        <span style={{flex: '2 1 220px', display: 'grid', gap: 4}}>
        <input className="input" id="own-owner-email" type="email" placeholder="Owner email"
          aria-label="Owner email" aria-invalid={!!err || undefined}
          aria-describedby={err ? 'own-owner-email-err' : undefined}
          value={email} onChange={e => { setEmail(e.target.value); setErr(''); setRes(null); }} />
        {err && <span id="own-owner-email-err" role="alert" style={{color: '#b91c1c', fontWeight: 650, fontSize: 13}}>{err}</span>}</span>
        <input className="input" style={{flex: '1 1 200px'}} type="password" autoComplete="current-password"
          placeholder="Your password (to save)" aria-label="Your password"
          value={pw} onChange={e => setPw(e.target.value)} />
        <button type="button" className="btn small" style={{minHeight:48}} disabled={busy || !email.trim() || !pw}
          onClick={() => { if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
              setErr('That email looks incomplete — check it before adding.'); return; }
            setErr(''); run({action: 'owner.add', email: email.trim(), password: pw}); }}>Add owner</button>
        {!pw && <span className="muted" style={{fontSize:13}}>Type your password first — Remove and Add need it.</span>}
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
  useUnsavedGuard(!!code || !!pw1 || !!pw2, 'password change');
  async function sendCode() {
    setBusy(true); setMsg('');
    try {
      await post('/api/auth/forgot-password', {email: meEmail});
      setSent(true); setMsg(`Code sent to ${meEmail} — check inbox and spam.`);
    } catch (e: any) { setMsg(e.message); }
    setBusy(false);
  }
  async function change() {
    if (pw1.length < 8) { setMsg('New password needs at least 8 characters.'); return; }
    if (pw1 !== pw2) { setMsg('The two new passwords do not match.'); return; }
    setBusy(true); setMsg('');
    try {
      await post('/api/auth/reset-password', {email: meEmail, code, password: pw1});
      setMsg('Password changed — log in again.');
      router.push('/owner-login'); router.refresh();
    } catch (e: any) { setMsg(e.message); setBusy(false); }
  }
  return (
    <section className="card" style={{marginTop: 18}}>
      <p style={{marginTop: 0}}><b>{meEmail}</b></p>
      <p className="muted" style={{fontSize: 13, marginTop: 0}}>Changing it signs you out everywhere — you will log in again with the new password.</p>
      {!sent ? (
        <button type="button" className="btn small" style={{minHeight:48}} disabled={busy || !meEmail} onClick={sendCode}>
          {busy ? 'Sending…' : 'Email me a code'}</button>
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
          <button type="button" className="btn small" style={{minHeight:48}} disabled={busy || code.length !== 6 || pw1.length < 8 || pw1 !== pw2}
            onClick={change}>{busy ? 'Saving…' : 'Change password'}</button>
          {!!code && code.length !== 6 && <span className="muted" style={{fontSize:13}}>The code is 6 digits.</span>}
          {pw1 && pw1.length < 8 && <span className="muted" style={{fontSize:13}}>New password needs at least 8 characters.</span>}
          {pw1.length >= 8 && pw2 && pw1 !== pw2 && <span className="muted" style={{fontSize:13}}>The two new passwords do not match yet.</span>}
        </div>
        <button type="button" className="btn small secondary" style={{marginTop: 10, minHeight:48}}
          disabled={busy} onClick={sendCode}>Send code again</button>
      </>)}
      {msg && <p role="status" style={{fontSize: 13}}>{msg}</p>}
    </section>
  );
}

/* Owner integrations: Vercel domains/SSL, Blob image storage, site/domain.
   All from this panel — no code, no env, no redeploy. Secrets write-only. */
export function OwnerIntegrationsSection({initial}: {initial: any}) {
  const router = useRouter(); const confirm = useConfirm();
  const [st, setSt] = useState<any>(initial || {});
  const [vals, setVals] = useState<Record<string, string>>({});
  const [live, setLive] = useState(!!initial?.site?.subdomainsLive);
  const [pw, setPw] = useState(''); const [busy, setBusy] = useState('');
  const [liveSnap, setLiveSnap] = useState(!!initial?.site?.subdomainsLive);
  const [res, setRes] = useState<{msg: string; err: string} | null>(null);
  useUnsavedGuard(!!pw || live !== liveSnap || Object.values(vals).some(v => v !== ''), 'integration settings');
  const v = (k: string, fb = '') => vals[k] ?? fb;
  const set = (k: string, val: string) => { setRes(null); setVals(x => ({...x, [k]: val})); };
  const lockRef = useRef(false);
  const pwRef = useRef(''); pwRef.current = pw;
  const valsRef = useRef(vals); valsRef.current = vals;
  async function act(body: any, key: string) {
    if (lockRef.current) return; lockRef.current = true;
    const sentPw = pwRef.current, sentVals = {...valsRef.current}, sentLive = live;
    setBusy(key); setRes(null);
    try {
      const d = await post('/api/owner/settings', body);
      if (d.integrations) setSt(d.integrations);
      setRes({msg: d.message || 'Saved.', err: ''});
      // Typing in another card during this save must not be wiped.
      if (pwRef.current === sentPw) setPw('');
      setVals(v => Object.fromEntries(Object.entries(v).filter(([k, val]) => sentVals[k] !== val)));
      if (body.action === 'integration.save' && body.group === 'site') setLiveSnap(sentLive);
      router.refresh();
    } catch (e: any) { setRes({msg: '', err: e.message}); }
    lockRef.current = false; setBusy('');
  }
  const card = (title: string, ok: boolean, source: string, children: any, group: string, values: any, dirty = false) => (
    <section className="card" style={{marginTop: 14}}>
      <div style={{...row, justifyContent: 'space-between'}}>
        <b>{title}</b>
        <span style={chip(ok)}>{ok ? 'Set · Not tested' : 'Not set'}{source === 'env' ? ' · server settings' : source === 'saved' ? ' · saved here' : ''}</span>
      </div>
      <div style={{display: 'grid', gap: 8, marginTop: 10}}>{children}</div>
      <div style={{...row, marginTop: 12}}>
        <button type="button" className="btn small" style={{minHeight:48}} disabled={!!busy || !pw || !dirty}
          onClick={() => act({action: 'integration.save', group, values, password: pw}, group + 'save')}>
          {busy === group + 'save' ? 'Saving…' : 'Save'}</button>
        <button type="button" className="btn small ghost" style={{minHeight:48}} disabled={!!busy || !pw || dirty || !ok}
          onClick={() => act({action: 'integration.test', group, password: pw}, group + 'test')}>
          {busy === group + 'test' ? 'Testing…' : 'Test'}</button>
        {source === 'saved' && <button type="button" className="btn small ghost" style={{minHeight:48}} disabled={!!busy || !pw}
          onClick={async () => { if (lockRef.current) return; lockRef.current = true;
            try { if (await confirm({title:`Remove saved ${title} settings?`,danger:true,
            description:'This stops working until the settings are saved again.',
            confirmLabel:'Remove',cancelLabel:'Keep them'})) {
            lockRef.current = false;
            await act({action: 'integration.clear', group, password: pw}, group + 'clear'); } }
            finally { lockRef.current = false; } }}>Remove</button>}
        {dirty && <span className="muted" style={{fontSize:13}}>Unsaved changes — Test uses the saved settings, so save first.</span>}
        {!ok && !dirty && <span className="muted" style={{fontSize:13}}>Nothing saved yet — fill this in and Save, then Test.</span>}
        <SaveStatus busy={busy === group + 'save'} dirty={dirty}
          savedLabel={ok?'Set':'Not set yet'}/>
      </div>
    </section>
  );
  return (<>
    <section className="card" style={{marginTop: 18}}>
      <b>Your password</b>
      <p className="muted" style={{fontSize: 12.5, margin: '6px 0 10px'}}>
        Every integration is set up here — no coding or server settings. Type your password to save.</p>
      <input className="input" type="password" autoComplete="current-password"
        placeholder="Your password (to save)" aria-label="Your password"
        value={pw} onChange={e => setPw(e.target.value)} />
      <Res res={res}/>
    </section>
    {card('Vercel — domains & SSL', !!st.vercel?.configured, st.vercel?.source || 'none', <>
      <input className="input" type="password" autoComplete="off" aria-label="Vercel token"
        placeholder={st.vercel?.hasToken ? 'Vercel token (saved — paste to change)' : 'Vercel token'}
        value={v('vToken')} onChange={e => set('vToken', e.target.value)} />
      <div style={grid2}>
        <input className="input" aria-label="Vercel project ID" placeholder="Project ID"
          value={v('vProject', st.vercel?.projectId || '')} onChange={e => set('vProject', e.target.value)} />
        <input className="input" aria-label="Vercel team ID" placeholder="Team ID (if you have a team)"
          value={v('vTeam', st.vercel?.teamId || '')} onChange={e => set('vTeam', e.target.value)} />
      </div>
      <p className="muted" style={{fontSize: 12.5, margin: 0}}>A seller's custom domain gets its secure certificate automatically once verified.</p>
    </>, 'vercel', {token: v('vToken'), projectId: v('vProject', st.vercel?.projectId || ''), teamId: v('vTeam', st.vercel?.teamId || '')},
      !!(vals.vToken||vals.vProject!==undefined&&vals.vProject!==(st.vercel?.projectId||'')||vals.vTeam!==undefined&&vals.vTeam!==(st.vercel?.teamId||'')))}
    {card('Image storage — Vercel Blob', !!st.blob?.configured, st.blob?.source || 'none', <>
      <input className="input" type="password" autoComplete="off" aria-label="Blob token"
        placeholder={st.blob?.hasToken ? 'Blob token (saved — paste to change)' : 'Blob token (vercel_blob_rw_…)'}
        value={v('bToken')} onChange={e => set('bToken', e.target.value)} />
      <p className="muted" style={{fontSize: 12.5, margin: 0}}>
        {st.blob?.backend === 'blob' ? 'New images go to Blob storage.' : 'Images are saved in the database for now — add a token to use Blob storage.'}</p>
    </>, 'blob', {token: v('bToken')}, !!vals.bToken)}
    {card('Site & domain', !!st.site?.siteUrl, st.site?.source || 'none', <>
      <input className="input" aria-label="Site URL" placeholder="Site URL — https://storvia.example.com"
        value={v('sUrl', st.site?.siteUrl || '')} onChange={e => set('sUrl', e.target.value)} />
      <div style={grid2}>
        <input className="input" aria-label="Platform domain" placeholder="Platform domain — storvia.app"
          value={v('sDomain', st.site?.platformDomain || '')} onChange={e => set('sDomain', e.target.value)} />
        <input className="input" aria-label="CNAME target" placeholder="CNAME target"
          value={v('sCname', st.site?.cnameTarget || '')} onChange={e => set('sCname', e.target.value)} />
      </div>
      <label style={{...row, fontSize: 13.5, minHeight: 44, cursor: 'pointer'}}>
        <input type="checkbox" style={{width:20,height:20}} checked={live} onChange={e => setLive(e.target.checked)} />
        Store subdomains are live (store-name.your-domain)
      </label>
    </>, 'site', {siteUrl: v('sUrl', st.site?.siteUrl || ''), platformDomain: v('sDomain', st.site?.platformDomain || ''),
      cnameTarget: v('sCname', st.site?.cnameTarget || ''), subdomainsLive: live},
      live!==liveSnap||!!(vals.sUrl!==undefined&&vals.sUrl!==(st.site?.siteUrl||'')||vals.sDomain!==undefined&&vals.sDomain!==(st.site?.platformDomain||'')||vals.sCname!==undefined&&vals.sCname!==(st.site?.cnameTarget||'')))}
    <section className="card" style={{marginTop: 14}}>
      <b>Other owner integrations</b>
      <p className="muted" style={{fontSize: 12.5, margin: '6px 0 0'}}>
        Stripe for subscriptions is in the Payments tab and login-code email in the Email tab — both set up in this panel.
        Seller integrations (payment methods, store email, pixels, WhatsApp) live in each seller's own panel.</p>
    </section>
  </>);
}
