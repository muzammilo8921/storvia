'use client';
import CustomSelect from './custom-select';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
type Rev={id:string;authorName:string;rating:number;title:string;body:string;createdAt:string;verified?:boolean;helpfulCount?:number;reply?:string;replyAt?:string|null};
type Summary={count:number;average:number;recommendPercent:number;distribution:{stars:number;count:number;percent:number}[]};
const stars=(n:number)=>{const k=Math.min(5,Math.max(0,Math.round(Number(n)||0)));return '★'.repeat(k)+'☆'.repeat(5-k)}; // dec29-next51: corrupt rating 6/NaN par 6 star / khaali
const fmtDate=(v:string)=>{const d=new Date(v);return isNaN(d.getTime())?'':d.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})};
export function ReviewsSection({slug,productId,initial,summary:initialSummary,accent,reviewPoints=0}:
 {slug:string;productId:string;initial:Rev[];summary:Summary;accent?:string;reviewPoints?:number}){
 const router=useRouter();
 const [reviews,setReviews]=useState<Rev[]>(initial);
 const [summary,setSummary]=useState<Summary>(initialSummary);
 const [sort,setSort]=useState('newest');const [filter,setFilter]=useState(0);
 const [search,setSearch]=useState('');const [verifiedOnly,setVerifiedOnly]=useState(false);
 const [voted,setVoted]=useState<Record<string,boolean>>(()=>{try{return JSON.parse(localStorage.getItem(`storvia-helpful-${slug}`)||'{}')}catch{return{}}});
 const [page,setPage]=useState(1);const [hasMore,setHasMore]=useState(initial.length>=10);
 const [loading,setLoading]=useState(false);const [loadErr,setLoadErr]=useState('');const [helpErr,setHelpErr]=useState('');
 const load=useCallback(async(nextPage:number,append:boolean,over:{sort?:string;filter?:number;search?:string;verifiedOnly?:boolean}={})=>{
  setLoading(true);
  const s=over.sort??sort,f=over.filter??filter,sq=over.search??search,vo=over.verifiedOnly??verifiedOnly;
  try{const q=new URLSearchParams({productId,sort:s,page:String(nextPage),perPage:'10',...(f?{rating:String(f)}:{}),
    ...(sq.trim()?{q:sq.trim()}:{}),...(vo?{verified:'1'}:{})});
   const r=await fetch(`/api/s/${slug}/reviews?${q}`);const d=await r.json().catch(()=>({}));
   if(r.ok){setReviews(prev=>append?[...prev,...(d.reviews||[])]:d.reviews||[]);
    if(d.summary)setSummary(d.summary);setHasMore(!!d.hasMore);setPage(nextPage);setLoadErr('');}
   else setLoadErr('Reviews load nahi hue — neeche purani list dikh rahi hai, ye taaza nahi hai. Internet check karke dobara try karein.');
  }catch{setLoadErr('Internet ka masla hai — reviews load nahi hue, neeche purani list dikh rahi hai. Dobara try karein.')}
  finally{setLoading(false)}},[slug,productId,sort,filter,search,verifiedOnly]);
 // dec29-next51: filter/sort/search SAFA karne par list purani filtered hi
 // rehti thi (default par wapas aane par load hi nahi hota tha).
 const booted=useRef(false);
 useEffect(()=>{if(!booted.current)return;load(1,false)},[sort,filter,verifiedOnly]); // eslint-disable-line
 useEffect(()=>{if(!booted.current){booted.current=true;return}
  const t=setTimeout(()=>load(1,false),400);return()=>clearTimeout(t)},[search]); // eslint-disable-line
 async function helpful(r:Rev){if(voted[r.id])return;setHelpErr('');
  const next={...voted,[r.id]:true};setVoted(next);
  try{localStorage.setItem(`storvia-helpful-${slug}`,JSON.stringify(next))}catch{}
  setReviews(prev=>prev.map(x=>x.id===r.id?{...x,helpfulCount:(x.helpfulCount||0)+1}:x));
  const undo=()=>{const back={...next};delete back[r.id];setVoted(back);
   try{localStorage.setItem(`storvia-helpful-${slug}`,JSON.stringify(back))}catch{}
   setReviews(prev=>prev.map(x=>x.id===r.id?{...x,helpfulCount:Math.max(0,(x.helpfulCount||1)-1)}:x));
   setHelpErr('Aap ka vote save nahi hua — internet check karke dobara dabayein.');};
  try{const res=await fetch(`/api/s/${slug}/reviews`,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action:'helpful',reviewId:r.id})});
   const d=await res.json().catch(()=>({}));
   if(res.ok&&typeof d.helpfulCount==='number')
    setReviews(prev=>prev.map(x=>x.id===r.id?{...x,helpfulCount:d.helpfulCount}:x));
   else if(res.status===429){ // dec29-next51: vote is internet se pehle gin liya gaya — undo+dobara dabayein jhoot tha, har tap 429
    setReviews(prev=>prev.map(x=>x.id===r.id?{...x,helpfulCount:Math.max(0,(x.helpfulCount||1)-1)}:x));
    setHelpErr('Is internet se is review ka vote pehle hi gin liya gaya hai — dobara dabane ki zaroorat nahi.');}
   else if(!res.ok)undo();
  }catch{undo()}}
 const [form,setForm]=useState({authorName:'',authorEmail:'',rating:5,title:'',body:''});
 const [hover,setHover]=useState(0);const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
 async function submit(e:React.FormEvent){e.preventDefault();if(busy)return;setBusy(true);setErr('');setMsg('');
  try{const r=await fetch(`/api/s/${slug}/reviews`,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({productId,...form})});
   const d=await r.json().catch(()=>({}));
   if(r.ok){setMsg(d.status==='hidden'?'Shukriya! Aap ka review save ho gaya hai, lekin store ne isay abhi chhupaya hua hai — nazar nahi aayega. Store se rabta karein.'
     :d.status==='pending'?'Shukriya! Aap ka review store ki manzoori ke baad nazar aayega.'
     :d.verified?`Shukriya! Aap ka review Verified buyer badge ke saath lag gaya hai.${d.pointsAwarded?` Aap ko ${d.pointsAwarded} loyalty points mile hain.`:''}`:'Shukriya! Aap ka review mil gaya hai.');
    setForm({authorName:'',authorEmail:'',rating:5,title:'',body:''});
    setSort('newest');setFilter(0);setSearch('');setVerifiedOnly(false);await load(1,false,{sort:'newest',filter:0,search:'',verifiedOnly:false});router.refresh();}
   else setErr(r.status===429?'Bohat zyada try ho gaya hai — thodi dair ruk kar dobara bhejein. Review abhi save nahi hua, likha hua yahin hai.'
     :'Review nahi bheja ja saka — naam aur review check karke dobara try karein. Likha hua yahin hai, kuch save nahi hua.');}
  catch{setErr('Internet ka masla hai — review save nahi hua, likha hua yahin hai. Dobara try karein.')}finally{setBusy(false)}}
 return <section className="sv-rev" style={{marginTop:56}} id="reviews">
  <style>{`.sv-rev .sv-select-btn{min-height:52px;font-size:16px}
@keyframes svRevGrow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
.sv-rev-fill{transform-origin:left;animation:svRevGrow .8s cubic-bezier(.22,.8,.32,1) both;transition:width .6s ease,filter .2s ease}
.sv-rev-row{border-radius:8px;transition:background .2s ease}
.sv-rev-row:hover{background:rgba(132,204,22,.10)}
.sv-rev-row:hover .sv-rev-fill{filter:brightness(1.12)}
.sv-rev-row:focus-visible{outline:2px solid #65a30d;outline-offset:2px}
@media (prefers-reduced-motion:reduce){.sv-rev-fill{animation:none;transition:none}.sv-rev-row{transition:none}}`}</style>
  <h2>Reviews (logo ki raaye)</h2>
  <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(320px,100%),1fr))',alignItems:'start'}}>
   <div>
    {summary.count>0&&<div className="card" style={{marginBottom:14}}>
     <div className="row" style={{gap:18,alignItems:'center'}}>
      <div style={{textAlign:'center'}}><div style={{fontSize:40,fontWeight:800}}>{summary.average.toFixed(1)}</div>
       <div className="stars" aria-label={`5 mein se ${summary.average} star`}>{stars(summary.average)}</div>
       <div className="muted">{summary.count} review</div></div>
      <div style={{flex:1,minWidth:180}}>{summary.distribution.map((d,di)=>
       <button key={d.stars} type="button" className="sv-rev-row" onClick={()=>setFilter(filter===d.stars?0:d.stars)}
        aria-pressed={filter===d.stars} title={`Sirf ${d.stars} star wale reviews dekhein`}
        style={{display:'flex',gap:8,alignItems:'center',width:'100%',minHeight:52,background:'none',border:0,cursor:'pointer',padding:'6px 4px',color:'inherit'}}>
        <span style={{width:34,textAlign:'left'}}>{d.stars} ★</span>
        <span style={{flex:1,height:8,borderRadius:99,background:'#eceaf4',overflow:'hidden'}}>
         <span className="sv-rev-fill" style={{display:'block',height:'100%',width:`${d.percent}%`,background:accent||'#f59e0b',animationDelay:`${di*90}ms`}}/></span>
        <span className="muted" style={{width:44,textAlign:'right'}}>{d.percent}%</span></button>)}
       {summary.recommendPercent>0&&<p className="muted" style={{margin:'8px 0 0'}}>{summary.recommendPercent}% logo ne 4★ ya zyada diye{filter?` · ab sirf ${filter}★ wale dikh rahe hain (saaf karne ke liye dobara dabayein)`:''}</p>}
      </div></div></div>}
    <div className="row" style={{marginBottom:12}}>
     <label className="muted">Tarteeb</label>
     <CustomSelect className="input" aria-label="Reviews ki tarteeb" style={{width:'auto',minWidth:'min(180px,100%)'}} value={sort} onChange={e=>setSort(e.target.value)}>
      <option value="newest">Naye pehle</option><option value="oldest">Purane pehle</option>
      <option value="highest">Zyada star pehle</option><option value="lowest">Kam star pehle</option>
      <option value="helpful">Sab se madadgar pehle</option></CustomSelect>
     <input className="input" style={{width:'auto',flex:1,minWidth:'min(180px,100%)',fontSize:16,minHeight:52}} type="search"
      placeholder="Reviews mein talash karein…" aria-label="Reviews mein talash karein" value={search}
      onChange={e=>setSearch(e.target.value)}/>
     <label className="row" style={{gap:6,cursor:'pointer',minHeight:52,alignItems:'center'}}>
      <input type="checkbox" style={{width:22,height:22}} checked={verifiedOnly} onChange={e=>setVerifiedOnly(e.target.checked)}/>
      Sirf verified khareedar</label>
    </div>
    {loadErr&&<div className="error" role="alert" style={{marginBottom:12}}>{loadErr}</div>}
    {helpErr&&<div className="error" role="alert" style={{marginBottom:12}}>{helpErr}</div>}
    {reviews.length===0?(loadErr?null:<p className="muted">{search.trim()?`“${search.trim()}” se koi review nahi mila — kam alfaaz likh kar try karein.`:filter?`Abhi ${filter} star wala koi review nahi hai.`:'Abhi koi review nahi hai. Pehla review aap likhein.'}</p>):
     reviews.map(r=><div className="card" key={r.id} style={{marginBottom:14}}>
      <span className="stars" aria-label={`5 mein se ${r.rating} star`}>{stars(r.rating)}</span>
      {r.title&&<b> {r.title}</b>}
      {r.verified&&<span className="pill" style={{marginLeft:8}}>✓ Verified khareedar</span>}
      <p>{r.body}</p>
      <p className="muted">— {r.authorName}{fmtDate(r.createdAt)?`, ${fmtDate(r.createdAt)}`:''}</p>
      {r.reply&&<div style={{borderLeft:'3px solid #84cc16',paddingLeft:12,margin:'10px 0'}}>
       <b>Store ka jawab</b>{r.replyAt&&fmtDate(r.replyAt)&&<span className="muted"> · {fmtDate(r.replyAt)}</span>}
       <p style={{margin:'4px 0'}}>{r.reply}</p></div>}
      <button type="button" className="btn secondary small" style={{minHeight:52}} disabled={!!voted[r.id]}
       aria-pressed={!!voted[r.id]} onClick={()=>helpful(r)}>
       {voted[r.id]?'✓ Madad mili':'Ye review madadgar hai'}{(r.helpfulCount||0)>0?` (${r.helpfulCount})`:''}</button>
      </div>)}
    {hasMore&&<button className="btn secondary" style={{minHeight:52}} disabled={loading} onClick={()=>load(page+1,true)}>
     {loading?'Load ho rahe hain…':'Aur reviews dekhein'}</button>}
   </div>
   <form className="card" onSubmit={submit}>
    <h3 style={{marginTop:0}}>Apna review likhein</h3>
    {reviewPoints>0&&<p className="muted">Verified khareedar ko manzoor review par {reviewPoints} loyalty points milte hain.</p>}
    {msg&&<div className="success" role="status">{msg}</div>}{err&&<div className="error" role="alert">{err}</div>}
    <label>Aap ke star</label>
    <div className="row" role="radiogroup" aria-label="Star chunein" style={{gap:2,marginBottom:8}}>
     {[1,2,3,4,5].map(n=><button key={n} type="button" role="radio" aria-checked={form.rating===n}
       aria-label={`${n} star`} onMouseEnter={()=>setHover(n)} onMouseLeave={()=>setHover(0)}
       onClick={()=>setForm({...form,rating:n})}
       style={{background:'none',border:0,cursor:'pointer',fontSize:30,lineHeight:1,padding:2,minWidth:52,minHeight:52,
        color:(hover||form.rating)>=n?'#f59e0b':'#d6d3e0'}}>★</button>)}
     <span className="muted">{['','Bohat bura','Theek thaak','Acha','Bohat acha','Behtareen'][hover||form.rating]}</span></div>
    <div className="form-grid">
     <div><label>Naam</label><input className="input" required minLength={2} maxLength={80} autoComplete="name" style={{fontSize:16,minHeight:52}} value={form.authorName}
       onChange={e=>setForm({...form,authorName:e.target.value})}/></div>
     <div><label>Email <span className="muted">(optional — sirf Verified badge ke liye, kabhi public nahi hoga)</span></label>
       <input className="input" type="email" autoComplete="email" style={{fontSize:16,minHeight:52}} value={form.authorEmail}
       onChange={e=>setForm({...form,authorEmail:e.target.value})}/></div>
    </div>
    <label>Unwaan (optional)</label><input className="input" maxLength={120} style={{fontSize:16,minHeight:52}} value={form.title}
      onChange={e=>setForm({...form,title:e.target.value})}/>
    <label>Review</label><textarea className="input" rows={4} required minLength={3} maxLength={2000} style={{fontSize:16}}
      value={form.body} onChange={e=>setForm({...form,body:e.target.value})}/>
    <button className="btn" style={{marginTop:16,minHeight:52}} disabled={busy}>{busy?'Bhej rahe hain…':'Review bhejein'}</button>
   </form>
  </div></section>;
}
