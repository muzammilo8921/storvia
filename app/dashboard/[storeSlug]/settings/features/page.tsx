import {requireStore} from '@/lib/auth';
import {FeatureCenter} from '@/components/feature-center';
export const dynamic='force-dynamic';
export default async function Page({params,searchParams}:{params:Promise<{storeSlug:string}>;searchParams:Promise<{cat?:string}>}){
 const {storeSlug}=await params; const sp=await searchParams;
 const ctx=await requireStore(storeSlug); if(!ctx)return null;
 return <div><h1>Features</h1><FeatureCenter audience="seller" slug={storeSlug} initialCat={sp.cat||'all'}/></div>;
}
