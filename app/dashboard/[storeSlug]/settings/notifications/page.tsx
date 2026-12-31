import {requireStore} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';
import {notificationsFromSettings} from '@/lib/notifications-settings';
import {NotificationsSettings} from '@/components/settings-sections';
import {NotificationsCenter} from '@/components/notifications-center';
export const dynamic='force-dynamic';
export const metadata={title:'Notifications'}; // dec30-next99 own tab title (was layout default)
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 if(!['owner','admin'].includes(ctx.role))return <div><h1>Notifications</h1><p className="muted">Owner/admin only.</p></div>;
 return <div><h1>Notifications</h1>
  <NotificationsSettings slug={storeSlug} initial={notificationsFromSettings(parseJSON<any>(ctx.store.settings,{}))}/><NotificationsCenter slug={storeSlug}/></div>;
}
