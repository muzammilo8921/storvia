'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {useConfirm} from './modal-drawer';
import {toast} from './toast';

/**
 * Owner → Users row actions (suspend/activate, make/remove owner).
 * Uses the mounted glass ModalProvider (useConfirm) and ToastProvider
 * instead of native confirm()/alert(), and never leaves a button stuck
 * busy on a network failure (the shared OwnerAction had no try/catch).
 */
type Action='user.suspend'|'user.activate'|'user.makeOwner'|'user.removeOwner';

const DONE:Record<Action,string>={
 'user.suspend':'suspended',
 'user.activate':'activated',
 'user.makeOwner':'given owner access',
 'user.removeOwner':'removed from owners',
};

export function OwnerUserActions({userId,email,status,role,isSelf}:{
 userId:string;email:string;status:string;role:string;isSelf:boolean;
}){
 const router=useRouter();
 const confirm=useConfirm();
 const [busy,setBusy]=useState<Action|null>(null);

 async function run(action:Action,opts?:{title:string;description?:string;confirmLabel:string;danger?:boolean}){
  if(busy)return;
  if(opts&&!(await confirm(opts)))return;
  setBusy(action);
  try{
   const r=await fetch('/api/owner',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action,id:userId})});
   const d=await r.json().catch(()=>({}));
   if(!r.ok){toast.error(d.error||'That action failed. Please try again.');return;}
   toast.success(`${email} ${DONE[action]}.`);
   router.refresh();
  }catch{
   toast.error('Network error — nothing was changed. Please try again.');
  }finally{
   setBusy(null);
  }
 }

 const btn=(action:Action,label:string,className:string,opts?:Parameters<typeof run>[1])=>(
  <button type="button" className={className} disabled={busy!==null}
   aria-busy={busy===action} onClick={()=>run(action,opts)}>
   {busy===action?'Working…':label}
  </button>
 );

 return <div className="row">
  {status==='suspended'
   ?btn('user.activate','Activate','btn secondary small')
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
 </div>;
}
