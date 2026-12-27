import {prisma} from './prisma';
/** Serialize runtime DDL self-heal across instances. Each ensure* ran
 *  CREATE TABLE/INDEX IF NOT EXISTS unlocked: two fresh instances
 *  racing the same DDL can still throw (Postgres IF NOT EXISTS is not
 *  race-proof for indexes/catalog rows), the loser went into failure
 *  cooldown, and the unique index — the integrity guarantee — stayed
 *  missing while traffic was already being served. One advisory lock,
 *  DDL inside the transaction (atomic: all or nothing, retry clean). */
export async function withSchemaLock<T>(fn:(tx:any)=>Promise<T>):Promise<T>{
 return prisma.$transaction(async(tx:any)=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'storvia:schema-ensure'}))`;
  return fn(tx);
 },{maxWait:30_000,timeout:120_000});
}

/** Memoized one-shot DDL ensure under the schema lock (batch59: the last
 *  unlocked ALTER sites — owner-login bootstrap column, webhook
 *  createdBy — raced other instances and swallowed failures, so the
 *  column could stay missing while code selecting it kept 500ing).
 *  Failure clears the memo so the next request retries; callers that
 *  cannot proceed without the column must not catch. */
const ensureMemo=new Map<string,Promise<void>>();
export function ensureSchemaOnce(key:string,statements:string[]):Promise<void>{
 let p=ensureMemo.get(key);
 if(!p){
  p=withSchemaLock(async(tx:any)=>{
   for(const s of statements)await tx.$executeRawUnsafe(s);
  }).then(()=>undefined,(e:any)=>{ensureMemo.delete(key);throw e});
  ensureMemo.set(key,p);
 }
 return p;
}
export const ensureOwnerBootstrapColumn=()=>ensureSchemaOnce('user-owner-bootstrap',
 ['ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "ownerBootstrapPendingAt" TIMESTAMP(3)']);
export const ensureWebhookCreatedByColumn=()=>ensureSchemaOnce('webhook-created-by',
 [`ALTER TABLE "WebhookSubscription" ADD COLUMN IF NOT EXISTS "createdBy" TEXT DEFAULT ''`]);
