'use client';
import CustomSelect from './custom-select';
import {shopperFetch} from '@/lib/shopper-fetch'; // dec30-next90 latka request = hamesha busy
import {useShopperBfcache} from '@/lib/shopper-bfcache'; // dec30-next98
import {shopperOffline} from '@/lib/shopper-offline'; // dec30-next99
import {useCallback,useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {blockEnterSubmit} from '@/lib/shopper-enter'; // dec30-next88 title Enter = review gaya tha
import {isBlankText,cleanText,overLongReviewText} from '@/lib/shopper-blank'; // dec30-next89 spaces-only review lag jata tha // dec31-next138 lamba review maxLength se khamoshi se kat jata tha
import '@/app/next138-shopper.css'; // dec31-next138
import {revealShopperResult} from '@/lib/shopper-result';
import {shopperEmailOk,focusShopperField} from '@/lib/shopper-form'; // dec31-next111 native English bubble ki jagah Roman ghalti
import {cleanEmailPaste,overLongEmail,overLongEmailMsg} from '@/lib/shopper-paste'; // dec31-next147
import {loadShopperDraft,saveShopperDraft,clearShopperDraft,draftText} from '@/lib/shopper-draft'; // dec30-next93 likha review reload par gum tha // dec30-next92 paste nishan // dec30-next91 natija form ke upar, button neeche tha
type Rev={id:string;authorName:string;rating:number;title:string;body:string;createdAt:string;verified?:boolean;helpfulCount?:number;reply?:string;replyAt?:string|null};
type Summary={count:number;average:number;recommendPercent:number;distribution:{stars:number;count:number;percent:number}[]};
const stars=(n:number)=>{const k=Math.min(5,Math.max(0,Math.round(Number(n)||0)));return '★'.repeat(k)+'☆'.repeat(5-k)}; // dec29-next51: corrupt rating 6/NaN par 6 star / khaali
const fmtDate=(v:string)=>{const d=new Date(v);return isNaN(d.getTime())?'':d.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})};
// dec29-next70: corrupt summary (avg 6.4, 140%, 7-star row, -20%) shopper ko
// waisa hi dikhta tha — har number apni asal had mein rakhein.
const clampN=(v:any,lo:number,hi:number)=>{const n=Number(v);return Number.isFinite(n)?Math.min(hi,Math.max(lo,n)):lo};
const cleanSummary=(s:any):Summary=>{const seen=new Set<number>();
 return {count:Math.floor(clampN(s?.count,0,1e9)),average:clampN(s?.average,0,5),
  recommendPercent:Math.round(clampN(s?.recommendPercent,0,100)),
  distribution:(Array.isArray(s?.distribution)?s.distribution:[])
   .filter((d:any)=>{const st=Math.floor(Number(d?.stars));
    if(!(st>=1&&st<=5)||seen.has(st))return false;seen.add(st);return true})
   .map((d:any)=>{const count=Math.floor(clampN(d.count,0,1e9));
    const pct=Number(d.percent);
    // percent corrupt ho to count se hisaab, 0% ka jhoot nahi
    return {stars:Math.floor(Number(d.stars)),count,
     percent:Number.isFinite(pct)&&pct>=0&&pct<=100?Math.round(pct)
      :(Number(s?.count)>0?Math.round(count/Number(s.count)*100):0)}})}};
const cleanReviews=(arr:any):Rev[]=>{const seen=new Set<string>();const out:Rev[]=[];
 for(const r of Array.isArray(arr)?arr:[]){
  if(!r||typeof r.id!=='string'||!r.id||seen.has(r.id))continue;seen.add(r.id);
  const txt=(v:any)=>typeof v==='string'?v:'';
  out.push({id:r.id,authorName:txt(r.authorName)||'Khareedar',rating:clampN(r.rating,0,5),
   title:txt(r.title),body:txt(r.body),createdAt:txt(r.createdAt),
   verified:r.verified===true,helpfulCount:Math.floor(clampN(r.helpfulCount,0,1e9)), // dec29-next75: verified:'false' badge jhoot, object naam [object Object]
   reply:txt(r.reply)||undefined,replyAt:txt(r.replyAt)||null});}
 return out};
export function ReviewsSection({slug:rawSlug,productId,initial:rawInitial,summary:initialSummary,accent:rawAccent,reviewPoints:rawPoints=0}:
 {slug:string;productId:string;initial:Rev[];summary:Summary;accent?:string;reviewPoints?:number}){
 const router=useRouter();
 // dec30-next80: slug unencoded, initial null crash, voted array poison,
 // ok:false load purani list mita deta / helpful vote gin liya jhoot tha.
 const slug=typeof rawSlug==='string'?rawSlug:'';
 const initial=Array.isArray(rawInitial)?rawInitial:[];
 const accent=typeof rawAccent==='string'?rawAccent:undefined;
 const reviewPoints=Number.isInteger(rawPoints)&&rawPoints>0&&rawPoints<=100000?rawPoints:0;
 const [reviews,setReviews]=useState<Rev[]>(()=>cleanReviews(initial));
 const [summary,setSummary]=useState<Summary>(()=>cleanSummary(initialSummary));
 const [sort,setSort]=useState('newest');const [filter,setFilter]=useState(0);
 const [search,setSearch]=useState('');const [verifiedOnly,setVerifiedOnly]=useState(false);
 const [voted,setVoted]=useState<Record<string,boolean>>({});const [voteNote,setVoteNote]=useState(''); // dec31-next121
 useEffect(()=>{try{const v=JSON.parse(localStorage.getItem(`storvia-helpful-${slug}`)||'{}');
  if(v&&typeof v==='object'&&!Array.isArray(v))setVoted(Object.fromEntries(Object.entries(v).filter(([,x])=>x===true)) as Record<string,boolean>)}catch{}},[slug]); // dec30-next80: localStorage pehle render mein hydration mismatch
 const [page,setPage]=useState(1);const [hasMore,setHasMore]=useState(initial.length>=10);
 const [loading,setLoading]=useState(false);const [loadErr,setLoadErr]=useState('');const [helpErr,setHelpErr]=useState('');
 const loadSeq=useRef(0); // dec29-next70: load seq — purana jawab naye filter ko na dabaye
 const listRef=useRef(reviews);listRef.current=reviews;
 const summaryRef=useRef(summary);summaryRef.current=summary;
 const load=useCallback(async(nextPage:number,append:boolean,over:{sort?:string;filter?:number;search?:string;verifiedOnly?:boolean}={})=>{
  const seq=++loadSeq.current;setLoading(true);
  const s=over.sort??sort,f=over.filter??filter,sq=over.search??search,vo=over.verifiedOnly??verifiedOnly;
  try{const q=new URLSearchParams({productId,sort:s,page:String(nextPage),perPage:'10',...(f?{rating:String(f)}:{}),
    ...(sq.trim()?{q:sq.trim()}:{}),...(vo?{verified:'1'}:{})});
   const r=await shopperFetch(`/api/s/${encodeURIComponent(slug)}/reviews?${q}`);const d=await r.json().catch(()=>({}));
   if(seq!==loadSeq.current)return;
   // dec29-next70: ok lekin reviews list nahi — purani list mita kar
   // "koi review nahi" jhoot tha (string par page hi gir jata tha).
   if(r.ok&&d.ok===false)setLoadErr('Reviews taaza nahi hue — neeche purani list hai, ye taaza nahi hai. Thodi dair baad dobara try karein.');
   else if(r.ok&&!Array.isArray(d.reviews))setLoadErr('Reviews taaza nahi hue — neeche purani list hai, ye taaza nahi hai. Thodi dair baad dobara try karein.');
   else if(r.ok){const fresh=cleanReviews(d.reviews);
    // dec29-next75: khaali corrupt jawab purani list mita kar "pehla
    // review" kehta tha jab summary mein review thay; hasMore:'false'
    // par "Aur reviews" button bhi jhoot tha.
    if(!append&&!fresh.length&&!f&&!sq.trim()&&!vo&&listRef.current.length&&summaryRef.current.count>0){
     setLoadErr('Reviews taaza nahi hue — neeche purani list hai, ye taaza nahi hai. Thodi dair baad dobara try karein.');}
    else{setReviews(prev=>append?cleanReviews([...prev,...fresh]):fresh);
     if(d.summary&&typeof d.summary==='object')setSummary(cleanSummary(d.summary));
     setHasMore(d.hasMore===true);setPage(nextPage);setLoadErr('');}}
   // dec29-next61: har !ok internet nahi — 429/404 store-band/403 review-band naam se
   else setLoadErr(r.status===429?'Bohat zyada koshish ho gayi hai — reviews taaza nahi hue, neeche purani list hai. Kuch minute ruk kar dobara try karein.'
    :r.status===403?'Is store/product par review band hain — neeche purani list hai, naye review nahi aayenge.'
    :r.status===404?'Ye store/product link ab kaam nahi kar raha — reviews load nahi hue, neeche purani list hai.'
    :'Store ki taraf se masla hai — reviews load nahi hue, neeche purani list dikh rahi hai, ye taaza nahi hai. Thodi dair baad dobara try karein.');
  }catch{if(seq===loadSeq.current)setLoadErr('Internet ka masla hai — reviews load nahi hue, neeche purani list dikh rahi hai. Dobara try karein.')}
  finally{if(seq===loadSeq.current)setLoading(false)}},[slug,productId,sort,filter,search,verifiedOnly]);
 // dec29-next51: filter/sort/search SAFA karne par list purani filtered hi
 // rehti thi (default par wapas aane par load hi nahi hota tha).
 const booted=useRef(false);
 useEffect(()=>{if(!booted.current)return;load(1,false)},[sort,filter,verifiedOnly]); // eslint-disable-line
 useEffect(()=>{if(!booted.current){booted.current=true;return}
  const t=setTimeout(()=>load(1,false),400);return()=>clearTimeout(t)},[search]); // eslint-disable-line
 async function helpful(r:Rev){if(voted[r.id]){setVoteNote(r.id);return} // dec31-next121 vote ke baad button band khamosh tha
  if(shopperOffline()){setHelpErr('Internet band hai — vote nahi gaya, ginati nahi badli. Internet on karke dobara dabayein.');return} // dec30-next99: optimistic ginati jhoot thi
  setHelpErr('');
  const next={...voted,[r.id]:true};setVoted(next);
  try{localStorage.setItem(`storvia-helpful-${slug}`,JSON.stringify(next))}catch{}
  setReviews(prev=>prev.map(x=>x.id===r.id?{...x,helpfulCount:(x.helpfulCount||0)+1}:x));
  const undo=(m:string)=>{const back={...next};delete back[r.id];setVoted(back);
   try{localStorage.setItem(`storvia-helpful-${slug}`,JSON.stringify(back))}catch{}
   setReviews(prev=>prev.map(x=>x.id===r.id?{...x,helpfulCount:Math.max(0,(x.helpfulCount||1)-1)}:x));
   setHelpErr(m);};
  try{const res=await shopperFetch(`/api/s/${encodeURIComponent(slug)}/reviews`,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action:'helpful',reviewId:r.id})});
   const d=await res.json().catch(()=>({}));
   // dec29-next70: echo 99999 waisa hi lag jata tha — apna vote +1 hai,
   // is se bohat zyada jump tay nahi, optimistic ginati hi sach rakhein.
   if(res.ok&&typeof d.helpfulCount==='number'&&Number.isFinite(d.helpfulCount)
     &&d.helpfulCount>=0&&d.helpfulCount<=(r.helpfulCount||0)+50)
    setReviews(prev=>prev.map(x=>x.id===r.id?{...x,helpfulCount:Math.floor(d.helpfulCount)}:x));
   else if(res.ok)undo('Vote save hua ya nahi, tay nahi hai — ginati wapas kar di hai. Thodi dair baad dobara dabayein, dohra vote nahi hoga.'); // dec30-next80 ok:false
   else if(res.status===429){ // dec29-next51: vote is internet se pehle gin liya gaya — undo+dobara dabayein jhoot tha, har tap 429
    setReviews(prev=>prev.map(x=>x.id===r.id?{...x,helpfulCount:Math.max(0,(x.helpfulCount||1)-1)}:x));
    setHelpErr('Is internet se is review ka vote pehle hi gin liya gaya hai — dobara dabane ki zaroorat nahi.');}
   // dec29-next61: 404 par dobara dabana hamesha-fail tha; catch par vote
   // gin bhi sakta hai — tay jhoot nahi, dobara dabane par pehle-gina jawab milega
   else if(res.status===404)undo('Ye review ab nahi mil raha — vote nahi gaya, dobara dabane se bhi nahi jayega. Page dobara kholein.');
   else if(!res.ok)undo('Vote save nahi hua — store ki taraf se masla hai, thodi dair baad dobara dabayein.');
  }catch{undo('Connection toot gaya — vote gin bhi sakta hai aur nahi bhi. Dobara dabayein: gin liya gaya hoga to wahi bata diya jayega, dohra vote nahi hoga.')}}
 const [form,setForm]=useState({authorName:'',authorEmail:'',rating:5,title:'',body:''});
 const [hover,setHover]=useState(0);const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
 useShopperBfcache(()=>setBusy(false)); // dec30-next98
 // dec30-next93: lamba review likh kar call/app-switch/tab-reload ho
 // jaye to likha hua gum tha. Draft is phone par (email kabhi nahi),
 // 7 din had, kamyabi par saaf.
 const draftKey=`storvia-review-draft-${slug}-${productId}`;
 const [draftNote,setDraftNote]=useState('');const [draftErr,setDraftErr]=useState('');
 const [draftReady,setDraftReady]=useState(false);
 useEffect(()=>{const d=loadShopperDraft(draftKey,(raw:any)=>raw&&typeof raw==='object'
   ?{authorName:draftText(raw.authorName,10000),title:draftText(raw.title,10000),body:draftText(raw.body,10000), // dec31-next138 draft reload par kata nahi, warning dikhe
     rating:Number.isInteger(raw.rating)&&raw.rating>=1&&raw.rating<=5?raw.rating:5}:null);
  if(d){setForm(f=>({...f,...d}));setDraftNote('Aapka pichla likha review wapas aa gaya hai — is phone par saved tha. Email save nahi hota.')}
  setDraftReady(true)},[draftKey]);
 useEffect(()=>{if(!draftReady)return;
  const t=setTimeout(()=>{const d={authorName:form.authorName,title:form.title,body:form.body,rating:form.rating};
   if(!(d.authorName.trim()||d.title.trim()||d.body.trim())){clearShopperDraft(draftKey);setDraftErr('');return}
   setDraftErr(saveShopperDraft(draftKey,d)?''
    :'Likha hua is browser mein save nahi ho raha — page band ya app switch ho gaya to review dobara likhna hoga. Review yahin mukammal kar lein.')},500);
  return()=>clearTimeout(t)},[draftReady,draftKey,form.authorName,form.title,form.body,form.rating]);
 const showMsg=(m:string)=>{setMsg(m);revealShopperResult('rev-msg')};const showErr=(m:string)=>{setErr(m);revealShopperResult('rev-err')}; // dec30-next91
 // dec31-next138: Naam/Unwaan/Review maxLength se khamoshi se kat jata
 // tha — paste pura aaye, had se zyada ho to yahin naam se warning,
 // submit par review rukay (0 POST), kata review kabhi na lage.
 const overReview=overLongReviewText(form);
 const overReviewMsg=(o:NonNullable<typeof overReview>)=>`${o.label} bohat lamba hai — ${o.len} harf likhe hain, had ${o.max} hai, ${o.len-o.max} harf zyada. Itna lamba bheja to aakhir wala hissa kat jayega. ${o.hint[0].toUpperCase()+o.hint.slice(1)}.`;
 async function submit(e:React.FormEvent){e.preventDefault();if(busy)return;
  if(isBlankText(form.authorName)||cleanText(form.authorName).length<2){showErr('Naam khaali ya bohat chhota hai — apna naam likh kar review bhejein, kuch save nahi hua.');focusShopperField('rev-name');return}
  const overRevEmail=overLongEmail(form.authorEmail,254); // dec31-next147 optional email ki lambai poora review generic error mein rokti thi
  if(overRevEmail){showErr(overLongEmailMsg(form.authorEmail,overRevEmail,254,'Review nahi bheja gaya, likha hua yahin hai.','Email khaali chhor kar bhi review ja sakta hai (optional hai), ya apna chhota wala email likhein.'));focusShopperField('rev-email');return}
  if(!isBlankText(form.authorEmail)&&!shopperEmailOk(form.authorEmail)){showErr('Email theek nahi lag raha — maslan naam@gmail.com likhein, ya email khaali chhor dein (optional hai). Review abhi nahi bheja gaya, likha hua yahin hai.');focusShopperField('rev-email');return}
  if(isBlankText(form.body)||cleanText(form.body).length<3){showErr('Review khaali ya bohat chhota hai — cheez kaisi lagi, wo likh kar bhejein, kuch save nahi hua.');focusShopperField('rev-body');return}
  const overRev=overLongReviewText(form); // dec31-next138
  if(overRev){showErr(`${overReviewMsg(overRev)} Review nahi bheja gaya, paisay nahi katay.`);
   focusShopperField(overRev.id==='name'?'rev-name':overRev.id==='title'?'rev-title':'rev-body');return}
  if(shopperOffline()){showErr('Internet band hai — review nahi bheja gaya, likha hua yahin hai. Internet on karke dobara bhejein.');return} // dec30-next99
  setBusy(true);setErr('');setMsg('');
  try{const r=await shopperFetch(`/api/s/${encodeURIComponent(slug)}/reviews`,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({productId,...form,authorName:cleanText(form.authorName),authorEmail:cleanText(form.authorEmail),title:cleanText(form.title),body:cleanText(form.body)})});
   const d=await r.json().catch(()=>({}));
   if(r.ok&&d.ok===true){const pts=Number.isInteger(d.pointsAwarded)&&d.pointsAwarded>0&&d.pointsAwarded<=100000?d.pointsAwarded:0; // dec29-next75: verified:'false'/points -500 jhoot
    showMsg(d.status==='hidden'?'Shukriya! Aap ka review save ho gaya hai, lekin store ne isay abhi chhupaya hua hai — nazar nahi aayega. Store se rabta karein.'
     :d.status==='pending'?'Shukriya! Aap ka review store ki manzoori ke baad nazar aayega.'
     :d.verified===true?`Shukriya! Aap ka review Verified buyer badge ke saath lag gaya hai.${pts?` Aap ko ${pts} loyalty points mile hain.`:''}`:'Shukriya! Aap ka review mil gaya hai.');
    clearShopperDraft(draftKey);setDraftNote('');setDraftErr('');
    setForm({authorName:'',authorEmail:'',rating:5,title:'',body:''});
    setSort('newest');setFilter(0);setSearch('');setVerifiedOnly(false);await load(1,false,{sort:'newest',filter:0,search:'',verifiedOnly:false});router.refresh();}
   // dec29-next61: 403 review-band/404 store-band/5xx par naam-check jhoot tha
   else showErr(r.ok?'Review save hua ya nahi, tay nahi hai — likha hua yahin hai. Pehle list check karein, review na dikhe to dobara bhejein.':r.status===429?'Bohat zyada try ho gaya hai — thodi dair ruk kar dobara bhejein. Review abhi save nahi hua, likha hua yahin hai.'
     :r.status===403?'Is store/product par review band hain — review nahi bheja ja sakta, dobara bhejne se bhi nahi jayega. Likha hua yahin hai.'
     :r.status===404?'Ye store/product link ab kaam nahi kar raha — review nahi gaya. Sahi link se product khol kar bhejein, likha hua yahin hai.'
     :r.status>=500?'Store ki taraf se masla hai — review abhi save nahi hua, likha hua yahin hai. Thodi dair baad dobara bhejein.'
     :'Review nahi bheja ja saka — naam aur review check karke dobara try karein. Likha hua yahin hai, kuch save nahi hua.');}
  catch{showErr('Connection toot gaya — review save ho bhi sakta hai aur nahi bhi, likha hua yahin hai. Pehle page dobara khol kar list check karein; review na dikhe to dobara bhejein, dohra review na bhejein.')}finally{setBusy(false)}}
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
      <div style={{textAlign:'center'}}><div style={{fontSize:28,fontWeight:800}}>{summary.average.toFixed(1)}</div>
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
     <input dir="auto" className="input" style={{width:'auto',flex:1,minWidth:'min(180px,100%)',fontSize:16,minHeight:52}} type="search"
      name="review-search" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="search" placeholder="Reviews mein talash karein…" aria-label="Reviews mein talash karein" value={search}
      onChange={e=>setSearch(e.target.value)}/>
     <label className="row" style={{gap:6,cursor:'pointer',minHeight:52,alignItems:'center'}}>
      <input type="checkbox" style={{width:22,height:22}} checked={verifiedOnly} onChange={e=>setVerifiedOnly(e.target.checked)}/>
      Sirf verified khareedar</label>
    </div>
    {loadErr&&<div className="error" role="alert" style={{marginBottom:12}}>{loadErr}</div>}
    {helpErr&&<div className="error" role="alert" style={{marginBottom:12}}>{helpErr}</div>}
    {reviews.length===0?(loadErr?null:<p className="muted">{(()=>{ // dec29-next70: verified/filter khaali = "pehla review" jhoot tha jab reviews thay
      const parts=[search.trim()?`“${search.trim()}” talash`:'' ,filter?`${filter} star`:'',verifiedOnly?'verified khareedar':''].filter(Boolean);
      if(parts.length)return `${parts.join(' + ')} par koi review nahi mila${summary.count>0?` — kul ${summary.count} review hain, filter hata kar dekhein`:' — filter hata kar dekhein'}.`;
      return summary.count>0?'Reviews abhi is list mein nahi aaye — page dobara khol kar dekhein.':'Abhi koi review nahi hai. Pehla review aap likhein.'})()}</p>):
     reviews.map(r=><div className="card" key={r.id} style={{marginBottom:14}}>
      <span className="stars" aria-label={`5 mein se ${r.rating} star`}>{stars(r.rating)}</span>
      {r.title&&<b> {r.title}</b>}
      {r.verified&&<span className="pill" style={{marginLeft:8}}>✓ Verified khareedar</span>}
      <p>{r.body}</p>
      <p className="muted">— {r.authorName}{fmtDate(r.createdAt)?`, ${fmtDate(r.createdAt)}`:''}</p>
      {r.reply&&<div style={{borderLeft:'3px solid #84cc16',paddingLeft:12,margin:'10px 0'}}>
       <b>Store ka jawab</b>{r.replyAt&&fmtDate(r.replyAt)&&<span className="muted"> · {fmtDate(r.replyAt)}</span>}
       <p style={{margin:'4px 0'}}>{r.reply}</p></div>}
      <button type="button" className="btn secondary small" style={{minHeight:52,...(voted[r.id]?{opacity:.75}:{})}} aria-disabled={!!voted[r.id]}
       aria-pressed={!!voted[r.id]} onClick={()=>helpful(r)}>
       {voted[r.id]?'✓ Madad mili':'Ye review madadgar hai'}{(r.helpfulCount||0)>0?` (${r.helpfulCount})`:''}</button>
      {voteNote===r.id&&voted[r.id]&&<p role="status" style={{margin:'8px 0 0',fontSize:14,color:'#92400e',fontWeight:600,overflowWrap:'anywhere'}}>Aap ka vote is review par pehle hi gin liya gaya hai — dobara vote nahi hoga, ginati wahi {(r.helpfulCount||0)} hai. Paisay nahi katay.</p>}
      </div>)}
    {hasMore&&<button className="btn secondary" style={{minHeight:52}} disabled={loading} onClick={()=>load(page+1,true)}>
     {loading?'Load ho rahe hain…':'Aur reviews dekhein'}</button>}
   </div>
   <form className="card" noValidate onSubmit={submit} onKeyDown={blockEnterSubmit}>
    <h3 style={{marginTop:0}}>Apna review likhein</h3>
    {draftNote&&<p className="muted" role="status" style={{margin:'0 0 8px',fontSize:13}}>{draftNote}{' '}
     <button type="button" style={{background:'none',border:0,color:'#b91c1c',fontWeight:700,cursor:'pointer',minHeight:52,padding:'0 6px',textDecoration:'underline'}}
      onClick={()=>{clearShopperDraft(draftKey);setDraftNote('');setForm(f=>({authorName:'',authorEmail:f.authorEmail,rating:5,title:'',body:''}))}}>likha saaf karein</button></p>}
    {draftErr&&<p role="alert" style={{margin:'0 0 8px',color:'#b91c1c',fontWeight:600,fontSize:13}}>{draftErr}</p>}
    {reviewPoints>0&&<p className="muted">Verified khareedar ko manzoor review par {reviewPoints} loyalty points milte hain.</p>}
    {msg&&<div className="success" id="rev-msg" tabIndex={-1} role="status">{msg}</div>}{err&&<div className="error" id="rev-err" tabIndex={-1} role="alert">{err}</div>}
    <label>Aap ke star</label>
    <div className="row" role="radiogroup" aria-label="Star chunein" style={{gap:2,marginBottom:8}}>
     {[1,2,3,4,5].map(n=><button key={n} type="button" role="radio" aria-checked={form.rating===n}
       aria-label={`${n} star`} onMouseEnter={()=>setHover(n)} onMouseLeave={()=>setHover(0)}
       onClick={()=>setForm({...form,rating:n})}
       style={{background:'none',border:0,cursor:'pointer',fontSize:28,lineHeight:1,padding:8,minWidth:52,minHeight:52,
        color:(hover||form.rating)>=n?'#f59e0b':'#d6d3e0'}}>★</button>)}
     <span className="muted">{['','Bohat bura','Theek thaak','Acha','Bohat acha','Behtareen'][hover||form.rating]}</span></div>
    <div className="form-grid">
     <div><label htmlFor="rev-name">Naam</label><input dir="auto" id="rev-name" name="name" className="input sv138-long-input" required minLength={2} autoComplete="name" autoCapitalize="words" autoCorrect="off" spellCheck={false} enterKeyHint="next" style={{fontSize:16,minHeight:52}} value={form.authorName}
       onChange={e=>setForm({...form,authorName:e.target.value})}/>
       {overReview?.id==='name'&&<p role="alert" className="sv138-long-warn" style={{margin:'6px 0 0',fontSize:14,color:'#b45309',fontWeight:600}}>{overReviewMsg(overReview)} Paisay nahi katay.</p>}</div>
     <div><label>Email <span className="muted">(optional — sirf Verified badge ke liye, kabhi public nahi hoga)</span></label>
       <input id="rev-email" name="email" className="input" type="email" autoComplete="email" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next" style={{fontSize:16,minHeight:52}} value={form.authorEmail}
       onChange={e=>setForm({...form,authorEmail:cleanEmailPaste(e.target.value)})}/></div>
    </div>
    <label htmlFor="rev-title">Unwaan (optional)</label><input dir="auto" id="rev-title" name="title" autoCapitalize="sentences" autoCorrect="off" spellCheck={false} enterKeyHint="next" className="input sv138-long-input" style={{fontSize:16,minHeight:52}} value={form.title}
      onChange={e=>setForm({...form,title:e.target.value})}/>
    {overReview?.id==='title'&&<p role="alert" className="sv138-long-warn" style={{margin:'6px 0 0',fontSize:14,color:'#b45309',fontWeight:600}}>{overReviewMsg(overReview)} Paisay nahi katay.</p>}
    <label htmlFor="rev-body">Review</label><textarea dir="auto" id="rev-body" className="input sv138-long-input" rows={4} required minLength={3} style={{fontSize:16}}
      value={form.body} onChange={e=>setForm({...form,body:e.target.value})}/>
    {overReview?.id==='body'&&<p role="alert" className="sv138-long-warn" style={{margin:'6px 0 0',fontSize:14,color:'#b45309',fontWeight:600}}>{overReviewMsg(overReview)} Paisay nahi katay.</p>}
    <button className="btn" style={{marginTop:16,minHeight:52}} disabled={busy}>{busy?'Bhej rahe hain…':'Review bhejein'}</button>
   </form>
  </div></section>;
}
