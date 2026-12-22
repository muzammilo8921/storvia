import {redirect} from 'next/navigation';
import {prisma} from '@/lib/prisma';
import {getUser} from '@/lib/auth';
import {Logo} from '@/components/ui';
import {OnboardingWizard} from '@/components/onboarding';
import {privatePageMetadata} from '@/lib/seo';
export const metadata=privatePageMetadata('Set up your store');

export const dynamic='force-dynamic';

export default async function Page(){
 const user=await getUser();
 if(!user)redirect('/login?next=/onboarding');
 const existingStores=await prisma.store.count({where:{ownerId:user.id}}).catch(()=>0);
 return <div className="auth-wrap"><div className="card auth-card" style={{maxWidth:680,background:'rgba(255,255,255,.82)',backdropFilter:'blur(14px)'}}>
  <Logo/><h1>Create your store</h1>
  <p className="muted">Three quick steps — your store, theme and starter products are saved to your account ({user.email}). Edit everything later.</p>
  <OnboardingWizard existingStores={existingStores}/>
 </div></div>;
}
