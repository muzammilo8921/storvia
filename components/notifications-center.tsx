'use client';
// Notifications centre: email send log, suppression list, honest
// SMS/WhatsApp preferences. Mounted under Settings → Notifications.
import { useEffect, useRef, useState } from 'react';
import { PanelPagination } from './panel-pagination';
import { humanError, NETWORK_ERROR } from '@/lib/human-status';
import { useUnsavedGuard } from './use-unsaved-guard';
import { useConfirm } from './modal-drawer';
import { SaveStatus } from './save-status';
import { panelDate, panelDateTime } from './panel-date';

const plain=(s:string)=>String(s||'').replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
// Corrupt load (null rows, object fields, "FALSE" prefs) crashed the tab
// or ghost-checked preferences that were off (next64).
const str=(v:any)=>typeof v==='string'?v:'';
const num=(v:any)=>typeof v==='number'&&Number.isFinite(v)&&v>=0?Math.floor(v):0;
const normMessaging=(m:any)=>({smsOrderUpdates:m?.smsOrderUpdates===true,
  whatsappOrderUpdates:m?.whatsappOrderUpdates===true,
  whatsappCodConfirm:m?.whatsappCodConfirm===true,senderId:str(m?.senderId)});
const normData=(d:any)=>({...d,
  // A corrupt/oversized echo rendered a thousand-row wall; totals
  // still say the real count, the table shows the first page-worth.
  // dec30-next85: duplicate log/suppression rows listed the same
  // email twice, each suppression with its own Remove door; a
  // corrupt counts map printed a 30-entry ghost wall in the intro.
  log:(()=>{const seen=new Set<string>();
    return (Array.isArray(d.log)?d.log:[]).slice(0,100)
     .filter((l:any)=>l&&typeof l==='object')
     .map((l:any)=>({id:str(l.id),toEmail:str(l.toEmail),
       subject:str(l.subject),templateKey:str(l.templateKey),status:str(l.status),
       createdAt:str(l.createdAt)}))
     .filter((l:any)=>{const k=l.id||[l.toEmail,l.subject,l.status,l.createdAt].join('|');
       if(seen.has(k))return false;seen.add(k);
       if(!l.id)l.id=k;return true;});})(),
  suppressions:(()=>{const seen=new Set<string>();
    return (Array.isArray(d.suppressions)?d.suppressions:[]).slice(0,100)
     .filter((s:any)=>s&&typeof s==='object'&&typeof s.email==='string'&&s.email)
     .filter((s:any)=>{const k=s.email.toLowerCase();
       if(seen.has(k))return false;seen.add(k);return true;})
     .map((s:any)=>({id:str(s.id)||s.email,email:s.email,reason:str(s.reason),
       source:str(s.source),createdAt:str(s.createdAt)}));})(),
  counts:Object.fromEntries(Object.entries(d.counts&&typeof d.counts==='object'?d.counts:{})
    .filter(([k])=>['sent','failed','dev','skipped','suppressed'].includes(k))
    .map(([k,v])=>[k,num(v)])),
  logTotal:typeof d.logTotal==='number'&&Number.isFinite(d.logTotal)?Math.max(0,Math.floor(d.logTotal)):undefined,
  suppressionTotal:typeof d.suppressionTotal==='number'&&Number.isFinite(d.suppressionTotal)?Math.max(0,Math.floor(d.suppressionTotal)):undefined,
  messaging:normMessaging(d.messaging),
  messagingStatus:{note:str(d.messagingStatus?.note)}});
const STATUS_LABEL: Record<string, string> = {
  sent: '✅ Sent', failed: '❌ Failed', dev: '🧪 Dev (not delivered)',
  skipped: '⏭️ Skipped', suppressed: '🚫 Suppressed',
};

export function NotificationsCenter({ slug }: { slug: string }) {
  const api = `/api/dashboard/${slug}/notifications`;
  const [data, setData] = useState<any>(null);
  const [filter, setFilter] = useState('');
  const [email, setEmail] = useState('');
  const [reason, setReason] = useState('manual');
  const [msg, setMsg] = useState<{zone:string;text:string;err?:boolean}|null>(null);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1); const [per, setPer] = useState(25);
  const [snap, setSnap] = useState('');
  const snapInit = useRef(false); const confirm = useConfirm();
  const loadSeq = useRef(0); // only the latest filter/page load may land (a slow Failed reply used to overwrite the Sent list)
  const acting = useRef(false); // lock from first tap, before suppress/remove confirms
  const posting = useRef(false); // busy state stale same-tick: double Save posted twice
  const emailRef = useRef(''); emailRef.current = email;
  // Latest log view: paging/filtering during a save (pagination stays
  // live) then the save's reload landed the OLD page's rows under the
  // new "page 2" label (next83 probe). Reloads read this, not the
  // filter/page captured when the save started.
  const viewRef = useRef({filter:'',page:1,per:25}); viewRef.current = {filter,page,per};

  const load = async (status = filter, pg = page, pp = per) => {
    const seq = ++loadSeq.current;
    try {
      const qs = new URLSearchParams({ page: String(pg), per: String(pp), ...(status ? { status } : {}) });
      const r = await fetch(`${api}?${qs}`);
      const d = await r.json().catch(() => null);
      if (seq !== loadSeq.current) return; // stale reply for an older filter/page
      if (r.ok && d && d.ok === true && Array.isArray(d.log) && Array.isArray(d.suppressions) && d.messaging) { const nd=normData(d);
        setMsg(prev => prev?.zone === 'load' ? null : prev);
        // Filter/page/suppress reloads used to overwrite unsaved SMS/
        // WhatsApp preference edits with the saved copy, silently.
        setData((prev:any) => prev && snap !== '' && JSON.stringify(prev.messaging) !== snap
          ? { ...nd, messaging: prev.messaging } : nd);
        if (!snapInit.current) { snapInit.current = true; setSnap(JSON.stringify(nd.messaging)); } }
      else setMsg({zone:'load',err:true,text:humanError({ status: r.status, server: d?.error, action: 'Load', dataSafe: 'Nothing was changed.' })});
    } catch { if (seq === loadSeq.current) setMsg({zone:'load',err:true,text:NETWORK_ERROR('Load')}); }
  };
  useEffect(() => { load('', 1, 25); /* eslint-disable-next-line */ }, []);
  // Result in the card tapped (suppression vs preferences), not at the
  // very top above the send log — far from every button here.
  const post = async (body: any, okMsg: string, zone: string) => {
    if (posting.current) return null; posting.current = true;
    setBusy(true); setMsg(null);
    try {
      const r = await fetch(api, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => null);
      // Empty-200/ok:'false' claimed suppressed/saved, cleared the typed
      // email and baselined the sent prefs as saved (next64).
      // Ghost messaging echo baselined as saved under a success line
      // (next78); unsuppress stillUnsubscribed:'yes' + a ghost message
      // read "removed". Echo must equal what was sent / the API shape.
      const echoOk = body.action === 'messaging'
        ? !!(d?.messaging && typeof d.messaging === 'object'
          && JSON.stringify(normMessaging(d.messaging)) === JSON.stringify(normMessaging({...body,senderId:String(body.senderId||'').trim()})))
        : body.action === 'suppress'
        ? str(d?.suppression?.email).toLowerCase() === String(body.email||'').toLowerCase()
          && !!str(d?.suppression?.reason)
        : body.action === 'unsuppress'
        ? typeof d?.stillUnsubscribed === 'boolean'
          && (d.stillUnsubscribed ? typeof d.message === 'string' && !!d.message : !d.message)
        : true;
      if (!r.ok || d?.ok !== true || !echoOk) { setMsg({zone,err:true,text:r.ok
        ? 'That could not be confirmed — your typing is kept. Check the list before trying again.'
        : humanError({ status: r.status, server: typeof d?.error==='string'?d.error:typeof d?.message==='string'?d.message:undefined, action: 'Save', dataSafe: 'Your saved notification settings are unchanged.' })}); return null; }
      if (body.action === 'messaging') setSnap(JSON.stringify(normMessaging(d.messaging)));
      setMsg({zone,text:(body.action!=='messaging'&&typeof d?.message==='string'&&d.message) || okMsg});
      const v=viewRef.current; await load(v.filter,v.page,v.per); return d;
    } catch { setMsg({zone,err:true,text:NETWORK_ERROR('Save')}); return null; }
    finally { setBusy(false); posting.current = false; }
  };
  const m = data?.messaging;
  const dirty = !!m && snap !== '' && JSON.stringify(m) !== snap;
  useUnsavedGuard(dirty || !!email.trim(), 'notification preferences / typed suppression email');
  if (!data) return msg ? <div className="card" style={{marginTop:18}}><div className="error" role="alert">{msg.text}</div><button className="btn secondary" style={{minHeight:48,marginTop:10}} onClick={()=>{setMsg(null);load('',1,25);}}>Try again</button></div> : <p className="muted">Loading send log…</p>;
  // Functional update: two patches in one tick (checkbox + sender
  // autofill) used the stale closure and ate the first (next85).
  const setM = (patch: any) => { if (msg?.zone === 'prefs') setMsg(null);
    setData((prev:any)=>prev?{...prev,messaging:{...prev.messaging,...patch}}:prev); };

  const zoneMsg=(zone:string)=>msg&&msg.zone===zone
    ?<p className={msg.err?'error':'success'} role={msg.err?'alert':'status'} style={{margin:'12px 0 0'}}>{msg.text}</p>:null;
  return <div style={{ display: 'grid', gap: 18, marginTop: 18 }}>
    {zoneMsg('load')}

    <section className="card" style={{ padding: 18 }}>
      <h3 style={{ marginTop: 0 }}>Email send log</h3>
      <p className="muted">Every store email attempt — sent, failed, skipped or suppressed.
        {Object.entries(data.counts || {}).map(([k, v]: any) => ` ${STATUS_LABEL[k] || k}: ${v}.`).join('')}</p>
      {/* One row of filters at every width. Flex, not inline grid:
          responsive.css forces inline grid-template-columns to 1fr on
          phones, which stacked these five full-width. */}
      <div style={{ display: 'flex', flexWrap: 'nowrap', gap: 6, marginBottom: 10 }}>
        {['', 'sent', 'failed', 'skipped', 'suppressed'].map(s =>
          <button key={s || 'all'} className="btn small" disabled={busy} aria-pressed={filter===s} aria-label={s ? STATUS_LABEL[s] : 'All'}
            style={{minHeight:44,minWidth:0,flex:'1 1 0',padding:'6px 4px',fontSize:11.5,whiteSpace:'nowrap',justifyContent:'center',...(filter === s ? { fontWeight: 800 } : {})}}
            onClick={() => { setFilter(s); setPage(1); load(s, 1, per); }}>{s === 'suppressed' ? 'Blocked' : s ? plain(s) : 'All'}</button>)}
      </div>
      {data.log.length === 0 ? <p className="muted">{filter ? `No ${STATUS_LABEL[filter] || filter} emails — try All.` : 'No emails yet. Order and newsletter emails will appear here.'}</p> :
        <div style={{ overflowX:'visible' }}><table style={{width:'100%',tableLayout:'fixed',overflowWrap:'anywhere'}}><colgroup><col style={{width:'22%'}}/><col style={{width:'30%'}}/><col style={{width:'26%'}}/><col style={{width:'22%'}}/></colgroup>
          <thead><tr><th>When</th><th>Email</th><th>To</th><th>Status</th></tr></thead>
          <tbody>{data.log.map((l: any) => <tr key={l.id}>
            <td data-label="When">{panelDateTime(l.createdAt)}</td>
            <td>{l.templateKey?plain(l.templateKey):'—'}<br /><small className="muted">{l.subject}</small></td>
            <td data-label="To">{l.toEmail}</td>
            <td data-label="Status">{STATUS_LABEL[l.status] || l.status}{l.status==='failed' && <><br /><small className="muted">Not delivered — check store mail in Settings → Integrations.</small></>}</td>
          </tr>)}</tbody></table></div>}
      <PanelPagination page={page} perPage={per} total={data.logTotal ?? data.log.length} label="Email send log"
        onSelect={(pg, pp) => { setPage(pg); setPer(pp); load(filter, pg, pp); }} />
    </section>

    <section className="card" style={{ padding: 18 }}>
      <h3 style={{ marginTop: 0 }}>Suppression list</h3>
      <p className="muted">These addresses never get marketing email again. Bounce/complaint also
        blocks order emails; unsubscribe still allows order emails. Unsubscribing from your
        newsletter adds people here automatically.</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input className="input" type="email" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-label="Email to suppress" autoComplete="off" placeholder="email@example.com" value={email}
          onChange={e => { if (msg?.zone === 'suppress') setMsg(null); setEmail(e.target.value); }} style={{ flex: '1 1 220px', minHeight: 48, fontSize: 16 }} />
        <button className="btn" style={{minHeight:48}} disabled={busy || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())}
          onClick={async () => { if (acting.current) return; acting.current = true; try { if (!(await confirm({ title: `Stop marketing email to ${email.trim()}?`, description: 'They get no marketing email again until you remove them below. Order emails still go through.', confirmLabel: 'Suppress', cancelLabel: 'Keep emailing' }))) return; const sentEmail = email.trim(); if (await post({ action: 'suppress', email: sentEmail, reason }, 'Added to suppression list.', 'suppress')) setEmail((cur) => cur.trim() === sentEmail ? '' : cur); } finally { acting.current = false; } }}>
          Suppress</button>
      </div>
      {!!email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()) && <p role="alert" style={{color:'#b91c1c',fontWeight:650}}>That email looks incomplete — check it before suppressing, or the wrong person stays blocked.</p>}
      {zoneMsg('suppress')}
      {(data.suppressionTotal ?? data.suppressions.length) > data.suppressions.length &&
        <p className="muted" role="status">Showing latest {data.suppressions.length} of {data.suppressionTotal} suppressed addresses.</p>}
      {data.suppressions.length === 0 ? <p className="muted">Nobody suppressed yet.</p> :
        <table style={{width:'100%',tableLayout:'fixed',overflowWrap:'anywhere'}}><tbody>{data.suppressions.map((s: any) => <tr key={s.id}>
          <td>{s.email}</td><td>{plain(s.reason)}{s.source ? ` · ${plain(s.source)}` : ''}</td>
          <td data-label="Added">{panelDate(s.createdAt)}</td>
          <td>{s.reason === 'manual'
            ? <button className="btn small" style={{minHeight:44}} disabled={busy}
              onClick={async () => { if (acting.current) return; acting.current = true; try { if (await confirm({ title: `Email ${s.email} again?`, description: 'Marketing email can go to them again from the next send.', confirmLabel: 'Remove from list', cancelLabel: 'Keep suppressed' })) await post({ action: 'unsuppress', email: s.email }, 'Removed from suppression list.', 'suppress'); } finally { acting.current = false; } }}>Remove</button>
            : <span className="muted" style={{ fontSize: 12 }}>{s.reason === 'unsubscribe' ? 'Clears on re-subscribe + confirm' : 'Cannot be removed'}</span>}</td>
        </tr>)}</tbody></table>}
    </section>

    <section className="card" style={{ padding: 18 }}>
      <h3 style={{ marginTop: 0 }}>SMS &amp; WhatsApp</h3>
      <p className="card" style={{ padding: 12 }}>⚠️ {data.messagingStatus?.note || 'Provider status unavailable.'}</p>
      {([
        ['smsOrderUpdates', 'SMS order updates (preference — needs your SMS provider)'],
        ['whatsappOrderUpdates', 'WhatsApp order updates (preference — needs WhatsApp Business API)'],
        ['whatsappCodConfirm', 'WhatsApp COD confirmation link on orders (works today, you tap to send)'],
      ] as const).map(([key, label]) =>
        <label key={key} style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 6, minHeight:44, cursor: 'pointer' }}>
          <input type="checkbox" style={{ width: 20, height: 20 }} checked={!!m[key]}
            onChange={e => setM({ [key]: e.target.checked })} /><b>{label}</b></label>)}
      <div style={{ maxWidth: 320, marginTop: 14 }}>
        <label htmlFor="nc-sender">SMS sender ID (when you connect a provider)</label>
        <input id="nc-sender" className="input" maxLength={20} value={m.senderId} placeholder="e.g. MYSTORE"
          onChange={e => setM({ senderId: e.target.value })} />
      </div>
      {zoneMsg('prefs')}
      <div className="row" style={{ marginTop: 16, gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <button className="btn" disabled={busy || !dirty}
          onClick={() => post({ action: 'messaging', ...m }, 'Nothing will send until a provider is connected.', 'prefs')}>
          {busy ? 'Saving…' : 'Save preferences'}</button>
        <SaveStatus dirty={dirty} busy={busy} />
      </div>
      {/* No duplicate doors here: WhatsApp lives in Apps, templates in the
          sidebar — both already one tap away in panel nav. */}
    </section>
  </div>;
}
