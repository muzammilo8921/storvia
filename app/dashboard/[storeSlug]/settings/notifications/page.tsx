import {requireStore} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';
import {notificationsFromSettings} from '@/lib/notifications-settings';
import {SettingsNav} from '@/components/settings-nav';
import {NotificationsSettings} from '@/components/settings-sections';
import {NotificationsCenter} from '@/components/notifications-center';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 if(!['owner','admin'].includes(ctx.role))return <div><h1>Notifications</h1><p className="muted">Owner/admin only.</p></div>;
 return <div><h1>Notifications</h1><SettingsNav slug={storeSlug}/>
  <NotificationsSettings slug={storeSlug} initial={notificationsFromSettings(parseJSON<any>(ctx.store.settings,{}))}/><NotificationsCenter slug={storeSlug}/></div>;
}
