import {createHash,randomUUID} from 'node:crypto';
import {prisma} from './prisma';

/**
 * Idempotency-Key support for Developer API v1 POSTs.
 *
 * Contract (Stripe-style):
 *  - Client sends `Idempotency-Key: <8-200 chars>` on every POST
 *    /api/v1/:slug/orders|products. Missing/invalid -> 400 (no POST
 *    existed before this, so requiring it breaks no client).
 *  - First request claims the key atomically (unique insert, scoped to
 *    store + API key) and runs. Its final status+body are stored.
 *  - A retry with the same key AND same body replays the stored
 *    response verbatim (header `Idempotency-Replayed: true`) — the
 *    order/product is never created twice.
 *  - Same key with a DIFFERENT body -> 422 (client bug, never guess).
 *  - Same key while the first request is still in flight (or crashed
 *    before storing its response) -> 409; retry later. Keys expire
 *    after 24h. Orders are additionally protected past expiry/crash by
 *    Order.checkoutKey (unique per store) set from the key hash, so a
 *    post-crash retry finds the original order instead of duplicating.
 * Only the SHA-256 of the key and of the request body are stored.
 * The table is self-healing (CREATE TABLE IF NOT EXISTS, same pattern
 * as lib/support-tickets.ts) because the live DB can lag schema.prisma.
 */
export const IDEMPOTENCY_TTL_MS=24*3600_000;

let ready:Promise<void>|null=null;
function ensureTable():Promise<void>{
 if(!ready)ready=(async()=>{
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "ApiIdempotencyKey" (
   "id" TEXT NOT NULL PRIMARY KEY,"storeId" TEXT NOT NULL,"apiKeyId" TEXT NOT NULL,
   "keyHash" TEXT NOT NULL,"method" TEXT NOT NULL DEFAULT 'POST',"resource" TEXT NOT NULL,
   "requestHash" TEXT NOT NULL,"status" TEXT NOT NULL DEFAULT 'in_progress',
   "responseStatus" INTEGER,"responseBody" TEXT NOT NULL DEFAULT '',
   "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
   "expiresAt" TIMESTAMP(3) NOT NULL)`);
  await prisma.$executeRawUnsafe(
   `CREATE UNIQUE INDEX IF NOT EXISTS "ApiIdempotencyKey_store_key_key" ON "ApiIdempotencyKey"("storeId","apiKeyId","keyHash")`);
  await prisma.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "ApiIdempotencyKey_expiresAt_idx" ON "ApiIdempotencyKey"("expiresAt")`);
 })().catch(e=>{ready=null;throw e});
 return ready;
}

export const idempotencyKeyError=(raw:string|null):string|null=>{
 if(!raw)return 'Send an Idempotency-Key header (a unique random string per request, reused on retries) so a retried POST never creates a duplicate.';
 if(raw.length<8||raw.length>200||!/^[\x21-\x7e]+$/.test(raw))
  return 'Idempotency-Key must be 8-200 printable characters with no spaces.';
 return null;
};
export const hashIdempotencyKey=(k:string)=>createHash('sha256').update(k).digest('hex');
export const hashRequestBody=(body:string)=>createHash('sha256').update(body).digest('hex');

export type IdempotencyClaim=
 |{kind:'claimed';id:string;keyHash:string}
 |{kind:'replay';status:number;body:string}
 |{kind:'conflict';error:string;status:number};

/** Atomically claim (storeId, apiKeyId, key) or return the stored outcome. */
export async function claimIdempotency(args:{storeId:string;apiKeyId:string;key:string;
 resource:string;requestHash:string}):Promise<IdempotencyClaim>{
 await ensureTable();
 const keyHash=hashIdempotencyKey(args.key);
 const db=(prisma as any).apiIdempotencyKey;
 // Expired keys are reusable (24h window, Stripe-style).
 await db.deleteMany({where:{storeId:args.storeId,apiKeyId:args.apiKeyId,keyHash,
  expiresAt:{lt:new Date()}}}).catch(()=>{});
 const id=randomUUID();
 try{
  await db.create({data:{id,storeId:args.storeId,apiKeyId:args.apiKeyId,keyHash,
   method:'POST',resource:args.resource,requestHash:args.requestHash,
   status:'in_progress',expiresAt:new Date(Date.now()+IDEMPOTENCY_TTL_MS)}});
  return{kind:'claimed',id,keyHash};
 }catch(e:any){
  if(e?.code!=='P2002')throw e;
 }
 const row=await db.findFirst({where:{storeId:args.storeId,apiKeyId:args.apiKeyId,keyHash}});
 if(!row)return{kind:'conflict',status:409,
  error:'A request with this Idempotency-Key is being processed. Retry in a few seconds.'};
 if(row.resource!==args.resource||row.requestHash!==args.requestHash)
  return{kind:'conflict',status:422,
   error:'This Idempotency-Key was already used with a different request. Use a new key for a new request.'};
 if(row.status==='completed'&&row.responseStatus)
  return{kind:'replay',status:row.responseStatus,body:row.responseBody};
 return{kind:'conflict',status:409,
  error:'A request with this Idempotency-Key is still being processed (or did not finish). Retry with the same key; do not send a new key for the same order.'};
}

/** Store the final response for replay. 5xx is NOT stored: the claim is
 *  released so the client can retry the same key after a server error. */
export async function completeIdempotency(id:string,status:number,body:string):Promise<void>{
 const db=(prisma as any).apiIdempotencyKey;
 if(status>=500){await db.deleteMany({where:{id}}).catch(()=>{});return}
 await db.updateMany({where:{id,status:'in_progress'},
  data:{status:'completed',responseStatus:status,responseBody:body.slice(0,200_000)}})
  .catch((e:any)=>console.error('[api-idempotency] store response failed:',e instanceof Error?e.message:e));
}
