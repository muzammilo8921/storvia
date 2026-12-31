import '../auth-glass.css';
import './signup-white.css';
import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {SignupForm} from '@/components/forms';
import {getUser} from '@/lib/auth';
import {parseAuthIntent,onboardingPath} from '@/lib/auth-intent';
import {safeInternalPath} from '@/lib/sanitize';

export const metadata:Metadata={
  // No brand in the title: root template appends "· Storvia"
  // (was "Create your Storvia account · Storvia" in the tab).
  title:'Create your account',
  description:'Sign up for Storvia: free first month, no card needed. Create your store, pick a theme, and start taking COD orders.',
};

export default async function Page({searchParams}:{searchParams:Promise<{next?:string|string[];theme?:string|string[];plan?:string|string[]}>}){
 const sp=await searchParams;const intent=parseAuthIntent(sp);
 // Already signed in? Skip the form and go straight where they were headed
 // (same open-redirect guard as LoginForm's go(), plus no /signup or
 // /login bounce loop). getUser() only returns verified, non-suspended
 // users and null on any error, so unverified signups still see the form
 // and a DB hiccup never locks anyone out of it.
 const user=await getUser();
 if(user){
  if(user.role==='OWNER')redirect('/owner');
  if(intent.theme||intent.plan)redirect(onboardingPath(intent));
  redirect(safeInternalPath(sp.next));
 }
 return <main className="auth-glass signup-white"><SignupForm intent={intent}/></main>
}
