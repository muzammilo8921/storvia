'use client';
import {useEffect, useState} from 'react';
import {currencyExponent} from '@/lib/markets';
import {isOffValue} from '@/lib/validation'; // dec30-next83: ok:'false' zinda subscription dikhata tha // dec29-next55 JPY/KWD exponent
// Shopper subscription page (silent7): Roman labels, Rs whole numbers,
// readable dates, busy-lock so a double-tap cannot pause+cancel, and a
// two-step confirm before cancel — one accidental tap used to cancel
// instantly with no way back shown.
const STATUS: Record<string, string> = {
  active: 'Chal rahi hai', trialing: 'Trial chal raha hai', paused: 'Ruki hui hai',
  cancelled: 'Cancel ho gayi', expired: 'Muddat khatam', pending_payment: 'Payment ka intezar hai',
  on_hold: 'Ruki hui hai — store se rabta karein',
};
const INTERVAL: Record<string, string> = {day: 'din', week: 'hafta', month: 'mahina', year: 'saal'};
const fmtDate = (v: any) => { const d = v ? new Date(v) : null; return d && !isNaN(+d) ? d.toLocaleDateString('en-GB', {day: 'numeric', month: 'short', year: 'numeric'}) : 'tareekh store se pooch lein'; }; // dec29-next73: Invalid Date English jhoot tha
const fmtMoney = (n: any, cur: string) => /^(rs|pkr)$/i.test(String(cur || '').trim())
  ? `Rs ${Math.round(Number(n || 0)).toLocaleString('en-PK')}` : `${cur} ${Number(n || 0).toLocaleString('en-PK', {maximumFractionDigits: currencyExponent(cur)})}`; // dec30-next104: phone language qeemat/tareekh ke digits badal deti thi (Rs 120.000 / Arabic digits), receipt se mismatch + hydration
const btn = {minHeight: 52, justifyContent: 'center'} as const;

export function SubscriptionManage({slug: rawSlug, token: rawToken}: {slug: string; token: string}) {
  const slug = typeof rawSlug === 'string' ? rawSlug : '';
  const token = typeof rawToken === 'string' ? rawToken : '';
  const [sub, setSub] = useState<any>(null);
  const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const [confirmCancel, setConfirmCancel] = useState<'' | 'cancel' | 'cancel_at_period_end'>('');
  useEffect(() => {
    fetch(`/api/s/${encodeURIComponent(slug)}/subscriptions?token=${encodeURIComponent(token)}`)
      .then(r => r.json().then(d => ({ok: r.ok, d, status: r.status})))
      .then(({ok, d, status}: any) => ok && !isOffValue(d?.ok) && d.subscription && typeof d.subscription.status === 'string' && typeof d.subscription.title === 'string' && d.subscription.title ? setSub({...d.subscription,cancelAtPeriodEnd:d.subscription.cancelAtPeriodEnd===true}) // dec30-next78 object title crash, 'false' string cancel jhoot
        : ok ? setErr('Subscription check tay nahi hui — link kharab nahi hai. Kuch dair baad yehi link dobara kholein; is se koi order ya payment nahi banta.')
        // dec29-next58: 429 par link theek hai, sirf rukna hai
        : setErr(status === 429 ? 'Bohat zyada koshish ho gayi hai — kuch minute ruk kar yehi link dobara kholein, link kharab nahi hai.'
          // dec29-next64: 5xx par link kharab kehna jhoot tha — link theek hai
          : status >= 500 ? 'Store ki taraf se masla hai — subscription abhi khul nahi saki, link kharab nahi hai. Kuch dair baad yehi link dobara kholein; is se koi order ya payment nahi banta.'
          : 'Ye link nahi chal raha — email wala link dobara kholein, ya store se rabta karein.'))
      .catch(() => setErr('Internet ka masla lagta hai — page dobara kholein.'));
  }, [slug, token]);
  async function act(op: string) {
    if (busy) return;
    setBusy(op); setErr(''); setMsg('');
    try {
      const r = await fetch(`/api/s/${encodeURIComponent(slug)}/subscriptions`, {method: 'POST',
        headers: {'Content-Type': 'application/json'}, body: JSON.stringify({token, op})});
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.ok === true && d.subscription && typeof d.subscription.status === 'string' && typeof d.subscription.title === 'string' && d.subscription.title) { setSub({...d.subscription,cancelAtPeriodEnd:d.subscription.cancelAtPeriodEnd===true}); setMsg('Ho gaya — tabdeeli save ho gayi hai.'); setConfirmCancel(''); }
      else if (r.ok) { setErr(`${sub?.title ? `“${sub.title}” ` : ''}ki tabdeeli tay nahi hai — save ho bhi sakti hai aur nahi bhi, paisay nahi katay. Page dobara khol kar halat check karein, phir hi dobara dabayein.`); } // dec29-next69: khaali echo par hamesha loading
      else {
        // dec29-next58: wajah naam ke saath — generic "dobara koshish" min-cycles/
        // already-cancel/store-band par hamesha fail wala loop tha.
        const e = String(d.error || ''); const item = sub?.title ? `“${sub.title}” ` : '';
        const minM = e.match(/Minimum (\d+) cycles — (\d+) done/); const alreadyM = e.match(/already (cancelled|expired)/);
        setErr(r.status === 429 ? `${item}par bohat zyada koshish ho gayi hai — kuch minute ruk kar dobara try karein. Kuch save nahi hua, paisay nahi katay.`
          : minM ? `${item}abhi cancel nahi ho sakti — kam se kam ${minM[1]} dafa ka waada hai, ${minM[2]} ho chuki hain. Pehle cancel karna ho to store se rabta karein.`
          : alreadyM ? `${item}pehle se ${alreadyM[1] === 'cancelled' ? 'cancel' : 'khatam'} hai — agla order nahi banega, aur kuch nahi karna.`
          : /already/.test(e) ? `${item}ki halat pehle se waisi hai — page dobara khol kar taaza halat dekhein.`
          : /temporarily unavailable/.test(e) ? `Store abhi band hai, is liye ${item}ki tabdeeli nahi hui — kuch save nahi hua. Store khulne par dobara try karein ya store se rabta karein.`
          : r.status === 409 || /just changed/.test(e) ? `${item}abhi abhi badal gayi hai — page dobara khol kar taaza halat dekhein, phir faisla karein.`
          : /cannot be paused/.test(e) ? `${item}abhi roki nahi ja sakti — halat page par dekh lein, ya store se rabta karein.`
          : /cannot be resumed/.test(e) ? `${item}dobara chalayi nahi ja sakti — store se rabta karein.`
          : /Only an active/.test(e) ? `${item}ka agla order sirf chalti hui subscription mein chhoda ja sakta hai.`
          : r.status === 404 ? 'Ye link nahi chal raha — email wala link dobara kholein, ya store se rabta karein.'
          // dec29-next64: 5xx par "kuch save nahi hua" tay jhoot tha
          : r.status >= 500 ? `${item}ki tabdeeli tay nahi hai — save ho bhi sakti hai aur nahi bhi, paisay nahi katay. Page dobara khol kar halat check karein, phir hi dobara dabayein.`
          : `${item}ki ye tabdeeli nahi ho saki — kuch save nahi hua, paisay nahi katay. Dobara koshish karein, ya store se rabta karein.`);
      }
    } catch { setErr('Internet ka masla lagta hai — tabdeeli save ho bhi sakti hai aur nahi bhi. Page dobara khol kar halat check karein, phir hi dobara dabayein.'); } // dec29-next58
    setBusy('');
  }
  const exits = <div className="row" style={{flexWrap: 'wrap', gap: 8, marginTop: 14}}>
    <a className="btn" style={{...btn, alignItems: 'center', display: 'inline-flex'}} href={`/s/${encodeURIComponent(slug)}/shop`}>Shopping karein</a>
    <a className="btn secondary" style={{...btn, alignItems: 'center', display: 'inline-flex'}} href={`/s/${encodeURIComponent(slug)}/track`}>Order track karein</a>
    <a className="btn secondary" style={{...btn, alignItems: 'center', display: 'inline-flex'}} href={`/s/${encodeURIComponent(slug)}`}>Store par wapas</a>
  </div>;
  if (err && !sub) return <div className="card" style={{maxWidth: 560, margin: '0 auto'}}><div className="error" role="alert">{err}</div>{exits}</div>;
  if (!sub) return <div className="card" style={{maxWidth: 560, margin: '0 auto'}} aria-busy="true">Subscription khul rahi hai…</div>;
  const dead = ['cancelled', 'expired'].includes(sub.status);
  // dec29-next42: server truth — renewal sweep + skip only run for
  // active/trialing; pause is rejected for pending/on_hold; a paused
  // sub never reaches its cancel-at-period-end date; resume clears
  // that flag; cancel is rejected until minCycles are done. The page
  // promised "Agla order: <date>" + every button in all those states.
  const live = ['active', 'trialing'].includes(sub.status);
  const paused = sub.status === 'paused';
  const waiting = ['pending_payment', 'on_hold'].includes(sub.status);
  const known = sub.status in STATUS; // dec30-next83: anjaan halat par ruki-hui + cancel button jhoot tha
  // dec29-next73: corrupt echo (negative qeemat, 2.5 cheezein, har -3
  // mahina, cycles max se zyada) kul rakam ka jhoot tha — sane values hi.
  const saneInt = (v: any, min: number) => Number.isInteger(v) && v >= min ? v : null;
  const qty = saneInt(sub.quantity, 1) ?? 1;
  const unit = typeof sub.unitPrice === 'number' && Number.isFinite(sub.unitPrice) && sub.unitPrice >= 0 ? sub.unitPrice : null;
  const kul = unit === null ? null : unit * qty;
  const minCycles = saneInt(sub.minCycles, 0) ?? 0;
  const maxCycles = saneInt(sub.maxCycles, 0) ?? 0;
  const cyclesDone = Math.min(saneInt(sub.cyclesDone, 0) ?? 0, maxCycles > 0 ? maxCycles : Number.MAX_SAFE_INTEGER);
  const cancelBlocked = minCycles > 0 && cyclesDone < minCycles;
  const intervalCount = saneInt(sub.intervalCount, 1) ?? 1;
  const every = `har ${intervalCount > 1 ? `${intervalCount} ` : ''}${INTERVAL[sub.interval] || 'dafa'}`;
  const cur = typeof sub.currency === 'string' && sub.currency.trim() ? sub.currency.trim().slice(0, 12) : 'Rs';
  return <div className="card" style={{maxWidth: 560, margin: '0 auto'}}>
    <h2 style={{marginTop: 0, overflowWrap: 'anywhere'}}>{sub.title}</h2>
    {msg && <div className="success" role="status">{msg}</div>}
    {err && <div className="error" role="alert">{err}</div>}
    <p>Halat: <span className="pill">{STATUS[sub.status] || 'Halat store se pooch lein'}</span>
      {sub.cancelAtPeriodEnd && !dead ? ' · muddat par cancel tay hai' : ''}</p>
    <p>{sub.status === 'trialing'
      ? <>Trial mein paisay nahi hain — trial ke baad {every} cheezon ka kul <b>{kul === null ? 'qeemat store se pooch lein' : fmtMoney(kul, cur)}</b></>
      : <>{every.charAt(0).toUpperCase() + every.slice(1)} cheezon ka kul <b>{kul === null ? 'qeemat store se pooch lein' : fmtMoney(kul, cur)}</b></>}
      {qty > 1 && unit !== null ? ` (${fmtMoney(unit, cur)} × ${qty} cheezein)` : ''} <span className="muted">(delivery / tax / COD fee ho to har order par alag lagega)</span></p>
    {live && !sub.cancelAtPeriodEnd && <p>{sub.status === 'trialing'
      ? `Trial ${fmtDate(sub.nextRenewalAt && sub.trialEndsAt && new Date(sub.nextRenewalAt) > new Date(sub.trialEndsAt) ? sub.nextRenewalAt : (sub.trialEndsAt || sub.nextRenewalAt))} tak hai — us ke baad pehla paisay wala order banega.`
      : `Agla order: ${fmtDate(sub.nextRenewalAt)}`}</p>}
    {live && sub.cancelAtPeriodEnd && <p role="status"><b>{fmtDate(sub.nextRenewalAt)} par subscription band ho jayegi</b> — us din naya order nahi banega. Rok kar dobara chalaya to ye muddat wala cancel hat jayega, phir dobara cancel karna hoga.</p>}
    {paused && <p role="status">Ruki hui hai — <b>agla order nahi banega</b> jab tak aap dobara na chalayein.{sub.cancelAtPeriodEnd ? ' Muddat wala cancel ruki hui halat mein nahi lagega; dobara chalane par wo hat jayega — band karna hai to abhi cancel kar dein.' : ''}</p>}
    {!known && <p role="status">Is subscription ki halat yahan tay nahi ho rahi — koi button dabane se pehle store se pooch lein. Paisay nahi katay.</p>}
    {waiting && <p role="status">{sub.status === 'pending_payment'
      ? 'Payment confirm hone ke baad hi subscription chalegi — abhi agla order tay nahi hai.'
      : 'Abhi ruki hui hai aur agla order tay nahi hai — store se rabta karein.'}</p>}
    {maxCycles > 0 && !dead && <p className="muted">Kul {maxCycles} dafa tak hai — {cyclesDone} ho chuki hain.</p>}
    {cancelBlocked && !dead && <p role="status" style={{color: '#b45309', fontWeight: 600}}>Kam se kam {minCycles} dafa ka waada hai — {cyclesDone} ho chuki hain, is liye abhi cancel nahi ho sakti. Pehle cancel karna ho to store se rabta karein.</p>}
    {/* dec29-next64: band/pending par har-dafa-order zinda wada tha */}
    {!dead && !waiting && <p className="muted">Har dafa ek order ban jata hai jo aap store ke tareeqay se pay karte hain. Card se khud paisay nahi katte.</p>}
    {dead && <p className="muted">Ab is subscription ka koi naya order nahi banega aur paisay nahi katengay.</p>}
    {!dead && known && !confirmCancel && <div className="row" style={{flexWrap: 'wrap', gap: 8}}>
      {paused
        ? <button className="btn" style={btn} disabled={!!busy} onClick={() => act('resume')}>{busy === 'resume' ? 'Chal rahi hai…' : 'Dobara chalayein'}</button>
        : live
          ? <button className="btn secondary" style={btn} disabled={!!busy} onClick={() => act('pause')}>{busy === 'pause' ? 'Rok rahe hain…' : 'Kuch dair rokein'}</button>
          : null}
      {live && <button className="btn secondary" style={btn} disabled={!!busy} onClick={() => act('skip')}>{busy === 'skip' ? 'Chhor rahe hain…' : 'Agla order chhor dein'}</button>}
      {live && !sub.cancelAtPeriodEnd && !cancelBlocked && <button className="btn secondary" style={btn} disabled={!!busy} onClick={() => setConfirmCancel('cancel_at_period_end')}>Muddat ke baad cancel</button>}
      {!cancelBlocked && <button className="btn danger" style={btn} disabled={!!busy} onClick={() => setConfirmCancel('cancel')}>Abhi cancel karein</button>}
    </div>}
    {!dead && known && confirmCancel && <div role="alert" style={{marginTop: 12}}>
      <p style={{margin: '0 0 10px'}}><b>{confirmCancel === 'cancel'
        ? 'Pakka abhi cancel kar dein? Agla order nahi banega.'
        : `Pakka? ${fmtDate(sub.nextRenewalAt)} par subscription band ho jayegi, us din naya order nahi banega.`}</b></p>
      <div className="row" style={{flexWrap: 'wrap', gap: 8}}>
        <button className="btn danger" style={btn} disabled={!!busy} onClick={() => act(confirmCancel)}>{busy ? 'Cancel ho rahi hai…' : 'Haan, cancel kar dein'}</button>
        <button className="btn secondary" style={btn} disabled={!!busy} onClick={() => setConfirmCancel('')}>Nahi, rehne dein</button>
      </div>
    </div>}
    {exits}
  </div>;
}
