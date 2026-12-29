'use client';
/**
 * Storvia modal + drawer system (Agent 98).
 *
 * One accessible overlay primitive behind three surfaces:
 *   <Modal>   centred dialog (bottom-sheet on phones)
 *   <Drawer>  left / right / bottom slide-in panel (cart, filters, nav, detail)
 *   <ModalProvider> + useConfirm() / useAlert() / usePrompt()
 *             promise-based replacements for window.confirm/alert/prompt
 *
 * Guarantees: portal to <body>, focus trap + restore, Escape closes only the
 * topmost overlay, backdrop click (opt-out), body scroll-lock (ref-counted so
 * stacked overlays work), aria-modal + labelledby/describedby, exit animation,
 * prefers-reduced-motion respected in CSS. No dependencies.
 *
 * Usage:
 *   const [open,setOpen]=useState(false);
 *   <Modal open={open} onClose={()=>setOpen(false)} title="Edit product">…</Modal>
 *   <Drawer open={cart} onClose={…} side="right" title="Your cart">…</Drawer>
 *   // once, in app/layout.tsx: <ModalProvider>{children}</ModalProvider>
 *   const confirm=useConfirm();
 *   if(await confirm({title:'Delete?',danger:true})) doDelete();
 */
import React,{createContext,useCallback,useContext,useEffect,useId,useRef,useState} from 'react';
// @types/react-dom is not installed; a typed require keeps `next build`
// type-checking green without adding a dependency. Swap for a normal
// `import {createPortal} from 'react-dom'` if the types package is added.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {createPortal}=require('react-dom') as {createPortal:(c:React.ReactNode,t:Element)=>React.ReactPortal};
import styles from './modal-drawer.module.css';

/* ---- stacking / scroll-lock bookkeeping (module-level, client only) ---- */
let zCounter=200;               // above header(50), pill nav(90), sticky-buy(40)
const stack:number[]=[];        // ids of open overlays, top = last
let lockCount=0, prevOverflow='', prevPad='';
function lockScroll(){if(++lockCount===1){const b=document.body;prevOverflow=b.style.overflow;prevPad=b.style.paddingRight;
  const gap=window.innerWidth-document.documentElement.clientWidth;
  if(gap>0)b.style.paddingRight=`${gap+(parseFloat(prevPad)||0)}px`; b.style.overflow='hidden';}}
function unlockScroll(){if(--lockCount<=0){lockCount=0;document.body.style.overflow=prevOverflow;document.body.style.paddingRight=prevPad;}}

const FOCUSABLE='a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export type OverlayProps={
  open:boolean; onClose:()=>void; title?:React.ReactNode; description?:React.ReactNode;
  children?:React.ReactNode; footer?:React.ReactNode;
  /** backdrop click + Escape. Set false for forced choices (e.g. plan gate). */
  dismissible?:boolean; hideClose?:boolean; ariaLabel?:string; alert?:boolean;
};

function Overlay({open,onClose,title,description,children,footer,dismissible=true,hideClose,ariaLabel,alert,kind,size,side,width}:
  OverlayProps&{kind:'modal'|'drawer';size?:string;side?:string;width?:number|string}){
  const [mounted,setMounted]=useState(false);
  const [closing,setClosing]=useState(false);
  const [z,setZ]=useState(0);
  const closeTimer=useRef(0);
  const panelRef=useRef<HTMLDivElement>(null);
  const restoreRef=useRef<Element|null>(null);
  const uid=useId().replace(/:/g,'');
  const titleId=`sv-t-${uid}`, descId=`sv-d-${uid}`;

  const requestClose=useCallback(()=>{
    if(closing)return;
    setClosing(true);
    window.clearTimeout(closeTimer.current);
    closeTimer.current=window.setTimeout(()=>{setClosing(false);onClose();},180); // matches CSS exit
  },[closing,onClose]);

  useEffect(()=>{ // mount / unmount lifecycle
    if(!open)return;
    setMounted(true); setClosing(false);
    window.clearTimeout(closeTimer.current);
    restoreRef.current=document.activeElement;
    const myZ=++zCounter; setZ(myZ);
    stack.push(myZ); lockScroll();
    const t=window.setTimeout(()=>{ // [data-autofocus] wins (confirm/cancel), else first field, else panel.
      // (Previously FOCUSABLE matched the × close button first, stealing focus
      // from the dialog's intended default action.)
      const p=panelRef.current; if(!p)return;
      const first=p.querySelector<HTMLElement>('[data-autofocus]')
        ||p.querySelector<HTMLElement>('input,textarea,select')
        ||[...p.querySelectorAll<HTMLElement>(FOCUSABLE)].find(el=>!el.classList.contains(styles.close));
      (first||p).focus();
    },30);
    return ()=>{window.clearTimeout(t);window.clearTimeout(closeTimer.current);setMounted(false);
      const i=stack.indexOf(myZ);if(i>-1)stack.splice(i,1);unlockScroll();
      const r=restoreRef.current as HTMLElement|null; if(r&&document.contains(r))r.focus?.();};
  },[open]);

  useEffect(()=>{ // Escape (topmost only) + Tab trap
    if(!open)return;
    const onKey=(e:KeyboardEvent)=>{
      if(stack[stack.length-1]!==z)return;
      if(e.key==='Escape'&&dismissible){e.preventDefault();requestClose();}
      if(e.key==='Tab'&&panelRef.current){
        const els=[...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(el=>el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden');
        if(!els.length){e.preventDefault();return;}
        const first=els[0],last=els[els.length-1];
        if(!panelRef.current.contains(document.activeElement)){ // focus escaped (e.g. backdrop click): pull it back in
          e.preventDefault();(e.shiftKey?last:first).focus();}
        else if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
        else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
      }
    };
    document.addEventListener('keydown',onKey,true);
    return ()=>document.removeEventListener('keydown',onKey,true);
  },[open,z,dismissible,requestClose]);

  if(!open||!mounted||typeof document==='undefined')return null;
  const isDrawer=kind==='drawer';
  const panelCls=isDrawer
    ?`${styles.panel} ${styles.drawer} ${side==='left'?styles.left:side==='bottom'?styles.bottom:styles.right}`
    :`${styles.panel} ${styles.modal} ${styles[size||'md']||styles.md}`;
  return createPortal(
    <div className={`${styles.backdrop} ${isDrawer?styles.drawerWrap:styles.modalWrap}`}
      data-closing={closing} style={{zIndex:z}} role="presentation"
      onMouseDown={e=>{if(e.target===e.currentTarget&&dismissible)requestClose();}}>
      <div ref={panelRef} className={panelCls} data-closing={closing} tabIndex={-1}
        role={alert?'alertdialog':'dialog'} aria-modal="true"
        aria-label={ariaLabel||(typeof title==='string'?title:undefined)}
        aria-labelledby={title?titleId:undefined} aria-describedby={description?descId:undefined}
        style={isDrawer&&width?{width}:undefined}>
        {isDrawer&&side==='bottom'&&<div className={styles.grab} aria-hidden="true"/>}
        {(title||!hideClose)&&(
          <div className={styles.head}>
            <div style={{flex:1,minWidth:0}}>
              {title&&<h2 id={titleId} className={styles.title}>{title}</h2>}
              {description&&<p id={descId} className={styles.desc}>{description}</p>}
            </div>
            {!hideClose&&dismissible&&(
              <button type="button" className={styles.close} aria-label="Close" onClick={requestClose}>×</button>)}
          </div>)}
        <div className={styles.body}>{children}</div>
        {footer&&<div className={styles.foot}>{footer}</div>}
      </div>
    </div>,document.body);
}

export function Modal(props:OverlayProps&{size?:'sm'|'md'|'lg'|'xl'|'full'}){
  return <Overlay {...props} kind="modal"/>;
}
export function Drawer(props:OverlayProps&{side?:'left'|'right'|'bottom';width?:number|string}){
  return <Overlay {...props} kind="drawer" side={props.side||'right'}/>;
}

/** Declarative confirm dialog (no provider needed). */
export function ConfirmDialog({open,onCancel,onConfirm,title,description,confirmLabel='Confirm',
  cancelLabel='Cancel',danger,busy}:{open:boolean;onCancel:()=>void;onConfirm:()=>void;
  title:React.ReactNode;description?:React.ReactNode;confirmLabel?:string;cancelLabel?:string;
  danger?:boolean;busy?:boolean}){
  return (
    <Modal alert open={open} onClose={onCancel} title={title} description={description} size="sm"
      dismissible={!busy /* no Escape/backdrop/× cancel while the action runs */}
      footer={<>
        <button type="button" className={`${styles.btn} ${styles.ghost}`} onClick={onCancel} disabled={busy}
          {...(danger?{'data-autofocus':true}:{})}>{cancelLabel}</button>
        <button type="button" className={`${styles.btn} ${danger?styles.danger:''}`} onClick={onConfirm} disabled={busy}
          {...(!danger?{'data-autofocus':true}:{})}>
          {busy?'Working…':confirmLabel}</button>
      </>}/>
  );
}

/* ---- imperative API: await confirm(...) / alert(...) / prompt(...) ---- */
export type ConfirmOpts={title:string;description?:string;confirmLabel?:string;cancelLabel?:string;danger?:boolean};
export type PromptOpts=ConfirmOpts&{placeholder?:string;defaultValue?:string;inputType?:string};
type Job=
  |{kind:'confirm';opts:ConfirmOpts;resolve:(v:boolean)=>void;key:string;at:number;promise:Promise<boolean>}
  |{kind:'alert';opts:ConfirmOpts;resolve:(v:void)=>void;key:string;at:number;promise:Promise<void>}
  |{kind:'prompt';opts:PromptOpts;resolve:(v:string|null)=>void;key:string;at:number;promise:Promise<string|null>};
type Api={confirm:(o:ConfirmOpts|string)=>Promise<boolean>;
          alert:(o:ConfirmOpts|string)=>Promise<void>;
          prompt:(o:PromptOpts|string)=>Promise<string|null>};
const Ctx=createContext<Api|null>(null);
const norm=(o:ConfirmOpts|string):ConfirmOpts=>typeof o==='string'?{title:o}:o;

export function ModalProvider({children}:{children:React.ReactNode}){
  const [jobs,setJobs]=useState<Job[]>([]);
  const [value,setValue]=useState('');
  const [valueJob,setValueJob]=useState<Job|null>(null); // which prompt `value` belongs to
  const jobsRef=useRef<Job[]>([]);
  const settledRef=useRef(new Set<Job>());
  const push=useCallback((job:Job)=>{jobsRef.current=[...jobsRef.current,job];setJobs(jobsRef.current);},[]);
  // Same-tick double-tap on a button with no lock of its own queued the
  // identical dialog twice; confirming both ran the action twice. An
  // identical call within 350ms joins the pending one instead. (Later
  // identical dialogs — e.g. deleting a second row — still queue.)
  const enqueue=<T,>(kind:Job['kind'],opts:ConfirmOpts|PromptOpts):Promise<T>=>{
    const key=kind+JSON.stringify(opts);const now=Date.now();
    const dup=jobsRef.current.find(j=>j.key===key&&now-j.at<350);
    if(dup)return dup.promise as Promise<T>;
    let resolve!: (v:T)=>void;
    const promise=new Promise<T>(r=>{resolve=r;});
    push({kind,opts,resolve,key,at:now,promise} as unknown as Job);
    return promise;
  };
  const api=useRef<Api>({
    confirm:o=>enqueue<boolean>('confirm',norm(o)),
    alert:o=>enqueue<void>('alert',norm(o)),
    prompt:o=>enqueue<string|null>('prompt',norm(o) as PromptOpts),
  }).current;
  const job=jobs[0]; // one at a time; later calls queue behind it
  // A queued prompt must not overwrite the showing prompt's text/default:
  // until the user types in THIS prompt, display its own defaultValue.
  const shownValue=job&&job.kind==='prompt'?(valueJob===job?value:job.opts.defaultValue||''):value;
  const typeValue=(v:string)=>{setValue(v);setValueJob(job||null);};
  const settle=(v:boolean|string|null|void)=>{
    // Double-tap on Confirm/Cancel fired settle twice with the same
    // closure: slice(1) twice silently ate the NEXT queued dialog and
    // its promise never resolved. Settle each job once, remove by identity.
    if(!job||settledRef.current.has(job))return;
    settledRef.current.add(job);
    (job.resolve as (x:typeof v)=>void)(v);
    jobsRef.current=jobsRef.current.filter(j=>j!==job);
    setJobs(jobsRef.current);
  };
  return (
    <Ctx.Provider value={api}>{children}
      {job&&(
        <Modal alert={job.kind!=='prompt'} open onClose={()=>settle(job.kind==='confirm'?false:job.kind==='prompt'?null:undefined)}
          title={job.opts.title} description={job.opts.description} size="sm"
          footer={<>
            {job.kind!=='alert'&&(
              <button type="button" className={`${styles.btn} ${styles.ghost}`}
                {...(job.opts.danger&&job.kind==='confirm'?{'data-autofocus':true}:{})}
                onClick={()=>settle(job.kind==='confirm'?false:null)}>{job.opts.cancelLabel||'Cancel'}</button>)}
            <button type="button"
              {...(job.kind!=='prompt'&&!job.opts.danger?{'data-autofocus':true}:{})}
              className={`${styles.btn} ${job.opts.danger?styles.danger:''}`}
              onClick={()=>settle(job.kind==='confirm'?true:job.kind==='prompt'?shownValue:undefined)}>
              {job.opts.confirmLabel||(job.kind==='alert'?'OK':'Confirm')}</button>
          </>}>
          {job.kind==='prompt'&&(
            <input className={styles.input} data-autofocus value={shownValue}
              type={job.opts.inputType||'text'} placeholder={job.opts.placeholder}
              aria-label={job.opts.title}
              onChange={e=>typeValue(e.target.value)}
              onKeyDown={e=>{if(e.key==='Enter')settle(shownValue);}}/>)}
        </Modal>)}
    </Ctx.Provider>
  );
}

function useApi():Api{
  const api=useContext(Ctx);
  if(api)return api;
  // Safe fallback if provider not mounted yet: native dialogs, same signatures,
  // so call sites can migrate before layout.tsx is wired and never crash.
  return {
    confirm:async o=>window.confirm(norm(o).title),
    alert:async o=>{window.alert(norm(o).title);},
    prompt:async o=>window.prompt(norm(o).title,(o as PromptOpts).defaultValue||''),
  };
}
export const useConfirm=()=>useApi().confirm;
export const useAlert=()=>useApi().alert;
export const usePrompt=()=>useApi().prompt;
export const useModal=useApi;
