import {requireStore} from '@/lib/auth';
import {SettingsNav} from '@/components/settings-nav';
import {DomainSettings} from '@/components/domain-settings';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 if(!['owner','admin'].includes(ctx.role))return <div><h1>Domains</h1><p className="muted">Owner/admin only.</p></div>;
 return <div><h1>Domains</h1><SettingsNav slug={storeSlug}/>
  <DomainSettings slug={storeSlug}/></div>;
}
