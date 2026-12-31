import {requireStore} from '@/lib/auth';
import {parseStoreSettings} from '@/lib/store-settings';import {isOffValue} from '@/lib/validation';
import {normalizeZones,normalizePickupLocations,starterZones} from '@/lib/shipping-zones';
import {ShippingZonesEditor} from '@/components/shipping-zones-editor';
export const dynamic='force-dynamic';
export const metadata={title:'Shipping'}; // dec30-next99 own tab title (was layout default)
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 if(!['owner','admin'].includes(ctx.role))return <div><h1>Shipping</h1><p className="muted">Owner/admin only.</p></div>;
 // next129: normalized fee/threshold/currency; hidePaid uses the API/
 // checkout truth (!isOffValue) — "false"/0/"off" read hide-on here.
 const settings=parseStoreSettings(ctx.store.settings);
 const zones=normalizeZones(settings.shippingZones);
 return <div><h1>Shipping</h1>
  <p className="muted">Per-country fees live in Markets. Zones refine city rates in your default market.</p>
  <p style={{margin:'0 0 4px'}}><a className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/dashboard/${storeSlug}/settings/markets`}>Open Markets →</a></p>
  <ShippingZonesEditor slug={storeSlug} initial={zones} starter={zones.length?null:starterZones()}
   flatFee={settings.shippingFee} freeShippingOver={settings.freeShippingOver}
   pickupLocations={normalizePickupLocations(settings.pickupLocations)}
   shippingUncovered={(settings as any).shippingUncovered==='block'?'block':'flat'}
   shippingHidePaidWhenFree={!isOffValue((settings as any).shippingHidePaidWhenFree)}
   currency={settings.currency}/></div>;
}
