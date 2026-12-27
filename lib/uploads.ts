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
 if(!token.startsWith('vercel_blob_rw_'))return{backend:'blob',blobConfigured:false,
  detail:'Blob token sahi nahi lagta (vercel_blob_rw_ se start hota hai). Uploads ruke hain jab tak Owner panel > Settings > Integrations mein theek na ho.'};
 return{backend:'blob',blobConfigured:true,detail:'Images Vercel Blob object storage mein save hoti hain.'};
}

export async function uploadUsage(storeId:string){
 const agg=await (prisma as any).uploadedImage.aggregate({where:{storeId},_count:true,_sum:{size:true}});
 const quarantined=await (prisma as any).uploadedImage.count({where:{storeId,status:'quarantined'}}).catch(()=>0);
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
   await (prisma as any).uploadedImage.delete({where:{id}}).catch(()=>{});
   throw new Error('Upload storage is unavailable right now. Try again in a few minutes.');
  }
  return{url:`/api/uploads/${id}.${sniffed.ext}`,storage:'db',id,width,height,stripped};
 }
 let blobUrl='';
 try{
  const token=(await platformIntegrations()).blobToken;
  const pathname=`stores/${storeId}/${id}-${randomBytes(8).toString('hex')}.${sniffed.ext}`;
  // Deterministic public URL (token embeds the blob store id): recorded
  // on the pending row BEFORE the PUT, so if the PUT succeeds but the
  // response/ready-update is lost, the object is still tracked and GC /
  // cleanup can delete it instead of leaking an untracked orphan.
  const blobStoreId=(token.split('_')[3]||'').toLowerCase();
  if(blobStoreId)blobUrl=`https://${blobStoreId}.public.blob.vercel-storage.com/${pathname}`;
  if(blobUrl)await (prisma as any).uploadedImage.update({where:{id},data:{url:blobUrl}}).catch(()=>{});
  const r=await fetch(`https://blob.vercel-storage.com/?pathname=${encodeURIComponent(pathname)}`,{
   method:'PUT',
   headers:{authorization:`Bearer ${token}`,'x-api-version':'10','x-vercel-blob-access':'public',
    'x-content-type':sniffed.mime,'x-add-random-suffix':'0','x-allow-overwrite':'0',
    'x-cache-control-max-age':'31536000'},
   body:Buffer.from(bytes),signal:AbortSignal.timeout(30_000),
  });
  const d:any=await r.json().catch(()=>null);
  const url=typeof d?.url==='string'?d.url:'';
  let host='';try{host=new URL(url).hostname}catch{/* rejected below */}
  if(!r.ok||!host.endsWith('.public.blob.vercel-storage.com'))
   throw new Error('Object storage upload fail hua. Owner panel > Settings > Integrations mein Blob token check karein, ya hata dein to images database mein save hongi.');
  blobUrl=url;
  await (prisma as any).uploadedImage.update({where:{id},data:{status:'ready',url}});
  return{url,storage:'blob',id,width,height,stripped};
 }catch(e){
  // The Blob object may already exist (PUT landed, ready-update failed):
  // delete the object first; if that fails keep the pending row (with
  // its URL) so media GC retries instead of leaking an untracked orphan.
  if(blobUrl){
   const {blobDeleted}=await deleteUpload({id,storage:'blob',url:blobUrl},
    {keepRowOnBlobFailure:true}).catch(()=>({blobDeleted:false}));
   if(blobDeleted===false)
    await (prisma as any).uploadedImage.update({where:{id},data:{status:'pending',url:blobUrl}}).catch(()=>{});
  }else{
   await (prisma as any).uploadedImage.delete({where:{id}}).catch(()=>{});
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
export async function deleteBlobUrls(urls:string[]):Promise<boolean>{
 const list=[...new Set(urls.filter(u=>/^https:\/\/[^/]+\.public\.blob\.vercel-storage\.com\//.test(u)))];
 if(!list.length)return true;
 const token=(await platformIntegrations()).blobToken;
 if(!token.startsWith('vercel_blob_rw_'))return false;
 let ok=true;
 for(let i=0;i<list.length;i+=100){
  try{
   const r=await fetch('https://blob.vercel-storage.com/delete',{
    method:'POST',headers:{authorization:`Bearer ${token}`,'x-api-version':'10','content-type':'application/json'},
    body:JSON.stringify({urls:list.slice(i,i+100)}),signal:AbortSignal.timeout(15_000),
   });
   if(!r.ok)ok=false;
  }catch{ok=false}
 }
 return ok;
}

/** Delete one upload row (+ its Blob object). Caller checks ownership and
 *  product references first. Blob delete is best-effort but reported. */
export async function deleteUpload(row:{id:string;storage:string;url:string},
 opts?:{keepRowOnBlobFailure?:boolean}):Promise<{blobDeleted:boolean|null}>{
 let blobDeleted:boolean|null=null;
 if(row.storage==='blob'&&row.url)blobDeleted=await deleteBlobUrls([row.url]);
 // GC passes keepRowOnBlobFailure: if the object-storage copy cannot be
 // deleted, keep the row so the next run retries instead of leaking an
 // untracked object nobody can find again.
 if(blobDeleted===false&&opts?.keepRowOnBlobFailure)return{blobDeleted};
 await (prisma as any).uploadedImage.delete({where:{id:row.id}});
 return{blobDeleted};
}
