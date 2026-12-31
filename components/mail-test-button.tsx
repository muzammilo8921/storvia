'use client';
import {useRef,useState} from 'react';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
/* Owner test-email: never show raw mail-server text, SMTP user or
   password length — a plain result the owner can act on only. */
export function MailTestButton(){
 const [msg,setMsg]=useState('');const [bad,setBad]=useState(false);
 const [busy,setBusy]=useState(false);const [pw,setPw]=useState('');
 const lock=useRef(false);const pwRef=useRef('');pwRef.current=pw;
 // busy is state: same-tick double-tap sent two test emails, and the
 // password typed during the send was cleared as if it was the sent one.
 async function run(){if(lock.current||!pwRef.current)return;lock.current=true;
  const sentPw=pwRef.current;setBusy(true);setMsg('');setBad(false);
  try{const r=await fetch('/api/owner/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'testEmail',password:sentPw})});
   const d=await r.json().catch(()=>({}));
   if(r.ok&&d.ok===true){setMsg('Test email sent — check your inbox and spam folder.');if(pwRef.current===sentPw)setPw('');}
   else{setBad(true);setMsg(humanError({status:r.status,action:'Test email',permissionFrom:'an owner account',dataSafe:'Your saved email settings are unchanged.'}));}
  }catch{setBad(true);setMsg(NETWORK_ERROR('Test email'));}finally{lock.current=false;setBusy(false)}}
 return <div style={{marginTop:10}}>
  <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}>
   <input className="input" type="password" autoComplete="current-password" placeholder="Your password" aria-label="Your password" value={pw}
    onChange={e=>{setPw(e.target.value);setMsg('');setBad(false);}}
    onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();run();}}} style={{maxWidth:260,minHeight:48,fontSize:16}}/>
   <button type="button" className="btn small" onClick={run} disabled={busy||!pw} style={{minHeight:48}}>
    {busy?'Sending…':'Send test email to me'}</button>
   {!pw&&<span className="muted" style={{fontSize:13}}>Type your password first.</span>}
  </div>
  {msg?<p role={bad?'alert':'status'} style={{fontSize:13.5,margin:'8px 0 0',color:bad?'#b91c1c':'#15803d',fontWeight:600}}>{msg}</p>:null}
 </div>;
}
