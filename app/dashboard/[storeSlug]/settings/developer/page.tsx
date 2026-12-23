import {requireStore} from '@/lib/auth';import {isOwnerAdmin} from '@/lib/tenant';
import {SettingsNav} from '@/components/settings-nav';
import {DeveloperSettings} from '@/components/developer-settings';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const{storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 return <div><h1>Developer</h1><SettingsNav slug={storeSlug}/>
  {isOwnerAdmin(ctx.role)?<DeveloperSettings slug={storeSlug}/>
   :<div className="card" style={{marginTop:20,maxWidth:860}}>API keys and webhooks are owner/admin only.</div>}
 </div>;
}
