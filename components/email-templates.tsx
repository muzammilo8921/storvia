'use client';
import { useEffect, useRef, useState } from 'react';
import CustomSelect from './custom-select';

type T = { key: string; label: string; description: string; subject: string; body: string; enabled: boolean; ctaLabel: string; ctaUrl: string; variables: string[] };

export function EmailTemplatesEditor({ slug }: { slug: string }) {
  const [templates, setTemplates] = useState<T[]>([]);
  const [accent, setAccent] = useState('#4d7c0f');
  const [fromName, setFromName] = useState('');
  const [active, setActive] = useState('');
  const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null);
  const [smtp, setSmtp] = useState<boolean | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const previewSeq = useRef(0);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const api = `/api/dashboard/${slug}/email-templates`;
  const mailApi = `/api/dashboard/${slug}/email-connection`;
  const [mail,setMail]=useState<any>(null); const [presets,setPresets]=useState<any>({});
  const [form,setForm]=useState<any>({provider:'gmail',host:'smtp.gmail.com',port:587,username:'',fromEmail:'',fromName:'',replyTo:'',appPassword:'',alerts:{newSubscriber:true,newOrder:true}});
  useEffect(()=>{(async()=>{try{const r=await fetch(mailApi);const d=await r.json().catch(()=>null);if(r.ok&&d){setPresets(d.presets||{});if(d.connection){setMail(d.connection);setForm((f:any)=>({...f,...d.connection,appPassword:''}));}}}catch{/* mail card stays usable; templates load reports its own error */}})()},[mailApi]);
  const saveMail=async()=>{setBusy(true);try{const r=await fetch(mailApi,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(form)});const d=await r.json().catch(()=>null);if(!r.ok){setMsg(d?.error||'Could not connect mail');return}setMail(d.connection);setForm((f:any)=>({...f,appPassword:''}));setMsg('✅ Store mail verified and connected. Password saved encrypted, never shown.');}catch{setMsg('Network error — mail was not connected.');}finally{setBusy(false);}};
  const testMail=async()=>{setBusy(true);try{const r=await fetch(mailApi,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'test'})});const d=await r.json().catch(()=>null);setMsg(r.ok?`✅ Test email sent to ${d?.to}`:(d?.error||'Test failed'));}catch{setMsg('Network error — test email was not sent.');}finally{setBusy(false);}};

  const cur = templates.find(t => t.key === active);

  useEffect(() => { (async () => {
    try {
      const r = await fetch(api); const d = await r.json().catch(() => null);
      if (!r.ok || !d || !Array.isArray(d.templates)) { setMsg(d?.error || 'Could not load templates.'); return; }
      setTemplates(d.templates); setAccent(d.accent); setFromName(d.fromName || '');
      setSmtp(!!d.smtpConfigured); setActive(d.templates[0]?.key || '');
    } catch { setMsg('Could not load templates. Check your connection.'); }
  })(); }, [api]);

  const patch = (p: Partial<T>) => setTemplates(ts => ts.map(t => t.key === active ? { ...t, ...p } : t));
  const draft = (t: T) => ({ subject: t.subject, body: t.body, enabled: t.enabled, ctaLabel: t.ctaLabel, ctaUrl: t.ctaUrl });

  async function call(body: any, method = 'POST') {
    setBusy(true); setMsg('');
    try {
      const r = await fetch(api, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { setMsg(d?.error || 'Something went wrong.'); return null; }
      return d;
    } catch { setMsg('Network error — nothing was saved or sent.'); return null; }
    finally { setBusy(false); }
  }
  // Live preview: debounced on every edit (subject/body/CTA/brand colour/sender),
  // fetched without touching `busy` so Save/Test stay clickable while typing.
  // The sequence guard drops out-of-order responses; a failed refresh keeps the
  // last good preview instead of blanking it or spamming the message line.
  const fetchPreview = async (t: T, accentVal: string, fromNameVal: string) => {
    const seq = ++previewSeq.current;
    setPreviewing(true);
    try {
      const r = await fetch(api, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'preview', key: t.key, draft: draft(t), accent: accentVal, fromName: fromNameVal }) });
      const d = await r.json().catch(() => null);
      if (seq === previewSeq.current && r.ok && d) setPreview(d);
    } catch { /* keep last good preview */ }
    finally { if (seq === previewSeq.current) setPreviewing(false); }
  };
  const doPreview = (t = cur) => { if (t) fetchPreview(t, accent, fromName); };
  useEffect(() => {
    if (!cur) return;
    const id = setTimeout(() => fetchPreview(cur, accent, fromName), 600);
    return () => clearTimeout(id);
    /* eslint-disable-next-line */
  }, [cur?.key, cur?.subject, cur?.body, cur?.ctaLabel, cur?.ctaUrl, accent, fromName]);

  // Insert a variable at the textarea cursor (not always at the end), keeping
  // focus and placing the caret right after the inserted token.
  const insertVar = (v: string) => {
    if (!cur) return;
    const token = `{{${v}}}`;
    const el = bodyRef.current;
    const start = el?.selectionStart ?? cur.body.length;
    const end = el?.selectionEnd ?? cur.body.length;
    patch({ body: cur.body.slice(0, start) + token + cur.body.slice(end) });
    requestAnimationFrame(() => {
      if (!bodyRef.current) return;
      bodyRef.current.focus();
      bodyRef.current.setSelectionRange(start + token.length, start + token.length);
    });
  };
  // Unknown {{variables}} render as blank text in sent emails (lib fill()),
  // and an empty subject/body silently reverts to the default on save —
  // warn in the editor instead of letting either surprise the seller.
  const unknownVars = cur ? [...new Set(
    [cur.subject, cur.body, cur.ctaLabel, cur.ctaUrl].join('\n')
      .match(/\{\{\s*([a-z_]+)\s*\}\}/gi)?.map(m => m.replace(/[{}\s]/g, '').toLowerCase()) || [],
  )].filter(v => !cur.variables.includes(v)) : [];
  const warnings = cur ? [
    ...(unknownVars.length ? [`Unknown variable${unknownVars.length > 1 ? 's' : ''} ${unknownVars.map(v => `{{${v}}}`).join(', ')} — ${unknownVars.length > 1 ? 'these are' : 'this is'} not available for this email and will appear blank when sent. Use the Insert variable buttons below.`] : []),
    ...(!cur.subject.trim() ? ['Subject is empty — the default subject will be used when saved.'] : []),
    ...(!cur.body.trim() ? ['Message is empty — the default message will be used when saved.'] : []),
    ...(cur.ctaLabel.trim() && !cur.ctaUrl.trim() ? ['Button label is set but the button link is empty — no button will appear in the email.'] : []),
  ] : [];

  if (!templates.length) return <p className="muted">{msg || 'Loading templates…'}</p>;
  return <div>
    <div className="card" style={{padding:18,marginBottom:18,display:'grid',gap:12}}>
      <div><b>Connect your store mail</b><div className="muted">Order, newsletter and alert emails send from your own mail. Use an app password — encrypted, never shown again. We verify it before saving, and if your mail ever fails, Storvia platform mail sends instead so orders are not lost.</div></div>
      {mail&&<p>{mail.lastVerifiedAt?'✅ Connected':'○ Set · Not verified yet — send a test'}: <b>{mail.fromEmail}</b> via {mail.provider}{mail.lastVerifiedAt?` · last verified ${new Date(mail.lastVerifiedAt).toLocaleString()}`:''}</p>}
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(180px,100%),1fr))',gap:10}}>
        <label>Provider<CustomSelect className="input" aria-label="Provider" value={form.provider} onChange={e=>{const v=e.target.value;setForm({...form,provider:v,host:presets[v]?.host||form.host,port:presets[v]?.port||587})}} style={{width:'100%'}}>{Object.entries(presets).map(([k,v]:any)=><option key={k} value={k}>{v.label}</option>)}</CustomSelect></label>
        <label>Email<input value={form.username} onChange={e=>setForm({...form,username:e.target.value,fromEmail:e.target.value})} style={{width:'100%'}} placeholder="you@gmail.com"/></label>
        <label>App password<input type="password" autoComplete="new-password" value={form.appPassword} onChange={e=>setForm({...form,appPassword:e.target.value})} style={{width:'100%'}} placeholder={mail?'Leave blank to keep saved':'16-character app password'}/></label>
        <label>From name<input value={form.fromName||''} onChange={e=>setForm({...form,fromName:e.target.value})} style={{width:'100%'}}/></label>
        <label>Reply-to<input value={form.replyTo||''} onChange={e=>setForm({...form,replyTo:e.target.value})} style={{width:'100%'}}/></label>
        {form.provider==='custom'&&<><label>SMTP host<input value={form.host} onChange={e=>setForm({...form,host:e.target.value})} style={{width:'100%'}}/></label>
        <label>Port<input type="number" value={form.port} onChange={e=>setForm({...form,port:Number(e.target.value)})} style={{width:'100%'}}/></label></>}
      </div>
      <small className="muted">{presets[form.provider]?.help}</small>
      <label><input type="checkbox" checked={!!form.alerts?.newSubscriber} onChange={e=>setForm({...form,alerts:{...form.alerts,newSubscriber:e.target.checked}})}/> Newsletter subscriber alerts</label>
      <label><input type="checkbox" checked={!!form.alerts?.newOrder} onChange={e=>setForm({...form,alerts:{...form.alerts,newOrder:e.target.checked}})}/> New order alerts</label>
      <div style={{display:'flex',gap:10,flexWrap:'wrap'}}><button className="btn primary" disabled={busy} onClick={saveMail}>{mail?'Reconnect / update mail':'Connect mail'}</button>
      <button className="btn" disabled={busy||!mail} onClick={testMail}>Send test</button>
      {mail&&<button className="btn" disabled={busy} onClick={async()=>{setBusy(true);try{const r=await fetch(mailApi,{method:'DELETE'});const d=await r.json().catch(()=>null);if(!r.ok){setMsg(d?.error||'Could not disconnect store mail.');return;}setMail(null);setForm((f:any)=>({...f,appPassword:''}));setMsg('Store mail disconnected.');}catch{setMsg('Network error — store mail is still connected.');}finally{setBusy(false);}}}>Disconnect</button>}</div>
    </div>
    {smtp === false && !mail && <p className="card" style={{ padding: 14 }}>⚠️ Email sending (SMTP) is not configured on the server yet, so test emails and order emails will not actually be delivered until the owner adds SMTP settings. Templates still save and preview normally.</p>}
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(200px,260px) 1fr', gap: 18, alignItems: 'start' }}>
      <div className="card" style={{ padding: 10, display: 'grid', gap: 4 }}>
        {templates.map(t => <button key={t.key} onClick={() => setActive(t.key)}
          style={{ textAlign: 'left', padding: '10px 12px', borderRadius: 10, border: 0, cursor: 'pointer',
            background: t.key === active ? 'rgba(163,230,53,.18)' : 'transparent', color: 'inherit', opacity: t.enabled ? 1 : .55 }}>
          <b>{t.label}</b>{!t.enabled && ' (off)'}<br /><small className="muted">{t.description}</small>
        </button>)}
        <hr style={{ width: '100%', opacity: .2 }} />
        <label>Brand colour<br /><input type="color" value={accent} onChange={e => setAccent(e.target.value)} /></label>
        <label>Sender / brand name<br /><input value={fromName} maxLength={80} placeholder="Defaults to store name"
          onChange={e => setFromName(e.target.value)} style={{ width: '100%' }} /></label>
      </div>
      {cur && <div className="card" style={{ padding: 18 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(300px,100%),1fr))', gap: 18, alignItems: 'start' }}>
        <div style={{ display: 'grid', gap: 12 }}>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="checkbox" checked={cur.enabled} onChange={e => patch({ enabled: e.target.checked })} />
          <b>Send this email automatically</b></label>
        <label>Subject<br /><input value={cur.subject} maxLength={200} onChange={e => patch({ subject: e.target.value })} style={{ width: '100%' }} /></label>
        <label>Message<br /><textarea ref={bodyRef} value={cur.body} rows={9} maxLength={8000} onChange={e => patch({ body: e.target.value })} style={{ width: '100%' }} /></label>
        <div><small className="muted">Insert variable at cursor: </small>
          {cur.variables.map(v => <button key={v} className="btn small" style={{ margin: '2px 4px 2px 0' }}
            onClick={() => insertVar(v)}>{`{{${v}}}`}</button>)}</div>
        {warnings.length > 0 && <div role="alert" style={{ padding: '10px 12px', borderRadius: 10,
          background: 'rgba(245,158,11,.14)', border: '1px solid rgba(245,158,11,.45)', fontSize: 14, display: 'grid', gap: 4 }}>
          {warnings.map(w => <span key={w}>⚠️ {w}</span>)}
        </div>}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <label>Button label<br /><input value={cur.ctaLabel} maxLength={60} onChange={e => patch({ ctaLabel: e.target.value })} style={{ width: '100%' }} /></label>
          <label>Button link<br /><input value={cur.ctaUrl} maxLength={500} onChange={e => patch({ ctaUrl: e.target.value })} style={{ width: '100%' }} /></label>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn primary" disabled={busy} onClick={async () => {
            const all: any = {}; templates.forEach(t => { all[t.key] = draft(t); });
            const d = await call({ accent, fromName, templates: all }, 'PUT');
            if (d) { setMsg('✅ Templates saved.'); doPreview(); }
          }}>Save templates</button>
          <button className="btn" disabled={busy} onClick={() => doPreview()}>Refresh preview</button><button className="btn" disabled={busy} onClick={async()=>{setBusy(true);try{const r=await fetch(api);const d=await r.json().catch(()=>null);if(!r.ok||!d||!Array.isArray(d.templates)){setMsg(d?.error||'Could not reset — your edits are unchanged.');return;}setTemplates(d.templates);setAccent(d.accent);setFromName(d.fromName||'');setSmtp(!!d.smtpConfigured);if(!d.templates.some((x:T)=>x.key===active))setActive(d.templates[0]?.key||'');setMsg('Reset to saved templates.');}catch{setMsg('Network error — your edits are unchanged.');}finally{setBusy(false);}}}>Reset</button>
          <button className="btn" disabled={busy} onClick={async () => {
            const d = await call({ action: 'test', key: cur.key, draft: draft(cur), accent, fromName });
            if (d) setMsg(d.dev ? `Test rendered for ${d.to}, but no mail is connected so it was not delivered.` : `✅ Test email sent to ${d.to}${d.via === 'store' ? ' from your store mail' : d.via === 'platform-fallback' ? ' via Storvia platform mail — your store mail failed, reconnect it above' : ' via Storvia platform mail'}. See Settings → Notifications for the send log.`);
          }}>Send test to me</button>
        </div>
        {msg && <p>{msg}</p>}
        </div>
        <div style={{ position: 'sticky', top: 16 }}>
          <p className="muted" style={{ marginTop: 0 }}>Live preview{preview ? <> — subject: <b>{preview.subject}</b> (sample order data)</> : ''}{previewing && ' · updating…'}</p>
          {preview
            ? <iframe title="Email preview" srcDoc={preview.html} sandbox=""
                style={{ width: '100%', height: 560, border: '1px solid rgba(128,128,128,.3)', borderRadius: 14, background: '#fff' }} />
            : <p className="muted">Preview will appear here as you type.</p>}
        </div>
        </div>
      </div>}
    </div>
  </div>;
}
