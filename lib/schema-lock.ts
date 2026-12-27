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
