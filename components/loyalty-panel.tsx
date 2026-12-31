'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import {humanError} from '@/lib/human-status';
import CustomSelect from './custom-select';
import {useConfirm} from './modal-drawer';
import {SaveStatus} from './save-status';
import {useUnsavedGuard} from './use-unsaved-guard';
import {NETWORK_ERROR} from '@/lib/human-status';
import {panelDate} from './panel-date';

/** Merchant loyalty admin: liability, tiers, rules, manual adjust, ledger.
 *  Rendered on the Customers page when the Loyalty app is installed. */
export function LoyaltyPanel({ slug, currency, canManage = true }: { slug: string; currency: string; canManage?: boolean }) {
  // dec31-next121: loyalty POST (rules + adjust) is owner/admin-only;
  // staff see balances/ledger read-only, no form that always 403s.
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
      if (r.ok && d?.ok === true && d?.config && typeof d.config==='object') {
        // Corrupt counts/rows crashed or printed invented liability.
        // Caps: corrupt 1e21 liability/points printed as a number wall.
        const num=(v:any)=>typeof v==='number'&&Number.isFinite(v)?Math.min(1e12,Math.max(0,v)):0;
        const str=(v:any)=>typeof v==='string'?v:'';
        const rows=(v:any)=>{const seen=new Set<string>();return (Array.isArray(v)?v:[]).filter((x:any)=>{
          if(!x||typeof x!=='object'||typeof x.id!=='string'||seen.has(x.id))return false;seen.add(x.id);return true;});};
        const clean={...d,outstandingPoints:num(d.outstandingPoints),holders:Math.trunc(num(d.holders)),
          liability:num(d.liability),
          tiers:d.tiers&&typeof d.tiers==='object'&&!Array.isArray(d.tiers)
            ?Object.fromEntries(Object.entries(d.tiers).filter(([,n])=>typeof n==='number'&&Number.isFinite(n)&&n>=0).map(([t,n])=>[t,Math.min(1000000,Math.trunc(n as number))])) : {},
          top:rows(d.top).map((c:any)=>({...c,name:str(c.name),email:str(c.email),points:num(c.points),tier:str(c.tier)})),
          ledger:rows(d.ledger).map((l:any)=>{const dt=new Date(l.createdAt);return {...l,
            customer:l.customer&&typeof l.customer==='object'?{name:str(l.customer.name),email:str(l.customer.email)}:null,
            reason:str(l.reason),delta:typeof l.delta==='number'&&Number.isFinite(l.delta)?Math.max(-1e9,Math.min(1e9,Math.trunc(l.delta))):0,
            balanceAfter:num(l.balanceAfter),
            createdAt:isNaN(dt.getTime())||dt.getFullYear()>2100?'':l.createdAt};})};
        setData(clean); if (!keepCfg) { setCfg(d.config); setCfgSnap(JSON.stringify(d.config)); } setLoadErr(''); }
      else setLoadErr(humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Loading loyalty points'}));
    } catch { if (seq === loadSeq.current) setLoadErr(NETWORK_ERROR('Loading loyalty points')); }
  }, [slug]);
  useEffect(() => { load(); }, [load]);
  const cfgDirty0 = !!cfg && cfgSnap !== '' && JSON.stringify(cfg) !== cfgSnap;
  // Rule edits + a half-typed points adjustment used to vanish on any
  // sidebar click (no guard at all on this panel).
  useUnsavedGuard(canManage && (cfgDirty0 || !!(adjust.customerId || adjust.delta || adjust.reason)), 'loyalty changes');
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
      // Rules must echo the saved config, adjust the applied delta —
      // a no-echo 200 read "Rules are live" / "Points adjusted".
      // Echo identity (next77): a flipped config (earnPer 9999) still
      // read "Rules are live" and the reload ate the typed 200; an
      // applied:999 for a +10 adjust read "Points adjusted" and
      // cleared the form. Config fields must equal what was sent;
      // applied must be the sent delta (a take-back may floor at a
      // zero balance, so before/after must agree with it).
      const echoed=zone==='rules'
        ? d?.config&&typeof d.config==='object'
          &&['earnPer','pointValue','minRedeem','maxRedeemPercent','reviewPoints']
            .every(k=>typeof d.config[k]==='number'&&d.config[k]===Number(body.config?.[k]))
        : Number.isInteger(d?.applied)&&Number.isInteger(d?.before)&&Number.isInteger(d?.after)
          &&d.before>=0&&d.after===Math.max(0,d.before+body.delta)
          &&d.applied===d.after-d.before;
      if (!r.ok || d?.ok !== true || !echoed) { setResult({zone,err:true,text:r.ok&&d?.ok===true
        ?'This could not be confirmed — check the balances before trying again. Your typing is kept.'
        :humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Loyalty update',dataSafe:'No points were changed.'})}); return false; }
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
    !Number.isInteger(Number(cfg.minRedeem)) || Number(cfg.minRedeem) > 1000000 ? { k: 'minRedeem', msg: 'Whole points only, up to 1,000,000 — a fraction like 1.5 cannot save.' } :
    !(Number(cfg.maxRedeemPercent) >= 1 && Number(cfg.maxRedeemPercent) <= 100) ? { k: 'maxRedeemPercent', msg: 'Must be between 1 and 100.' } :
    !(Number(cfg.reviewPoints) >= 0) ? { k: 'reviewPoints', msg: 'Cannot be blank or below 0 (0 = off).' } :
    !Number.isInteger(Number(cfg.reviewPoints)) || Number(cfg.reviewPoints) > 10000 ? { k: 'reviewPoints', msg: 'Whole points only, up to 10,000 — a fraction like 1.5 cannot save.' } :
    Number(cfg.earnPer) > 1000000 ? { k: 'earnPer', msg: 'Up to 1,000,000 — a bigger number cannot save.' } :
    Number(cfg.pointValue) > 10000 ? { k: 'pointValue', msg: 'Up to 10,000 — a bigger number cannot save.' } : null;
  // Cross-field giveaway (next95): spend 100, earn a point worth 200 —
  // every order pays the customer back double. Saved silently before.
  const giveaway = !!cfg && Number(cfg.earnPer) >= 1 && Number(cfg.pointValue) >= Number(cfg.earnPer);
  const cfgProblem = cfgBad?.msg || '';
  const num = (k: string, label: string) => (<>
    <input id={`loy-${k}`} className="input" aria-label={label} type="number" onWheel={e=>e.currentTarget.blur()} step="any" min={0}
      aria-invalid={cfgBad?.k === k || undefined} aria-describedby={cfgBad?.k === k ? `loy-err-${k}` : undefined}
      value={cfg?.[k] ?? ''} style={{minHeight:48,fontSize:16}} onChange={e => { if (result?.zone === 'rules') setResult(null); setCfg((c:any)=>({ ...c, [k]: e.target.value === '' ? '' : Number(e.target.value) })); }} />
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
      {!canManage&&<p className="muted" role="status">Loyalty rules and point adjustments are owner/admin only — balances below are view-only.</p>}
      {canManage&&<>
      <div className="form-grid">
        <div><label htmlFor="loy-earnPer">Spend to earn 1 point ({currency})</label>{num('earnPer','Spend to earn 1 point')}</div>
        <div><label htmlFor="loy-pointValue">Value of 1 point ({currency})</label>{num('pointValue','Value of 1 point')}</div>
        <div><label htmlFor="loy-minRedeem">Minimum points to redeem</label>{num('minRedeem','Minimum points to redeem')}</div>
        <div><label htmlFor="loy-maxRedeemPercent">Max % of order payable in points</label>{num('maxRedeemPercent','Max percent of order payable in points')}</div>
        <div><label htmlFor="loy-reviewPoints">Points for a verified review (0 = off)</label>{num('reviewPoints','Points for a verified review')}</div>
      </div>
      {giveaway && <p role="alert" style={{color:'#b45309',fontWeight:700,margin:'12px 0 0'}}>⚠ A point is worth more than the spend that earns it ({currency} {Number(cfg.pointValue).toLocaleString()} back for every {currency} {Number(cfg.earnPer).toLocaleString()} spent) — customers would profit on every order. Check for a typing mistake.</p>}
      {result?.zone==='rules' && <div className={result.err?'error':'success'} role={result.err?'alert':'status'} style={{marginTop:12}}>{result.text}</div>}
      <div className="row" style={{gap:10,marginTop:12,alignItems:'center',flexWrap:'wrap'}}>
      <button className="btn" style={{ minHeight: 48 }} disabled={busy || !cfgDirty || !!cfgProblem}
        onClick={async () => { if (giveaway && !(await confirm({ title: 'Points worth more than the spend?', danger: true,
          description: `Spending ${currency} ${Number(cfg.earnPer).toLocaleString()} earns a point worth ${currency} ${Number(cfg.pointValue).toLocaleString()}. Customers profit on every order.`,
          confirmLabel: 'Save anyway', cancelLabel: 'Fix the numbers' }))) return;
          post({ action: 'config', config: cfg }, 'Rules are live for new orders.', 'rules'); }}>
        {busy ? 'Saving…' : 'Save rules'}</button>
      <SaveStatus dirty={cfgDirty} busy={busy} dirtyLabel={cfgProblem ? 'Fix the marked rule first' : 'Unsaved rule changes'} />
      </div></>}
      {data.top?.length > 0 && <>
        <h3>Top balances</h3>
        {!canManage&&data.top.map((c: any) => (
          <p key={c.id} className="row between" style={{ margin: '6px 0' }}>
            <span style={{overflowWrap:'anywhere'}}>{c.name} ({c.email})</span><b>{c.points} pts · {c.tier}</b></p>))}
        {canManage&&<>
        <div className="form-grid">
          <div><label htmlFor="loy-customer">Customer</label>
            <CustomSelect id="loy-customer" className="input" style={{width:'100%',minHeight:44}} aria-label="Customer" value={adjust.customerId}
              onChange={e => { if (result?.zone === 'adjust') setResult(null); setAdjust(a=>({ ...a, customerId: e.target.value })); }}>
              <option value="">Choose…</option>
              {data.top.map((c: any) => (
                <option key={c.id} value={c.id}>{c.name} ({c.email}) — {c.points} pts · {c.tier}</option>))}
            </CustomSelect></div>
          <div><label htmlFor="loy-delta">Adjust (+ give / − take back)</label>
            <input id="loy-delta" className="input" style={{minHeight:44}} type="number" onWheel={e=>e.currentTarget.blur()} step="1" value={adjust.delta}
              onChange={e => { if (result?.zone === 'adjust') setResult(null); setAdjust(a=>({ ...a, delta: e.target.value })); }} /></div>
          <div><label htmlFor="loy-reason">Reason</label>
            <input id="loy-reason" className="input" style={{minHeight:44}} maxLength={200} value={adjust.reason}
              onChange={e => { if (result?.zone === 'adjust') setResult(null); setAdjust(a=>({ ...a, reason: e.target.value })); }} /></div>
        </div>
        <button className="btn secondary" style={{ marginTop: 12, minHeight: 44 }}
          disabled={busy || !adjust.customerId || !Number.isInteger(Number(adjust.delta)) || !Number(adjust.delta) || Math.abs(Number(adjust.delta)) > 1000000}
          onClick={async () => {
            if (acting.current) return; acting.current = true;
            try {
            const sent = { ...adjust };
            const who = data.top.find((c: any) => c.id === adjust.customerId);
            const delta = Math.trunc(Number(adjust.delta));
            if (!(await confirm({ title: `${delta > 0 ? 'Give' : 'Take back'} ${Math.abs(delta)} points ${delta > 0 ? 'to' : 'from'} ${who?.name || who?.email || 'this customer'}?`,
              description: `Their balance goes from ${who?.points ?? '?'} to ${Math.max(0, (who?.points ?? 0) + delta)} points.${(who?.points ?? 0) + delta < 0 ? ` Balances stop at 0, so only ${who?.points ?? 0} of the ${Math.abs(delta)} can be taken back.` : ''}${adjust.reason ? ` Reason: ${adjust.reason}` : ''}`,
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
        {!busy && (!adjust.customerId || !Number(adjust.delta) || !Number.isInteger(Number(adjust.delta)) || Math.abs(Number(adjust.delta)) > 1000000) &&
          <span role="status" style={{marginLeft:10,fontSize:13.5,fontWeight:650}}>{!adjust.customerId ? 'Choose a customer first' : adjust.delta && (!Number.isInteger(Number(adjust.delta)) || Math.abs(Number(adjust.delta)) > 1000000) ? 'Whole points only, up to 1,000,000 — a fraction is not rounded for you' : 'Enter points to give (+) or take back (−)'}</span>}
        </>}
      </>}
      {data.ledger?.length > 0 && <>
        <h3>Recent points activity</h3>
        {data.ledger.length > 15 && <p className="muted" role="status">Showing latest 15 of {data.ledger.length}.</p>}
        {data.ledger.slice(0, 15).map((l: any) => (
          <p key={l.id} className="row between" style={{ margin: '6px 0' }}>
            <span style={{overflowWrap:'anywhere'}}>{l.customer?.name || l.customer?.email || 'Customer'} · {String(l.reason||'').replace(/_/g,' ')}
              <span className="muted"> · {panelDate(l.createdAt,undefined,'date unknown')}</span></span>
            <b style={{ color: l.delta >= 0 ? '#65a30d' : '#dc2626' }}>
              {l.delta >= 0 ? '+' : ''}{l.delta} → {l.balanceAfter}</b>
          </p>))}
      </>}
    </section>
  );
}
