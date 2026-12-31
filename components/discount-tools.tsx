'use client';
// DiscountTools — generate a code + copy shareable auto-apply links.
// Glass/minimal: reuses the dashboard .card/.btn glass styles, no new CSS.
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useConfirm } from '@/components/modal-drawer';
export type DiscountSummary = { id: string; code?: string | null; title?: string | null; active: boolean; live?: boolean;
  type?: string; value?: number; maxDiscount?: number | null; usageLimit?: number | null };

function randomCode() {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const buf = new Uint8Array(6);
  crypto.getRandomValues(buf);
  return 'SAVE-' + [...buf].map(b => alphabet[b % alphabet.length]).join('');
}

export function DiscountTools({ slug, codes: codesRaw, discounts: discountsRaw = [] }: { slug: string; codes: string[]; discounts?: DiscountSummary[] }) {
  const router = useRouter(); const confirm = useConfirm(); const [pausing, setPausing] = useState(false);
  const [pauseResult, setPauseResult] = useState<{ok:boolean;text:string}|null>(null);
  // Corrupt rows crashed the Discounts tab / "FALSE" read as live
  // (next61): text codes only, real-true live/active, finite value.
  const codes=[...new Set((Array.isArray(codesRaw)?codesRaw:[]).filter((c:any)=>typeof c==='string'&&c.trim()))];
  const discounts=(Array.isArray(discountsRaw)?discountsRaw:[])
    .filter((d:any)=>d&&typeof d==='object'&&typeof d.id==='string'&&d.id)
    .map((d:any)=>({id:d.id,code:typeof d.code==='string'?d.code:null,
      title:typeof d.title==='string'?d.title:null,active:d.active===true,
      live:typeof d.live==='boolean'?d.live:d.active===true,
      type:typeof d.type==='string'?d.type:undefined,
      value:Number.isFinite(Number(d.value))?Number(d.value):0,
      maxDiscount:Number.isFinite(Number(d.maxDiscount))&&Number(d.maxDiscount)>0?Number(d.maxDiscount):null,
      usageLimit:Number.isFinite(Number(d.usageLimit))&&Number(d.usageLimit)>0?Number(d.usageLimit):null}));
  const live = discounts.filter((d) => d.live);
  const uncapped = live.filter((d) => d.type === 'percent' && (d.value || 0) >= 50 && !d.maxDiscount && !d.usageLimit);
  const pausingRef = useRef(false); // lock from first tap, before the confirm
  async function pauseAll() {
    if (!live.length || pausingRef.current) return; pausingRef.current = true;
    try { await pauseAllInner(); } finally { pausingRef.current = false; }
  }
  async function pauseAllInner() {
    if (!(await confirm({ title: `Pause all ${live.length} live discount${live.length > 1 ? 's' : ''}?`,
      description: 'Codes stop working at checkout immediately. Nothing is deleted — turn each back on when ready.',
      confirmLabel: 'Pause all', danger: true }))) return;
    setPausing(true); setPauseResult(null); let done = 0;
    for (const d of live) {
      const r = await fetch(`/api/dashboard/${slug}/discounts/${d.id}`, { method: 'PATCH',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ active: false }) }).catch(() => null);
      const dd = r ? await r.json().catch(() => ({})) : null;
      // Only an echo naming it inactive proves paused: ok:true with
      // no echo / still-active counted as paused (next61).
      // Echo must name THIS discount: another row's inactive echo
      // counted as paused here (next79 ghost).
      if (r?.ok && dd?.ok === true && dd?.data?.id === d.id && dd?.data?.active === false) done++;
    }
    setPausing(false);
    setPauseResult({ok:done===live.length,text:done === live.length ? `${done} live discount${done===1?'':'s'} paused.` : `${done} of ${live.length} paused — the rest are still live. Try again.`});
    router.refresh();
  }
  const [generated, setGenerated] = useState('');
  // A generated code is not a discount yet — leaving to check
  // something used to lose it. Keep it for this tab session and
  // restore it on return; clear it once a real discount uses it.
  const genKey = `storvia-gen-code-${slug}`;
  useEffect(() => {
    try {
      const kept = sessionStorage.getItem(genKey) || '';
      if (kept && ![...codes, ...discounts.map(d => (d.code || '').toUpperCase())].includes(kept)) setGenerated(kept);
      else if (kept) sessionStorage.removeItem(genKey);
    } catch { /* private mode: code just will not persist */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);
  const keepGenerated = (c: string) => { setGenerated(c); try { sessionStorage.setItem(genKey, c); } catch {} };
  const [copied, setCopied] = useState('');
  const [copyFail, setCopyFail] = useState<{key:string;text:string}|null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copy = async (text: string, key: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(key); setCopyFail(null);
      // A second copy must not be cleared early by the first copy's timer.
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(''), 1600); }
    catch { setCopyFail({key, text}); }
  };
  const shareUrl = (code: string) =>
    `${typeof window !== 'undefined' ? window.location.origin : ''}/s/${slug}/discount/${encodeURIComponent(code)}`;
  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <div className="row between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <b>Generate code</b>
        <span className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {generated && <code className="pill">{generated}</code>}
          <button type="button" className="btn secondary small" style={{minHeight:44}} onClick={() => { const taken=new Set([...codes,...discounts.map(d=>(d.code||'').toUpperCase())]); let c=randomCode(); for(let i=0;i<20&&taken.has(c);i++)c=randomCode(); keepGenerated(c); setCopyFail(null);}}>Generate</button>
          {generated && (
            <button type="button" className="btn secondary small" style={{minHeight:44}} onClick={() => copy(generated, 'gen')}>
              {copied === 'gen' ? 'Copied' : 'Copy'}
            </button>
          )}
        </span>
      </div>
      {generated && <p className="muted" role="status" style={{fontSize:13,margin:'8px 0 0'}}>This code does nothing yet — paste it into a new discount below and save, then it works at checkout.</p>}
      {copyFail?.key === 'gen' && <p role="alert" style={{fontSize:13,margin:'8px 0 0'}}>Copy did not work on this device — select and copy it yourself: <code style={{overflowWrap:'anywhere',userSelect:'all'}}>{copyFail.text}</code></p>}
      {uncapped.length > 0 && <p role="alert" style={{ color: '#b91c1c', fontWeight: 700, fontSize: 13 }}>
        ⚠ {uncapped.map((d) => d.code || d.title || 'Discount').join(', ')}: 50%+ off with no max cap and no usage limit — one big order can take a huge amount off. Add a cap.</p>}
      {live.length > 0 && <div className="row" style={{ gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
        <button type="button" className="btn danger small" style={{minHeight:44}} disabled={pausing} onClick={pauseAll}>
          {pausing ? 'Pausing…' : `⏸ Pause all ${live.length} live discounts (kill switch)`}</button>
        <span className="muted" style={{ fontSize: 13 }}>Leaked code? Pause first, fix after.</span>
      </div>}
      {pauseResult&&<p role={pauseResult.ok?'status':'alert'} style={{fontSize:13,fontWeight:600,margin:'10px 0 0',...(pauseResult.ok?{}:{color:'#b91c1c'})}}>{pauseResult.text}</p>}
      {codes.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <p className="muted" style={{ margin: '0 0 8px' }}>Share link for a live code — it applies itself at checkout</p>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {codes.map(code => (
              <button key={code} type="button" className="btn secondary small" style={{minHeight:44,overflowWrap:'anywhere'}} onClick={() => copy(shareUrl(code), code)}>
                {copied === code ? 'Copied' : `Copy ${code} link`}
              </button>
            ))}
          </div>
          {/* Failure by the share button tapped, not up by Generate. */}
          {copyFail && copyFail.key !== 'gen' && <p role="alert" style={{fontSize:13,margin:'8px 0 0'}}>Copy did not work on this device — select and copy it yourself: <code style={{overflowWrap:'anywhere',userSelect:'all'}}>{copyFail.text}</code></p>}
        </div>
      )}
    </div>
  );
}
export default DiscountTools;
