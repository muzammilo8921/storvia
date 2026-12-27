// Daily media GC: delete crashed pending uploads (>1h), old quarantined
// files (>30d) and ready uploads unreferenced anywhere for >30d
// (lib/media-gc.ts). CRON_SECRET-gated via lib/cron-auth, same pattern as
// every other /api/cron/* route. ?dryRun=1 reports without deleting.
import {NextResponse} from 'next/server';
import {collectOrphanedMedia} from '@/lib/media-gc';
import {sweepBlobPurgeMarkers} from '@/lib/store-delete';
import {cronAuthError} from '@/lib/cron-auth';
import {jsonRoute} from '@/lib/api-error';
import {recordCron} from '@/lib/cron-jobs';
export const dynamic='force-dynamic';
async function GETHandler(req:Request){
 const authError=cronAuthError(req);if(authError)return authError;
 const dryRun=new URL(req.url).searchParams.get('dryRun')==='1';
 const r=await collectOrphanedMedia({dryRun});
 // Deleted-store Blob purge markers: retry failed chunks daily so a
 // failed cleanup cannot leak CDN objects forever (never on dryRun).
 const blobPurge=dryRun?undefined:await sweepBlobPurgeMarkers().catch(()=>({markers:-1,purged:0,failed:1,undecryptable:0}));
 if(!dryRun)await recordCron('media-gc','ok',{...r,blobPurge});
 return NextResponse.json({ok:true,...r,blobPurge});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
