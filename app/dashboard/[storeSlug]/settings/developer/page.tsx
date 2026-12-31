import {requireStore} from '@/lib/auth';import {isOwnerAdmin} from '@/lib/tenant';
import {DeveloperSettings} from '@/components/developer-settings';
export const dynamic='force-dynamic';
export const metadata={title:'Developer'}; // dec30-next99 own tab title (was layout default)
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const{storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 return <div><h1>Developer</h1>
  {isOwnerAdmin(ctx.role)?<DeveloperSettings slug={storeSlug}/>
   :<div className="card" style={{marginTop:20}}>API keys and order updates are owner/admin only.</div>}
 </div>;
}
