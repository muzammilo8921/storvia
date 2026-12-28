import '../storefront-polish.css';

import {notFound} from 'next/navigation';import {getStore} from '@/lib/store';import {CartView} from '@/components/storefront';import {hasApp} from '@/lib/apps';import {parseCheckoutSettings} from '@/lib/checkout-settings';import {whatsappConfig} from '@/lib/whatsapp';import {ShopperHelp} from '../shopper-help';
export const dynamic='force-dynamic';
export const metadata={title:'Cart',robots:{index:false,follow:false}};
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const store=await getStore(storeSlug);if(!store)notFound();
 return <div><h1>Cart <span className="muted" style={{fontSize:18,fontWeight:600}}>(Tokri)</span></h1><CartView slug={storeSlug} currency={store.themeObj.currency||'Rs'} accent={store.themeObj.accent} freeOver={hasApp(store as any,'freeshipping')?Number(store.settingsObj.freeShippingOver||0):undefined} showCartNote={parseCheckoutSettings(store.settings).showCartNote} minOrderAmount={Number(store.settingsObj.minOrderAmount||0)}/><ShopperHelp slug={storeSlug} context="cart" whatsappNumber={hasApp(store as any,'whatsapp')?whatsappConfig(store.settingsObj).number:''}/></div>
}
