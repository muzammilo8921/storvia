'use client';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {useEffect} from 'react';
/** Storefront 404 (FEATURE-PARITY §12 #55/#56): distinguishes missing page
 * inside a live store, offers search + shop/blog links, and beacons the
 * missing path to the seller's 404 monitor (Settings → Redirects). */
export function StoreNotFound(){
 const pathname=usePathname()||'';
 const m=pathname.match(/^\/s\/([A-Za-z0-9_-]+)(\/.*)?$/); // dec30-next85 bare/underscore slug par links dead /shop jatay thay
 let slug=m?.[1]||'';try{slug=decodeURIComponent(slug)}catch{}slug=slug.slice(0,80);
 const rel=m?(m[2]||'/'):pathname;
 useEffect(()=>{
  if(!rel||rel==='/')return;
  fetch('/api/not-found',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({slug,path:rel.slice(0,300),referrer:(document.referrer||'').slice(0,300)}),keepalive:true}).catch(()=>{}); // dec30-next85 be-had beacon
 },[slug,rel]);
 const base=slug?`/s/${encodeURIComponent(slug)}`:'';
 // Store home itself missing = the store does not exist: clean 404 with
 // no search/shop/blog links into a dead slug (app/s/not-found.tsx is the
 // primary boundary for this; this keeps any other path here honest too).
 if(!rel||rel==='/')return <div style={{width:'100%',maxWidth:640,margin:'clamp(24px,8vw,40px) auto',textAlign:'center',padding:'0 16px'}}>
  <p className="muted" style={{fontSize:14,letterSpacing:2}}>404</p>
  <h1>Store nahi mila</h1>
  <p className="muted">Yeh store link purana hai ya ghalat likha gaya hai. Link dobara check kar lein.</p>
  <div style={{marginTop:22}}><Link className="btn" href="/" style={{minHeight:52,padding:'14px 22px'}}>Storvia home par jayein</Link></div>
 </div>;
 return <div style={{width:'100%',maxWidth:640,margin:'40px auto',textAlign:'center',padding:'0 16px'}}>
  <p className="muted" style={{fontSize:14,letterSpacing:2}}>404</p>
  <h1>Yeh page nahi mila</h1>
  <p className="muted">Link purana ho sakta hai ya page hat gaya hai. Neeche product talash karein, ya store mein jo available hai wo dekhein. Agar order ke liye aaye hain to order track bhi kar sakte hain.</p>
  <form method="get" action={`${base}/shop`} style={{display:'flex',gap:10,margin:'22px auto',maxWidth:480,flexWrap:'wrap'}}>
   <input className="input" type="search" name="q" maxLength={100} placeholder="Product likhein — kurta, shoes…" aria-label="Product talash karein" enterKeyHint="search" style={{flex:'1 1 200px',minWidth:0,width:'auto',minHeight:52,fontSize:16}}/>
   <button className="btn" type="submit" style={{minHeight:52,padding:'14px 22px',flex:'1 1 120px',justifyContent:'center'}}>Talash karein</button>
  </form>
  <div style={{display:'flex',gap:10,justifyContent:'center',flexWrap:'wrap'}}>
   <Link className="btn" href={base||'/'} style={{minHeight:52,padding:'14px 22px'}}>Store home</Link>
   <Link className="btn secondary" href={`${base}/shop`} style={{minHeight:52,padding:'14px 22px'}}>Sab cheezein dekhein</Link>
   <Link className="btn secondary" href={`${base}/blog`} style={{minHeight:52,padding:'14px 22px'}}>Blog</Link>
   <Link className="btn secondary" href={`${base}/track`} style={{minHeight:52,padding:'14px 22px'}}>Order track karein</Link>
  </div>
 </div>;
}
