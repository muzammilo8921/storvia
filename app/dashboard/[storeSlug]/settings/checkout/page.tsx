// Agent 82 — Checkout settings page.
import {requireStore} from '@/lib/auth';
import {parseCheckoutSettings} from '@/lib/checkout-settings';
import {CheckoutSettingsForm} from '@/components/checkout-settings-form';
export const dynamic='force-dynamic';
export const metadata={title:'Checkout settings'}; // dec30-next99 own tab title (was layout default)
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 if(!['owner','admin'].includes(ctx.role))return <div><h1>Checkout settings</h1><p className="muted">Checkout settings are owner/admin only.</p></div>;
 return <div><h1>Checkout</h1>
  <CheckoutSettingsForm slug={storeSlug} initial={parseCheckoutSettings(ctx.store.settings)}/></div>;
}
