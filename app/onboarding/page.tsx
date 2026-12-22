import './onboarding.css';
import {redirect} from 'next/navigation';
import {prisma} from '@/lib/prisma';
import {getUser,isOwnerEmail} from '@/lib/auth';
import {Logo} from '@/components/ui';
import {OnboardingWizard} from '@/components/onboarding';
import {privatePageMetadata} from '@/lib/seo';
export const metadata=privatePageMetadata('Set up your store');
export const dynamic='force-dynamic';
export default async function Page(){
 const user=await getUser();
 if(!user)redirect('/login?next=/onboarding');
 if(user.role==='OWNER'||isOwnerEmail(user.email))redirect('/owner');
 const existingStores=await prisma.store.count({where:{ownerId:user.id}}).catch(()=>0);
 return <div className="ob-page">
  <div className="ob-orb ob-orb-a" aria-hidden="true"/><div className="ob-orb ob-orb-b" aria-hidden="true"/>
  <div className="ob-card">
   <div className="ob-head"><Logo/><h1>Create your store</h1><p>3 quick steps. Edit everything later.</p></div>
   <OnboardingWizard existingStores={existingStores}/>
  </div>
 </div>;
}
