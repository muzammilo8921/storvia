import '../auth-glass.css';
import './login-white.css';
import {redirect} from 'next/navigation';
import {LoginForm} from '@/components/forms';
import {getUser} from '@/lib/auth';
import {privatePageMetadata} from '@/lib/seo';
import {parseAuthIntent,onboardingPath} from '@/lib/auth-intent';
import {safeInternalPath} from '@/lib/sanitize';
export const metadata=privatePageMetadata('Log in');
export default async function Page({searchParams}:{searchParams:Promise<{next?:string|string[];theme?:string|string[];plan?:string|string[]}>}){
 const sp=await searchParams;const intent=parseAuthIntent(sp);
 // Already signed in? Skip the form and go straight where they were headed
 // (same open-redirect guard as LoginForm's go(), plus no /login loop).
 const user=await getUser();
 if(user){
  if(user.role==='OWNER')redirect('/owner');
  if(intent.theme||intent.plan)redirect(onboardingPath(intent));
  redirect(safeInternalPath(sp.next));
 }
 return <main className="auth-glass login-white"><LoginForm intent={intent}/></main>
}
