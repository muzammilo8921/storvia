'use client';
import React,{useEffect,useId,useMemo,useRef,useState} from 'react';
// @types/react-dom not installed; typed require (same as modal-drawer)
const {createPortal}=require('react-dom') as {createPortal:(c:React.ReactNode,t:Element)=>React.ReactPortal};

type Opt={value:string;label:string;short?:string;flag?:string;search?:string;disabled?:boolean};
type Props={
 value?:string|number;defaultValue?:string|number;name?:string;id?:string;
 className?:string;style?:React.CSSProperties;disabled?:boolean;required?:boolean;
 'aria-label'?:string;'aria-labelledby'?:string;title?:string;children?:React.ReactNode;
 searchable?:boolean;searchPlaceholder?:string;menuWidth?:number;
 onChange?:(e:any)=>void;onBlur?:(e:any)=>void;onFocus?:(e:any)=>void;
};
function textOf(node:React.ReactNode):string{
 if(node==null||typeof node==='boolean')return '';
 if(typeof node==='string'||typeof node==='number')return String(node);
 if(Array.isArray(node))return node.map(textOf).join('');
 if(React.isValidElement(node))return textOf((node.props as any).children);
 return '';
}
function optionsOf(children:React.ReactNode):Opt[]{
 const out:Opt[]=[];
 React.Children.forEach(children,(child)=>{
  if(!React.isValidElement(child))return;
  const p:any=child.props;
  if(child.type==='option'||p?.value!==undefined&&p?.children!==undefined&&child.type!=='optgroup'){
   const label=textOf(p.children).trim();
   out.push({value:String(p.value??label),label:label||String(p.value??''),short:p['data-short']?String(p['data-short']):undefined,flag:p['data-flag']?String(p['data-flag']).toLowerCase():undefined,search:p['data-search']?String(p['data-search']).toLowerCase():undefined,disabled:!!p.disabled});
  }else if(p?.children){out.push(...optionsOf(p.children));}
 });
 return out;
}
// Professional custom dropdown replacing every native <select> (no default
// blue OS menu). Drop-in: same value/defaultValue/name/onChange(e.target.value)
// contract, hidden input keeps GET/POST forms working, fixed-position menu so
// it is never clipped by table/card overflow, full keyboard support.
// Menu is PORTALLED to document.body: glass ancestors use backdrop-filter/
// transform, which make position:fixed relative to that ancestor and made
// menus open far from their trigger (user bug 22 Dec 2026).
const Flag=({code}:{code?:string})=>code
 ?<img key={code} src={`https://flagcdn.com/w40/${code}.png`} alt="" width={20} height={15} loading="lazy"
   onError={e=>{e.currentTarget.style.display='none'}}
   style={{borderRadius:3,flex:'none',objectFit:'cover',boxShadow:'0 0 0 1px rgba(0,0,0,.08)'}}/>:null;
export default function CustomSelect(props:Props){
 const options=useMemo(()=>optionsOf(props.children),[props.children]);
 const controlled=props.value!==undefined;
 const [inner,setInner]=useState<string>(String(props.defaultValue??options[0]?.value??''));
 const value=controlled?String(props.value):inner;
 useEffect(()=>{if(!controlled&&props.defaultValue!==undefined)setInner(String(props.defaultValue));},[props.defaultValue]); // eslint-disable-line
 const [open,setOpen]=useState(false);
 const [query,setQuery]=useState('');
 const searchable=props.searchable??options.length>12;
 const shown=useMemo(()=>{
  const q=query.trim().toLowerCase();if(!q)return options;
  return options.filter(o=>o.label.toLowerCase().includes(q)||o.value.toLowerCase().includes(q)||(o.search||'').includes(q));
 },[options,query]);
 const [hi,setHi]=useState(0);
 const [pos,setPos]=useState<{left:number;top?:number;bottom?:number;width:number;maxHeight:number}|null>(null);
 const btnRef=useRef<HTMLButtonElement>(null);
 const menuRef=useRef<HTMLDivElement>(null);
 const uid=useId().replace(/[:]/g,'');
 /* An unmatched saved value (category since removed) displayed the
    FIRST option while the hidden input submitted the unmatched one —
    the seller read a choice they never made. Show the truth. */
 const selected=options.find(o=>o.value===value);
 const place=()=>{
  const r=btnRef.current?.getBoundingClientRect();if(!r)return;
  // Measure against the VISUAL viewport: on mobile the on-screen keyboard
  // (search focus) shrinks/offsets it while fixed positioning and
  // getBoundingClientRect stay in layout-viewport coordinates.
  const vv=window.visualViewport;
  const vTop=vv?vv.offsetTop:0,vLeft=vv?vv.offsetLeft:0;
  const vW=vv?vv.width:window.innerWidth,vH=vv?vv.height:window.innerHeight;
  const width=Math.min(vW-16,Math.max(r.width,props.menuWidth||(searchable?260:180)));
  const left=Math.max(vLeft+8,Math.min(r.left,vLeft+vW-width-8));
  const below=vTop+vH-r.bottom-12,above=r.top-vTop-12;
  // Anchored to the trigger, below it whenever there is usable room
  // (openMenu first scrolls the page to make room). Only when the trigger
  // sits at the very bottom with far more room above does the menu open
  // above it — still touching the trigger, never half off-screen.
  if(below<220&&above>below+40)setPos({left,bottom:window.innerHeight-r.top+6,width,maxHeight:Math.min(320,above)});
  else setPos({left,top:r.bottom+6,width,maxHeight:Math.min(320,Math.max(72,below))});
 };
 const openMenu=()=>{
  if(props.disabled)return;
  // Make room below the trigger before opening (instant scroll, trigger
  // kept clear of the top edge) so the menu opens under it at full height
  // on mobile and desktop instead of squeezed against the screen bottom.
  const r=btnRef.current?.getBoundingClientRect();
  if(r){const vv=window.visualViewport;const vBottom=(vv?vv.offsetTop+vv.height:window.innerHeight);
   const need=286-(vBottom-r.bottom);
   if(need>0)window.scrollBy({top:Math.min(need,Math.max(0,r.top-84)),behavior:'instant' as ScrollBehavior});}
  place();setQuery('');
  const sel=options.findIndex(o=>o.value===value&&!o.disabled);
  setHi(sel>=0?sel:Math.max(0,options.findIndex(o=>!o.disabled)));setOpen(true);
 };
 const choose=(o:Opt)=>{
  if(o.disabled||props.disabled)return;
  if(!controlled)setInner(o.value);
  setOpen(false);btnRef.current?.focus();
  if(o.value!==value)props.onChange?.({target:{value:o.value,name:props.name},currentTarget:{value:o.value,name:props.name}});
 };
 /* Parent disabling the field mid-menu (saving) left the open menu
    fully choosable — the value changed under the save. */
 useEffect(()=>{if(props.disabled&&open)setOpen(false);},[props.disabled,open]);
 useEffect(()=>{if(hi>=shown.length)setHi(Math.max(0,shown.length-1));},[shown.length,hi]);
 useEffect(()=>{
  if(!open)return;
  const onDoc=(e:MouseEvent)=>{if(!btnRef.current?.contains(e.target as Node)&&!menuRef.current?.contains(e.target as Node))setOpen(false);};
  const onScroll=(e:Event)=>{if(menuRef.current?.contains(e.target as Node))return;place();};
  document.addEventListener('mousedown',onDoc);
  window.addEventListener('resize',onScroll);window.addEventListener('scroll',onScroll,true);
  const vv=window.visualViewport;
  vv?.addEventListener('resize',onScroll);vv?.addEventListener('scroll',onScroll);
  return ()=>{document.removeEventListener('mousedown',onDoc);window.removeEventListener('resize',onScroll);window.removeEventListener('scroll',onScroll,true);
   vv?.removeEventListener('resize',onScroll);vv?.removeEventListener('scroll',onScroll);};
 },[open]);
 useEffect(()=>{const m=menuRef.current;const el=m?.querySelector(`[data-i="${hi}"]`) as HTMLElement|null;if(m&&el){
  const head=(m.querySelector('.sv-select-search') as HTMLElement|null)?.offsetHeight||0;
  const top=el.offsetTop,bottom=top+el.offsetHeight;
  if(top-head<m.scrollTop)m.scrollTop=Math.max(0,top-head-6);else if(bottom>m.scrollTop+m.clientHeight)m.scrollTop=bottom-m.clientHeight+6;}},[hi,open]);
 const onKey=(e:React.KeyboardEvent)=>{
  if(props.disabled)return;
  if(!open&&(e.key==='ArrowDown'||e.key==='ArrowUp'||e.key==='Enter'||e.key===' ')){e.preventDefault();openMenu();return;}
  if(!open)return;
  if(e.key==='Escape'){e.preventDefault();setOpen(false);btnRef.current?.focus();}
  else if(e.key==='ArrowDown'){e.preventDefault();setHi(h=>{let n=h;do{n=Math.min(shown.length-1,n+1)}while(shown[n]?.disabled&&n<shown.length-1);return n;});}
  else if(e.key==='ArrowUp'){e.preventDefault();setHi(h=>{let n=h;do{n=Math.max(0,n-1)}while(shown[n]?.disabled&&n>0);return n;});}
  else if(e.key==='Home'){e.preventDefault();const i=shown.findIndex(o=>!o.disabled);if(i>=0)setHi(i);}
  else if(e.key==='End'){e.preventDefault();for(let i=shown.length-1;i>=0;i--)if(!shown[i].disabled){setHi(i);break;}}
  else if(e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey){ // typeahead
   const q=e.key.toLowerCase();const order=[...shown.keys()].map(i=>(hi+1+i)%shown.length);
   const hit=order.find(i=>!shown[i].disabled&&shown[i].label.toLowerCase().startsWith(q));
   if(hit!==undefined)setHi(hit);}
  else if(e.key==='Enter'||(e.key===' '&&!searchable)){e.preventDefault();if(shown[hi])choose(shown[hi]);}
  else if(e.key==='Tab'){setOpen(false);}
 };
 return <span className="sv-select-wrap" style={props.style}>
  {props.name&&<input type="hidden" name={props.name} value={value}/>}
  {/* dec28-next25: caller minHeight/fontSize must reach the button —
      style went to the wrapper span, so shopper selects stayed 44px. */}
  <button type="button" ref={btnRef} id={props.id} title={props.title}
   style={{minHeight:props.style?.minHeight,height:props.style?.height,fontSize:props.style?.fontSize}}
   className={`sv-select-btn ${props.className||''}`} disabled={props.disabled}
   aria-haspopup="listbox" aria-expanded={open} aria-controls={`sv-menu-${uid}`}
   aria-label={props['aria-label']?`${props['aria-label']}: ${selected?.label??''}`:undefined}
   aria-labelledby={props['aria-labelledby']} aria-required={props.required||undefined}
   aria-activedescendant={open&&!searchable&&shown[hi]?`sv-opt-${uid}-${hi}`:undefined}
   onClick={()=>open?setOpen(false):openMenu()} onKeyDown={onKey}
   onBlur={props.onBlur} onFocus={props.onFocus}>
   <Flag code={selected?.flag}/><span className="sv-select-label">{selected?(selected.short??selected.label):value?value:'Choose…'}</span>
   <svg className={`sv-select-chev${open?' open':''}`} width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/></svg>
  </button>
  {open&&pos&&createPortal(<div ref={menuRef} id={`sv-menu-${uid}`} role="listbox"
   aria-label={props['aria-label']||props.title||'Options'} className="sv-select-menu"
   style={{left:pos.left,top:pos.top,bottom:pos.bottom,width:pos.width,maxHeight:pos.maxHeight}}>
   {searchable&&<div className="sv-select-search"><input autoFocus={typeof window!=='undefined'&&!!window.matchMedia?.('(pointer:fine)').matches} value={query}
     role="combobox" aria-expanded={true} aria-controls={`sv-menu-${uid}`}
     aria-activedescendant={shown[hi]?`sv-opt-${uid}-${hi}`:undefined} aria-autocomplete="list"
     placeholder={props.searchPlaceholder||'Search…'} aria-label={props.searchPlaceholder||'Search options'}
     onChange={e=>{const v=e.target.value;setQuery(v);
      /* hi=0 could be a disabled row: Enter then did nothing. Land on
         the first choosable match. */
      const q=v.trim().toLowerCase();
      const list=!q?options:options.filter(o=>o.label.toLowerCase().includes(q)||o.value.toLowerCase().includes(q)||(o.search||'').includes(q));
      setHi(Math.max(0,list.findIndex(o=>!o.disabled)));}}
     onKeyDown={e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'||e.key==='Enter'||e.key==='Escape')onKey(e);}}/></div>}
   {shown.map((o,i)=><button type="button" key={`${o.value}-${i}`} id={`sv-opt-${uid}-${i}`} data-i={i} role="option"
     tabIndex={-1} aria-selected={o.value===value} disabled={o.disabled}
     className={`sv-select-opt${o.value===value?' selected':''}${i===hi?' hi':''}`}
     onMouseEnter={()=>setHi(i)} onClick={()=>choose(o)}>
     <span style={{display:'flex',alignItems:'center',gap:9,minWidth:0}}><Flag code={o.flag}/><span>{o.label}</span></span>{o.value===value&&<svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 13 4 4L19 7" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"/></svg>}
    </button>)}
   {shown.length===0&&<div className="sv-select-empty">No match</div>}
  </div>,document.body)}
 </span>;
}
