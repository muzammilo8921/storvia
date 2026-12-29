import {createHash,randomBytes} from 'node:crypto';
import {prisma} from './prisma';
import {platformIntegrations} from './platform-integrations';
import type {SniffedImage} from './product-images';
import {verifyImage} from './image-verify';

/**
 * Durable image storage + quota (jan uploads-object-storage spec).
 * Vercel's filesystem is ephemeral — local-disk uploads silently vanish.
 *  1. BLOB_READ_WRITE_TOKEN set + well-formed -> Vercel Blob object storage
 *     (REST put, public read, store-scoped random key, sniffed content type).
 *  2. Token unset -> Postgres UploadedImage bytes, served by
 *     /api/uploads/<id>.<ext>. Works with no extra account.
 *  3. Token set but malformed -> uploads FAIL with a plain config error.
 *     Never silently fall back: the owner must learn object storage is
 *     misconfigured instead of believing images are on the CDN.
 * Every upload — blob, db, or quarantined — gets an UploadedImage row
 * reserved inside a per-store advisory lock, so the quota counts object
 * storage too and concurrent uploads cannot race past it.
 */
export const MAX_UPLOADS_PER_STORE=500;
export const MAX_UPLOAD_BYTES_PER_STORE=200*1024*1024;

/** Blob store id embedded in the token (vercel_blob_rw_<store>_<secret>).
 *  Empty/malformed (batch63): the old prefix-only check called
 *  'vercel_blob_rw_' / 'vercel_blob_rw__x' configured, blobUrl stayed
 *  '', pre-PUT tracking was skipped, and a lost PUT response leaked an
 *  untracked public orphan GC could never find. Shape or fail closed. */
export function blobStoreIdOf(token:string):string{
 const m=/^vercel_blob_rw_([A-Za-z0-9]+)_[A-Za-z0-9_-]+$/.exec(String(token||'').trim());
 return m?m[1].toLowerCase():'';}
export type StorageConfig={
 backend:'blob'|'db'|'unavailable';
 blobConfigured:boolean;
 /** Honest one-liner for seller/owner UI; never includes the token. */
 detail:string;
};
export async function storageConfig():Promise<StorageConfig>{
 // Explicit storage selection (UPLOAD_STORAGE=blob|db|local). Local disk is
 // ephemeral on Vercel/serverless: selecting it must fail loudly with a
 // plain config error, never silently write files that vanish on the next
 // deploy/restart (and never silently fall back to another backend either —
 // the owner must learn their chosen storage is not in effect).
 const wanted=(process.env.UPLOAD_STORAGE||'').trim().toLowerCase();
 if(wanted==='local'||wanted==='disk'||wanted==='filesystem')
  return{backend:'unavailable',blobConfigured:false,
   detail:'UPLOAD_STORAGE=local is not supported: local disk is temporary on this hosting and uploaded files would be lost. Remove UPLOAD_STORAGE (images save in the database) or set a Blob token for object storage.'};
 if(wanted&&wanted!=='blob'&&wanted!=='db')
  return{backend:'unavailable',blobConfigured:false,
   detail:`UPLOAD_STORAGE="${wanted}" is not a known value. Use "blob", "db", or remove it. Uploads are paused until this is fixed.`};
 const token=(await platformIntegrations()).blobToken;
 if(wanted==='blob'&&!token)
  return{backend:'unavailable',blobConfigured:false,
   detail:'UPLOAD_STORAGE=blob is set but no Blob token is configured. Add BLOB_READ_WRITE_TOKEN (or Owner panel > Settings > Integrations), or remove UPLOAD_STORAGE to save images in the database. Uploads are paused — nothing is being saved to temporary local disk.'};
 if(wanted==='db')
  return{backend:'db',blobConfigured:false,
   detail:'Images database mein save hoti hain (UPLOAD_STORAGE=db).'};
 if(!token)return{backend:'db',blobConfigured:false,
  detail:'Images database mein save hoti hain. Owner panel > Settings > Integrations mein Blob token lagayein to nayi images object storage par jayengi.'};
 if(!blobStoreIdOf(token))return{backend:'blob',blobConfigured:false,
  detail:'Blob token sahi nahi lagta (vercel_blob_rw_<store>_<secret> shape hota hai). Uploads ruke hain jab tak Owner panel > Settings > Integrations mein theek na ho.'};
 return{backend:'blob',blobConfigured:true,detail:'Images Vercel Blob object storage mein save hoti hain.'};
}

export async function uploadUsage(storeId:string){
 const agg=await (prisma as any).uploadedImage.aggregate({where:{storeId},_count:true,_sum:{size:true}});
 const quarantined=await (prisma as any).uploadedImage.count({where:{storeId,status:'quarantined'}})
  .catch((e:any)=>{console.error('[upload] quarantine count failed:',e?.code||'',e instanceof Error?e.message:e);return 0});
 return{files:agg._count as number,bytes:(agg._sum.size||0) as number,quarantined:quarantined as number,
  maxFiles:MAX_UPLOADS_PER_STORE,maxBytes:MAX_UPLOAD_BYTES_PER_STORE};
}

/** Reserve quota + create the row atomically (per-store advisory lock).
 *  Returns the row id, or an error string when the quota is full. Fails
 *  closed: if usage cannot be read, the upload does not proceed. */
async function reserveUploadRow(storeId:string,data:Record<string,unknown>,size:number):Promise<{id:string}|{error:string}>{
 try{
  return await (prisma as any).$transaction(async(tx:any)=>{
   await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${storeId}))`;
   const agg=await tx.uploadedImage.aggregate({where:{storeId},_count:true,_sum:{size:true}});
   if(agg._count>=MAX_UPLOADS_PER_STORE)return{error:'Image limit reached for this store. Delete old uploads or use an image URL.'};
   if((agg._sum.size||0)+size>MAX_UPLOAD_BYTES_PER_STORE)return{error:'Image storage limit reached for this store. Delete old uploads or use an image URL instead.'};
   const row=await tx.uploadedImage.create({data:{storeId,...data},select:{id:true}});
   return{id:row.id as string};
  });
 }catch(e){
  console.error('[upload] quota reservation failed:',e instanceof Error?e.message:e);
  return{error:'Upload storage is unavailable right now. Try again in a few minutes.'};
 }
}

export type StoredUpload={url:string;storage:'blob'|'db';id:string;width:number;height:number;stripped:string[]};

/** Store a verified image (lib/image-verify.ts output). Throws with a
 *  seller-safe message on config/storage failure; the reserved row is
 *  removed again so a failed upload never eats quota. */
export async function storeVerifiedImage(storeId:string,bytes:Uint8Array,sniffed:SniffedImage,width:number,height:number,stripped:string[]):Promise<StoredUpload>{
 // Defense in depth: never trust the caller to have verified/stripped.
 // Re-run structural verification here so EXIF/GPS/XMP can never reach
 // storage (DB or Blob) through a future call site that forgets, and a
 // sniffed-type mismatch fails the upload instead of being stored.
 if(!bytes.length)throw new Error('That file is empty.');
 const reverified=verifyImage(bytes);
 if(!reverified.ok||reverified.sniffed.ext!==sniffed.ext)
  throw new Error('Image could not be verified. Re-export it and upload again.');
 bytes=reverified.bytes;width=reverified.width;height=reverified.height;
 stripped=[...new Set([...stripped,...reverified.stripped])];
 const cfg=await storageConfig();
 if(cfg.backend==='unavailable'||(cfg.backend==='blob'&&!cfg.blobConfigured))throw new Error(cfg.detail);
 const sha256=createHash('sha256').update(bytes).digest('hex');
 const reserved=await reserveUploadRow(storeId,{
  mime:sniffed.mime,ext:sniffed.ext,size:bytes.length,width,height,sha256,
  status:cfg.backend==='blob'?'pending':'ready',storage:cfg.backend,
  data:cfg.backend==='db'?Buffer.from(bytes):Buffer.alloc(0),
 },bytes.length);
 if('error' in reserved)throw new Error(reserved.error);
 const id=reserved.id;
 if(cfg.backend==='db'){
  // Read back and verify the ready row actually persisted intact
  // (status/storage/size/sha) before handing out its URL.
  const row=await (prisma as any).uploadedImage.findUnique({where:{id},
   select:{status:true,storage:true,size:true,sha256:true}}).catch(()=>null);
  if(!row||row.status!=='ready'||row.storage!=='db'||row.size!==bytes.length||row.sha256!==sha256){
   await (prisma as any).uploadedImage.delete({where:{id}})
    .catch((e:any)=>console.error('[upload] ready-readback cleanup delete failed:',id,e?.code||'',e instanceof Error?e.message:e));
   throw new Error('Upload storage is unavailable right now. Try again in a few minutes.');
  }
  return{url:`/api/uploads/${id}.${sniffed.ext}`,storage:'db',id,width,height,stripped};
 }
 let blobUrl='';let putAttempted=false;
 try{
  const token=(await platformIntegrations()).blobToken;
  const pathname=`stores/${storeId}/${id}-${randomBytes(8).toString('hex')}.${sniffed.ext}`;
  // Deterministic public URL (token embeds the blob store id): recorded
  // on the pending row BEFORE the PUT, so if the PUT succeeds but the
  // response/ready-update is lost, the object is still tracked and GC /
  // cleanup can delete it instead of leaking an untracked orphan.
  const blobStoreId=blobStoreIdOf(token);
  // No store id = no deterministic URL = no pre-PUT tracking: abort
  // BEFORE the PUT (reservation row is dropped by the catch below),
  // never create an object no row points at.
  if(!blobStoreId)throw new Error('Blob token sahi nahi lagta (vercel_blob_rw_<store>_<secret> shape hota hai). Uploads ruke hain jab tak Owner panel > Settings > Integrations mein theek na ho.');
  blobUrl=`https://${blobStoreId}.public.blob.vercel-storage.com/${pathname}`;
  // Pre-PUT tracking write must land BEFORE the PUT (batch62): the old
  // swallow proceeded to create an object no row pointed at, so a lost
  // ready-update/crash leaked an untracked public orphan GC could not
  // find. Failure aborts before any object exists.
  await (prisma as any).uploadedImage.update({where:{id},data:{url:blobUrl}})
   .catch((e:any)=>{console.error('[upload] pre-PUT url tracking failed:',id,e?.code||'',e instanceof Error?e.message:e);
    throw new Error('Upload storage is unavailable right now. Try again in a few minutes.');});
  putAttempted=true;
  const r=await fetch(`https://blob.vercel-storage.com/?pathname=${encodeURIComponent(pathname)}`,{
   method:'PUT',
   headers:{authorization:`Bearer ${token}`,'x-api-version':'10','x-vercel-blob-access':'public',
    'x-content-type':sniffed.mime,'x-add-random-suffix':'0','x-allow-overwrite':'0',
    'x-cache-control-max-age':'31536000'},
   body:Buffer.from(bytes),signal:AbortSignal.timeout(30_000),
  });
  const d:any=await r.json().catch(()=>null);
  const url=typeof d?.url==='string'?d.url:'';
  // Canonical blob URL only: host-suffix alone accepted userinfo/port
  // forms (https://user@x.public…:8443/…) that deleteBlobUrls then
  // refuses, stranding an undeletable-by-us stored URL.
  let canonical=false;try{const u=new URL(url);
   canonical=u.protocol==='https:'&&!u.username&&!u.password&&!u.port
    &&/^[a-z0-9]+\.public\.blob\.vercel-storage\.com$/.test(u.hostname)}catch{}
  if(!r.ok||!canonical)
   throw new Error('Object storage upload fail hua. Owner panel > Settings > Integrations mein Blob token check karein, ya hata dein to images database mein save hongi.');
  blobUrl=url;
  // Ready only from the exact pending row reserved above (size+sha
  // pin), then read back like the DB path: an unconditional update
  // could mark a changed/empty row ready and hand out its URL.
  const ready=await (prisma as any).uploadedImage.updateMany({
   where:{id,status:'pending',storage:'blob',size:bytes.length,sha256},
   data:{status:'ready',url}});
  const row=ready.count===1?await (prisma as any).uploadedImage.findUnique({where:{id},
   select:{status:true,storage:true,size:true,sha256:true,url:true}}).catch(()=>null):null;
  if(!row||row.status!=='ready'||row.storage!=='blob'||row.size!==bytes.length
   ||row.sha256!==sha256||row.url!==url)
   throw new Error('Upload storage is unavailable right now. Try again in a few minutes.');
  return{url,storage:'blob',id,width,height,stripped};
 }catch(e){
  // The Blob object may already exist (PUT landed, ready-update failed):
  // delete the object first; if that fails keep the pending row (with
  // its URL) so media GC retries instead of leaking an untracked orphan.
  if(blobUrl&&putAttempted){
   // Pin the status this upload reserved (batch65): unpinned, this
   // cleanup deleted a row that had since become ready/re-attached,
   // and the unconditional status:'pending' rewrite below then
   // re-attached a ready row as pending (stranded, GC-deletable
   // while referenced). Claim lost = row moved on; touch nothing.
   const {blobDeleted,skipped}=await deleteUpload({id,storage:'blob',url:blobUrl,status:'pending'},
    {keepRowOnBlobFailure:true}).catch((e:any)=>{
     console.error('[upload] failed-upload blob cleanup failed:',id,e instanceof Error?e.message:e);
     return{blobDeleted:false,skipped:false}});
   if(blobDeleted===false&&!skipped)
    await (prisma as any).uploadedImage.updateMany({where:{id,status:'pending'},data:{url:blobUrl}})
     .catch((e:any)=>console.error('[upload] pending-row keep failed (GC retries by age):',id,e?.code||'',e instanceof Error?e.message:e));
  }else{
   // No PUT attempted (pre-PUT tracking/config abort): no object can
   // exist, so just drop the reservation; a failed drop is logged and
   // media GC reaps the pending row by age.
   await (prisma as any).uploadedImage.delete({where:{id}})
    .catch((e:any)=>console.error('[upload] reservation cleanup delete failed:',id,e?.code||'',e instanceof Error?e.message:e));
  }
  throw e;
 }
}

/** Quarantined uploads are recorded (bytes kept for inspection, status
 *  quarantined, never served by /api/uploads) and count toward quota, so
 *  repeated bad files cannot bypass limits. Returns null if quota is full. */
export async function quarantineUpload(storeId:string,bytes:Uint8Array,sniffed:SniffedImage|null,reason:string):Promise<string|null>{
 const reserved=await reserveUploadRow(storeId,{
  mime:sniffed?.mime||'application/octet-stream',ext:sniffed?.ext||'bin',size:bytes.length,
  sha256:createHash('sha256').update(bytes).digest('hex'),
  status:'quarantined',storage:'db',quarantineReason:reason.slice(0,300),
  data:Buffer.from(bytes),
 },bytes.length);
 return 'id' in reserved?reserved.id:null;
}

/** Delete Blob objects by URL (batched). Used when the rows are already
 *  gone (store deletion cascades uploadedImage) so public CDN copies of a
 *  deleted store's images do not live forever. Best-effort, reported. */
export async function deleteBlobUrls(urls:string[],timeoutMs=15_000):Promise<boolean>{
 // Exact blob host, no port/userinfo: 'https://x.public.blob…:8443/…'
 // matched the old [^/]+ host and could read as deleted for an object
 // at a non-canonical origin the delete API never touched.
 const list=[...new Set(urls.filter(u=>/^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/\S+$/.test(u)))];
 // Non-Blob/malformed URLs are NOT deleted by this call: claiming true
 // (batch62 delete-status honesty) let callers drop the tracking row/
 // marker for an object that may still exist elsewhere.
 if(list.length!==new Set(urls.filter(Boolean)).size)
  console.error('[uploads] blob delete given non-blob url(s):',urls.length-list.length);
 if(!list.length)return urls.every(u=>!u);
 const token=(await platformIntegrations()).blobToken;
 if(!blobStoreIdOf(token))return false;
 let ok=list.length===new Set(urls.filter(Boolean)).size;
 for(let i=0;i<list.length;i+=100){
  try{
   const r=await fetch('https://blob.vercel-storage.com/delete',{
    method:'POST',headers:{authorization:`Bearer ${token}`,'x-api-version':'10','content-type':'application/json'},
    body:JSON.stringify({urls:list.slice(i,i+100)}),signal:AbortSignal.timeout(Math.max(1,Math.min(15_000,timeoutMs))),
   });
   if(!r.ok){ok=false;
    // Exact status server-side (never the URLs/token): a bare false
    // left sweep/cleanup notes with no diagnosable reason.
    console.error('[uploads] blob delete failed: status',r.status);}
  }catch(e){ok=false;
   console.error('[uploads] blob delete failed:',e instanceof Error?e.message:e);}
 }
 return ok;
}

/** Delete one upload row (+ its Blob object). Caller checks ownership and
 *  product references first. Blob delete is best-effort but reported.
 *  batch64: when the caller read a status (GC candidate / dashboard
 *  row), pin it — claim ready/pending/quarantined -> 'deleting' first.
 *  batch65: the pin is now MANDATORY and fail-closed. Optional pinning
 *  meant any caller that forgot status (failed-upload cleanup did)
 *  deleted by id alone, removing a row whose state had moved since
 *  the check (pending upload finishing -> ready and re-attached).
 *  Missing/unknown status, or a lost claim, deletes nothing and
 *  returns skipped:true. 'deleting' itself is only claimable with
 *  reclaimDeleting (media GC, age+reference checked): a stranded
 *  claim from a crashed delete is otherwise unreclaimable forever,
 *  and a plain deleting->deleting claim let two deleters both run. */
export async function deleteUpload(row:{id:string;storage:string;url:string;status?:string},
 opts?:{keepRowOnBlobFailure?:boolean;reclaimDeleting?:boolean;blobTimeoutMs?:number}):Promise<{blobDeleted:boolean|null;skipped?:boolean}>{
 const deletable=['ready','pending','quarantined'];
 const pinned=typeof row.status==='string'
  &&(deletable.includes(row.status)||(row.status==='deleting'&&!!opts?.reclaimDeleting));
 if(!pinned){
  console.error('[uploads] deleteUpload refused unpinned/unknown status:',row.id,row.status||'(none)');
  return{blobDeleted:false,skipped:true};}
 const claim=await (prisma as any).uploadedImage.updateMany({
  where:{id:row.id,status:row.status},data:{status:'deleting'}});
 if(claim.count!==1)return{blobDeleted:false,skipped:true};
 let blobDeleted:boolean|null=null;
 try{
  // Blob row with no URL: the object (if the PUT landed) is untracked —
  // report false, never null-as-success, so GC keeps the row and the
  // dashboard warns instead of claiming a clean delete.
  if(row.storage==='blob')blobDeleted=row.url?await deleteBlobUrls([row.url],opts?.blobTimeoutMs):false;
  // Unknown storage (legacy/imported 'local' etc.): an object may exist
  // somewhere this code cannot delete — false, never null-as-success,
  // and keepRowOnBlobFailure callers keep the tracking row.
  else if(row.storage!=='db'){blobDeleted=false;
   console.error('[uploads] deleteUpload unknown storage:',row.id,row.storage);}
 }catch(e){
  // A throw here (config read, network) used to strand the row in
  // 'deleting' with no class ever retrying it. Restore the pinned
  // status so the next GC/dashboard attempt re-evaluates it; if the
  // restore also fails, GC's deleting-reclaim class is the backstop.
  console.error('[uploads] deleteUpload blob step failed:',row.id,e instanceof Error?e.message:e);
  await (prisma as any).uploadedImage.updateMany({
   where:{id:row.id,status:'deleting'},data:{status:row.status}})
   .catch((e2:any)=>console.error('[uploads] delete-claim restore failed:',row.id,e2?.code||'',e2 instanceof Error?e2.message:e2));
  return{blobDeleted:false};}
 // GC passes keepRowOnBlobFailure: if the object-storage copy cannot be
 // deleted, keep the row so the next run retries instead of leaking an
 // untracked object nobody can find again.
 if(blobDeleted===false&&opts?.keepRowOnBlobFailure){
  // Restore the pinned status so the next GC run re-evaluates the
  // row in its real class instead of stranding it in 'deleting'.
  // (Reclaim of an already-'deleting' row restores to 'deleting':
  // still reclaimable next run, never silently servable again.)
  await (prisma as any).uploadedImage.updateMany({
   where:{id:row.id,status:'deleting'},data:{status:row.status}})
   .catch((e:any)=>console.error('[uploads] delete-claim restore failed:',row.id,e?.code||'',e instanceof Error?e.message:e));
  return{blobDeleted};}
 const del=await (prisma as any).uploadedImage.deleteMany({
  where:{id:row.id,status:'deleting'}});
 // Row vanished/moved after the blob step: report the blob boolean
 // as it actually is (the old code overwrote a true with false, so
 // callers kept/reported a tracking row for an object already gone).
 if(del.count!==1)return{blobDeleted,skipped:true};
 return{blobDeleted};
}
