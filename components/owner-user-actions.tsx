'use client';
import {useEffect,useRef,useState} from 'react';
import {humanError} from '@/lib/human-status';
import {useRouter} from 'next/navigation';
import {useConfirm,usePrompt} from './modal-drawer';

/**
 * Owner → Users row actions (suspend/activate, make/remove owner).
 * Uses the mounted glass ModalProvider (useConfirm) instead of native
 * confirm()/alert(), never leaves a button stuck busy on a network
 * failure, and puts each result under the row's buttons, once (a delete
 * shows "Deleted" in place). Cancelling the password prompt is silent.
 */
type Action='user.suspend'|'user.activate'|'user.makeOwner'|'user.removeOwner'|'user.delete';

const DONE:Record<Action,string>={
 'user.suspend':'suspended',
 'user.activate':'activated',
 'user.makeOwner':'given owner access',
 'user.removeOwner':'removed from owners',
 'user.delete':'deleted — this email can sign up again',
};

export function OwnerUserActions({userId,email,status,role,isSelf,unblockOnly=false}:{
 userId:string;email:string;status:string;role:string;isSelf:boolean;unblockOnly?:boolean;
}){
 const router=useRouter();
 const confirm=useConfirm();
 const promptDialog=usePrompt();
 const [busy,setBusy]=useState<Action|null>(null);
 const [curStatus,setCurStatus]=useState(status);
 const [curRole,setCurRole]=useState(role);
 useEffect(()=>{setCurStatus(status)},[status]);
 useEffect(()=>{setCurRole(role)},[role]);
 const acting=useRef(false); // lock from first tap: busy state alone let a same-tick double-tap send twice
 const [gone,setGone]=useState(false);
 const [result,setResult]=useState<{text:string;error?:boolean}|null>(null);

 async function run(action:Action,opts?:{title:string;description?:string;confirmLabel:string;danger?:boolean}){
  if(acting.current)return;acting.current=true;
  try{await runInner(action,opts);}finally{acting.current=false;}
 }
 async function runInner(action:Action,opts?:{title:string;description?:string;confirmLabel:string;danger?:boolean}){
  const needsPw0=['user.delete','user.suspend','user.makeOwner','user.removeOwner'].includes(action);
  if(opts&&!needsPw0&&!(await confirm(opts)))return; // pw actions confirm in the prompt
  setBusy(action);setResult(null);
  try{
   const needsPw=['user.delete','user.suspend','user.makeOwner','user.removeOwner'].includes(action);
   const pw=needsPw?(await promptDialog({title:opts?.title||'Enter your owner password to confirm',description:(opts?.description?opts.description+' ':'')+'Enter your owner password to confirm.',placeholder:'Owner password',inputType:'password',confirmLabel:opts?.confirmLabel||'Confirm',cancelLabel:'Keep as is',danger:opts?.danger})):'';
   const password=pw;
   if(password===null)return; // cancelled the prompt — silent, nothing attempted
   if(needsPw&&!password){setResult({error:true,text:'Password not entered — nothing was changed.'});return;}
   const r=await fetch('/api/owner',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action,id:userId,password})});
   const d=await r.json().catch(()=>({}));
   // Echo identity (dec30-next81): suspend/activate echo the user row,
   // delete echoes the deleted email; another account's echo read
   // "suspended/deleted" here and flipped this row. Make/remove-owner
   // echo nothing, so only a contradicting echo rejects those.
   const echoBad=(action==='user.suspend'||action==='user.activate')
     ?!(d?.user?.id===userId&&d?.user?.email===email&&d?.user?.status===(action==='user.suspend'?'suspended':'active'))
     :action==='user.delete'?d?.deleted!==email
     :!!((d?.user&&(d.user.id!==userId||d.user.email!==email))||(d?.deleted&&d.deleted!==email));
   if(!r.ok||d?.ok!==true||echoBad){setResult({error:true,text:r.ok?'That could not be confirmed — refresh and check this account before trying again.':humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'That action',dataSafe:'Nothing was changed.'})});return;} // ok:'false' flipped role/status (next69)
   if(action!=='user.delete')setResult({text:`${email} ${DONE[action]}.`});
   if(action==='user.suspend')setCurStatus('suspended');
   if(action==='user.activate')setCurStatus('active');
   // Flip Make/Remove owner at once, like suspend does — the stale button
   // invited a second tap while the result already said it was done.
   if(action==='user.makeOwner')setCurRole('OWNER');
   if(action==='user.removeOwner')setCurRole('USER');
   if(action==='user.delete')setGone(true);
   router.refresh();
  }catch{
   setResult({error:true,text:'Network error — nothing was changed. Please try again.'});
  }finally{
   setBusy(null);
  }
 }

 const btn=(action:Action,label:string,className:string,opts?:Parameters<typeof run>[1])=>(
  <button type="button" className={className} style={{minHeight:44}} disabled={busy!==null}
   aria-busy={busy===action} onClick={()=>run(action,opts)}>
   {busy===action?'Working…':label}
  </button>
 );

 const resultEl=result&&<p className={result.error?'error':'muted'} role={result.error?'alert':'status'}
  style={{margin:'8px 0 0',fontSize:13,overflowWrap:'anywhere'}}>{result.text}</p>;
 if(gone)return <span className="muted">Deleted</span>;
 // Primary-owner row: no suspend/delete/demote, but a suspended primary
 // must still be unblockable from here or nobody can restore access.
 if(unblockOnly)return <div>
  <div className="row" style={{flexWrap:'wrap'}}>
  {curStatus==='suspended'
   ?btn('user.activate','Unsuspend','btn secondary small')
   :<span className="muted">Protected</span>}
  </div>{resultEl}</div>;
 return <div><div className="row" style={{flexWrap:'wrap'}}>
  {curStatus==='suspended'
   ?btn('user.activate','Unsuspend','btn secondary small')
   :!isSelf&&btn('user.suspend','Suspend','btn danger small',{
     title:`Suspend ${email}?`,
     description:'They will be logged out and cannot sign in until reactivated.',
     confirmLabel:'Suspend',danger:true})}
  {curRole==='OWNER'
   ?!isSelf&&btn('user.removeOwner','Remove owner','btn secondary small',{
     title:`Remove owner access from ${email}?`,
     description:'They keep their account and stores, but lose access to the owner panel.',
     confirmLabel:'Remove owner',danger:true})
   :btn('user.makeOwner','Make owner','btn secondary small',{
     title:`Give ${email} full owner access?`,
     description:'Owners can manage every user, store, plan and platform setting.',
     confirmLabel:'Make owner'})}
  {!isSelf&&btn('user.delete','Delete account','btn danger small',{
    title:`Delete account ${email}?`,
    description:'This deletes the account and all its stores permanently. This email can sign up again, but its free month resumes from the original start — it does not reset.',
    confirmLabel:'Delete permanently',danger:true})}
 </div>{resultEl}</div>;
}
