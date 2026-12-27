import {requireStore} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';
import {normalizeZones,normalizePickupLocations,starterZones} from '@/lib/shipping-zones';
import {ShippingZonesEditor} from '@/components/shipping-zones-editor';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 if(!['owner','admin'].includes(ctx.role))return <div><h1>Shipping</h1><p className="muted">Owner/admin only.</p></div>;
 const settings=parseJSON<any>(ctx.store.settings,{});
 const zones=normalizeZones(settings.shippingZones);
 return <div><h1>Shipping</h1>
  <p className="muted">Per-country fees live in Markets. Zones refine city rates in your default market.</p>
  <p style={{margin:'0 0 4px'}}><a className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/dashboard/${storeSlug}/settings/markets`}>Open Markets →</a></p>
  <ShippingZonesEditor slug={storeSlug} initial={zones} starter={zones.length?null:starterZones()}
   flatFee={Number(settings.shippingFee??250)} freeShippingOver={Number(settings.freeShippingOver??0)}
   pickupLocations={normalizePickupLocations(settings.pickupLocations)}
   shippingUncovered={settings.shippingUncovered==='block'?'block':'flat'}
   shippingHidePaidWhenFree={settings.shippingHidePaidWhenFree!==false}
   currency={String(settings.currency||'Rs')}/></div>;
}
