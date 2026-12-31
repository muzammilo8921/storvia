'use client';
import {useEffect,useRef} from 'react';
// dec30-next98: Back dabane par browser page ko bfcache se waisa ka
// waisa wapas laata hai — React state bhi purani. Payment/confirmation
// se back aane par checkout "Placing order…" par atka rehta tha aur
// cart khaali honay ke bawajood purana payable order dikhta tha;
// code/review/track/account ke button bhi hamesha busy rehte thay,
// kyunke latki request ka jawab page freeze honay se kabhi aaya hi
// nahi. pageshow persisted=true sirf bfcache restore par aata hai
// (aam load par nahi) — wahan busy kholo, taaza cart parho, aur
// freeze se pehle wali request ka late jawab purani haalat na badle.
export function useShopperBfcache(onRestore:()=>void){
 const ref=useRef(onRestore);ref.current=onRestore;
 useEffect(()=>{const g=(e:PageTransitionEvent)=>{if(e.persisted)ref.current()};
  window.addEventListener('pageshow',g);
  return()=>window.removeEventListener('pageshow',g)},[]);
}
