import Link from 'next/link';
import {requireStore} from '@/lib/auth';
import {FeatureCenter} from '@/components/feature-center';
export const dynamic='force-dynamic';
export default async function Page({params,searchParams}:{params:Promise<{storeSlug:string}>;searchParams:Promise<{cat?:string;q?:string;f?:string}>}){
 const {storeSlug}=await params; const sp=await searchParams;
 const ctx=await requireStore(storeSlug);
 // Never a blank page: session/access can lapse between layout and page.
 if(!ctx)return <div className="card" role="alert" style={{padding:20,maxWidth:560}}>
  <h1 style={{marginTop:0}}>Features</h1>
  <p><b>Ye page abhi nahi khul raha.</b> Login khatam ho gaya hai ya is store ki access nahi hai.
  Aapka data safe hai — dobara login karke Features kholein.</p>
  <p style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:0}}>
   <Link className="btn" style={{minHeight:48,display:'inline-flex',alignItems:'center'}} href="/login">Login again</Link>
   <Link className="btn secondary" style={{minHeight:48,display:'inline-flex',alignItems:'center'}} href="/dashboard">My stores</Link>
  </p></div>;
 return <div><h1>Features</h1><FeatureCenter audience="seller" slug={storeSlug} initialCat={sp.cat||'all'} initialQ={sp.q||''} initialFeature={sp.f||''}/></div>;
}
