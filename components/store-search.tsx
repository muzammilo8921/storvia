'use client';
import {useEffect,useRef,useState} from 'react';
import {currencyExponent} from '@/lib/markets'; // dec29-next55 JPY/KWD exponent
import Link from 'next/link';
import {useRouter} from 'next/navigation';
const money=(n:number,currency:string)=>/^(rs|pkr)$/i.test(String(currency||'').trim())?`Rs ${Math.round(Number(n||0)).toLocaleString('en-PK')}`:`${currency} ${Number(n||0).toLocaleString('en-PK',{maximumFractionDigits:currencyExponent(currency)})}`; // dec30-next104: phone language qeemat/tareekh ke digits badal deti thi (Rs 120.000 / Arabic digits), receipt se mismatch + hydration
import styles from './store-search.module.css';
import {romanQuery} from './roman-search';
import {isImeKey} from '@/lib/shopper-enter';
import {isBlankText,overLongSearch,overLongSearchMsg} from '@/lib/shopper-blank'; // dec31-next124 invisible-only talash // dec31-next148 lambi talash maxLength se kat-ti thi // dec30-next97 IME candidate key search na chalaye
import {useShopperBack} from '@/lib/shopper-back';
import {SafeImage} from './safe-image'; // dec30-next106 tooti thumb broken icon thi // dec30-next101 Back talash band kare, store se bahar na phenke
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
// dec31-next124: WhatsApp paste ("kurta".) waisa hi results/recent mein
// jata tha, invisible-only paste blank recent + khaali talash banta tha,
// aur khaali/1-harf Enter khamosh ya 2-harf hint ke khilaf navigate karta tha.
const cleanTerm=(v:string)=>String(v||'').replace(/[\u200B-\u200D\uFEFF\u00AD]/g,'').trim()
 .replace(/^["'\u201C\u201D\u2018\u2019\u00AB\u00BB]+/,'').replace(/["'\u201C\u201D\u2018\u2019\u00AB\u00BB.,;:!?]+$/,'').trim();
const visibleLen=(v:string)=>[...cleanTerm(v)].length;
/** Header predictive search (complete100/085): debounced suggestions from
 * /api/s/<slug>/search, keyboard navigation, recent searches (localStorage,
 * per store), Enter/submit goes to the full /search results page. */
export function StoreSearch({slug:rawSlug,currency:rawCurrency='Rs',accent:rawAccent,fg:rawFg}:{slug:string;currency?:string;accent?:string;fg?:string}){
 // dec30-next80: slug/id unencoded, correctedQuery/suggestion object crash,
 // priceRange:'false' par "se shuru", javascript: thumb — sab jhoot/crash.
 const slug=typeof rawSlug==='string'?rawSlug:'';
 const currency=typeof rawCurrency==='string'&&rawCurrency.trim()?rawCurrency.trim():'Rs';
 const accent=typeof rawAccent==='string'?rawAccent:undefined;
 const fg=typeof rawFg==='string'?rawFg:undefined;
 const enc=encodeURIComponent;
 const router=useRouter();const [open,setOpen]=useState(false);const [q,setQ]=useState('');
 const [data,setData]=useState<any>(null);const [hi,setHi]=useState(-1);const [recent,setRecent]=useState<string[]>([]);
 const [err,setErr]=useState(0);const [searchErr,setSearchErr]=useState('');const inputRef=useRef<HTMLInputElement>(null);const [recentErr,setRecentErr]=useState(''); // dec29-next66 // dec29-next59: 429 alag — internet jhoot tha; dec29-next64: 404/5xx bhi naam se
 useShopperBack(open,()=>setOpen(false)); // dec30-next101: likha hua q mehfooz rehta hai
 const box=useRef<HTMLDivElement>(null);const toggleRef=useRef<HTMLButtonElement>(null);const key=`sv-recent-search-${slug}`;
 useEffect(()=>{try{const v=JSON.parse(localStorage.getItem(key)||'[]');
  setRecent(Array.isArray(v)?[...new Set(v.filter((r:any)=>typeof r==='string'&&visibleLen(r)>=2&&r.length<=100))].slice(0,6):[])}catch{}},[key]);
 useEffect(()=>{const fn=(e:MouseEvent)=>{if(box.current&&!box.current.contains(e.target as Node))setOpen(false)};
  document.addEventListener('mousedown',fn);return ()=>document.removeEventListener('mousedown',fn)},[]);
 useEffect(()=>{if(!open||visibleLen(q)<2||overLongSearch(cleanTerm(q))){setData(null);return} // dec31-next148 had se lambi talash par fetch nahi
  const c=new AbortController();const t=setTimeout(()=>{
   fetch(`/api/s/${enc(slug)}/search?q=${encodeURIComponent(romanQuery(cleanTerm(q)))}`,{signal:c.signal})
    .then(r=>{if(!r.ok)throw Object.assign(new Error(String(r.status)),{status:r.status});return r.json()})
    .then(d=>{ // dec29-next70: jawab kisi aur talash ka ho to is naam par na dikhayein
     if(d&&typeof d.q==='string'&&d.q&&d.q!==romanQuery(cleanTerm(q)))throw Object.assign(new Error('echo'),{status:2});
     setData(d);setHi(-1);setErr(0)})
    .catch((e:any)=>{if(!c.signal.aborted)setErr(e?.status===429?429:e?.status===404?404:e?.status===403?403:e?.status>=500?500:e?.status===2?2:1)})},220);
  return ()=>{clearTimeout(t);c.abort()}},[q,open,slug]);
 const ackRef=useRef('');
 const remember=(term:string)=>{const next=[term,...recent.filter(r=>r.toLowerCase()!==term.toLowerCase())].slice(0,6);
  // dec29-next70: save fail khamosh tha — "pehle talash kiya tha" kabhi
  // wapas nahi aata tha aur wajah bhi nahi milti thi.
  try{localStorage.setItem(key,JSON.stringify(next));
   if(localStorage.getItem(key)!==JSON.stringify(next))return false}catch{return false}
  setRecent(next);return true};
 const rememberOrWarn=(term:string)=>{if(remember(term)){ackRef.current='';setRecentErr('');return true}
  if(ackRef.current===term)return true;
  ackRef.current=term;
  setRecentErr('Ye talash pehle wali list mein save nahi hogi — browser storage band hai. Results dekhne ke liye dobara Enter ya button dabayein. Paisay nahi katay.');
  return false};
 const writeRecent=(next:string[])=>{try{if(next.length)localStorage.setItem(key,JSON.stringify(next));else localStorage.removeItem(key);
   return (localStorage.getItem(key)||'[]')===JSON.stringify(next)}catch{return false}};
 const removeRecent=(term:string)=>{const next=recent.filter(r=>r!==term);
  // dec29-next66: storage band par jhooti saaf — reload par wapas aa jati thi.
  if(writeRecent(next)){setRecent(next);setRecentErr('')}
  else setRecentErr(`“${term}” pehle wali talash se hat nahi saka — browser storage band hai, page dobara khulne par wapas dikhega.`)};
 const go=(term:string)=>{const t=cleanTerm(term);
  if(isBlankText(t)){setSearchErr('Talash khaali hai — product ka naam likhein, masalan "kurta", phir Enter dabayein. Paisay nahi katay.');inputRef.current?.focus();return}
  if([...t].length<2){setSearchErr(`Talash mein sirf aik harf likha hai ("${t}") — kam az kam 2 harf likhein, masalan "kurta". Paisay nahi katay.`);inputRef.current?.focus();return}
  const overQ=overLongSearch(t);if(overQ){setSearchErr(overLongSearchMsg(overQ.len));inputRef.current?.focus();return} // dec31-next148
  setSearchErr('');if(!rememberOrWarn(t))return;setOpen(false);
  router.push(`/s/${enc(slug)}/search?q=${encodeURIComponent(t)}`)};
 // dec29-next70: corrupt echo (title null = page gira, price 'x' = Rs NaN,
 // ek hi product do dafa) waisa hi dikhta tha.
 const cleanList=(arr:any)=>{const seen=new Set<string>();const out:any[]=[];
  for(const x of Array.isArray(arr)?arr:[]){
   if(!x||typeof x.slug!=='string'||!x.slug||typeof x.title!=='string'||!x.title||seen.has(x.slug))continue;
   seen.add(x.slug);out.push(x)}return out};
 const items:any[]=(()=>{const seen=new Set<string>();const out:any[]=[];
  for(const x of Array.isArray(data?.products)?data.products:[]){
   const price=Number(x?.price);
   if(!x||typeof x.id!=='string'||!x.id||typeof x.title!=='string'||!x.title
     ||!Number.isFinite(price)||price<0||seen.has(x.id))continue;
   seen.add(x.id);
   const stock=typeof x.stock==='number'&&Number.isFinite(x.stock)?x.stock:null;
   out.push({...x,price,stock,
    compareAt:Number.isFinite(Number(x.compareAt))&&Number(x.compareAt)>price&&stock!==null&&stock>0?Number(x.compareAt):null,
    preorderAdvance:Number.isFinite(Number(x.preorderAdvance))&&x.preorderAdvance!=null&&Number(x.preorderAdvance)>=0?Number(x.preorderAdvance):null,
    priceRange:x.priceRange===true,image:typeof x.image==='string'&&(/^(https?:\/\/|\/(?!\/))/.test(x.image.trim())||/^data:image\//i.test(x.image.trim()))?x.image.trim():'',collection:typeof x.collection==='string'?x.collection:null})}
  return out})();
 const collections=cleanList(data?.collections),pages=cleanList(data?.pages),posts=cleanList(data?.posts);
 const onKey=(e:React.KeyboardEvent)=>{if(isImeKey(e))return;if(e.key==='ArrowDown'){e.preventDefault();setHi(h=>Math.min(h+1,items.length-1))}
  else if(e.key==='ArrowUp'){e.preventDefault();setHi(h=>Math.max(h-1,-1))}
  else if(e.key==='Enter'){e.preventDefault();if(hi>=0&&items[hi]){if(!rememberOrWarn(cleanTerm(q)))return;setOpen(false);router.push(`/s/${enc(slug)}/product/${enc(items[hi].id)}`)}else go(q)}
  else if(e.key==='Escape'){setOpen(false);requestAnimationFrame(()=>toggleRef.current?.focus())}};
 if(!open)return <button ref={toggleRef} type="button" className={styles.toggle} aria-label="Product talash karein" aria-expanded={false} onClick={()=>setOpen(true)}
  style={{background:'none',border:'none',cursor:'pointer',color:fg||'inherit',fontSize:19,width:52,height:52,display:'grid',placeItems:'center',touchAction:'manipulation',WebkitTapHighlightColor:'transparent'}}>⌕</button>;
 return <div ref={box} translate="no" className={`${styles.wrap} notranslate`}>
  <form role="search" className={styles.inputWrap} onSubmit={e=>{e.preventDefault();go(q)}}>
   <input ref={inputRef} dir="auto" autoFocus className={`input ${styles.input}`} type="search" value={q} aria-label="Product talash karein"
    role="combobox" aria-autocomplete="list" aria-expanded={true} aria-controls="sv-search-panel"
    aria-activedescendant={hi>=0&&items[hi]?`sv-search-opt-${hi}`:undefined}
    name="q" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="search"
    placeholder="Product likhein — kurta, shoes, ghari…" style={{minWidth:0,width:'min(280px,calc(100vw - 96px))',minHeight:52,fontSize:16}}
    onChange={e=>{setQ(e.target.value);setData(null);setHi(-1);setErr(0);setRecentErr('');setSearchErr('')}} onKeyDown={onKey}/>
   {q&&<button type="button" className={styles.clear} aria-label="Talash saaf karein"
     onClick={()=>{setQ('');setData(null);setHi(-1);setErr(0);setSearchErr('');inputRef.current?.focus()}}>×</button>}
  </form>
  <div id="sv-search-panel" className={styles.panel}>
   {searchErr&&<div role="alert" style={{padding:8,color:'#92400e',fontWeight:600,overflowWrap:'anywhere'}}>{searchErr}</div>}
   {!searchErr&&overLongSearch(cleanTerm(q))&&<div role="alert" style={{padding:8,color:'#92400e',fontWeight:600,overflowWrap:'anywhere'}}>{overLongSearchMsg(overLongSearch(cleanTerm(q))!.len)}</div>}
   {recentErr&&visibleLen(q)>=2&&<div role="alert" style={{padding:8,color:'#b91c1c',fontWeight:600}}>{recentErr}</div>}
   {overLongSearch(cleanTerm(q))?null:visibleLen(q)<2?(recent.length?
     <><div className="muted" style={{fontSize:12,fontWeight:700}}>Pehle talash kiya tha</div>
      {recent.map((r,i)=><div key={r} className={styles.item}
        style={{display:'flex',alignItems:'center',gap:2,animationDelay:`${i*45}ms`}}>
        <button type="button" className={styles.recent} onClick={()=>go(r)}
         style={{flex:1,minWidth:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',textAlign:'left',background:'none',border:'none',cursor:'pointer',minHeight:52,padding:'10px 8px',borderRadius:8,color:'inherit',touchAction:'manipulation'}}>{r}</button>
        <button type="button" aria-label={`“${r}” pehle wali talash se hatayein`} title="Hatayein"
         onClick={()=>removeRecent(r)}
         style={{flexShrink:0,width:52,height:52,border:'none',borderRadius:999,background:'none',cursor:'pointer',color:'#64748b',fontSize:14,lineHeight:1}}>×</button></div>)}
      {recentErr&&<div role="alert" style={{padding:8,color:'#b91c1c',fontWeight:600}}>{recentErr}</div>}
      <button type="button" onClick={()=>{if(writeRecent([])){setRecent([]);setRecentErr('')}else setRecentErr('Pehle wali talash saaf nahi ho saki — browser storage band hai, page dobara khulne par wapas dikhegi.')}}
        style={{textAlign:'left',background:'none',border:'none',cursor:'pointer',padding:'7px 8px',minHeight:52,color:accent||'#6d28d9',fontWeight:700}}>Pehle wali talash saaf karein</button></>
     :searchErr?null:<div className="muted" style={{padding:8}}>Kam az kam 2 harf likhein — masalan “kurta”.</div>)
   :err?<div role="alert" style={{padding:8}}>{err===429?'Bohat zyada talash ho gayi hai — ek minute ruk kar dobara likhein. Enter dabayein to pooray results aa jayenge.':err===403?'Is store par talash band hai — suggestions nahi aayengi. Store ke sab products shop page se dekhein, paisay nahi katay.':err===404?'Ye store abhi nahi khul rahi — suggestions nahi aa sakti. Kuch dair baad dobara dekhein, paisay nahi katay.':err===2?'Suggestions tay nahi huin — Enter dabayein to pooray results aa jayenge, paisay nahi katay.':err===500?'Store ki taraf se masla hai — suggestions abhi nahi aa rahi. Enter dabakar pooray results try kar sakte hain, wahan bhi masla aaye to kuch dair baad dobara dekhein.':'Abhi suggestions nahi aa rahi (internet masla ho sakta hai). Enter dabayein to “'+q.trim()+'” ke pooray results aa jayenge.'}</div>
   :!data?<div aria-label="Talash ho rahi hai" aria-busy="true">{[0,1,2].map(i=><div key={i} className={styles.skel}><span className={styles.skelBox}/><span className={styles.skelLine} style={{maxWidth:`${78-i*16}%`}}/></div>)}</div>
   :<>{typeof data.correctedQuery==='string'&&data.correctedQuery&&<div className="muted" role="status" style={{padding:'6px 8px',fontSize:13}}><b>{data.correctedQuery}</b> ke results dikh rahe hain</div>}
     <div role="listbox" aria-label="Talash ke results" style={{display:'grid',gap:4}}>
     {items.map((p,i)=><Link key={p.id} id={`sv-search-opt-${i}`} role="option" tabIndex={-1} aria-selected={i===hi} className={styles.item}
       href={`/s/${enc(slug)}/product/${enc(p.id)}`} onClick={e=>{if(!rememberOrWarn(cleanTerm(q))){e.preventDefault();return}setOpen(false)}} onMouseEnter={()=>setHi(i)}
       style={{display:'flex',gap:10,alignItems:'center',minHeight:56,padding:'8px',borderRadius:10,touchAction:'manipulation',textDecoration:'none',color:'inherit',
        animationDelay:`${i*45}ms`,background:i===hi?'rgba(109,40,217,.09)':'transparent'}}>
       {p.image?<SafeImage src={p.image} alt="" loading="lazy" className={styles.thumb} style={{width:40,height:40,objectFit:'cover',borderRadius:8}}/>
        :<span className={styles.thumb} style={{width:40,height:40,borderRadius:8,background:'#f3f4f6',flexShrink:0}}/>}
       <span style={{flex:1,minWidth:0}}><b style={{display:'block',overflowWrap:'anywhere',lineHeight:1.3}}><Hl text={p.title} q={typeof data.correctedQuery==='string'&&data.correctedQuery?data.correctedQuery:q}/></b>
        {p.collection&&<small className="muted">{p.collection}</small>}</span>
       <span style={{textAlign:'right',flexShrink:0}}><b style={{color:accent||'#6d28d9'}}>{money(p.price,currency)}{p.priceRange&&<span style={{fontWeight:600}}> se shuru</span>}</b>
        {p.compareAt>p.price&&<s className="muted" style={{display:'block',fontSize:12}}>{money(p.compareAt,currency)}</s>}
        {p.preorderAdvance!=null&&<small style={{display:'block',color:'#b45309',fontWeight:700}}>{p.preorderAdvance>0?`Pre-order advance ${money(p.preorderAdvance,currency)}${p.priceRange?' se shuru':''}`:'Pre-order · kul release par'}</small>}
        {p.stock!==null&&p.stock<=0&&<small style={{display:'block',color:'#b91c1c',fontWeight:700}}>Stock khatam</small>}</span></Link>)}
     </div>
     {collections.map((c:any)=><Link key={c.slug} href={`/s/${enc(slug)}/collections/${enc(c.slug)}`} onClick={()=>setOpen(false)}
       style={{display:'flex',alignItems:'center',minHeight:52,padding:'8px',color:'inherit'}}>Collection dekhein: <b>{c.title}</b></Link>)}
     {pages.map((p:any)=><Link key={p.slug} href={`/s/${enc(slug)}/pages/${enc(p.slug)}`} onClick={()=>setOpen(false)}
       style={{display:'flex',alignItems:'center',minHeight:52,padding:'8px',color:'inherit'}}>Page dekhein: <b>{p.title}</b></Link>)}
     {posts.map((p:any)=><Link key={p.slug} href={`/s/${enc(slug)}/blog/${enc(p.slug)}`} onClick={()=>setOpen(false)}
       style={{display:'flex',alignItems:'center',minHeight:52,padding:'8px',color:'inherit'}}>Blog parhein: <b>{p.title}</b></Link>)}
     {items.length===0&&<div style={{padding:8}}>{(collections.length||pages.length||posts.length)
       ?<>“{q.trim()}” par product nahi mila — upar wala result dekhein.</>
       :<>“{q.trim()}” par kuch nahi mila.</>}
       {typeof data.suggestion==='string'&&data.suggestion&&<> Kya aap ka matlab tha <button type="button" onClick={()=>go(data.suggestion)}
         style={{background:'none',border:'none',cursor:'pointer',color:accent||'#6d28d9',fontWeight:700,padding:'0 4px',minHeight:52}}>{data.suggestion}</button>?</>}</div>}
     <button type="button" className={styles.seeAll} onClick={()=>go(q)} style={{background:'none',border:'none',borderTop:'1px solid rgba(0,0,0,.08)',borderRadius:'0 0 10px 10px',
       cursor:'pointer',minHeight:52,padding:'10px 8px',textAlign:'left',color:accent||'#6d28d9',fontWeight:700}}>
       “{q.trim()}” ke sab results dekhein →</button></>}
  </div>
 </div>;
}
