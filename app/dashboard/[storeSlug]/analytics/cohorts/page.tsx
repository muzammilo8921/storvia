import Link from 'next/link';
import {redirect} from 'next/navigation';
import {requireStore} from '@/lib/auth';import {isOwnerAdmin} from '@/lib/tenant';
import {parseJSON,defaultSettings} from '@/lib/utils';
import {getStoreCustomerCohorts} from '@/lib/analytics-cohorts';
import {CohortHeatmap} from '@/components/analytics-cohorts';
export const dynamic='force-dynamic';
export default async function Page({params,searchParams}:
 {params:Promise<{storeSlug:string}>;searchParams:Promise<{months?:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);
 if(!ctx||!isOwnerAdmin(ctx.role))redirect(`/dashboard/${storeSlug}`);
 const settings={...defaultSettings,...parseJSON<any>(ctx.store.settings,{})};
 const report=await getStoreCustomerCohorts(ctx.store.id,(await searchParams).months);
 return <div>
  <p><Link href={`/dashboard/${storeSlug}/analytics`}>← Analytics</Link></p>
  <h1 style={{marginBottom:4}}>Customer cohorts</h1>
  <p className="muted" style={{margin:0}}>{ctx.store.name} · customers grouped by month of first order —
   see how many come back, and what each cohort is worth over time.</p>
  <CohortHeatmap report={report} actorLabel="Customers" currency={settings.currency}
   basePath={`/dashboard/${storeSlug}/analytics/cohorts`}
   csvPath={`/api/dashboard/${storeSlug}/analytics/cohorts`}/>
 </div>;
}
