'use client';
import {useRef,useState} from 'react';

/** Owner platform backup (dec31-next143): wires the existing
 *  POST /api/owner/backup (next142) into Owner Settings. The file
 *  carries every user/store/order, so the server needs the owner
 *  password again (reauth) — reuses the Integrations tab password
 *  field, sent once and cleared after every attempt. Success is
 *  only claimed after the response parses as a real storvia-backup
 *  manifest; a capped (truncated) export is downloaded but named
 *  incomplete, never read as a full backup. Manual download only —
 *  no automated/scheduled backup exists behind this button. */
export function OwnerBackupButton({password,onPasswordUsed}:{
  password:string;onPasswordUsed:(sent:string)=>void;
}){
  const [busy,setBusy]=useState(false);
  const [res,setRes]=useState<{msg:string;err:string}|null>(null);
  const lockRef=useRef(false);

  async function download(){
    if(lockRef.current||!password)return;
    lockRef.current=true;setBusy(true);setRes(null);
    const sentPw=password;
    try{
      let r:Response;
      try{
        r=await fetch('/api/owner/backup',{method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({password:sentPw})});
      }catch{
        setRes({msg:'',err:'Connection problem — nothing was downloaded. Try again.'});
        return;
      }
      if(!r.ok){
        const d=await r.json().catch(()=>({}));
        setRes({msg:'',err:r.status===401
          ?'Password did not match — nothing was downloaded.'
          :r.status===403?'Owner only — nothing was downloaded.'
          :r.status===429?'Too many backups — wait a while, then try again. Nothing was downloaded.'
          :(typeof d?.error==='string'&&d.error?d.error:'Backup failed — nothing was downloaded. Try again.')});
        return;
      }
      const text=await r.text();
      let parsed:any=null;
      try{parsed=JSON.parse(text);}catch{/* handled below */}
      const total=parsed?.manifest?.totalRecords;
      if(parsed?.manifest?.kind!=='storvia-backup'||typeof total!=='number'||!parsed?.data){
        setRes({msg:'',err:'The backup could not be verified — nothing was downloaded. Try again.'});
        return;
      }
      const capped=Object.entries(parsed.truncated||{})
        .filter(([,v])=>v===true).map(([k])=>k);
      const headerCapped=(r.headers.get('x-backup-truncated')||'')
        .split(',').map(s=>s.trim()).filter(s=>s&&s!=='none');
      const incomplete=[...new Set([...capped,...headerCapped])];
      const name=(r.headers.get('content-disposition')||'')
        .match(/filename="([^"]+)"/)?.[1]
        ||`storvia-backup-${new Date().toISOString().slice(0,10)}.json`;
      const url=URL.createObjectURL(new Blob([text],{type:'application/json'}));
      const a=document.createElement('a');
      a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),4000);
      setRes(incomplete.length
        ?{msg:'',err:`Backup downloaded (${total} records) but INCOMPLETE — these hit the export cap: ${incomplete.join(', ')}. Keep it, but do not rely on it as a full backup.`}
        :{msg:`Backup downloaded — ${total} records. Check your downloads and keep the file somewhere safe.`,err:''});
    }finally{
      onPasswordUsed(sentPw);
      lockRef.current=false;setBusy(false);
    }
  }

  return <div style={{display:'grid',gap:8,marginTop:10}}>
    <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}>
      <button type="button" className="btn small" style={{minHeight:48}}
        disabled={busy||!password} onClick={download}>
        {busy?'Preparing backup…':'Download platform backup'}</button>
      {!password&&<span className="muted" style={{fontSize:13}}>
        Type your password at the top of this tab first — the backup
        holds every user, store and order.</span>}
    </div>
    {res?.msg&&<p role="status" style={{margin:0,color:'#15803d',fontWeight:650,fontSize:13.5}}>{res.msg}</p>}
    {res?.err&&<p role="alert" style={{margin:0,color:'#b91c1c',fontWeight:650,fontSize:13.5}}>{res.err}</p>}
  </div>;
}
