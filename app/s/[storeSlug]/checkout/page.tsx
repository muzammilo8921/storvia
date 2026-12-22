
import {notFound} from 'next/navigation';import {getStore} from '@/lib/store';import {CheckoutForm} from '@/components/storefront';import {hasApp} from '@/lib/apps';import {InitiateCheckoutEvent} from '@/components/pixels';import {parseCheckoutSettings} from '@/lib/checkout-settings';
import './checkout-glass.css';import {TrustBadges} from '@/components/trust-badges';
export const dynamic='force-dynamic';
export const metadata={title:'Checkout',robots:{index:false,follow:false}};
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const store=await getStore(storeSlug);if(!store)notFound();
 return <div className="sv-checkout"><InitiateCheckoutEvent slug={storeSlug} currency={store.themeObj.currency||'Rs'}/><h1>Checkout</h1><TrustBadges codEnabled={!!store.settingsObj.codEnabled} bankTransferEnabled={!!(store.settingsObj as any).bankTransferEnabled} trackHref={`/s/${storeSlug}/track`}/><CheckoutForm slug={storeSlug} currency={store.themeObj.currency||'Rs'} codEnabled={!!store.settingsObj.codEnabled} bankTransferEnabled={!!(store.settingsObj as any).bankTransferEnabled} bankDetails={String((store.settingsObj as any).bankDetails||'')} codFee={Number((store.settingsObj as any).codFee||0)} codMinOrder={Number((store.settingsObj as any).codMinOrder||0)} codMaxOrder={Number((store.settingsObj as any).codMaxOrder||0)} codInstructions={String((store.settingsObj as any).codInstructions||'')} abandonedApp={hasApp(store as any,'abandoned')} freeOver={hasApp(store as any,'freeshipping')?Number(store.settingsObj.freeShippingOver||0):undefined} accent={store.themeObj.accent} checkout={parseCheckoutSettings(store.settings)}/></div>
}
