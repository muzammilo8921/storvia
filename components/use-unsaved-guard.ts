'use client';
// Shared unsaved-changes guard for panel settings forms: warns on tab
// close/reload (beforeunload) AND on in-app link clicks (Next.js nav never
// fires beforeunload, so sidebar/tab clicks used to discard edits silently).
// Mirrors the owner-settings-form behaviour; one home for every form.
import {useEffect} from 'react';
import {useRouter} from 'next/navigation';
import {useConfirm} from './modal-drawer';

// dec29-next53: pages mount several dirty forms at once (e.g. taxes +
// notifications). The dialog named only the first form, a second leave
// click while it was open could queue behind it from another guard, and
// "Stay" dropped focus to the page body. One registry names every dirty
// form in the single dialog, one shared lock covers all guards, and
// focus returns to the link the user tapped.
const dirtyCounts=new Map<string,number>();
let leavingGlobal=false;
const seenClicks=new WeakSet<object>();

export function useUnsavedGuard(dirty:boolean,label='settings'){
  const router=useRouter();
  const confirm=useConfirm();
  useEffect(()=>{
    if(!dirty)return;
    dirtyCounts.set(label,(dirtyCounts.get(label)||0)+1);
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault()};
    window.addEventListener('beforeunload',warn);
    return()=>{
      const n=(dirtyCounts.get(label)||1)-1;
      if(n>0)dirtyCounts.set(label,n);else dirtyCounts.delete(label);
      window.removeEventListener('beforeunload',warn)};
  },[dirty,label]);
  useEffect(()=>{
    if(!dirty)return;
    const onClick=async(e:MouseEvent)=>{
      if(seenClicks.has(e))return; // another dirty guard already owns this click
      if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
      const a=(e.target as Element|null)?.closest?.('a[href]') as HTMLAnchorElement|null;
      if(!a||a.target==='_blank'||a.hasAttribute('download'))return;
      let url:URL;
      try{url=new URL(a.href)}catch{return}
      if(url.origin!==window.location.origin)return; // external: beforeunload covers it
      if(url.pathname===window.location.pathname&&url.search===window.location.search)return; // hash-only
      seenClicks.add(e);
      e.preventDefault();e.stopPropagation();
      if(leavingGlobal)return;
      leavingGlobal=true;
      const names=[...dirtyCounts.keys()];
      try{
        if(await confirm({title:'Leave without saving?',danger:true,
          description:`You have unsaved ${names.length?names.join(' and '):label}. Leaving this page will discard them.`,
          confirmLabel:'Discard and leave',cancelLabel:'Stay and keep editing'})){
          router.push(url.pathname+url.search+url.hash);
        }else if(a.isConnected){
          a.focus(); // Stay: back to the tapped link, not the page body
        }
      }finally{leavingGlobal=false}
    };
    document.addEventListener('click',onClick,true);
    return()=>document.removeEventListener('click',onClick,true);
  },[dirty,confirm,router,label]);
}
