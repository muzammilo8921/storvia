'use client';
import {useEffect,useRef} from 'react';
/**
 * dec30-next101: Android Back / browser back-gesture shopper overlay
 * (bari photo, talash panel, WhatsApp card, checkout dropdown) band
 * karne ke bajaye shopper ko store se hi bahar phenk deta tha —
 * Pakistani mobile shopper ki sab se aam aadat Back hai, chhota ×
 * dhoondna nahi. Modal/Drawer (cart/wishlist) mein ye guard pehle
 * se tha (modal-drawer), shopper ke apne custom overlay reh gaye thay.
 *
 * Har khula overlay ek history entry rakhta hai jo Back kha kar sirf
 * wahi overlay band karta hai. UI se band ho (× / option choose) to
 * entry "murda" reh jati hai: agli Back press usay kha kar khud
 * peechay chain kar deti hai, taake murda press na lage (entry khud
 * pop karna Modal/Drawer ke popstate ko Back samjha kar modal bhi
 * band kar deta — select modal ke andar ho to).
 * Modal/Drawer khula ho to Back usi ka hai: talash khuli ho aur cart
 * drawer upar aa jaye to pehla Back sirf drawer, doosra talash.
 */
type Entry={id:number;close:()=>void};
let counter=0;
const stack:Entry[]=[];            // khulay overlay, top = aakhri
const dead=new Set<number>();      // UI-band overlay ki bachi entry
let currentId:number|null=null;    // jis entry par abhi hain, us ka overlay id
let currentModal=false;            // current entry Modal/Drawer ki hai
let installed=false;
let chaining=false;
const marker=(s:any)=>s&&typeof s==='object'&&typeof s.svShopperOverlay==='number'
 ?s.svShopperOverlay as number:null;
const modalMarker=(s:any)=>!!(s&&typeof s==='object'&&s.svOverlay!=null);
function install(){
 if(installed||typeof window==='undefined')return;installed=true;
 currentId=marker(history.state);currentModal=modalMarker(history.state);
 // Router/modal/overlay — jo bhi entry banaye, "abhi kis entry par
 // hain" taaza rahe, warna Back par ghalat entry murda samjhi jati.
 // replaceState par marker gir bhi jaye (Next router popstate par
 // apna state likh kar hamara nishan mita deta hai) to entry wahi
 // rehti hai — id mehfooz rakho.
 const origPush=history.pushState.bind(history);
 history.pushState=((...args:any[])=>{const r=(origPush as any)(...args);
  currentId=marker(history.state);currentModal=modalMarker(history.state);
  return r;}) as typeof history.pushState;
 const origReplace=history.replaceState.bind(history);
 history.replaceState=((...args:any[])=>{const r=(origReplace as any)(...args);
  const m=marker(history.state);if(m!==null)currentId=m;
  if(modalMarker(history.state))currentModal=true;
  return r;}) as typeof history.replaceState;
 window.addEventListener('popstate',e=>{
  const leftId=currentId,leftModal=currentModal;
  const destId=marker(e.state);
  currentId=destId;currentModal=modalMarker(e.state);
  if(chaining){chaining=false;return;} // apni chain wali traversal
  const chain=()=>{chaining=true;
   window.setTimeout(()=>{chaining=false;},400); // entry na ho to flag na atke
   history.back();};
  // Murda entry se Back: kuch nazar nahi badla — ek hi press mein
  // asal peechay wali jagah par jao.
  if(leftId!==null&&dead.has(leftId)){dead.delete(leftId);chain();return;}
  // Agli page se Back murda entry par gira (talash se product khola):
  // wahi page do dafa na dikhe. Modal se gira ho to nahi — modal band
  // hona hi is press ka kaam tha, neeche wala overlay khula rahe.
  if(destId!==null&&dead.has(destId)&&!leftModal){
   dead.delete(destId);chain();return;}
  // Modal/Drawer (cart/wishlist/confirm) khula hai: ye Back usi ka.
  if(document.querySelector('[data-sv-overlay="true"]'))return;
  const top=stack[stack.length-1];
  if(top)top.close();
 });
}
export function useShopperBack(open:boolean,onClose:()=>void){
 const closeRef=useRef(onClose);closeRef.current=onClose;
 useEffect(()=>{
  if(!open)return;
  install();
  const id=++counter;
  let consumed=false; // Back ne entry kha kar band kiya
  const entry:Entry={id,close:()=>{consumed=true;closeRef.current();}};
  stack.push(entry);
  let pushed=false;
  try{const st=history.state;
   history.pushState({...(st&&typeof st==='object'?st:{}),svShopperOverlay:id},'',location.href);
   pushed=true;}catch{/* Back purani tarah jayega */}
  return ()=>{
   const i=stack.indexOf(entry);if(i>-1)stack.splice(i,1);
   // Back se band hua ho to entry pehle hi kha li gayi. UI-band ya
   // page badal kar unmount: entry neeche reh gayi — murda nishan
   // lagao taake agli Back press us par na atke.
   if(pushed&&!consumed)dead.add(id);
  };
 },[open]);
}
