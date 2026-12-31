'use client';
import {useCallback,useEffect,useRef,useState,type KeyboardEvent as ReactKeyboardEvent} from 'react';
import styles from './product-gallery.module.css';
import {mediaForProduct,externalEmbedUrl,externalThumbUrl,type ProductMedia} from '@/lib/product-options';
import {useShopperBack} from '@/lib/shopper-back'; // dec30-next101 Back bari photo band kare, store se bahar na phenke
import {reducedMotion} from './shopper-micro'; // dec31-next142 velocity tilt

/* Product gallery (FEATURE-PARITY C1/C2/C3/C5/C8): ordered media with
   thumbnails, arrows, swipe, keyboard, hover zoom (fine pointers) and a
   lightbox. External YouTube/Vimeo items render a lazy facade (thumbnail,
   iframe only after click). Selecting a variant dispatches
   `storvia-variant-image`; the gallery jumps to that variant's media.
   Legacy single `image` still works. */
export function ProductGallery({image:rawImage,title:rawTitle,media}:{
  image?:string|null;title:string;media?:ProductMedia[]|string|null;
}){
 // dec30-next80: title object aria/placeholder crash, variant event ki
 // javascript:/data:text photo, duplicate media keys.
 const title=typeof rawTitle==='string'&&rawTitle.trim()?rawTitle.trim().slice(0,200):'Product';
 const safeImg=(v:unknown)=>typeof v==='string'&&(/^(https?:\/\/|\/(?!\/))/.test(v.trim())||/^data:image\//i.test(v.trim())||/^blob:/i.test(v.trim()))?v.trim():'';
 const image=safeImg(rawImage)||null;
 const seenUrl=new Set<string>();
 const items=mediaForProduct({media:media as any,image,title})
  .filter(m=>m&&typeof m.url==='string'&&(m.kind==='external'||safeImg(m.url))&&!seenUrl.has(m.url)&&(seenUrl.add(m.url),true));
 const [index,setIndex]=useState(0);
 const [variantImage,setVariantImage]=useState('');
 const [open,setOpen]=useState(false);
 const [playing,setPlaying]=useState(false);
 const [broken,setBroken]=useState<Set<string>>(new Set());
 const [zoom,setZoom]=useState(false);
 const [notice,setNotice]=useState(''); // dec29-next70: photo na khulay to khamoshi se doosri photo jhoot thi
 const [thumbBroken,setThumbBroken]=useState<Set<string>>(new Set());
 const [origin,setOrigin]=useState('50% 50%');
 const triggerRef=useRef<HTMLButtonElement>(null);
 const closeRef=useRef<HTMLButtonElement>(null);
 const touchX=useRef<{x:number;y:number}|null>(null);
 // dec31-next142 (5): pointer speed par halka tilt, chhorne par spring back.
 const [tilt,setTilt]=useState({x:0,y:0});const tiltRef=useRef({x:0,y:0,t:0});
 const swipeAt=useRef(0); // dec30-next95: swipe ke baad wala click bari photo na khole
 const thumbRefs=useRef<(HTMLButtonElement|null)[]>([]);
 useShopperBack(open,()=>setOpen(false)); // dec30-next101

 const visible=items.filter(m=>!broken.has(m.url));
 const current=variantImage&&!broken.has(variantImage)
   ? {kind:'image' as const,url:variantImage,alt:title,variantTitle:undefined}
   : visible[Math.min(index,Math.max(0,visible.length-1))];

 const go=useCallback((dir:1|-1)=>{
   setVariantImage('');setPlaying(false);setZoom(false);setNotice('');
   setIndex(i=>visible.length?(i+dir+visible.length)%visible.length:0);
 },[visible.length]);

 useEffect(()=>{
   const onVariant=(e:Event)=>{
     const url=(e as CustomEvent).detail?.image as string|undefined;
     const variantTitle=(e as CustomEvent).detail?.variantTitle as string|undefined;
     setPlaying(false);setNotice('');
     const tagged=variantTitle?visible.findIndex(m=>m.variantTitle===variantTitle):-1;
     if(tagged>=0){setVariantImage('');setIndex(tagged);return;}
     if(url&&visible.some(m=>m.url===url)){setVariantImage('');setIndex(visible.findIndex(m=>m.url===url));return;}
     setVariantImage(safeImg(url));
   };
   window.addEventListener('storvia-variant-image',onVariant);
   return()=>window.removeEventListener('storvia-variant-image',onVariant);
   // eslint-disable-next-line react-hooks/exhaustive-deps
 },[items.length]);

 useEffect(()=>{
  if(!open)return;
  closeRef.current?.focus();
  const prev=document.body.style.overflow;
  document.body.style.overflow='hidden';
  const onKey=(e:KeyboardEvent)=>{
    if(e.key==='Escape')setOpen(false);
    if(e.key==='ArrowRight')go(1);
    if(e.key==='ArrowLeft')go(-1);
  };
  document.addEventListener('keydown',onKey);
  return()=>{document.body.style.overflow=prev;document.removeEventListener('keydown',onKey);triggerRef.current?.focus();};
 },[open,go]);

 if(!current){
  return <div className={styles.placeholder} role="img" aria-label={`${title} ki photo abhi nahi hai`}>
   <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-4.5-4.5L6 21"/></svg>
   <strong>{title}</strong>
   <span>Photo abhi nahi hai</span>
  </div>;
 }

 const onMove=(e:React.MouseEvent<HTMLButtonElement>)=>{
  if(!window.matchMedia('(hover:hover) and (pointer:fine)').matches)return;
  const r=e.currentTarget.getBoundingClientRect();
  setOrigin(`${((e.clientX-r.left)/r.width)*100}% ${((e.clientY-r.top)/r.height)*100}%`);
  setZoom(true);
 };
 const markBroken=(url:string)=>{
  // dec29-next70: chune hue option ki photo na khulay to gallery khamoshi
  // se pehli (doosray rang ki) photo dikha deti thi — naam se bataein.
  if(variantImage&&url===variantImage)setNotice('Is option ki photo nahi khuli — upar dikhne wali photo doosray option ki ho sakti hai, option ka naam check karke order karein.');
  else setNotice('Ek photo nahi khuli — baaki photos dikh rahi hain.');
  setBroken(prev=>new Set(prev).add(url))};
 const embed=current.kind==='external'?externalEmbedUrl(current.url):null;
 const thumb=current.kind==='external'?externalThumbUrl(current.url):null;

 const onThumbKey=(e:ReactKeyboardEvent,j:number)=>{
  const last=visible.length-1;let n:number|null=null;
  if(e.key==='ArrowRight')n=j===last?0:j+1;
  else if(e.key==='ArrowLeft')n=j===0?last:j-1;
  else if(e.key==='Home')n=0;
  else if(e.key==='End')n=last;
  if(n===null)return;
  e.preventDefault();setVariantImage('');setPlaying(false);setIndex(n);
  thumbRefs.current[n]?.focus();
 };
 return <div>
  <div className={styles.stage} role={visible.length>1?'tabpanel':undefined}
   id={visible.length>1?'sv-gallery-panel':undefined}
   aria-labelledby={visible.length>1&&!variantImage?`sv-gallery-tab-${Math.min(index,visible.length-1)}`:undefined}
   onTouchStart={e=>{touchX.current={x:e.touches[0].clientX,y:e.touches[0].clientY}}}
   onTouchEnd={e=>{
     if(touchX.current==null)return;
     const dx=e.changedTouches[0].clientX-touchX.current.x;
     const dy=e.changedTouches[0].clientY-touchX.current.y;touchX.current=null;
     // dec30-next95: neeche scroll karte hue halki si terchhi ungli
     // photo badal deti thi — sirf saaf horizontal swipe hi photo badle.
     if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy)*1.5){swipeAt.current=Date.now();go(dx<0?1:-1);}
   }}>
  {current.kind==='external'&&playing&&embed
   ? <div className={styles.videoWrap}><iframe src={`${embed}${embed.includes('?')?'&':'?'}autoplay=1`}
       title={current.alt||`Video of ${title}`} allow="autoplay; encrypted-media; picture-in-picture"
       allowFullScreen loading="lazy"/></div>
   : <button ref={triggerRef} type="button" className={styles.frame}
      style={(tilt.x||tilt.y)?{transform:`perspective(900px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,transition:'transform .18s ease-out'}:{transition:'transform .45s cubic-bezier(.22,1.4,.36,1)'}}
      onClick={()=>{if(Date.now()-swipeAt.current<400)return;current.kind==='external'?setPlaying(true):setOpen(true)}}
      onMouseMove={current.kind==='image'?e=>{onMove(e);
        if(reducedMotion())return;
        const now=performance.now(),last=tiltRef.current;
        const dt=Math.max(16,now-last.t);
        const vx=(e.clientX-last.x)/dt,vy=(e.clientY-last.y)/dt;
        tiltRef.current={x:e.clientX,y:e.clientY,t:now};
        const cl=(v:number)=>Math.max(-5,Math.min(5,v));
        setTilt({x:cl(vy*2.2),y:cl(-vx*2.2)});}:undefined}
      onMouseLeave={()=>{setZoom(false);setTilt({x:0,y:0})}}
      aria-label={current.kind==='external'?`${title} ki video chalayein`:`${title} ki photo bari dekhein`}
      aria-haspopup={current.kind==='image'?'dialog':undefined}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {current.kind==='external'&&(thumbBroken.has(current.url)||!(thumb||image))?<span aria-hidden="true" style={{display:'grid',placeItems:'center',minHeight:220,fontWeight:700}}>Video</span>
      :<img src={current.kind==='external'?(thumb||image||''):current.url}
       alt={current.alt} width={800} height={600} decoding="async" fetchPriority="high"
       onError={()=>{ // dec29-next70: thumbnail na khulay to video hi gayab ho jati thi
        if(current.kind==='external')setThumbBroken(prev=>new Set(prev).add(current.url));
        else markBroken(current.url)}}
       className={zoom?`${styles.img} ${styles.zoomed}`:styles.img}
       style={{transformOrigin:origin,viewTransitionName:'sv142-product-photo'} as React.CSSProperties}/> }
      <span className={styles.hint} aria-hidden="true">
       {current.kind==='external'
        ? <><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>Video chalayein</>
        : <><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3M11 8v6M8 11h6"/></svg>Photo bari dekhein</>}
      </span>
     </button>}
  {visible.length>1&&<>
   <button type="button" className={`${styles.arrow} ${styles.prev}`} aria-label="Pichli photo" onClick={()=>go(-1)}>‹</button>
   <button type="button" className={`${styles.arrow} ${styles.next}`} aria-label="Agli photo" onClick={()=>go(1)}>›</button>
  </>}
  </div>
  {notice&&<p role="status" style={{margin:'8px 0 0',color:'#b45309',fontWeight:600}}>{notice}</p>}
  {visible.length>1&&<div className={styles.thumbs} role="tablist" aria-label="Product ki photos">
   {visible.map((m,i)=>(
    <button key={m.url} type="button" role="tab" id={`sv-gallery-tab-${i}`}
     aria-selected={!variantImage&&i===index} aria-controls="sv-gallery-panel"
     tabIndex={i===index?0:-1}
     ref={el=>{thumbRefs.current[i]=el}}
     aria-label={m.alt||`${title} ki photo ${i+1}`}
     className={!variantImage&&i===index?`${styles.thumb} ${styles.thumbActive}`:styles.thumb}
     onClick={()=>{setVariantImage('');setPlaying(false);setNotice('');setIndex(i)}}
     onKeyDown={e=>onThumbKey(e,i)}>
     {/* eslint-disable-next-line @next/next/no-img-element */}
     {(m.kind==='external'&&thumbBroken.has(m.url))||(m.kind==='external'&&!(externalThumbUrl(m.url)||image))
      ?<span aria-hidden="true" style={{display:'grid',placeItems:'center',width:64,height:64,fontWeight:700}}>▶</span>
      :<img src={m.kind==='external'?(externalThumbUrl(m.url)||image||''):m.url} alt="" width={64} height={64} loading="lazy" decoding="async"
      onError={()=>{if(m.kind==='external')setThumbBroken(prev=>new Set(prev).add(m.url));else markBroken(m.url)}}/>}
     {m.kind==='external'&&<span className={styles.thumbPlay} aria-hidden="true">▶</span>}
    </button>))}
  </div>}
  {open&&current.kind==='image'&&<div className={styles.backdrop}
   onClick={()=>{if(Date.now()-swipeAt.current<400)return;setOpen(false)}}
   onTouchStart={e=>{touchX.current={x:e.touches[0].clientX,y:e.touches[0].clientY}}}
   onTouchEnd={e=>{
     if(touchX.current==null)return;
     const dx=e.changedTouches[0].clientX-touchX.current.x;
     const dy=e.changedTouches[0].clientY-touchX.current.y;touchX.current=null;
     // dec30-next95: bari photo mein swipe murda tha — mobile par
     // shopper swipe hi karta hai, chhote teer dhoondna parta tha.
     if(visible.length>1&&Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy)*1.5){swipeAt.current=Date.now();go(dx<0?1:-1);}
   }}>
   <figure className={styles.lightbox} role="dialog" aria-modal="true" aria-label={`${title} ki photo`}
    onClick={e=>e.stopPropagation()}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={current.url} alt={current.alt} decoding="async" onError={()=>{markBroken(current.url);setOpen(false);}}/>
    <figcaption>{current.alt||title}{variantImage?' · chuna hua option':visible.length>1?` · ${Math.min(index+1,visible.length)} / ${visible.length}`:''}</figcaption>
    {visible.length>1&&<>
     <button type="button" className={`${styles.arrow} ${styles.prev}`} aria-label="Pichli photo" onClick={()=>go(-1)}>‹</button>
     <button type="button" className={`${styles.arrow} ${styles.next}`} aria-label="Agli photo" onClick={()=>go(1)}>›</button>
    </>}
    <button ref={closeRef} type="button" className={styles.close} onClick={()=>setOpen(false)} aria-label="Bari photo band karein">
     <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
    </button>
   </figure>
  </div>}
 </div>;
}
