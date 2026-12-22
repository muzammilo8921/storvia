'use client';
import CustomSelect from './custom-select';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {formatVariants} from '@/lib/variants';
import {EmptyState} from '@/components/empty-state';
import {emptyKindForResource} from '@/lib/empty-states';
import {useAlert,useConfirm} from '@/components/modal-drawer';
export type Field={key:string;label:string;type?:string;options?:string[];placeholder?:string};
export function Crud({slug,resource,items,fields,columns,addLabel='Add',readOnly=false}:{slug:string;resource:string;items:any[];fields:Field[];columns:{key:string;label:string}[];addLabel?:string;readOnly?:boolean}){
 const router=useRouter();const confirm=useConfirm();const alertDialog=useAlert();
 const [editing,setEditing]=useState<any>(null);const [show,setShow]=useState(false);
 const [form,setForm]=useState<any>({});const [err,setErr]=useState('');const [msg,setMsg]=useState('');
 const [deleting,setDeleting]=useState<any>(null);
 function open(item?:any){
   const f:any={};
   for(const field of fields){
     let v=item?item[field.key]:'';
     if(field.key==='variants'&&item?.variants)v=formatVariants(item.variants);
     if(field.type==='checkbox')v=item?!!item[field.key]:field.key!=='featured';
     // Selects must submit a real value: previously new items sent '' while the UI
     // displayed the first option, so product/discount/staff creation failed validation.
     // Default staff invites to least-privilege 'staff', not the first ('admin') option.
     if(field.type==='select'&&!item)v=field.key==='role'&&field.options?.includes('staff')?'staff':(field.options?.[0]||'');
     f[field.key]=v??'';
   }
   setForm(f);setEditing(item||null);setShow(true);setErr('');setMsg('');
 }
 async function save(e:any){
   e.preventDefault();setErr('');
   const url=editing?`/api/dashboard/${slug}/${resource}/${editing.id}`:`/api/dashboard/${slug}/${resource}`;
   const r=await fetch(url,{method:editing?'PATCH':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(form)});
   const d=await r.json().catch(()=>({}));
   if(r.ok){setShow(false);setMsg('Saved.');router.refresh()}else setErr(d.error||'Failed to save');
 }
 async function del(item:any){
   if(deleting)return;
   const label=String(item.title||item.name||item.subject||item.code||item.email||'this item');
   // Glass confirm (mounted ModalProvider) instead of native confirm();
   // danger dialogs focus Cancel, so a reflexive Enter cannot delete.
   if(!await confirm({title:`Delete “${label}”?`,description:'This cannot be undone.',confirmLabel:'Delete',cancelLabel:'Keep it',danger:true}))return;
   setDeleting(item.id);setMsg('');
   try{
     const r=await fetch(`/api/dashboard/${slug}/${resource}/${item.id}`,{method:'DELETE'});
     if(r.ok){if(editing?.id===item.id){setShow(false);setEditing(null);}router.refresh();}
     else{const d=await r.json().catch(()=>({}));
       await alertDialog({title:'Delete failed',description:d.error||'The item could not be deleted. Please try again.',confirmLabel:'OK'});}
   }catch{
     await alertDialog({title:'Delete failed',description:'Network error — check your connection and try again.',confirmLabel:'OK'});
   }finally{setDeleting(null);}
 }
 const fmt=(v:any)=>v===true?'Yes':v===false?'No':v==null||v===''?'—':String(v);
 return <div>
  <div className="row between" style={{margin:'18px 0'}}><span className="muted">{items.length} items</span>
  {fields.length>0&&<button className="btn" onClick={()=>open()}>{addLabel}</button>}</div>
  {msg&&<div className="success">{msg}</div>}
  {show&&<form className="card" onSubmit={save} style={{marginBottom:20}}>
   <h3 style={{marginTop:0}}>{editing?'Edit':'New'}</h3>{err&&<div className="error">{err}</div>}
   <div className="form-grid">{fields.map(f=><div key={f.key} style={f.type==='textarea'?{gridColumn:'1/-1'}:{}}>
    <label>{f.label}</label>
    {f.type==='textarea'?<textarea className="input" rows={f.key==='variants'?4:6} placeholder={f.placeholder} value={form[f.key]||''} onChange={e=>setForm({...form,[f.key]:e.target.value})}/>
    :f.type==='select'?<CustomSelect className="input" value={form[f.key]||f.options?.[0]||''} onChange={e=>setForm({...form,[f.key]:e.target.value})}>{(f.options||[]).map(o=><option key={o} value={o}>{o}</option>)}</CustomSelect>
    :f.type==='checkbox'?<input type="checkbox" checked={!!form[f.key]} onChange={e=>setForm({...form,[f.key]:e.target.checked})} style={{width:20,height:20}}/>
    :<input className="input" type={f.type||'text'} placeholder={f.placeholder} value={form[f.key]??''} onChange={e=>setForm({...form,[f.key]:e.target.value})}/>}
   </div>)}</div>
   <div className="row" style={{marginTop:18}}><button className="btn">Save</button><button type="button" className="btn secondary" onClick={()=>setShow(false)}>Cancel</button></div>
  </form>}
  <div className="card" style={{padding:8,overflowX:'auto'}}>
   {items.length===0?<EmptyState compact bare kind={emptyKindForResource(resource)} action={fields.length>0&&!show?{label:addLabel,onClick:()=>open()}:undefined}/>:
   <table><thead><tr>{columns.map(c=><th key={c.key}>{c.label}</th>)}<th>Actions</th></tr></thead>
   <tbody>{items.map(item=><tr key={item.id}>{columns.map(c=><td key={c.key}>{c.key==='image'&&item[c.key]?<img src={item[c.key]} alt="" style={{width:52,height:52,objectFit:'cover',borderRadius:10}}/>:c.key==='status'||c.key==='role'?<span className="pill">{fmt(item[c.key])}</span>:fmt(item[c.key])}</td>)}
    <td><div className="row">{fields.length>0&&<button className="btn secondary small" onClick={()=>open(item)}>Edit</button>}{!readOnly&&<button className="btn danger small" disabled={deleting===item.id} onClick={()=>del(item)}>{deleting===item.id?'Deleting…':'Delete'}</button>}</div></td></tr>)}</tbody></table>}
  </div>
 </div>
}
export function OrderStatus({slug,id,status}:{slug:string;id:string;status:string}){
 const router=useRouter();const [v,setV]=useState(status);const [msg,setMsg]=useState('');
 return <div className="row"><CustomSelect className="input" style={{width:200}} value={v} onChange={e=>setV(e.target.value)}>
  {['pending','confirmed','shipped','delivered','cancelled'].map(s=><option key={s}>{s}</option>)}</CustomSelect>
  <button className="btn" onClick={async()=>{const r=await fetch(`/api/dashboard/${slug}/orders/${id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({status:v})});if(r.ok){setMsg('Updated.');router.refresh()}}}>Update</button>
  {msg&&<span className="pill">{msg}</span>}</div>
}
export function CampaignForm({slug}:{slug:string}){
 const [form,setForm]=useState({subject:'',body:''});const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
 return <form className="card" style={{marginTop:20}} onSubmit={async e=>{e.preventDefault();setBusy(true);setErr('');setMsg('');
  const r=await fetch(`/api/dashboard/${slug}/campaign`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(form)});
  const d=await r.json().catch(()=>({}));setBusy(false);
  if(r.ok)setMsg(`Campaign sent to ${d.sent} subscribers.`);else setErr(d.error||'Failed')}}>
  <h3 style={{marginTop:0}}>Send campaign</h3>{msg&&<div className="success">{msg}</div>}{err&&<div className="error">{err}</div>}
  <label>Subject</label><input className="input" required value={form.subject} onChange={e=>setForm({...form,subject:e.target.value})}/>
  <label>Message</label><textarea className="input" rows={6} required value={form.body} onChange={e=>setForm({...form,body:e.target.value})}/>
  <button className="btn" style={{marginTop:16}} disabled={busy}>{busy?'Sending...':'Send to subscribers'}</button>
  <p className="muted" style={{fontSize:13}}>Uses your SMTP settings from .env. Without SMTP, messages are logged on the server.</p>
 </form>
}
