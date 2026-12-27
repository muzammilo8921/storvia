'use client';
import {useEffect,useState} from 'react';
import {useConfirm} from './modal-drawer';
import {humanError} from '@/lib/human-status';

// Owner scheduled jobs. Human POV (silent13): plain English (was mixed
// Roman Urdu + "Secret MISSING"), glass confirm before a job that can
// send real emails / change live data, raw errors replaced, and a
// network failure warns it may already have run (no blind re-run).
const plain=(s:string)=>String(s||'').replace(/_/g,' ').replace(/^\w/,c=>c.toUpperCase());
const when=(v:any)=>{const d=new Date(v);return isNaN(+d)?'':d.toLocaleString(undefined,{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})};
const localTime=(scheduleUtc:string)=>{
 const m=String(scheduleUtc||'').match(/(\d{1,2}):(\d{2})\s*UTC/);if(!m)return'';
 const d=new Date();d.setUTCHours(Number(m[1]),Number(m[2]),0,0);
 return d.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});};

export function OwnerCronSection({initial}:{initial:any[]}){
 const confirmDialog=useConfirm();
 const [jobs,setJobs]=useState(initial);const [msg,setMsg]=useState('');const [err,setErr]=useState('');
 const [busy,setBusy]=useState('');const [password,setPassword]=useState('');
 // Local-clock times only after mount: server and phone clocks differ,
 // rendering them during SSR causes a hydration mismatch.
 const [mounted,setMounted]=useState(false);useEffect(()=>setMounted(true),[]);
 async function run(j:any){
  if(busy)return;
  if(!password){setErr('Type your owner password first, then tap Run now.');return;}
  const ok=await confirmDialog({title:`Run “${j.label}” now?`,
   description:'It runs straight away, exactly like its scheduled run — it can send real emails and change live data. This cannot be undone.',
   confirmLabel:'Run now',cancelLabel:'Not now'});
  if(!ok)return;
  setBusy(j.id);setMsg('');setErr('');
  try{const r=await fetch('/api/owner/cron',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({job:j.id,password})});
   const d=await r.json().catch(()=>({}));
   if(r.ok){if(Array.isArray(d.jobs))setJobs(d.jobs);setMsg(`“${j.label}” finished.`);setPassword('');}
   else setErr(humanError({status:r.status,server:d.error,action:`Running “${j.label}”`,permissionFrom:'the owner password',dataSafe:'Check “Last run” below before running it again.'}));
  }catch{setErr(`Connection problem — “${j.label}” may already have run. Check “Last run” below before running it again, or emails could go twice.`);}
  setBusy('');}
 return <div style={{display:'grid',gap:10}}>
  <div className="card" style={{display:'grid',gap:8}}>
   <label htmlFor="cron-pw"><b>Owner password</b> <span className="muted">(needed to run a job by hand)</span></label>
   <input id="cron-pw" className="input" type="password" autoComplete="current-password"
    placeholder="Your password" value={password}
    onChange={e=>{setPassword(e.target.value);setErr('');}} style={{maxWidth:360,minHeight:48}}/>
   {!password&&<p className="muted" style={{margin:0,fontSize:13}}>Run now stays off until the password is typed.</p>}
  </div>
  {msg&&<p className="success" role="status">{msg}</p>}
  {err&&<p className="error" role="alert">{err}</p>}
  {jobs.length===0&&<div className="card"><p className="muted" style={{margin:0}}>No scheduled jobs found. Nothing to set up here.</p></div>}
  {jobs.map(j=><div key={j.id} className="card" style={{display:'flex',justifyContent:'space-between',gap:12,flexWrap:'wrap',alignItems:'center'}}>
   <span style={{minWidth:0,overflowWrap:'anywhere'}}><b>{j.label}</b><br/>
    <span className="muted">Runs {j.scheduleUtc}{mounted&&localTime(j.scheduleUtc)?` (${localTime(j.scheduleUtc)} your time)`:''}
    {' · '}{j.secretConfigured?'Scheduled runs on':'Scheduled runs blocked — setup missing, this panel cannot fix it'}
    {' · '}Last run: {j.last?`${plain(j.last.status)}${mounted?` · ${when(j.last.finishedAt)}`:''} · ${j.last.trigger==='manual'?'run by hand':'scheduled'}`:'none yet'}</span></span>
   {j.id==='trial-reminders'
    ?<span className="pill">Schedule only</span>
    :<button type="button" className="btn secondary" style={{minHeight:44}} disabled={!!busy||!password}
      onClick={()=>run(j)}>{busy===j.id?'Running…':'Run now'}</button>}
  </div>)}
 </div>;
}
