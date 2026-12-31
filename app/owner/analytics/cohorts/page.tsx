import Link from 'next/link';
import {getPlatformSellerCohorts} from '@/lib/analytics-cohorts';
import {CohortHeatmap} from '@/components/analytics-cohorts';
export const dynamic='force-dynamic';
export const metadata={title:'Seller cohorts'}; // dec30-next99 own tab title (was layout default)
/** Owner-only (guarded by app/owner/layout.tsx requireOwner). */
export default async function Page({searchParams}:{searchParams:Promise<{months?:string}>}){
 const report=await getPlatformSellerCohorts((await searchParams).months);
 return <div>
  <p><Link href="/owner/analytics" className="panel-back">← Platform analytics</Link></p>
  <h1 style={{marginBottom:4}}>Seller cohorts</h1>
  <p className="muted" style={{margin:0}}>Sellers grouped by signup month. Active = created a store
   or received a counted order that month; LTV = net revenue their stores earned per seller, per currency.</p>
  <CohortHeatmap report={report} actorLabel="Sellers"
   basePath="/owner/analytics/cohorts" csvPath="/api/owner/analytics/cohorts"/>
 </div>;
}
