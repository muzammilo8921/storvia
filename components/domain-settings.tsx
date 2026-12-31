'use client';
import {useEffect,useRef,useState} from 'react';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {SaveStatus} from './save-status';
import {useConfirm} from './modal-drawer';
import {useUnsavedGuard} from './use-unsaved-guard';
const glass:React.CSSProperties={background:'rgba(255,255,255,.55)',backdropFilter:'blur(18px)',border:'1px solid rgba(255,255,255,.7)',borderRadius:20,padding:20,marginTop:20,boxShadow:'0 12px 40px rgba(30,27,75,.12)'};
export function DomainSettings({slug}:{slug:string}){
  const confirm=useConfirm();const slugReq=useRef('');
  const [state,setState]=useState<any>(null);const [newSlug,setNewSlug]=useState('');const [domain,setDomain]=useState('');
  const [msg,setMsg]=useState('');const [msgErr,setMsgErr]=useState(false);const [msgAt,setMsgAt]=useState<'slug'|'domain'|'dns'>('domain');const [slugErr,setSlugErr]=useState('');const [busy,setBusy]=useState(false);const [avail,setAvail]=useState<any>(null);const [loadErr,setLoadErr]=useState('');const domainTouched=useRef(false);
  const loadSeq=useRef(0);const lockRef=useRef(false);const domainRef=useRef('');
  domainRef.current=domain;
  const load=()=>{const seq=++loadSeq.current;return fetch(`/api/domains?store=${encodeURIComponent(slug)}`).then(async r=>{const d=await r.json().catch(()=>null);if(!r.ok||!d||('ok' in d&&d.ok!==true))throw new Error(humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Load',dataSafe:'Your store link and domain are unchanged.'}));return d}).then(raw=>{if(loadSeq.current!==seq)return;
    // Corrupt load fields (object statusLine/instructions) crashed render.
    const str=(v:any)=>typeof v==='string'?v:'';
    const d={...raw,slug:str(raw.slug)||slug,path:/^\/s\/[a-z0-9-]+$/i.test(str(raw.path))?str(raw.path):`/s/${slug}`,subdomain:str(raw.subdomain),customDomain:/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(str(raw.customDomain))?str(raw.customDomain).toLowerCase():null,live:raw.live===true,statusLine:str(raw.statusLine),detail:str(raw.detail),domainStatus:str(raw.domainStatus),sslStatus:str(raw.sslStatus),
     instructions:(()=>{const seen=new Set<string>();return (Array.isArray(raw.instructions)?raw.instructions:[]).filter((i:any)=>i&&typeof i==='object').map((i:any)=>({type:str(i.type),host:str(i.host),value:str(i.value),note:str(i.note)})).filter((i:any)=>{const k=i.type+'|'+i.host+'|'+i.value;return (i.host||i.value)&&!seen.has(k)&&!!seen.add(k);});})()};
    setLoadErr('');setState(d);if(!domainTouched.current)setDomain(d.customDomain||'')}).catch(e=>{if(loadSeq.current===seq)setLoadErr(e?.message&&String(e.message).includes("didn't go through")?e.message:NETWORK_ERROR('Load'))})};
  useEffect(()=>{load()},[slug]);
  useEffect(()=>{if(state?.sslStatus!=='provisioning')return;const t=setInterval(load,15000);return()=>clearInterval(t)},[state?.sslStatus,slug]);
  async function act(body:any,after?:(d:any)=>void){if(lockRef.current)return;lockRef.current=true;
    try{await actInner(body,after)}finally{lockRef.current=false}}
  async function actInner(body:any,after?:(d:any)=>void){setBusy(true);setMsg('');setMsgErr(false);setMsgAt(body.action==='rename-slug'?'slug':'domain');
    let r:Response;try{r=await fetch('/api/domains',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({store:slug,...body})});}
    catch{setBusy(false);setMsgErr(true);setMsg(NETWORK_ERROR('Domain save')+' Your store link is unchanged.');return}
    const d=await r.json().catch(()=>({}));setBusy(false);
    if(!r.ok||d?.ok===false){setMsgErr(true);const sug=(Array.isArray(d.suggestions)?d.suggestions.filter((x:any)=>typeof x==='string'):[]);setMsg(humanError({status:r.status,server:typeof d.error==='string'?d.error:undefined,dataSafe:'Your store link is unchanged.'})+(sug.length?' Try: '+sug.join(', '):''));return}
    // 200 {} read "Saved." and cleared typed domain. Require ok:true
    // plus the echo for this action before claiming/clearing anything.
    // Rename echo naming another slug navigated the seller into that
    // store's settings; verify echo for another domain read live.
    const echoOk=d.ok===true&&(body.action==='rename-slug'?d.slug===body.slug
      :body.action==='set-domain'?d.customDomain===body.domain
      :body.action==='verify-domain'?d.customDomain===(state?.customDomain||'')
      :body.action==='remove-domain'?!d.customDomain
      :true);
    if(!echoOk){setMsgErr(true);setMsg('That change could not be confirmed — nothing was cleared here. Check the link/domain above, then try again.');return}
    const note=[d.warning,d.statusLine,d.detail,d.note].find((x:any)=>typeof x==='string'&&x);
    setMsg(note?String(note).slice(0,300):'Saved.');after?.(d);if(body.action==='rename-slug'&&d.slug&&d.slug!==slug)location.href=`/dashboard/${d.slug}/settings/domains`;else load();}
  const cleanDomain=(v:string)=>v.trim().toLowerCase().replace(/^https?:\/\//,'').replace(/\/.*$/,'').replace(/\.$/,'');
  async function checkSlug(v:string){setNewSlug(v);setAvail(null);setSlugErr('');setMsg('');slugReq.current=v;if(v.trim().length<3)return;
    const d=await fetch(`/api/domains?slug=${encodeURIComponent(v)}`).then(async r=>{const j=await r.json().catch(()=>null);return r.ok?j:{checkFailed:true,error:j?.error}}).catch(()=>null);
    if(slugReq.current!==v)return;
    // ok:'false' + available:true for a different slug read
    // "/s/ghost-store is available" and Rename targeted it (next74).
    if(!d||d.checkFailed||('ok' in d&&d.ok!==true)
      ||(d.available===true&&d.slug!==v.trim())){setSlugErr(typeof d?.error==='string'&&d.error?humanError({server:d.error,action:'Check link name'}):'Could not check that link name — check your connection and type it again. Nothing was changed.');return}
    setAvail({available:d.available===true,slug:typeof d.slug==='string'?d.slug:v.trim(),error:typeof d.error==='string'?d.error:'',suggestions:(Array.isArray(d.suggestions)?d.suggestions.filter((x:any)=>typeof x==='string'):[])})}
  const clean=cleanDomain(domain);
  // Clearing the saved domain out of the box is an unsaved change too —
  // it used to drop the guard and look already removed.
  const domainDirty=!!state&&clean!==(state.customDomain||'');
  const slugDirty=newSlug.trim()!==''&&newSlug.trim()!==(state?.slug||'');
  // Typed link/domain used to vanish on a sidebar click — guard both.
  useUnsavedGuard(!!state&&(slugDirty||domainDirty),'domain changes');
  const domainBad=clean!==''&&!/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(clean);
  const msgLine=(at:string)=>msg&&msgAt===at
    ?<p role={msgErr?'alert':'status'} style={{margin:'8px 0 0',...(msgErr?{color:'#b91c1c',fontWeight:700}:{})}}>{msg}</p>:null;
  if(!state)return <section style={glass}><h2 style={{marginTop:0}}>Store link &amp; domain</h2>{loadErr?<p role="alert">{loadErr} <button type="button" className="btn secondary small" style={{minHeight:44}} onClick={load}>Retry</button></p>:<p className="muted">Loading…</p>}</section>;
  return <section style={glass}><h2 style={{marginTop:0}}>Store link &amp; domain</h2>
    <p className="muted">Your store lives at <a href={state.path} target="_blank" rel="noreferrer" style={{display:'inline-flex',alignItems:'center',minHeight:44}}><b>{state.path}</b></a>{state.subdomain?<> · subdomain <b>{state.subdomain}</b></>:null}{state.customDomain?<> · custom domain {state.live?<a href={`https://${state.customDomain}`} target="_blank" rel="noreferrer" style={{display:'inline-flex',alignItems:'center',minHeight:44}}><b>{state.customDomain}</b></a>:<b>{state.customDomain}</b>}</>:null}</p>
    {state.statusLine&&<p role="status"><b>{state.statusLine}</b></p>}
    {state.detail&&state.domainStatus!=='live'&&<p className="muted" style={{fontSize:13}}>{state.detail}</p>}
    <label htmlFor="domain-slug">Change your store link name</label>
    <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}><input id="domain-slug" className="input" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-label="New store link name" aria-invalid={!!slugErr} aria-describedby={slugErr?'domain-slug-err':undefined} value={newSlug} onChange={e=>checkSlug(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!(e.nativeEvent as any).isComposing&&avail?.available&&!busy){e.preventDefault();(e.currentTarget.closest('div')?.querySelector('button') as HTMLButtonElement)?.click();}}} placeholder={state.slug} style={{flex:'1 1 180px',minWidth:0}}/>
      <button className="btn small" style={{minHeight:44}} disabled={busy||!avail?.available} onClick={async()=>{if(lockRef.current)return;lockRef.current=true;try{if(await confirm({title:`Change your store link to /s/${avail.slug}?`,description:'The old link stops working. Share the new link after this.',confirmLabel:'Change link',cancelLabel:'Keep old link'}))await actInner({action:'rename-slug',slug:avail.slug})}finally{lockRef.current=false}}}>Rename</button>
      {slugDirty&&<SaveStatus busy={busy} dirty dirtyLabel="Not saved yet — tap Rename"/>}</div>
    {newSlug.trim()&&!slugDirty&&<p role="status" style={{color:'#15803d',fontWeight:700,margin:'6px 0 0',fontSize:13}}>That is your current link — nothing to rename.</p>}
    {slugErr&&<p id="domain-slug-err" role="alert" style={{color:'#b91c1c',fontWeight:700}}>{slugErr}</p>}
    {newSlug.trim().length>0&&newSlug.trim().length<3&&<p role="status" style={{color:'#b45309',fontWeight:700,margin:'6px 0 0',fontSize:13}}>Link names need at least 3 characters — keep typing to check availability.</p>}
    {msgLine('slug')}
    {avail&&<p className="muted" role="status">{avail.available?`✓ /s/${avail.slug} is available`:((avail.error||`That link can't be used — try another name.`)+(avail.suggestions?.length?' Try: '+avail.suggestions.join(', '):''))}</p>}
    <label htmlFor="domain-custom" style={{display:'block',marginTop:16}}>Custom domain</label>
    <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}><input id="domain-custom" className="input" inputMode="url" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-label="Custom domain" aria-invalid={domainBad} aria-describedby={domainBad?'domain-custom-err':undefined} value={domain} onChange={e=>{domainTouched.current=true;setMsg('');setDomain(e.target.value)}} onKeyDown={e=>{if(e.key==='Enter'&&!(e.nativeEvent as any).isComposing&&clean&&!domainBad&&clean!==state.customDomain&&!busy){e.preventDefault();const sent=clean;act({action:'set-domain',domain:sent},()=>{if(cleanDomain(domainRef.current)===sent)domainTouched.current=false});}}} placeholder="shop.yourbrand.com" style={{flex:'1 1 180px',minWidth:0}}/>
      <button className="btn small" style={{minHeight:44}} disabled={busy||!clean||domainBad||clean===state.customDomain} onClick={()=>{const sent=cleanDomain(domain);act({action:'set-domain',domain:sent},()=>{
        // A domain typed during Connect is newer work: keep it (and its
        // guard) instead of letting the reload overwrite it.
        if(cleanDomain(domainRef.current)===sent)domainTouched.current=false})}}>Connect</button>
      {state.customDomain&&<><button className="btn small secondary" style={{minHeight:44}} disabled={busy} onClick={()=>act({action:'verify-domain'})}>Verify DNS</button>
      <button className="btn small secondary" style={{minHeight:44}} disabled={busy} onClick={async()=>{if(lockRef.current)return;lockRef.current=true;const typedAtTap=domainRef.current;
        try{if(await confirm({title:`Remove ${state.customDomain}?`,danger:true,description:'It will stop serving your store. Your /s/ link keeps working.',confirmLabel:'Remove domain',cancelLabel:'Keep it'}))
        await actInner({action:'remove-domain'},()=>{if(domainRef.current===typedAtTap){domainTouched.current=false;setDomain('')}})}
        finally{lockRef.current=false}}}>Remove</button></>}</div>
    {domainBad&&<p id="domain-custom-err" role="alert" style={{color:'#b91c1c',fontWeight:700,margin:'6px 0 0',fontSize:13}}>That does not look like a domain — use the full address, e.g. shop.yourbrand.com (no spaces).</p>}
    {msgLine('domain')}
    {!state.live&&state.instructions?.length>0&&<div className="muted" style={{marginTop:12}}><b>Add these DNS records at your registrar:</b>
      {state.instructions.map((i:any,k:number)=><div key={k} style={{fontFamily:'monospace',fontSize:13,marginTop:10}}>{i.type} · host <b>{i.host}</b> → <b style={{wordBreak:'break-all'}}>{i.value}</b>
      <span style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:6,fontFamily:'inherit'}}>
       <button type="button" className="btn secondary small" style={{minHeight:44}} onClick={async()=>{try{await navigator.clipboard.writeText(i.host);setMsgErr(false);setMsgAt('dns');setMsg('Host copied — paste it at your registrar.')}catch{setMsgErr(true);setMsgAt('dns');setMsg('Copy failed — select the host text above and copy it manually.')}}}>Copy host</button>
       <button type="button" className="btn secondary small" style={{minHeight:44}} onClick={async()=>{try{await navigator.clipboard.writeText(i.value);setMsgErr(false);setMsgAt('dns');setMsg('Value copied — paste it at your registrar.')}catch{setMsgErr(true);setMsgAt('dns');setMsg('Copy failed — select the value text above and copy it manually.')}}}>Copy value</button></span>
      <div style={{fontFamily:'inherit'}}>{i.note}</div></div>)}</div>}
    {domainDirty&&
     <p style={{margin:'6px 0 0'}}><SaveStatus busy={busy} dirty dirtyLabel={clean?`Unsaved domain — tap Connect to save ${clean}`:'Domain cleared here only — it still serves your store until you tap Remove'}/></p>}
    {msgLine('dns')}</section>;
}
