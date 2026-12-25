import './owner-login.css';
import {redirect} from 'next/navigation';
import {OwnerLoginForm} from '@/components/owner-login-form';
import {getUser} from '@/lib/auth';import {prisma} from '@/lib/prisma';
import {privatePageMetadata} from '@/lib/seo';
export const metadata=privatePageMetadata('Owner login');
export const dynamic='force-dynamic';
export default async function Page(){
 // Already signed in as owner? Straight to the sidebar owner dashboard —
 // no intermediate page, ever.
 const user=await getUser();
 if(user&&(user.role==='OWNER'))redirect('/owner');
 const anyOwner=await prisma.user.findFirst({where:{role:'OWNER'},select:{id:true}}).catch(()=>null);
 return <OwnerLoginForm showSetup={!anyOwner}/>;
}
