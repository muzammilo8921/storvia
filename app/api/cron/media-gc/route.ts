// Daily media GC: delete crashed pending uploads (>1h), old quarantined
// files (>30d) and ready uploads unreferenced anywhere for >30d
// (lib/media-gc.ts). CRON_SECRET-gated via lib/cron-auth, same pattern as
// every other /api/cron/* route. ?dryRun=1 reports without deleting.
import {NextResponse} from 'next/server';
import {collectOrphanedMedia} from '@/lib/media-gc';
import {sweepBlobPurgeMarkers} from '@/lib/store-delete';
import {cronAuthError} from '@/lib/cron-auth';
import {jsonRoute} from '@/lib/api-error';
import {recordCron,runCronJob} from '@/lib/cron-jobs';
export const dynamic='force-dynamic';
async function GETHandler(req:Request){
 const authError=cronAuthError(req);if(authError)return authError;
 const dryRun=new URL(req.url).searchParams.get('dryRun')==='1';
 return runCronJob('media-gc',async()=>{
 const started=Date.now(); // batch64 one total budget (was GC 50s + sweep 120s)
 const r=await collectOrphanedMedia({dryRun,deadlineMs:40_000});
 // Deleted-store Blob purge markers: retry failed chunks daily so a
 // failed cleanup cannot leak CDN objects forever (never on dryRun).
 const blobPurge=dryRun?undefined:await sweepBlobPurgeMarkers({deadlineMs:Math.max(1_000,55_000-(Date.now()-started))})
  .catch((e:any)=>{console.error('[cron/media-gc] blob sweep failed:',e?.code||'',e instanceof Error?e.message:e);
   return{markers:-1,purged:0,failed:1,undecryptable:0,listFailed:true}});
 let partial=!dryRun&&!!(blobPurge&&(blobPurge.failed||blobPurge.undecryptable||blobPurge.listFailed)
  ||r.keptBlobDeleteFailed||r.skippedStores||r.listFailed||r.deleteFailed||r.deadlineExceeded);
 if(!dryRun&&!await recordCron('media-gc',partial?'partial':'ok',{...r,blobPurge}))partial=true;
 return NextResponse.json({ok:!partial,...r,blobPurge},{status:partial?500:200});
},!dryRun);
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
