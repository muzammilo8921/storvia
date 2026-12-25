import {requireStore} from '@/lib/auth';import {prisma} from '@/lib/prisma';
import {installedApps,hasApp} from '@/lib/apps';import {visibleCatalog} from '@/lib/owner-apps';
import {AppsGrid,AbandonedList} from '@/components/apps';
import {parseJSON,defaultSettings} from '@/lib/utils';
import {CountdownSettings} from '@/components/countdown-settings';import {countdownConfig} from '@/lib/countdown';
import {WhatsAppSettings} from '@/components/whatsapp-settings';import {whatsappConfig} from '@/lib/whatsapp';
import Link from 'next/link';import {redirect} from 'next/navigation';import {isOwnerAdmin} from '@/lib/tenant';import {FreeShippingBar} from '@/components/free-shipping-bar';import {freeShippingMisconfigured,money} from '@/lib/free-shipping';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx||!isOwnerAdmin(ctx.role))redirect(`/dashboard/${storeSlug}`);
 const installed=installedApps(ctx.store as any);
 const settings={...defaultSettings,...parseJSON<any>(ctx.store.settings,{})};
 const carts=hasApp(ctx.store as any,'abandoned')
  ?await prisma.abandonedCart.findMany({where:{storeId:ctx.store.id},orderBy:{createdAt:'desc'},take:50}).catch(()=>[]):[];
 return <div><h1>Apps</h1><p className="muted">Free on every plan.</p>
 <AppsGrid slug={storeSlug} catalog={await visibleCatalog()} installed={installed}/>
 {hasApp(ctx.store as any,'freeshipping')&&<div id="app-freeshipping" className="card" style={{marginTop:24,scrollMarginTop:90}}>
  <h3 style={{marginTop:0}}>Free Shipping Bar</h3>
  {freeShippingMisconfigured(true,settings.freeShippingOver)
   ?<div className="error">Installed, but not showing: your free-shipping threshold is off (0). Set &ldquo;Free shipping over&rdquo; in <Link href={`/dashboard/${storeSlug}/settings`} style={{fontWeight:700}}>Settings</Link> and the bar appears in cart &amp; checkout.</div>
   :<><p className="muted">Free over {money(settings.currency||'Rs',Number(settings.freeShippingOver))} · <Link href={`/dashboard/${storeSlug}/settings`} style={{fontWeight:700}}>Settings</Link></p>
   <FreeShippingBar total={Number(settings.freeShippingOver)*0.6} over={Number(settings.freeShippingOver)} currency={settings.currency||'Rs'}/></>}
 </div>}
 {hasApp(ctx.store as any,'countdown')&&<div id="app-countdown" style={{scrollMarginTop:90}}><CountdownSettings slug={storeSlug} initial={countdownConfig(settings)}/></div>}
 {hasApp(ctx.store as any,'whatsapp')&&<div id="app-whatsapp" style={{scrollMarginTop:90}}><WhatsAppSettings slug={storeSlug} initial={whatsappConfig(settings)} storeName={ctx.store.name}/></div>}
 {hasApp(ctx.store as any,'abandoned')&&<div id="app-abandoned" className="card" style={{marginTop:24,overflowX:'visible',scrollMarginTop:90}}>
  <h3 style={{marginTop:0}}>Abandoned carts</h3>
  <AbandonedList slug={storeSlug} carts={JSON.parse(JSON.stringify(carts))} currency={settings.currency}/>
 </div>}
 </div>
}
