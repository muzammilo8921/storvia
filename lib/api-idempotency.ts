import {createHash,randomUUID} from 'node:crypto';
import {prisma} from './prisma';
import {withSchemaLock} from './schema-lock';
import {logEvent} from './observability'; // next143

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
 if(!ready)ready=withSchemaLock(async(tx:any)=>{
  await tx.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "ApiIdempotencyKey" (
   "id" TEXT NOT NULL PRIMARY KEY,"storeId" TEXT NOT NULL,"apiKeyId" TEXT NOT NULL,
   "keyHash" TEXT NOT NULL,"method" TEXT NOT NULL DEFAULT 'POST',"resource" TEXT NOT NULL,
   "requestHash" TEXT NOT NULL,"status" TEXT NOT NULL DEFAULT 'in_progress',
   "responseStatus" INTEGER,"responseBody" TEXT NOT NULL DEFAULT '',
   "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
   "expiresAt" TIMESTAMP(3) NOT NULL)`);
  await tx.$executeRawUnsafe(
   `CREATE UNIQUE INDEX IF NOT EXISTS "ApiIdempotencyKey_store_key_key" ON "ApiIdempotencyKey"("storeId","apiKeyId","keyHash")`);
  await tx.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "ApiIdempotencyKey_expiresAt_idx" ON "ApiIdempotencyKey"("expiresAt")`);
 }).catch(e=>{ready=null;throw e});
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
 |{kind:'claimed';id:string;keyHash:string;epoch:number}
 |{kind:'replay';status:number;body:string}
 |{kind:'conflict';error:string;status:number};

/** Atomically claim (storeId, apiKeyId, key) or return the stored outcome. */
export async function claimIdempotency(args:{storeId:string;apiKeyId:string;key:string;
 resource:string;requestHash:string}):Promise<IdempotencyClaim>{
 await ensureTable();
 const keyHash=hashIdempotencyKey(args.key);
 const db=(prisma as any).apiIdempotencyKey;
 // Expired keys are reusable (24h window, Stripe-style).
 // No swallow: a failed expired-key delete left the expired row to be
 // replayed/conflicted past its 24h TTL as if still live. Throw —
 // caller 500s and the client retries the same key honestly.
 await db.deleteMany({where:{storeId:args.storeId,apiKeyId:args.apiKeyId,keyHash,
  expiresAt:{lt:new Date()}}});
 const id=randomUUID();const epoch=Date.now();
 try{
  await db.create({data:{id,storeId:args.storeId,apiKeyId:args.apiKeyId,keyHash,
   method:'POST',resource:args.resource,requestHash:args.requestHash,
   status:'in_progress',createdAt:new Date(epoch),
   expiresAt:new Date(epoch+IDEMPOTENCY_TTL_MS)}});
  return{kind:'claimed',id,keyHash,epoch};
 }catch(e:any){
  if(e?.code!=='P2002')throw e;
 }
 const row=await db.findFirst({where:{storeId:args.storeId,apiKeyId:args.apiKeyId,keyHash}});
 if(!row)return{kind:'conflict',status:409,
  error:'A request with this Idempotency-Key is being processed. Retry in a few seconds.'};
 if(row.resource!==args.resource||row.requestHash!==args.requestHash)
  return{kind:'conflict',status:422,
   error:'This Idempotency-Key was already used with a different request. Use a new key for a new request.'};
 if(row.status==='completed'){
  // Bogus/legacy claim rows (bad status code, non-JSON body) must not
  // 500 the replay or be served verbatim: conflict, retry with new key
  // only after checking whether the original resource was created.
  const st=row.responseStatus;
  let bodyOk=false;try{const v=typeof row.responseBody==='string'?JSON.parse(row.responseBody):null;
   bodyOk=!!v&&typeof v==='object'&&!Array.isArray(v)}catch{bodyOk=false}
  if(Number.isInteger(st)&&st>=200&&st<=599&&bodyOk)
   return{kind:'replay',status:st,body:row.responseBody};
  return{kind:'conflict',status:409,
   error:'A previous request with this Idempotency-Key did not finish cleanly. Check whether it was created, then retry with a new key if needed.'};
 }
 // Stale in-progress takeover: POST handlers commit the created
 // order/product AND this row's completion in ONE transaction, so an
 // in-progress row older than any plausible request means the first
 // attempt crashed before committing — nothing was created (orders are
 // additionally guarded by checkoutKey). Atomically re-claim the SAME row
 // (one winner only) so the retry can proceed instead of 409-ing for 24h.
 // If the original is somehow still running, its in-transaction
 // completion will find the row no longer in its claimed state / the
 // retry's will, and the losing transaction rolls back (no duplicate).
 const STALE_MS=5*60_000;
 if(row.status==='in_progress'&&Date.now()-new Date(row.createdAt).getTime()>STALE_MS){
  const epoch=Date.now();
  const won=await db.updateMany({where:{id:row.id,status:'in_progress',
    createdAt:{lt:new Date(epoch-STALE_MS)}},
   data:{createdAt:new Date(epoch)}}).catch(()=>({count:0}));
  if(won.count===1)return{kind:'claimed',id:row.id,keyHash,epoch};
 }
 return{kind:'conflict',status:409,
  error:'A request with this Idempotency-Key is still being processed (or did not finish). Retry with the same key; do not send a new key for the same order.'};
}

/** Store the final response for replay. 5xx is NOT stored: the claim is
 *  released so the client can retry the same key after a server error.
 *  Returns whether the response was durably stored. */
export async function completeIdempotency(id:string,status:number,body:string,epoch?:number):Promise<boolean>{
 const db=(prisma as any).apiIdempotencyKey;
 const owned={id,status:'in_progress',...(epoch?{createdAt:new Date(epoch)}:{})};
 if(status>=500){await db.deleteMany({where:owned}).catch(()=>{});return false}
 for(let attempt=0;attempt<2;attempt++){
  try{
   const r=await db.updateMany({where:owned,
    data:{status:'completed',responseStatus:status,responseBody:body.slice(0,200_000)}});
   if(r.count===1)return true;
   // Already completed (a takeover/retry finished first): its stored
   // response is the replayable one; do not overwrite it.
   const row=await db.findUnique({where:{id},select:{status:true}}).catch(()=>null);
   return row?.status==='completed';
  }catch(e:any){
   logEvent('error','api_idempotency.store_response_failed',{message:e instanceof Error?e.message:String(e)});
  }
 }
 return false;
}

/** Complete the claim INSIDE the transaction that creates the
 *  order/product. Commit is atomic: either both the resource and the
 *  replayable response exist, or neither does — a crash can never leave
 *  a created resource whose retry duplicates it or 409s forever.
 *  Throws (rolling the transaction back) if the claim is no longer
 *  in-progress, e.g. a stale-takeover retry already completed it. */
export async function completeIdempotencyTx(tx:any,id:string,status:number,body:string,epoch?:number):Promise<void>{
 const r=await tx.apiIdempotencyKey.updateMany({where:{id,status:'in_progress',...(epoch?{createdAt:new Date(epoch)}:{})},
  data:{status:'completed',responseStatus:status,responseBody:body.slice(0,200_000)}});
 if(r.count!==1)throw new Error('IDEMPOTENCY_CLAIM_LOST');
}
