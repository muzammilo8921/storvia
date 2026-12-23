import {requireStore} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';
import {marketsFromSettings} from '@/lib/markets';
import {connectedProviderIds} from '@/lib/payment-connections';
import {SettingsNav} from '@/components/settings-nav';
import {MarketsSettings} from '@/components/markets-payments-settings';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 if(!['owner','admin'].includes(ctx.role))return <div><h1>Markets</h1><p className="muted">Owner/admin only.</p></div>;
 const settings=parseJSON<any>(ctx.store.settings,{});
 const cfg=marketsFromSettings(settings);
 return <div><h1>Markets</h1><SettingsNav slug={storeSlug}/>
  <MarketsSettings slug={storeSlug} businessCountry={cfg.businessCountry} markets={cfg.markets}
   connected={await connectedProviderIds(ctx.store.id)}
   bankReady={!!String(settings.bankDetails||'').trim()}/></div>;
}
