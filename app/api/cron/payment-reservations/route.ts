// Release expired online-payment reservations (stock/discount/gift/
// loyalty restored). Lazy sweeps in checkout/retry cover the gaps between
// cron runs; this is the backstop for stores with no new checkouts.
import {NextResponse} from 'next/server';
import {cronAuthError} from '@/lib/cron-auth';
import {releaseExpiredReservations} from '@/lib/payment-reservation';
import {recordCron,runCronJob} from '@/lib/cron-jobs';
import {jsonRoute} from '@/lib/api-error';
export const dynamic='force-dynamic';
async function GETHandler(req:Request){
 const authError=cronAuthError(req);if(authError)return authError;
 return runCronJob('payment-reservations',async()=>{
 let released=0;
 const stats:{listFailed:boolean;failed:number;deadlineExceeded?:boolean;remaining?:number}={listFailed:false,failed:0};
 // One total budget across batches (batch65): 10x100 sequential
 // releases overran the function window and died unrecorded.
 const started=Date.now();
 for(let i=0;i<10;i++){
  const left=50_000-(Date.now()-started);
  if(left<1_000){stats.deadlineExceeded=true;break}
  const n=await releaseExpiredReservations({limit:100,stats,deadlineMs:left});
  released+=n;
  if(n<100||stats.listFailed||stats.deadlineExceeded)break;
 }
 // Honesty: a list failure read as released=0 and recorded ok, so the
 // backstop could be dead while the owner panel showed a healthy run.
 let partial=stats.listFailed||stats.failed>0||!!stats.deadlineExceeded;
 if(!await recordCron('payment-reservations',partial?'partial':'ok',
  {released,listFailed:stats.listFailed,failed:stats.failed,deadlineExceeded:!!stats.deadlineExceeded,remaining:stats.remaining||0}))partial=true;
 return NextResponse.json({ok:!partial,released,
  listFailed:stats.listFailed,failed:stats.failed,deadlineExceeded:!!stats.deadlineExceeded,remaining:stats.remaining||0},{status:partial?500:200});
});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
