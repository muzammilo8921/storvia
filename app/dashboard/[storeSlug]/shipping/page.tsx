import {requireStore} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';
import {normalizeZones,normalizePickupLocations,starterZones} from '@/lib/shipping-zones';
import {ShippingZonesEditor} from '@/components/shipping-zones-editor';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 const settings=parseJSON<any>(ctx.store.settings,{});
 const zones=normalizeZones(settings.shippingZones);
 return <div><h1>Shipping zones &amp; rates</h1>
  <p className="muted">Charge different delivery prices by city/country, with free-shipping thresholds and delivery estimates per rate.</p>
  <ShippingZonesEditor slug={storeSlug} initial={zones} starter={zones.length?null:starterZones()}
   flatFee={Number(settings.shippingFee??250)} freeShippingOver={Number(settings.freeShippingOver??0)}
   pickupLocations={normalizePickupLocations(settings.pickupLocations)}
   shippingUncovered={settings.shippingUncovered==='block'?'block':'flat'}
   shippingHidePaidWhenFree={settings.shippingHidePaidWhenFree!==false}
   currency={String(settings.currency||'Rs')}/></div>;
}
