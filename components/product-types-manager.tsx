'use client';
// Digital / bundles / subscriptions / preorders / memberships manager.
// Minimal text, one screen, every action hits the dashboard API.
import {useCallback, useEffect, useState} from 'react';
import CustomSelect from './custom-select';

const KINDS = [['physical', 'Physical'], ['digital', 'Digital download'], ['bundle', 'Bundle'], ['membership', 'Membership']];
const INTERVALS = ['day', 'week', 'month', 'year'];
const fmtDate = (d: any) => d ? new Date(d).toISOString().slice(0, 10) : '—';

export function ProductTypesManager({slug}: {slug: string}) {
  const [data, setData] = useState<any>(null);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const [productId, setProductId] = useState('');
  const load = useCallback(async () => {
    const r = await fetch(`/api/dashboard/${slug}/product-types`);
    const d = await r.json().catch(() => ({}));
    if (r.ok) { setData(d); if (!productId && d.products?.[0]) setProductId(d.products[0].id); }
    else setErr(d.error || 'Failed to load');
  }, [slug, productId]);
  useEffect(() => { load(); }, []); // eslint-disable-line
  async function act(body: any, okMsg = 'Saved') {
    setErr(''); setMsg('');
    const r = await fetch(`/api/dashboard/${slug}/product-types`, {method: 'POST',
      headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
    const d = await r.json().catch(() => ({}));
    if (r.ok) { setMsg(body.action === 'run-sweeps'
      ? `Renewals: ${d.renewed}, stock-skipped: ${d.skippedStock}, pre-orders released: ${d.released}, memberships expired: ${d.expiredMemberships}`
      : okMsg); await load(); }
    else setErr(d.error || 'Failed');
  }
  if (!data) return <div className="card" aria-busy="true">{err || 'Loading…'}</div>;
  const products = data.products || [];
  const prod = products.find((p: any) => p.id === productId);
  const titleOf = (id: string) => products.find((p: any) => p.id === id)?.title || id.slice(0, 8);
  const field = (label: string, node: any) => <div><label>{label}</label>{node}</div>;
  const input = (props: any) => <input className="input" {...props}/>;
  const select = (props: any, options: any[]) => (
    <CustomSelect className="input" {...props}>{options.map((o: any) =>
      <option key={o[0]} value={o[0]}>{o[1]}</option>)}</CustomSelect>);

  return <div style={{display: 'grid', gap: 18}}>
    {msg && <div className="success" role="status">{msg}</div>}
    {err && <div className="error" role="alert">{err}</div>}

    <section className="card">
      <h3 style={{marginTop: 0}}>Product type</h3>
      <div className="form-grid">
        {field('Product', select({value: productId, onChange: (e: any) => setProductId(e.target.value)},
          products.map((p: any) => [p.id, `${p.title} (${p.kind || 'physical'})`])))}
      </div>
      {prod && <form key={prod.id + prod.kind} onSubmit={e => { e.preventDefault();
          const f = new FormData(e.currentTarget);
          act({action: 'set-kind', productId: prod.id, kind: f.get('kind'),
            memberOnly: f.get('memberOnly') === 'on', membershipPlanId: f.get('membershipPlanId'),
            digitalDelivery: f.get('digitalDelivery'), preorderReleaseAt: f.get('preorderReleaseAt'),
            preorderDepositPercent: f.get('preorderDepositPercent')}); }}>
        <div className="form-grid">
          {field('Type', select({name: 'kind', defaultValue: prod.kind || 'physical'}, KINDS))}
          {field('Membership plan (membership type)', select({name: 'membershipPlanId', defaultValue: prod.membershipPlanId || ''},
            [['', '—'], ...(data.membershipPlans || []).filter((m: any) => m.active).map((m: any) => [m.id, m.name])]))}
          {field('Digital delivery', select({name: 'digitalDelivery', defaultValue: prod.digitalDelivery || 'on_payment'},
            [['on_payment', 'After payment'], ['immediate', 'Immediately']]))}
          {field('Pre-order release date (blank = none)', input({name: 'preorderReleaseAt', type: 'date',
            defaultValue: prod.preorderReleaseAt ? fmtDate(prod.preorderReleaseAt) : ''}))}
          {field('Pre-order deposit % now (blank = full)', input({name: 'preorderDepositPercent', type: 'number', min: 0, max: 100,
            defaultValue: prod.preorderDepositPercent ?? ''}))}
          <label className="row" style={{gap: 8, alignItems: 'center'}}>
            <input type="checkbox" name="memberOnly" defaultChecked={!!prod.memberOnly}/> Members only</label>
        </div>
        <button className="btn" style={{marginTop: 14}}>Save type</button>
        {prod.kind === 'bundle' && <span className="muted" style={{marginLeft: 12}}>
          Bundle stock: {data.bundleAvailability?.[prod.id] ?? '—'}</span>}
      </form>}
    </section>

    <section className="card">
      <h3 style={{marginTop: 0}}>Digital files</h3>
      <p className="muted">Private delivery links — buyers get a token link after payment, never this URL.</p>
      {(data.assets || []).map((a: any) => <p key={a.id} className="row between">
        <span>{titleOf(a.productId)} · {a.name}{a.downloadLimit ? ` · max ${a.downloadLimit}` : ''}{a.expiryDays ? ` · ${a.expiryDays}d` : ''}</span>
        <button className="btn danger small" onClick={() => act({action: 'delete-asset', id: a.id}, 'Removed')}>Remove</button></p>)}
      <form onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget);
          act({action: 'add-asset', productId, name: f.get('name'), url: f.get('url'),
            downloadLimit: f.get('downloadLimit'), expiryDays: f.get('expiryDays')}, 'File added'); e.currentTarget.reset(); }}>
        <div className="form-grid">
          {field('File name', input({name: 'name', required: true, placeholder: 'eBook PDF'}))}
          {field('Private https link', input({name: 'url', required: true, type: 'url', placeholder: 'https://…'}))}
          {field('Max downloads (blank = unlimited)', input({name: 'downloadLimit', type: 'number', min: 1}))}
          {field('Expiry days (blank = never)', input({name: 'expiryDays', type: 'number', min: 1}))}
        </div>
        <button className="btn secondary" style={{marginTop: 12}}>Add file to selected product</button>
      </form>
      {(data.grants || []).length > 0 && <><h4>Recent downloads</h4>
        {data.grants.slice(0, 10).map((g: any) => <p key={g.id} className="row between">
          <span>{g.email} · {titleOf(g.productId)} · left: {g.downloadsLeft ?? '∞'}{g.revokedAt ? ' · revoked' : ''}</span>
          {!g.revokedAt && <button className="btn danger small" onClick={() => act({action: 'revoke-grant', id: g.id}, 'Revoked')}>Revoke</button>}</p>)}</>}
    </section>

    <section className="card">
      <h3 style={{marginTop: 0}}>Bundle contents</h3>
      {(data.bundleItems || []).map((b: any) => <p key={b.id} className="row between">
        <span>{titleOf(b.bundleProductId)} ← {b.qty} × {titleOf(b.componentProductId)}</span>
        <button className="btn danger small" onClick={() => act({action: 'delete-bundle-item', id: b.id}, 'Removed')}>Remove</button></p>)}
      <form onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget);
          act({action: 'add-bundle-item', bundleProductId: productId,
            componentProductId: f.get('componentProductId'), qty: f.get('qty')}, 'Component added'); }}>
        <div className="form-grid">
          {field('Component product', select({name: 'componentProductId'},
            products.filter((p: any) => p.id !== productId).map((p: any) => [p.id, p.title])))}
          {field('Qty per bundle', input({name: 'qty', type: 'number', min: 1, max: 99, defaultValue: 1}))}
        </div>
        <button className="btn secondary" style={{marginTop: 12}}>Add to selected bundle</button>
      </form>
    </section>

    <section className="card">
      <h3 style={{marginTop: 0}}>Subscriptions</h3>
      <p className="muted">Subscribe &amp; save plans. Each cycle creates an order the buyer pays for — no automatic card charge.</p>
      {(data.plans || []).filter((p: any) => p.active).map((p: any) => <p key={p.id} className="row between">
        <span>{titleOf(p.productId)} · every {p.intervalCount} {p.interval}(s) · −{p.discountPercent}%{p.trialDays ? ` · ${p.trialDays}d trial` : ''}</span>
        <button className="btn danger small" onClick={() => act({action: 'delete-plan', id: p.id}, 'Plan off')}>Turn off</button></p>)}
      <form onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget);
          act({action: 'add-plan', productId, interval: f.get('interval'), intervalCount: f.get('intervalCount'),
            discountPercent: f.get('discountPercent'), trialDays: f.get('trialDays'),
            minCycles: f.get('minCycles'), maxCycles: f.get('maxCycles')}, 'Plan added'); e.currentTarget.reset(); }}>
        <div className="form-grid">
          {field('Every', input({name: 'intervalCount', type: 'number', min: 1, max: 24, defaultValue: 1}))}
          {field('Interval', select({name: 'interval', defaultValue: 'month'}, INTERVALS.map(i => [i, i])))}
          {field('Discount %', input({name: 'discountPercent', type: 'number', min: 0, max: 90, defaultValue: 10}))}
          {field('Free trial days', input({name: 'trialDays', type: 'number', min: 0, max: 90, defaultValue: 0}))}
          {field('Min cycles', input({name: 'minCycles', type: 'number', min: 0, defaultValue: 0}))}
          {field('Max cycles (blank = ongoing)', input({name: 'maxCycles', type: 'number', min: 1}))}
        </div>
        <button className="btn secondary" style={{marginTop: 12}}>Add plan to selected product</button>
      </form>
      <h4>Subscribers</h4>
      {(data.subscriptions || []).length === 0 && <p className="muted">None yet.</p>}
      {(data.subscriptions || []).map((s: any) => <p key={s.id} className="row between" style={{flexWrap: 'wrap', gap: 8}}>
        <span>{s.email} · {titleOf(s.productId)} · <span className="pill">{s.status}</span> · cycle {s.cyclesDone} · next {fmtDate(s.nextRenewalAt)}</span>
        <span className="row" style={{gap: 6}}>
          {s.status === 'active' && <button className="btn secondary small" onClick={() => act({action: 'subscription', id: s.id, op: 'pause'})}>Pause</button>}
          {s.status === 'paused' && <button className="btn secondary small" onClick={() => act({action: 'subscription', id: s.id, op: 'resume'})}>Resume</button>}
          {!['cancelled', 'expired'].includes(s.status) && <>
            <button className="btn secondary small" onClick={() => act({action: 'subscription', id: s.id, op: 'skip'})}>Skip</button>
            <button className="btn danger small" onClick={() => act({action: 'subscription', id: s.id, op: 'cancel'})}>Cancel</button></>}
        </span></p>)}
      <button className="btn" style={{marginTop: 10}} onClick={() => act({action: 'run-sweeps'})}>Run renewals now</button>
    </section>

    <section className="card">
      <h3 style={{marginTop: 0}}>Memberships</h3>
      <p className="muted">Create a plan, then set a product&apos;s type to Membership and link the plan — buyers join by buying it.</p>
      {(data.membershipPlans || []).filter((m: any) => m.active).map((m: any) => <p key={m.id} className="row between">
        <span>{m.name} · {m.price} / {m.intervalCount} {m.interval}(s) · member −{m.discountPercent}%</span>
        <button className="btn danger small" onClick={() => act({action: 'delete-membership-plan', id: m.id}, 'Plan off')}>Turn off</button></p>)}
      <form onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget);
          act({action: 'add-membership-plan', name: f.get('name'), price: f.get('price'),
            interval: f.get('interval'), intervalCount: f.get('intervalCount'),
            discountPercent: f.get('discountPercent')}, 'Plan added'); e.currentTarget.reset(); }}>
        <div className="form-grid">
          {field('Plan name', input({name: 'name', required: true, placeholder: 'Gold'}))}
          {field('Price', input({name: 'price', type: 'number', min: 0, step: 'any', required: true}))}
          {field('Every', input({name: 'intervalCount', type: 'number', min: 1, max: 24, defaultValue: 1}))}
          {field('Interval', select({name: 'interval', defaultValue: 'month'}, INTERVALS.map(i => [i, i])))}
          {field('Member discount %', input({name: 'discountPercent', type: 'number', min: 0, max: 90, defaultValue: 0}))}
        </div>
        <button className="btn secondary" style={{marginTop: 12}}>Add membership plan</button>
      </form>
      <h4>Members</h4>
      {(data.memberships || []).length === 0 && <p className="muted">None yet.</p>}
      {(data.memberships || []).map((m: any) => <p key={m.id} className="row between">
        <span>{m.email} · <span className="pill">{m.status}</span> · until {fmtDate(m.endsAt)}</span>
        {m.status === 'active' && <button className="btn danger small" onClick={() => act({action: 'membership', id: m.id, op: 'cancel'})}>Cancel</button>}</p>)}
    </section>

    <section className="card">
      <h3 style={{marginTop: 0}}>Pre-orders</h3>
      {(data.preorders || []).length === 0 && <p className="muted">None yet. Set a release date on a product above.</p>}
      {(data.preorders || []).map((r: any) => <p key={r.id} className="row between" style={{flexWrap: 'wrap', gap: 8}}>
        <span>{r.email} · {titleOf(r.productId)} · <span className="pill">{r.status}</span> · releases {fmtDate(r.releaseAt)}
          {r.balanceDue > 0 ? ` · balance ${r.currency} ${r.balanceDue}` : ''}</span>
        {['reserved', 'released'].includes(r.status) && <span className="row" style={{gap: 6}}>
          <button className="btn secondary small" onClick={() => act({action: 'preorder', id: r.id, op: 'fulfilled'})}>Fulfilled</button>
          <button className="btn danger small" onClick={() => act({action: 'preorder', id: r.id, op: 'cancelled'})}>Cancel</button></span>}
      </p>)}
    </section>
  </div>;
}
