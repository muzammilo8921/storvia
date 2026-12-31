'use client';
// Storefront floating WhatsApp button. Tap opens a ONE-LINE compact
// contact card (icon · store name · Start chat · close) only. "Start chat" opens wa.me in a
// new tab with the seller's prefilled message. Renders nothing without a
// valid number (merchant sees a warning on the dashboard Apps page
// instead of customers seeing a dead button).
import {useEffect,useState} from 'react';
import {usePathname} from 'next/navigation';
import {fillWhatsAppMessage,normalizeWhatsAppNumber,whatsappChatLink,type WhatsAppConfig} from '@/lib/whatsapp';
import {isOffValue} from '@/lib/validation';
import {useShopperBack} from '@/lib/shopper-back'; // dec30-next101 Back WhatsApp card band kare, store se bahar na phenke
import {shopperShareUrl} from '@/lib/shopper-share-url'; // dec31-next129 proof/token wala poora URL seller ko jata tha
import '@/app/next129-shopper.css';

function WaIcon({size=26}:{size?:number}){
 return <svg width={size} height={size} viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
  <path d="M16 3C9.4 3 4 8.3 4 14.9c0 2.6.8 5 2.4 7.1L4 29l7.2-2.3c1.5.8 3.1 1.2 4.8 1.2 6.6 0 12-5.3 12-11.9S22.6 3 16 3zm0 21.7c-1.5 0-3-.4-4.3-1.2l-.3-.2-3.2 1 1-3.1-.2-.3a9.7 9.7 0 0 1-1.5-5.2C7.5 10.4 11.3 6.6 16 6.6s8.5 3.8 8.5 8.5-3.8 9.6-8.5 9.6zm4.7-6.5c-.3-.1-1.5-.8-1.8-.9-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a7.6 7.6 0 0 1-3.7-3.2c-.3-.5.3-.5.8-1.6.1-.2 0-.4 0-.5l-.8-2c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.9.9-1.1 2.2-.2 3.9a13.4 13.4 0 0 0 5.2 4.6c2 .9 2.4.8 3.1.7.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.7-.7z"/>
 </svg>;
}
export function WhatsAppButton({config:rawConfig,storeName:rawStoreName}:{config:WhatsAppConfig;storeName:string}){
 // dec29-next71: corrupt config fields (object label, NaN delay, truthy
 // but unusable number "123") crashed the button or rendered a dead
 // "Chat shuru karein" href="#". Sanitize every field shopper-facing.
 const raw=(rawConfig&&typeof rawConfig==='object')?rawConfig:{} as WhatsAppConfig;
 const str=(v:any,fb='')=>typeof v==='string'&&v.trim()?v.trim().slice(0,300):fb;
 const delayRaw=Number((raw as any).delaySeconds);
 const storeName=str(rawStoreName,'Store');
 const config:WhatsAppConfig={
  number:normalizeWhatsAppNumber(raw.number), // dec30-next79: raw +92 300... display ++92 ban jata tha
  label:str(raw.label,'WhatsApp us').slice(0,40),greeting:str(raw.greeting),
  message:str(raw.message),agentName:str(raw.agentName,'Support'),
  position:raw.position==='left'?'left':'right',
  showLabel:!isOffValue(raw.showLabel), // dec30-next79: 'false' string par label phir bhi dikhta tha
  delaySeconds:Number.isFinite(delayRaw)?Math.min(30,Math.max(0,delayRaw)):0,
  hideOnCheckout:!isOffValue(raw.hideOnCheckout)};
 const pathname=usePathname()||'';
 const [shown,setShown]=useState(config.delaySeconds===0);
 const [open,setOpen]=useState(false);
 const [text,setText]=useState('');
 useShopperBack(open,()=>setOpen(false)); // dec30-next101
 useEffect(()=>{
  if(config.delaySeconds===0){setShown(true);return}
  const t=setTimeout(()=>setShown(true),config.delaySeconds*1000);
  return ()=>clearTimeout(t);
 },[config.delaySeconds]);
 useEffect(()=>{ // prefill includes the page + context, never personal details
  const url=typeof window!=='undefined'?shopperShareUrl(window.location.href):''; // dec31-next129 query kabhi nahi — proof/token/discount/order
  let msg=fillWhatsAppMessage(config.message,storeName,url);
  try{
   if(pathname.includes('/product/')){
    const title=document.title.split(/[|—–-]/)[0].trim();
    if(title)msg=`Assalam-o-Alaikum! Mujhe is product ke baray mein poochna hai: ${title}\n${url}`;
   }else if(/\/(checkout|cart)(\/|$)/.test(pathname)){
    const slug=pathname.split('/')[2]||'';
    const items=JSON.parse(localStorage.getItem(`storvia-cart-${slug}`)||'[]');
    // dec29-next71: corrupt cart echo went verbatim to the seller —
    // "[object Object] × -5, Kurta × 9999, × 2, Shoes × x".
    const lines=Array.isArray(items)?items
     .filter((i:any)=>i&&typeof i.title==='string'&&i.title.trim())
     .slice(0,5)
     .map((i:any)=>`${i.title.trim().slice(0,80)} × ${Math.min(99,Math.max(1,Math.floor(Number(i.quantity))||1))}`)
     .join(', '):'';
    msg=`Assalam-o-Alaikum! Mujhe order karne mein madad chahiye.${lines?` Cart mein hai: ${lines}.`:''}\n${url}`;
   }else if(pathname.includes('/track')){
    msg=`Assalam-o-Alaikum! Mere order ke baray mein madad chahiye.\n${url}`;
   }
  }catch{/* keep merchant template */}
  setText(msg);
 },[config.message,storeName,pathname]);
 if(!config.number||!shown)return null;
 if(!whatsappChatLink(config.number))return null; // unusable number: no dead button
 if(config.hideOnCheckout&&/\/(checkout|cart)(\/|$)/.test(pathname))return null;
 const side=config.position==='left'?{left:18}:{right:18};
 const link=whatsappChatLink(config.number,text);
 return <div className="sv-wa-float" style={{position:'fixed',bottom:pathname.includes('/product/')?'calc(118px + env(safe-area-inset-bottom,0px))':'calc(18px + env(safe-area-inset-bottom,0px))',zIndex:70,...side,
   display:'flex',flexDirection:'column',alignItems:config.position==='left'?'flex-start':'flex-end',gap:10,
   fontFamily:'inherit'}}>
  {open&&<div role="dialog" aria-label={`${storeName} se WhatsApp par baat karein`}
    style={{width:'min(340px,calc(100vw - 36px))',boxSizing:'border-box',background:'#fff',color:'#111',
     borderRadius:24,boxShadow:'0 18px 50px rgba(0,0,0,.28)',display:'flex',alignItems:'center',
     gap:10,padding:'8px 8px 8px 12px',flexWrap:'wrap'}}>
   <span style={{background:'#25d366',color:'#fff',borderRadius:'50%',width:36,height:36,
     display:'grid',placeItems:'center',flex:'none'}}><WaIcon size={20}/></span>
   <span style={{flex:'1 1 150px',minWidth:0}}><b title={config.greeting||storeName}
     style={{display:'block',overflow:'hidden',textOverflow:'ellipsis',fontSize:15}}>{storeName}</b>
    <small className="sv129-wrap-anywhere" style={{display:'block',color:'#555',fontSize:12,overflow:'hidden',textOverflow:'ellipsis'}}>+{config.number} · chat se pehle number check kar lein</small></span>
   <a href={link||undefined} target="_blank" rel="noreferrer"
     style={{flex:'none',display:'flex',alignItems:'center',gap:7,background:'#25d366',color:'#fff',
      fontWeight:700,fontSize:14,padding:'10px 14px',minHeight:52,borderRadius:999,textDecoration:'none',whiteSpace:'nowrap'}}>
    <WaIcon size={17}/> Chat shuru karein</a>
   <button type="button" aria-label="WhatsApp card band karein" onClick={()=>setOpen(false)}
     style={{flex:'none',background:'none',border:0,color:'#111',fontSize:20,cursor:'pointer',
      lineHeight:1,width:52,height:52,padding:0}}>×</button>
  </div>}
  <button type="button" onClick={()=>setOpen(o=>!o)}
   aria-label={`${config.label} — ${storeName} se WhatsApp par baat karein`} aria-expanded={open}
   style={{display:'flex',alignItems:'center',gap:9,background:'#25d366',color:'#fff',border:0,cursor:'pointer',
    padding:config.showLabel?'13px 18px':'14px',minHeight:52,minWidth:52,borderRadius:999,fontWeight:700,fontSize:15,fontFamily:'inherit',
    boxShadow:'0 10px 30px rgba(0,0,0,.28)'}}>
   <WaIcon/>{config.showLabel&&config.label}
  </button>
 </div>;
}
