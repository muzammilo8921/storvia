import {notFound} from 'next/navigation';
import {getStore} from '@/lib/store';import {hasApp} from '@/lib/apps';
import {WishlistViewFull} from '@/components/wishlist';
export const dynamic='force-dynamic';
export const metadata={title:'Meri pasandeeda (Wishlist)',robots:{index:false,follow:false}};
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const store=await getStore(storeSlug);
 if(!store||!hasApp(store as any,'wishlist'))notFound();
 // Saved ids resolve client-side via /api/s/[slug]/wishlist (bounded),
 // instead of shipping the store's whole catalog in this page.
 return <div className="sv-wishlist"><h1>♥ Meri pasandeeda</h1><p className="muted" style={{marginTop:-8}}>Save ki hui cheezein — qeemat kam ho to yahin nazar aayega. {store.settingsObj.codEnabled?'Cart mein daal kar COD par order kar lein — aam cheezon par email lazmi nahi, download/membership/subscription ke liye email chahiye hoga.':'Cart mein daal kar order kar lein — is store par COD nahi hai, payment bank / online hogi aur email chahiye hoga.'}</p><WishlistViewFull slug={storeSlug} currency={store.themeObj.currency||'Rs'}/></div>
}
