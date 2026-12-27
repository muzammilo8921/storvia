'use client';
import CustomSelect from './custom-select';
import {humanError} from '@/lib/human-status';
import {useState} from 'react';import {useRouter} from 'next/navigation';
import {useConfirm} from './modal-drawer';import {toast} from './toast';
export function OwnerAction({action,id,label,confirmText,danger,extra}:{action:string;id?:string;label:string;confirmText?:string;danger?:boolean;extra?:any}){
 const router=useRouter();const confirm=useConfirm();const [busy,setBusy]=useState(false);
 return <button type="button" style={{minHeight:44}} className={danger?'btn danger small':'btn secondary small'} disabled={busy} aria-busy={busy} onClick={async()=>{
  if(busy)return;
  // Glass confirm (mounted ModalProvider) instead of native confirm();
  // danger dialogs focus Cancel, so a reflexive Enter can't delete.
  if(confirmText&&!(await confirm({title:confirmText,confirmLabel:label,cancelLabel:'Keep it',danger:!!danger})))return;
  setBusy(true);
  try{
   const r=await fetch('/api/owner',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,id:id||'',...(extra||{})})});
   const d=await r.json().catch(()=>({}));
   if(!r.ok){toast.error(humanError({status:r.status,server:d.error,action:'That action',dataSafe:'Nothing was changed.'}));return}
   toast.success(`${label} done.`);
   router.refresh();
  }catch{
   toast.error('Network error — nothing was changed. Please try again.');
  }finally{setBusy(false)}
 }}>{busy?'Working…':label}</button>
}
export function PlanSelect({storeId,plan,plans}:{storeId:string;plan:string;plans:string[]}){
 const router=useRouter();
 return <CustomSelect className="input" style={{width:140,padding:'7px 10px'}} value={plan} onChange={async e=>{
  await fetch('/api/owner',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'store.plan',id:storeId,plan:e.target.value})});
  router.refresh();
 }}>{[...new Set([...plans,plan])].map(p=><option key={p} value={p}>{p}</option>)}</CustomSelect>
}
export function OwnerForm({action,fields,button,initial,extra}:{action:string;fields:{name:string;label:string;type?:string;placeholder?:string}[];button:string;initial?:Record<string,any>;extra?:Record<string,any>}){
 const router=useRouter();const [v,setV]=useState<any>(initial||{});const [msg,setMsg]=useState('');const [err,setErr]=useState('');
 return <form className="card" style={{marginTop:18}} onSubmit={async e=>{e.preventDefault();setMsg('');setErr('');
  const r=await fetch('/api/owner',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...(extra||{}),...v})});
  const d=await r.json().catch(()=>({}));
  if(r.ok){setMsg(d.sent!==undefined?`Sent to ${d.sent} subscribers.`:'Saved.');if(!initial)setV({});router.refresh()}else setErr(humanError({status:r.status,server:d.error,action:'That action',dataSafe:'Nothing was changed.'}))}}>
  {msg&&<div className="success">{msg}</div>}{err&&<div className="error">{err}</div>}
  <div className="form-grid">{fields.map(f=><div key={f.name}><label>{f.label}</label>
   {f.type==='textarea'?<textarea className="input" rows={4} placeholder={f.placeholder} value={v[f.name]||''} onChange={e=>setV({...v,[f.name]:e.target.value})}/>
   :<input className="input" type={f.type||'text'} placeholder={f.placeholder} value={v[f.name]||''} onChange={e=>setV({...v,[f.name]:e.target.value})}/>}</div>)}</div>
  <button className="btn" style={{marginTop:16}}>{button}</button>
 </form>
}
export function SettingForm({initial}:{initial:Record<string,string>}){
 const router=useRouter();const [v,setV]=useState(initial);const [msg,setMsg]=useState('');
 const keys=[['siteName','Site name'],['supportEmail','Support email'],['maintenance','Maintenance mode (on/off)'],['signupOpen','Signups open (on/off)'],['announcementBar','Platform announcement bar']];
 return <form className="card" style={{marginTop:18}} onSubmit={async e=>{e.preventDefault();
  for(const [k] of keys)await fetch('/api/owner',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'setting.save',key:k,value:v[k]||''})});
  setMsg('Settings saved.');router.refresh()}}>
  {msg&&<div className="success">{msg}</div>}
  {keys.map(([k,label])=><div key={k}><label>{label}</label><input className="input" value={v[k]||''} onChange={e=>setV({...v,[k]:e.target.value})}/></div>)}
  <button className="btn" style={{marginTop:16}}>Save settings</button>
 </form>
}
