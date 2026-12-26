'use client';
import {useEffect,useState} from 'react';
import {humanError} from '@/lib/human-status';
const glass:React.CSSProperties={background:'rgba(255,255,255,.55)',backdropFilter:'blur(18px)',border:'1px solid rgba(255,255,255,.7)',borderRadius:20,padding:20,marginTop:20,boxShadow:'0 12px 40px rgba(30,27,75,.12)'};
export function DomainSettings({slug}:{slug:string}){
  const [state,setState]=useState<any>(null);const [newSlug,setNewSlug]=useState('');const [domain,setDomain]=useState('');
  const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);const [avail,setAvail]=useState<any>(null);const [loadErr,setLoadErr]=useState('');
  const load=()=>fetch(`/api/domains?store=${encodeURIComponent(slug)}`).then(async r=>{const d=await r.json().catch(()=>null);if(!r.ok||!d)throw new Error(d?.error||'Could not load domain settings.');return d}).then(d=>{setLoadErr('');setState(d);setDomain(d.customDomain||'')}).catch(e=>setLoadErr(e.message||'Could not load domain settings.'));
  useEffect(()=>{load()},[slug]);
  useEffect(()=>{if(state?.sslStatus!=='provisioning')return;const t=setInterval(load,15000);return()=>clearInterval(t)},[state?.sslStatus,slug]);
  async function act(body:any,after?:(d:any)=>void){setBusy(true);setMsg('');
    const r=await fetch('/api/domains',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({store:slug,...body})});
    const d=await r.json().catch(()=>({}));setBusy(false);
    if(!r.ok&&body.action!=='verify-domain'){setMsg(humanError({status:r.status,server:d.error,dataSafe:'Your store link is unchanged.'})+(d.suggestions?.length?' Try: '+d.suggestions.join(', '):''));return}
    setMsg(d.warning||d.statusLine||d.detail||d.note||'Saved.');after?.(d);if(body.action==='rename-slug'&&d.slug&&d.slug!==slug)location.href=`/dashboard/${d.slug}/settings`;else load();}
  async function checkSlug(v:string){setNewSlug(v);if(v.trim().length<3){setAvail(null);return}
    const d=await fetch(`/api/domains?slug=${encodeURIComponent(v)}`).then(r=>r.json()).catch(()=>null);setAvail(d)}
  if(!state)return <section style={glass}><h2 style={{marginTop:0}}>Store link &amp; domain</h2>{loadErr?<p role="alert">{loadErr} <button onClick={load}>Retry</button></p>:<p className="muted">Loading…</p>}</section>;
  return <section style={glass}><h2 style={{marginTop:0}}>Store link &amp; domain</h2>
    <p className="muted">Your store lives at <a href={state.path} target="_blank" rel="noreferrer"><b>{state.path}</b></a>{state.subdomain?<> · subdomain <b>{state.subdomain}</b></>:null}{state.customDomain?<> · custom domain {state.live?<a href={`https://${state.customDomain}`} target="_blank" rel="noreferrer"><b>{state.customDomain}</b></a>:<b>{state.customDomain}</b>}</>:null}</p>
    {state.statusLine&&<p role="status"><b>{state.statusLine}</b></p>}
    {state.detail&&state.domainStatus!=='live'&&<p className="muted" style={{fontSize:13}}>{state.detail}</p>}
    <label>Change your store link name</label>
    <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><input value={newSlug} onChange={e=>checkSlug(e.target.value)} placeholder={state.slug} style={{flex:1,minWidth:180}}/>
      <button disabled={busy||!avail?.available} onClick={()=>act({action:'rename-slug',slug:newSlug})}>Rename</button></div>
    {avail&&<p className="muted">{avail.available?`✓ /s/${avail.slug} is available`:(avail.error+(avail.suggestions?.length?' Try: '+avail.suggestions.join(', '):''))}</p>}
    <label style={{display:'block',marginTop:16}}>Custom domain</label>
    <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><input value={domain} onChange={e=>setDomain(e.target.value)} placeholder="shop.yourbrand.com" style={{flex:1,minWidth:180}}/>
      <button disabled={busy||!domain.trim()||domain.trim().toLowerCase()===state.customDomain} onClick={()=>act({action:'set-domain',domain})}>{domain.trim().toLowerCase()===state.customDomain&&state.customDomain?(state.live?'Live ✓':'Saved · DNS pending'):'Connect'}</button>
      {state.customDomain&&<><button disabled={busy} onClick={()=>act({action:'verify-domain'})}>Verify DNS</button>
      <button disabled={busy} onClick={()=>{if(confirm(`Remove ${state.customDomain}? It will stop serving your store.`))act({action:'remove-domain'})}}>Remove</button></>}</div>
    {!state.live&&state.instructions?.length>0&&<div className="muted" style={{marginTop:12}}><b>Add these DNS records at your registrar:</b>
      {state.instructions.map((i:any,k:number)=><div key={k} style={{fontFamily:'monospace',fontSize:13,marginTop:6}}>{i.type} · host <b>{i.host}</b> → <b style={{wordBreak:'break-all'}}>{i.value}</b><div style={{fontFamily:'inherit'}}>{i.note}</div></div>)}</div>}
    {msg&&<p role="status">{msg}</p>}</section>;
}
