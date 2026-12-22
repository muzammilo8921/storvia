'use client';
import {useEffect,useRef} from 'react';
import styles from './cursor-glow.module.css';

/**
 * CursorGlow — soft lime halo that trails the mouse over the light white
 * frosted-glass UI (agent 106 round 2; agent 99 round 3). Decorative only:
 * - fine-pointer + hover devices only (never on touch)
 * - disabled under prefers-reduced-motion; both media queries are watched
 *   live, so toggling the OS setting / plugging in a mouse applies at once
 * - pointer-events:none, aria-hidden, sits below nav (70) / pill nav (90)
 * - rAF follow with time-based (frame-rate independent) smoothing, no React
 *   re-renders, loop stops once position and scale have settled
 * - shrinks + brightens over interactive elements (links/buttons) and
 *   pulses smaller while the mouse button is held, so the halo reads
 *   as feedback instead of a static blob
 * - dims + shrinks further over editable fields (text inputs, textareas,
 *   contenteditable) so it never fights the caret/text while typing, and
 *   does not treat disabled / aria-disabled controls as interactive
 */
const INTERACTIVE='a,button,input,select,textarea,label,summary,[role="button"],[role="link"],[contenteditable]';

export default function CursorGlow(){
 const ref=useRef<HTMLDivElement|null>(null);
 useEffect(()=>{
  const el=ref.current; if(!el)return;
  const fine=window.matchMedia('(pointer:fine) and (hover:hover)');
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  let teardown:(()=>void)|null=null;

  const setup=()=>{
   if(teardown)return;
   let x=innerWidth/2,y=innerHeight/2,tx=x,ty=y,raf=0,seen=false,last=0;
   let scale=1,targetScale=1,pressed=false,hovering=false,editing=false;
   let lastTarget:EventTarget|null=null;
   const apply=()=>{
    el.style.transform=`translate3d(${x}px,${y}px,0) translate(-50%,-50%) scale(${scale.toFixed(3)})`;
   };
   const draw=(now:number)=>{
    // Time-based smoothing: same trail feel at 60Hz and 120Hz displays.
    const dt=last?Math.min(now-last,50):16.7; last=now;
    const k=1-Math.exp(-dt/110), ks=1-Math.exp(-dt/90);
    x+=(tx-x)*k; y+=(ty-y)*k; scale+=(targetScale-scale)*ks;
    apply();
    const moving=Math.abs(tx-x)+Math.abs(ty-y)>0.5||Math.abs(targetScale-scale)>0.005;
    raf=moving?requestAnimationFrame(draw):0;
    if(!raf)last=0;
   };
   const kick=()=>{if(!raf){last=0;raf=requestAnimationFrame(draw);}};
   const refresh=()=>{
    targetScale=editing?0.45:pressed?0.55:hovering?0.72:1;
    if(seen)el.style.opacity=editing?(pressed?'0.5':'0.35'):pressed||hovering?'1':'0.85';
    kick();
   };
   const onMove=(e:PointerEvent)=>{
    if(e.pointerType&&e.pointerType!=='mouse')return;
    tx=e.clientX; ty=e.clientY;
    if(e.target!==lastTarget){
     lastTarget=e.target;
     const t=e.target as Element|null;
     const hit=t&&typeof t.closest==='function'?t.closest(INTERACTIVE):null;
     // A <label> stands for its control: dim over the label of a text field too.
     const field=hit&&hit.tagName==='LABEL'?(hit as HTMLLabelElement).control:hit;
     const off=!!hit&&((hit as HTMLButtonElement).disabled===true||hit.getAttribute('aria-disabled')==='true'
      ||!!field&&(field as HTMLButtonElement).disabled===true);
     hovering=!!hit&&!off;
     editing=hovering&&!!field&&(
      field.tagName==='TEXTAREA'
      ||(field.getAttribute('contenteditable')!==null&&field.getAttribute('contenteditable')!=='false')
      ||(field.tagName==='INPUT'&&!/^(button|submit|reset|checkbox|radio|range|color|file|image|hidden)$/i.test((field as HTMLInputElement).type)));
    }
    if(!seen){seen=true;x=tx;y=ty;apply();} // snap before fade-in: no corner flash
    refresh();
   };
   const onDown=(e:PointerEvent)=>{
    if(e.pointerType&&e.pointerType!=='mouse')return;
    pressed=true; refresh();
   };
   const onUp=()=>{if(pressed){pressed=false;refresh();}};
   const hide=()=>{
    el.style.opacity='0'; seen=false; pressed=false; hovering=false; editing=false;
    targetScale=1; lastTarget=null;
   };
   const onVis=()=>{if(document.hidden)hide();};
   window.addEventListener('pointermove',onMove,{passive:true});
   window.addEventListener('pointerdown',onDown,{passive:true});
   window.addEventListener('pointerup',onUp,{passive:true});
   window.addEventListener('pointercancel',onUp,{passive:true});
   document.documentElement.addEventListener('pointerleave',hide);
   window.addEventListener('blur',hide);
   document.addEventListener('visibilitychange',onVis);
   teardown=()=>{
    if(raf)cancelAnimationFrame(raf);
    window.removeEventListener('pointermove',onMove);
    window.removeEventListener('pointerdown',onDown);
    window.removeEventListener('pointerup',onUp);
    window.removeEventListener('pointercancel',onUp);
    document.documentElement.removeEventListener('pointerleave',hide);
    window.removeEventListener('blur',hide);
    document.removeEventListener('visibilitychange',onVis);
    el.style.opacity='0';
   };
  };
  const sync=()=>{
   if(fine.matches&&!reduced.matches)setup();
   else if(teardown){teardown();teardown=null;}
  };
  sync();
  fine.addEventListener('change',sync);
  reduced.addEventListener('change',sync);
  return ()=>{
   fine.removeEventListener('change',sync);
   reduced.removeEventListener('change',sync);
   if(teardown)teardown();
  };
 },[]);
 return <div ref={ref} className={styles.glow} aria-hidden="true"/>;
}
