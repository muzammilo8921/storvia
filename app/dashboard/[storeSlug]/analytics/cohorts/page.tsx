import Link from 'next/link';
import {redirect} from 'next/navigation';
import {requireStore} from '@/lib/auth';import {isOwnerAdmin} from '@/lib/tenant';
import {parseJSON,defaultSettings} from '@/lib/utils';
import {getStoreCustomerCohorts} from '@/lib/analytics-cohorts';
import {CohortHeatmap} from '@/components/analytics-cohorts';
export const dynamic='force-dynamic';
export const metadata={title:'Customer cohorts'}; // dec30-next99 own tab title (was layout default)
export default async function Page({params,searchParams}:
 {params:Promise<{storeSlug:string}>;searchParams:Promise<{months?:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);
 if(!ctx||!isOwnerAdmin(ctx.role))redirect(`/dashboard/${storeSlug}`);
 const settings={...defaultSettings,...parseJSON<any>(ctx.store.settings,{})};
 const report=await getStoreCustomerCohorts(ctx.store.id,(await searchParams).months);
 return <div>
  <p><Link href={`/dashboard/${storeSlug}/analytics`} className="panel-back">← Analytics</Link></p>
  <h1 style={{marginBottom:4}}>Customer cohorts</h1>
  <p className="muted" style={{margin:0}}>{ctx.store.name} · by month of first order</p>
  <CohortHeatmap report={report} actorLabel="Customers" currency={settings.currency}
   basePath={`/dashboard/${storeSlug}/analytics/cohorts`}
   csvPath={`/api/dashboard/${storeSlug}/analytics/cohorts`}/>
 </div>;
}
