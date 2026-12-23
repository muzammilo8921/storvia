'use client';
import {useEffect,useState} from 'react';
const glass:React.CSSProperties={background:'rgba(255,255,255,.55)',backdropFilter:'blur(18px)',border:'1px solid rgba(255,255,255,.7)',borderRadius:20,padding:20,marginTop:20,boxShadow:'0 12px 40px rgba(30,27,75,.12)'};
export function DomainSettings({slug}:{slug:string}){
  const [state,setState]=useState<any>(null);const [newSlug,setNewSlug]=useState('');const [domain,setDomain]=useState('');
  const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);const [avail,setAvail]=useState<any>(null);
  const load=()=>fetch(`/api/domains?store=${encodeURIComponent(slug)}`).then(r=>r.json()).then(d=>{setState(d);setDomain(d.customDomain||'')}).catch(()=>{});
  useEffect(()=>{load()},[slug]);
  useEffect(()=>{if(state?.sslStatus!=='provisioning')return;const t=setInterval(load,15000);return()=>clearInterval(t)},[state?.sslStatus,slug]);
  async function act(body:any,after?:(d:any)=>void){setBusy(true);setMsg('');
    const r=await fetch('/api/domains',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({store:slug,...body})});
    const d=await r.json().catch(()=>({}));setBusy(false);
    if(!r.ok&&body.action!=='verify-domain'){setMsg(d.error||'Something went wrong.');if(d.suggestions?.length)setMsg((d.error||'')+' Try: '+d.suggestions.join(', '));return}
    setMsg(d.warning||d.statusLine||d.detail||d.note||'Saved.');after?.(d);if(body.action==='rename-slug'&&d.slug&&d.slug!==slug)location.href=`/dashboard/${d.slug}/settings`;else load();}
  async function checkSlug(v:string){setNewSlug(v);if(v.trim().length<3){setAvail(null);return}
    const d=await fetch(`/api/domains?slug=${encodeURIComponent(v)}`).then(r=>r.json()).catch(()=>null);setAvail(d)}
  if(!state)return null;
  return <section style={glass}><h2 style={{marginTop:0}}>Store address &amp; domain</h2>
    <p className="muted">Your store lives at <a href={state.path} target="_blank" rel="noreferrer"><b>{state.path}</b></a>{state.subdomain?<> · subdomain <b>{state.subdomain}</b></>:null}{state.customDomain?<> · custom domain {state.live?<a href={`https://${state.customDomain}`} target="_blank" rel="noreferrer"><b>{state.customDomain}</b></a>:<b>{state.customDomain}</b>}</>:null}</p>
    {state.statusLine&&<p role="status"><b>{state.statusLine}</b></p>}
    <label>Change store address (slug)</label>
    <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><input value={newSlug} onChange={e=>checkSlug(e.target.value)} placeholder={state.slug} style={{flex:1,minWidth:180}}/>
      <button disabled={busy||!avail?.available} onClick={()=>act({action:'rename-slug',slug:newSlug})}>Rename</button></div>
    {avail&&<p className="muted">{avail.available?`✓ ${avail.slug} is available`:(avail.error+(avail.suggestions?.length?' Try: '+avail.suggestions.join(', '):''))}</p>}
    <label style={{display:'block',marginTop:16}}>Custom domain</label>
    <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><input value={domain} onChange={e=>setDomain(e.target.value)} placeholder="shop.yourbrand.com" style={{flex:1,minWidth:180}}/>
      <button disabled={busy||!domain.trim()} onClick={()=>act({action:'set-domain',domain})}>Connect</button>
      {state.customDomain&&<><button disabled={busy} onClick={()=>act({action:'verify-domain'})}>Verify DNS</button>
      <button disabled={busy} onClick={()=>{if(confirm(`Remove ${state.customDomain}? It will stop serving your store.`))act({action:'remove-domain'})}}>Remove</button></>}</div>
    {state.instructions?.length>0&&<div className="muted" style={{marginTop:12}}><b>Add these DNS records at your registrar:</b>
      {state.instructions.map((i:any,k:number)=><div key={k} style={{fontFamily:'monospace',fontSize:13,marginTop:6}}>{i.type} · host <b>{i.host}</b> → <b style={{wordBreak:'break-all'}}>{i.value}</b><div style={{fontFamily:'inherit'}}>{i.note}</div></div>)}</div>}
    {msg&&<p role="status">{msg}</p>}</section>;
}
