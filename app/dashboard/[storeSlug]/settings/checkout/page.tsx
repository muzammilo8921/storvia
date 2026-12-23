// Agent 82 — Checkout settings page.
import {requireStore} from '@/lib/auth';
import {parseCheckoutSettings} from '@/lib/checkout-settings';
import {CheckoutSettingsForm} from '@/components/checkout-settings-form';
import {SettingsNav} from '@/components/settings-nav';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 if(!['owner','admin'].includes(ctx.role))return <div><h1>Checkout settings</h1><p className="muted">Checkout settings are owner/admin only.</p></div>;
 return <div><h1>Checkout</h1><SettingsNav slug={storeSlug}/>
  <CheckoutSettingsForm slug={storeSlug} initial={parseCheckoutSettings(ctx.store.settings)}/></div>;
}
