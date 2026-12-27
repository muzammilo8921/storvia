'use client';
import {useState} from 'react';
import {humanError} from '@/lib/human-status';
import {useRouter} from 'next/navigation';
import {useConfirm,usePrompt} from './modal-drawer';
import {toast} from './toast';

/**
 * Owner → Users row actions (suspend/activate, make/remove owner).
 * Uses the mounted glass ModalProvider (useConfirm) and ToastProvider
 * instead of native confirm()/alert(), and never leaves a button stuck
 * busy on a network failure (the shared OwnerAction had no try/catch).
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
 const [gone,setGone]=useState(false);

 async function run(action:Action,opts?:{title:string;description?:string;confirmLabel:string;danger?:boolean}){
  if(busy)return;
  const needsPw0=['user.delete','user.suspend','user.makeOwner','user.removeOwner'].includes(action);
  if(opts&&!needsPw0&&!(await confirm(opts)))return; // pw actions confirm in the prompt
  setBusy(action);
  try{
   const needsPw=['user.delete','user.suspend','user.makeOwner','user.removeOwner'].includes(action);
   const pw=needsPw?((await promptDialog({title:opts?.title||'Enter your owner password to confirm',description:(opts?.description?opts.description+' ':'')+'Enter your owner password to confirm.',placeholder:'Owner password',inputType:'password',confirmLabel:opts?.confirmLabel||'Confirm',cancelLabel:'Keep as is',danger:opts?.danger}))||''):'';
   const password=pw;
   if(needsPw&&!password){toast.warning('Nothing changed — password not entered.');return;}
   const r=await fetch('/api/owner',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action,id:userId,password})});
   const d=await r.json().catch(()=>({}));
   if(!r.ok){toast.error(humanError({status:r.status,server:d.error,action:'That action',dataSafe:'Nothing was changed.'}));return;}
   toast.success(`${email} ${DONE[action]}.`);
   if(action==='user.suspend')setCurStatus('suspended');
   if(action==='user.activate')setCurStatus('active');
   if(action==='user.delete')setGone(true);
   router.refresh();
  }catch{
   toast.error('Network error — nothing was changed. Please try again.');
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

 if(gone)return <span className="muted">Deleted</span>;
 // Primary-owner row: no suspend/delete/demote, but a suspended primary
 // must still be unblockable from here or nobody can restore access.
 if(unblockOnly)return <div className="row" style={{flexWrap:'wrap'}}>
  {curStatus==='suspended'
   ?btn('user.activate','Unsuspend','btn secondary small')
   :<span className="muted">Protected</span>}
 </div>;
 return <div className="row" style={{flexWrap:'wrap'}}>
  {curStatus==='suspended'
   ?btn('user.activate','Unsuspend','btn secondary small')
   :!isSelf&&btn('user.suspend','Suspend','btn danger small',{
     title:`Suspend ${email}?`,
     description:'They will be logged out and cannot sign in until reactivated.',
     confirmLabel:'Suspend',danger:true})}
  {role==='OWNER'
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
 </div>;
}
