import {redirect} from 'next/navigation';
import {requireStore} from '@/lib/auth';import {isOwnerAdmin} from '@/lib/tenant';
import {parseJSON,defaultSettings} from '@/lib/utils';
import {getStoreAnalytics,parseRange,parseCompare} from '@/lib/store-analytics';
import {StoreAnalytics} from '@/components/store-analytics';
export const dynamic='force-dynamic';
export const metadata={title:'Analytics'}; // dec30-next99 own tab title (was layout default)
export default async function Page({params,searchParams}:
 {params:Promise<{storeSlug:string}>;
  searchParams:Promise<{range?:string;compare?:string;from?:string;to?:string;sort?:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);
 if(!ctx||!isOwnerAdmin(ctx.role))redirect(`/dashboard/${storeSlug}`);
 const sp=await searchParams;
 const range=parseRange(sp.range);
 const settings={...defaultSettings,...parseJSON<any>(ctx.store.settings,{})};
 const a=await getStoreAnalytics(ctx.store.id,range,{
  compare:parseCompare(sp.compare),from:sp.from,to:sp.to,
  sort:sp.sort==='units'?'units':'revenue'});
 return <StoreAnalytics a={a} storeSlug={storeSlug} storeName={ctx.store.name} currency={settings.currency}/>;
}
