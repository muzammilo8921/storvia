'use client';import {useState} from 'react';
export function OwnerCronSection({initial}:{initial:any[]}){
 const [jobs,setJobs]=useState(initial);const [msg,setMsg]=useState('');const [busy,setBusy]=useState('');
 async function run(job:string){const password=prompt('Enter your owner password to run this job (it may send real emails):')||'';if(!password)return;setBusy(job);
  try{const r=await fetch('/api/owner/cron',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({job,password})});const d=await r.json().catch(()=>({}));
   if(r.ok){setJobs(d.jobs);setMsg('Job done.');}else setMsg(d.error||'Job failed.');}catch{setMsg('Network error.')}setBusy('');}
 return <div style={{display:'grid',gap:10}}>{msg&&<p role="status">{msg}</p>}
  {jobs.map(j=><div key={j.id} className="card" style={{display:'flex',justifyContent:'space-between',gap:12,flexWrap:'wrap',alignItems:'center'}}>
   <span><b>{j.label}</b><br/><span className="muted">{j.scheduleUtc} · Secret {j.secretConfigured?'set':'MISSING — scheduled runs are blocked'} · Last: {j.last?`${j.last.status} ${new Date(j.last.finishedAt).toLocaleString()} (${j.last.trigger})`:'No record yet'}</span></span>
   {j.id!=='trial-reminders'&&<button className="btn secondary small" disabled={busy===j.id} onClick={()=>run(j.id)}>{busy===j.id?'Running…':'Run now'}</button>}
  </div>)}
  <p className="muted">Trial reminders run on schedule. Cron secret is a server bootstrap setting — panel shows status only, never the value.</p></div>;
}
