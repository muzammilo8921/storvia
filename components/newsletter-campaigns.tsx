'use client';
import CustomSelect from './custom-select';
import {panelLabel} from './panel-label';
import {humanError} from '@/lib/human-status';
import { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { EmptyState } from '@/components/empty-state';
import { useConfirm } from './modal-drawer';
import { useUnsavedGuard } from './use-unsaved-guard';
import { SaveStatus } from './save-status';
import { EmailBuilder } from './email-builder';
import Link from 'next/link';
import { blockEnterSubmit } from '@/lib/shopper-enter'; // dec30-next109 Enter pehla submit (Save draft) daba deta tha

type Campaign = any;
const glass: React.CSSProperties = {
  background: 'linear-gradient(145deg,rgba(255,255,255,.82),rgba(237,233,254,.62))',
  border: '1px solid rgba(255,255,255,.75)', borderRadius: 22, padding: 24,
  boxShadow: '0 18px 45px rgba(76,29,149,.14)', backdropFilter: 'blur(14px)',
};
const statusColor: Record<string, string> = {
  draft: '#6b7280', scheduled: '#b45309', sending: '#2563eb', sent: '#047857', failed: '#dc2626',
};

const nStr=(v:any)=>typeof v==='string'?v:'';
const nNum=(v:any)=>typeof v==='number'&&Number.isFinite(v)?Math.max(0,Math.trunc(v)):0;
const nRows=(v:any)=>{const seen=new Set<string>();return (Array.isArray(v)?v:[]).filter((x:any)=>{
  if(!x||typeof x!=='object'||typeof x.id!=='string'||seen.has(x.id))return false;seen.add(x.id);return true;});};
const nCampaign=(c:any)=>({...c,name:nStr(c.name)||'Campaign',subject:nStr(c.subject),
  preheader:nStr(c.preheader),body:nStr(c.body),html:nStr(c.html),ctaLabel:nStr(c.ctaLabel),
  ctaUrl:nStr(c.ctaUrl),audience:nStr(c.audience)||'platform',
  status:['draft','scheduled','sending','sent','failed'].includes(c.status)?c.status:'draft',
  recipients:nNum(c.recipients),sent:nNum(c.sent),failed:nNum(c.failed),skipped:nNum(c.skipped),
  lastError:nStr(c.lastError)});
export function NewsletterCampaigns({ initial:rawInitial, counts:rawCounts, audiences:rawAudiences, smtpConfigured, ownerEmail }:
  { initial: Campaign[]; counts: Record<string, number>; audiences: any[]; smtpConfigured: boolean; ownerEmail: string }) {
  // Corrupt rows (null, object name, string counts, dup ids) crashed
  // the owner campaigns page or invented delivered totals.
  const initial=nRows(rawInitial).map(nCampaign);
  const audiences=nRows(rawAudiences).map((a:any)=>({id:a.id,label:nStr(a.label)||a.id,hint:nStr(a.hint)}));
  const counts:Record<string,number>=Object.fromEntries(Object.entries(
    rawCounts&&typeof rawCounts==='object'?rawCounts:{}).map(([k,v])=>[k,nNum(v)]));
  const router = useRouter();
  const confirmDialog = useConfirm();
  const [list, setList] = useState<Campaign[]>(initial);
  const [editing, setEditing] = useState<Campaign | null>(null);
  const [form, setForm] = useState<any>({ name: '', subject: '', preheader: '', body: '', html: '', ctaLabel: '', ctaUrl: '', audience: 'platform', scheduledAt: '' });
  const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [msgAt, setMsgAt] = useState<'form'|'list'>('form'); const [busy, setBusy] = useState('');
  const [password, setPassword] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [snap, setSnap] = useState(() => JSON.stringify(form));
  const dirty = JSON.stringify(form) !== snap;
  const shownList = statusFilter === 'all' ? list : list.filter(c => c.status === statusFilter);
  const stats = useMemo(() => ({
    total: list.length,
    sent: list.filter(c => c.status === 'sent').length,
    scheduled: list.filter(c => c.status === 'scheduled').length,
    delivered: list.reduce((n, c) => n + (c.sent || 0), 0),
    failed: list.reduce((n, c) => n + (c.failed || 0), 0),
  }), [list]);

  useUnsavedGuard(dirty || !!password, 'campaign edits');
  const lockRef = useRef(false); const confirmRef = useRef(false);
  const formRef = useRef(form); formRef.current = form;
  async function call(action: string, extra: any = {}, where: 'form'|'list' = 'form') {
    if (lockRef.current) return null; lockRef.current = true;
    const sentForm = form; const sentPw = password;
    setMsgAt(where);
    setBusy(action); setMsg(''); setErr('');
    try {
      const r = await fetch('/api/owner/newsletter', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        // dec31-next112: picker value is owner wall time; raw, the UTC
        // server scheduled 9:00 PKT for 2pm PKT and the echo then read
        // unconfirmed. Send the instant.
        body: JSON.stringify({ action, id: editing?.id || '', ...sentForm,
          scheduledAt: sentForm.scheduledAt ? new Date(sentForm.scheduledAt).toISOString() : '',
          password: sentPw, ...extra }),
      });
      const d = await r.json().catch(() => ({}));
      // Campaign actions echo the campaign (test: sentTo; delete is
      // ok-only in the real API) — a no-echo 200 read "Draft saved"
      // and marked the form clean.
      // Echo identity (next77): a ghost campaign echo read "Draft
      // saved", marked the form clean and opened the ghost in the
      // editor; a duplicate echo naming the original (status sent)
      // read "Duplicated"; a test echo to someone else read "sent
      // to your owner email". The echo must name this campaign,
      // its sent fields and the status the action produces.
      const c=d.campaign;const targetId=extra.id||editing?.id||'';
      const orig=list.find(x=>x.id===targetId);
      const fieldsOk=!!c&&c.name===(String(sentForm.name||'').trim()||orig?.name||'Untitled campaign')
        &&c.subject===(action==='create'
          ?(String(sentForm.subject||'').trim()||'Storvia news'):sentForm.subject)
        &&c.audience===sentForm.audience;
      const whole=(n:any)=>Number.isInteger(n)&&n>=0;
      const echoed=action==='delete' ? true
        : action==='test' ? d.sentTo===ownerEmail
        : !c||typeof c.id!=='string'||!c.id ? false
        : action==='create' ? fieldsOk&&c.status==='draft'
        : action==='update' ? c.id===targetId&&fieldsOk&&c.status==='draft'
        : action==='schedule' ? c.id===targetId&&fieldsOk&&c.status==='scheduled'
            &&!!c.scheduledAt&&new Date(c.scheduledAt).getTime()===new Date(sentForm.scheduledAt).getTime()
        : action==='unschedule' ? c.id===targetId&&c.status==='draft'&&!c.scheduledAt
        : action==='duplicate' ? c.id!==targetId&&c.status==='draft'
            &&(!!orig?c.name===`${orig.name} (copy)`:true)
        : action==='send' ? c.id===targetId&&['sent','failed'].includes(c.status)
            &&[c.recipients,c.sent,c.failed,c.skipped].every(whole)
            &&c.sent<=c.recipients&&c.failed<=c.recipients&&c.skipped<=c.recipients
        : false;
      if (!r.ok || d.ok !== true || !echoed) { setErr(r.ok&&d.ok===true
        ?'This could not be confirmed — check the list below before trying again. Your typing is kept.'
        :humanError({status:r.status,
        server: typeof d.error === 'string' ? d.error : undefined,
        action:'Campaign',dataSafe:'Nothing was sent.'})); return null; }
      const fresh = await fetch('/api/owner/newsletter').then(x => x.json()).catch(() => null);
      // A newer password typed during the action was cleared too.
      if (['send','schedule','test','unschedule','delete'].includes(action))
        setPassword(p => p === sentPw ? '' : p);
      if (Array.isArray(fresh?.campaigns)) setList(nRows(fresh.campaigns).map(nCampaign));
      router.refresh();
      return d;
    } catch {
      // A thrown fetch (offline/timeout) must not leave `busy` set forever,
      // which would disable every button until a manual page reload.
      setErr('Network error — check your connection and try again. Refresh the page to confirm the latest campaign state before retrying a send.');
      return null;
    } finally { lockRef.current = false; setBusy(''); }
  }
  const confirmOnce = async (opts: any) => {
    if (confirmRef.current || lockRef.current) return false;
    confirmRef.current = true;
    try { return await confirmDialog(opts); }
    finally { confirmRef.current = false; }
  };
  async function discardOk() {
    return !dirty || await confirmOnce({ title: 'Discard unsaved changes?', danger: true,
      description: 'What you typed in this campaign is not saved yet. Discarding loses it — the saved campaign stays as it is.',
      confirmLabel: 'Discard edits', cancelLabel: 'Keep editing' });
  }
  async function edit(c: Campaign) {
    // Tapping Edit on the campaign already open used to reset the form
    // silently, losing unsaved edits with no discard check.
    if (!(await discardOk())) return;
    setMsg(''); setErr('');
    const f = { name: c.name || '', subject: c.subject || '', preheader: c.preheader || '', body: c.body || '', html: c.html || '', ctaLabel: c.ctaLabel || '', ctaUrl: c.ctaUrl || '', audience: c.audience, scheduledAt: '' };
    setEditing(c); setForm(f); setSnap(JSON.stringify(f));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  async function reset() {
    if (!(await discardOk())) return;
    setMsg(''); setErr('');
    const f = { name: '', subject: '', preheader: '', body: '', html: '', ctaLabel: '', ctaUrl: '', audience: 'platform', scheduledAt: '' };
    setEditing(null); setForm(f); setSnap(JSON.stringify(f));
  }
  // Functional: EmailBuilder template apply calls setHtml+setSubject in
  // one handler — stale spreads ate the template design (next88 probe:
  // subject applied, html stayed the seeded design).
  const set = (k: string) => (e: any) => { setMsg(''); setErr(''); const v=e.target.value; setForm((f:any)=>({ ...f, [k]: v })); };
  const when = (v: any) => { const d=new Date(v);
    return v&&!isNaN(d.getTime())&&d.getFullYear()<=2100
      ? `${d.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}, ${d.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}`
      : v?'date unknown':''; };
  const pastSchedule = !!form.scheduledAt && new Date(form.scheduledAt).getTime() <= Date.now();
  const ctaProblem = (form.ctaLabel||'').trim() && !form.ctaUrl.trim() ? 'Button label is set but the button link is empty — no button will appear.'
    : (form.ctaUrl||'').trim() && !(form.ctaLabel||'').trim() ? 'Button link is set but the label is empty — no button will appear.'
    : (form.ctaUrl||'').trim() && !/^https:\/\//i.test((form.ctaUrl||'').trim()) ? 'Button link must start with https:// — customers will not be sent to it otherwise.' : '';
  const started = !!(editing || (form.name||'').trim() || (form.body||'').trim() || (form.html||'').trim());
  const subjectProblem = started && !(form.subject||'').trim() ? 'Subject is blank — write one before testing, scheduling or sending.' : '';
  const bodyProblem = started && (form.subject||'').trim() && !(form.body||'').trim() && !(form.html||'').trim() ? 'Message is empty — write something before testing, scheduling or sending.' : '';
  // {{name}}/{{discount}} in the subject fill to blank (only {{store}}
  // fills), and {{…}} in preheader/button label goes out as typed —
  // none of it warned (next94).
  const varList=(t:string)=>[...new Set([...String(t||'').matchAll(/\{\{\s*([a-z_]+)\s*\}\}/gi)].map(m=>m[1].toLowerCase()))];
  const subjVars=varList(form.subject).filter(v=>v!=='store');
  const subjectVarWarn=subjVars.length?`Variable ${subjVars.map(v=>`{{${v}}}`).join(', ')} will appear blank in the subject — only {{store}} fills there.`:'';
  const literalVars=[...new Set([...varList(form.preheader),...varList(form.ctaLabel)])];
  const literalVarWarn=literalVars.length?`Variable ${literalVars.map(v=>`{{${v}}}`).join(', ')} in the preheader/button label will be sent exactly as typed — variables do not fill there.`:'';
  const sendProblem = !(form.subject||'').trim() ? 'subject'
    : !(form.body||'').trim() && !(form.html||'').trim() ? 'body' : ctaProblem;

  return <div>
    <h1 style={{ marginBottom: 4 }}>Newsletter campaigns</h1>
    <p className="muted">Compose, test, schedule and send real email campaigns to your subscribers and store owners.</p>
    {!smtpConfigured && <div className="error" style={{ marginTop: 14 }}>
      Email is not set up yet, so campaigns can be drafted but will not send.
      Set it up in <Link href="/owner/settings?tab=email" style={{fontWeight:800,display:'inline-flex',alignItems:'center',minHeight:44,padding:'0 6px'}}>Settings → Email / OTP</Link>, then send — nothing counts as sent until mail actually goes out.
    </div>}

    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(150px,100%),1fr))', gap: 14, margin: '18px 0' }}>
      {([['Campaigns', stats.total, ''], ['Sent campaigns', stats.sent, 'sent'], ['Scheduled', stats.scheduled, 'scheduled'], ['Emails delivered', stats.delivered, ''], ['Failed', stats.failed, 'failed']] as [string, number, string][])
        .map(([label, v, f]) => f
          ? <button key={label} type="button" aria-pressed={statusFilter === f}
              onClick={() => setStatusFilter(statusFilter === f ? 'all' : f)} style={{...glass, textAlign:'left', cursor:'pointer', font:'inherit', minHeight:44,
              outline: statusFilter === f ? '2px solid #7c3aed' : 'none'}}>
              <div style={{ fontSize: 28, fontWeight: 800 }}>{v}</div><div className="muted">{label} — tap to filter</div></button>
          : <div key={label} style={{...glass}}>
              <div style={{ fontSize: 28, fontWeight: 800 }}>{v}</div><div className="muted">{label}</div></div>)}
    </div>

    <div>
      <form style={glass} onSubmit={e => e.preventDefault()} onKeyDown={blockEnterSubmit}>
        <h2 style={{ marginTop: 0 }}>{editing ? `Edit: ${editing.name}` : 'New campaign'}</h2>
        <label htmlFor="camp-name">Campaign name (only you see this)</label>
        <input id="camp-name" className="input" value={form.name} onChange={set('name')} placeholder="July feature launch" />
        <label htmlFor="camp-subject" style={{ display: 'block', marginTop: 14 }}>Subject</label>
        <input id="camp-subject" className="input" value={form.subject} onChange={set('subject')} placeholder="Something new on Storvia" aria-invalid={!!subjectProblem} aria-describedby={subjectProblem?'camp-subject-err':undefined} />
        {subjectProblem && <p id="camp-subject-err" role="alert" style={{fontSize:13,fontWeight:700,color:'#b91c1c',margin:'6px 0 0'}}>⚠ {subjectProblem}</p>}
        {subjectVarWarn && <p role="alert" style={{fontSize:13,fontWeight:700,color:'#b91c1c',margin:'6px 0 0'}}>⚠ {subjectVarWarn}</p>}
        <label htmlFor="camp-pre" style={{ display: 'block', marginTop: 14 }}>Preheader (inbox preview text)</label>
        <input id="camp-pre" className="input" value={form.preheader} onChange={set('preheader')} placeholder="A quick look at what changed" />
        <label htmlFor="camp-audience" style={{ display: 'block', marginTop: 14 }}>Audience</label>
        <CustomSelect id="camp-audience" className="input" value={form.audience} onChange={set('audience')}>
          {audiences.map(a => <option key={a.id} value={a.id}>{a.label} — {counts[a.id] ?? 0} people</option>)}
        </CustomSelect>
        <p className="muted" style={{ fontSize: 13 }}>{audiences.find(a => a.id === form.audience)?.hint}. This campaign will go to <b>{counts[form.audience] ?? 0}</b> recipient(s).</p>
        <EmailBuilder body={form.body} setBody={v => { setMsg(''); setErr(''); setForm((f:any)=>({ ...f, body: v })); }}
          html={form.html} setHtml={v => { setMsg(''); setErr(''); setForm((f:any)=>({ ...f, html: v })); }}
          subject={form.subject} setSubject={v => { setMsg(''); setErr(''); setForm((f:any)=>({ ...f, subject: v })); }} brand="Storvia" />
        {bodyProblem && <p role="alert" style={{fontSize:13,fontWeight:700,color:'#b91c1c',margin:'6px 0 0'}}>⚠ {bodyProblem}</p>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(220px,100%),1fr))', gap: 12, marginTop: 14 }}>
          <div><label htmlFor="camp-cta">Button label (optional)</label><input id="camp-cta" className="input" value={form.ctaLabel} onChange={set('ctaLabel')} placeholder="Open Storvia" /></div>
          <div><label htmlFor="camp-cta-url">Button link</label><input id="camp-cta-url" className="input" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={form.ctaUrl} onChange={set('ctaUrl')} placeholder="https://…" /></div>
        </div>
        {ctaProblem && <p role="alert" style={{fontSize:13,fontWeight:700,color:'#b91c1c',margin:'6px 0 0'}}>⚠ {ctaProblem}</p>}
        {literalVarWarn && <p role="alert" style={{fontSize:13,fontWeight:700,color:'#b91c1c',margin:'6px 0 0'}}>⚠ {literalVarWarn}</p>}
        <label htmlFor="camp-when" style={{ display: 'block', marginTop: 14 }}>Schedule for · your time (optional)</label>
        <input id="camp-when" className="input" type="datetime-local" value={form.scheduledAt} onChange={set('scheduledAt')} />
        <p className="muted" style={{ fontSize: 13 }}>Scheduled campaigns send automatically at that time.</p>
        {pastSchedule && <p role="alert" style={{fontSize:13,fontWeight:700}}>⚠ That time is already past — pick a future time, or it may send straight away.</p>}
        <label htmlFor="camp-pw" style={{ display: 'block', marginTop: 14 }}>Owner password (required to schedule, send, test, unschedule or delete a scheduled campaign)</label>
        <input id="camp-pw" className="input" type="password" autoComplete="current-password" value={password}
          onChange={e => { setMsg(''); setErr(''); setPassword(e.target.value); }} placeholder="Confirm with your password" />
        {msg && msgAt==='form' && <div className="success" role="status" aria-live="polite" style={{ marginTop: 14 }}>{msg}</div>}
        {err && msgAt==='form' && <div className="error" role="alert" style={{ marginTop: 14 }}>{err}</div>}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 18, alignItems: 'center' }}>
          <button type="button" className="btn secondary" style={{minHeight:44}} disabled={!!busy} onClick={async () => {
            const sentForm = form;
            const d = await call(editing ? 'update' : 'create');
            if (d) { setSnap(JSON.stringify(sentForm));
              if (!editing && d.campaign?.id) setEditing(d.campaign);
              if (JSON.stringify(formRef.current) !== JSON.stringify(sentForm))
                setMsg('Draft saved — your newer edits are not saved yet.'); }
          }}>{busy ? '…' : 'Save draft'}</button>
          <button type="button" className="btn secondary" style={{minHeight:44}} disabled={!!busy || !!sendProblem} onClick={async () => {
            const d = await call('test'); if (d) setMsg('Test email sent to your owner email — check inbox and spam.');
          }}>Send test to me</button>
          <button type="button" className="btn secondary" style={{minHeight:44}} disabled={!!busy || !editing || !form.scheduledAt || dirty || pastSchedule || !!sendProblem} title={dirty ? 'Save the draft first' : !form.scheduledAt ? 'Pick a date and time above first' : undefined} onClick={async () => {
            const d = await call('schedule');
            if (d) setMsg(d.campaign?.scheduledAt
              ? `Scheduled for ${when(d.campaign.scheduledAt)}.`
              : 'Schedule finished, but the time could not be confirmed — check the list below.');
          }}>Schedule</button>
          <button type="button" className="btn" style={{minHeight:44}} disabled={!!busy || !editing || dirty || !!sendProblem} title={dirty ? 'Save the draft first' : undefined} onClick={async () => {
            if (!(await confirmOnce({
              title: `Send "${form.subject || 'this campaign'}" now?`,
              description: `This will go to ${counts[form.audience] ?? 0} recipient(s) straight away and cannot be unsent. Send a test to yourself first if you have not already.`,
              confirmLabel: 'Send now', cancelLabel: 'Not yet' }))) return;
            const sentForm = form;
            const d = await call('send');
            if (d?.campaign) { setEditing(null);
              const f0={ name: '', subject: '', preheader: '', body: '', html: '', ctaLabel: '', ctaUrl: '', audience: 'platform', scheduledAt: '' };
              const newer = JSON.stringify(formRef.current) !== JSON.stringify(sentForm);
              if (!newer) setForm(f0);
              setSnap(JSON.stringify(f0));
              const num = (n: any) => typeof n === 'number' && Number.isFinite(n) ? n : null;
              const sentN = num(d.campaign.sent), recN = num(d.campaign.recipients);
              setMsg((sentN !== null && recN !== null
                ? `Sent to ${sentN} of ${recN} recipients${num(d.campaign.failed) ? ` (${d.campaign.failed} failed)` : ''}${num(d.campaign.skipped) ? ` (${d.campaign.skipped} unsubscribed skipped)` : ''}.`
                : 'Send finished, but the recipient count could not be confirmed — check the list below before sending again.')
                + (newer ? ' Your newer typing is kept above, unsaved.' : '')); }
          }}>{busy === 'send' ? 'Sending…' : 'Send now'}</button>
          {editing && <button type="button" className="btn secondary" style={{minHeight:44}} disabled={!!busy} onClick={reset}>New campaign</button>}
          {(editing||dirty)&&<SaveStatus busy={busy==='create'||busy==='update'} dirty={dirty} savedLabel="Draft saved" />}
        </div>
        {!editing ? <p className="muted" style={{ fontSize: 13 }}>Save the draft first, then Schedule or Send now unlocks.</p> : dirty ? <p className="muted" style={{ fontSize: 13 }}>Save the draft first — Schedule and Send now use the saved version, not unsaved edits.</p> : !form.scheduledAt && <p className="muted" style={{ fontSize: 13 }}>Pick a date and time above to unlock Schedule.</p>}
      </form>
    </div>

    <div className="card" style={{ overflowX:'visible', marginTop: 20 }}>
      <h2 style={{ marginTop: 0 }}>All campaigns</h2>
      {msg && msgAt==='list' && <div className="success" role="status" aria-live="polite" style={{ marginBottom: 12 }}>{msg}</div>}
      {err && msgAt==='list' && <div className="error" role="alert" style={{ marginBottom: 12 }}>{err}</div>}
      {list.length === 0 ? <EmptyState compact bare kind="campaigns" /> : shownList.length === 0 ? <p className="muted">No {statusFilter} campaigns. <button type="button" className="btn secondary small" style={{minHeight:44}} onClick={() => setStatusFilter('all')}>Show all</button></p> : <>
        <table><thead><tr><th>Campaign</th><th>Audience</th><th>Status</th><th>Recipients</th><th>Sent / Failed</th><th>When</th><th></th></tr></thead>
          <tbody>{shownList.map(c => <tr key={c.id}>
            <td style={{overflowWrap:'anywhere'}}><b>{c.name}</b><br /><span className="muted">{c.subject}</span>{c.lastError && <><br /><span style={{ color: '#dc2626', fontSize: 13 }}>Last send had a problem — check Email setup in Settings, then try again.</span></>}</td>
            <td data-label="Audience">{audiences.find(a => a.id === c.audience)?.label || c.audience}</td>
            <td><span className="pill" style={{ color: statusColor[c.status] || '#6d28d9' }} >{{draft:'Draft',scheduled:'Scheduled',sending:'Sending…',sent:'Sent',failed:'Failed'}[c.status as 'draft'] || panelLabel(c.status)}</span>
              {c.status === 'sending' && <><br /><span className="muted" style={{ fontSize: 13 }}>If this stays sending, it resumes by itself without mailing anyone twice.</span></>}</td>
            <td data-label="Recipients">{c.recipients || '—'}</td><td data-label="Sent / Failed">{c.sent || 0} / {c.failed || 0}{c.skipped ? ` · ${c.skipped} skipped` : ''}</td>
            <td data-label="When">{c.sentAt ? when(c.sentAt) : c.scheduledAt ? `⏰ ${when(c.scheduledAt)}` : when(c.createdAt)}</td>
            <td><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {c.status !== 'sent' && c.status !== 'sending' && <button className="btn secondary small" style={{minHeight:44}} disabled={!!busy} onClick={() => edit(c)}>Edit</button>}
              {c.status === 'scheduled' && <button className="btn secondary small" style={{minHeight:44}} disabled={!!busy} onClick={async () => { if (await confirmOnce({ title: `Unschedule "${c.name}"?`, description: 'It becomes a draft and will not send by itself. You can schedule it again later.', confirmLabel: 'Unschedule', cancelLabel: 'Keep scheduled' })) { const d = await call('unschedule', { id: c.id }, 'list'); if (d) setMsg('Unscheduled — it is a draft now and will not send by itself.'); } }}>Unschedule</button>}
              <button className="btn secondary small" style={{minHeight:44}} disabled={!!busy} onClick={async () => { const d = await call('duplicate', { id: c.id }, 'list'); if (d) setMsg('Duplicated as a new draft.'); }}>Duplicate</button>
              <button className="btn danger small" style={{minHeight:44}} disabled={!!busy} onClick={async () => { if (await confirmOnce({
                title: `Delete campaign "${c.name}"?`, danger: true,
                description: 'The draft and its send history will be removed. This cannot be undone.' + (editing?.id === c.id && dirty ? ' Your unsaved edits to it in the editor will be discarded.' : ''),
                confirmLabel: 'Delete campaign', cancelLabel: 'Keep it' })) { const d = await call('delete', { id: c.id }, 'list');
                // A failed delete used to still say "Deleted" and wipe the editor.
                if (d) { if (editing?.id === c.id) { const f0={ name: '', subject: '', preheader: '', body: '', html: '', ctaLabel: '', ctaUrl: '', audience: 'platform', scheduledAt: '' }; setEditing(null); setForm(f0); setSnap(JSON.stringify(f0)); } setMsg(`Deleted campaign “${c.name}”.`); } } }}>Delete</button>
            </div></td>
          </tr>)}</tbody></table><p className="muted" role="status">Showing {shownList.length} of {list.length} campaigns.</p></>}
    </div>
  </div>;
}
