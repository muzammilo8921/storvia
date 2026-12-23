import {randomBytes} from 'node:crypto';
import {prisma} from './prisma';
import type {SniffedImage} from './product-images';

/**
 * Durable image storage. Vercel's filesystem is ephemeral — an upload written
 * to local disk silently vanishes, so that path is gone.
 *  1. BLOB_READ_WRITE_TOKEN set  -> Vercel Blob object storage (REST put,
 *     public read, store-scoped random key, sniffed content type).
 *  2. Otherwise                  -> Postgres UploadedImage row, served by
 *     /api/uploads/<id>.<ext>. Works today with no extra account; Blob is
 *     the scale-up path and needs only the env token.
 * Per-store quota keeps either backend from being filled by one seller.
 */
export const MAX_UPLOADS_PER_STORE=500;
export const MAX_UPLOAD_BYTES_PER_STORE=200*1024*1024;

export async function uploadQuotaError(storeId:string,size:number):Promise<string|null>{
 const agg=await (prisma as any).uploadedImage.aggregate({where:{storeId},_count:true,_sum:{size:true}}).catch(()=>null);
 if(!agg)return null; // Blob-only deployments may not have rows; count check is best-effort there
 if(agg._count>=MAX_UPLOADS_PER_STORE)return 'Image limit reached for this store. Remove old images or use an image URL.';
 if((agg._sum.size||0)+size>MAX_UPLOAD_BYTES_PER_STORE)return 'Image storage limit reached for this store. Use an image URL instead.';
 return null;
}

export async function storeUploadedImage(storeId:string,bytes:Uint8Array,sniffed:SniffedImage):Promise<{url:string;storage:'blob'|'db'}>{
 const token=process.env.BLOB_READ_WRITE_TOKEN;
 if(token){
  const pathname=`stores/${storeId}/${Date.now().toString(36)}-${randomBytes(12).toString('hex')}.${sniffed.ext}`;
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
   throw new Error('Object storage upload failed.');
  return {url,storage:'blob'};
 }
 const row=await (prisma as any).uploadedImage.create({
  data:{storeId,mime:sniffed.mime,ext:sniffed.ext,size:bytes.length,data:Buffer.from(bytes)},
  select:{id:true},
 });
 return {url:`/api/uploads/${row.id}.${sniffed.ext}`,storage:'db'};
}
