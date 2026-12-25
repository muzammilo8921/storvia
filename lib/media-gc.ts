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

type UploadRow={id:string;storeId:string;status:string;storage:string;url:string;ext:string;size:number;createdAt:Date};

/** Every text blob of a store that can contain an upload URL/id. */
async function storeReferenceText(storeId:string):Promise<string>{
 const [store,products,variants,collections,pages,posts,themes,snapshots,sections]=await Promise.all([
  prisma.store.findUnique({where:{id:storeId},select:{theme:true,sections:true,settings:true}}),
  prisma.product.findMany({where:{storeId},select:{image:true,media:true,options:true,description:true,descriptionHtml:true}}),
  prisma.variant.findMany({where:{product:{storeId}},select:{image:true}}),
  prisma.collection.findMany({where:{storeId},select:{image:true,ogImage:true,description:true}}),
  (prisma as any).page.findMany({where:{storeId},select:{body:true,ogImage:true}}),
  (prisma as any).blogPost.findMany({where:{storeId},select:{body:true,image:true,ogImage:true}}),
  (prisma as any).storeTheme.findMany({where:{storeId},select:{payload:true}}),
  (prisma as any).themeSnapshot.findMany({where:{storeId},select:{payload:true}}),
  (prisma as any).savedSection.findMany({where:{storeId},select:{section:true}}),
 ]);
 const parts:string[]=[store?.theme||'',store?.sections||'',store?.settings||''];
 for(const r of [...products,...variants,...collections,...pages,...posts,...themes,...snapshots,...sections])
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
 skippedStores:number;bytesFreed:number;dryRun:boolean};

export async function collectOrphanedMedia(opts?:{dryRun?:boolean;limit?:number;now?:Date}):Promise<MediaGcResult>{
 const dryRun=!!opts?.dryRun,limit=Math.min(1000,Math.max(1,opts?.limit||200));
 const now=(opts?.now||new Date()).getTime();
 const out:MediaGcResult={scanned:0,deletedPending:0,deletedQuarantined:0,deletedOrphaned:0,
  keptReferenced:0,keptBlobDeleteFailed:0,skippedStores:0,bytesFreed:0,dryRun};
 const candidates:UploadRow[]=await (prisma as any).uploadedImage.findMany({
  where:{OR:[
   {status:'pending',createdAt:{lt:new Date(now-MEDIA_GC_PENDING_MAX_MS)}},
   {status:'quarantined',createdAt:{lt:new Date(now-MEDIA_GC_QUARANTINE_RETENTION_MS)}},
   {status:'ready',createdAt:{lt:new Date(now-MEDIA_GC_READY_GRACE_MS)}},
  ]},
  orderBy:{createdAt:'asc'},take:limit,
  select:{id:true,storeId:true,status:true,storage:true,url:true,ext:true,size:true,createdAt:true},
 }).catch((e:any)=>{console.error('[media-gc] candidate query failed:',e instanceof Error?e.message:e);return[]});
 out.scanned=candidates.length;
 // Reference text once per store (only stores with ready candidates).
 const refText=new Map<string,string|null>();
 for(const row of candidates){
  if(row.status==='ready'&&!refText.has(row.storeId)){
   try{refText.set(row.storeId,await storeReferenceText(row.storeId))}
   catch(e){console.error('[media-gc] reference scan failed, skipping store:',row.storeId,e instanceof Error?e.message:e);
    refText.set(row.storeId,null);out.skippedStores++;}
  }
 }
 for(const row of candidates){
  if(row.status==='ready'){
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
   const {blobDeleted}=await deleteUpload(row,{keepRowOnBlobFailure:true});
   if(blobDeleted===false){out.keptBlobDeleteFailed++;continue}
   if(row.status==='pending')out.deletedPending++;
   else if(row.status==='quarantined')out.deletedQuarantined++;
   else out.deletedOrphaned++;
   out.bytesFreed+=row.size||0;
  }catch(e){
   console.error('[media-gc] delete failed:',row.id,e instanceof Error?e.message:e);
  }
 }
 return out;
}
