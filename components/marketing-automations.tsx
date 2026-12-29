'use client';
// Automations / flows panel (Newsletter page): welcome, abandoned series,
// win-back, post-purchase thank-you. Config saves to Store.settings.marketing
// via POST /api/dashboard/[slug]/marketing; "Run now" triggers one sweep.
import { useRef, useState } from 'react';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import { useRouter } from 'next/navigation';
import { FLOW_DEFS, type MarketingConfig, type FlowKey } from '@/lib/marketing-shared';
import { useConfirm } from './modal-drawer';
import { SaveStatus } from './save-status';
import { useUnsavedGuard } from './use-unsaved-guard';

export function MarketingAutomations({ slug, initial }: { slug: string; initial: MarketingConfig }) {
  const router = useRouter(); const confirm = useConfirm();
  const [cfg, setCfg] = useState<MarketingConfig>(initial);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [password, setPassword] = useState('');
  const [snap, setSnap] = useState(() => JSON.stringify(initial));
  const dirty = JSON.stringify(cfg) !== snap;
  const acting = useRef(false);
  const cfgRef = useRef(cfg); cfgRef.current = cfg;
  const passRef = useRef(''); passRef.current = password;
  // Flow edits + typed password used to vanish on any sidebar click.
  useUnsavedGuard(dirty || !!password, 'automation changes');
  const set = (key: FlowKey, patch: Partial<MarketingConfig[FlowKey]>) => {
    setMsg(''); setErr('');
    setCfg(c => ({ ...c, [key]: { ...c[key], ...patch } }));
  };

  async function post(body: any, tag: string, held = false) {
    if (!held && acting.current) return null;
    if (!held) acting.current = true;
    setBusy(tag); setMsg(''); setErr('');
    try {
      const r = await fetch(`/api/dashboard/${slug}/marketing`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d?.ok === false) { setErr(humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Save',dataSafe:'Nothing was changed or sent.'})); return null; }
      return d;
    } catch { setErr(NETWORK_ERROR(tag === 'run' ? 'Running automations' : 'Save automations')); return null; }
    finally { setBusy(''); if (!held) acting.current = false; }
  }
  const clearPassIfSame = (sent: string) => { if (passRef.current === sent) setPassword(''); };

  // Per-flow problem, shown inside that flow — one line at the top of the
  // card left the seller hunting which of four flows was wrong.
  const problemFor = (def: (typeof FLOW_DEFS)[number]) => { const f = cfg[def.key]; if (!f.enabled) return '';
    const dv = def.key === 'winback' ? f.delayHours / 24 : f.delayHours;
    if (def.key !== 'welcome' && !(dv >= def.minDelay && dv <= def.maxDelay))
      return `${def.delayLabel} must be between ${def.minDelay} and ${def.maxDelay}.`;
    if ((def.key === 'winback' || def.key === 'postPurchase') && (!f.subject.trim() || !f.body.trim()))
      return 'Subject and message cannot be blank — customers would get an empty email.';
    return ''; };
  const problem = FLOW_DEFS.map(problemFor).find(Boolean) || '';
  return <section className="card" style={{ marginTop: 20 }} aria-label="Automations">
    <h3 style={{ marginTop: 0 }}>Automations</h3>
    <p className="muted">Flows run on a daily sweep (and when you tap Run now). One marketing email per person per day, unsubscribed people are never emailed.</p>
    {FLOW_DEFS.map(def => {
      const f = cfg[def.key];
      const isDays = def.key === 'winback';
      const delayValue = f.delayHours < 0 ? '' : isDays ? Math.round(f.delayHours / 24) : f.delayHours;
      return <div key={def.key} style={{ borderTop: '1px solid var(--border,#e5e7eb)', padding: '14px 0' }}>
        <label className="row" style={{ gap: 10, alignItems: 'center', cursor: 'pointer', minHeight: 44 }}>
          <input type="checkbox" style={{width:20,height:20}} checked={f.enabled}
            onChange={e => set(def.key, { enabled: e.target.checked })} />
          <b>{def.label}</b>
        </label>
        <p className="muted" style={{ margin: '6px 0 10px' }}>{def.hint}</p>
        {f.enabled && def.key !== 'welcome' && <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
          <label>{def.delayLabel}
            <input className="input" aria-label={def.delayLabel} type="number" min={def.minDelay} max={def.maxDelay}
              style={{ width: 110, marginLeft: 8, minHeight: 44 }} value={delayValue}
              onChange={e => set(def.key, { delayHours: e.target.value === '' ? -1 : Number(e.target.value) * (isDays ? 24 : 1) })} />
          </label>
        </div>}
        {f.enabled && (def.key === 'winback' || def.key === 'postPurchase') && <>
          <label htmlFor={`flow-${def.key}-subject`}>Subject</label>
          <input id={`flow-${def.key}-subject`} className="input" value={f.subject}
            onChange={e => set(def.key, { subject: e.target.value })} />
          <label htmlFor={`flow-${def.key}-body`}>Message</label>
          <textarea id={`flow-${def.key}-body`} className="input" rows={4} value={f.body}
            onChange={e => set(def.key, { body: e.target.value })} />
          <p className="muted" style={{ fontSize: 12 }}>{'Variables: {{customer_name}}, {{store_name}}'}{def.key === 'postPurchase' ? ', {{order_number}}' : ''}</p>
        </>}
        {problemFor(def) && <p role="alert" style={{color:'#b91c1c',fontWeight:650,margin:'8px 0 0'}}>{problemFor(def)}</p>}
      </div>;
    })}
    <label htmlFor="flow-password" style={{ display: 'block', marginTop: 14 }}>
      Your password (required to save or run automations)</label>
    <input id="flow-password" className="input" type="password" autoComplete="current-password"
      value={password} onChange={e => { setMsg(''); setErr(''); setPassword(e.target.value); }}
      placeholder="Confirm with your password" />
    {msg && <div className="success" role="status" style={{marginTop:14}}>{msg}</div>}
    {err && <div className="error" role="alert" style={{marginTop:14}}>{err}</div>}
    <div className="row" style={{ gap: 12, marginTop: 8, flexWrap: 'wrap' }}>
      <button className="btn" style={{minHeight:48}} disabled={!!busy || !dirty || !password || !!problem}
        title={!password ? 'Enter your password above first' : !dirty ? 'Nothing to save' : undefined}
        onClick={async () => {
        const sentCfg = cfg, sentPass = password;
        const d = await post({ action: 'save', automations: sentCfg, password: sentPass }, 'save');
        if (d) {
          const saved = d.automations && typeof d.automations === 'object' ? d.automations : sentCfg;
          // Newer flow edits typed during the save stay dirty, not reverted.
          if (JSON.stringify(cfgRef.current) === JSON.stringify(sentCfg)) { setCfg(saved); setMsg('Flows are live on the daily sweep.'); }
          else setMsg('Flows saved — your newer edits are not saved yet.');
          setSnap(JSON.stringify(saved)); clearPassIfSame(sentPass); router.refresh(); }
      }}>{busy === 'save' ? 'Saving…' : 'Save automations'}</button>
      <button className="btn secondary" style={{minHeight:48}} disabled={!!busy || dirty || !password || !!problem}
        title={dirty ? 'Save first — Run uses your saved settings' : !password ? 'Enter your password above first' : undefined}
        onClick={async () => {
        if (acting.current) return; acting.current = true;
        try {
        const sentPass = password;
        if (!(await confirm({ title: 'Send due automation emails now?', description: 'Everyone due a welcome, abandoned-cart, win-back or thank-you email gets it right away. Sent emails cannot be taken back.', confirmLabel: 'Run and send', cancelLabel: 'Not now' }))) return;
        const d = await post({ action: 'run', password: sentPass }, 'run', true); if (d) clearPassIfSame(sentPass);
        if (d) { const r = d.result && typeof d.result === 'object' ? d.result : null;
          const n = (v: any) => Number.isFinite(Number(v)) ? Number(v) : 0;
          if (!r) setMsg('Ran just now — the sent count could not be confirmed. Check before running again.');
          else { const total = n(r.abandoned) + n(r.winback) + n(r.postPurchase);
          setMsg(total ? `Sent ${total} email${total===1?'':'s'}: ${n(r.abandoned)} abandoned-cart, ${n(r.winback)} win-back, ${n(r.postPurchase)} thank-you.` : 'Ran just now — nobody was due an email, so nothing was sent.'); } }
        } finally { acting.current = false; }
      }}>{busy === 'run' ? 'Running…' : 'Run flows now'}</button>
      <SaveStatus dirty={dirty} busy={busy === 'save'}
        dirtyLabel={problem ? 'Fix the marked flow first' : 'Unsaved changes — save before running'} />
      {!dirty && !password && <span role="status" style={{alignSelf:'center',fontSize:13.5,fontWeight:650}}>Enter your password to run</span>}
    </div>
  </section>;
}
