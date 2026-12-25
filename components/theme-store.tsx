'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import Link from 'next/link';

/**
 * Homepage theme store (Shopify theme-store pattern, Storvia original):
 * category filter pills + large preview cards + preview modal with a
 * desktop/mobile toggle and a Use-theme CTA. Server-rendered: every card
 * is in the first HTML (filtering only toggles `hidden`), nothing waits
 * on a reveal animation, and there is no horizontal scroll at any width.
 */
export type StoreTheme={key:string;name:string;desc:string;category:string;
 style:string;img:string;accent:string};

const optSrcSet=(src:string)=>[384,640,828,1080,1280]
 .map(w=>`/_next/image?url=${encodeURIComponent(src)}&w=${w}&q=75 ${w}w`).join(', ');

export function ThemeStore({themes,categories,user}:
 {themes:StoreTheme[];categories:readonly string[];user:boolean}){
 const [cat,setCat]=useState('All');
 const [openKey,setOpenKey]=useState<string|null>(null);
 const [device,setDevice]=useState<'desktop'|'mobile'>('desktop');
 const dialogRef=useRef<HTMLDivElement>(null);
 const lastFocus=useRef<HTMLElement|null>(null);
 const visible=useMemo(()=>themes.filter(t=>cat==='All'||t.category===cat),[themes,cat]);
 const open=themes.find(t=>t.key===openKey)||null;
 const useHref=(t:StoreTheme)=>user?'/dashboard':`/signup?theme=${encodeURIComponent(t.key)}`;

 const close=useCallback(()=>{setOpenKey(null);
  lastFocus.current?.focus?.();},[]);
 const step=useCallback((dir:1|-1)=>{
  if(!open)return;
  const list=visible.length?visible:themes;
  const i=list.findIndex(t=>t.key===open.key);
  const next=list[(i+dir+list.length)%list.length]||themes[0];
  if(next)setOpenKey(next.key);
 },[open,visible,themes]);

 useEffect(()=>{
  if(!open)return;
  const prevOverflow=document.body.style.overflow;
  document.body.style.overflow='hidden';
  dialogRef.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
  const onKey=(e:KeyboardEvent)=>{
   if(e.key==='Escape'){e.preventDefault();close();}
   else if(e.key==='ArrowRight')step(1);
   else if(e.key==='ArrowLeft')step(-1);
   else if(e.key==='Tab'&&dialogRef.current){
    const els=[...dialogRef.current.querySelectorAll<HTMLElement>(
     'button,a[href],[tabindex]:not([tabindex="-1"])')]
     .filter(el=>!el.hasAttribute('disabled')&&el.offsetParent!==null);
    if(!els.length)return;
    const first=els[0],last=els[els.length-1];
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
    else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
   }
  };
  document.addEventListener('keydown',onKey);
  return ()=>{document.body.style.overflow=prevOverflow;
   document.removeEventListener('keydown',onKey);};
 },[open,close,step]);

 const openPreview=(t:StoreTheme,el:HTMLElement)=>{
  lastFocus.current=el;setDevice('desktop');setOpenKey(t.key);};

 return <div className="sv-tstore">
  <div className="sv-tstore-filters" role="group" aria-label="Filter themes by category">
   {categories.map(c=>{
    const n=c==='All'?themes.length:themes.filter(t=>t.category===c).length;
    return <button key={c} type="button" aria-pressed={cat===c}
     className={cat===c?'on':''} onClick={()=>setCat(c)}>
     {c}<span aria-hidden="true">{n}</span></button>;})}
  </div>
  <p className="sv-tstore-count" role="status">
   {visible.length} of {themes.length} themes · all included, free first month</p>

  <div className="sv-tstore-grid">
   {themes.map(t=>{
    const show=cat==='All'||t.category===cat;
    return <article key={t.key} className="sv-tcard" hidden={!show}>
     <button type="button" className="sv-tcard-shot"
      aria-label={`Preview the ${t.name} theme`}
      onClick={e=>openPreview(t,e.currentTarget)}>
      <span className="sv-tcard-bar" aria-hidden="true">
       <i/><i/><i/><em>your-store.storvia</em></span>
      <img src={t.img} srcSet={optSrcSet(t.img)}
       sizes="(max-width:720px) 100vw,(max-width:1200px) 50vw,560px"
       alt={`${t.name} theme storefront preview`} width={1200} height={800}
       loading="lazy" decoding="async"/>
      <span className="sv-tcard-hover" aria-hidden="true">Preview theme</span>
     </button>
     <div className="sv-tcard-body">
      <div className="sv-tcard-head">
       <h3><span className="sv-tcard-dot" style={{background:t.accent}} aria-hidden="true"/>{t.name}</h3>
       <span className="sv-tcard-free">Included</span>
      </div>
      <p className="sv-tcard-style">{t.style} · {t.category}</p>
      <p className="sv-tcard-desc">{t.desc}</p>
      <div className="sv-tcard-actions">
       <button type="button" className="sv-btn ghost"
        onClick={e=>openPreview(t,e.currentTarget)}>Preview</button>
       <Link className="sv-btn" href={useHref(t)}>Use {t.name}</Link>
      </div>
     </div>
    </article>;})}
  </div>

  {open&&<div className="sv-tmodal-backdrop" onMouseDown={e=>{
     if(e.target===e.currentTarget)close();}}>
   <div className="sv-tmodal" role="dialog" aria-modal="true"
    aria-labelledby="sv-tmodal-title" ref={dialogRef}>
    <div className="sv-tmodal-head">
     <div>
      <h3 id="sv-tmodal-title">{open.name}</h3>
      <p>{open.style} · {open.category} · Included</p>
     </div>
     <div className="sv-tmodal-tools">
      <div className="sv-tdevice" role="group" aria-label="Preview device">
       <button type="button" aria-pressed={device==='desktop'}
        className={device==='desktop'?'on':''}
        onClick={()=>setDevice('desktop')}>Desktop</button>
       <button type="button" aria-pressed={device==='mobile'}
        className={device==='mobile'?'on':''}
        onClick={()=>setDevice('mobile')}>Mobile</button>
      </div>
      <button type="button" className="sv-tmodal-x" data-autofocus
       aria-label="Close preview" onClick={close}>✕</button>
     </div>
    </div>
    <div className={`sv-tmodal-stage ${device}`}>
     <div className="sv-tmodal-frame">
      <span className="sv-tcard-bar" aria-hidden="true">
       <i/><i/><i/><em>your-store.storvia</em></span>
      <img key={open.img+device} src={open.img} srcSet={optSrcSet(open.img)}
       sizes={device==='mobile'?'390px':'(max-width:1100px) 100vw,1040px'}
       alt={`${open.name} theme storefront preview, ${device} view`}
       width={1200} height={800} decoding="async"/>
     </div>
    </div>
    <div className="sv-tmodal-foot">
     <button type="button" className="sv-btn ghost" onClick={()=>step(-1)}
      aria-label="Previous theme">← Prev</button>
     <p className="sv-tmodal-desc">{open.desc}</p>
     <button type="button" className="sv-btn ghost" onClick={()=>step(1)}
      aria-label="Next theme">Next →</button>
     <Link className="sv-btn" href={useHref(open)}>Use {open.name}</Link>
    </div>
   </div>
  </div>}
 </div>;
}
