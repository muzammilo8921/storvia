import {createHmac} from 'node:crypto';
import {prisma} from './prisma';
import {clientIp} from './rate-limit';
// Privacy-safe anti-abuse: only HMAC hashes of canonical email / IP are stored,
// never the raw values. Keyed by AUTH_SECRET so hashes aren't reversible by
// dictionary attack if the table leaks.
const key=()=>process.env.AUTH_SECRET||process.env.NEXTAUTH_SECRET||'storvia-abuse-guard';
export const hashGuard=(kind:string,value:string)=>createHmac('sha256',key()).update(`${kind}:${value}`).digest('hex');
// Gmail ignores dots and +tags: a.b+1@gmail.com == ab@gmail.com. Canonicalize
// so aliases can't claim extra trials / dodge the deleted-account block.
export function canonicalEmail(email:string){
 const e=email.trim().toLowerCase();const at=e.lastIndexOf('@');if(at<1)return e;
 let local=e.slice(0,at),domain=e.slice(at+1);
 if(domain==='googlemail.com')domain='gmail.com';
 if(domain==='gmail.com')local=local.split('+')[0].replace(/\./g,'');
 return `${local}@${domain}`;
}
export const emailGuardHash=(email:string)=>hashGuard('email',canonicalEmail(email));
export const ipGuardHash=(req:Request)=>{const ip=clientIp(req.headers);return ip&&ip!=='local'&&ip!=='direct'?hashGuard('ip',ip):null};
// Self-healing DDL (same pattern as lib/support-tickets.ts): the Vercel
// build's `prisma db push` is non-fatal, so a deploy can go live before
// these tables exist in Postgres. Without this, trialClaim.create inside
// the create-store transaction threw P2021 (table missing) -> HTTP 500
// HTML -> onboarding showed only "Could not create store. Please try
// again." Creating the tables idempotently on first use fixes that class
// of failure permanently; schema.prisma models match this DDL.
let guardReady:Promise<void>|null=null;
export function ensureGuardTables():Promise<void>{
 if(!guardReady)guardReady=(async()=>{
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "DeletedAccountBlock" (
   "id" TEXT NOT NULL PRIMARY KEY, "emailHash" TEXT NOT NULL,
   "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
  await prisma.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "DeletedAccountBlock_emailHash_key" ON "DeletedAccountBlock"("emailHash")`);
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "TrialClaim" (
   "id" TEXT NOT NULL PRIMARY KEY, "emailHash" TEXT NOT NULL, "ipHash" TEXT,
   "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
  await prisma.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "TrialClaim_emailHash_key" ON "TrialClaim"("emailHash")`);
  await prisma.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "TrialClaim_ipHash_key" ON "TrialClaim"("ipHash")`);
 })().catch(e=>{guardReady=null;throw e});
 return guardReady;
}
export async function isDeletedAccountBlocked(email:string){
 try{await ensureGuardTables();
  return !!(await (prisma as any).deletedAccountBlock.findUnique({where:{emailHash:emailGuardHash(email)},select:{id:true}}))}catch{return false}
}
export const SUPPORT_MSG='This email cannot create a new account. Please contact support.';
export const TRIAL_MSG='One store and one free month per account/connection. Please contact support if you need help.';
