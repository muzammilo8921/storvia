'use client';
import {useEffect,useRef,useState} from 'react';
import {toast} from './toast';
import styles from './product-share.module.css';
import {shopperShareUrl} from '@/lib/shopper-share-url'; // dec31-next129 query (fbclid/utm/token) share mein jati thi
import '@/app/next129-shopper.css';

/**
 * Product-page sharing (light white frosted glass, lime accent).
 * Share uses the native sheet where available and falls back to copying
 * the product link (with a toast, so the shopper gets clear feedback);
 * WhatsApp opens a pre-filled message — the main way COD shoppers in
 * Pakistan forward a product to family before ordering.
 * The URL is read from window at click time, so it is always the exact
 * page the shopper is on (no origin needed during server rendering).
 */
export function ProductShare({title:rawTitle,storeName:rawStore}:{title:string;storeName?:string}){
 const [copied,setCopied]=useState(false);const [failUrl,setFailUrl]=useState('');
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const sharing=useRef(false);
 useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);},[]);
 const title=typeof rawTitle==='string'&&rawTitle.trim()?rawTitle.trim().slice(0,160):'Ye product';
 const storeName=typeof rawStore==='string'?rawStore.trim().slice(0,80):'';
 const shareText=storeName?`${title} at ${storeName}`:title;

 async function copyLink(url:string){
  try{
   if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url);}
   else{
    const ta=document.createElement('textarea');
    ta.value=url;ta.setAttribute('readonly','');ta.style.position='fixed';ta.style.opacity='0';
    document.body.appendChild(ta);ta.select();
    const ok=document.execCommand('copy');ta.remove();
    if(!ok)throw new Error('copy failed');
   }
   setCopied(true);
   if(timer.current)clearTimeout(timer.current);
   timer.current=setTimeout(()=>setCopied(false),2200);
   setFailUrl('');toast.success('Product ka link copy ho gaya');
  }catch{
   // In-app browsers (WhatsApp/Facebook) have no visible address bar to
   // copy from — show the link selectable instead of a dead-end toast.
   setFailUrl(url);
   toast.error('Link copy nahi ho saka — neeche wale box se long-press karke copy kar lein.');
  }
 }

 async function onShare(){
  // dec29-next71: double-tap while the share sheet was open threw
  // InvalidStateError and fell through to an unexpected copy+toast.
  if(sharing.current)return;sharing.current=true;
  try{
   const url=shopperShareUrl(window.location.href,true)||window.location.origin;
   if(typeof navigator.share==='function'){
    try{await navigator.share({title:shareText,text:shareText,url});return;}
    catch(e){if((e as Error)?.name==='AbortError')return;/* fall through to copy */}
   }
   await copyLink(url);
  }finally{sharing.current=false}
 }

 function onWhatsApp(){
  const url=shopperShareUrl(window.location.href,true)||window.location.origin;
  const opened=window.open(`https://wa.me/?text=${encodeURIComponent(`${shareText}\n${url}`)}`,'_blank','noopener,noreferrer');
  // dec29-next71: popup-blocked WhatsApp tap did nothing at all — show
  // the link selectable instead of a silent dead tap.
  if(!opened){setFailUrl(url);
   toast.error('WhatsApp nahi khula — neeche wale box se link long-press karke copy kar lein.');}
 }

 return <div className={styles.row} aria-label="Ye product share karein">
  <button type="button" className={styles.pill} onClick={onShare} aria-live="polite">
   {copied
    ?<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/></svg>
    :<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="12" r="2.6" fill="none" stroke="currentColor" strokeWidth="2"/><circle cx="17.5" cy="5.5" r="2.6" fill="none" stroke="currentColor" strokeWidth="2"/><circle cx="17.5" cy="18.5" r="2.6" fill="none" stroke="currentColor" strokeWidth="2"/><path d="M8.3 10.8l6.9-4M8.3 13.2l6.9 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>}
   {copied?'Link copy ho gaya':'Share karein'}
  </button>
  <button type="button" className={styles.pill} onClick={onWhatsApp} aria-label={`${title} WhatsApp par share karein`}>
   <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5a8.4 8.4 0 0 0-7.2 12.7L3.6 20.4l4.3-1.1A8.4 8.4 0 1 0 12 3.5Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/><path d="M9 8.6c.2 3 3.4 6.2 6.4 6.4l.9-1.7-2.3-1-1 .8a6.6 6.6 0 0 1-2-2l.8-1-1-2.3L9 8.6Z" fill="currentColor"/></svg>
   WhatsApp
  </button>
  {failUrl&&<span className="sv129-share-fail">
   <input readOnly value={failUrl} aria-label="Product link — long-press karke copy karein"
    onFocus={e=>e.currentTarget.select()}
    style={{width:'100%',minHeight:52,fontSize:16,padding:'10px 12px',borderRadius:12,border:'1px solid rgba(17,24,39,.18)',background:'rgba(255,255,255,.85)',color:'#111827'}}/>
   <span style={{display:'block',marginTop:6,fontSize:13}}>Link par long-press karke copy kar lein, phir jahan chahen paste kar dein.</span>
  </span>}
 </div>;
}
