import {prisma} from './prisma';
import {deleteUpload} from './uploads';

/**
 * Media garbage collection (orphan cleanup for UploadedImage rows).
 *
 * Three classes, all conservative — a file is only deleted when it is
 * provably dead, because deleting a live storefront image is far worse
 * than keeping an orphan a few more weeks:
 *  1. status='pending' older than 1h: the Blob PUT crashed mid-upload;
 *     the row was reserved but never became ready/servable.
 *  2. status='quarantined' older than 30d: rejected bytes kept for
 *     inspection; after 30 days they only eat the store's quota.
 *  3. status='ready' older than 30d AND referenced nowhere: not in any
 *     product image/media/options, variant image, collection image/OG,
 *     page/blog body or OG image, store theme/sections/settings, draft
 *     themes, theme snapshots, or saved sections of that store. The 30d
 *     grace covers "uploaded, will attach to a product next week".
 * If any reference query for a store fails, that store's ready files are
 * skipped this run (never delete on unknown state). Blob objects are
 * deleted before/with the row; if the object delete fails the row is
 * kept so the next run retries (no untracked leaked objects).
 * Run daily from /api/cron/media-gc (CRON_SECRET-gated).
 */
export const MEDIA_GC_PENDING_MAX_MS=60*60_000;
export const MEDIA_GC_QUARANTINE_RETENTION_MS=30*24*3600_000;
export const MEDIA_GC_READY_GRACE_MS=30*24*3600_000;
/** Stranded delete claim (batch65): a crash/restore-failure between
 *  claim->'deleting' and row delete left the row in no GC class,
 *  eating quota forever and never servable. Reclaim after 1h (a live
 *  delete finishes in seconds), reference-checked like ready. */
export const MEDIA_GC_DELETING_MAX_MS=60*60_000;

type UploadRow={id:string;storeId:string;status:string;storage:string;url:string;ext:string;size:number;createdAt:Date};

/** Every text blob of a store that can contain an upload URL/id. */
async function storeReferenceText(storeId:string):Promise<string>{
 // Every field a seller/owner/shopper can paste an upload URL into.
 // The earlier list missed store.apps/description, digital-file/asset
 // delivery URLs, return-case photoUrl and the platform blog — an
 // image referenced only there was deleted as an "orphan" (and the
 // dashboard DELETE 409 guard had the same blind spot).
 const [store,products,variants,collections,pages,posts,themes,snapshots,sections,
  digitalFiles,digitalAssets,returnCases,platformPosts,announcements]=await Promise.all([
  prisma.store.findUnique({where:{id:storeId},select:{theme:true,sections:true,settings:true,apps:true,description:true,name:true}}),
  prisma.product.findMany({where:{storeId},select:{image:true,media:true,options:true,description:true,descriptionHtml:true,shortDescription:true,seoTitle:true,seoDescription:true}}),
  prisma.variant.findMany({where:{product:{storeId}},select:{image:true}}),
  prisma.collection.findMany({where:{storeId},select:{image:true,ogImage:true,description:true,seoTitle:true,seoDescription:true}}),
  (prisma as any).page.findMany({where:{storeId},select:{body:true,ogImage:true,seoTitle:true,seoDescription:true}}),
  (prisma as any).blogPost.findMany({where:{storeId},select:{body:true,image:true,ogImage:true,excerpt:true,seoTitle:true,seoDescription:true}}),
  (prisma as any).storeTheme.findMany({where:{storeId},select:{payload:true}}),
  (prisma as any).themeSnapshot.findMany({where:{storeId},select:{payload:true}}),
  (prisma as any).savedSection.findMany({where:{storeId},select:{section:true}}),
  (prisma as any).digitalFile.findMany({where:{storeId},select:{url:true,name:true}}),
  (prisma as any).digitalAsset.findMany({where:{storeId},select:{url:true,name:true}}),
  (prisma as any).returnCase.findMany({where:{storeId},select:{photoUrl:true}}),
  (prisma as any).platformPost.findMany({select:{body:true,image:true,excerpt:true}}),
  prisma.announcement.findMany({select:{title:true,body:true}}),
 ]);
 const parts:string[]=[store?.theme||'',store?.sections||'',store?.settings||'',
  (store as any)?.apps||'',store?.description||'',store?.name||''];
 for(const r of [...products,...variants,...collections,...pages,...posts,...themes,...snapshots,...sections,
  ...digitalFiles,...digitalAssets,...returnCases,...platformPosts,...announcements])
  for(const v of Object.values(r as any))if(typeof v==='string'&&v)parts.push(v);
 return parts.join('\n');
}

/** True when the upload's URL (or its /api/uploads/<id> path) appears in
 *  any reference source of its store. Used by the dashboard DELETE route
 *  (409 while in use) and by GC. Throws on query failure — callers must
 *  treat "unknown" as "in use". */
export async function isUploadReferenced(row:Pick<UploadRow,'id'|'storeId'|'url'|'ext'>,
 referenceText?:string):Promise<boolean>{
 const text=referenceText??await storeReferenceText(row.storeId);
 if(row.url&&text.includes(row.url))return true;
 if(text.includes(`/api/uploads/${row.id}.`))return true;
 // Bare id inside theme/section JSON (some editors store just the id):
 // a false positive only keeps the file longer — the safe direction.
 if(text.includes(row.id))return true;
 return false;
}

export type MediaGcResult={scanned:number;deletedPending:number;deletedQuarantined:number;
 deletedOrphaned:number;keptReferenced:number;keptBlobDeleteFailed:number;
 skippedStores:number;bytesFreed:number;dryRun:boolean;
 /** Candidate-list failure / per-row delete throw: cron honesty —
  *  these read as scanned=0 / silently-kept and recorded ok. */
 listFailed:boolean;deleteFailed:number;
 /** Deadline honesty (batch63): candidates not reached before the
  *  budget ran out. Sequential blob deletes (15s each) over up to
  *  3×limit rows had NO bound — the cron function was killed mid-run,
  *  no result recorded, and the same head rows retried forever. */
 deadlineExceeded:boolean;remaining:number;
 /** Rows whose status moved since listing (deleteUpload claim lost). */
 changedSkipped:number};

export async function collectOrphanedMedia(opts?:{dryRun?:boolean;limit?:number;now?:Date;deadlineMs?:number}):Promise<MediaGcResult>{
 const dryRun=!!opts?.dryRun,limit=Math.min(1000,Math.max(1,opts?.limit||200));
 const now=(opts?.now||new Date()).getTime();
 const deadline=Date.now()+Math.min(300_000,Math.max(1_000,opts?.deadlineMs??50_000));
 const out:MediaGcResult={scanned:0,deletedPending:0,deletedQuarantined:0,deletedOrphaned:0,
  keptReferenced:0,keptBlobDeleteFailed:0,skippedStores:0,bytesFreed:0,dryRun,listFailed:false,deleteFailed:0,
  deadlineExceeded:false,remaining:0,changedSkipped:0};
 // Per-class windows: one shared oldest-first take let >limit old
 // REFERENCED ready rows (kept every run, still oldest next run)
 // starve pending/quarantined cleanup and every younger orphan
 // forever. Ready also rotates its window by day so referenced rows
 // at the head cannot block the tail indefinitely.
 const sel={id:true,storeId:true,status:true,storage:true,url:true,ext:true,size:true,createdAt:true};
 const readyWhere={status:'ready',createdAt:{lt:new Date(now-MEDIA_GC_READY_GRACE_MS)}};
 const readyCount=await (prisma as any).uploadedImage.count({where:readyWhere})
  .catch((e:any)=>{out.listFailed=true;
   console.error('[media-gc] ready count failed:',e?.code||'',e instanceof Error?e.message:e);return 0});
 const readySkip=readyCount>limit?Math.floor(now/86400_000)*limit%readyCount:0;
 // Same day-rotation for pending/quarantined (batch63 stalled GC):
 // blob-delete-failed rows stay oldest, so a head of >limit failures
 // (e.g. legacy pending rows with no URL) starved every younger row
 // forever. Rotation lets younger rows through on later days; the
 // failed head is revisited when the window wraps.
 const rotateSkip=async(where:any)=>{
  const n=await (prisma as any).uploadedImage.count({where})
   .catch((e:any)=>{out.listFailed=true;
    console.error('[media-gc] candidate count failed:',e?.code||'',e instanceof Error?e.message:e);return 0});
  return n>limit?Math.floor(now/86400_000)*limit%n:0;};
 const pendingWhere={status:'pending',createdAt:{lt:new Date(now-MEDIA_GC_PENDING_MAX_MS)}};
 const quarantineWhere={status:'quarantined',createdAt:{lt:new Date(now-MEDIA_GC_QUARANTINE_RETENTION_MS)}};
 const deletingWhere={status:'deleting',createdAt:{lt:new Date(now-MEDIA_GC_DELETING_MAX_MS)}};
 const [pendingSkip,quarantineSkip,deletingSkip]=await Promise.all([rotateSkip(pendingWhere),rotateSkip(quarantineWhere),rotateSkip(deletingWhere)]);
 const [pending,quarantined,ready,deleting]=await Promise.all([
  (prisma as any).uploadedImage.findMany({where:pendingWhere,
   orderBy:{createdAt:'asc'},skip:pendingSkip,take:limit,select:sel}),
  (prisma as any).uploadedImage.findMany({where:quarantineWhere,
   orderBy:{createdAt:'asc'},skip:quarantineSkip,take:limit,select:sel}),
  (prisma as any).uploadedImage.findMany({where:readyWhere,
   orderBy:{createdAt:'asc'},skip:readySkip,take:limit,select:sel}),
  (prisma as any).uploadedImage.findMany({where:deletingWhere,
   orderBy:{createdAt:'asc'},skip:deletingSkip,take:limit,select:sel}),
 ]).catch((e:any)=>{out.listFailed=true;
  console.error('[media-gc] candidate query failed:',e?.code||'',e instanceof Error?e.message:e);return[[],[],[],[]]});
 // Listing itself counts against the budget (batch65): counts+pages
 // ran before any deadline check, so a slow list overran the cron
 // window and the run died unrecorded. Past budget: report, delete
 // nothing this run.
 if(Date.now()>deadline){out.deadlineExceeded=true;
  out.remaining=pending.length+quarantined.length+ready.length+deleting.length;
  out.scanned=out.remaining;
  console.error('[media-gc] deadline exceeded during listing:',out.remaining,'candidate(s) not reached');
  return out;}
 // Ready grouped by store so each store's reference scan is taken
 // immediately before its deletes (the old all-stores pre-scan left
 // a window where a seller re-attaching an old upload mid-run still
 // lost it to a stale "unreferenced" verdict).
 const readyByStore=new Map<string,UploadRow[]>();
 for(const row of ready as UploadRow[]){
  const g=readyByStore.get(row.storeId)||[];g.push(row);readyByStore.set(row.storeId,g);
 }
 const candidates:UploadRow[]=[...pending,...quarantined,...deleting,
  ...[...readyByStore.values()].flat()];
 out.scanned=candidates.length;
 const refText=new Map<string,string|null>();
 for(let i=0;i<candidates.length;i++){
  const row=candidates[i];
  if(Date.now()>deadline){out.deadlineExceeded=true;out.remaining=candidates.length-i;
   console.error('[media-gc] deadline exceeded:',out.remaining,'candidate(s) not reached');break}
  if(row.status==='ready'||row.status==='deleting'){ // deleting reclaim is reference-checked: prior status unknown
   if(!refText.has(row.storeId)){
    try{refText.set(row.storeId,await storeReferenceText(row.storeId))}
    catch(e){console.error('[media-gc] reference scan failed, skipping store:',row.storeId,e instanceof Error?e.message:e);
     refText.set(row.storeId,null);out.skippedStores++;}
   }
   // The reference scan itself is unbounded per store; if it ate
   // the budget, stop before deleting on a stale verdict.
   if(Date.now()>deadline){out.deadlineExceeded=true;out.remaining=candidates.length-i;
    console.error('[media-gc] deadline exceeded after reference scan:',out.remaining,'candidate(s) not reached');break}
   const text=refText.get(row.storeId);
   if(text==null)continue; // unknown -> keep
   if(await isUploadReferenced(row,text)){out.keptReferenced++;continue}
  }
  if(dryRun){
   if(row.status==='pending')out.deletedPending++;
   else if(row.status==='quarantined')out.deletedQuarantined++;
   else out.deletedOrphaned++;
   out.bytesFreed+=row.size||0;continue;
  }
  try{
   const {blobDeleted,skipped}=await deleteUpload(row,{keepRowOnBlobFailure:true,reclaimDeleting:row.status==='deleting',blobTimeoutMs:Math.max(1,deadline-Date.now())});
   if(skipped){out.changedSkipped++;continue}
   if(blobDeleted===false){out.keptBlobDeleteFailed++;continue}
   if(row.status==='pending')out.deletedPending++;
   else if(row.status==='quarantined')out.deletedQuarantined++;
   else out.deletedOrphaned++;
   out.bytesFreed+=row.size||0;
  }catch(e){
   out.deleteFailed++;
   console.error('[media-gc] delete failed:',row.id,e instanceof Error?e.message:e);
  }
 }
 return out;
}
