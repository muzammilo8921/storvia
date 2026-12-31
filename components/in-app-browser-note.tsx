'use client';
// dec31-next110: in-app browser (Instagram/Facebook/TikTok ad se aaya
// shopper) par checkout/cart/account/confirmation/track par Roman
// ishara — COD yahin ho jata hai, lekin card payment, download ya
// sign-in wahan phans sakta hai aur cart Chrome/Safari mein khud nahi
// jata. Link copy karke bahar kholne ka rasta + saaf kehna ke cart
// dobara banana hoga aur paisay nahi katay. Query kabhi copy nahi
// hoti (recover/order token link mein ho sakta hai).
import {useEffect,useState} from 'react';
import {usePathname} from 'next/navigation';
import {inAppBrowserName} from '@/lib/in-app-browser';

const PAGES=/\/(checkout|cart|account|confirmation|track)(\/|$)/;
export function InAppBrowserNote({path,codEnabled}:{path?:string;codEnabled?:boolean}={}){
 const pathname=usePathname();
 const here=path||pathname||'';
 const [app,setApp]=useState<string|null>(null);
 const [msg,setMsg]=useState('');
 const [fallback,setFallback]=useState('');
 useEffect(()=>{
  try{if(sessionStorage.getItem('storvia-inapp-dismissed'))return}catch{}
  setApp(inAppBrowserName(navigator.userAgent));
 },[]);
 if(!app||!PAGES.test(here))return null;
 const checkoutLike=/\/(checkout|cart)(\/|$)/.test(here);
 const link=typeof window!=='undefined'?window.location.origin+here:'';
 const copy=async()=>{
  try{await navigator.clipboard.writeText(link);
   setFallback('');setMsg('Link copy ho gaya hai — Chrome / Safari khol kar paste karein.');}
  catch{setFallback(link);
   setMsg('Link neeche select ho gaya hai — copy karke Chrome / Safari mein paste karein.');
   setTimeout(()=>{const el=document.getElementById('inapp-link')as HTMLInputElement|null;
    el?.focus();el?.select()},50);}
 };
 const dismiss=()=>{try{sessionStorage.setItem('storvia-inapp-dismissed','1')}catch{}setApp(null)};
 return <div id="inapp-note" className="sv-no-print" role="status" style={{margin:'0 0 16px',border:'1px solid #f59e0b',
   background:'#fffbeb',color:'#92400e',borderRadius:14,padding:'12px 14px',fontSize:14.5,lineHeight:1.55}}>
  <b>Aap {app==='app ke andar wala'?'kisi app ke andar wale browser':`${app} ke andar wale browser`} mein hain.</b>{' '}
  {checkoutLike&&codEnabled
   ?<>Cash on Delivery (COD) order yahin ho jayega — sirf mobile number chahiye, email zaroori nahi (download / membership / subscription wali cheez ke liye email chahiye hoga). Lekin card / wallet payment, download ya sign-in is browser mein phans sakta hai. Masla aaye to link copy karke Chrome / Safari mein kholein; wahan cart dobara banana hoga. Paisay nahi katay.</>
   :checkoutLike
   ?<>Is store par COD nahi hai — payment bank / online hogi aur receipt ke liye email chahiye hoga. Card / wallet payment, download ya sign-in is browser mein phans sakta hai. Behtar hai link copy karke Chrome / Safari mein kholein; wahan cart dobara banana hoga. Paisay nahi katay.</>
   :<>Download, sign-in ya payment is browser mein phans sakta hai. Order number note kar lein. Masla aaye to link copy karke Chrome / Safari mein kholein aur order number + mobile number se track karein. Paisay dobara na dein.</>}
  <div className="row" style={{gap:8,flexWrap:'wrap',marginTop:8}}>
   <button id="inapp-copy" type="button" className="btn small" style={{minHeight:52}} onClick={copy}>
    Link copy karein — Chrome / Safari mein kholein</button>
   <button id="inapp-dismiss" type="button" className="btn secondary small" style={{minHeight:52}} onClick={dismiss}>
    Yahi browser theek hai</button>
  </div>
  {msg&&<p role="status" style={{margin:'8px 0 0',fontWeight:700}}>{msg}</p>}
  {fallback&&<input id="inapp-link" className="input" readOnly value={fallback}
   aria-label="Store ka link, copy karke Chrome ya Safari mein paste karein"
   style={{marginTop:8,minHeight:52,fontSize:16}} onFocus={e=>e.currentTarget.select()}/>}
 </div>;
}
