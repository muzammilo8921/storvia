import {requireStore} from '@/lib/auth';import {parseStoreSettings,redactStoreSettings} from '@/lib/store-settings';import {StoreSettingsForm} from '@/components/store-settings-form';
import {MetaPixelConnect} from '@/components/meta-pixel-connect';import {hasApp} from '@/lib/apps';
export const dynamic='force-dynamic';
export const metadata={title:'Settings'}; // dec30-next99 own tab title (was layout default)
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 if(!['owner','admin'].includes(ctx.role))return <div><h1>Settings</h1><p className="muted">Store settings (payments, bank details, pixels) are owner/admin only. Ask the store owner if you need a change.</p></div>;
 return <div><h1>General</h1>
 <StoreSettingsForm slug={storeSlug} role={ctx.role} whatsappInstalled={hasApp(ctx.store as any,'whatsapp')} name={ctx.store.name} category={ctx.store.category} description={ctx.store.description}
  plan={(ctx.store as any).plan||'trial'} status={(ctx.store as any).status||'active'}
  initial={redactStoreSettings(parseStoreSettings(ctx.store.settings))}/>
<MetaPixelConnect slug={storeSlug}/></div>
}
