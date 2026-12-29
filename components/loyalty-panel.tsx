'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import {humanError} from '@/lib/human-status';
import CustomSelect from './custom-select';
import {useConfirm} from './modal-drawer';
import {SaveStatus} from './save-status';
import {useUnsavedGuard} from './use-unsaved-guard';
import {NETWORK_ERROR} from '@/lib/human-status';

/** Merchant loyalty admin: liability, tiers, rules, manual adjust, ledger.
 *  Rendered on the Customers page when the Loyalty app is installed. */
export function LoyaltyPanel({ slug, currency }: { slug: string; currency: string }) {
  const [data, setData] = useState<any>(null);
  const [cfg, setCfg] = useState<any>(null);
  const [result, setResult] = useState<{zone:string;text:string;err?:boolean}|null>(null);
  const [adjust, setAdjust] = useState({ customerId: '', delta: '', reason: '' });
  const [busy, setBusy] = useState(false); const [cfgSnap, setCfgSnap] = useState(''); const [loadErr, setLoadErr] = useState(''); const confirm = useConfirm();
  const acting = useRef(false); const loadSeq = useRef(0);
  const cfgRef = useRef<any>(null); const adjustRef = useRef(adjust);
  useEffect(() => { cfgRef.current = cfg; }, [cfg]);
  useEffect(() => { adjustRef.current = adjust; }, [adjust]);
  const load = useCallback(async (keepCfg = false) => {
    const seq = ++loadSeq.current; // stale load must not land last
    try {
      const r = await fetch(`/api/dashboard/${slug}/loyalty`);
      const d = await r.json().catch(() => ({}));
      if (seq !== loadSeq.current) return;
      // Adjusting points reloads balances — it used to also overwrite
      // unsaved rule edits with the saved config, silently.
      if (r.ok && d?.ok !== false && d?.config) { setData(d); if (!keepCfg) { setCfg(d.config); setCfgSnap(JSON.stringify(d.config)); } setLoadErr(''); }
      else setLoadErr(humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Loading loyalty points'}));
    } catch { if (seq === loadSeq.current) setLoadErr(NETWORK_ERROR('Loading loyalty points')); }
  }, [slug]);
  useEffect(() => { load(); }, [load]);
  const cfgDirty0 = !!cfg && cfgSnap !== '' && JSON.stringify(cfg) !== cfgSnap;
  // Rule edits + a half-typed points adjustment used to vanish on any
  // sidebar click (no guard at all on this panel).
  useUnsavedGuard(cfgDirty0 || !!(adjust.customerId || adjust.delta || adjust.reason), 'loyalty changes');
  if (!data) return loadErr ? <section className="card" style={{ marginTop: 24 }} aria-label="Loyalty points">
    <h2 style={{ marginTop: 0 }}>Loyalty points</h2>
    <div className="error" role="alert">{loadErr}</div>
    <button className="btn secondary" style={{minHeight:44,marginTop:10}} onClick={() => load()}>Try again</button>
  </section> : null;
  // Result by the button tapped (rules vs adjust), not at the card top.
  async function post(body: any, okMsg: string, zone: string, held = false) {
    // Lock from first tap: busy state alone sent a double-tap twice.
    if (!held && acting.current) return false;
    if (!held) acting.current = true;
    const sentCfg = zone === 'rules' ? JSON.stringify(body.config) : '';
    setBusy(true); setResult(null);
    try {
      const r = await fetch(`/api/dashboard/${slug}/loyalty`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d?.ok === false) { setResult({zone,err:true,text:humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Loyalty update',dataSafe:'No points were changed.'})}); return false; }
      // Rules typed during the save stay dirty, not overwritten by reload.
      const newerCfg = zone === 'rules' && JSON.stringify(cfgRef.current) !== sentCfg;
      if (newerCfg) setCfgSnap(sentCfg);
      setResult({zone,text:newerCfg ? okMsg + ' Newer rule edits are not saved yet.' : okMsg});
      load(zone === 'adjust' ? cfgDirty0 : newerCfg); return true;
    } catch { setResult({zone,err:true,text:NETWORK_ERROR('Loyalty update') + ' No points were changed.'}); return false; }
    finally { setBusy(false); if (!held) acting.current = false; }
  }
  const cfgDirty = cfgDirty0;
  // Error belongs under its own field, not in one line under the grid
  // where five numbers make the culprit a guessing game.
  const cfgBad: { k: string; msg: string } | null = !cfg ? null :
    !(Number(cfg.earnPer) >= 1) ? { k: 'earnPer', msg: 'Must be at least 1 — blank or 0 would give points away.' } :
    !(Number(cfg.pointValue) >= 0.01) ? { k: 'pointValue', msg: 'Must be more than 0, or points are worth nothing at checkout.' } :
    !(Number(cfg.minRedeem) >= 1) ? { k: 'minRedeem', msg: 'Must be at least 1.' } :
    !(Number(cfg.maxRedeemPercent) >= 1 && Number(cfg.maxRedeemPercent) <= 100) ? { k: 'maxRedeemPercent', msg: 'Must be between 1 and 100.' } :
    !(Number(cfg.reviewPoints) >= 0) ? { k: 'reviewPoints', msg: 'Cannot be blank or below 0 (0 = off).' } : null;
  const cfgProblem = cfgBad?.msg || '';
  const num = (k: string, label: string) => (<>
    <input className="input" aria-label={label} type="number" step="any" min={0}
      aria-invalid={cfgBad?.k === k || undefined} aria-describedby={cfgBad?.k === k ? `loy-err-${k}` : undefined}
      value={cfg?.[k] ?? ''} style={{minHeight:48,fontSize:16}} onChange={e => { if (result?.zone === 'rules') setResult(null); setCfg({ ...cfg, [k]: e.target.value === '' ? '' : Number(e.target.value) }); }} />
    {cfgBad?.k === k && <p id={`loy-err-${k}`} role="alert" style={{color:'#b91c1c',fontWeight:650,margin:'6px 0 0',fontSize:13.5}}>{cfgBad.msg}</p>}
  </>);
  return (
    <section className="card" style={{ marginTop: 24 }} aria-label="Loyalty points">
      <h2 style={{ marginTop: 0 }}>Loyalty points</h2>
      <p className="muted">
        {data.outstandingPoints.toLocaleString()} points outstanding across {data.holders} customer(s) ·
        liability {currency} {Number(data.liability).toLocaleString()}
        {data.tiers && Object.keys(data.tiers).length
          ? ` · ${Object.entries(data.tiers).map(([t, n]) => `${t}: ${n}`).join(' · ')}` : ''}
      </p>
      <div className="form-grid">
        <div><label>Spend to earn 1 point ({currency})</label>{num('earnPer','Spend to earn 1 point')}</div>
        <div><label>Value of 1 point ({currency})</label>{num('pointValue','Value of 1 point')}</div>
        <div><label>Minimum points to redeem</label>{num('minRedeem','Minimum points to redeem')}</div>
        <div><label>Max % of order payable in points</label>{num('maxRedeemPercent','Max percent of order payable in points')}</div>
        <div><label>Points for a verified review (0 = off)</label>{num('reviewPoints','Points for a verified review')}</div>
      </div>
      {result?.zone==='rules' && <div className={result.err?'error':'success'} role={result.err?'alert':'status'} style={{marginTop:12}}>{result.text}</div>}
      <div className="row" style={{gap:10,marginTop:12,alignItems:'center',flexWrap:'wrap'}}>
      <button className="btn" style={{ minHeight: 48 }} disabled={busy || !cfgDirty || !!cfgProblem}
        onClick={() => post({ action: 'config', config: cfg }, 'Rules are live for new orders.', 'rules')}>
        {busy ? 'Saving…' : 'Save rules'}</button>
      <SaveStatus dirty={cfgDirty} busy={busy} dirtyLabel={cfgProblem ? 'Fix the marked rule first' : 'Unsaved rule changes'} />
      </div>
      {data.top?.length > 0 && <>
        <h3>Top balances</h3>
        <div className="form-grid">
          <div><label htmlFor="loy-customer">Customer</label>
            <CustomSelect id="loy-customer" className="input" style={{width:'100%',minHeight:44}} aria-label="Customer" value={adjust.customerId}
              onChange={e => { if (result?.zone === 'adjust') setResult(null); setAdjust({ ...adjust, customerId: e.target.value }); }}>
              <option value="">Choose…</option>
              {data.top.map((c: any) => (
                <option key={c.id} value={c.id}>{c.name} ({c.email}) — {c.points} pts · {c.tier}</option>))}
            </CustomSelect></div>
          <div><label htmlFor="loy-delta">Adjust (+ give / − take back)</label>
            <input id="loy-delta" className="input" style={{minHeight:44}} type="number" step="1" value={adjust.delta}
              onChange={e => { if (result?.zone === 'adjust') setResult(null); setAdjust({ ...adjust, delta: e.target.value }); }} /></div>
          <div><label htmlFor="loy-reason">Reason</label>
            <input id="loy-reason" className="input" style={{minHeight:44}} maxLength={200} value={adjust.reason}
              onChange={e => { if (result?.zone === 'adjust') setResult(null); setAdjust({ ...adjust, reason: e.target.value }); }} /></div>
        </div>
        <button className="btn secondary" style={{ marginTop: 12, minHeight: 44 }}
          disabled={busy || !adjust.customerId || !Number(adjust.delta)}
          onClick={async () => {
            if (acting.current) return; acting.current = true;
            try {
            const sent = { ...adjust };
            const who = data.top.find((c: any) => c.id === adjust.customerId);
            const delta = Math.trunc(Number(adjust.delta));
            if (!(await confirm({ title: `${delta > 0 ? 'Give' : 'Take back'} ${Math.abs(delta)} points ${delta > 0 ? 'to' : 'from'} ${who?.name || who?.email || 'this customer'}?`,
              description: `Their balance goes from ${who?.points ?? '?'} to ${(who?.points ?? 0) + delta} points.${(who?.points ?? 0) + delta < 0 ? ' That is below zero — they would owe points back before earning again.' : ''}${adjust.reason ? ` Reason: ${adjust.reason}` : ''}`,
              confirmLabel: delta > 0 ? 'Give points' : 'Take back points', cancelLabel: 'Cancel', danger: delta < 0 }))) return;
            if (await post({ customerId: sent.customerId, delta, reason: sent.reason }, 'Points adjusted.', 'adjust', true)) {
              // Next adjustment typed during the save stays, not cleared.
              if (JSON.stringify(adjustRef.current) === JSON.stringify(sent)) setAdjust({ customerId: '', delta: '', reason: '' });
              else setResult({zone:'adjust',text:'Points adjusted. The newer adjustment typed is not sent yet.'});
            }
            } finally { acting.current = false; }
          }}>
          Adjust points</button>
        {result?.zone==='adjust' && <div className={result.err?'error':'success'} role={result.err?'alert':'status'} style={{marginTop:12}}>{result.text}</div>}
        {!busy && (!adjust.customerId || !Number(adjust.delta)) &&
          <span role="status" style={{marginLeft:10,fontSize:13.5,fontWeight:650}}>{!adjust.customerId ? 'Choose a customer first' : 'Enter points to give (+) or take back (−)'}</span>}
      </>}
      {data.ledger?.length > 0 && <>
        <h3>Recent points activity</h3>
        {data.ledger.length > 15 && <p className="muted" role="status">Showing latest 15 of {data.ledger.length}.</p>}
        {data.ledger.slice(0, 15).map((l: any) => (
          <p key={l.id} className="row between" style={{ margin: '6px 0' }}>
            <span style={{overflowWrap:'anywhere'}}>{l.customer?.name || l.customer?.email || 'Customer'} · {String(l.reason||'').replace(/_/g,' ')}
              <span className="muted"> · {new Date(l.createdAt).toLocaleDateString()}</span></span>
            <b style={{ color: l.delta >= 0 ? '#65a30d' : '#dc2626' }}>
              {l.delta >= 0 ? '+' : ''}{l.delta} → {l.balanceAfter}</b>
          </p>))}
      </>}
    </section>
  );
}
