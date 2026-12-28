import {createHmac} from 'node:crypto';
import {prisma} from './prisma';
import {withSchemaLock} from './schema-lock';
import {trustedClientIp} from './auth-edge';
import {authSecret} from './session-security';
// Privacy-safe anti-abuse: only HMAC hashes of canonical email / IP are stored,
// never the raw values. Keyed by AUTH_SECRET so hashes aren't reversible by
// dictionary attack if the table leaks. AUTH_SECRET is REQUIRED (>=32 chars,
// same bar as lib/session-security.ts): there is deliberately no known/
// hardcoded fallback key — a missing/weak secret throws, and callers that
// check the guard fail closed instead of minting forgeable hashes.
const key=authSecret; // placeholder-aware (see lib/order-proof)
export const hashGuard=(kind:string,value:string)=>createHmac('sha256',key()).update(`${kind}:${value}`).digest('hex');
// Providers that deliver user+tag@ to user@ (plus addressing). Stripping the
// tag for these stops aliases claiming extra trials. Only Gmail also
// ignores dots in the local part;
// for every other provider dots are significant and kept. Domains are NOT
// merged across providers (john@outlook.com != john@hotmail.com) except
// googlemail.com, which Google documents as the same mailbox as gmail.com.
// Yahoo is deliberately absent: it uses hyphenated disposable addresses,
// not +tags, and stripping a hyphen suffix would merge distinct users.
const PLUS_TAG_DOMAINS=new Set([
 'gmail.com','googlemail.com',
 'outlook.com','hotmail.com','live.com','msn.com',
 'icloud.com','me.com','mac.com',
 'protonmail.com','proton.me','pm.me',
 'fastmail.com','zoho.com','zohomail.com',
 'aol.com','yandex.com','yandex.ru','gmx.com','gmx.net','web.de',
 'tutanota.com','tuta.io','tutamail.com',
]);
// Regional Microsoft domains (outlook.co.uk, hotmail.fr, live.in, …) share
// the same plus-addressing behaviour.
const PLUS_TAG_DOMAIN_RE=/^(outlook|hotmail|live|msn)\.[a-z]{2,}(\.[a-z]{2})?$/;
export function canonicalEmail(email:string){
 const e=email.trim().toLowerCase();const at=e.lastIndexOf('@');if(at<1)return e;
 let local=e.slice(0,at),domain=e.slice(at+1).replace(/\.+$/,''); // gmail.com. is the same mailbox: trailing-dot spelling must not mint a fresh trial claim / skip plus+dot canonicalisation
 if(domain==='googlemail.com')domain='gmail.com';
 if(PLUS_TAG_DOMAINS.has(domain)||PLUS_TAG_DOMAIN_RE.test(domain))
  local=local.split('+')[0];
 if(domain==='gmail.com')local=local.replace(/\./g,'');
 return `${local}@${domain}`;
}
export const emailGuardHash=(email:string)=>hashGuard('email',canonicalEmail(email));
// Canonical network identity for the trial claim: IPv4 as-is; IPv6 reduced
// to its /64 prefix (the usual per-subscriber allocation), so rotating the
// interface identifier inside one allocation cannot mint fresh claims.
// IPv4-mapped IPv6 (::ffff:a.b.c.d / ::ffff:xxxx:xxxx) buckets with the
// plain IPv4. Returns null for anything that is not a real IP.
export function canonicalIpPrefix(raw:string|null|undefined):string|null{
 if(!raw)return null;
 let ip=raw.trim().toLowerCase();
 if(ip.startsWith('['))ip=ip.slice(1,ip.indexOf(']')>0?ip.indexOf(']'):undefined);
 ip=ip.split('%')[0]; // strip zone id (fe80::1%eth0)
 const v4=/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
 if(v4)return v4.slice(1).every(o=>Number(o)<=255)?v4.slice(1).map(Number).join('.'):null;
 if(!ip.includes(':'))return null;
 // Expand an embedded IPv4 tail (::ffff:1.2.3.4) into two hextets.
 const tail=/^(.*:)(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
 if(tail){
  const o=tail.slice(2).map(Number);
  if(o.some(n=>n>255))return null;
  ip=`${tail[1]}${((o[0]<<8)|o[1]).toString(16)}:${((o[2]<<8)|o[3]).toString(16)}`;
 }
 const halves=ip.split('::');
 if(halves.length>2)return null;
 const parse=(s:string)=>s===''?[]:s.split(':');
 let groups:string[];
 if(halves.length===2){
  const head=parse(halves[0]),rest=parse(halves[1]);
  if(head.length+rest.length>7)return null;
  groups=[...head,...Array(8-head.length-rest.length).fill('0'),...rest];
 }else{
  groups=parse(ip);
  if(groups.length!==8)return null;
 }
 if(groups.some(g=>!/^[0-9a-f]{1,4}$/.test(g)))return null;
 const nums=groups.map(g=>parseInt(g,16));
 // IPv4-mapped: ::ffff:a.b.c.d — same host as the plain IPv4.
 if(nums.slice(0,5).every(n=>n===0)&&nums[5]===0xffff)
  return [nums[6]>>8,nums[6]&0xff,nums[7]>>8,nums[7]&0xff].join('.');
 return `${nums.slice(0,4).map(n=>n.toString(16)).join(':')}::/64`;
}
export const ipGuardHash=(req:Request)=>{
 const prefix=canonicalIpPrefix(trustedClientIp(req.headers));
 return prefix?hashGuard('ip',prefix):null;
};
// Self-healing DDL (same pattern as lib/support-tickets.ts): the Vercel
// build's `prisma db push` is non-fatal, so a deploy can go live before
// these tables exist in Postgres. Without this, trialClaim.create inside
// the create-store transaction threw P2021 (table missing) -> HTTP 500
// HTML -> onboarding showed only "Could not create store. Please try
// again." Creating the tables idempotently on first use fixes that class
// of failure permanently; schema.prisma models match this DDL.
let guardReady:Promise<void>|null=null;
export function ensureGuardTables():Promise<void>{
 if(!guardReady)guardReady=withSchemaLock(async(tx:any)=>{
  await tx.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "TrialClaim" (
   "id" TEXT NOT NULL PRIMARY KEY, "emailHash" TEXT NOT NULL, "ipHash" TEXT,
   "trialStartedAt" TIMESTAMP(3), "storeId" TEXT,
   "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
  await tx.$executeRawUnsafe(`ALTER TABLE "TrialClaim" ADD COLUMN IF NOT EXISTS "trialStartedAt" TIMESTAMP(3)`);
  await tx.$executeRawUnsafe(`ALTER TABLE "TrialClaim" ADD COLUMN IF NOT EXISTS "storeId" TEXT`);
  // Legacy claims: the claim row was created with the first store, so its
  // createdAt IS the original trial start.
  await tx.$executeRawUnsafe(`UPDATE "TrialClaim" SET "trialStartedAt"="createdAt" WHERE "trialStartedAt" IS NULL`);
  await tx.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "TrialClaim_emailHash_key" ON "TrialClaim"("emailHash")`);
  await tx.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "TrialClaim_ipHash_key" ON "TrialClaim"("ipHash")`);
 }).catch(e=>{guardReady=null;throw e});
 return guardReady;
}
// Owner-deleted emails CAN sign up again (Muzammil, Dec 24 reversal of the
// earlier blocklist rule). Existing DeletedAccountBlock rows are unblocked
// by dropping the legacy table; called best-effort from signup and owner
// delete so a cleanup failure never blocks either flow. No code writes or
// reads blocklist rows any more.
let blocksCleared:Promise<void>|null=null;
export function clearDeletedAccountBlocks():Promise<void>{
 // Once per process under the schema lock: the old unlocked DROP ran on
 // every signup/delete, taking an ACCESS EXCLUSIVE lock each time and
 // racing other instances' DDL. Failure clears the memo for retry;
 // callers already treat this as best-effort.
 if(!blocksCleared)blocksCleared=withSchemaLock(async(tx:any)=>{
  await tx.$executeRawUnsafe(`DROP TABLE IF EXISTS "DeletedAccountBlock"`);
 }).then(()=>undefined,(e:any)=>{blocksCleared=null;throw e});
 return blocksCleared;
}
export const TRIAL_MSG='One store and one free month per account/connection. Please contact support if you need help.';
// Trial-resume window (Muzammil, Dec 24): deleting an account/store and
// recreating with the same email does NOT reset the free month. The trial
// keeps running from its original start — days spent deleted still count —
// so the end date is always original start + 30 days.
export const TRIAL_MS=30*24*60*60*1000;
export const GRACE_MS=7*24*60*60*1000;
export function trialWindow(start:Date,now=new Date()){
 const endsAt=new Date(start.getTime()+TRIAL_MS);
 const graceEndsAt=new Date(endsAt.getTime()+GRACE_MS);
 return {startedAt:start,endsAt,graceEndsAt,
  resumed:start.getTime()<now.getTime()-60_000,
  status:now<endsAt?'trialing':now<graceEndsAt?'past_due':'paused',
  daysLeft:Math.max(0,Math.ceil((endsAt.getTime()-now.getTime())/86400_000))};
}
