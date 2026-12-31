'use client';
import {humanError} from '@/lib/human-status';
import {useRef,useState} from 'react';import {useRouter} from 'next/navigation';
import {useConfirm,usePrompt} from './modal-drawer';
import {useUnsavedGuard} from './use-unsaved-guard';
import {SaveStatus} from './save-status';
// The old instant PlanSelect (no confirm, no error, no busy) is gone:
// one plan-assign door, re-exported under the old name for any caller.
export {PlanAssignSelect as PlanSelect} from './plan-assign';

export function OwnerAction({action,id,label,confirmText,danger,extra,needsPassword}:{action:string;id?:string;label:string;confirmText?:string;danger?:boolean;extra?:any;needsPassword?:boolean}){
 const router=useRouter();const confirm=useConfirm();const promptDialog=usePrompt();
 const [busy,setBusy]=useState(false);const [result,setResult]=useState<{ok:boolean;text:string}|null>(null);
 // busy is set only after the dialog: a double-tap queued two
 // confirms/prompts and confirming both ran the action twice.
 const acting=useRef(false);
 return <span style={{display:'inline-flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
  <button type="button" style={{minHeight:44}} className={danger?'btn danger small':'btn secondary small'} disabled={busy} aria-busy={busy} onClick={async()=>{
  if(busy||acting.current)return;acting.current=true;
  try{
  // Sensitive owner actions (plan.delete etc.) need password reauth
  // server-side; without it this button could only ever 401. One
  // password prompt carries the confirm wording — never two dialogs.
  let password='';
  if(needsPassword){
   password=(await promptDialog({title:confirmText||label,description:'Enter your owner password to confirm.',
    placeholder:'Owner password',inputType:'password',confirmLabel:label,cancelLabel:'Keep it',danger:!!danger}))||'';
   if(!password)return;
  }else if(confirmText&&!(await confirm({title:confirmText,confirmLabel:label,cancelLabel:'Keep it',danger:!!danger})))return;
  setBusy(true);setResult(null);
  try{
   const r=await fetch('/api/owner',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,id:id||'',...(extra||{}),...(needsPassword?{password}:{})})});
   const d=await r.json().catch(()=>({}));
   // dec30-next80: ok:true echoing another user/deleted mailbox still
   // read "done". Actions that echo identity must echo this target
   // (subscriber.delete/plan actions echo nothing — accepted).
   const echoGhost=(d?.user!==undefined&&String(d.user?.id??'')!==String(id||''))
    ||(d?.deleted!==undefined&&typeof d.deleted!=='string');
   if(!r.ok||d?.ok!==true||echoGhost){setResult({ok:false,text:r.ok?'That could not be confirmed — check the list before trying again. Nothing was claimed as done.':humanError({status:r.status,server:typeof d?.error==='string'?d.error:typeof d?.message==='string'?d.message:undefined,action:'That action',dataSafe:'Nothing was changed.'})});return}
   setResult({ok:true,text:`${label} done.`});
   router.refresh();
  }catch{
   setResult({ok:false,text:'Network error — nothing was changed. Please try again.'});
  }finally{setBusy(false)}
  }finally{acting.current=false}
 }}>{busy?'Working…':label}</button>
  {result&&<span role={result.ok?'status':'alert'} style={{fontSize:13,fontWeight:600,...(result.ok?{}:{color:'#b91c1c'})}}>{result.text}</span>}
 </span>
}
type OwnerField={name:string;label:string;type?:string;placeholder?:string};
export function OwnerForm({action,fields,button,initial,extra,needsPassword}:{action:string;fields:OwnerField[];button:string;initial?:Record<string,any>;extra?:Record<string,any>;needsPassword?:boolean}){
 const router=useRouter();const [v,setV]=useState<any>(initial||{});
 const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [errField,setErrField]=useState('');
 const [busy,setBusy]=useState(false);const [password,setPassword]=useState('');
 const acting=useRef(false);const curRef=useRef('');curRef.current=JSON.stringify(v);
 const snap=useRef(JSON.stringify(initial||{}));
 const dirty=JSON.stringify(v)!==snap.current;
 // Typed legacy-plan / quick-send edits vanished on sidebar leave.
 useUnsavedGuard(dirty,'changes');
 const fail=(field:string,text:string)=>{setErrField(field);setErr(text);
  requestAnimationFrame(()=>document.getElementById(`owner-${action}-${field}`)?.focus());};
 const fieldErr=(f:string)=>err&&errField===f
  ?<p id={`owner-${action}-${f}-err`} role="alert" style={{color:'#b91c1c',fontWeight:700,margin:'6px 0 0',fontSize:13}}>{err}</p>:null;
 async function submit(){
  setMsg('');setErr('');setErrField('');
  // Field-near checks for the two live uses (legacy plan, quick send):
  // name/subject/message must not be blank, price must not be negative.
  for(const f of fields){
   const val=String(v[f.name]??'').trim();
   if(['name','subject','body'].includes(f.name)&&!val){fail(f.name,`${f.label} is empty — write it before saving.`);return}
   if(f.type==='number'&&(!val||!Number.isFinite(Number(val))||Number(val)<0)){fail(f.name,`${f.label} must be 0 or more.`);return}
  }
  if(needsPassword&&!password){fail('password','Enter your owner password to confirm.');return}
  setBusy(true);const sentV=JSON.stringify(v);
  try{
   const r=await fetch('/api/owner',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...(extra||{}),...v,...(needsPassword?{password}:{})})});
   const d=await r.json().catch(()=>({}));
   // dec30-next80: sent 999.5 of 2 read "Sent to 999 subscribers" and
   // cleared the form. Blast echoes integer sent/queued/failed within
   // recipients; a fractional/overflowing count is not a send proof.
   const whole=(x:any)=>typeof x==='number'&&Number.isInteger(x)&&x>=0;
   const sentOk=d.sent===undefined||(whole(d.sent)
     &&(d.recipients===undefined||(whole(d.recipients)&&d.sent<=d.recipients
       &&['queued','failed'].every(k=>d[k]===undefined||whole(d[k]))
       &&d.sent+(d.queued||0)+(d.failed||0)<=d.recipients)));
   if(r.ok&&d?.ok===true&&sentOk){
    // SaveStatus by the button says Saved once; only a send count
    // needs its own line. Typing during the save stays + stays dirty:
    // clearing a no-initial form ate the next entry being typed.
    // ok:'false'/empty-200 read Saved/Sent and cleared the form;
    // a corrupt sent count printed [object Object] (next69).
    const newer=curRef.current!==sentV;
    if(d.sent!==undefined)setMsg(`Sent to ${Math.trunc(d.sent)} subscribers.`+(newer?' Your newer edits were not sent.':''));
    else if(newer)setMsg('Saved — your newer edits are not saved yet.');
    if(initial)snap.current=sentV;
    else if(!newer){setV({});snap.current='{}'}
    else snap.current=sentV;
    router.refresh();
   }else if(r.status===401&&needsPassword)fail('password',humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'That action',dataSafe:'Nothing was changed.'}));
   else setErr(r.ok?'That could not be confirmed — your typing is kept. Check before sending again.':humanError({status:r.status,server:typeof d?.error==='string'?d.error:typeof d?.message==='string'?d.message:undefined,action:'That action',dataSafe:'Nothing was changed.'}));
  }catch{setErr('Network error — nothing was changed. Please try again.')}
  finally{setBusy(false);setPassword('')}
 }
 return <form className="card" style={{marginTop:18}} noValidate onSubmit={e=>{e.preventDefault();
  if(acting.current)return;acting.current=true;submit().finally(()=>{acting.current=false;});}}>
  <div className="form-grid">{fields.map(f=><div key={f.name}>
   <label htmlFor={`owner-${action}-${f.name}`}>{f.label}</label>
   {f.type==='textarea'
    ?<textarea id={`owner-${action}-${f.name}`} className="input" autoComplete="off" rows={4} placeholder={f.placeholder} value={v[f.name]||''}
      aria-invalid={errField===f.name} aria-describedby={errField===f.name?`owner-${action}-${f.name}-err`:undefined}
      onChange={e=>{setV({...v,[f.name]:e.target.value});setMsg('');if(errField===f.name){setErr('');setErrField('')}}}/>
    :<input id={`owner-${action}-${f.name}`} className="input" autoComplete="off" type={f.type||'text'} placeholder={f.placeholder} value={v[f.name]||''} onWheel={e=>{if(e.currentTarget.type==='number')e.currentTarget.blur()}}
      {...(/email|url|slug|domain|host/i.test(f.name)||f.type==='email'||f.type==='url'?{autoCapitalize:'none' as const,autoCorrect:'off',spellCheck:false}:{})}
      style={{minHeight:44}} {...(f.type==='number'?{min:0,inputMode:'numeric' as const}:{})}
      aria-invalid={errField===f.name} aria-describedby={errField===f.name?`owner-${action}-${f.name}-err`:undefined}
      onChange={e=>{setV({...v,[f.name]:e.target.value});setMsg('');if(errField===f.name){setErr('');setErrField('')}}}/>}
   {fieldErr(f.name)}
  </div>)}</div>
  {needsPassword&&<div style={{marginTop:12}}>
   <label htmlFor={`owner-${action}-password`}>Owner password (required to confirm)</label>
   <input id={`owner-${action}-password`} className="input" type="password" autoComplete="current-password"
    style={{minHeight:44}} value={password} placeholder="Confirm with your password"
    aria-invalid={errField==='password'} aria-describedby={errField==='password'?`owner-${action}-password-err`:undefined}
    onChange={e=>{setPassword(e.target.value);if(errField==='password'){setErr('');setErrField('')}}}/>
   {fieldErr('password')}
  </div>}
  {msg&&<div className="success" role="status" style={{marginTop:14}}>{msg}</div>}
  {err&&!errField&&<div className="error" role="alert" style={{marginTop:14}}>{err}</div>}
  <div className="row" style={{gap:12,marginTop:16,flexWrap:'wrap',alignItems:'center'}}>
   <button className="btn" style={{minHeight:44}} disabled={busy} aria-busy={busy}>{busy?'Working…':button}</button>
   {(initial||dirty)&&<SaveStatus dirty={dirty} busy={busy}/>}
  </div>
 </form>
}
export function SettingForm({initial}:{initial:Record<string,string>}){
 const router=useRouter();const [v,setV]=useState(initial);
 const [err,setErr]=useState('');const [errField,setErrField]=useState('');
 const [busy,setBusy]=useState(false);
 const acting=useRef(false); // busy state stale same-tick: double submit saved twice
 const snap=useRef(JSON.stringify(initial));
 const dirty=JSON.stringify(v)!==snap.current;
 useUnsavedGuard(dirty,'settings');
 const keys:[string,string][]=[['siteName','Site name'],['supportEmail','Support email'],['maintenance','Maintenance mode (on/off)'],['signupOpen','Signups open (on/off)'],['announcementBar','Platform announcement bar']];
 const fail=(field:string,text:string)=>{setErrField(field);setErr(text);
  requestAnimationFrame(()=>document.getElementById(`owner-setting-${field}`)?.focus());};
 async function submitSettings(){
  setErr('');setErrField('');
  if(v.supportEmail&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.supportEmail.trim())){fail('supportEmail','Support email does not look like an email address.');return}
  for(const k of ['maintenance','signupOpen'])
   if(v[k]&&!['on','off'].includes(v[k].trim().toLowerCase())){fail(k,'Type on or off.');return}
  setBusy(true);
  // Save one by one and say so honestly: this used to announce
  // success even when every request had failed.
  const failed:string[]=[];
  for(const [k,label] of keys){
   try{
    const r=await fetch('/api/owner',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'setting.save',key:k,value:v[k]||''})});
    const d=await r.json().catch(()=>({}));
    if(!r.ok||d?.ok!==true)failed.push(label); // ok:'false'/empty-200 is not saved (next69)
   }catch{failed.push(label)}
  }
  setBusy(false);
  if(failed.length){setErr(`Not saved: ${failed.join(', ')}. The rest saved — check your connection and save again.`);
   // Saved fields join the snapshot: dirty/unsaved-guard then cover
   // only the fields that actually failed, not the whole form.
   const base=JSON.parse(snap.current);
   for(const [k,label] of keys)if(!failed.includes(label))base[k]=v[k]||'';
   snap.current=JSON.stringify(base);}
  else{snap.current=JSON.stringify(v);router.refresh()}
 }
 return <form className="card" style={{marginTop:18}} noValidate onSubmit={e=>{e.preventDefault();
  if(acting.current)return;acting.current=true;submitSettings().finally(()=>{acting.current=false;});}}>
  {keys.map(([k,label])=><div key={k}>
   <label htmlFor={`owner-setting-${k}`}>{label}</label>
   <input id={`owner-setting-${k}`} className="input" autoComplete="off" style={{minHeight:44}}
    type={k==='supportEmail'?'email':'text'} value={v[k]||''}
    aria-invalid={errField===k} aria-describedby={errField===k?`owner-setting-${k}-err`:undefined}
    onChange={e=>{setV({...v,[k]:e.target.value});if(!errField)setErr('');if(errField===k){setErr('');setErrField('')}}}/>
   {err&&errField===k&&<p id={`owner-setting-${k}-err`} role="alert" style={{color:'#b91c1c',fontWeight:700,margin:'6px 0 0',fontSize:13}}>{err}</p>}
  </div>)}
  {err&&!errField&&<div className="error" role="alert" style={{marginTop:14}}>{err}</div>}
  <div className="row" style={{gap:12,marginTop:16,flexWrap:'wrap',alignItems:'center'}}>
   <button className="btn" style={{minHeight:44}} disabled={busy} aria-busy={busy}>{busy?'Saving…':'Save settings'}</button>
   <SaveStatus dirty={dirty} busy={busy}/>
  </div>
 </form>
}
