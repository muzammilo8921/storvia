'use client';
import {useEffect,useRef,useState} from 'react';
import styles from './product-gallery.module.css';

/* Product image with hover zoom (fine pointers), a click/tap lightbox, and
   an honest light-glass placeholder when the product has no photo — or its
   photo URL is broken (previously a plain grey box / broken image). */
export function ProductGallery({image,title}:{image?:string|null;title:string}){
 const [open,setOpen]=useState(false);
 const [broken,setBroken]=useState(false);
 const [zoom,setZoom]=useState(false);
 const [origin,setOrigin]=useState('50% 50%');
 const triggerRef=useRef<HTMLButtonElement>(null);
 const closeRef=useRef<HTMLButtonElement>(null);

 useEffect(()=>{
  if(!open)return;
  closeRef.current?.focus();
  const prev=document.body.style.overflow;
  document.body.style.overflow='hidden';
  const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false);};
  document.addEventListener('keydown',onKey);
  return()=>{document.body.style.overflow=prev;document.removeEventListener('keydown',onKey);triggerRef.current?.focus();};
 },[open]);

 if(!image||broken){
  return <div className={styles.placeholder} role="img" aria-label={`No photo yet for ${title}`}>
   <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-4.5-4.5L6 21"/></svg>
   <strong>{title}</strong>
   <span>Photo coming soon</span>
  </div>;
 }

 const onMove=(e:React.MouseEvent<HTMLButtonElement>)=>{
  if(!window.matchMedia('(hover:hover) and (pointer:fine)').matches)return;
  const r=e.currentTarget.getBoundingClientRect();
  setOrigin(`${((e.clientX-r.left)/r.width)*100}% ${((e.clientY-r.top)/r.height)*100}%`);
  setZoom(true);
 };

 return <>
  <button ref={triggerRef} type="button" className={styles.frame} onClick={()=>setOpen(true)}
   onMouseMove={onMove} onMouseLeave={()=>setZoom(false)}
   aria-label={`Enlarge photo of ${title}`} aria-haspopup="dialog">
   {/* eslint-disable-next-line @next/next/no-img-element */}
   <img src={image} alt={title} onError={()=>setBroken(true)}
    className={zoom?`${styles.img} ${styles.zoomed}`:styles.img}
    style={{transformOrigin:origin}}/>
   <span className={styles.hint} aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3M11 8v6M8 11h6"/></svg>
    Click to enlarge
   </span>
  </button>
  {open&&<div className={styles.backdrop} onClick={()=>setOpen(false)}>
   <figure className={styles.lightbox} role="dialog" aria-modal="true" aria-label={`Photo of ${title}`}
    onClick={e=>e.stopPropagation()}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={image} alt={title} onError={()=>{setBroken(true);setOpen(false);}}/>
    <figcaption>{title}</figcaption>
    <button ref={closeRef} type="button" className={styles.close} onClick={()=>setOpen(false)} aria-label="Close enlarged photo">
     <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
    </button>
   </figure>
  </div>}
 </>;
}
