'use client';
import {useEffect,useRef,useState} from 'react';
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

// Corrupt job rows (null, object label, string last-run) crashed the
// owner panel; normalise initial + every echo the same way.
const cleanJobs=(v:any)=>{const seen=new Set<string>();
 return (Array.isArray(v)?v:[])
  .filter((j:any)=>j&&typeof j==='object'&&typeof j.id==='string'&&typeof j.label==='string'
    &&!seen.has(j.id)&&seen.add(j.id))
  .map((j:any)=>({...j,scheduleUtc:typeof j.scheduleUtc==='string'?j.scheduleUtc:'',
    secretConfigured:j.secretConfigured===true, // "FALSE" ghost-read as on (next64)
    last:j.last&&typeof j.last==='object'
      ?{status:typeof j.last.status==='string'?j.last.status:'',
        finishedAt:typeof j.last.finishedAt==='string'?j.last.finishedAt:'',
        trigger:typeof j.last.trigger==='string'?j.last.trigger:''}:null}));};
export function OwnerCronSection({initial}:{initial:any[]}){
 const confirmDialog=useConfirm();
 const [jobs,setJobs]=useState(()=>cleanJobs(initial));const [result,setResult]=useState<{id:string;text:string;err?:boolean}|null>(null);const [pwErr,setPwErr]=useState('');
 const [busy,setBusy]=useState('');const [password,setPassword]=useState('');
 // First-tap lock incl. confirm: a double-tap queued a second confirm
 // and the job (real emails) ran twice.
 const acting=useRef(false);const pwRef=useRef('');pwRef.current=password;const pwInputRef=useRef<HTMLInputElement>(null);
 // Local-clock times only after mount: server and phone clocks differ,
 // rendering them during SSR causes a hydration mismatch.
 const [mounted,setMounted]=useState(false);useEffect(()=>setMounted(true),[]);
 async function run(j:any){
  if(acting.current)return;
  if(!password){setPwErr('Type your owner password first, then tap Run now.');return;}
  acting.current=true;
  try{
  const ok=await confirmDialog({title:`Run “${j.label}” now?`,
   description:'It runs straight away, exactly like its scheduled run — it can send real emails and change live data. This cannot be undone.',
   confirmLabel:'Run now',cancelLabel:'Not now'});
  if(!ok)return;
  const sentPw=password;
  setBusy(j.id);setResult(null);setPwErr('');
  try{const r=await fetch('/api/owner/cron',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({job:j.id,password:sentPw})});
   const d=await r.json().catch(()=>({}));
   // ok:true with the ran job missing/stale in the echo read
   // "finished" and cleared the password (next74).
   const echoJobs=Array.isArray(d?.jobs)?cleanJobs(d.jobs):null;
   const echoed=echoJobs?.find((x:any)=>x.id===j.id);
   const echoOk=!!echoed&&echoed.last?.trigger==='manual'
    &&!!echoed.last.finishedAt&&!isNaN(Date.parse(echoed.last.finishedAt))
    &&echoed.last.finishedAt!==(j.last?.finishedAt||'');
   if(r.ok&&d?.ok===true&&echoOk&&echoJobs){setJobs(echoJobs);setResult({id:j.id,text:`“${j.label}” finished.`});
    // Only the sent password clears; a newer one typed during the run stays.
    if(pwRef.current===sentPw)setPassword('');}
   // ok:'false' claimed finished and cleared the password (next64).
   else{if(echoJobs)setJobs(echoJobs);setResult({id:j.id,err:true,text:r.ok
    ?`Running “${j.label}” could not be confirmed — check “Last run” in this row before running it again, or emails could go twice.`
    :humanError({status:r.status,server:typeof d.error==='string'?d.error:undefined,action:`Running “${j.label}”`,permissionFrom:'the owner password',dataSafe:'Check “Last run” in this row before running it again.'})});}
  }catch{setResult({id:j.id,err:true,text:`Connection problem — “${j.label}” may already have run. Check “Last run” in this row before running it again, or emails could go twice.`});}
  setBusy('');
  // Success clears the password, which disables the focused Run
  // button and drops focus to body; return to the password box.
  requestAnimationFrame(()=>{const a=document.activeElement;if(!a||!['INPUT','BUTTON','A','TEXTAREA','SELECT'].includes(a.tagName))pwInputRef.current?.focus();});
  }finally{acting.current=false}}
 return <div style={{display:'grid',gap:10}}>
  <div className="card" style={{display:'grid',gap:8}}>
   <label htmlFor="cron-pw"><b>Owner password</b> <span className="muted">(needed to run a job by hand)</span></label>
   <input ref={pwInputRef} id="cron-pw" className="input" type="password" autoComplete="current-password"
    onKeyDown={e=>{if(e.key==='Enter'&&!(e.nativeEvent as any).isComposing){e.preventDefault();
      // Enter never runs a job (it can email people); it only moves
      // to the first Run button. Before, Enter reloaded the page
      // and wiped the typed password.
      document.querySelector<HTMLButtonElement>('[data-cron-run]:not([disabled])')?.focus();}}}
    placeholder="Your password" value={password} aria-invalid={!!pwErr||undefined}
    aria-describedby={pwErr?'cron-pw-err':undefined}
    onChange={e=>{setPassword(e.target.value);setPwErr('');setResult(null);}} style={{maxWidth:360,minHeight:48}}/>
   {pwErr&&<p id="cron-pw-err" role="alert" style={{margin:0,color:'#b91c1c',fontWeight:650,fontSize:13.5}}>{pwErr}</p>}
   {!password&&<p className="muted" style={{margin:0,fontSize:13}}>Run now stays off until the password is typed.</p>}
  </div>
  {jobs.length===0&&<div className="card"><p className="muted" style={{margin:0}}>No scheduled jobs found. Nothing to set up here.</p></div>}
  {/* Result for a job a refresh removed would vanish with its row. */}
  {result&&!jobs.some(j=>j.id===result.id)&&<p className={result.err?'error':'success'}
    role={result.err?'alert':'status'} style={{margin:0}}>{result.text}</p>}
  {jobs.map(j=><div key={j.id} className="card" style={{display:'flex',justifyContent:'space-between',gap:12,flexWrap:'wrap',alignItems:'center'}}>
   <span style={{minWidth:0,overflowWrap:'anywhere'}}><b>{j.label}</b><br/>
    <span className="muted">Runs {j.scheduleUtc}{mounted&&localTime(j.scheduleUtc)?` (${localTime(j.scheduleUtc)} your time)`:''}
    {' · '}{j.secretConfigured?'Scheduled runs on':'Scheduled runs blocked — setup missing, this panel cannot fix it'}
    {' · '}Last run: {j.last?`${plain(j.last.status)}${mounted?` · ${when(j.last.finishedAt)}`:''} · ${j.last.trigger==='manual'?'run by hand':'scheduled'}`:'none yet'}</span></span>
   {j.id==='trial-reminders'
    ?<span className="pill">Schedule only</span>
    :<button type="button" data-cron-run className="btn secondary" style={{minHeight:44}} disabled={!!busy||!password}
      onClick={()=>run(j)}>{busy===j.id?'Running…':'Run now'}</button>}
   {result&&result.id===j.id&&<p className={result.err?'error':'success'} role={result.err?'alert':'status'}
    style={{flexBasis:'100%',margin:0}}>{result.text}</p>}
  </div>)}
 </div>;
}
