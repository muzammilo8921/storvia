// Agent 82 — Checkout settings page.
import {requireStore} from '@/lib/auth';
import {parseCheckoutSettings} from '@/lib/checkout-settings';
import {CheckoutSettingsForm} from '@/components/checkout-settings-form';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 return <div><h1>Checkout settings</h1>
  <p className="muted">Customer fields, discount/gift-card fields, consent checkboxes, order limits and checkout messages for {ctx.store.name}.</p>
  <CheckoutSettingsForm slug={storeSlug} initial={parseCheckoutSettings(ctx.store.settings)}/></div>;
}
