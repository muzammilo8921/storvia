'use client';
import CustomSelect from './custom-select';
import {useCallback,useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
type Rev={id:string;authorName:string;rating:number;title:string;body:string;createdAt:string;verified?:boolean;helpfulCount?:number;reply?:string;replyAt?:string|null};
type Summary={count:number;average:number;recommendPercent:number;distribution:{stars:number;count:number;percent:number}[]};
const stars=(n:number)=>'★'.repeat(Math.round(n))+'☆'.repeat(Math.max(0,5-Math.round(n)));
export function ReviewsSection({slug,productId,initial,summary:initialSummary,accent,reviewPoints=0}:
 {slug:string;productId:string;initial:Rev[];summary:Summary;accent?:string;reviewPoints?:number}){
 const router=useRouter();
 const [reviews,setReviews]=useState<Rev[]>(initial);
 const [summary,setSummary]=useState<Summary>(initialSummary);
 const [sort,setSort]=useState('newest');const [filter,setFilter]=useState(0);
 const [search,setSearch]=useState('');const [verifiedOnly,setVerifiedOnly]=useState(false);
 const [voted,setVoted]=useState<Record<string,boolean>>(()=>{try{return JSON.parse(localStorage.getItem(`storvia-helpful-${slug}`)||'{}')}catch{return{}}});
 const [page,setPage]=useState(1);const [hasMore,setHasMore]=useState(initial.length>=10);
 const [loading,setLoading]=useState(false);
 const load=useCallback(async(nextPage:number,append:boolean,s=sort,f=filter)=>{
  setLoading(true);
  try{const q=new URLSearchParams({productId,sort:s,page:String(nextPage),perPage:'10',...(f?{rating:String(f)}:{}),
    ...(search.trim()?{q:search.trim()}:{}),...(verifiedOnly?{verified:'1'}:{})});
   const r=await fetch(`/api/s/${slug}/reviews?${q}`);const d=await r.json().catch(()=>({}));
   if(r.ok){setReviews(prev=>append?[...prev,...(d.reviews||[])]:d.reviews||[]);
    if(d.summary)setSummary(d.summary);setHasMore(!!d.hasMore);setPage(nextPage);}
  }finally{setLoading(false)}},[slug,productId,sort,filter,search,verifiedOnly]);
 useEffect(()=>{if(sort!=='newest'||filter||verifiedOnly)load(1,false)},[sort,filter,verifiedOnly]); // eslint-disable-line
 useEffect(()=>{if(!search.trim())return;const t=setTimeout(()=>load(1,false),400);return()=>clearTimeout(t)},[search]); // eslint-disable-line
 async function helpful(r:Rev){if(voted[r.id])return;
  const next={...voted,[r.id]:true};setVoted(next);
  try{localStorage.setItem(`storvia-helpful-${slug}`,JSON.stringify(next))}catch{}
  setReviews(prev=>prev.map(x=>x.id===r.id?{...x,helpfulCount:(x.helpfulCount||0)+1}:x));
  try{const res=await fetch(`/api/s/${slug}/reviews`,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action:'helpful',reviewId:r.id})});
   const d=await res.json().catch(()=>({}));
   if(res.ok&&typeof d.helpfulCount==='number')
    setReviews(prev=>prev.map(x=>x.id===r.id?{...x,helpfulCount:d.helpfulCount}:x));
  }catch{}}
 const [form,setForm]=useState({authorName:'',authorEmail:'',rating:5,title:'',body:''});
 const [hover,setHover]=useState(0);const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
 async function submit(e:React.FormEvent){e.preventDefault();if(busy)return;setBusy(true);setErr('');setMsg('');
  try{const r=await fetch(`/api/s/${slug}/reviews`,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({productId,...form})});
   const d=await r.json().catch(()=>({}));
   if(r.ok){setMsg(d.status==='pending'?'Thanks! Your review is awaiting moderation and will appear once approved.'
     :d.verified?`Thanks! Your review is live with a Verified buyer badge.${d.pointsAwarded?` You earned ${d.pointsAwarded} loyalty points.`:''}`:'Thanks for your review!');
    setForm({authorName:'',authorEmail:'',rating:5,title:'',body:''});
    setSort('newest');setFilter(0);await load(1,false,'newest',0);router.refresh();}
   else setErr(d.error||'Could not submit your review.');}
  catch{setErr('Network error — please try again.')}finally{setBusy(false)}}
 return <section style={{marginTop:56}} id="reviews">
  <style>{`@keyframes svRevGrow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
.sv-rev-fill{transform-origin:left;animation:svRevGrow .8s cubic-bezier(.22,.8,.32,1) both;transition:width .6s ease,filter .2s ease}
.sv-rev-row{border-radius:8px;transition:background .2s ease}
.sv-rev-row:hover{background:rgba(132,204,22,.10)}
.sv-rev-row:hover .sv-rev-fill{filter:brightness(1.12)}
.sv-rev-row:focus-visible{outline:2px solid #65a30d;outline-offset:2px}
@media (prefers-reduced-motion:reduce){.sv-rev-fill{animation:none;transition:none}.sv-rev-row{transition:none}}`}</style>
  <h2>Reviews</h2>
  <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(320px,100%),1fr))',alignItems:'start'}}>
   <div>
    {summary.count>0&&<div className="card" style={{marginBottom:14}}>
     <div className="row" style={{gap:18,alignItems:'center'}}>
      <div style={{textAlign:'center'}}><div style={{fontSize:40,fontWeight:800}}>{summary.average.toFixed(1)}</div>
       <div className="stars" aria-label={`${summary.average} out of 5 stars`}>{stars(summary.average)}</div>
       <div className="muted">{summary.count} review{summary.count===1?'':'s'}</div></div>
      <div style={{flex:1,minWidth:180}}>{summary.distribution.map((d,di)=>
       <button key={d.stars} type="button" className="sv-rev-row" onClick={()=>setFilter(filter===d.stars?0:d.stars)}
        aria-pressed={filter===d.stars} title={`Show ${d.stars}-star reviews`}
        style={{display:'flex',gap:8,alignItems:'center',width:'100%',background:'none',border:0,cursor:'pointer',padding:'2px 0',color:'inherit'}}>
        <span style={{width:34,textAlign:'left'}}>{d.stars} ★</span>
        <span style={{flex:1,height:8,borderRadius:99,background:'#eceaf4',overflow:'hidden'}}>
         <span className="sv-rev-fill" style={{display:'block',height:'100%',width:`${d.percent}%`,background:accent||'#f59e0b',animationDelay:`${di*90}ms`}}/></span>
        <span className="muted" style={{width:44,textAlign:'right'}}>{d.percent}%</span></button>)}
       {summary.recommendPercent>0&&<p className="muted" style={{margin:'8px 0 0'}}>{summary.recommendPercent}% rated 4★ or higher{filter?` · showing ${filter}★ only (tap again to clear)`:''}</p>}
      </div></div></div>}
    <div className="row" style={{marginBottom:12}}>
     <label className="muted">Sort</label>
     <CustomSelect className="input" style={{width:'auto'}} value={sort} onChange={e=>setSort(e.target.value)}>
      <option value="newest">Newest first</option><option value="oldest">Oldest first</option>
      <option value="highest">Highest rated</option><option value="lowest">Lowest rated</option>
      <option value="helpful">Most helpful</option></CustomSelect>
     <input className="input" style={{width:'auto',flex:1,minWidth:140}} type="search"
      placeholder="Search reviews…" aria-label="Search reviews" value={search}
      onChange={e=>setSearch(e.target.value)}/>
     <label className="row" style={{gap:6,cursor:'pointer'}}>
      <input type="checkbox" checked={verifiedOnly} onChange={e=>setVerifiedOnly(e.target.checked)}/>
      Verified only</label>
    </div>
    {reviews.length===0?<p className="muted">{search.trim()?`No reviews match “${search.trim()}”.`:filter?`No ${filter}-star reviews yet.`:'No reviews yet. Be the first.'}</p>:
     reviews.map(r=><div className="card" key={r.id} style={{marginBottom:14}}>
      <span className="stars" aria-label={`${r.rating} out of 5 stars`}>{stars(r.rating)}</span>
      {r.title&&<b> {r.title}</b>}
      {r.verified&&<span className="pill" style={{marginLeft:8}}>✓ Verified buyer</span>}
      <p>{r.body}</p>
      <p className="muted">— {r.authorName}, {new Date(r.createdAt).toLocaleDateString()}</p>
      {r.reply&&<div style={{borderLeft:'3px solid #84cc16',paddingLeft:12,margin:'10px 0'}}>
       <b>Store reply</b>{r.replyAt&&<span className="muted"> · {new Date(r.replyAt).toLocaleDateString()}</span>}
       <p style={{margin:'4px 0'}}>{r.reply}</p></div>}
      <button type="button" className="btn secondary small" disabled={!!voted[r.id]}
       aria-pressed={!!voted[r.id]} onClick={()=>helpful(r)}>
       {voted[r.id]?'✓ Helpful':'Helpful'}{(r.helpfulCount||0)>0?` (${r.helpfulCount})`:''}</button>
      </div>)}
    {hasMore&&<button className="btn secondary" disabled={loading} onClick={()=>load(page+1,true)}>
     {loading?'Loading…':'Load more reviews'}</button>}
   </div>
   <form className="card" onSubmit={submit}>
    <h3 style={{marginTop:0}}>Write a review</h3>
    {reviewPoints>0&&<p className="muted">Verified buyers earn {reviewPoints} loyalty points for an approved review.</p>}
    {msg&&<div className="success">{msg}</div>}{err&&<div className="error">{err}</div>}
    <label>Your rating</label>
    <div className="row" role="radiogroup" aria-label="Rating" style={{gap:2,marginBottom:8}}>
     {[1,2,3,4,5].map(n=><button key={n} type="button" role="radio" aria-checked={form.rating===n}
       aria-label={`${n} star${n===1?'':'s'}`} onMouseEnter={()=>setHover(n)} onMouseLeave={()=>setHover(0)}
       onClick={()=>setForm({...form,rating:n})}
       style={{background:'none',border:0,cursor:'pointer',fontSize:30,lineHeight:1,padding:2,
        color:(hover||form.rating)>=n?'#f59e0b':'#d6d3e0'}}>★</button>)}
     <span className="muted">{['','Poor','Fair','Good','Very good','Excellent'][hover||form.rating]}</span></div>
    <div className="form-grid">
     <div><label>Name</label><input className="input" required maxLength={80} value={form.authorName}
       onChange={e=>setForm({...form,authorName:e.target.value})}/></div>
     <div><label>Email <span className="muted">(for Verified buyer badge)</span></label>
       <input className="input" type="email" value={form.authorEmail}
       onChange={e=>setForm({...form,authorEmail:e.target.value})}/></div>
    </div>
    <label>Title</label><input className="input" maxLength={120} value={form.title}
      onChange={e=>setForm({...form,title:e.target.value})}/>
    <label>Review</label><textarea className="input" rows={4} required minLength={3} maxLength={2000}
      value={form.body} onChange={e=>setForm({...form,body:e.target.value})}/>
    <button className="btn" style={{marginTop:16}} disabled={busy}>{busy?'Submitting…':'Submit review'}</button>
   </form>
  </div></section>;
}
