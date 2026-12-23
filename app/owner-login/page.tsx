import './owner-login.css';
import {redirect} from 'next/navigation';
import {OwnerLoginForm} from '@/components/owner-login-form';
import {getUser} from '@/lib/auth';
import {privatePageMetadata} from '@/lib/seo';
export const metadata=privatePageMetadata('Owner login');
export const dynamic='force-dynamic';
export default async function Page(){
 // Already signed in as owner? Straight to the sidebar owner dashboard —
 // no intermediate page, ever.
 const user=await getUser();
 if(user&&(user.role==='OWNER'))redirect('/owner');
 return <OwnerLoginForm/>;
}
