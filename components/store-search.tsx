'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
const money=(n:number,currency:string)=>/^(rs|pkr)$/i.test(String(currency||'').trim())?`Rs ${Math.round(Number(n||0)).toLocaleString()}`:`${currency} ${Number(n||0).toLocaleString(undefined,{maximumFractionDigits:2})}`;
import styles from './store-search.module.css';
import {romanQuery} from './roman-search';
/** Highlight each typed term inside a result title (case-insensitive).
 * Multi-word queries ("red shirt") rarely appear verbatim in a title, so
 * highlighting only the whole phrase left most results unmarked. Terms
 * under 2 chars are skipped so a stray "t" doesn't mark every letter. */
function Hl({text,q}:{text:string;q:string}){
 const terms=[...new Set(q.trim().toLowerCase().split(/\s+/).filter(t=>t.length>=2))]
  .sort((a,b)=>b.length-a.length);
 if(!terms.length)return <>{text}</>;
 const lower=text.toLowerCase();const parts:React.ReactNode[]=[];let i=0;
 while(i<text.length){
  let hit=-1,hitLen=0;
  for(const t of terms){const j=lower.indexOf(t,i);
   if(j>=0&&(hit<0||j<hit||(j===hit&&t.length>hitLen))){hit=j;hitLen=t.length}}
  if(hit<0){parts.push(text.slice(i));break}
  if(hit>i)parts.push(text.slice(i,hit));
  parts.push(<mark key={hit} className={styles.mark}>{text.slice(hit,hit+hitLen)}</mark>);
  i=hit+hitLen}
 return <>{parts}</>}
/** Header predictive search (complete100/085): debounced suggestions from
 * /api/s/<slug>/search, keyboard navigation, recent searches (localStorage,
 * per store), Enter/submit goes to the full /search results page. */
export function StoreSearch({slug,currency='Rs',accent,fg}:{slug:string;currency?:string;accent?:string;fg?:string}){
 const router=useRouter();const [open,setOpen]=useState(false);const [q,setQ]=useState('');
 const [data,setData]=useState<any>(null);const [hi,setHi]=useState(-1);const [recent,setRecent]=useState<string[]>([]);
 const [err,setErr]=useState(false);
 const box=useRef<HTMLDivElement>(null);const toggleRef=useRef<HTMLButtonElement>(null);const key=`sv-recent-search-${slug}`;
 useEffect(()=>{try{const v=JSON.parse(localStorage.getItem(key)||'[]');
  setRecent(Array.isArray(v)?v.filter((r:any)=>typeof r==='string').slice(0,6):[])}catch{}},[key]);
 useEffect(()=>{const fn=(e:MouseEvent)=>{if(box.current&&!box.current.contains(e.target as Node))setOpen(false)};
  document.addEventListener('mousedown',fn);return ()=>document.removeEventListener('mousedown',fn)},[]);
 useEffect(()=>{if(!open||q.trim().length<2){setData(null);return}
  const c=new AbortController();const t=setTimeout(()=>{
   fetch(`/api/s/${slug}/search?q=${encodeURIComponent(romanQuery(q.trim()))}`,{signal:c.signal})
    .then(r=>{if(!r.ok)throw new Error(String(r.status));return r.json()})
    .then(d=>{setData(d);setHi(-1);setErr(false)})
    .catch(()=>{if(!c.signal.aborted)setErr(true)})},220);
  return ()=>{clearTimeout(t);c.abort()}},[q,open,slug]);
 const remember=(term:string)=>{const next=[term,...recent.filter(r=>r.toLowerCase()!==term.toLowerCase())].slice(0,6);
  setRecent(next);try{localStorage.setItem(key,JSON.stringify(next))}catch{}};
 const removeRecent=(term:string)=>{const next=recent.filter(r=>r!==term);setRecent(next);
  try{if(next.length)localStorage.setItem(key,JSON.stringify(next));else localStorage.removeItem(key)}catch{}};
 const go=(term:string)=>{const t=term.trim();if(!t)return;remember(t);setOpen(false);
  router.push(`/s/${slug}/search?q=${encodeURIComponent(t)}`)};
 const items:any[]=data?.products||[];
 const onKey=(e:React.KeyboardEvent)=>{if(e.key==='ArrowDown'){e.preventDefault();setHi(h=>Math.min(h+1,items.length-1))}
  else if(e.key==='ArrowUp'){e.preventDefault();setHi(h=>Math.max(h-1,-1))}
  else if(e.key==='Enter'){e.preventDefault();if(hi>=0&&items[hi]){remember(q.trim());setOpen(false);router.push(`/s/${slug}/product/${items[hi].id}`)}else go(q)}
  else if(e.key==='Escape'){setOpen(false);requestAnimationFrame(()=>toggleRef.current?.focus())}};
 if(!open)return <button ref={toggleRef} type="button" className={styles.toggle} aria-label="Search products" aria-expanded={false} onClick={()=>setOpen(true)}
  style={{background:'none',border:'none',cursor:'pointer',color:fg||'inherit',fontSize:19,width:44,height:44,display:'grid',placeItems:'center',touchAction:'manipulation',WebkitTapHighlightColor:'transparent'}}>⌕</button>;
 return <div ref={box} className={styles.wrap}>
  <form role="search" className={styles.inputWrap} onSubmit={e=>{e.preventDefault();go(q)}}>
   <input autoFocus className={`input ${styles.input}`} type="search" value={q} aria-label="Search products"
    role="combobox" aria-autocomplete="list" aria-expanded={true} aria-controls="sv-search-panel"
    aria-activedescendant={hi>=0&&items[hi]?`sv-search-opt-${hi}`:undefined}
    autoComplete="off" maxLength={100} enterKeyHint="search"
    placeholder="Product likhein — kurta, shoes, ghari…" style={{minWidth:0,width:'min(280px,calc(100vw - 96px))',minHeight:44}}
    onChange={e=>{setQ(e.target.value);setData(null);setHi(-1);setErr(false)}} onKeyDown={onKey}/>
   {q&&<button type="button" className={styles.clear} aria-label="Clear search"
     onClick={()=>{setQ('');setData(null);setHi(-1);setErr(false)}}>×</button>}
  </form>
  <div id="sv-search-panel" className={styles.panel}>
   {q.trim().length<2?(recent.length?
     <><div className="muted" style={{fontSize:12,fontWeight:700}}>Recent searches</div>
      {recent.map((r,i)=><div key={r} className={styles.item}
        style={{display:'flex',alignItems:'center',gap:2,animationDelay:`${i*45}ms`}}>
        <button type="button" className={styles.recent} onClick={()=>go(r)}
         style={{flex:1,minWidth:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',textAlign:'left',background:'none',border:'none',cursor:'pointer',minHeight:44,padding:'10px 8px',borderRadius:8,color:'inherit',touchAction:'manipulation'}}>{r}</button>
        <button type="button" aria-label={`Remove “${r}” from recent searches`} title="Remove"
         onClick={()=>removeRecent(r)}
         style={{flexShrink:0,width:44,height:44,border:'none',borderRadius:999,background:'none',cursor:'pointer',color:'#64748b',fontSize:14,lineHeight:1}}>×</button></div>)}
      <button type="button" onClick={()=>{setRecent([]);try{localStorage.removeItem(key)}catch{}}}
        style={{textAlign:'left',background:'none',border:'none',cursor:'pointer',padding:'7px 8px',minHeight:44,color:accent||'#6d28d9',fontWeight:700}}>Clear recent searches</button></>
     :<div className="muted" style={{padding:8}}>Type at least 2 characters…</div>)
   :err?<div role="alert" style={{padding:8}}>Suggestions are unavailable right now. Press Enter to see full results for “{q.trim()}”.</div>
   :!data?<div aria-label="Searching" aria-busy="true">{[0,1,2].map(i=><div key={i} className={styles.skel}><span className={styles.skelBox}/><span className={styles.skelLine} style={{maxWidth:`${78-i*16}%`}}/></div>)}</div>
   :<>{data.correctedQuery&&<div className="muted" role="status" style={{padding:'6px 8px',fontSize:13}}>Showing results for <b>{data.correctedQuery}</b></div>}
     <div role="listbox" aria-label="Search suggestions" style={{display:'grid',gap:4}}>
     {items.map((p,i)=><Link key={p.id} id={`sv-search-opt-${i}`} role="option" tabIndex={-1} aria-selected={i===hi} className={styles.item}
       href={`/s/${slug}/product/${p.id}`} onClick={()=>{remember(q.trim());setOpen(false)}} onMouseEnter={()=>setHi(i)}
       style={{display:'flex',gap:10,alignItems:'center',minHeight:56,padding:'8px',borderRadius:10,touchAction:'manipulation',textDecoration:'none',color:'inherit',
        animationDelay:`${i*45}ms`,background:i===hi?'rgba(109,40,217,.09)':'transparent'}}>
       {p.image?<img src={p.image} alt="" loading="lazy" className={styles.thumb} style={{width:40,height:40,objectFit:'cover',borderRadius:8}}/>
        :<span className={styles.thumb} style={{width:40,height:40,borderRadius:8,background:'#f3f4f6',flexShrink:0}}/>}
       <span style={{flex:1,minWidth:0}}><b style={{display:'block',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}><Hl text={p.title} q={data.correctedQuery||q}/></b>
        {p.collection&&<small className="muted">{p.collection}</small>}</span>
       <span style={{textAlign:'right',flexShrink:0}}><b style={{color:accent||'#6d28d9'}}>{money(p.price,currency)}</b>
        {p.compareAt>p.price&&<s className="muted" style={{display:'block',fontSize:12}}>{money(p.compareAt,currency)}</s>}
        {p.stock<=0&&<small style={{display:'block',color:'#b91c1c',fontWeight:700}}>Sold out</small>}</span></Link>)}
     </div>
     {(data.collections||[]).map((c:any)=><Link key={c.slug} href={`/s/${slug}/collections/${c.slug}`} onClick={()=>setOpen(false)}
       style={{display:'flex',alignItems:'center',minHeight:44,padding:'8px',color:'inherit'}}>Collection: <b>{c.title}</b></Link>)}
     {(data.pages||[]).map((p:any)=><Link key={p.slug} href={`/s/${slug}/pages/${p.slug}`} onClick={()=>setOpen(false)}
       style={{display:'flex',alignItems:'center',minHeight:44,padding:'8px',color:'inherit'}}>Page: <b>{p.title}</b></Link>)}
     {(data.posts||[]).map((p:any)=><Link key={p.slug} href={`/s/${slug}/blog/${p.slug}`} onClick={()=>setOpen(false)}
       style={{display:'flex',alignItems:'center',minHeight:44,padding:'8px',color:'inherit'}}>Blog: <b>{p.title}</b></Link>)}
     {items.length===0&&<div style={{padding:8}}>No matches for “{q.trim()}”.
       {data.suggestion&&<> Did you mean <button type="button" onClick={()=>go(data.suggestion)}
         style={{background:'none',border:'none',cursor:'pointer',color:accent||'#6d28d9',fontWeight:700,padding:'0 4px',minHeight:44}}>{data.suggestion}</button>?</>}</div>}
     <button type="button" className={styles.seeAll} onClick={()=>go(q)} style={{background:'none',border:'none',borderTop:'1px solid rgba(0,0,0,.08)',borderRadius:'0 0 10px 10px',
       cursor:'pointer',minHeight:44,padding:'10px 8px',textAlign:'left',color:accent||'#6d28d9',fontWeight:700}}>
       See all results for “{q.trim()}” →</button></>}
  </div>
 </div>;
}
