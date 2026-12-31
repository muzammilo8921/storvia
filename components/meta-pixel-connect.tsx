'use client';
// Agent 67 — Meta Pixel connect card (dashboard Settings). Real connect /
// test / disconnect against /api/dashboard/[slug]/meta-pixel; token is
// write-only here (server returns it masked).
import {useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {useConfirm} from './modal-drawer';
import {useUnsavedGuard} from './use-unsaved-guard';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
type St={connected:boolean;pixelId:string;pixelName:string;capiConfigured:boolean;capiTokenMasked:string;testEventCode:string;connectedAt:string;verified?:boolean;verifiedAt?:string};
// Corrupt status (connected:"FALSE", object pixelId, junk dates) ghost-
// read Connected/verified or crashed — only real types survive.
const normSt=(d:any):St=>{const s=(v:any)=>typeof v==='string'?v:'';
 const dt=(v:any)=>s(v)&&!Number.isNaN(new Date(v).getTime())?v:'';
 return{connected:d?.connected===true,pixelId:s(d?.pixelId),pixelName:s(d?.pixelName),
 capiConfigured:d?.capiConfigured===true,capiTokenMasked:s(d?.capiTokenMasked),
 testEventCode:s(d?.testEventCode),connectedAt:dt(d?.connectedAt),
 verified:d?.verified===true,verifiedAt:dt(d?.verifiedAt)};};
export function MetaPixelConnect({slug}:{slug:string}){
 const router=useRouter();const confirmDialog=useConfirm();
 const [st,setSt]=useState<St|null>(null);
 const [pixelId,setPixelId]=useState('');const [token,setToken]=useState('');const [code,setCode]=useState('');
 const [busy,setBusy]=useState('');const [msg,setMsg]=useState('');const [err,setErr]=useState('');
 const [loading,setLoading]=useState(true);const [loadErr,setLoadErr]=useState('');const [nonce,setNonce]=useState(0);
 const api=`/api/dashboard/${encodeURIComponent(slug)}/meta-pixel`; // raw slug 'sample store#x' broke the call (next93)
 const lockRef=useRef(false);
 const latestRef=useRef({pixelId,token,code});latestRef.current={pixelId,token,code};
 // Refetch when the store changes; never show another store's status, and
 // never claim "Not connected" before the status is actually known.
 useEffect(()=>{let live=true;setLoading(true);setLoadErr('');setSt(null);
  fetch(api).then(async r=>{const d=await r.json().catch(()=>null);if(!live)return;
   if(r.ok&&d&&d.ok===true&&typeof d.connected==='boolean'){const n=normSt(d);setSt(n);setPixelId(n.pixelId);setCode(n.testEventCode);setToken('')}
   else setLoadErr(humanError({status:r.status,server:d?.error,action:'Loading pixel status',dataSafe:'Your saved pixel setup is unchanged.'}))})
  .catch(()=>{if(live)setLoadErr(NETWORK_ERROR('Loading pixel status'))})
  .finally(()=>{if(live)setLoading(false)});
  return()=>{live=false}},[api,nonce]);
 async function call(method:string,body?:any,label='',preLocked=false){
  if(!preLocked){if(lockRef.current)return;lockRef.current=true;}
  const sent={...latestRef.current};
  setBusy(label);setMsg('');setErr('');
  try{const r=await fetch(api,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
   const d=await r.json().catch(()=>({}));
   // Said once, inline by the buttons below (long guidance kept) — not
   // banner + toast saying the same thing at the card top.
   // ok:"false"/empty-200 claimed connected+verified and cleared the
   // pasted token — require real ok:true, keep edits otherwise.
   // Echo for another pixel / still-connected disconnect read
   // "connected and verified"/"disconnected" and cleared the token
   // (next75): connect/disconnect echoes must match what was sent.
   const echoOk=label==='test'?true
    :label==='off'?d?.connected===false&&!d?.pixelId
    :d?.connected===true&&d?.pixelId===sent.pixelId.trim()
     &&String(d?.testEventCode||'')===sent.code.trim().toUpperCase()
     &&(!sent.token.trim()||(d?.verified===true&&d?.capiConfigured===true));
   if(r.ok&&d?.ok===true&&echoOk){const newer=JSON.stringify(latestRef.current)!==JSON.stringify(sent);
    if(d.pixelId!==undefined){const n=normSt(d);setSt(n);if(!newer){setPixelId(n.pixelId);setCode(n.testEventCode)}}
    setMsg(((typeof d.message==='string'&&d.message)||(label==='off'?'Meta Pixel disconnected.':label==='test'?'Test event sent — check Events Manager.':sent.token.trim()?'Meta Pixel connected and verified with Meta.':'Pixel ID saved — not tested yet. Send a test event to prove it.'))+(newer?' Newer edits are not saved yet.':''));
    if(latestRef.current.token===sent.token)setToken('');router.refresh();}
   else setErr(r.ok?'Pixel change could not be confirmed — your typed ID/token are kept; check the status above before saving again.':humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Pixel change',dataSafe:'Your saved pixel setup is unchanged.'}));
  }catch{setErr(NETWORK_ERROR('Pixel change'))}
  setBusy('');lockRef.current=false;
 }
 const valid=/^\d{10,20}$/.test(pixelId.trim());
 // Test/disconnect act on the SAVED setup. With unsaved edits on screen
 // a test proved the old pixel while looking like it proved the new one.
 const dirty=!!st&&(pixelId.trim()!==(st.pixelId||'')||code.trim()!==(st.testEventCode||'')||!!token.trim());
 const edit=(fn:(v:string)=>void)=>(e:any)=>{fn(e.target.value);setMsg('');setErr('');};
 // dec30-next93: Enter in any field was dead — connect, same gate as the button.
 const onEnter=(e:any)=>{if(e.key!=='Enter')return;e.preventDefault();
  if(valid&&!busy&&!loading&&!loadErr&&!(st?.connected&&!dirty))
   call('POST',{pixelId:pixelId.trim(),capiToken:token.trim()||undefined,testEventCode:code.trim()||undefined},'connect');};
 // A pasted token / typed ID used to vanish on any sidebar click.
 useUnsavedGuard(dirty,'pixel changes');
 return <section id="settings-meta-pixel" className="card" style={{marginTop:20,scrollMarginTop:90}}>
  <h3 style={{marginTop:0}}>Meta (Facebook) Pixel {loading
   ?<span className="muted" style={{fontSize:13}}>Checking…</span>
   :st?.connected&&st.verified
   ?<span className="success" style={{fontSize:13,padding:'2px 10px',borderRadius:99}}>● Connected · verified with Meta{st.verifiedAt?` · ${new Date(st.verifiedAt).toLocaleDateString(undefined,{day:'numeric',month:'short'})}`:''}</span>
   :st?.connected
   ?<span className="muted" style={{fontSize:13}}>○ Set · Not tested — send a test event</span>
   :<span className="muted" style={{fontSize:13}}>○ Not connected</span>}</h3>
  <p className="muted" style={{marginTop:-8}}>Track storefront visits and sales in Ads Manager — page views, product views, add to cart, checkout and purchases are sent automatically.</p>
  {loadErr&&<div className="error" role="alert">{loadErr}{' '}
   <button type="button" className="btn secondary" style={{marginLeft:8,minHeight:44}} onClick={()=>setNonce(n=>n+1)}>Retry</button></div>}
  {st?.connected&&<p className="muted">Pixel <b>{st.pixelId}</b>{st.pixelName?` (${st.pixelName})`:''}
   {st.connectedAt?` · connected ${new Date(st.connectedAt).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'})}`:''}
   {' · '}Server events: {st.capiConfigured?`on (${st.capiTokenMasked})`:'off — add a token below'}</p>}
  <div className="form-grid">
   <div><label htmlFor="meta-pixel-id">Meta Pixel ID</label>
    <input id="meta-pixel-id" className="input" inputMode="numeric" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" placeholder="123456789012345" value={pixelId}
     aria-invalid={(!valid&&!!pixelId)||undefined} aria-describedby={!valid&&pixelId?'meta-pixel-err':undefined}
     style={{minHeight:48}} onKeyDown={onEnter} onChange={e=>{setPixelId(e.target.value.replace(/[^\d]/g,''));setMsg('');setErr('');}}/>
    {!valid&&pixelId&&<p id="meta-pixel-err" role="alert" style={{color:'#b91c1c',fontWeight:650,fontSize:13,margin:'6px 0 0'}}>Pixel ID is numbers only (10–20 digits).</p>}
    <p className="muted" style={{fontSize:13,marginTop:4}}>Meta Events Manager → Data Sources → your pixel → ID.
     <a href="https://business.facebook.com/events_manager2" target="_blank" rel="noreferrer" style={{display:'inline-flex',alignItems:'center',minHeight:44}}>Open Events Manager</a></p></div>
   <div><label htmlFor="meta-capi-token">Conversions API token (optional)</label>
    <input id="meta-capi-token" className="input" type="password" autoComplete="off" placeholder={st?.capiConfigured?`Saved ${st.capiTokenMasked} — paste to replace`:'EAA…'}
     value={token} style={{minHeight:48}} onKeyDown={onEnter} onChange={edit(setToken)}/>
    <p className="muted" style={{fontSize:13,marginTop:4}}>Events Manager → Settings → Conversions API → Generate access token. Verified with Meta before saving; never shown on your storefront.</p></div>
   <div><label htmlFor="meta-test-code">Test event code (optional)</label>
    <input id="meta-test-code" className="input" autoCapitalize="characters" autoCorrect="off" spellCheck={false} autoComplete="off" placeholder="TEST12345" value={code} style={{minHeight:48}} onKeyDown={onEnter} onChange={e=>{setCode(e.target.value.toUpperCase());setMsg('');setErr('');}}/>
    <p className="muted" style={{fontSize:13,marginTop:4}}>From Events Manager → Test Events, to see test events separately.</p></div>
  </div>
  {msg&&<div className="success" role="status" style={{marginTop:16}}>{msg}</div>}
  {err&&<div className="error" role="alert" style={{marginTop:16}}>{err}</div>}
  <div className="row" style={{marginTop:16,gap:12,flexWrap:'wrap'}}>
   <button type="button" className="btn" style={{minHeight:44}} disabled={!valid||!!busy||loading||!!loadErr||(!!st?.connected&&!dirty)}
    onClick={()=>call('POST',{pixelId:pixelId.trim(),capiToken:token.trim()||undefined,testEventCode:code.trim()||undefined},'connect')}>
    {busy==='connect'?'Connecting…':st?.connected?'Save changes':'Connect Meta Pixel'}</button>
   {st?.connected&&<button type="button" className="btn secondary" style={{minHeight:44}} disabled={!!busy||dirty}
    onClick={()=>call('POST',{action:'test'},'test')}>{busy==='test'?'Sending…':'Send test event'}</button>}
   {st?.connected&&<button type="button" className="btn secondary" style={{minHeight:44}} disabled={!!busy}
    onClick={async()=>{
     if(lockRef.current)return;lockRef.current=true;
     const ok=await confirmDialog({title:`Disconnect Meta Pixel ${st.pixelId}?`,
      description:'Storefront tracking stops immediately and the saved Conversions API token and test event code are cleared. You can reconnect any time.',
      confirmLabel:'Disconnect',danger:true});
     if(ok)call('DELETE',undefined,'off',true);else lockRef.current=false;}}>
    {busy==='off'?'Disconnecting…':'Disconnect'}</button>}
  </div>
  {st?.connected&&dirty&&<p className="muted" role="status" style={{fontSize:13}}>Unsaved changes — save first. The test event uses the saved pixel, not what is typed here.</p>}
 </section>;
}
