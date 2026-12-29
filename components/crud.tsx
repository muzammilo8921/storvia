'use client';
import CustomSelect from './custom-select';
import {useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {formatVariants} from '@/lib/variants';
import {EmptyState} from '@/components/empty-state';
import {emptyKindForResource} from '@/lib/empty-states';
import {useAlert,useConfirm} from '@/components/modal-drawer';
import {EmailBuilder} from '@/components/email-builder';
import {PanelPagination} from '@/components/panel-pagination';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {SaveStatus} from './save-status';
import {useUnsavedGuard} from './use-unsaved-guard';
export type Field={key:string;label:string;type?:string;options?:string[];placeholder?:string};
export function Crud({slug,resource,items,fields,columns,addLabel='Add',readOnly=false,hideDelete=false}:{slug:string;resource:string;items:any[];fields:Field[];columns:{key:string;label:string}[];addLabel?:string;readOnly?:boolean;hideDelete?:boolean}){
 const router=useRouter();const confirm=useConfirm();const alertDialog=useAlert();
 const [editing,setEditing]=useState<any>(null);const [show,setShow]=useState(false);
 const [form,setForm]=useState<any>({});const [err,setErr]=useState('');const [msg,setMsg]=useState('');
 const [deleting,setDeleting]=useState<any>(null);const formRef=useRef<HTMLFormElement>(null);
 // deleting is set only after the confirm: a second row's Delete
 // queued a second dialog and both deletes ran.
 const deletingRef=useRef(false);
 const [saving,setSaving]=useState(false);const [snap,setSnap]=useState('');
 // saving state is stale same-tick: double Enter/double-tap submitted
 // twice and created two items. Lock + current-form mirror in refs.
 const savingRef=useRef(false);const formRef2=useRef('');formRef2.current=JSON.stringify(form);
 const triggerRef=useRef<HTMLElement|null>(null); // focus returns here when the form closes
 const [page,setPage]=useState(1);const [perPage,setPerPage]=useState(20);
 const [query,setQuery]=useState('');
 const dirty=show&&JSON.stringify(form)!==snap;
 useUnsavedGuard(dirty,resource+' changes');
 // One search for every Crud list (gift cards, discounts, subscribers,
 // reviews, staff…): matches the shown columns plus common name fields.
 const q=query.trim().toLowerCase();
 const shown=q?items.filter((it:any)=>[...columns.map(c=>c.key),'title','name','code','email','subject']
   .some(k=>String(it?.[k]??'').toLowerCase().includes(q))):items;
 const curPage=Math.min(page,Math.max(1,Math.ceil(shown.length/perPage)));
 const pageItems=shown.slice((curPage-1)*perPage,curPage*perPage);
 useEffect(()=>{if(show){formRef.current?.scrollIntoView({behavior:'smooth',block:'start'});formRef.current?.querySelector<HTMLElement>('input,textarea,button.sv-select-btn')?.focus({preventScroll:true});}},[show]);
 async function open(item?:any,ev?:any){
   if(savingRef.current)return; // a save finishing would close the newly opened form
   if(ev?.currentTarget)triggerRef.current=ev.currentTarget;
   if(show&&JSON.stringify(form)!==snap&&!(await confirm({title:'Discard unsaved changes?',description:'What you typed here has not been saved. Opening another item discards it.',confirmLabel:'Discard',cancelLabel:'Keep editing',danger:true})))return;
   const f:any={};
   for(const field of fields){
     let v=item?item[field.key]:'';
     if(field.key==='variants'&&item?.variants)v=formatVariants(item.variants);
     if(field.type==='checkbox')v=item?!!item[field.key]:['active','published'].includes(field.key); // opt-in flags (firstOrderOnly etc.) start off
     // Selects must submit a real value: previously new items sent '' while the UI
     // displayed the first option, so product/discount/staff creation failed validation.
     // Default staff invites to least-privilege 'staff', not the first ('admin') option.
     if(field.type==='select'&&!item)v=field.key==='role'&&field.options?.includes('staff')?'staff':(field.options?.[0]||'');
     f[field.key]=v??'';
   }
   setForm(f);setSnap(JSON.stringify(f));setEditing(item||null);setShow(true);setErr('');setMsg('');
    requestAnimationFrame(()=>formRef.current?.scrollIntoView({behavior:'smooth',block:'start'}));
 }
 async function cancel(){
   if(savingRef.current)return;
   if(JSON.stringify(form)!==snap&&!(await confirm({title:'Discard unsaved changes?',description:'What you typed here has not been saved. Discard it?',confirmLabel:'Discard',cancelLabel:'Keep editing',danger:true})))return;
   setShow(false);setErr('');triggerRef.current?.focus?.();
 }
 async function save(e:any){
   e.preventDefault();if(savingRef.current)return;savingRef.current=true;setSaving(true);setErr('');setMsg('');
   const sentForm=JSON.stringify(form);const wasEditing=!!editing;
   const url=editing?`/api/dashboard/${slug}/${resource}/${editing.id}`:`/api/dashboard/${slug}/${resource}`;
   try{
   const r=await fetch(url,{method:editing?'PATCH':'POST',headers:{'Content-Type':'application/json'},body:sentForm});
   const d=await r.json().catch(()=>({}));
   // 200 {ok:false} is a refusal, not a save (payments route does this).
   if(r.ok&&d?.ok!==false){setSnap(sentForm);
     // Typing during the save was eaten by closing the form under a
     // plain "Saved." — keep newer edits open and dirty instead.
     if(formRef2.current===sentForm){setShow(false);setMsg('Saved.');requestAnimationFrame(()=>triggerRef.current?.focus?.());}
     else setMsg('Saved — your newer edits are not saved yet.'+(wasEditing?' Tap Save again.':' Saving again creates another copy, so check the list first.'));
     router.refresh()}
   else setErr(humanError({status:r.status,server:typeof d?.error==='string'?d.error:typeof d?.message==='string'?d.message:undefined,dataSafe:'Nothing was saved — your edits are still here.'}));
   }catch{setErr(NETWORK_ERROR())}
   finally{savingRef.current=false;setSaving(false);}
 }
 async function del(item:any){
   if(deleting||deletingRef.current)return;deletingRef.current=true;
   try{
   const label=String(item.title||item.name||item.subject||item.code||item.email||'this item');
   // Glass confirm (mounted ModalProvider) instead of native confirm();
   // danger dialogs focus Cancel, so a reflexive Enter cannot delete.
   const unsavedHere=show&&editing?.id===item.id&&JSON.stringify(form)!==snap;
   if(!await confirm({title:`Delete “${label}”?`,description:'This cannot be undone.'+(unsavedHere?' Your unsaved edits to it are discarded too.':''),confirmLabel:'Delete',cancelLabel:'Keep it',danger:true}))return;
   setDeleting(item.id);setMsg('');
   try{
     const r=await fetch(`/api/dashboard/${slug}/${resource}/${item.id}`,{method:'DELETE'});
     const d=await r.json().catch(()=>({}));
     if(r.ok&&d?.ok!==false){if(editing?.id===item.id){setShow(false);setEditing(null);}setMsg(`Deleted “${label}”.`);router.refresh();}
     else{
       await alertDialog({title:'Delete failed',description:humanError({status:r.status,server:typeof d?.error==='string'?d.error:typeof d?.message==='string'?d.message:undefined,action:'Delete',dataSafe:'The item was not deleted.'}),confirmLabel:'OK'});}
   }catch{
     await alertDialog({title:'Delete failed',description:'Network error — check your connection and try again.',confirmLabel:'OK'});
   }finally{setDeleting(null);}
   }finally{deletingRef.current=false;}
 }
 const fmt=(v:any)=>v===true?'Yes':v===false?'No':v==null||v===''?'—':String(v);
 return <div>
  <div className="row" style={{margin:'18px 0',gap:8,flexWrap:'wrap',width:'100%'}}>
  {items.length>0&&<input className="input" type="search" style={{flex:'1 1 200px',minWidth:0,width:'auto',minHeight:44}} placeholder="Search…" aria-label="Search this list" value={query} onChange={e=>{setQuery(e.target.value);setPage(1);setMsg('')}}/>}
  {q&&<span className="muted" role="status">{shown.length} of {items.length}</span>}
  {fields.length>0&&<button className="btn" style={{minHeight:44,marginLeft:'auto'}} disabled={saving} onClick={e=>open(undefined,e)}>{addLabel}</button>}</div>
  {show&&<form ref={formRef} className="card" onSubmit={save} style={{marginBottom:20}}>
   <h3 style={{marginTop:0}}>{editing?'Edit':'New'}</h3>
   <div className="form-grid">{fields.map(f=><div key={f.key} style={f.type==='textarea'?{gridColumn:'1/-1'}:{}}>
    <label htmlFor={`crud-${resource}-${f.key}`}>{f.label}</label>
    {f.type==='textarea'?<textarea id={`crud-${resource}-${f.key}`} className="input" rows={f.key==='variants'?4:6} placeholder={f.placeholder} value={form[f.key]||''} onChange={e=>{setErr('');setForm({...form,[f.key]:e.target.value})}}/>
    :f.type==='select'?<CustomSelect id={`crud-${resource}-${f.key}`} aria-label={f.label} className="input" value={form[f.key]||f.options?.[0]||''} onChange={e=>{setErr('');setForm({...form,[f.key]:e.target.value})}}>{(f.options||[]).map(o=><option key={o} value={o}>{o}</option>)}</CustomSelect>
    :f.type==='checkbox'?<label style={{display:'flex',alignItems:'center',gap:10,minHeight:44,cursor:'pointer',fontWeight:400}}><input id={`crud-${resource}-${f.key}`} type="checkbox" checked={!!form[f.key]} onChange={e=>{setErr('');setForm({...form,[f.key]:e.target.checked})}} style={{width:20,height:20}}/>{form[f.key]?'On':'Off'}</label>
    :<input id={`crud-${resource}-${f.key}`} className="input" type={f.type||'text'} placeholder={f.placeholder} value={form[f.key]??''} onChange={e=>{setErr('');setForm({...form,[f.key]:e.target.value})}}/>}
   </div>)}</div>
   {err&&<div className="error" role="alert" style={{marginTop:18}}>{err}</div>}
   <div className="row" style={{marginTop:18,gap:10,flexWrap:'wrap'}}><button className="btn" style={{minHeight:44}} disabled={saving}>{saving?'Saving…':'Save'}</button><button type="button" className="btn secondary" style={{minHeight:44}} disabled={saving} onClick={cancel}>Cancel</button>{/* Fresh blank form must not claim green "Saved". */}{(editing||dirty)&&<SaveStatus busy={saving} dirty={dirty}/>}</div>
  </form>}
  {msg&&<div className="success" role="status">{msg}</div>}
  <div className="card" style={{padding:8,overflowX:'visible'}}>
   {items.length===0?<EmptyState compact bare kind={emptyKindForResource(resource)} />:
   shown.length===0?<p className="muted" style={{padding:16}}>Nothing matches “{query.trim()}”. <button type="button" className="btn secondary small" style={{minHeight:44}} onClick={()=>{setQuery('');setPage(1)}}>Clear search</button></p>:
   <table><thead><tr>{columns.map(c=><th key={c.key}>{c.label}</th>)}<th>Actions</th></tr></thead>
   <tbody>{pageItems.map(item=><tr key={item.id}>{columns.map(c=><td key={c.key}>{c.key==='image'&&item[c.key]?<img src={item[c.key]} alt="" loading="lazy" decoding="async" width={52} height={52} style={{width:52,height:52,objectFit:'cover',borderRadius:10}}/>:c.key==='status'||c.key==='role'?<span className="pill">{fmt(item[c.key])}</span>:fmt(item[c.key])}</td>)}
    <td><div className="row">{fields.length>0&&!readOnly&&<button className="btn secondary small" style={{minHeight:44}} disabled={saving} onClick={e=>open(item,e)}>Edit</button>}{!readOnly&&!hideDelete&&<button className="btn danger small" style={{minHeight:44}} disabled={!!deleting} onClick={()=>del(item)}>{deleting===item.id?'Deleting…':'Delete'}</button>}</div></td></tr>)}</tbody></table>}
  </div>
  <PanelPagination page={curPage} perPage={perPage} total={shown.length} label="List pages"
   onSelect={(pg,per)=>{setPerPage(per);setPage(pg);setMsg('');}}/>
 </div>
}
export function CampaignForm({slug,segments}:{slug:string;segments?:{id:string;label:string;count:number}[]}){
 const [form,setForm]=useState({subject:'',preheader:'',body:'',html:'',ctaLabel:'',ctaUrl:'',segment:'all'});
 const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [errField,setErrField]=useState('');
 const [busy,setBusy]=useState('');const [password,setPassword]=useState('');
 const busyRef=useRef(''); // busy state is stale same-tick: double submit sent twice
 const formCurRef=useRef('');formCurRef.current=JSON.stringify(form);
 // After a real send the form disarms: subject/body/password cleared and
 // Send stays off until a new subject+message are typed, so an accidental
 // second tap cannot re-send the same campaign.
 const [sentOnce,setSentOnce]=useState(false);
 const [fresh,setFresh]=useState<Record<string,number>|null>(null);
 const opts=(segments?.length?segments:[{id:'all',label:'All subscribed',count:0}])
  .map(o=>({...o,count:fresh&&o.id in fresh?fresh[o.id]:o.count}));
 const confirm=useConfirm();
 // Typed campaign + password used to vanish silently on sidebar leave.
 useUnsavedGuard(!!(form.subject||form.preheader||form.body||form.html||form.ctaLabel||form.ctaUrl||password||form.segment!=='all'),'campaign changes');
 const clearField=(f:string)=>{if(errField===f){setErr('');setErrField('')}setMsg('')};
 const audience=opts.find(o=>o.id===form.segment);
 const armed=!!form.subject.trim()&&!!(form.body.trim()||form.html.trim());
 function fail(field:string,text:string){setErrField(field);setErr(text)}
 async function send(mode:'send'|'test'){
  // Single-flight from the FIRST tap: busy is set before validation,
  // the fresh-count fetch and the confirm, so double-click/Enter can
  // never stack two confirms or two sends.
  if(busyRef.current)return;busyRef.current=mode;setBusy(mode);setErr('');setErrField('');setMsg('');let attempted=false;
  const sentForm=JSON.stringify(form);
  try{
   const ctaHalf=!!form.ctaLabel.trim()!==!!form.ctaUrl.trim();
   const ctaBad=!!form.ctaUrl.trim()&&!/^https:\/\//i.test(form.ctaUrl.trim());
   if(!form.subject.trim()){fail('subject','Write a subject first — subscribers see it in their inbox.');return}
   if(!form.body.trim()&&!form.html.trim()){fail('body','The email is empty — write the message before sending.');return}
   if(ctaHalf){fail(form.ctaLabel.trim()?'ctaUrl':'ctaLabel',form.ctaLabel.trim()?'Button text is set but the button link is empty — add the link or clear the text.':'Button link is set but the button text is empty — add text or clear the link.');return}
   if(ctaBad){fail('ctaUrl','Button link must start with https:// so subscribers land on a safe page.');return}
   if(mode==='send'){
    // Fresh recipient count right before the confirm — never the stale
    // page-load prop. If it cannot be verified, do not send blind.
    let count:number|null=null;
    try{
     const r=await fetch(`/api/dashboard/${slug}/marketing`);
     const d=await r.json().catch(()=>null);
     const counts=d?.data?.segmentCounts;
     if(r.ok&&counts&&typeof counts[form.segment]==='number'){count=counts[form.segment];setFresh(counts)}
    }catch{/* handled below */}
    if(count===null){fail('segment','Could not check how many subscribers would receive this — nothing was sent. Check your connection and tap Send again.');return}
    if(count===0){fail('segment',`No confirmed subscribers in “${audience?.label||'this audience'}” right now — there is nobody to send to. Pick another audience or wait for subscribers to confirm.`);return}
    if(!(await confirm({title:`Send to ${audience?.label||'subscribers'} (${count})?`,description:'This email goes out now and cannot be taken back. Send a test to yourself first if you have not.',confirmLabel:'Send now',cancelLabel:'Not yet'})))return;
   }
   attempted=true;
   const r=await fetch(`/api/dashboard/${slug}/campaign`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...form,mode,password})});
   const d=await r.json().catch(()=>({}));
   if(r.ok&&d?.ok!==false){
    const newer=formCurRef.current!==sentForm;
    setMsg((mode==='test'?(d.dev?'Test created, but email is not configured yet (nothing delivered).':'Test email sent to you.')
     :`Campaign sent to ${d.sent} of ${d.recipients} recipients.`+(d.failed?` ${d.failed} failed.`:'')+(d.suppressed?` ${d.suppressed} suppressed skipped.`:''))
     +(newer?' Your newer edits were not sent.':''));
    // Clearing after a send ate a subject/body typed while it sent.
    if(mode==='send'){setSentOnce(true);if(!newer)setForm(f=>({...f,subject:'',preheader:'',body:'',html:'',ctaLabel:'',ctaUrl:''}))}
   }else fail('password',humanError({status:r.status,server:typeof d?.error==='string'?d.error:typeof d?.message==='string'?d.message:undefined,action:'Campaign',dataSafe:'Nothing was sent.'}));
  }catch{fail('password',NETWORK_ERROR('Campaign'))}
  finally{if(attempted)setPassword('');busyRef.current='';setBusy('')}
 }
 const fieldErr=(f:string)=>err&&errField===f
  ?<p id={`campaign-${f}-err`} role="alert" style={{color:'#b91c1c',fontWeight:700,margin:'6px 0 0',fontSize:13}}>{err}</p>:null;
 return <form className="card" style={{marginTop:20}} onSubmit={e=>{e.preventDefault();send('send')}}>
  <h3 style={{marginTop:0}}>Send campaign</h3>
  <p className="muted">Only confirmed subscribers. Max 1,000 recipients and 3 campaigns per day — bigger audiences are refused, never partly sent. Every email carries an unsubscribe link.</p>
  <label htmlFor="campaign-segment">Audience</label>
  <CustomSelect id="campaign-segment" className="input" value={form.segment} aria-describedby={errField==='segment'?'campaign-segment-err':undefined} onChange={(e:any)=>{clearField('segment');setForm({...form,segment:e.target.value})}}>
   {opts.map(o=><option key={o.id} value={o.id}>{o.label} ({o.count})</option>)}
  </CustomSelect>
  {fieldErr('segment')}
  <label htmlFor="campaign-subject">Subject</label><input id="campaign-subject" className="input" required value={form.subject} aria-invalid={errField==='subject'} aria-describedby={errField==='subject'?'campaign-subject-err':undefined} onChange={e=>{clearField('subject');setForm({...form,subject:e.target.value})}}/>
  {fieldErr('subject')}
  <label htmlFor="campaign-preheader">Preview text (optional)</label><input id="campaign-preheader" className="input" value={form.preheader} onChange={e=>{setMsg('');setForm({...form,preheader:e.target.value})}}/>
  <EmailBuilder body={form.body} setBody={v=>{clearField('body');setForm({...form,body:v})}} html={form.html} setHtml={v=>{clearField('body');setForm({...form,html:v})}} subject={form.subject} setSubject={v=>{clearField('subject');setForm({...form,subject:v})}} storeName={slug}/>
  {fieldErr('body')}
  <div className="row" style={{gap:12,flexWrap:'wrap',width:'100%'}}>
   <div style={{flex:'1 1 180px'}}><label htmlFor="campaign-cta-label">Button text (optional)</label><input id="campaign-cta-label" className="input" value={form.ctaLabel} aria-invalid={errField==='ctaLabel'} aria-describedby={errField==='ctaLabel'?'campaign-ctaLabel-err':undefined} onChange={e=>{clearField('ctaLabel');setForm({...form,ctaLabel:e.target.value})}}/>{fieldErr('ctaLabel')}</div>
   <div style={{flex:'2 1 240px'}}><label htmlFor="campaign-cta-url">Button link</label><input id="campaign-cta-url" className="input" type="url" placeholder="https://…" value={form.ctaUrl} aria-invalid={errField==='ctaUrl'} aria-describedby={errField==='ctaUrl'?'campaign-ctaUrl-err':undefined} onChange={e=>{clearField('ctaUrl');setForm({...form,ctaUrl:e.target.value})}}/>{fieldErr('ctaUrl')}</div>
  </div>
  <label htmlFor="campaign-password" style={{display:'block',marginTop:14}}>Your password (required to send or test)</label>
  <input id="campaign-password" className="input" type="password" autoComplete="current-password" value={password} aria-invalid={errField==='password'} aria-describedby={errField==='password'?'campaign-password-err':undefined} onChange={e=>{clearField('password');setPassword(e.target.value)}} placeholder="Confirm with your password"/>
  {fieldErr('password')}
  {msg&&<div className="success" role="status" style={{marginTop:16}}>{msg}</div>}
  {err&&!errField&&<div className="error" role="alert" style={{marginTop:16}}>{err}</div>}
  {sentOnce&&!armed&&<p className="muted" role="status">Campaign sent — write a new subject and message to send another.</p>}
  <div className="row" style={{gap:12,marginTop:16,flexWrap:'wrap',width:'100%'}}>
   <button className="btn" style={{minHeight:44}} disabled={!!busy||(sentOnce&&!armed)}>{busy==='send'?'Sending...':'Send campaign'}</button>
   <button className="btn secondary" type="button" style={{minHeight:44}} disabled={!!busy||(sentOnce&&!armed)} onClick={()=>send('test')}>{busy==='test'?'Sending test...':'Send test to me'}</button>
  </div>
 </form>
}
