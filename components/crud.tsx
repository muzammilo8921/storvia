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
import {matchPanelSearch} from './panel-search';
import {panelLabel} from './panel-label';
export type Field={key:string;label:string;type?:string;options?:string[];placeholder?:string};
// dec31-next140 adaa: editFields/editLabel separate the edit form from
// the add form (newsletter add=email, but the only real edit is
// Unsubscribe — the old shared email field always 400'd on save).
// Per-row __canEdit/__canDelete/__actionNote gate buttons the API
// would refuse; type:'readonly' fields display only, never submit.
// dec31-next141: the note also shows when Edit alone is gated and
// Delete is hidden for the whole list (staff "Owner only"/"Your
// row"), once — never duplicated beside a gated Delete.
// dec31-next147 adaa: pendingConfirmCreate (newsletter invite) — the
// API only starts double opt-in, it never creates a subscribed row,
// and re-inviting a listed address returns that same row id. Plain
// "Add subscriber" + "Saved." told the seller they had joined, and
// the new-id echo check called a re-invite unconfirmed.
// dec31-next148 adaa: staffInviteCreate (Settings → Staff) — same
// shape: POST always returns status 'invited' (fresh or re-invite of
// the listed row, incl. an active staffer reset to invited), mail is
// best-effort with its result discarded. "Saved." read as joined and
// the new-id echo called a re-invite unconfirmed.
export function Crud({slug,resource,items,fields,columns,addLabel='Add',readOnly=false,hideDelete=false,hideAdd=false,editFields,editLabel,createNote,pendingConfirmCreate=false,staffInviteCreate=false}:{slug:string;resource:string;items:any[];fields:Field[];columns:{key:string;label:string}[];addLabel?:string;readOnly?:boolean;hideDelete?:boolean;hideAdd?:boolean;editFields?:Field[];editLabel?:string;createNote?:string;pendingConfirmCreate?:boolean;staffInviteCreate?:boolean}){
 const inviteCreate=pendingConfirmCreate||staffInviteCreate;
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
 // Corrupt rows (null, object title/code) crashed the list or printed
 // [object Object] as fact on discounts/giftcards/staff/reviews.
 const safeItems=(Array.isArray(items)?items:[]).filter((it:any)=>it&&typeof it==='object'&&(typeof it.id==='string'||typeof it.id==='number'));
 // dec30-next96: "eid10"/"sale eid"/"eid ۱۰" hid the EID-10 row.
 const shown=q?safeItems.filter((it:any)=>matchPanelSearch(
   [...columns.map(c=>c.key),'title','name','code','email','subject']
   .map(k=>it?.[k]).filter(v=>typeof v==='string'||typeof v==='number').join(' '),query)):safeItems;
 const curPage=Math.min(page,Math.max(1,Math.ceil(shown.length/perPage)));
 const pageItems=shown.slice((curPage-1)*perPage,curPage*perPage);
 useEffect(()=>{if(show){formRef.current?.scrollIntoView({behavior:'smooth',block:'start'});formRef.current?.querySelector<HTMLElement>('input,textarea,button.sv-select-btn')?.focus({preventScroll:true});}},[show]);
 async function open(item?:any,ev?:any){
   if(savingRef.current)return; // a save finishing would close the newly opened form
   if(ev?.currentTarget)triggerRef.current=ev.currentTarget;
   if(show&&JSON.stringify(form)!==snap&&!(await confirm({title:'Discard unsaved changes?',description:'What you typed here has not been saved. Opening another item discards it.',confirmLabel:'Discard',cancelLabel:'Keep editing',danger:true})))return;
   const f:any={};
   for(const field of (item?(editFields??fields):fields)){
     let v=item?item[field.key]:'';
     if(field.key==='variants'&&item?.variants)v=formatVariants(item.variants);
     if(field.type==='checkbox')v=item?!!item[field.key]:['active','published'].includes(field.key); // opt-in flags (firstOrderOnly etc.) start off
     // Selects must submit a real value: previously new items sent '' while the UI
     // displayed the first option, so product/discount/staff creation failed validation.
     // Default staff invites to least-privilege 'staff', not the first ('admin') option.
     if(field.type==='select'&&!item)v=field.key==='role'&&field.options?.includes('staff')?'staff':(field.options?.[0]||'');
     // Edit select whose stored value is not an option (newsletter
     // status 'subscribed', only 'unsubscribed' offered): show and
     // submit the same first option, never a blank-looking form.
     if(field.type==='select'&&item&&editFields&&field.options?.length&&!field.options.includes(v))v=field.options[0];
     f[field.key]=(v!=null&&typeof v==='object')?'':(v??'');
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
   // Readonly fields are display only — never sent, so the API cannot
   // silently drop a value the seller thinks they edited.
   const stripReadonly=(o:any)=>{const c={...o};for(const f of (editing?(editFields??fields):fields))if(f.type==='readonly')delete c[f.key];return c};
   const sentForm=JSON.stringify(stripReadonly(form));const wasEditing=!!editing;
   const url=editing?`/api/dashboard/${slug}/${resource}/${editing.id}`:`/api/dashboard/${slug}/${resource}`;
   try{
   const r=await fetch(url,{method:editing?'PATCH':'POST',headers:{'Content-Type':'application/json'},body:sentForm});
   const d=await r.json().catch(()=>({}));
   // 200 {ok:false} is a refusal, not a save (payments route does this).
   // ok:'false'/empty-200 closed the form under "Saved." (APIs return ok:true).
   // dec30-next80: ok:true echoing a ghost row (other id/title/code)
   // also closed as Saved and ate the typing. Every Crud resource API
   // returns the saved row as data — it must be this item: same id when
   // editing, a new id when creating, and the typed title/name/subject,
   // email (lowercased server-side) and code (normalised) echoed back.
   const row=d?.data;const sent=JSON.parse(sentForm);
   const echoOk=row&&typeof row==='object'&&!Array.isArray(row)
    &&(typeof row.id==='string'||typeof row.id==='number')&&String(row.id)!==''
    &&(wasEditing?String(row.id)===String(editing.id)
      // Re-invite returns the listed row itself; only a real pending/
      // subscribed status confirms it (never an unsubscribed echo).
      // Staff: only 'invited' with the sent role confirms (never an
      // active/suspended echo claiming the invite landed).
      :pendingConfirmCreate&&!wasEditing?['pending','subscribed'].includes(row.status)
      :staffInviteCreate&&!wasEditing?row.status==='invited'&&row.role===sent.role
      :!safeItems.some((it:any)=>String(it.id)===String(row.id)))
    &&['title','name','subject'].every(k=>typeof sent[k]!=='string'||!sent[k].trim()
      ||(typeof row[k]==='string'&&row[k].trim()===sent[k].trim()))
    &&(typeof sent.email!=='string'||!sent.email.trim()
      ||(typeof row.email==='string'&&row.email.trim().toLowerCase()===sent.email.trim().toLowerCase()))
    &&(typeof sent.code!=='string'||!sent.code.trim()
      ||(typeof row.code==='string'
        &&row.code.trim().toUpperCase().replace(/[\s-]/g,'')===sent.code.trim().toUpperCase().replace(/[\s-]/g,'')));
   if(r.ok&&d?.ok===true&&echoOk){setSnap(sentForm);
     // Invite outcome from the echoed row, never "Saved." as if they
     // joined; no "email sent" claim (mail may queue / be unconfigured).
     const priorRow=staffInviteCreate&&!wasEditing?safeItems.find((it:any)=>String(it.id)===String(row.id)):null;
     const doneMsg=pendingConfirmCreate&&!wasEditing
       ?(row.status==='subscribed'?'Already subscribed — no change made.'
         :'Pending confirm — not subscribed yet. They join only after confirming from their email.')
       :staffInviteCreate&&!wasEditing
       ?(priorRow?.status==='active'
         ?'Re-invited — their access is paused until they sign in again with this email within 48 hours. Email delivery is not confirmed here.'
         :priorRow?'Invite renewed — not active yet. They get access after signing in with this email within 48 hours. Email delivery is not confirmed here.'
         :'Invited — not active yet. They get access after signing in with this email within 48 hours. Email delivery is not confirmed here.')
       :'Saved.';
     // Typing during the save was eaten by closing the form under a
     // plain "Saved." — keep newer edits open and dirty instead.
     if(JSON.stringify(stripReadonly(JSON.parse(formRef2.current||'{}')))===sentForm){setShow(false);setMsg(doneMsg);requestAnimationFrame(()=>triggerRef.current?.focus?.());}
     else setMsg(doneMsg+' Your newer edits are not saved yet.'+(wasEditing?' Tap Save again.':inviteCreate?'':' Saving again creates another copy, so check the list first.'));
     router.refresh()}
   else setErr(r.ok?'That save could not be confirmed — your edits are still here. Check the list before saving again, so nothing is duplicated.'
     :humanError({status:r.status,server:typeof d?.error==='string'?d.error:typeof d?.message==='string'?d.message:undefined,dataSafe:'Nothing was saved — your edits are still here.'}));
   }catch{setErr(NETWORK_ERROR())}
   finally{savingRef.current=false;setSaving(false);}
 }
 async function del(item:any){
   if(deleting||deletingRef.current)return;deletingRef.current=true;
   try{
   const label=[item.title,item.name,item.subject,item.code,item.email].find((x:any)=>typeof x==='string'&&x)||'this item';
   // Glass confirm (mounted ModalProvider) instead of native confirm();
   // danger dialogs focus Cancel, so a reflexive Enter cannot delete.
   const unsavedHere=show&&editing?.id===item.id&&JSON.stringify(form)!==snap;
   if(!await confirm({title:`Delete “${label}”?`,description:'This cannot be undone.'+(unsavedHere?' Your unsaved edits to it are discarded too.':''),confirmLabel:'Delete',cancelLabel:'Keep it',danger:true}))return;
   setDeleting(item.id);setMsg('');
   try{
     const r=await fetch(`/api/dashboard/${slug}/${resource}/${item.id}`,{method:'DELETE'});
     const d=await r.json().catch(()=>({}));
     if(r.ok&&d?.ok===true){if(editing?.id===item.id){setShow(false);setEditing(null);}setMsg(`Deleted “${label}”.`);router.refresh();}
     else{
       await alertDialog({title:'Delete failed',description:humanError({status:r.status,server:typeof d?.error==='string'?d.error:typeof d?.message==='string'?d.message:undefined,action:'Delete',dataSafe:'The item was not deleted.'}),confirmLabel:'OK'});}
   }catch{
     await alertDialog({title:'Delete failed',description:'Network error — check your connection and try again.',confirmLabel:'OK'});
   }finally{setDeleting(null);}
   }finally{deletingRef.current=false;}
 }
 const fmt=(v:any)=>v===true?'Yes':v===false?'No':typeof v==='string'&&v?v:typeof v==='number'&&Number.isFinite(v)?String(v):'—';
 return <div>
  <div className="row" style={{margin:'18px 0',gap:8,flexWrap:'wrap',width:'100%'}}>
  {safeItems.length>0&&<input dir="auto" className="input" type="search" autoComplete="off" style={{flex:'1 1 200px',minWidth:0,width:'auto',minHeight:44}} placeholder="Search…" aria-label="Search this list" value={query} onChange={e=>{setQuery(e.target.value);setPage(1);setMsg('')}}/>}
  {q&&<span className="muted" role="status">{shown.length} of {safeItems.length}</span>}
  {/* dec31-next120: Add ignored readOnly (view-only still got a create
      form), and reviews have no create API at all — hideAdd kills that
      ghost form for everyone. */}
  {fields.length>0&&!readOnly&&!hideAdd&&<button className="btn" style={{minHeight:44,marginLeft:'auto'}} disabled={saving} onClick={e=>open(undefined,e)}>{addLabel}</button>}</div>
  {show&&<form ref={formRef} className="card" onSubmit={save} style={{marginBottom:20}}>
   <h3 style={{marginTop:0}}>{editing?(editLabel??'Edit'):addLabel}</h3>
   {!editing&&createNote&&<p className="muted" role="status" style={{marginTop:-6}}>{createNote}</p>}
   <div className="form-grid">{(editing?(editFields??fields):fields).map(f=><div key={f.key} style={f.type==='textarea'?{gridColumn:'1/-1'}:{}}>
    <label htmlFor={`crud-${resource}-${f.key}`}>{f.label}</label>
    {f.type==='readonly'?<input id={`crud-${resource}-${f.key}`} className="input crud-readonly140" type="text" readOnly aria-readonly="true" value={form[f.key]??''}/>
    :f.type==='textarea'?<textarea id={`crud-${resource}-${f.key}`} className="input" rows={f.key==='variants'?4:6} placeholder={f.placeholder} value={form[f.key]||''} onChange={e=>{setErr('');setForm((p:any)=>({...p,[f.key]:e.target.value}))}}/>
    :f.type==='select'?<CustomSelect id={`crud-${resource}-${f.key}`} aria-label={f.label} className="input" value={form[f.key]||f.options?.[0]||''} onChange={e=>{setErr('');setForm((p:any)=>({...p,[f.key]:e.target.value}))}}>{(f.options||[]).map(o=><option key={o} value={o}>{panelLabel(o,f.key)}</option>)}</CustomSelect>
    :f.type==='checkbox'?<label style={{display:'flex',alignItems:'center',gap:10,minHeight:44,cursor:'pointer',fontWeight:400}}><input id={`crud-${resource}-${f.key}`} type="checkbox" checked={!!form[f.key]} onChange={e=>{setErr('');setForm((p:any)=>({...p,[f.key]:e.target.checked}))}} style={{width:20,height:20}}/>{form[f.key]?'On':'Off'}</label>
    :<input id={`crud-${resource}-${f.key}`} className="input" autoComplete="off" type={f.type||'text'} placeholder={f.placeholder} onWheel={e=>{if(e.currentTarget.type==='number')e.currentTarget.blur()}}
      {...(/code/i.test(f.key)?{autoCapitalize:'characters' as const,autoCorrect:'off',spellCheck:false}
        :/email|url|slug|image/i.test(f.key)||f.type==='email'||f.type==='url'?{autoCapitalize:'none' as const,autoCorrect:'off',spellCheck:false}:{})} value={form[f.key]??''} onChange={e=>{setErr('');setForm((p:any)=>({...p,[f.key]:e.target.value}))}}/>}
   </div>)}</div>
   {err&&<div className="error" role="alert" style={{marginTop:18}}>{err}</div>}
   <div className="row" style={{marginTop:18,gap:10,flexWrap:'wrap'}}><button className="btn" style={{minHeight:44}} disabled={saving}>{saving?(inviteCreate&&!editing?'Inviting…':'Saving…'):(inviteCreate&&!editing?'Invite':'Save')}</button><button type="button" className="btn secondary" style={{minHeight:44}} disabled={saving} onClick={cancel}>Cancel</button>{/* Fresh blank form must not claim green "Saved". */}{(editing||dirty)&&<SaveStatus busy={saving} dirty={dirty}/>}</div>
  </form>}
  {msg&&<div className="success" role="status">{msg}</div>}
  <div className="card" style={{padding:8,overflowX:'visible'}}>
   {safeItems.length===0?<EmptyState compact bare kind={emptyKindForResource(resource)} />:
   shown.length===0?<p className="muted" style={{padding:16}}>Nothing matches “{query.trim()}”. <button type="button" className="btn secondary small" style={{minHeight:44}} onClick={()=>{setQuery('');setPage(1)}}>Clear search</button></p>:
   <table><thead><tr>{columns.map(c=><th key={c.key}>{c.label}</th>)}<th>Actions</th></tr></thead>
   <tbody>{pageItems.map(item=><tr key={item.id}>{columns.map(c=><td key={c.key} data-label={c.label}>{c.key==='image'&&item[c.key]?<img src={item[c.key]} alt="" loading="lazy" decoding="async" width={52} height={52} style={{width:52,height:52,objectFit:'cover',borderRadius:10}}/>:c.key==='status'||c.key==='statusLabel'||c.key==='role'||c.key==='roleLabel'?<span className="pill">{panelLabel(item[c.key])||fmt(item[c.key])}</span>:fmt(item[c.key])}</td>)}
    <td><div className="row crud-actions140">{(editFields??fields).length>0&&!readOnly&&item.__canEdit!==false&&<button className="btn secondary small" style={{minHeight:44}} disabled={saving} onClick={e=>open(item,e)}>{editLabel??'Edit'}</button>}{!readOnly&&!hideDelete&&item.__canDelete!==false&&<button className="btn danger small" style={{minHeight:44}} disabled={!!deleting} onClick={()=>del(item)}>{deleting===item.id?'Deleting…':'Delete'}</button>}{!readOnly&&typeof item.__actionNote==='string'&&item.__actionNote&&(item.__canEdit===false||(!hideDelete&&item.__canDelete===false))&&<span className="muted crud-note140">{item.__actionNote}</span>}</div></td></tr>)}</tbody></table>}
  </div>
  <PanelPagination page={curPage} perPage={perPage} total={shown.length} label="List pages"
   onSelect={(pg,per)=>{setPerPage(per);setPage(pg);setMsg('');}}/>
 </div>
}
export function CampaignForm({slug,segments}:{slug:string;segments?:{id:string;label:string;count:number|null}[]}){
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
 // Corrupt segment rows (object count/label) crashed the campaign form.
 // dec31-next139: a missing/corrupt count is unknown, never a false 0
 // audience (the send path re-checks the real count before sending).
 const cleanSegs=(Array.isArray(segments)?segments:[]).filter((o:any)=>o&&typeof o==='object'&&typeof o.id==='string'&&o.id)
  .map((o:any)=>({id:o.id,label:typeof o.label==='string'&&o.label?o.label:o.id,
   count:typeof o.count==='number'&&Number.isInteger(o.count)&&o.count>=0?o.count:null}));
 const opts=(cleanSegs.length?cleanSegs:[{id:'all',label:'All subscribed',count:null}])
  .map(o=>({...o,count:fresh&&typeof fresh[o.id]==='number'&&Number.isFinite(fresh[o.id])?fresh[o.id]:o.count}));
 const confirm=useConfirm();
 // Typed campaign + password used to vanish silently on sidebar leave.
 useUnsavedGuard(!!(form.subject||form.preheader||form.body||form.html||form.ctaLabel||form.ctaUrl||password||form.segment!=='all'),'campaign changes');
 const clearField=(f:string)=>{if(errField===f){setErr('');setErrField('')}setMsg('')};
 const audience=opts.find(o=>o.id===form.segment);
 const armed=!!form.subject.trim()&&!!(form.body.trim()||form.html.trim());
 // {{name}}/{{discount}} in the subject fill to blank (only {{store}}
 // fills), and {{…}} in preview text/button text goes out as typed —
 // none of it warned (next94).
 const varList=(t:string)=>[...new Set([...String(t||'').matchAll(/\{\{\s*([a-z_]+)\s*\}\}/gi)].map(m=>m[1].toLowerCase()))];
 const subjVars=varList(form.subject).filter(v=>v!=='store');
 const subjectVarWarn=subjVars.length?`Variable ${subjVars.map(v=>`{{${v}}}`).join(', ')} will appear blank in the subject — only {{store}} fills there.`:'';
 const literalVars=[...new Set([...varList(form.preheader),...varList(form.ctaLabel)])];
 const literalVarWarn=literalVars.length?`Variable ${literalVars.map(v=>`{{${v}}}`).join(', ')} in the preview/button text will be sent exactly as typed — variables do not fill there.`:'';
 const varWarnLine=(t:string)=>t?<p role="alert" style={{color:'#b91c1c',fontWeight:700,margin:'6px 0 0',fontSize:13}}>{t}</p>:null;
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
     if(r.ok&&counts&&typeof counts[form.segment]==='number'&&Number.isFinite(counts[form.segment])&&counts[form.segment]>=0){count=Math.floor(counts[form.segment]);setFresh(counts)}
    }catch{/* handled below */}
    if(count===null){fail('segment','Could not check how many subscribers would receive this — nothing was sent. Check your connection and tap Send again.');return}
    if(count===0){fail('segment',`No confirmed subscribers in “${audience?.label||'this audience'}” right now — there is nobody to send to. Pick another audience or wait for subscribers to confirm.`);return}
    if(!(await confirm({title:`Send to ${audience?.label||'subscribers'} (${count})?`,description:'This email goes out now and cannot be taken back. Send a test to yourself first if you have not.',confirmLabel:'Send now',cancelLabel:'Not yet'})))return;
   }
   attempted=true;
   const r=await fetch(`/api/dashboard/${slug}/campaign`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...form,mode,password})});
   const d=await r.json().catch(()=>({}));
   // ok:'false'/empty-200 read "Campaign sent to undefined of undefined"
   // and disarmed the form (campaign API returns ok:true + counts).
   // dec30-next80: ghost counts (sent 999 of 2, other segment) read as
   // sent and cleared the typing; test dev:'false' read not-configured.
   // Real send echoes segment + integer counts adding up within the
   // 1,000 cap (dev is a subset of failed); test echoes dev boolean.
   const whole=(v:any)=>typeof v==='number'&&Number.isInteger(v)&&v>=0;
   const countsOk=mode==='test'
    ?(d?.test===true&&typeof d?.dev==='boolean'&&whole(d?.sent)&&d.sent<=1&&d?.recipients===1)
    :(whole(d?.sent)&&whole(d?.recipients)&&d.recipients<=1000&&d?.segment===form.segment
      &&['queued','failed','dev','suppressed','alreadySent'].every(k=>d[k]===undefined||whole(d[k]))
      &&d.sent+(d.queued||0)+(d.failed||0)+(d.alreadySent||0)<=d.recipients
      &&(d.dev||0)<=(d.failed||0));
   if(r.ok&&d?.ok===true&&countsOk){
    const newer=formCurRef.current!==sentForm;
    const n=(v:any)=>typeof v==='number'&&Number.isFinite(v)&&v>0?Math.floor(v):0;
    setMsg((mode==='test'?(d.dev?'Test created, but email is not configured yet (nothing delivered).':'Test email sent to you.')
     :`Campaign sent to ${n(d.sent)} of ${n(d.recipients)} recipients.`+(n(d.failed)?` ${n(d.failed)} failed.`:'')+(n(d.suppressed)?` ${n(d.suppressed)} suppressed skipped.`:''))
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
  <CustomSelect id="campaign-segment" className="input" value={form.segment} aria-describedby={errField==='segment'?'campaign-segment-err':undefined} onChange={(e:any)=>{clearField('segment');setForm((p:any)=>({...p,segment:e.target.value}))}}>
   {opts.map(o=><option key={o.id} value={o.id}>{o.label} ({o.count??'unknown'})</option>)}
  </CustomSelect>
  {fieldErr('segment')}
  <label htmlFor="campaign-subject">Subject</label><input id="campaign-subject" className="input" required value={form.subject} aria-invalid={errField==='subject'} aria-describedby={errField==='subject'?'campaign-subject-err':undefined} onChange={e=>{clearField('subject');setForm((p:any)=>({...p,subject:e.target.value}))}}/>
  {fieldErr('subject')}{varWarnLine(subjectVarWarn)}
  <label htmlFor="campaign-preheader">Preview text (optional)</label><input id="campaign-preheader" className="input" value={form.preheader} onChange={e=>{setMsg('');setForm((p:any)=>({...p,preheader:e.target.value}))}}/>{varWarnLine(literalVarWarn)}
  <EmailBuilder body={form.body} setBody={v=>{clearField('body');setForm((p:any)=>({...p,body:v}))}} html={form.html} setHtml={v=>{clearField('body');setForm((p:any)=>({...p,html:v}))}} subject={form.subject} setSubject={v=>{clearField('subject');setForm((p:any)=>({...p,subject:v}))}} storeName={slug}/>
  {fieldErr('body')}
  <div className="row" style={{gap:12,flexWrap:'wrap',width:'100%'}}>
   <div style={{flex:'1 1 180px'}}><label htmlFor="campaign-cta-label">Button text (optional)</label><input id="campaign-cta-label" className="input" value={form.ctaLabel} aria-invalid={errField==='ctaLabel'} aria-describedby={errField==='ctaLabel'?'campaign-ctaLabel-err':undefined} onChange={e=>{clearField('ctaLabel');setForm((p:any)=>({...p,ctaLabel:e.target.value}))}}/>{fieldErr('ctaLabel')}</div>
   <div style={{flex:'2 1 240px'}}><label htmlFor="campaign-cta-url">Button link</label><input id="campaign-cta-url" className="input" type="url" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="https://…" value={form.ctaUrl} aria-invalid={errField==='ctaUrl'} aria-describedby={errField==='ctaUrl'?'campaign-ctaUrl-err':undefined} onChange={e=>{clearField('ctaUrl');setForm((p:any)=>({...p,ctaUrl:e.target.value}))}}/>{fieldErr('ctaUrl')}</div>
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
