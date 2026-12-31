import {requireStore} from '@/lib/auth';
import {DomainSettings} from '@/components/domain-settings';
export const dynamic='force-dynamic';
export const metadata={title:'Domains'}; // dec30-next99 own tab title (was layout default)
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 if(!['owner','admin'].includes(ctx.role))return <div><h1>Domains</h1><p className="muted">Owner/admin only.</p></div>;
 return <div><h1>Domains</h1>
  <DomainSettings slug={storeSlug}/></div>;
}
