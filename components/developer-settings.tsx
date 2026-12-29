'use client';
// Settings → Developer: API keys (shown once) + signed webhooks + delivery log.
import {useEffect,useRef,useState} from 'react';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {SaveStatus} from './save-status';
import {useConfirm} from './modal-drawer';
import {useUnsavedGuard} from './use-unsaved-guard';
export function DeveloperSettings({slug}:{slug:string}){
 const confirmDialog=useConfirm();
 const lockRef=useRef(false);const busyRef=useRef(false);
 const confirmAct=async(title:string,description:string,confirmLabel:string,fn:()=>void)=>{
  if(lockRef.current)return;lockRef.current=true;
  try{if(await confirmDialog({title,description,confirmLabel,cancelLabel:'Keep it',danger:true}))await fn();}
  finally{lockRef.current=false}};
 const api=`/api/dashboard/${slug}/developer`;
 const [d,setD]=useState<any>(null);const [err,setErr]=useState('');const [busy,setBusy]=useState('');
 const [once,setOnce]=useState('');const [name,setName]=useState('');const [scopes,setScopes]=useState<string[]>(['read:orders']);
 const [url,setUrl]=useState('');const [events,setEvents]=useState<string[]>(['order.created']);
 const [result,setResult]=useState<{zone:string;id?:string;text:string;err?:boolean}|null>(null);
 const [copyMsg,setCopyMsg]=useState('');
 const loadSeq=useRef(0);const nameRef=useRef('');const urlRef=useRef('');
 nameRef.current=name;urlRef.current=url;
 const load=()=>{const seq=++loadSeq.current;return fetch(api).then(async r=>{const j=await r.json().catch(()=>null);
   if(loadSeq.current!==seq)return; // a slow older load must not overwrite newer data
   if(r.ok&&j&&j.ok!==false)setD({...j,keys:Array.isArray(j.keys)?j.keys.filter((k:any)=>k&&typeof k==='object'):[] ,webhooks:Array.isArray(j.webhooks)?j.webhooks.filter((w:any)=>w&&typeof w==='object'):[] ,scopes:Array.isArray(j.scopes)?j.scopes.filter((x:any)=>typeof x==='string'):[] ,events:Array.isArray(j.events)?j.events.filter((x:any)=>typeof x==='string'):[] ,deliveries:Array.isArray(j.deliveries)?j.deliveries.filter((x:any)=>x&&typeof x==='object'):[]});else setErr(humanError({status:r.status,server:j?.error,action:'Load',permissionFrom:'the store owner/admin',dataSafe:'Your existing keys and order updates are unchanged.'}))})
   .catch(()=>{if(loadSeq.current===seq)setErr(NETWORK_ERROR('Load'))})};
 useEffect(()=>{load()},[api]); // eslint-disable-line
 async function call(method:string,body?:any,qs='',zone='keys',id?:string){
  if(busyRef.current)return;busyRef.current=true;
  try{await callInner(method,body,qs,zone,id)}finally{busyRef.current=false}
 }
 async function callInner(method:string,body?:any,qs='',zone='keys',id?:string){
  const sentName=nameRef.current,sentUrl=urlRef.current;
  setBusy(method+qs);setErr('');setResult(null);
  try{const r=await fetch(api+qs,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
   const j=await r.json().catch(()=>({}));
   if(!r.ok||j?.ok===false){setResult({zone,id,err:true,text:humanError({status:r.status,server:j.error,action:'Developer change',dataSafe:'Your existing keys and order updates are unchanged.'})});}
   else{if(j.key){setCopyMsg('');setOnce(`API key (copy now, shown once):\n${j.key}`);
     if(nameRef.current===sentName)setName('');} // typed-next name survives
    if(j.secret){setCopyMsg('');setOnce(`Order-updates signing secret (copy now, shown once):\n${j.secret}`);
     if(urlRef.current===sentUrl)setUrl('');}
    if(!j.key&&!j.secret)setResult({zone,id,text:j.message||'Done.'});await load();}
  }catch{setResult({zone,id,err:true,text:NETWORK_ERROR('Developer change')})}
  setBusy('');
 }
 const toggle=(list:string[],set:(v:string[])=>void,v:string)=>set(list.includes(v)?list.filter(x=>x!==v):[...list,v]);
 // Typed-but-not-created work + a shown-once secret must not vanish on nav.
 useUnsavedGuard(!!(name.trim()||url.trim()||once),'developer settings (typed name/address or a shown-once key)');
 const dupKey=!!d&&!!name.trim()&&d.keys.some((k:any)=>!k.revokedAt&&k.name.trim().toLowerCase()===name.trim().toLowerCase());
 const dupHook=!!d&&!!url.trim()&&d.webhooks.some((w:any)=>w.url.trim().toLowerCase()===url.trim().toLowerCase()
   &&[...w.events].sort().join()=== [...events].sort().join());
 const zoneResult=(zone:string,id?:string)=>result&&result.zone===zone&&result.id===id
   ?<div className={result.err?'error':'success'} role={result.err?'alert':'status'} style={{marginTop:10}}>{result.text}</div>:null;
 if(!d)return <div className="card" style={{marginTop:20}}>{err?<><div className="error" role="alert">{err}</div><button className="btn secondary" style={{minHeight:48,marginTop:10}} onClick={()=>{setErr('');load();}}>Try again</button></>:'Loading…'}</div>;
 return <div style={{}}>
  {once&&<div className="card" style={{marginTop:16}}><pre style={{whiteSpace:'pre-wrap',wordBreak:'break-all',margin:0}}>{once}</pre>
   <span className="row" style={{gap:8,marginTop:10,flexWrap:'wrap'}}><button className="btn secondary" style={{minHeight:48}} onClick={async()=>{try{await navigator.clipboard.writeText(once.split('\n')[1]||'');setCopyMsg('Copied.');}catch{setCopyMsg('Copy did not work on this device — select the text above and copy it yourself.');}}}>Copy</button>
   <button className="btn secondary" style={{minHeight:48}} onClick={()=>{setOnce('');setCopyMsg('');}}>Hide — I saved it</button>{copyMsg&&<span role="status" style={{alignSelf:'center',fontWeight:650,fontSize:13.5}}>{copyMsg}</span>}</span></div>}

  <section className="card" style={{marginTop:20}}>
   <h3 style={{marginTop:0}}>API keys</h3>
   <p className="muted">Use <code>Authorization: Bearer svk_…</code> with <code>GET /api/v1/{slug}/products|orders|customers</code>. Keys are scoped to this store only.
   Give each integration only the scopes it needs: <code>read:orders</code> and <code>read:customers</code> expose customer names, emails, phone numbers and addresses;
   <code>write:orders</code> can change order status and <code>write:products</code> can change price, stock and status. Gift-card codes, payment references and internal notes are never returned by the API.</p>
   {!d.keys.length&&<p className="muted">No API key yet — most stores never need one. Create one only for a tool you trust.</p>}
   {d.keys.map((k:any)=><div key={k.id} className="row" style={{justifyContent:'space-between',gap:10,flexWrap:'wrap',padding:'8px 0',borderTop:'1px solid var(--border,#e5e7eb)'}}>
    <span><b>{k.name}</b> <code>{k.prefix}…</code><br/><span className="muted">{k.scopes.join(', ')}{k.revokedAt?' · revoked':k.lastUsedAt?` · last used ${new Date(k.lastUsedAt).toLocaleDateString()}`:' · never used'}</span></span>
    {!k.revokedAt&&<button className="btn danger" style={{minHeight:44}} disabled={!!busy} onClick={()=>confirmAct(`Revoke key “${k.name}”?`,'Any tool using this key stops working immediately. This cannot be undone — create a new key if needed.','Revoke key',()=>call('DELETE',undefined,`?type=key&id=${k.id}`,'keys',k.id))}>Revoke</button>}{zoneResult('keys',k.id)}
   </div>)}
   <div style={{marginTop:14,display:'grid',gap:10}}>
    <label htmlFor="dev-key-name">Key name</label>
    <input id="dev-key-name" className="input" style={{minHeight:48,fontSize:16}} placeholder="Key name (e.g. Courier integration)" value={name} aria-invalid={dupKey} onChange={e=>{setResult(null);setName(e.target.value)}} maxLength={80}/>
    {dupKey&&<span role="alert" style={{color:'#b91c1c',fontWeight:650,fontSize:13.5}}>A live key already has this name — two same-name keys cannot be told apart when revoking. Pick another name.</span>}
    {!name.trim()&&<span className="muted" role="status" style={{fontSize:13.5}}>Name the key first — that name is how you will recognise it later.</span>}
    {!!name.trim()&&!scopes.length&&<span role="alert" style={{color:'#b91c1c',fontWeight:650,fontSize:13.5}}>Pick at least one scope — a key with none can do nothing.</span>}
    <div className="row" style={{gap:12,flexWrap:'wrap'}}>{d.scopes.map((s:string)=>
     <label key={s} style={{display:'inline-flex',gap:8,alignItems:'center',minHeight:44,cursor:'pointer'}}><input type="checkbox" style={{width:20,height:20}} checked={scopes.includes(s)} onChange={()=>toggle(scopes,setScopes,s)}/> {s}</label>)}</div>
    <div className="row" style={{gap:10}}><button className="btn" style={{minHeight:44}} disabled={!!busy||!name.trim()||!scopes.length||dupKey}
     onClick={()=>call('POST',{kind:'key',name,scopes},'','keys')}>Create API key</button>
     {name.trim()&&<SaveStatus busy={!!busy} dirty dirtyLabel="Not created yet"/>}</div>{zoneResult('keys')}
   </div>
  </section>

  <section className="card" style={{marginTop:20}}>
   <h3 style={{marginTop:0}}>Order updates</h3>
   <p className="muted">For your developer: Storvia sends order updates to your server address below, signed (<code>X-Storvia-Signature: t=…,v1=HMAC-SHA256</code>) with retries. Your server must reply with a success code (2xx).</p>
   {!d.webhooks.length&&<p className="muted">No order updates yet — add your server address only if your developer asked for it.</p>}
   {d.webhooks.map((w:any)=><div key={w.id} className="row" style={{justifyContent:'space-between',gap:10,flexWrap:'wrap',padding:'8px 0',borderTop:'1px solid var(--border,#e5e7eb)'}}>
    <span style={{wordBreak:'break-all'}}><b>{w.url}</b><br/><span className="muted">{w.events.join(', ')} · {w.active?'active':'disabled'}{w.failureCount?` · ${w.failureCount} failures`:''}</span></span>
    <span className="row" style={{gap:8}}>
     <button className="btn secondary" style={{minHeight:44}} disabled={!!busy||!w.active} onClick={()=>call('POST',{kind:'test',id:w.id},'','hooks',w.id)}>Send test</button>
     <button className="btn secondary" style={{minHeight:44}} disabled={!!busy} onClick={()=>call('POST',{kind:'toggle',id:w.id,active:!w.active},'','hooks',w.id)}>{w.active?'Disable':'Enable'}</button>
     <button className="btn danger" style={{minHeight:44}} disabled={!!busy} onClick={()=>confirmAct('Delete these order updates?','Storvia stops sending order updates to this address immediately. You can add it again later.','Delete',()=>call('DELETE',undefined,`?type=webhook&id=${w.id}`,'hooks',w.id))}>Delete</button>
    </span>{zoneResult('hooks',w.id)}</div>)}
   <div style={{marginTop:14,display:'grid',gap:10}}>
    <label htmlFor="dev-webhook-url">Your server address</label>
    <input id="dev-webhook-url" className="input" type="url" inputMode="url" style={{minHeight:48,fontSize:16}} placeholder="https://your-server.com/webhooks/storvia" value={url} aria-invalid={dupHook} onChange={e=>{setResult(null);setUrl(e.target.value)}}/>{!!url.trim()&&!/^https:\/\/[^\s]+\.[^\s]+$/.test(url.trim())&&<span role="alert" style={{color:'#b91c1c',fontWeight:650}}>That address must start with https:// — order updates carry customer order details.</span>}
    {dupHook&&<span role="alert" style={{color:'#b91c1c',fontWeight:650,fontSize:13.5}}>This address already gets these exact updates — adding it again would send every update twice.</span>}
    {!!url.trim()&&!events.length&&<span role="alert" style={{color:'#b91c1c',fontWeight:650,fontSize:13.5}}>Pick at least one event — with none, nothing is ever sent.</span>}
    <div className="row" style={{gap:12,flexWrap:'wrap'}}>{d.events.filter((e:string)=>e!=='webhook.test').map((e:string)=>
     <label key={e} style={{display:'inline-flex',gap:8,alignItems:'center',minHeight:44,cursor:'pointer'}}><input type="checkbox" style={{width:20,height:20}} checked={events.includes(e)} onChange={()=>toggle(events,setEvents,e)}/> {e}</label>)}</div>
    <div className="row" style={{gap:10}}><button className="btn" style={{minHeight:44}} disabled={!!busy||!/^https:\/\/[^\s]+\.[^\s]+$/.test(url.trim())||!events.length||dupHook}
     onClick={()=>call('POST',{kind:'webhook',url,events},'','hooks')}>Add order updates</button>
     {url.trim()&&<SaveStatus busy={!!busy} dirty dirtyLabel="Not added yet"/>}</div>{zoneResult('hooks')}
   </div>
   {d.deliveries.length>0&&<><h4>Recent deliveries</h4>
    {d.deliveries.map((x:any)=><div key={x.id} className="muted" style={{padding:'4px 0'}}>
     {new Date(x.createdAt).toLocaleString()} · {x.event} · <b>{x.status}</b>
     {x.lastStatusCode?` · your server replied ${x.lastStatusCode}`:''}{x.lastError&&!x.lastStatusCode?' · your server did not answer':''} · attempts {x.attempts}</div>)}</>}
  </section>
 </div>;
}
