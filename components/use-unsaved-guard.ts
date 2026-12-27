'use client';
// Shared unsaved-changes guard for panel settings forms: warns on tab
// close/reload (beforeunload) AND on in-app link clicks (Next.js nav never
// fires beforeunload, so sidebar/tab clicks used to discard edits silently).
// Mirrors the owner-settings-form behaviour; one home for every form.
import {useEffect,useRef} from 'react';
import {useRouter} from 'next/navigation';
import {useConfirm} from './modal-drawer';

export function useUnsavedGuard(dirty:boolean,label='settings'){
  const router=useRouter();
  const confirm=useConfirm();
  const leaving=useRef(false);
  useEffect(()=>{
    if(!dirty)return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault()};
    window.addEventListener('beforeunload',warn);
    return()=>window.removeEventListener('beforeunload',warn);
  },[dirty]);
  useEffect(()=>{
    if(!dirty)return;
    const onClick=async(e:MouseEvent)=>{
      if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
      const a=(e.target as Element|null)?.closest?.('a[href]') as HTMLAnchorElement|null;
      if(!a||a.target==='_blank'||a.hasAttribute('download'))return;
      let url:URL;
      try{url=new URL(a.href)}catch{return}
      if(url.origin!==window.location.origin)return; // external: beforeunload covers it
      if(url.pathname===window.location.pathname&&url.search===window.location.search)return; // hash-only
      e.preventDefault();e.stopPropagation();
      if(leaving.current)return;
      leaving.current=true;
      try{
        if(await confirm({title:'Leave without saving?',danger:true,
          description:`You have unsaved ${label}. Leaving this page will discard them.`,
          confirmLabel:'Discard and leave',cancelLabel:'Stay and keep editing'})){
          router.push(url.pathname+url.search+url.hash);
        }
      }finally{leaving.current=false}
    };
    document.addEventListener('click',onClick,true);
    return()=>document.removeEventListener('click',onClick,true);
  },[dirty,confirm,router,label]);
}
