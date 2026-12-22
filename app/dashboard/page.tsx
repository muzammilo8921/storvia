import Link from 'next/link';import {redirect} from 'next/navigation';
import {getUser,isOwnerUser} from '@/lib/auth';
import {Logo} from '@/components/ui';import {LogoutButton} from '@/components/forms';
import {getVisibleAnnouncements} from '@/lib/announcements';import {AnnouncementBanner} from '@/components/announcements';
import {getMyStores} from '@/lib/my-stores';import {MyStoresList} from '@/components/my-stores';
import {privatePageMetadata} from '@/lib/seo';
export const dynamic='force-dynamic';
/* Private seller page: noindex/nofollow (robots.txt already disallows
   /dashboard). Title is just "My stores" — the root template appends
   "· Storvia"; the old literal duplicated it ("My stores · Storvia · Storvia",
   the r2-072 gap). */
export const metadata=privatePageMetadata('My stores');
export default async function Page(){
 const user=await getUser();if(!user)redirect('/login');
 const owner=await isOwnerUser(user);if(owner)redirect('/owner');
 const stores=await getMyStores(user);
 const announcements=await getVisibleAnnouncements({isOwner:owner,hasStore:stores.length>0});
 return <div>
  <header className="header"><div className="container header-in"><Logo/><div className="row">{owner&&<Link className="btn small" href="/owner">Owner portal</Link>}<span className="muted">{user.email}</span><LogoutButton/></div></div></header>
  <div className="container" style={{paddingTop:44,paddingBottom:60}}>
   <div className="row between"><div><h1 style={{margin:0,letterSpacing:-1}}>Your stores</h1><p className="muted">Pick a store or create a new one.</p></div>
   <span className="row"><Link className="btn secondary" href="/support">Support</Link><Link className="btn" href="/onboarding">New store</Link></span></div>
   <AnnouncementBanner items={announcements}/>
   <MyStoresList stores={stores}/>
  </div>
 </div>
}
