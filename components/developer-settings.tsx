'use client';
// Settings → Developer: API keys (shown once) + signed webhooks + delivery log.
import {useEffect,useState} from 'react';
import {toast} from './toast';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
export function DeveloperSettings({slug}:{slug:string}){
 const api=`/api/dashboard/${slug}/developer`;
 const [d,setD]=useState<any>(null);const [err,setErr]=useState('');const [busy,setBusy]=useState('');
 const [once,setOnce]=useState('');const [name,setName]=useState('');const [scopes,setScopes]=useState<string[]>(['read:orders']);
 const [url,setUrl]=useState('');const [events,setEvents]=useState<string[]>(['order.created']);
 const load=()=>fetch(api).then(async r=>{const j=await r.json().catch(()=>null);
   if(r.ok)setD(j);else setErr(j?.error||'Could not load developer settings.')})
   .catch(()=>setErr('Could not load developer settings.'));
 useEffect(()=>{load()},[api]); // eslint-disable-line
 async function call(method:string,body?:any,qs=''){
  setBusy(method+qs);setErr('');
  try{const r=await fetch(api+qs,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
   const j=await r.json().catch(()=>({}));
   if(!r.ok){const m=humanError({status:r.status,server:j.error,action:'Developer change',dataSafe:'Your existing keys and order updates are unchanged.'});setErr(m);toast.error(m);}
   else{if(j.key)setOnce(`API key (copy now, shown once):\n${j.key}`);
    if(j.secret)setOnce(`Order-updates signing secret (copy now, shown once):\n${j.secret}`);
    toast.success(j.message||'Done.');await load();}
  }catch{setErr(NETWORK_ERROR('Developer change'))}
  setBusy('');
 }
 const toggle=(list:string[],set:(v:string[])=>void,v:string)=>set(list.includes(v)?list.filter(x=>x!==v):[...list,v]);
 if(!d)return <div className="card" style={{marginTop:20}}>{err?<div className="error" role="alert">{err}</div>:'Loading…'}</div>;
 return <div style={{}}>
  {err&&<div className="error" role="alert" style={{marginTop:16}}>{err}</div>}
  {once&&<div className="card" style={{marginTop:16}}><pre style={{whiteSpace:'pre-wrap',wordBreak:'break-all',margin:0}}>{once}</pre>
   <button className="btn secondary" style={{marginTop:10}} onClick={()=>{navigator.clipboard?.writeText(once.split('\n')[1]||'');toast.success('Copied.')}}>Copy</button></div>}

  <section className="card" style={{marginTop:20}}>
   <h3 style={{marginTop:0}}>API keys</h3>
   <p className="muted">Use <code>Authorization: Bearer svk_…</code> with <code>GET /api/v1/{slug}/products|orders|customers</code>. Keys are scoped to this store only.
   Give each integration only the scopes it needs: <code>read:orders</code> and <code>read:customers</code> expose customer names, emails, phone numbers and addresses;
   <code>write:orders</code> can change order status and <code>write:products</code> can change price, stock and status. Gift-card codes, payment references and internal notes are never returned by the API.</p>
   {d.keys.map((k:any)=><div key={k.id} className="row" style={{justifyContent:'space-between',gap:10,flexWrap:'wrap',padding:'8px 0',borderTop:'1px solid var(--border,#e5e7eb)'}}>
    <span><b>{k.name}</b> <code>{k.prefix}…</code><br/><span className="muted">{k.scopes.join(', ')}{k.revokedAt?' · revoked':k.lastUsedAt?` · last used ${new Date(k.lastUsedAt).toLocaleDateString()}`:' · never used'}</span></span>
    {!k.revokedAt&&<button className="btn secondary" disabled={!!busy} onClick={()=>call('DELETE',undefined,`?type=key&id=${k.id}`)}>Revoke</button>}
   </div>)}
   <div style={{marginTop:14,display:'grid',gap:10}}>
    <input className="input" placeholder="Key name (e.g. Courier integration)" value={name} onChange={e=>setName(e.target.value)} maxLength={80}/>
    <div className="row" style={{gap:12,flexWrap:'wrap'}}>{d.scopes.map((s:string)=>
     <label key={s}><input type="checkbox" checked={scopes.includes(s)} onChange={()=>toggle(scopes,setScopes,s)}/> {s}</label>)}</div>
    <div><button className="btn" disabled={!!busy||!name.trim()||!scopes.length}
     onClick={()=>call('POST',{kind:'key',name,scopes})}>Create API key</button></div>
   </div>
  </section>

  <section className="card" style={{marginTop:20}}>
   <h3 style={{marginTop:0}}>Order updates</h3>
   <p className="muted">For your developer: Storvia sends order updates to your server address below, signed (<code>X-Storvia-Signature: t=…,v1=HMAC-SHA256</code>) with retries. Your server must reply with a success code (2xx).</p>
   {d.webhooks.map((w:any)=><div key={w.id} className="row" style={{justifyContent:'space-between',gap:10,flexWrap:'wrap',padding:'8px 0',borderTop:'1px solid var(--border,#e5e7eb)'}}>
    <span style={{wordBreak:'break-all'}}><b>{w.url}</b><br/><span className="muted">{w.events.join(', ')} · {w.active?'active':'disabled'}{w.failureCount?` · ${w.failureCount} failures`:''}</span></span>
    <span className="row" style={{gap:8}}>
     <button className="btn secondary" disabled={!!busy||!w.active} onClick={()=>call('POST',{kind:'test',id:w.id})}>Send test</button>
     <button className="btn secondary" disabled={!!busy} onClick={()=>call('POST',{kind:'toggle',id:w.id,active:!w.active})}>{w.active?'Disable':'Enable'}</button>
     <button className="btn secondary" disabled={!!busy} onClick={()=>call('DELETE',undefined,`?type=webhook&id=${w.id}`)}>Delete</button>
    </span></div>)}
   <div style={{marginTop:14,display:'grid',gap:10}}>
    <input className="input" placeholder="https://your-server.com/webhooks/storvia" value={url} onChange={e=>setUrl(e.target.value)}/>
    <div className="row" style={{gap:12,flexWrap:'wrap'}}>{d.events.filter((e:string)=>e!=='webhook.test').map((e:string)=>
     <label key={e}><input type="checkbox" checked={events.includes(e)} onChange={()=>toggle(events,setEvents,e)}/> {e}</label>)}</div>
    <div><button className="btn" disabled={!!busy||!url.trim()||!events.length}
     onClick={()=>call('POST',{kind:'webhook',url,events})}>Add order updates</button></div>
   </div>
   {d.deliveries.length>0&&<><h4>Recent deliveries</h4>
    {d.deliveries.map((x:any)=><div key={x.id} className="muted" style={{padding:'4px 0'}}>
     {new Date(x.createdAt).toLocaleString()} · {x.event} · <b>{x.status}</b>
     {x.lastStatusCode?` · HTTP ${x.lastStatusCode}`:''}{x.lastError?` · ${x.lastError}`:''} · attempts {x.attempts}</div>)}</>}
  </section>
 </div>;
}
