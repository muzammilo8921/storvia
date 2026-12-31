'use client';
// Digital / bundles / subscriptions / preorders / memberships manager.
// Minimal text, one screen, every action hits the dashboard API.
import {cloneElement, useCallback, useEffect, useId, useRef, useState} from 'react';
import CustomSelect from './custom-select';
import {useConfirm} from './modal-drawer';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {useUnsavedGuard} from './use-unsaved-guard';
import {SaveStatus} from './save-status';
import {panelLabel} from './panel-label';
import {panelDate} from './panel-date';

const KINDS = [['physical', 'Physical'], ['digital', 'Digital download'], ['bundle', 'Bundle'], ['membership', 'Membership']];
const INTERVALS = ['day', 'week', 'month', 'year'];
const fmtDate = (d: any) => { const dt=new Date(d); return d&&!isNaN(dt.getTime())&&dt.getFullYear()<=2100 ? dt.toISOString().slice(0, 10) : '—'; };

export function ProductTypesManager({slug}: {slug: string}) {
  const [data, setData] = useState<any>(null);
  const [res, setRes] = useState<{section: string; msg: string; err: string} | null>(null);
  const [dirtySecs, setDirtySecs] = useState<Record<string, boolean>>({}); const dirty = Object.values(dirtySecs).some(Boolean); const markDirty = (sec: string) => { setDirtySecs(d => ({...d, [sec]: true})); setFerr(null);
    setRes(r => (r?.section === sec && r.msg ? null : r)); };
  const [ferr, setFerr] = useState<{id: string; msg: string} | null>(null);
  // Typed forms below are uncontrolled — sidebar leave used to discard
  // them silently; any form edit now arms the shared guard.
  useUnsavedGuard(dirty, 'product type changes');
  const [productId, setProductId] = useState('');
  const [busy, setBusy] = useState(false);
  // First-tap lock incl. confirms (busy state was stale same-tick).
  const acting = useRef(false); const loadSeq = useRef(0);
  const confirmDialog = useConfirm();
  const uid = useId().replace(/:/g,'');
  const load = useCallback(async (keepRes = false) => {
    const seq = ++loadSeq.current;
    try {
      const r = await fetch(`/api/dashboard/${encodeURIComponent(slug)}/product-types`);
      const d = await r.json().catch(() => ({}));
      if (seq !== loadSeq.current) return; // stale load cannot land last
      if (r.ok && Array.isArray(d.products)) {
        // Null rows / object titles / active:"FALSE" crashed sections
        // or showed a turned-off plan as live.
        const str=(v:any)=>typeof v==='string'?v:'';
        const num=(v:any)=>typeof v==='number'&&Number.isFinite(v)?v:0;
        const rows=(v:any)=>{const seen=new Set<string>();return (Array.isArray(v)?v:[]).filter((x:any)=>{
          if(!x||typeof x!=='object'||typeof x.id!=='string'||seen.has(x.id))return false;seen.add(x.id);return true;});};
        const date=(v:any)=>{const dt=new Date(v);return v&&!isNaN(dt.getTime())&&dt.getFullYear()<=2100?v:null;};
        const clean={...d,
          products:rows(d.products).map((p:any)=>({...p,title:str(p.title)||'Product',
            kind:['physical','digital','bundle','membership'].includes(p.kind)?p.kind:'physical',
            membershipPlanId:str(p.membershipPlanId),digitalDelivery:str(p.digitalDelivery),
            preorderReleaseAt:date(p.preorderReleaseAt),
            preorderDepositPercent:typeof p.preorderDepositPercent==='number'?p.preorderDepositPercent:null,
            memberOnly:p.memberOnly===true})),
          assets:rows(d.assets).map((a:any)=>({...a,productId:str(a.productId),name:str(a.name)||'File',
            downloadLimit:num(a.downloadLimit),expiryDays:num(a.expiryDays)})),
          grants:rows(d.grants).map((g:any)=>({...g,email:str(g.email),productId:str(g.productId),
            downloadsLeft:typeof g.downloadsLeft==='number'?g.downloadsLeft:null,revokedAt:date(g.revokedAt)})),
          bundleItems:rows(d.bundleItems).map((b:any)=>({...b,bundleProductId:str(b.bundleProductId),
            componentProductId:str(b.componentProductId),qty:Math.max(0,Math.trunc(num(b.qty)))})),
          plans:rows(d.plans).map((p:any)=>({...p,productId:str(p.productId),active:p.active===true,
            intervalCount:num(p.intervalCount),interval:str(p.interval),discountPercent:num(p.discountPercent),
            trialDays:num(p.trialDays)})),
          subscriptions:rows(d.subscriptions).map((s:any)=>({...s,email:str(s.email),productId:str(s.productId),
            status:str(s.status),cyclesDone:num(s.cyclesDone),nextRenewalAt:date(s.nextRenewalAt)})),
          membershipPlans:rows(d.membershipPlans).map((m:any)=>({...m,name:str(m.name)||'Plan',
            active:m.active===true,price:num(m.price),intervalCount:num(m.intervalCount),
            interval:str(m.interval),discountPercent:num(m.discountPercent)})),
          memberships:rows(d.memberships).map((m:any)=>({...m,email:str(m.email),status:str(m.status),
            endsAt:date(m.endsAt)})),
          preorders:rows(d.preorders).map((x:any)=>({...x,email:str(x.email),productId:str(x.productId),
            status:str(x.status),releaseAt:date(x.releaseAt),balanceDue:num(x.balanceDue),
            currency:str(x.currency)}))};
        setData(clean); if (!keepRes) setRes(null);
        if (!productId && clean.products[0]) setProductId(clean.products[0].id); }
      else setRes({section: 'load', msg: '', err: humanError({status: r.status, server: d.error, action: 'Load product types',
        permissionFrom: 'the store owner/admin', dataSafe: 'Nothing was changed.'})});
    } catch { if (seq === loadSeq.current) setRes({section: 'load', msg: '', err: NETWORK_ERROR('Load product types')}); }
  }, [slug, productId]);
  useEffect(() => { load(); }, []); // eslint-disable-line
  const SECTION: Record<string, string> = {'set-kind': 'type', 'add-asset': 'files',
    'delete-asset': 'files', 'revoke-grant': 'files', 'add-bundle-item': 'bundles',
    'delete-bundle-item': 'bundles', 'add-plan': 'subs', 'delete-plan': 'subs',
    subscription: 'subs', 'run-sweeps': 'subs', 'add-membership-plan': 'members',
    'delete-membership-plan': 'members', membership: 'members', preorder: 'preorders'};
  // Fractional counts (downloads 1.5, qty 1.5) were sent raw and
  // silently floored server-side (next91 probe): whole only, named.
  const wholeErr=(f:FormData,specs:[string,string,number,number,boolean][])=>{
    for(const [name,label,lo,hi,blankOk] of specs){
      const raw=String(f.get(name)??'').trim();
      if(!raw&&blankOk)continue;
      const n=Number(raw);
      if(!raw||!Number.isInteger(n)||n<lo||n>hi)
        return {name,msg:`${label} must be a whole number from ${lo} to ${hi}${blankOk?' (or blank)':''} — nothing was saved.`};}
    return null;};
  const failWhole=(form:HTMLFormElement,e:{name:string,msg:string})=>{
    const el=form.querySelector<HTMLInputElement>(`[name="${e.name}"]`);
    if(el?.id){setFerr({id:el.id,msg:e.msg});el.focus();}
    else{setRes({section:'load',msg:'',err:e.msg});el?.focus();}};
  async function act(body: any, okMsg = 'Saved.', confirmOpts?: any): Promise<boolean> {
    if (acting.current) return false; acting.current = true;
    try {
    if (confirmOpts && !(await confirmDialog(confirmOpts))) return false;
    const section = SECTION[body.action] || 'type';
    setBusy(true); setRes(null); setFerr(null);
    try {
      const r = await fetch(`/api/dashboard/${encodeURIComponent(slug)}/product-types`, {method: 'POST',
        headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
      const d = await r.json().catch(() => ({}));
      // Creates echo their row (set-kind: product; sweeps: counts;
      // delete/revoke/op actions are ok-only in the real API) — a
      // no-echo 200 read "File added" and reset the typed form.
      // Echo identity (next77): any string id passed — a ghost file
      // on another product / ghost membership plan read "added" and
      // reset the form, and sweep counts 999.5 were claimed. The
      // echoed row must name what was sent (server trims/clamps
      // mirrored); subscription echoes its row too (was ok-only here).
      const clampN=(v:any,lo:number,hi:number)=>Math.min(hi,Math.max(lo,Math.floor(Number(v)||0)));
      const pct=(v:any)=>Math.min(90,Math.max(0,Number(v)||0));
      const echoed=(()=>{
        const e=d?.product||d?.asset||d?.item||d?.plan||d?.subscription;
        switch(body.action){
          case 'run-sweeps':return ['renewed','skippedStock','released','expiredMemberships']
            .every(k=>Number.isInteger(d[k])&&d[k]>=0&&d[k]<=100000);
          case 'set-kind':return e?.id===body.productId&&e.kind===body.kind
            &&e.memberOnly===(body.memberOnly===true)
            &&e.membershipPlanId===(body.kind==='membership'?String(body.membershipPlanId||''):'')
            &&e.digitalDelivery===(body.digitalDelivery==='immediate'?'immediate':'on_payment')
            &&(body.preorderReleaseAt?String(e.preorderReleaseAt||'').slice(0,10)===String(body.preorderReleaseAt)
              :e.preorderReleaseAt==null)
            &&e.preorderDepositPercent===(body.preorderDepositPercent===''||body.preorderDepositPercent==null
              ?null:clampN(body.preorderDepositPercent,0,100));
          case 'add-asset':return typeof e?.id==='string'&&!!e.id&&e.productId===body.productId
            &&e.name===String(body.name||'').trim().slice(0,200)
            &&e.url===String(body.url||'').trim().slice(0,2000)
            &&e.downloadLimit===(body.downloadLimit?Math.max(1,Math.floor(Number(body.downloadLimit))):null)
            &&e.expiryDays===(body.expiryDays?Math.max(1,Math.floor(Number(body.expiryDays))):null);
          case 'add-bundle-item':return typeof e?.id==='string'&&!!e.id
            &&e.bundleProductId===body.bundleProductId&&e.componentProductId===body.componentProductId
            &&e.qty===clampN(Number(body.qty)||1,1,99);
          case 'add-plan':return typeof e?.id==='string'&&!!e.id&&e.productId===body.productId
            &&e.interval===body.interval&&e.intervalCount===clampN(Number(body.intervalCount)||1,1,24)
            &&e.discountPercent===pct(body.discountPercent)
            &&e.trialDays===clampN(body.trialDays,0,90)&&e.minCycles===clampN(body.minCycles,0,100)
            &&e.maxCycles===(body.maxCycles?Math.max(1,Math.floor(Number(body.maxCycles))):null);
          case 'add-membership-plan':return typeof e?.id==='string'&&!!e.id
            &&e.name===String(body.name||'').trim().slice(0,120)
            &&e.price===Math.max(0,Number(body.price)||0)&&e.interval===body.interval
            &&e.intervalCount===clampN(Number(body.intervalCount)||1,1,24)
            &&e.discountPercent===pct(body.discountPercent);
          case 'subscription':return e?.id===body.id
            &&(body.op==='pause'?e.status==='paused'
              :body.op==='resume'?['active','trialing'].includes(e.status)
              :body.op==='cancel'?e.status==='cancelled'
              :['active','trialing'].includes(e.status));
          default:return true;}})();
      if (r.ok && d?.ok === true && echoed) { setDirtySecs(d => ({...d, [section]: false}));
        // Remove/turn-off/cancel buttons unmount under focus.
        if(/^(delete-|revoke-|subscription|membership|preorder)/.test(body.action))
          setTimeout(()=>document.getElementById('pt-sec-'+section)?.focus(),60);
        const counts = [d.renewed, d.skippedStock, d.released, d.expiredMemberships];
        setRes({section, err: '', msg: body.action === 'run-sweeps'
        ? (counts.every(n => typeof n === 'number')
          ? `Done. Renewals: ${d.renewed}, skipped (no stock): ${d.skippedStock}, pre-orders released: ${d.released}, memberships expired: ${d.expiredMemberships}.`
          : 'Done — but the counts could not be confirmed. Reload before running again.')
        : okMsg}); await load(true); return true; }
      setRes({section, msg: '', err: r.ok&&d?.ok===true
        ? 'Saved could not be confirmed — reload before adding again. Your typing is kept.'
        : humanError({status: r.status, server: typeof d?.error==='string'?d.error:undefined, action: 'Save',
        permissionFrom: 'the store owner/admin', dataSafe: 'Nothing was changed.'})});
    } catch { setRes({section, msg: '', err: NETWORK_ERROR('Save') + ' Nothing was changed.'}); }
    finally { setBusy(false); }
    return false;
    } finally { acting.current = false; }
  }
  // Uncontrolled forms: form.reset() after a save ate the next entry
  // typed during it. Only reset when nothing newer was typed.
  const formSnap = (form: HTMLFormElement) =>
    JSON.stringify([...new FormData(form).entries()].map(([k, v]) => [k, String(v)]));
  const resetIfUnchanged = (form: HTMLFormElement, sent: string, section: string) => {
    if (formSnap(form) === sent) { form.reset(); return; }
    setDirtySecs(d => ({...d, [section]: true}));
    setRes({section, err: '', msg: 'Saved — your newer edits are not saved yet.'});
  };
  // Result in the section that was tapped, not one banner above all six.
  const secRes = (section: string) => res?.section === section && <>
    {res.msg && <div className="success" role="status">{res.msg}</div>}
    {res.err && <div className="error" role="alert">{res.err}</div>}</>;
  const fieldErr = (id: string) => ferr?.id === id &&
    <p id={id + '-err'} role="alert" style={{color: '#b91c1c', fontWeight: 650, fontSize: 13, margin: '4px 0 0'}}>{ferr.msg}</p>;
  const danger = (title: string, description: string, confirmLabel: string) =>
    ({title, description, danger: true, confirmLabel, cancelLabel: 'Keep it'});
  if (!data) return <div className="card" aria-busy={!res?.err}>{res?.err ? <><p role="alert" style={{marginTop:0}}>{res.err}</p><button type="button" className="btn secondary" style={{minHeight:44}} onClick={()=>load()}>Try again</button></> : 'Loading…'}</div>;
  const products = data.products || [];
  const prod = products.find((p: any) => p.id === productId);
  const titleOf = (id: string) => products.find((p: any) => p.id === id)?.title || (typeof id==='string'&&id?id.slice(0, 8):'Product');
  let fieldN = 0;
  const field = (label: string, node: any) => { const id = node.props.id || `${uid}-f${fieldN++}`;
    return <div><label htmlFor={id}>{label}</label>
      {cloneElement(node, {id, 'aria-invalid': ferr?.id === id || undefined,
        'aria-describedby': ferr?.id === id ? id + '-err' : undefined})}{fieldErr(id)}</div>; };
  const input = (props: any) => <input className="input" {...props}
    onWheel={props.type==='number'?(e:any)=>e.currentTarget.blur():undefined}
    inputMode={props.type==='number'?'numeric':props.inputMode}/>;
  const select = (props: any, options: any[]) => (
    <CustomSelect className="input" {...props}>{options.map((o: any) =>
      <option key={o[0]} value={o[0]}>{o[1]}</option>)}</CustomSelect>);

  return <div className="ptm" style={{display: 'grid', gap: 18}}
    onKeyDown={e=>{if(e.key==='Enter'&&!(e.nativeEvent as any)?.isComposing
      &&(e.target as HTMLElement).tagName==='INPUT'){e.preventDefault();
      (e.target as HTMLElement).closest('form')?.requestSubmit();}}}>
    <style>{`.ptm .btn{min-height:44px}.ptm p{overflow-wrap:anywhere}`}</style>

    <section className="card">
      <h3 id="pt-sec-type" tabIndex={-1} style={{marginTop: 0,outline:'none'}}>Product type</h3>{secRes('type')}
      {products.length === 0 && <p className="muted">No products yet — add a product first, then come back to set its type.</p>}
      <div className="form-grid">
        {field('Product', select({value: productId, onChange: async (e: any) => { const v = e.target.value;
          if (acting.current) return; acting.current = true;
          try {
          if (dirty && !(await confirmDialog({title: 'Discard unsaved changes?', danger: true,
            description: 'Switching product discards what you typed below.', confirmLabel: 'Discard', cancelLabel: 'Keep editing'}))) return;
          setDirtySecs({}); setProductId(v);
          } finally { acting.current = false; } }},
          products.map((p: any) => [p.id, `${p.title} (${p.kind || 'physical'})`])))}
      </div>
      {prod && <form key={prod.id + prod.kind} noValidate onChange={() => markDirty('type')} onSubmit={async e => { e.preventDefault();
          const form = e.currentTarget; const f = new FormData(form); const sent = formSnap(form);
          const we=wholeErr(f,[['preorderDepositPercent','Deposit %',0,100,true]]);
          if(we){failWhole(form,we);return;}
          if (await act({action: 'set-kind', productId: prod.id, kind: f.get('kind'),
            memberOnly: f.get('memberOnly') === 'on', membershipPlanId: f.get('membershipPlanId'),
            digitalDelivery: f.get('digitalDelivery'), preorderReleaseAt: f.get('preorderReleaseAt'),
            preorderDepositPercent: f.get('preorderDepositPercent')})
            && formSnap(form) !== sent) {
            setDirtySecs(d => ({...d, type: true}));
            setRes({section: 'type', err: '', msg: 'Saved — your newer edits are not saved yet.'});
          } }}>
        <div className="form-grid">
          {field('Type', select({name: 'kind', defaultValue: prod.kind || 'physical'}, KINDS))}
          {field('Membership plan (membership type)', select({name: 'membershipPlanId', defaultValue: prod.membershipPlanId || ''},
            [['', '—'], ...(data.membershipPlans || []).filter((m: any) => m.active).map((m: any) => [m.id, m.name])]))}
          {field('Digital delivery', select({name: 'digitalDelivery', defaultValue: prod.digitalDelivery || 'on_payment'},
            [['on_payment', 'After payment'], ['immediate', 'Immediately']]))}
          {field('Pre-order release date (blank = none)', input({name: 'preorderReleaseAt', type: 'date',
            defaultValue: prod.preorderReleaseAt ? fmtDate(prod.preorderReleaseAt) : ''}))}
          {field('Pre-order deposit % now (blank = full)', input({name: 'preorderDepositPercent', id:'pt-deposit', type: 'number', min: 0, max: 100,
            defaultValue: prod.preorderDepositPercent ?? ''}))}
          <label className="row" style={{gap: 8, alignItems: 'center', minHeight: 44, cursor: 'pointer'}}>
            <input type="checkbox" style={{width: 20, height: 20}} name="memberOnly" defaultChecked={!!prod.memberOnly}/> Members only</label>
        </div>
        <div style={{display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginTop: 14}}>
          <button className="btn" disabled={busy}>Save type</button>
          {dirty && <SaveStatus dirty busy={busy}/>}</div>
        {prod.kind === 'bundle' && <span className="muted" style={{marginLeft: 12}}>
          Bundle stock: {data.bundleAvailability?.[prod.id] ?? '—'}</span>}
      </form>}
    </section>

    <section className="card">
      <h3 id="pt-sec-files" tabIndex={-1} style={{marginTop: 0,outline:'none'}}>Digital files</h3>{secRes('files')}
      <p className="muted">Private delivery links — buyers get a token link after payment, never this URL.</p>
      {(data.assets || []).map((a: any) => <p key={a.id} className="row between">
        <span>{titleOf(a.productId)} · {a.name}{a.downloadLimit ? ` · max ${a.downloadLimit}` : ''}{a.expiryDays ? ` · ${a.expiryDays}d` : ''}</span>
        <button className="btn danger small" disabled={busy} onClick={() => act({action: 'delete-asset', id: a.id}, 'File removed.', danger('Remove this file?', 'Buyers who already paid keep their download link. New buyers will not get this file.', 'Remove file'))}>Remove</button></p>)}
      <form noValidate onChange={() => markDirty('files')} onSubmit={async e => { e.preventDefault(); const form = e.currentTarget; const f = new FormData(form);
          if (!String(f.get('name') || '').trim()) { setFerr({id: 'pt-file-name', msg: 'Give the file a name first — nothing was added.'}); document.getElementById('pt-file-name')?.focus(); return; }
          if (!/^https:\/\//.test(String(f.get('url') || '').trim())) { setFerr({id: 'pt-file-url', msg: 'Paste the full private https link — nothing was added.'}); document.getElementById('pt-file-url')?.focus(); return; }
          const we=wholeErr(f,[['downloadLimit','Max downloads',1,999999,true],['expiryDays','Expiry days',1,36500,true]]);
          if(we){failWhole(form,we);return;}
          const sent = formSnap(form);
          if (await act({action: 'add-asset', productId, name: f.get('name'), url: f.get('url'),
            downloadLimit: f.get('downloadLimit'), expiryDays: f.get('expiryDays')}, 'File added.')) resetIfUnchanged(form, sent, 'files'); }}>
        <div className="form-grid">
          {field('File name', input({name: 'name', id: 'pt-file-name', maxLength:200, placeholder: 'eBook PDF'}))}
          {field('Private https link', input({name: 'url', id: 'pt-file-url', type: 'url', inputMode:'url', autoCapitalize:'none', autoCorrect:'off', spellCheck:false, maxLength:2000, placeholder: 'https://…'}))}
          {field('Max downloads (blank = unlimited)', input({name: 'downloadLimit', id:'pt-dl-limit', type: 'number', min: 1}))}
          {field('Expiry days (blank = never)', input({name: 'expiryDays', id:'pt-expiry', type: 'number', min: 1}))}
        </div>
        <button className="btn secondary" disabled={busy} style={{marginTop: 12}}>Add file to selected product</button>
      </form>
      {(data.grants || []).length > 0 && <><h4>Recent downloads</h4>{data.grants.length > 10 && <p className="muted" role="status">Showing latest 10 of {data.grants.length}.</p>}
        {data.grants.slice(0, 10).map((g: any) => <p key={g.id} className="row between">
          <span>{g.email} · {titleOf(g.productId)} · left: {g.downloadsLeft ?? '∞'}{g.revokedAt ? ' · revoked' : ''}</span>
          {!g.revokedAt && <button className="btn danger small" disabled={busy} onClick={() => act({action: 'revoke-grant', id: g.id}, 'Download link revoked.', danger('Revoke this download link?', 'This buyer will not be able to download from that link again.', 'Revoke link'))}>Revoke</button>}</p>)}</>}
    </section>

    <section className="card">
      <h3 id="pt-sec-bundles" tabIndex={-1} style={{marginTop: 0,outline:'none'}}>Bundle contents</h3>{secRes('bundles')}
      {(data.bundleItems || []).map((b: any) => <p key={b.id} className="row between">
        <span>{titleOf(b.bundleProductId)} ← {b.qty} × {titleOf(b.componentProductId)}</span>
        <button className="btn danger small" disabled={busy} onClick={() => act({action: 'delete-bundle-item', id: b.id}, 'Component removed.', danger('Remove this component?', 'The bundle will no longer include it. Products themselves are not deleted.', 'Remove'))}>Remove</button></p>)}
      <form noValidate onChange={() => markDirty('bundles')} onSubmit={async e => { e.preventDefault(); const form = e.currentTarget; const f = new FormData(form);
          const we=wholeErr(f,[['qty','Qty per bundle',1,99,false]]);
          if(we){failWhole(form,we);return;}
          const sent = formSnap(form);
          if (await act({action: 'add-bundle-item', bundleProductId: productId,
            componentProductId: f.get('componentProductId'), qty: f.get('qty')}, 'Component added.')) resetIfUnchanged(form, sent, 'bundles'); }}>
        <div className="form-grid">
          {field('Component product', select({name: 'componentProductId'},
            products.filter((p: any) => p.id !== productId).map((p: any) => [p.id, p.title])))}
          {field('Qty per bundle', input({name: 'qty', id:'pt-bundle-qty', type: 'number', min: 1, max: 99, defaultValue: 1}))}
        </div>
        <button className="btn secondary" disabled={busy} style={{marginTop: 12}}>Add to selected bundle</button>
      </form>
    </section>

    <section className="card">
      <h3 id="pt-sec-subs" tabIndex={-1} style={{marginTop: 0,outline:'none'}}>Subscriptions</h3>{secRes('subs')}
      <p className="muted">Subscribe &amp; save plans. Each cycle creates an order the buyer pays for — no automatic card charge.</p>
      {(data.plans || []).filter((p: any) => p.active).map((p: any) => <p key={p.id} className="row between">
        <span>{titleOf(p.productId)} · every {p.intervalCount} {panelLabel(p.interval).toLowerCase()}(s) · −{p.discountPercent}%{p.trialDays ? ` · ${p.trialDays}d trial` : ''}</span>
        <button className="btn danger small" disabled={busy} onClick={() => act({action: 'delete-plan', id: p.id}, 'Plan turned off.', danger('Turn off this plan?', 'New shoppers cannot subscribe. Existing subscribers stay as they are.', 'Turn off'))}>Turn off</button></p>)}
      <form noValidate onChange={() => markDirty('subs')} onSubmit={async e => { e.preventDefault(); const form = e.currentTarget; const f = new FormData(form);
          const we=wholeErr(f,[['intervalCount','Every',1,24,false],['trialDays','Free trial days',0,90,false],
            ['minCycles','Min cycles',0,100,false],['maxCycles','Max cycles',1,9999,true]]);
          if(we){failWhole(form,we);return;}
          const sent = formSnap(form);
          if (await act({action: 'add-plan', productId, interval: f.get('interval'), intervalCount: f.get('intervalCount'),
            discountPercent: f.get('discountPercent'), trialDays: f.get('trialDays'),
            minCycles: f.get('minCycles'), maxCycles: f.get('maxCycles')}, 'Plan added.')) resetIfUnchanged(form, sent, 'subs'); }}>
        <div className="form-grid">
          {field('Every', input({name: 'intervalCount', id:'pt-sub-every', type: 'number', min: 1, max: 24, defaultValue: 1}))}
          {field('Interval', select({name: 'interval', defaultValue: 'month'}, INTERVALS.map(i => [i, panelLabel(i)])))}
          {field('Discount %', input({name: 'discountPercent', type: 'number', min: 0, max: 90, defaultValue: 10}))}
          {field('Free trial days', input({name: 'trialDays', id:'pt-sub-trial', type: 'number', min: 0, max: 90, defaultValue: 0}))}
          {field('Min cycles', input({name: 'minCycles', id:'pt-sub-min', type: 'number', min: 0, defaultValue: 0}))}
          {field('Max cycles (blank = ongoing)', input({name: 'maxCycles', id:'pt-sub-max', type: 'number', min: 1}))}
        </div>
        <button className="btn secondary" disabled={busy} style={{marginTop: 12}}>Add plan to selected product</button>
      </form>
      <h4>Subscribers</h4>
      {(data.subscriptions || []).length === 0 && <p className="muted">None yet.</p>}
      {(data.subscriptions || []).map((s: any) => <p key={s.id} className="row between" style={{flexWrap: 'wrap', gap: 8}}>
        <span>{s.email} · {titleOf(s.productId)} · <span className="pill">{panelLabel(s.status)}</span> · cycle {s.cyclesDone} · next {panelDate(s.nextRenewalAt)}</span>
        <span className="row" style={{gap: 6}}>
          {s.status === 'active' && <button className="btn secondary small" disabled={busy} onClick={() => act({action: 'subscription', id: s.id, op: 'pause'})}>Pause</button>}
          {s.status === 'paused' && <button className="btn secondary small" disabled={busy} onClick={() => act({action: 'subscription', id: s.id, op: 'resume'})}>Resume</button>}
          {!['cancelled', 'expired'].includes(s.status) && <>
            <button className="btn secondary small" disabled={busy} onClick={() => act({action: 'subscription', id: s.id, op: 'skip'})}>Skip</button>
            <button className="btn danger small" disabled={busy} onClick={() => act({action: 'subscription', id: s.id, op: 'cancel'}, 'Subscription cancelled.', danger('Cancel this subscription?', 'No more renewal orders will be created for this subscriber.', 'Cancel subscription'))}>Cancel</button></>}
        </span></p>)}
      <button className="btn" disabled={busy} style={{marginTop: 10}} onClick={() => act({action: 'run-sweeps'})}>Run renewals now</button>
    </section>

    <section className="card">
      <h3 id="pt-sec-members" tabIndex={-1} style={{marginTop: 0,outline:'none'}}>Memberships</h3>{secRes('members')}
      <p className="muted">Create a plan, then set a product&apos;s type to Membership and link the plan — buyers join by buying it.</p>
      {(data.membershipPlans || []).filter((m: any) => m.active).map((m: any) => <p key={m.id} className="row between">
        <span>{m.name} · {m.price} / {m.intervalCount} {panelLabel(m.interval).toLowerCase()}(s) · member −{m.discountPercent}%</span>
        <button className="btn danger small" disabled={busy} onClick={() => act({action: 'delete-membership-plan', id: m.id}, 'Plan turned off.', danger('Turn off this membership plan?', 'New shoppers cannot join. Existing members keep access until their end date.', 'Turn off'))}>Turn off</button></p>)}
      <form noValidate onChange={() => markDirty('members')} onSubmit={async e => { e.preventDefault(); const form = e.currentTarget; const f = new FormData(form);
          if (!String(f.get('name') || '').trim()) { setFerr({id: 'pt-plan-name', msg: 'Give the plan a name first — nothing was added.'}); document.getElementById('pt-plan-name')?.focus(); return; }
          if (f.get('price') === '' || Number(f.get('price')) < 0 || Number(f.get('price')) > 10000000) { setFerr({id: 'pt-plan-price', msg: 'Enter a plan price up to 10,000,000 — nothing was added.'}); document.getElementById('pt-plan-price')?.focus(); return; }
          const we=wholeErr(f,[['intervalCount','Every',1,24,false]]);
          if(we){failWhole(form,we);return;}
          const sent = formSnap(form);
          if (await act({action: 'add-membership-plan', name: f.get('name'), price: f.get('price'),
            interval: f.get('interval'), intervalCount: f.get('intervalCount'),
            discountPercent: f.get('discountPercent')}, 'Plan added.')) resetIfUnchanged(form, sent, 'members'); }}>
        <div className="form-grid">
          {field('Plan name', input({name: 'name', id: 'pt-plan-name', maxLength:120, placeholder: 'Gold'}))}
          {field('Price', input({name: 'price', id: 'pt-plan-price', type: 'number', min: 0, step: 'any'}))}
          {field('Every', input({name: 'intervalCount', id:'pt-member-every', type: 'number', min: 1, max: 24, defaultValue: 1}))}
          {field('Interval', select({name: 'interval', defaultValue: 'month'}, INTERVALS.map(i => [i, panelLabel(i)])))}
          {field('Member discount %', input({name: 'discountPercent', type: 'number', min: 0, max: 90, defaultValue: 0}))}
        </div>
        <button className="btn secondary" disabled={busy} style={{marginTop: 12}}>Add membership plan</button>
      </form>
      <h4>Members</h4>
      {(data.memberships || []).length === 0 && <p className="muted">None yet.</p>}
      {(data.memberships || []).map((m: any) => <p key={m.id} className="row between">
        <span>{m.email} · <span className="pill">{panelLabel(m.status)}</span> · until {panelDate(m.endsAt)}</span>
        {m.status === 'active' && <button className="btn danger small" disabled={busy} onClick={() => act({action: 'membership', id: m.id, op: 'cancel'}, 'Membership cancelled.', danger('Cancel this membership?', 'This member loses member access straight away.', 'Cancel membership'))}>Cancel</button>}</p>)}
    </section>

    <section className="card">
      <h3 id="pt-sec-preorders" tabIndex={-1} style={{marginTop: 0,outline:'none'}}>Pre-orders</h3>{secRes('preorders')}
      {(data.preorders || []).length === 0 && <p className="muted">None yet. Set a release date on a product above.</p>}
      {(data.preorders || []).map((r: any) => <p key={r.id} className="row between" style={{flexWrap: 'wrap', gap: 8}}>
        <span>{r.email} · {titleOf(r.productId)} · <span className="pill">{panelLabel(r.status)}</span> · releases {panelDate(r.releaseAt)}
          {r.balanceDue > 0 ? ` · balance ${r.currency} ${r.balanceDue}` : ''}</span>
        {['reserved', 'released'].includes(r.status) && <span className="row" style={{gap: 6}}>
          <button className="btn secondary small" disabled={busy} onClick={() => act({action: 'preorder', id: r.id, op: 'fulfilled'})}>Fulfilled</button>
          <button className="btn danger small" disabled={busy} onClick={() => act({action: 'preorder', id: r.id, op: 'cancelled'}, 'Pre-order cancelled.', danger('Cancel this pre-order?', 'The reservation is released. Any deposit refund is handled from the order.', 'Cancel pre-order'))}>Cancel</button></span>}
      </p>)}
    </section>
  </div>;
}
