'use client';
import { useEffect, useRef, useState } from 'react';
import {shopperFetch} from '@/lib/shopper-fetch'; // dec30-next90 latka request = hamesha busy
import Link from 'next/link';
import {currencyExponent} from '@/lib/markets';
import {latinDigits} from '@/lib/shopper-digits'; // dec30-next87 Urdu digits // dec29-next55 JPY/KWD exponent
import {isImeKey} from '@/lib/shopper-enter'; // dec30-next97 IME Enter par points apply na hon
import {useShopperBfcache} from '@/lib/shopper-bfcache'; // dec30-next98
import {shopperOffline} from '@/lib/shopper-offline'; // dec30-next99

export type AppliedLoyalty = { points: number; discount: number; balance: number; tier: string };

/** Checkout loyalty redemption: balance only for the signed-in customer
 *  whose email matches checkout (never by email alone), quoted against the
 *  merchandise subtotal. The server re-quotes and spends atomically. */
export function LoyaltyApply({ slug: rawSlug, currency, email: rawEmail, subtotal, onApplied }: {
  slug: string; currency: string; email: string; subtotal: number;
  onApplied: (a: AppliedLoyalty | null) => void;
}) {
  const slug = typeof rawSlug === 'string' ? rawSlug : '';
  const email = typeof rawEmail === 'string' ? rawEmail : ''; // dec30-next83: object email page girata tha
  const sub = typeof subtotal === 'number' && Number.isFinite(subtotal) && subtotal >= 0 ? subtotal : null;
  const [info, setInfo] = useState<any>(null);
  const [points, setPoints] = useState('');
  const [applied, setApplied] = useState<AppliedLoyalty | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useShopperBfcache(()=>setBusy(false)); // dec30-next98
  const [signIn, setSignIn] = useState(false);
  const [cappedNote, setCappedNote] = useState('');const [loadErr,setLoadErr]=useState('');const [reload,setReload]=useState(0); // dec29-next66

  // Balance follows the checkout email; changing email drops any quote.
  useEffect(() => {
    setApplied(null); onApplied(null); setInfo(null); setErr(''); setSignIn(false); setLoadErr('');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return;
    let live = true;
    const t = setTimeout(() => {
      shopperFetch(`/api/s/${encodeURIComponent(slug)}/loyalty?email=${encodeURIComponent(email.trim())}`)
        .then(async r => ({ ok: r.ok, status: r.status, d: await r.json().catch(() => null) }))
        .then(({ ok, status, d }) => { if (!live) return;
          // dec29-next73: corrupt echo (tier object = page crash, points
          // string, negative qeemat/config) chip/kul ka jhoot tha.
          const saneInfo = ok && d?.ok===true && Number.isInteger(d.points) && d.points >= 0
            && typeof d.tier === 'string' && typeof d.value === 'number' && Number.isFinite(d.value) && d.value >= 0
            && (!d.config || (typeof d.config === 'object'
              && (d.config.pointValue == null || (typeof d.config.pointValue === 'number' && Number.isFinite(d.config.pointValue) && d.config.pointValue > 0))
              && (d.config.maxRedeemPercent == null || (typeof d.config.maxRedeemPercent === 'number' && d.config.maxRedeemPercent >= 0 && d.config.maxRedeemPercent <= 100))
              && (d.config.minRedeem == null || (Number.isInteger(d.config.minRedeem) && d.config.minRedeem >= 0))))
            && (!d.progress || (typeof d.progress === 'object'
              && (d.progress.nextTier == null || typeof d.progress.nextTier === 'string')
              && (d.progress.pointsToNext == null || (Number.isInteger(d.progress.pointsToNext) && d.progress.pointsToNext >= 0))));
          if (saneInfo) setInfo(d);
          else if (ok && d?.ok===true) setLoadErr('Points check tay nahi hua — points nazar nahi aa rahe, is ka matlab points nahi hain ye nahi hai. Dobara check karein, ya baghair points ke order kar dein. Paisay nahi katay.');
          else if (d?.signInRequired===true) setSignIn(true);
          // dec29-next66: load fail par points khamoshi se gayab thay —
          // shopper samajhta points hain hi nahi, kul rakam de deta tha.
          else setLoadErr(status===404?'Is store par loyalty points ab nahi chalte — points check nahi hue, baghair points ke order ho jayega. Paisay nahi katay.'
            :status===429?'Bohat zyada koshish ho gayi hai — points check nahi hue, is ka matlab points nahi hain ye nahi hai. Ek minute ruk kar dobara check karein, ya baghair points ke order kar dein. Paisay nahi katay.'
            :'Store ki taraf se masla hai — points check nahi hue, is ka matlab points nahi hain ye nahi hai. Dobara check karein, ya baghair points ke order kar dein. Paisay nahi katay.'); })
        .catch(() => { if (live) setLoadErr('Internet ka masla ho sakta hai — points check nahi hue, is ka matlab points nahi hain ye nahi hai. Dobara check karein, ya baghair points ke order kar dein. Paisay nahi katay.'); });
    }, 500);
    return () => { live = false; clearTimeout(t); };
  }, [slug, email, reload]); // eslint-disable-line react-hooks/exhaustive-deps

  // A changed subtotal (discount applied/removed, cart edit) invalidates
  // the quote — drop it rather than show a total checkout won't match.
  const subtotalRef = useRef(subtotal);
  const emailRef = useRef(email); emailRef.current = email; // dec29-next73 stale apply guard
  useEffect(() => {
    if (subtotalRef.current !== subtotal) {
      subtotalRef.current = subtotal;
      if (applied) { setApplied(null); onApplied(null); setErr('Order ka total badal gaya hai — points dobara Apply karein, taake rakam sahi rahe.'); }
    }
  }, [subtotal]); // eslint-disable-line react-hooks/exhaustive-deps

  if (signIn) return (
    <div style={{ marginTop: 18 }}>
      <label>Loyalty points (points se discount)</label>
      <p className="muted" style={{ margin: '4px 0 8px' }}>
        <Link href={`/s/${encodeURIComponent(slug)}/account`} style={{display:'inline-flex',alignItems:'center',minHeight:52}}>Sign in karein</Link> isi email se, phir points nazar aayein ge aur use ho sakein ge. Baghair points ke bhi order ho jayega.
      </p>
    </div>
  );
  if (loadErr) return (
    <div style={{ marginTop: 18 }}>
      <label>Loyalty points (points se discount)</label>
      <div className="error" role="alert" style={{ marginTop: 8 }}>{loadErr}</div>
      <button type="button" className="btn secondary" style={{minHeight:52,marginTop:8}}
        onClick={() => setReload(r => r + 1)}>Points dobara check karein</button>
    </div>
  );
  if (!info || !(info.points > 0)) return null;
  const cur=typeof currency==='string'&&currency.trim()?currency.trim():'Rs'; // dec30-next79: object currency [object] chhapta tha
  const cfg = info.config || {};
  // dec29-next55: server quote cap (max % of subtotal) khamoshi se
  // points kaat deta tha; balance < min par Apply hamesha fail hota tha.
  const usable=sub===null?0:Math.max(0,Math.min(info.points,
    cfg.pointValue>0?Math.floor((sub*(cfg.maxRedeemPercent??100)/100)/cfg.pointValue):info.points)); // dec30-next83: NaN total par zyada-se-zyada NaN points
  const belowMin=usable<=0||usable<(cfg.minRedeem||0); // dec29-next68: usable 0 par Apply murda tha ("zyada se zyada 0 points")
  async function apply() {
    // dec31-next123: "10.5" likhne par khamoshi se 105 points ban jate
    // thay (nuqta gir jata tha) — shopper ki marzi se das guna zyada.
    // Khaali/0/min se kam/balance se zyada par bhi likha hua number
    // naam se nahi aata tha, focus bhi nahi jata tha.
    const typed = points.trim();
    const fail = (m: string) => { setErr(m); document.getElementById('co-loyalty')?.focus(); };
    if (!typed) { fail('Points ka khaana khaali hai — kitne points use karne hain, woh number likhein, ya saath wala button dabayein. Points apply nahi hue, paisay nahi katay.'); return; }
    if (/[.-]/.test(typed)) { fail(`"${typed.slice(0, 20)}" points nahi hote — points poora number hota hai, maslan 100 ya 250 likhein (nuqta ya minus nahi). Points apply nahi hue, paisay nahi katay.`); return; }
    const want = Math.floor(Number(latinDigits(typed).replace(/\D/g,'')) || 0);
    if (want <= 0) { fail(`"${typed.slice(0, 20)}" points use nahi ho sakte — 0 se zyada number likhein. Points apply nahi hue, paisay nahi katay.`); return; }
    if (want > info.points) { fail(`Aap ne ${want} points likhe hain, lekin aap ke paas ${info.points} points hain — is se zyada use nahi ho sakte. Number kam kar ke Apply karein. Points apply nahi hue, paisay nahi katay.`); return; }
    if (cfg.minRedeem && want < cfg.minRedeem) { fail(`Aap ne ${want} points likhe hain — kam az kam ${cfg.minRedeem} points use karne hote hain, number barha kar Apply karein. Points apply nahi hue, paisay nahi katay.`); return; }
    if (shopperOffline()) { setErr('Internet band hai — points apply nahi hue, points katay nahi hain, paisay nahi katay. Internet on karke dobara Apply karein, ya baghair points ke order kar dein.'); return; } // dec30-next99
    if (sub === null) { setErr('Order ka total tay nahi hai — points apply nahi hue, paisay nahi katay. Page dobara khol kar try karein, ya baghair points ke order kar dein.'); return; }
    setBusy(true); setErr('');
    const forEmail = email.trim(); const forSubtotal = subtotal;
    try {
      const r = await shopperFetch(`/api/s/${encodeURIComponent(slug)}/loyalty`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), points: want, subtotal: sub }),
      });
      const d = await r.json().catch(() => ({}));
      // dec29-next73: email/total badalne ke baad purana jawab lag jata
      // tha — points ghalat email ke total mein aa jate thay.
      if (emailRef.current.trim() !== forEmail || subtotalRef.current !== forSubtotal) return;
      if (!r.ok || d.ok!==true) { setErr(r.status===404?'Is store par loyalty points ab nahi chalte — points apply nahi hue, paisay nahi katay. Baghair points ke order kar dein.'
        :r.status===429?'Bohat zyada koshish ho gayi hai — points apply nahi hue, paisay nahi katay. Ek minute ruk kar dobara Apply karein, ya baghair points ke order kar dein.'
        :r.status>=500?'Store ki taraf se masla hai — points apply nahi hue, paisay nahi katay. Thodi dair baad dobara Apply karein, ya baghair points ke order kar dein.'
        :/sign in|session|unauthor/i.test(String(d.error||''))?'Points ke liye pehle isi email se sign in karein — baghair points ke bhi order ho jayega.':/min|least/i.test(String(d.error||''))?`Kam az kam ${cfg.minRedeem||''} points use karne hote hain. Number barha kar Apply karein.`:/max|percent|exceed|balance|enough/i.test(String(d.error||''))?'Itne points is order par use nahi ho sakte — number kam kar ke Apply karein.':'Points apply nahi hue — paisay nahi katay. Dobara Apply karein, ya baghair points ke order kar dein.'); return; }
      // dec29-next69: echo points/rakam maange hue se zyada ho to chip/kul jhoot tha
      if(!(Number.isInteger(d.points)&&d.points>0&&d.points<=want&&d.points<=info.points
        &&typeof d.discount==='number'&&Number.isFinite(d.discount)&&d.discount>0&&d.discount<=sub+0.01
        &&Number.isInteger(d.balance)&&d.balance>=d.points)){
        setErr('Points check tay nahi hua — points apply nahi hue, paisay nahi katay. Dobara Apply karein, ya baghair points ke order kar dein.');return;}
      const a = { points: d.points, discount: d.discount, balance: d.balance, tier: info.tier };
      setCappedNote(d.points<want?` Aap ne ${want} likhe thay — is order par zyada se zyada ${d.points} hi lag sakte hain, baaki points bache rahe.`:'');
      setApplied(a); onApplied(a);
    } catch { setErr('Connection toot gaya — points apply hue ya nahi, tay nahi hai, lekin points katay nahi hain (katna order par hota hai). Dobara Apply karein, dohra nahi katega. Paisay nahi katay.'); } finally { setBusy(false); }
  }
  return (
    <div style={{ marginTop: 18 }}>
      <label htmlFor="co-loyalty">Loyalty points (points se discount)</label>
      <p className="muted" style={{ margin: '4px 0 8px' }}>
        Aap ke paas <b>{info.points}</b> points hain{info.tier.trim() ? ` (${info.tier.trim().slice(0, 40)})` : ''}, qeemat {/^(rs|pkr)$/i.test(cur)?`Rs ${Math.round(Number(info.value||0)).toLocaleString('en-PK')}`:`${cur} ${Number(info.value||0).toLocaleString('en-PK',{maximumFractionDigits:currencyExponent(cur)})}`}.
        {info.progress?.nextTier && Number.isInteger(info.progress.pointsToNext) && info.progress.pointsToNext > 0 ? ` ${info.progress.pointsToNext} points aur hon to ${String(info.progress.nextTier).slice(0, 40)} ho jayega.` : ''}
        {cfg.minRedeem ? ` Kam az kam ${cfg.minRedeem} points use hote hain.` : ''}{belowMin?` Points abhi use nahi ho sakte — ${sub===null?'order ka total tay nahi hai, page dobara kholein':info.points<(cfg.minRedeem||0)?`${(cfg.minRedeem||0)-info.points} aur points chahiye`:'is order par points nahi lag sakte, order ka total itna kam hai ke ek point ki qeemat bhi nahi banti; zyada shopping par lagein ge'}. Baghair points ke order ho jayega, paisay nahi katay.`:` Is order par zyada se zyada ${usable} points use ho sakte hain${usable<info.points?' — baaki points agle order ke liye bachein ge':''}.`}
      </p>
      {applied ? (
        <div className="success" role="status">
          {applied.points} points lag gaye{cappedNote} — {/^(rs|pkr)$/i.test(cur)?`Rs ${Math.round(applied.discount).toLocaleString('en-PK')}`:`${cur} ${applied.discount.toLocaleString('en-PK',{maximumFractionDigits:currencyExponent(cur)})}`} discount.{' '}
          <button type="button" className="btn secondary" style={{minHeight:52,marginTop:6}}
            onClick={() => { setApplied(null); onApplied(null); }}>Points hatayein</button>
        </div>
      ) : belowMin ? null : (<>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <input id="co-loyalty" className="input" type="text" name="loyalty-points" autoComplete="off"
            inputMode="numeric" enterKeyHint="done" placeholder="Kitne points?" value={points} maxLength={12}
            onKeyDown={e=>{if(e.key==='Enter'&&!isImeKey(e)){e.preventDefault();if(!busy)void apply()}}}
            onChange={e => { setPoints(latinDigits(e.target.value).replace(/[^\d.-]/g,'')); setErr(''); }} style={{ flex: '1 1 130px', minWidth: 0, minHeight: 52, fontSize: 16 }} />
          <button type="button" className="btn secondary" disabled={busy} style={{ minHeight: 52, flex: '1 1 110px', justifyContent: 'center' }}
            onClick={() => { setPoints(String(usable)); setErr(''); }}>{usable<info.points?'Zyada se zyada likhein':'Saray likhein'}</button>
          <button type="button" className="btn" disabled={busy} onClick={apply} style={{ minHeight: 52, flex: '1 1 110px', justifyContent: 'center' }}>
            {busy ? 'Check ho raha hai…' : 'Apply karein'}</button>
        </div>
        <p className="muted" style={{ fontSize: 13, margin: '6px 0 0' }}>Button sirf number likhta hai — discount ke liye phir "Apply karein" dabayein.</p>
      </>)}
      {err && <div className="error" role="alert" style={{ marginTop: 8, overflowWrap: 'anywhere' }}>{err}</div>}
    </div>
  );
}
