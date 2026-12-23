import {notFound} from 'next/navigation';
import {getStore} from '@/lib/store';import {hasApp} from '@/lib/apps';
import {WishlistViewFull} from '@/components/wishlist';
export const dynamic='force-dynamic';
export const metadata={title:'Wishlist',robots:{index:false,follow:false}};
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const store=await getStore(storeSlug);
 if(!store||!hasApp(store as any,'wishlist'))notFound();
 // Saved ids resolve client-side via /api/s/[slug]/wishlist (bounded),
 // instead of shipping the store's whole catalog in this page.
 return <div><h1>♥ Wishlist</h1><WishlistViewFull slug={storeSlug} currency={store.themeObj.currency||'Rs'}/></div>
}
