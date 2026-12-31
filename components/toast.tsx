'use client';
import {useCallback,useEffect,useRef,useState} from 'react';

/**
 * Storvia toast notifications (light white frosted glass, lime accent).
 * Usage (any client component, no provider/hook wiring needed):
 *   import {toast} from '../components/toast';
 *   toast.success('Store created'); toast.error('Wrong OTP'); toast.info('…');
 *   toast.success('Order placed',{action:{label:'View order',href:'/s/x/track/1'}});
 * Or hook form: const toast = useToast();
 * Mounted once in app/layout.tsx via <ToastProvider/>.
 * Hovering or focusing a toast pauses its countdown (and progress bar);
 * Escape dismisses the focused toast. Countdowns also pause while the
 * tab is hidden, so a success/error toast fired just before a tab switch
 * is still there (with its remaining time) when the user returns.
 */
export type ToastKind='success'|'error'|'info'|'warning';
export type ToastOptions={duration?:number;action?:{label:string;href?:string;onClick?:()=>void}};
type ToastItem={id:number;kind:ToastKind;message:string;duration:number;action?:ToastOptions['action'];leaving?:boolean;paused?:boolean;tick:number};
const EVENT='storvia:toast';
let seq=0;
function emit(kind:ToastKind,message:string,opts?:ToastOptions){
  // dec29-next72: object message '[object Object]' ban kar dikhta tha.
  if(typeof window==='undefined'||(typeof message!=='string'&&typeof message!=='number')||!String(message).trim())return;
  window.dispatchEvent(new CustomEvent(EVENT,{detail:{kind,message,opts}}));
}
export const toast={
  success:(m:string,o?:ToastOptions)=>emit('success',m,o),
  error:(m:string,o?:ToastOptions)=>emit('error',m,o),
  info:(m:string,o?:ToastOptions)=>emit('info',m,o),
  warning:(m:string,o?:ToastOptions)=>emit('warning',m,o),
};
export function useToast(){return toast;}

const ICON:Record<ToastKind,string>={success:'✓',error:'✕',info:'i',warning:'!'};
/* Accents tuned for light glass: lime success (matches site buttons),
   saturated bar/icon colours, dark readable text. */
const ACCENT:Record<ToastKind,string>={success:'#65a30d',error:'#e11d48',info:'#0284c7',warning:'#d97706'};
const ICON_BG:Record<ToastKind,string>={
  success:'linear-gradient(145deg,#bef264,#84cc16 55%,#65a30d)',
  error:'linear-gradient(145deg,#fecdd3,#fb7185)',
  info:'linear-gradient(145deg,#bae6fd,#7dd3fc)',
  warning:'linear-gradient(145deg,#fde68a,#fbbf24)',
};
const ICON_FG:Record<ToastKind,string>={success:'#365314',error:'#881337',info:'#0c4a6e',warning:'#78350f'};

export default function ToastProvider(){
  const [items,setItems]=useState<ToastItem[]>([]);
  /* Ref mirror so event handlers compute the next list synchronously —
     no side effects inside a state updater (StrictMode double-invokes
     updaters, which previously armed duplicate/stray timers on dedupe). */
  const itemsRef=useRef<ToastItem[]>([]);
  const timers=useRef(new Map<number,{tm:ReturnType<typeof setTimeout>;deadline:number;remaining:number}>());
  /* Why each toast is paused ('hover' and/or 'focus' can overlap).
     Remaining time is frozen only on the first pause source and the
     countdown resumes only when the last source clears — otherwise a
     second pause (e.g. Tab-focus while already hovering) recomputed
     remaining from the stale original deadline and the toast vanished
     early while its progress bar still showed time left, and a blur
     resumed it even though the pointer was still over it. */
  const pauses=useRef(new Map<number,Set<'hover'|'focus'|'hidden'>>());
  const firedRef=useRef(new Set<number>()); // toast action (Undo) fires once, not per double-tap
 const returnFocus=useRef(new Map<number,Element|null>()); // dismissing a focused toast dropped focus to body
  const setAll=useCallback((next:ToastItem[])=>{itemsRef.current=next;setItems(next);},[]);
  const clearTimer=useCallback((id:number)=>{
    const rec=timers.current.get(id); if(rec){clearTimeout(rec.tm);timers.current.delete(id);}
  },[]);
  const dismiss=useCallback((id:number)=>{
    clearTimer(id);pauses.current.delete(id);
    const ae=document.activeElement as HTMLElement|null;
    if(ae?.closest?.(`[data-toast-id="${id}"]`)){
      const back=returnFocus.current.get(id) as HTMLElement|null;
      if(back&&document.contains(back))back.focus?.();else ae.blur?.();
    }
    returnFocus.current.delete(id);
    if(!itemsRef.current.some(t=>t.id===id&&!t.leaving))return;
    setAll(itemsRef.current.map(t=>t.id===id?{...t,leaving:true,paused:false}:t));
    setTimeout(()=>setAll(itemsRef.current.filter(t=>t.id!==id)),220);
  },[clearTimer,setAll]);
  const arm=useCallback((id:number,ms:number)=>{
    clearTimer(id);
    if(ms>0)timers.current.set(id,{tm:setTimeout(()=>dismiss(id),ms),deadline:Date.now()+ms,remaining:ms});
  },[clearTimer,dismiss]);
  const pause=useCallback((id:number,source:'hover'|'focus'|'hidden')=>{
    const held=pauses.current.get(id)??new Set<'hover'|'focus'|'hidden'>();
    const first=held.size===0;
    held.add(source);pauses.current.set(id,held);
    if(!first)return; // already frozen; don't shrink remaining again
    const rec=timers.current.get(id);
    if(rec){clearTimeout(rec.tm);timers.current.set(id,{...rec,remaining:Math.max(0,rec.deadline-Date.now())});}
    setAll(itemsRef.current.map(t=>t.id===id?{...t,paused:true}:t));
  },[setAll]);
  const resume=useCallback((id:number,source:'hover'|'focus'|'hidden')=>{
    const held=pauses.current.get(id);
    if(held){held.delete(source);if(held.size>0)return;pauses.current.delete(id);}
    const t=itemsRef.current.find(x=>x.id===id);
    if(!t||t.leaving||!t.paused)return;
    setAll(itemsRef.current.map(x=>x.id===id?{...x,paused:false}:x));
    arm(id,timers.current.get(id)?.remaining??t.duration);
  },[arm,setAll]);
  useEffect(()=>{
    const on=(e:Event)=>{
      const raw=(e as CustomEvent).detail as {kind:ToastKind;message:string;opts?:ToastOptions};
      // dec30-next82: object action label poori app gira deta tha (provider
      // root layout mein hai), javascript: href aur kabhi-na-band duration bhi.
      const kind:ToastKind=(['success','error','info','warning'] as string[]).includes(raw?.kind)?raw.kind:'info';
      const message=raw?.message;const opts=raw?.opts;
      if((typeof message!=='string'&&typeof message!=='number')||!String(message).trim())return;
      const rawAction=opts?.action;
      const safeHref=typeof rawAction?.href==='string'&&(/^\/(?!\/)/.test(rawAction.href.trim())||/^https:\/\//i.test(rawAction.href.trim()))?rawAction.href.trim():undefined;
      const action=rawAction&&typeof rawAction==='object'&&(safeHref||typeof rawAction.onClick==='function')
       ?{label:(typeof rawAction.label==='string'&&rawAction.label.trim())?rawAction.label.trim().slice(0,60):'Dekhein',
         href:safeHref,onClick:typeof rawAction.onClick==='function'?rawAction.onClick:undefined}:undefined;
      const duration=Number.isFinite(opts?.duration)&&Number(opts?.duration)>0?Math.min(15000,Number(opts?.duration)):(kind==='error'?5200:3400); // dec29-next72: NaN/negative duration wala toast kabhi band nahi hota tha
      // Same words, different kind stacked "✓ Saved." over "✕ Saved."
      // (dec30-next81): one banner per message, newest kind wins.
      const dup=itemsRef.current.find(t=>t.message===String(message)&&!t.leaving);
      if(dup){ // refresh timer + restart progress bar instead of stacking a copy
        const held=(pauses.current.get(dup.id)?.size??0)>0;
        setAll(itemsRef.current.map(t=>t.id===dup.id?{...t,kind,duration,action,paused:held,tick:t.tick+1}:t));
        if(held){ // still hovered/focused: reset the frozen remainder, stay paused
          const rec=timers.current.get(dup.id);
          if(rec){clearTimeout(rec.tm);timers.current.set(dup.id,{...rec,remaining:duration});}
        }else arm(dup.id,duration);
        return;
      }
      const item:ToastItem={id:++seq,kind,message:String(message).slice(0,400),duration,action,tick:0};
      returnFocus.current.set(item.id,document.activeElement);
      // dec29-next72: Undo wala toast bharne par khamoshi se gir jata tha —
      // pehle baghair-action wala purana toast hatayein.
      let kept=[...itemsRef.current];
      while(kept.length>=4){const idx=kept.findIndex(x=>!x.action||x.leaving);
       const drop=kept[idx>=0?idx:0];clearTimer(drop.id);pauses.current.delete(drop.id);
       kept=kept.filter(x=>x.id!==drop.id);}
      const next=[...kept,item]; // max 4 stacked
      setAll(next);
      arm(item.id,duration);
      if(document.hidden)pause(item.id,'hidden'); // born in a background tab: wait for the user
    };
    window.addEventListener(EVENT,on);
    return ()=>{window.removeEventListener(EVENT,on);timers.current.forEach(r=>clearTimeout(r.tm));timers.current.clear();pauses.current.clear();};
  },[arm,clearTimer,pause,setAll]);
  /* Freeze every countdown while the tab is hidden (timers keep running
     in background tabs, so toasts used to expire unseen); resume with
     the frozen remainder on return. 'hidden' is just another pause
     source, so a toast also hovered/focused stays paused until that
     clears too. */
  useEffect(()=>{
    const onVis=()=>{
      itemsRef.current.forEach(t=>{if(!t.leaving)(document.hidden?pause:resume)(t.id,'hidden');});
    };
    document.addEventListener('visibilitychange',onVis);
    return ()=>document.removeEventListener('visibilitychange',onVis);
  },[pause,resume]);
  /* Container (the aria-live region) is always rendered, even empty:
     a live region inserted into the DOM in the same commit as its first
     toast is missed by some screen readers. Empty it is height-0 and
     pointer-events:none, so nothing shows or blocks clicks. */
  return <div aria-live="polite" aria-atomic="false" style={{position:'fixed',left:'50%',transform:'translateX(-50%)',bottom:'calc(84px + env(safe-area-inset-bottom, 0px))',zIndex:9999,display:'flex',flexDirection:'column',alignItems:'center',gap:10,width:'min(92vw,440px)',pointerEvents:'none'}}>
    {/* Own entry keyframes with fill "backwards" only: the shared
        .sv-toast rule in animations.css uses fill "both", whose retained
        final keyframe overrides the inline leaving opacity/transform,
        so toasts vanished abruptly instead of fading out. */}
    <style>{`@keyframes sv-toast-bar{from{transform:scaleX(1)}to{transform:scaleX(0)}}
@keyframes sv-toast-enter{from{opacity:0;transform:translateY(14px) scale(.97)}to{opacity:1;transform:none}}
.sv-toast-enter{animation:sv-toast-enter 320ms cubic-bezier(.34,1.4,.64,1) backwards}
@media (prefers-reduced-motion:reduce){.sv-toast-enter{animation:none}.sv-toast-bar{animation:none!important}}`}</style>
    {items.map(t=><div key={t.id} data-toast-id={t.id} role={t.kind==='error'?'alert':'status'} className="sv-toast-enter"
      onMouseEnter={()=>pause(t.id,'hover')}
      onMouseLeave={()=>resume(t.id,'hover')}
      onFocus={()=>pause(t.id,'focus')}
      onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))resume(t.id,'focus');}}
      onKeyDown={e=>{if(e.key==='Escape')dismiss(t.id);}}
      style={{pointerEvents:'auto',position:'relative',overflow:'hidden',width:'100%',display:'flex',flexWrap:'wrap',alignItems:'center',gap:11,padding:'13px 15px',borderRadius:16,color:'#1c2a1e',background:'linear-gradient(150deg,#ffffff,#f7fcec)',border:'1px solid rgba(255,255,255,.75)',boxShadow:'0 18px 45px rgba(63,98,18,.18),inset 0 1px 0 rgba(255,255,255,.9)',backdropFilter:'blur(16px) saturate(1.4)',WebkitBackdropFilter:'blur(16px) saturate(1.4)',fontSize:14,fontWeight:600,lineHeight:1.35,opacity:t.leaving?0:1,transition:'opacity .2s ease,transform .2s ease',transform:t.leaving?'translateY(8px) scale(.98)':'none'}}>
      <span aria-hidden style={{flex:'0 0 auto',width:24,height:24,borderRadius:'50%',display:'grid',placeItems:'center',fontSize:13,fontWeight:800,color:ICON_FG[t.kind],background:ICON_BG[t.kind],boxShadow:'inset 0 1px 0 rgba(255,255,255,.65),0 2px 6px rgba(28,42,30,.18)'}}>{ICON[t.kind]}</span>
      <span style={{flex:'1 1 170px',minWidth:0,overflowWrap:'anywhere'}}>{t.message}</span>
      {t.action&&(t.action.href
        ?<a href={t.action.href} onClick={()=>dismiss(t.id)} style={{flex:'0 0 auto',display:'inline-flex',alignItems:'center',minHeight:44,padding:'0 6px',color:'#4d7c0f',fontWeight:800,textDecoration:'none'}}>{t.action.label}</a>
        :<button type="button" onClick={()=>{if(firedRef.current.has(t.id))return;firedRef.current.add(t.id);t.action?.onClick?.();dismiss(t.id);}} style={{flex:'0 0 auto',display:'inline-flex',alignItems:'center',minHeight:44,background:'none',border:0,color:'#4d7c0f',fontWeight:800,cursor:'pointer',font:'inherit',padding:'0 6px'}}>{t.action.label}</button>)}
      <button type="button" aria-label="Khabar band karein" onClick={()=>dismiss(t.id)} style={{flex:'0 0 auto',background:'none',border:0,color:'rgba(28,42,30,.55)',cursor:'pointer',fontSize:16,lineHeight:1,padding:4,borderRadius:8,minWidth:44,minHeight:44}}>✕</button>
      {t.duration>0&&<span key={t.tick} aria-hidden className="sv-toast-bar" style={{position:'absolute',left:0,bottom:0,height:3,width:'100%',transformOrigin:'left',background:ACCENT[t.kind],animation:`sv-toast-bar ${t.duration}ms linear forwards`,animationPlayState:t.paused?'paused':'running'}}/>}
    </div>)}
  </div>;
}
