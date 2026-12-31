'use client';
import {useRef,useState} from 'react';
import {toast} from './toast';

/** Full-store export (dec31-next128): the backup carries every
 *  customer/order/subscriber, so the server needs the seller's
 *  password (POST + reauth) — a plain download link no longer works.
 *  Click reveals one masked field; password is sent once, cleared
 *  after every attempt, and never stored. */
export function ExportAllButton({slug,format,label,className,title}:{
  slug:string;format:'zip'|'json';label:string;className?:string;title?:string;
}){
  const [open,setOpen]=useState(false);
  const [pw,setPw]=useState('');
  const [busy,setBusy]=useState(false);
  const [err,setErr]=useState('');
  const inputRef=useRef<HTMLInputElement>(null);
  const id=`export-all-${format}-password`;

  async function download(){
    if(busy||!pw)return;
    setBusy(true);setErr('');
    try{
      const r=await fetch(`/api/dashboard/${encodeURIComponent(slug)}/export-all?format=${format}`,
        {method:'POST',headers:{'Content-Type':'application/json'},
         body:JSON.stringify({password:pw})});
      if(!r.ok){
        const d=await r.json().catch(()=>({}));
        setErr(r.status===401
          ?'Password did not match — nothing was downloaded.'
          :(d?.error||'Export failed — nothing was downloaded. Try again.'));
        return;
      }
      const blob=await r.blob();
      const name=(r.headers.get('content-disposition')||'')
        .match(/filename="([^"]+)"/)?.[1]
        ||`${slug}-export.${format==='zip'?'zip':'json'}`;
      const url=URL.createObjectURL(blob);
      const a=document.createElement('a');
      a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),4000);
      setOpen(false);
      toast.success('Export downloaded — check your downloads.');
    }catch{
      setErr('Export failed — nothing was downloaded. Try again.');
    }finally{
      setPw('');setBusy(false);
    }
  }

  if(!open)return <button type="button" className={className||'btn secondary small'}
    style={{minHeight:44,display:'inline-flex',alignItems:'center'}} title={title}
    onClick={()=>{setOpen(true);setErr('');setTimeout(()=>inputRef.current?.focus(),0)}}>
    {label}</button>;

  return <span style={{display:'inline-flex',gap:8,flexWrap:'wrap',alignItems:'center'}}>
    <input ref={inputRef} id={id} className="input" type="password"
      autoComplete="current-password" maxLength={200} value={pw}
      placeholder="Your password" aria-label="Your password to download the full export"
      style={{width:190,minHeight:44}}
      onChange={e=>{setPw(e.target.value);setErr('')}}
      onKeyDown={e=>{if(e.key==='Enter')download()}}/>
    <button type="button" className={className||'btn secondary small'}
      style={{minHeight:44,display:'inline-flex',alignItems:'center'}}
      disabled={busy||!pw} onClick={download}>
      {busy?'Preparing…':`Download ${label}`}</button>
    <button type="button" className="btn small" disabled={busy}
      style={{minHeight:44,display:'inline-flex',alignItems:'center'}}
      onClick={()=>{setOpen(false);setPw('');setErr('')}}>Cancel</button>
    {err&&<span role="alert" style={{color:'#b91c1c',fontSize:13}}>{err}</span>}
  </span>;
}
