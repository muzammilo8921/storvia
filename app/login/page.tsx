import '../auth-glass.css';
import './login-white.css';
import {redirect} from 'next/navigation';
import {LoginForm} from '@/components/forms';
import {getUser,isOwnerEmail} from '@/lib/auth';
import {privatePageMetadata} from '@/lib/seo';
export const metadata=privatePageMetadata('Log in');
export default async function Page({searchParams}:{searchParams:Promise<{next?:string|string[]}>}){
 // Already signed in? Skip the form and go straight where they were headed
 // (same open-redirect guard as LoginForm's go(), plus no /login loop).
 const user=await getUser();
 if(user){
  const next=(await searchParams).next;
  if(user.role==='OWNER'||isOwnerEmail(user.email))redirect('/owner');
  const target=typeof next==='string'&&next.startsWith('/')&&!next.startsWith('//')&&!next.startsWith('/\\')&&next!=='/login'&&!next.startsWith('/login?')&&!next.startsWith('/login/')?next:'/dashboard';
  redirect(target);
 }
 return <div className="auth-glass login-white"><LoginForm/></div>
}
