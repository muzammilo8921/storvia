'use client';
// Agent 67 — Meta Pixel connect card (dashboard Settings). Real connect /
// test / disconnect against /api/dashboard/[slug]/meta-pixel; token is
// write-only here (server returns it masked).
import {useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
import {useConfirm} from './modal-drawer';import {toast} from './toast';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
type St={connected:boolean;pixelId:string;pixelName:string;capiConfigured:boolean;capiTokenMasked:string;testEventCode:string;connectedAt:string};
export function MetaPixelConnect({slug}:{slug:string}){
 const router=useRouter();const confirmDialog=useConfirm();
 const [st,setSt]=useState<St|null>(null);
 const [pixelId,setPixelId]=useState('');const [token,setToken]=useState('');const [code,setCode]=useState('');
 const [busy,setBusy]=useState('');const [msg,setMsg]=useState('');const [err,setErr]=useState('');
 const [loading,setLoading]=useState(true);const [loadErr,setLoadErr]=useState('');const [nonce,setNonce]=useState(0);
 const api=`/api/dashboard/${slug}/meta-pixel`;
 // Refetch when the store changes; never show another store's status, and
 // never claim "Not connected" before the status is actually known.
 useEffect(()=>{let live=true;setLoading(true);setLoadErr('');setSt(null);
  fetch(api).then(async r=>{const d=await r.json().catch(()=>null);if(!live)return;
   if(r.ok&&d){setSt(d);setPixelId(d.pixelId||'');setCode(d.testEventCode||'');setToken('')}
   else setLoadErr(d?.error||'Could not load pixel status.')})
  .catch(()=>{if(live)setLoadErr('Could not load pixel status. Check your connection.')})
  .finally(()=>{if(live)setLoading(false)});
  return()=>{live=false}},[api,nonce]);
 async function call(method:string,body?:any,label=''){
  setBusy(label);setMsg('');setErr('');
  try{const r=await fetch(api,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
   const d=await r.json().catch(()=>({}));
   if(r.ok){if(d.pixelId!==undefined){setSt(d);setPixelId(d.pixelId||'');setCode(d.testEventCode||'')}setMsg(d.message||'Done.');setToken('');router.refresh();
    // Inline message keeps the long guidance; toast is the short confirmation
    // visible even when the card's message area is scrolled out of view.
    toast.success(label==='off'?'Meta Pixel disconnected.':label==='test'?'Test event sent — check Events Manager.':token.trim()?'Meta Pixel connected and verified with Meta.':'Pixel ID saved — not tested yet. Send a test event to prove it.');}
   else{const m=humanError({status:r.status,server:d.error,action:'Pixel change',dataSafe:'Your saved pixel setup is unchanged.'});setErr(m);toast.error(m);}
  }catch{const m=NETWORK_ERROR('Pixel change');setErr(m);toast.error(m)}
  setBusy('');
 }
 const valid=/^\d{10,20}$/.test(pixelId.trim());
 return <section className="card" style={{marginTop:20}}>
  <h3 style={{marginTop:0}}>Meta (Facebook) Pixel {loading
   ?<span className="muted" style={{fontSize:12}}>Checking…</span>
   :st?.connected&&st.capiConfigured
   ?<span className="success" style={{fontSize:12,padding:'2px 10px',borderRadius:99}}>● Connected · verified with Meta</span>
   :st?.connected
   ?<span className="muted" style={{fontSize:12}}>○ Set · Not tested — send a test event</span>
   :<span className="muted" style={{fontSize:12}}>○ Not connected</span>}</h3>
  <p className="muted" style={{marginTop:-8}}>Connect your Meta Pixel to track storefront visits and sales in Ads Manager.
   Events sent automatically: <b>PageView, ViewContent, AddToCart, InitiateCheckout, Purchase</b>.</p>
  {loadErr&&<div className="error" role="alert">{loadErr}{' '}
   <button type="button" className="btn secondary" style={{marginLeft:8}} onClick={()=>setNonce(n=>n+1)}>Retry</button></div>}
  {msg&&<div className="success" role="status">{msg}</div>}{err&&<div className="error" role="alert">{err}</div>}
  {st?.connected&&<p className="muted">Pixel <b>{st.pixelId}</b>{st.pixelName?` (${st.pixelName})`:''}
   {st.connectedAt?` · connected ${new Date(st.connectedAt).toLocaleDateString()}`:''}
   {' · '}Conversions API: {st.capiConfigured?`on (${st.capiTokenMasked})`:'off — add a token below for server-side events'}</p>}
  <div className="form-grid">
   <div><label htmlFor="meta-pixel-id">Meta Pixel ID</label>
    <input id="meta-pixel-id" className="input" inputMode="numeric" autoComplete="off" placeholder="123456789012345" value={pixelId}
     onChange={e=>setPixelId(e.target.value.replace(/[^\d]/g,''))}/>
    <p className="muted" style={{fontSize:12,marginTop:4}}>Meta Events Manager → Data Sources → your pixel → ID.
     <a href="https://business.facebook.com/events_manager2" target="_blank" rel="noreferrer"> Open Events Manager</a></p></div>
   <div><label htmlFor="meta-capi-token">Conversions API token (optional)</label>
    <input id="meta-capi-token" className="input" type="password" autoComplete="off" placeholder={st?.capiConfigured?`Saved ${st.capiTokenMasked} — paste to replace`:'EAA…'}
     value={token} onChange={e=>setToken(e.target.value)}/>
    <p className="muted" style={{fontSize:12,marginTop:4}}>Events Manager → Settings → Conversions API → Generate access token. Verified with Meta before saving; never shown on your storefront.</p></div>
   <div><label htmlFor="meta-test-code">Test event code (optional)</label>
    <input id="meta-test-code" className="input" autoComplete="off" placeholder="TEST12345" value={code} onChange={e=>setCode(e.target.value.toUpperCase())}/>
    <p className="muted" style={{fontSize:12,marginTop:4}}>From Events Manager → Test Events, to see test events separately.</p></div>
  </div>
  <div className="row" style={{marginTop:16,gap:12,flexWrap:'wrap'}}>
   <button type="button" className="btn" disabled={!valid||!!busy||loading||!!loadErr}
    onClick={()=>call('POST',{pixelId:pixelId.trim(),capiToken:token.trim()||undefined,testEventCode:code.trim()||undefined},'connect')}>
    {busy==='connect'?'Connecting…':st?.connected?'Update connection':'Connect Meta Pixel'}</button>
   {st?.connected&&<button type="button" className="btn secondary" disabled={!!busy}
    onClick={()=>call('POST',{action:'test'},'test')}>{busy==='test'?'Sending…':'Send test event'}</button>}
   {st?.connected&&<button type="button" className="btn secondary" disabled={!!busy}
    onClick={async()=>{
     // Glass confirm (ModalProvider in app/layout.tsx) instead of native
     // confirm(); cancel/Escape/backdrop resolve false and change nothing.
     const ok=await confirmDialog({title:`Disconnect Meta Pixel ${st.pixelId}?`,
      description:'Storefront tracking stops immediately and the saved Conversions API token and test event code are cleared. You can reconnect any time.',
      confirmLabel:'Disconnect',danger:true});
     if(ok)call('DELETE',undefined,'off');}}>
    {busy==='off'?'Disconnecting…':'Disconnect'}</button>}
  </div>
  {!valid&&pixelId&&<p className="muted" style={{fontSize:12}}>Pixel ID is numbers only (10–20 digits).</p>}
 </section>;
}
