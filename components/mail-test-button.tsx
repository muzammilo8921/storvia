'use client';
import {useState} from 'react';
export function MailTestButton(){
 const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);
 async function run(){setBusy(true);setMsg('');
  try{const r=await fetch('/api/owner/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'testEmail'})});
   const d=await r.json().catch(()=>({}));
   setMsg(d.ok?`Test email sent via ${d.via} to ${d.to} — check inbox/spam.`:`Failed (${d.mailError||r.status}). ${d.mailDetail||d.error||''} SMTP user: ${d.smtp?.smtpUser||'—'}, pass length: ${d.smtp?.passLength??'—'}, provider: ${d.smtp?.provider||'smtp'}.`);
  }catch{setMsg('Network error — try again.')}finally{setBusy(false)}}
 return <div style={{marginTop:10}}><button type="button" onClick={run} disabled={busy} style={{padding:'8px 16px',borderRadius:999,border:'1px solid #84cc16',background:'#ecfccb',fontWeight:700,cursor:'pointer'}}>{busy?'Sending…':'Send test email to me'}</button>
 {msg?<p style={{fontSize:13,margin:'8px 0 0'}}>{msg}</p>:null}</div>;
}
