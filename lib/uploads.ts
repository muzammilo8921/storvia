import {createHash,randomBytes} from 'node:crypto';
import {prisma} from './prisma';
import type {SniffedImage} from './product-images';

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
 backend:'blob'|'db';
 blobConfigured:boolean;
 /** Honest one-liner for seller/owner UI; never includes the token. */
 detail:string;
};
export function storageConfig():StorageConfig{
 const token=(process.env.BLOB_READ_WRITE_TOKEN||'').trim();
 if(!token)return{backend:'db',blobConfigured:false,
  detail:'Images are stored in the Storvia database. Set BLOB_READ_WRITE_TOKEN to move new uploads to Vercel Blob object storage.'};
 if(!token.startsWith('vercel_blob_rw_'))return{backend:'blob',blobConfigured:false,
  detail:'BLOB_READ_WRITE_TOKEN is set but does not look like a Vercel Blob token (expected vercel_blob_rw_…). Uploads are paused until it is fixed — they are not silently stored elsewhere.'};
 return{backend:'blob',blobConfigured:true,detail:'Images are stored in Vercel Blob object storage.'};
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
 const cfg=storageConfig();
 if(cfg.backend==='blob'&&!cfg.blobConfigured)throw new Error(cfg.detail);
 const sha256=createHash('sha256').update(bytes).digest('hex');
 const reserved=await reserveUploadRow(storeId,{
  mime:sniffed.mime,ext:sniffed.ext,size:bytes.length,width,height,sha256,
  status:cfg.backend==='blob'?'pending':'ready',storage:cfg.backend,
  data:cfg.backend==='db'?Buffer.from(bytes):Buffer.alloc(0),
 },bytes.length);
 if('error' in reserved)throw new Error(reserved.error);
 const id=reserved.id;
 if(cfg.backend==='db')return{url:`/api/uploads/${id}.${sniffed.ext}`,storage:'db',id,width,height,stripped};
 try{
  const token=(process.env.BLOB_READ_WRITE_TOKEN||'').trim();
  const pathname=`stores/${storeId}/${id}-${randomBytes(8).toString('hex')}.${sniffed.ext}`;
  const r=await fetch(`https://blob.vercel-storage.com/?pathname=${encodeURIComponent(pathname)}`,{
   method:'PUT',
   headers:{authorization:`Bearer ${token}`,'x-api-version':'10','x-vercel-blob-access':'public',
    'x-content-type':sniffed.mime,'x-add-random-suffix':'0','x-allow-overwrite':'0',
    'x-cache-control-max-age':'31536000'},
   body:Buffer.from(bytes),
  });
  const d:any=await r.json().catch(()=>null);
  const url=typeof d?.url==='string'?d.url:'';
  let host='';try{host=new URL(url).hostname}catch{/* rejected below */}
  if(!r.ok||!host.endsWith('.public.blob.vercel-storage.com'))
   throw new Error('Object storage upload failed. Check BLOB_READ_WRITE_TOKEN, or remove it to store images in the database.');
  await (prisma as any).uploadedImage.update({where:{id},data:{status:'ready',url}});
  return{url,storage:'blob',id,width,height,stripped};
 }catch(e){
  await (prisma as any).uploadedImage.delete({where:{id}}).catch(()=>{});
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

/** Delete one upload row (+ its Blob object). Caller checks ownership and
 *  product references first. Blob delete is best-effort but reported. */
export async function deleteUpload(row:{id:string;storage:string;url:string}):Promise<{blobDeleted:boolean|null}>{
 let blobDeleted:boolean|null=null;
 if(row.storage==='blob'&&row.url){
  const token=(process.env.BLOB_READ_WRITE_TOKEN||'').trim();
  if(token.startsWith('vercel_blob_rw_')){
   try{
    const r=await fetch('https://blob.vercel-storage.com/delete',{
     method:'POST',headers:{authorization:`Bearer ${token}`,'x-api-version':'10','content-type':'application/json'},
     body:JSON.stringify({urls:[row.url]}),
    });
    blobDeleted=r.ok;
   }catch{blobDeleted=false}
  }else blobDeleted=false;
 }
 await (prisma as any).uploadedImage.delete({where:{id:row.id}});
 return{blobDeleted};
}
