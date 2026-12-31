import '../storefront-polish.css';
import {notFound} from 'next/navigation';
import {getStore} from '@/lib/store';
import {CustomerAccount} from '@/components/customer-account';
import {hasApp} from '@/lib/apps';
import {whatsappConfig} from '@/lib/whatsapp';
import {ShopperHelp} from '../shopper-help';
export const dynamic='force-dynamic';
export async function generateMetadata({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const store=await getStore(storeSlug);
 return {title:`Mera account — ${store?.name||'Store'}`,robots:{index:false,follow:false}};
}
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const store=await getStore(storeSlug);
 if(!store)notFound();
 return <><CustomerAccount slug={storeSlug} storeName={store.name}
  currency={store.themeObj.currency||(store.settingsObj as any).currency||'Rs'}
  wishlistEnabled={hasApp(store as any,'wishlist')} loyaltyEnabled={hasApp(store as any,'loyalty')}
  whatsappNumber={hasApp(store as any,'whatsapp')?whatsappConfig(store.settingsObj).number:''} codEnabled={(store.settingsObj as any)?.codEnabled===true}/><ShopperHelp slug={storeSlug} context="account / order" whatsappNumber={hasApp(store as any,'whatsapp')?whatsappConfig(store.settingsObj).number:''}/></>;
}
