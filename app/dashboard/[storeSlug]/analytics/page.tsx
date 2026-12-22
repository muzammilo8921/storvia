import {redirect} from 'next/navigation';
import {requireStore} from '@/lib/auth';
import {parseJSON,defaultSettings} from '@/lib/utils';
import {getStoreAnalytics,parseRange} from '@/lib/store-analytics';
import {StoreAnalytics} from '@/components/store-analytics';
export const dynamic='force-dynamic';
export default async function Page({params,searchParams}:
 {params:Promise<{storeSlug:string}>;searchParams:Promise<{range?:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);
 if(!ctx)redirect('/dashboard');
 const range=parseRange((await searchParams).range);
 const settings={...defaultSettings,...parseJSON<any>(ctx.store.settings,{})};
 const a=await getStoreAnalytics(ctx.store.id,range);
 return <StoreAnalytics a={a} storeSlug={storeSlug} storeName={ctx.store.name} currency={settings.currency}/>;
}
