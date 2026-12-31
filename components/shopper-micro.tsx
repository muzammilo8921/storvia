'use client';
/* dec31-next142 shopper micro-interactions (Muzammil reel 16:32):
   3 liquid heart, 4 shared-element photo, 6 haptic detents,
   7 number roll. 5/8/9/10 wired at their surfaces. Reduced-motion
   honoured everywhere; vibrate/view-transitions are honest no-ops
   where unsupported — no fake native claims. */
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import '@/app/next142-shopper.css';

export const reducedMotion=()=>typeof window!=='undefined'
 &&window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** 6: size/option snap detent. navigator.vibrate jahan supported ho,
    warna khamosh no-op — koi jhoota dawa nahi. */
export function hapticDetent(){
 try{ if(!reducedMotion()&&typeof navigator!=='undefined'
   &&typeof navigator.vibrate==='function') navigator.vibrate(8); }catch{}
}

const HEART='M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.6l-1-1a5.5 5.5 0 00-7.8 7.8l1 1L12 21.2l7.8-7.8 1-1a5.5 5.5 0 000-7.8z';
/** 3: dil neeche se bharta hai (liquid), ek soft bounce save par. */
export function LiquidHeart({on,size=18}:{on:boolean;size?:number}){
 const id=useRef('sv142h'+Math.random().toString(36).slice(2,8)).current;
 return <span key={String(on)} className={on?'sv142-heart-bounce':undefined}
  style={{display:'inline-grid',placeItems:'center'}} aria-hidden="true">
  <svg width={size} height={size} viewBox="0 0 24 24" focusable="false">
   <defs><clipPath id={id}><path d={HEART}/></clipPath></defs>
   <path d={HEART} fill="none" stroke="currentColor" strokeWidth="2"
    strokeLinecap="round" strokeLinejoin="round"/>
   <g clipPath={`url(#${id})`}>
    <rect className="sv142-heart-fill" x="0" y="0" width="24" height="24"
     fill="currentColor"
     style={{transform:on?'translateY(0)':'translateY(24px)'}}/>
   </g>
  </svg></span>;
}

/** 7: qeemat ke sirf badle hue digits roll karte hain; screen reader
    ko pura text ek saath milta hai. */
export function RollingText({text}:{text:string}){
 const prev=useRef(text);
 const old=prev.current;
 useEffect(()=>{prev.current=text},[text]);
 const chars=[...text];
 return <span aria-label={text} role="text"><span aria-hidden="true">
  {chars.map((c,i)=>{
   const changed=/[0-9]/.test(c)&&old[i]!==c;
   return <span key={i+'-'+c} className={changed?'sv142-digit':undefined}>{c}</span>;
  })}</span></span>;
}

/** 4: product photo shared-element morph (View Transitions jahan
    supported ho), warna aam navigation — graceful fallback.
    Clicked photo ko hi naam milta hai (list mein duplicate naam nahi),
    product page ki bari photo par wahi naam hai. */
export function SharedPhotoLink({href,children,style}:{
 href:string;children:React.ReactNode;style?:React.CSSProperties}){
 const router=useRouter();
 return <Link href={href} style={style} onClick={e=>{
  const doc=document as any;
  if(reducedMotion()||typeof doc.startViewTransition!=='function')return;
  if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button!==0)return;
  const img=(e.currentTarget as HTMLElement).querySelector('img');
  if(!img)return;
  e.preventDefault();
  // Duplicate naam transition abort kar deta hai (gallery + card ek page par).
  document.querySelectorAll('img').forEach(i=>{if(i!==img)(i.style as any).viewTransitionName=''});
  (img.style as any).viewTransitionName='sv142-product-photo';
  const from=window.location.pathname;
  const vt=doc.startViewTransition(async()=>{
   router.push(href);
   // Nayi page render honay tak rukein, warna snapshot purana hi hoga.
   for(let i=0;i<40&&window.location.pathname===from;i++)
    await new Promise(r=>setTimeout(r,25));
   await new Promise(r=>setTimeout(r,60));
  });
  vt?.ready?.catch(()=>{});vt?.finished?.catch(()=>{});
 }}>{children}</Link>;
}

/** 8: cart sheet khulne par peeche wali page recede (scale .92 + dim). */
export function useStackRecede(open:boolean){
 useEffect(()=>{
  if(!open)return;
  document.body.classList.add('sv142-cart-open');
  return ()=>document.body.classList.remove('sv142-cart-open');
 },[open]);
}
