import {requireStore} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';
import {normalizeZones,normalizePickupLocations,starterZones} from '@/lib/shipping-zones';
import {ShippingZonesEditor} from '@/components/shipping-zones-editor';
import {SettingsNav} from '@/components/settings-nav';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 if(!['owner','admin'].includes(ctx.role))return <div><h1>Shipping</h1><p className="muted">Owner/admin only.</p></div>;
 const settings=parseJSON<any>(ctx.store.settings,{});
 const zones=normalizeZones(settings.shippingZones);
 return <div><h1>Shipping</h1><SettingsNav slug={storeSlug}/>
  <p className="muted">Per-country fees live in <a href={`/dashboard/${storeSlug}/settings/markets`}>Markets</a>. Zones refine city rates in your default market.</p>
  <ShippingZonesEditor slug={storeSlug} initial={zones} starter={zones.length?null:starterZones()}
   flatFee={Number(settings.shippingFee??250)} freeShippingOver={Number(settings.freeShippingOver??0)}
   pickupLocations={normalizePickupLocations(settings.pickupLocations)}
   shippingUncovered={settings.shippingUncovered==='block'?'block':'flat'}
   shippingHidePaidWhenFree={settings.shippingHidePaidWhenFree!==false}
   currency={String(settings.currency||'Rs')}/></div>;
}
