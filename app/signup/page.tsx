import '../auth-glass.css';
import './signup-white.css';
import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {SignupForm} from '@/components/forms';
import {getUser} from '@/lib/auth';

export const metadata:Metadata={
  title:'Create your Storvia account',
  description:'Sign up for Storvia and start selling in minutes — create your store, pick a theme, and take your first order.',
};

export default async function Page({searchParams}:{searchParams:Promise<{next?:string|string[]}>}){
 // Already signed in? Skip the form and go straight where they were headed
 // (same open-redirect guard as LoginForm's go(), plus no /signup or
 // /login bounce loop). getUser() only returns verified, non-suspended
 // users and null on any error, so unverified signups still see the form
 // and a DB hiccup never locks anyone out of it.
 const user=await getUser();
 if(user){
  const next=(await searchParams).next;
  const target=typeof next==='string'&&next.startsWith('/')&&!next.startsWith('//')&&!next.startsWith('/\\')&&next!=='/signup'&&!next.startsWith('/signup?')&&!next.startsWith('/signup/')&&next!=='/login'&&!next.startsWith('/login?')&&!next.startsWith('/login/')?next:'/dashboard';
  redirect(target);
 }
 return <div className="auth-glass signup-white"><SignupForm/></div>
}
