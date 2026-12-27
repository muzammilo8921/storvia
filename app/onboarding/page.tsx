import './onboarding.css';
import {redirect} from 'next/navigation';
import {prisma} from '@/lib/prisma';
import {getUser} from '@/lib/auth';
import {Logo} from '@/components/ui';
import {OnboardingWizard} from '@/components/onboarding';
import {privatePageMetadata} from '@/lib/seo';
import {parseAuthIntent,intentQuery} from '@/lib/auth-intent';
export const metadata=privatePageMetadata('Apni store banayein');
export const dynamic='force-dynamic';
export default async function Page({searchParams}:{searchParams:Promise<{theme?:string|string[];plan?:string|string[]}>}){
 const intent=parseAuthIntent(await searchParams);
 const user=await getUser();
 if(!user)redirect(`/login?next=${encodeURIComponent('/onboarding'+intentQuery(intent))}${intentQuery(intent).replace('?','&')}`);
 if(user.role==='OWNER')redirect('/owner');
 const existing=await prisma.store.findFirst({where:{ownerId:user.id},select:{slug:true},orderBy:{createdAt:'asc'}}).catch(()=>null);
 const existingStores=existing?1:0;
 return <div className="ob-page">
  <div className="ob-orb ob-orb-a" aria-hidden="true"/><div className="ob-orb ob-orb-b" aria-hidden="true"/>
  <div className="ob-card">
   <div className="ob-head"><Logo/><h1>Apni store banayein</h1><p>Sirf 3 asaan step. Sab kuch baad mein bhi badal sakte hain.</p></div>
   <OnboardingWizard existingStores={existingStores} existingSlug={existing?.slug||''} intent={intent}/>
  </div>
 </div>;
}
