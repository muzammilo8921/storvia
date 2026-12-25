'use client';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {useEffect} from 'react';
/** Storefront 404 (FEATURE-PARITY §12 #55/#56): distinguishes missing page
 * inside a live store, offers search + shop/blog links, and beacons the
 * missing path to the seller's 404 monitor (Settings → Redirects). */
export function StoreNotFound(){
 const pathname=usePathname()||'';
 const m=pathname.match(/^\/s\/([a-z0-9-]+)(\/.*)?$/);
 const slug=m?.[1]||'';
 const rel=m?(m[2]||'/'):pathname;
 useEffect(()=>{
  if(!rel||rel==='/')return;
  fetch('/api/not-found',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({slug,path:rel,referrer:document.referrer||''}),keepalive:true}).catch(()=>{});
 },[slug,rel]);
 const base=slug?`/s/${slug}`:'';
 // Store home itself missing = the store does not exist: clean 404 with
 // no search/shop/blog links into a dead slug (app/s/not-found.tsx is the
 // primary boundary for this; this keeps any other path here honest too).
 if(!rel||rel==='/')return <div style={{width:'100%',maxWidth:640,margin:'40px auto',textAlign:'center',padding:'0 16px'}}>
  <p className="muted" style={{fontSize:14,letterSpacing:2}}>404</p>
  <h1>Store not found</h1>
  <p className="muted">This store link may be old or mistyped.</p>
  <div style={{marginTop:22}}><Link className="btn" href="/">Storvia home</Link></div>
 </div>;
 return <div style={{width:'100%',maxWidth:640,margin:'40px auto',textAlign:'center',padding:'0 16px'}}>
  <p className="muted" style={{fontSize:14,letterSpacing:2}}>404</p>
  <h1>This page could not be found</h1>
  <p className="muted">The link may be old, or the page may have moved. Search the store, or browse what is available.</p>
  <form method="get" action={`${base}/shop`} style={{display:'flex',gap:10,margin:'22px auto',maxWidth:480}}>
   <input className="input" type="search" name="q" placeholder="Search products…" aria-label="Search products"/>
   <button className="btn" type="submit">Search</button>
  </form>
  <div style={{display:'flex',gap:10,justifyContent:'center',flexWrap:'wrap'}}>
   <Link className="btn" href={base||'/'}>Store home</Link>
   <Link className="btn secondary" href={`${base}/shop`}>Shop</Link>
   <Link className="btn secondary" href={`${base}/blog`}>Blog</Link>
  </div>
 </div>;
}
