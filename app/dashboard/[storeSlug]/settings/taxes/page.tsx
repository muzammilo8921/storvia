import {requireStore} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';
import {normalizeTaxSettings} from '@/lib/tax-settings';
import {TaxesSettings} from '@/components/settings-sections';
export const dynamic='force-dynamic';
export const metadata={title:'Taxes'}; // dec30-next99 own tab title (was layout default)
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 if(!['owner','admin'].includes(ctx.role))return <div><h1>Taxes</h1><p className="muted">Owner/admin only.</p></div>;
 return <div><h1>Taxes</h1>
  <TaxesSettings slug={storeSlug} initial={normalizeTaxSettings(parseJSON<any>(ctx.store.settings,{}))}/></div>;
}
