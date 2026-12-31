'use client';
import { useEffect, useRef, useState } from 'react';
import CustomSelect from './custom-select';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {useConfirm} from './modal-drawer';
import {useUnsavedGuard} from './use-unsaved-guard';
import {SaveStatus} from './save-status';

type T = { key: string; label: string; description: string; subject: string; body: string; enabled: boolean; ctaLabel: string; ctaUrl: string; variables: string[] };
// Corrupt load (null rows, object subject/label, text variables,
// "FALSE" enabled, object mail/presets) crashed the tab (next63
// probe): normalize every server shape before it reaches render.
const str=(v:any)=>typeof v==='string'?v:'';
const normTemplates=(v:any):T[]=>{const seen=new Set<string>();
 return (Array.isArray(v)?v:[]).filter((t:any)=>t&&typeof t==='object'&&typeof t.key==='string'&&t.key&&!seen.has(t.key)&&seen.add(t.key))
  .map((t:any)=>({key:t.key,label:str(t.label)||t.key,description:str(t.description),subject:str(t.subject),
   body:str(t.body),enabled:t.enabled===true,ctaLabel:str(t.ctaLabel),ctaUrl:str(t.ctaUrl),
   variables:Array.isArray(t.variables)?t.variables.filter((x:any)=>typeof x==='string'):[]}));};
const normPresets=(v:any)=>{const o:any={};
 if(v&&typeof v==='object')for(const[k,x]of Object.entries<any>(v))
  if(x&&typeof x==='object')o[k]={label:str(x.label)||k,host:str(x.host),
   port:Number.isFinite(Number(x.port))&&Number(x.port)>0?Number(x.port):587,help:str(x.help)};
 return o;};
const normConn=(v:any)=>{if(!v||typeof v!=='object')return null;
 const alerts=v.alerts&&typeof v.alerts==='object'?v.alerts:{};
 return {...v,provider:str(v.provider)||'gmail',host:str(v.host),
  port:Number.isFinite(Number(v.port))&&Number(v.port)>0?Number(v.port):587,
  username:str(v.username),fromEmail:str(v.fromEmail),fromName:str(v.fromName),replyTo:str(v.replyTo),
  alerts:{newSubscriber:alerts.newSubscriber===true,newOrder:alerts.newOrder===true},
  lastVerifiedAt:str(v.lastVerifiedAt)&&!isNaN(new Date(v.lastVerifiedAt).getTime())?v.lastVerifiedAt:''};};

export function EmailTemplatesEditor({ slug }: { slug: string }) {
  const confirm=useConfirm();
  const [templates, setTemplates] = useState<T[]>([]);
  const [accent, setAccent] = useState('#4d7c0f');
  const [fromName, setFromName] = useState('');
  const [active, setActive] = useState('');
  const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null);
  const [smtp, setSmtp] = useState<boolean | null>(null);
  const [msg, setMsg] = useState(''); const [msgErr,setMsgErr]=useState(false);
  const [mailMsg,setMailMsg]=useState(''); const [mailMsgErr,setMailMsgErr]=useState(false);
  const [loadErr,setLoadErr]=useState(''); const [reload,setReload]=useState(0);
  const [snap,setSnap]=useState(''); const [mailBusy,setMailBusy]=useState(false);
  const [mailSnap,setMailSnap]=useState('');
  const [busy, setBusy] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const previewSeq = useRef(0);
  const mailActing = useRef(false); const tplActing = useRef(false); const loadSeq = useRef(0);
  const formRef = useRef<any>(null); const stateRef = useRef<any>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const api = `/api/dashboard/${slug}/email-templates`;
  const mailApi = `/api/dashboard/${slug}/email-connection`;
  const [mail,setMail]=useState<any>(null); const [presets,setPresets]=useState<any>({});
  const [form,setForm]=useState<any>({provider:'gmail',host:'smtp.gmail.com',port:587,username:'',fromEmail:'',fromName:'',replyTo:'',appPassword:'',alerts:{newSubscriber:true,newOrder:true}});
  useEffect(()=>{(async()=>{try{const r=await fetch(mailApi);const d=await r.json().catch(()=>null);if(r.ok&&d&&(!('ok' in d)||d.ok===true)){setPresets(normPresets(d.presets));const conn=normConn(d.connection);if(conn){setMail(conn);setForm((f:any)=>({...f,...conn,appPassword:''}));setMailSnap(JSON.stringify({...form,...conn,appPassword:''}));}}}catch{/* mail card stays usable; templates load reports its own error */}})()},[mailApi]);
  const fail=(m:string)=>{setMsg(m);setMsgErr(true)};
  const ok=(m:string)=>{setMsg(m);setMsgErr(false)};
  const mailFail=(m:string)=>{setMailMsg(m);setMailMsgErr(true)};
  const mailOk=(m:string)=>{setMailMsg(m);setMailMsgErr(false)};
  const saveMail=async()=>{if(mailActing.current)return;mailActing.current=true;const sent=form;setMailBusy(true);try{const r=await fetch(mailApi,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(sent)});const d=await r.json().catch(()=>null);const rawConn=d?.ok===true?normConn(d.connection):null;
   // Ghost connection echo showed another mailbox as connected and
   // cleared the app password (next78): echo must name what was sent
   // (server lowercases/trims emails, preset host/port as sent).
   const conn=rawConn&&rawConn.provider===sent.provider
    &&rawConn.username===String(sent.username||'').trim().toLowerCase()
    &&rawConn.fromEmail===String(sent.fromEmail||sent.username||'').trim().toLowerCase()
    &&rawConn.replyTo===String(sent.replyTo||'').trim().toLowerCase()
    &&rawConn.host.toLowerCase()===String(sent.host||'').trim().toLowerCase()
    &&rawConn.port===Number(sent.port)
    &&rawConn.alerts.newSubscriber===(sent.alerts?.newSubscriber===true)
    &&rawConn.alerts.newOrder===(sent.alerts?.newOrder===true)?rawConn:null;
   if(!r.ok||!conn){mailFail(r.ok?'That connection could not be confirmed — nothing was saved here. Try again.':humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Connect mail',dataSafe:'Your mail was not connected and nothing was saved.'}));return}setMail(conn);
   // Newer mail edits / password typed during the save stay unsaved.
   const newer=JSON.stringify(formRef.current)!==JSON.stringify(sent);
   if(!newer)setForm((f:any)=>({...f,appPassword:''}));
   setMailSnap(JSON.stringify({...sent,...conn,appPassword:''}));
   mailOk('Store mail verified and connected. Password is encrypted and never shown.'+(newer?' Newer edits are not saved yet.':''));}catch{mailFail(NETWORK_ERROR('Connect mail'));}finally{setMailBusy(false);mailActing.current=false;}};
  const testMail=async()=>{if(mailActing.current)return;mailActing.current=true;setMailBusy(true);try{const r=await fetch(mailApi,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'test'})});const d=await r.json().catch(()=>null);if(r.ok&&d?.ok===true)mailOk('Test email sent to your store mail address.');else mailFail(r.ok?'That test could not be confirmed — check your inbox before sending another.':humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Test email',dataSafe:'No test email was sent.'}));}catch{mailFail(NETWORK_ERROR('Test email'));}finally{setMailBusy(false);mailActing.current=false;}};

  const cur = templates.find(t => t.key === active);

  useEffect(() => { (async () => {
    const seq = ++loadSeq.current;
    try {
      const r = await fetch(api); const d = await r.json().catch(() => null);
      if (seq !== loadSeq.current) return;
      const tpls=d&&(!('ok' in d)||d.ok===true)?normTemplates(d.templates):[];
      if (!r.ok || !tpls.length) { setLoadErr(r.ok?'Templates could not be confirmed — your saved templates are unchanged. Try again.':humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Load templates',dataSafe:'Your saved templates are unchanged.'})); return; }
      setLoadErr('');
      const acc=/^#[0-9a-f]{6}$/i.test(str(d.accent))?d.accent:'#4d7c0f';
      setTemplates(tpls); setAccent(acc); setFromName(str(d.fromName));
      setSmtp(d.smtpConfigured===true); setActive(a=>tpls.some(t=>t.key===a)?a:(tpls[0]?.key || ''));
      setSnap(JSON.stringify({accent:acc,fromName:str(d.fromName),templates:Object.fromEntries(tpls.map(t=>[t.key,draft(t)]))}));
    } catch { if (seq === loadSeq.current) setLoadErr(NETWORK_ERROR('Load templates')); }
  })(); }, [api,reload]);

  const patch = (p: Partial<T>) => setTemplates(ts => ts.map(t => t.key === active ? { ...t, ...p } : t));
  const draft = (t: T) => ({ subject: t.subject, body: t.body, enabled: t.enabled, ctaLabel: t.ctaLabel, ctaUrl: t.ctaUrl });

  async function call(body: any, method = 'POST') {
    if (tplActing.current) return null; tplActing.current = true;
    setBusy(true); setMsg('');
    try {
      const r = await fetch(api, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d || d.ok !== true) { fail(r.ok?'That could not be confirmed — your edits are still here and not saved yet. Try again.':humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Save templates',dataSafe:'Your saved templates are unchanged.'})); return null; }
      return d;
    } catch { fail(NETWORK_ERROR('Save templates')); return null; }
    finally { setBusy(false); tplActing.current = false; }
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
      if (seq === previewSeq.current && r.ok && d && d.ok === true && typeof d.html === 'string') setPreview({subject:str(d.subject),html:d.html});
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
    ...(cur.ctaUrl.trim() && !cur.ctaLabel.trim() ? ['Button link is set but the label is empty — no button will appear in the email.'] : []),
    ...(cur.ctaUrl.trim() && !/^https:\/\//i.test(cur.ctaUrl.trim()) && !cur.ctaUrl.includes('{{') ? ['Button link must start with https:// or customers cannot open it from the email.'] : []),
  ] : [];

  const draftAll=Object.fromEntries(templates.map(t=>[t.key,draft(t)]));
  const dirty=!!snap&&JSON.stringify({accent,fromName,templates:draftAll})!==snap;
  formRef.current=form; stateRef.current={accent,fromName,templates:draftAll};
  const mailDirty=JSON.stringify(form)!==(mailSnap||JSON.stringify({provider:'gmail',host:'smtp.gmail.com',port:587,username:'',fromEmail:'',fromName:'',replyTo:'',appPassword:'',alerts:{newSubscriber:true,newOrder:true}}));
  useUnsavedGuard(dirty||mailDirty,'email template / mail changes');
  const savedDrafts=snap?JSON.parse(snap).templates:{};
  const replyBad=!!(form.replyTo||'').trim()&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.replyTo.trim());
  const portBad=form.provider==='custom'&&!(Number(form.port)>=1&&Number(form.port)<=65535);
  const hostBad=form.provider==='custom'&&!(form.host||'').trim();
  const mailReady=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.username||'')&&(!!form.appPassword||!!mail)&&!replyBad&&!portBad&&!hostBad;
  if (!templates.length) return loadErr
    ? <div className="card" style={{padding:18}}><div className="error" role="alert">{loadErr}</div>
        <button type="button" className="btn" style={{marginTop:12,minHeight:44}} onClick={()=>{setLoadErr('');setReload(x=>x+1)}}>Try again</button></div>
    : <p className="muted" role="status">Loading templates…</p>;
  return <div>
    <style>{`.et-grid{display:grid;grid-template-columns:minmax(200px,260px) minmax(0,1fr);gap:18;align-items:start}
      @media(max-width:760px){.et-grid{grid-template-columns:minmax(0,1fr)}}`}</style>
    <div className="card" style={{padding:18,marginBottom:18,display:'grid',gap:12}}>
      <div><b>Connect your store mail</b><div className="muted">Order, newsletter and alert emails send from your own mail. Use an app password — encrypted, never shown again. We verify it before saving, and if your mail ever fails, Storvia platform mail sends instead so orders are not lost.</div></div>
      {mail&&<p>{mail.lastVerifiedAt?'Connected':'○ Set · Not verified yet — send a test'}: <b>{mail.fromEmail}</b> via {presets[mail.provider]?.label||mail.provider}{mail.lastVerifiedAt?` · last verified ${new Date(mail.lastVerifiedAt).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}, ${new Date(mail.lastVerifiedAt).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}`:''}</p>}
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(180px,100%),1fr))',gap:10}}>
        <label>Provider<CustomSelect className="input" aria-label="Provider" value={form.provider} onChange={e=>{const v=e.target.value;setForm({...form,provider:v,host:presets[v]?.host||form.host,port:presets[v]?.port||587})}} style={{width:'100%'}}>{Object.entries(presets).map(([k,v]:any)=><option key={k} value={k}>{v.label}</option>)}</CustomSelect></label>
        <label>Email<input className="input" type="email" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="email" value={form.username} aria-invalid={!!form.username&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.username)} aria-describedby={!!form.username&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.username)?'et-mail-err':undefined} onChange={e=>setForm({...form,username:e.target.value,fromEmail:e.target.value})} style={{width:'100%'}} placeholder="you@gmail.com"/>{!!form.username&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.username)&&<span id="et-mail-err" role="alert" style={{color:'#b91c1c',fontWeight:650,fontSize:13.5}}>That is not a valid email address.</span>}</label>
        <label>App password<input className="input" type="password" autoComplete="new-password" value={form.appPassword} aria-describedby={!form.appPassword&&!mail&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.username||'')?'et-pass-err':undefined} onChange={e=>setForm({...form,appPassword:e.target.value})} style={{width:'100%'}} placeholder={mail?'Leave blank to keep it':'16-character app password'}/>{!form.appPassword&&!mail&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.username||'')&&<span id="et-pass-err" role="alert" style={{color:'#b91c1c',fontWeight:650,fontSize:13.5}}>Enter the app password to connect.</span>}</label>
        <label>From name<input className="input" value={form.fromName||''} onChange={e=>setForm({...form,fromName:e.target.value})} style={{width:'100%'}}/></label>
        <label>Reply-to<input className="input" type="email" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={form.replyTo||''} aria-invalid={replyBad} aria-describedby={replyBad?'et-reply-err':undefined} onChange={e=>setForm({...form,replyTo:e.target.value})} style={{width:'100%'}}/>{replyBad&&<span id="et-reply-err" role="alert" style={{color:'#b91c1c',fontWeight:650,fontSize:13.5}}>Reply-to is not a valid email address.</span>}</label>
        {form.provider==='custom'&&<><label>Mail server host<input className="input" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={form.host} aria-invalid={hostBad} aria-describedby={hostBad?'et-host-err':undefined} onChange={e=>setForm({...form,host:e.target.value})} style={{width:'100%'}}/>{hostBad&&<span id="et-host-err" role="alert" style={{color:'#b91c1c',fontWeight:650,fontSize:13.5}}>Enter the mail server host.</span>}</label>
        <label>Port<input className="input" type="number" onWheel={e=>e.currentTarget.blur()} value={form.port} aria-invalid={portBad} aria-describedby={portBad?'et-port-err':undefined} onChange={e=>setForm({...form,port:Number(e.target.value)})} style={{width:'100%'}}/>{portBad&&<span id="et-port-err" role="alert" style={{color:'#b91c1c',fontWeight:650,fontSize:13.5}}>Port must be a number from 1 to 65535.</span>}</label></>}
      </div>
      <small className="muted">{presets[form.provider]?.help}</small>
      <label style={{display:'flex',gap:8,alignItems:'center',minHeight:44,cursor:'pointer'}}><input type="checkbox" style={{width:20,height:20}} checked={!!form.alerts?.newSubscriber} onChange={e=>setForm({...form,alerts:{...form.alerts,newSubscriber:e.target.checked}})}/> Newsletter subscriber alerts</label>
      <label style={{display:'flex',gap:8,alignItems:'center',minHeight:44,cursor:'pointer'}}><input type="checkbox" style={{width:20,height:20}} checked={!!form.alerts?.newOrder} onChange={e=>setForm({...form,alerts:{...form.alerts,newOrder:e.target.checked}})}/> New order alerts</label>
      <div style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'center'}}><button className="btn primary" style={{minHeight:44}} disabled={mailBusy||!mailReady} onClick={saveMail}>{mailBusy?'Working…':mail?'Reconnect / update mail':'Connect mail'}</button>
      <button className="btn" style={{minHeight:44}} disabled={mailBusy||!mail||mailDirty} title={mailDirty?'Connect / update first — a test uses the saved mail, not unsaved edits':undefined} onClick={testMail}>{mailDirty?'Save mail first, then test':'Send test'}</button>
      {mail&&<button className="btn" style={{minHeight:44}} disabled={mailBusy} onClick={async()=>{
        if(mailActing.current)return;mailActing.current=true;const sent=form;
        try{
        if(!await confirm({title:'Disconnect your store mail?',danger:true,
          description:smtp?'Order and alert emails will send from Storvia platform mail instead, until you reconnect.':'No mail will be connected, so order and alert emails cannot be delivered until you reconnect.',
          confirmLabel:'Disconnect mail',cancelLabel:'Keep connected'}))return;
        setMailBusy(true);try{const r=await fetch(mailApi,{method:'DELETE'});const d=await r.json().catch(()=>null);if(!r.ok||d?.ok!==true){mailFail(r.ok?'That disconnect could not be confirmed — your store mail is still shown connected. Try again.':humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Disconnect mail',dataSafe:'Your store mail is still connected.'}));return;}setMail(null);
         const newer=JSON.stringify(formRef.current)!==JSON.stringify(sent);
         if(!newer)setForm((f:any)=>({...f,appPassword:''}));
         setMailSnap(JSON.stringify({...sent,appPassword:''}));mailOk('Store mail disconnected.'+(newer?' Newer edits typed are not saved.':''));}catch{mailFail(NETWORK_ERROR('Disconnect mail'));}finally{setMailBusy(false);}
        }finally{mailActing.current=false;}}}>Disconnect</button>}
      {mail&&mailDirty&&<span className="muted" role="status">Unsaved mail edits — test still uses the connected mail until you connect/update.</span>}</div>
      {mailMsg&&<p className={mailMsgErr?'error':'success'} role={mailMsgErr?'alert':'status'} style={{margin:0}}>{mailMsg}</p>}
    </div>
    {smtp === false && !mail && <p className="card" role="status" style={{ padding: 14 }}>⚠️ No mail is connected yet, so test and order emails can't be delivered. Connect your store mail above — templates still save and preview normally.</p>}
    <div className="et-grid">
      <div className="card" style={{ padding: 10, display: 'grid', gap: 4 }}>
        {templates.map(t => <button key={t.key} type="button" aria-current={t.key===active||undefined} onClick={() => setActive(t.key)}
          style={{ textAlign: 'left', padding: '10px 12px', borderRadius: 10, border: 0, cursor: 'pointer', minHeight: 44,
            background: t.key === active ? 'rgba(163,230,53,.18)' : 'transparent', color: 'inherit' }}>
          <b>{t.label}</b>{!t.enabled && ' (off)'}
          {savedDrafts[t.key]&&JSON.stringify(draft(t))!==JSON.stringify(savedDrafts[t.key])&&<span> · unsaved</span>}
          <br /><small className="muted">{t.description}</small>
        </button>)}
        <hr style={{ width: '100%', opacity: .2 }} />
        <label>Brand colour<br /><input type="color" aria-label="Brand colour" style={{width:56,height:44}} value={accent} onChange={e => setAccent(e.target.value)} /></label>
        <label>Sender / brand name<br /><input className="input" value={fromName} maxLength={80} placeholder="Defaults to store name"
          onChange={e => setFromName(e.target.value)} style={{ width: '100%' }} /></label>
      </div>
      {cur && <div className="card" style={{ padding: 18 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(300px,100%),1fr))', gap: 18, alignItems: 'start' }}>
        <div style={{ display: 'grid', gap: 12 }}>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 44, cursor: 'pointer' }}>
          <input type="checkbox" style={{width:20,height:20}} checked={cur.enabled} onChange={e => patch({ enabled: e.target.checked })} />
          <b>Send this email automatically</b></label>
        <label>Subject<br /><input className="input" value={cur.subject} maxLength={200} onChange={e => patch({ subject: e.target.value })} style={{ width: '100%' }} /></label>
        <label>Message<br /><textarea className="input" ref={bodyRef} value={cur.body} rows={9} maxLength={8000} onChange={e => patch({ body: e.target.value })} style={{ width: '100%' }} /></label>
        <div><small className="muted">Insert variable at cursor: </small>
          {cur.variables.map(v => <button type="button" key={v} className="btn small" style={{ margin: '2px 4px 2px 0', minHeight: 44 }}
            onClick={() => insertVar(v)}>{`{{${v}}}`}</button>)}</div>
        {warnings.length > 0 && <div role="alert" style={{ padding: '10px 12px', borderRadius: 10,
          background: 'rgba(245,158,11,.14)', border: '1px solid rgba(245,158,11,.45)', fontSize: 14, display: 'grid', gap: 4 }}>
          {warnings.map(w => <span key={w}>⚠️ {w}</span>)}
        </div>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(220px,100%),1fr))', gap: 12 }}>
          <label>Button label<br /><input className="input" value={cur.ctaLabel} maxLength={60} onChange={e => patch({ ctaLabel: e.target.value })} style={{ width: '100%' }} /></label>
          <label>Button link<br /><input className="input" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={cur.ctaUrl} maxLength={500} onChange={e => patch({ ctaUrl: e.target.value })} style={{ width: '100%' }} /></label>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn primary" style={{minHeight:44}} disabled={busy||!dirty} onClick={async () => {
            const all: any = {}; templates.forEach(t => { all[t.key] = draft(t); });
            const sentState = {accent,fromName,templates:all};
            const d = await call(sentState, 'PUT');
            if (d) { setSnap(JSON.stringify(sentState));
              const newer = JSON.stringify(stateRef.current) !== JSON.stringify(sentState);
              ok('New emails will use these templates.' + (newer ? ' Newer edits are not saved yet.' : '')); doPreview(); }
          }}>{busy?'Saving…':'Save templates'}</button>
          <button className="btn" style={{minHeight:44}} disabled={busy} onClick={() => doPreview()}>Refresh preview</button>
          <button className="btn" style={{minHeight:44}} disabled={busy||!dirty} onClick={async()=>{
            if(tplActing.current)return;tplActing.current=true;
            try{
            if(!await confirm({title:'Discard unsaved template changes?',danger:true,
              description:'Every unsaved edit on this page goes back to the last saved version.',
              confirmLabel:'Discard changes',cancelLabel:'Keep editing'}))return;
            const atConfirm=JSON.stringify(stateRef.current);
            setBusy(true);try{const r=await fetch(api);const d=await r.json().catch(()=>null);const tpls=d&&(!('ok' in d)||d.ok===true)?normTemplates(d.templates):[];if(!r.ok||!tpls.length){fail(r.ok?'Reset could not be confirmed — your edits are unchanged.':humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Reset templates',dataSafe:'Your edits are unchanged.'}));return;}
             if(JSON.stringify(stateRef.current)!==atConfirm){fail('Reset stopped — edits typed just now were kept.');return;}
             const acc=/^#[0-9a-f]{6}$/i.test(str(d.accent))?d.accent:'#4d7c0f';
             setTemplates(tpls);setAccent(acc);setFromName(str(d.fromName));setSmtp(d.smtpConfigured===true);setSnap(JSON.stringify({accent:acc,fromName:str(d.fromName),templates:Object.fromEntries(tpls.map(t=>[t.key,draft(t)]))}));if(!tpls.some(x=>x.key===active))setActive(tpls[0]?.key||'');ok('Back to the last version.');}catch{fail(NETWORK_ERROR('Reset templates'));}finally{setBusy(false);}
            }finally{tplActing.current=false;}}}>Reset to last version</button>
          <SaveStatus dirty={dirty} busy={busy}/>
          <button className="btn" style={{minHeight:44}} disabled={busy} onClick={async () => {
            const d = await call({ action: 'test', key: cur.key, draft: draft(cur), accent, fromName });
            // dev:'false'/via:'ghost' read "sent to you" (next78).
            if (d && !(typeof d.dev === 'boolean'
              && ['store','platform','platform-fallback'].includes(d.via)
              && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(d.to||''))))
              fail('That test could not be confirmed — check your inbox and Settings → Notifications before sending another.');
            else if (d) ok(d.dev===true ? 'Test rendered, but no mail is connected so it was not delivered.' : `Test email sent to you${d.via === 'store' ? ' from your store mail' : d.via === 'platform-fallback' ? ' via Storvia platform mail — your store mail failed, reconnect it above' : ' via Storvia platform mail'}. See Settings → Notifications for the send log.`);
          }}>Send test to me</button>
        </div>
        {msg && <p className={msgErr?'error':'success'} role={msgErr?'alert':'status'}>{msg}</p>}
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
