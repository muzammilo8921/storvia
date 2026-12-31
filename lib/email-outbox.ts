import {randomUUID} from 'node:crypto';
import {prisma} from './prisma';
import {withSchemaLock} from './schema-lock';
import {mailErrorCode,sendMailImmediate} from './mailer';
import {sanitizeHeaderValue} from './sanitize';
import {singleMailAddress,cleanMailHeaders} from './mail-boundary'; // dec30-next95

/**
 * Email outbox + retry.
 *
 * Order / status / newsletter mail used to be a single synchronous
 * sendMail() call: if the provider was down (or the seller's mailbox
 * password broke) the email was simply lost. Now those callers enqueue
 * (sendMail(..., {queue:true, idempotencyKey, kind}) in lib/mailer.ts):
 * the row is persisted first, one delivery attempt happens immediately
 * (so healthy-path latency is unchanged), and a failed attempt stays
 * 'pending' with exponential backoff for /api/cron/email-outbox to drain.
 *
 * OTP mail is NEVER queued: a code is only valid for 10 minutes, so
 * sendOtpMail() sends immediately and throws on failure as before.
 * Test emails likewise stay immediate so "test" means really tested.
 *
 * Idempotency: idempotencyKey is unique. Re-enqueueing the same key
 * (checkout retry, campaign resume, double status submit) returns the
 * existing row instead of mailing twice — including when it is already
 * 'sent' or 'dead'. Callers that legitimately send the same content
 * again must use a new key (or none: a random key is generated).
 *
 * The table is created idempotently at runtime (same self-heal pattern
 * as lib/support-tickets.ts / lib/abuse-guard.ts) because db-push is not
 * part of the build, so the live DB can lag prisma/schema.prisma. The
 * DDL below matches the EmailOutbox model.
 */
export const EMAIL_OUTBOX_MAX_ATTEMPTS=8;
// Delay before the NEXT attempt after attempt n fails (1-based):
// 1m, 5m, 15m, 1h, 3h, 6h, 12h — then dead-letter on attempt 8.
const BACKOFF_MINUTES=[1,5,15,60,180,360,720];
export function emailBackoffMs(attempts:number):number{
 const mins=BACKOFF_MINUTES[Math.min(Math.max(attempts,1),BACKOFF_MINUTES.length)-1];
 // +/-20% jitter so a provider outage does not retry every row in lockstep.
 return Math.round(mins*60_000*(0.8+Math.random()*0.4));
}
// A 'sending' row older than this was claimed by a process that died
// mid-send (deploy/timeout) and may be reclaimed. Sends time out at
// ~20s in lib/mailer.ts, so 10 minutes is safely past any live claim.
const STALE_CLAIM_MS=10*60_000;
// Sent/dead rows are pruned after this; bodies are scrubbed at send time.
const RETENTION_MS=30*24*3600_000;

let ready:Promise<void>|null=null;
export function ensureEmailOutboxTable():Promise<void>{
 if(!ready)ready=withSchemaLock(async(tx:any)=>{
  await tx.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "EmailOutbox" (
   "id" TEXT NOT NULL PRIMARY KEY, "idempotencyKey" TEXT NOT NULL,
   "kind" TEXT NOT NULL DEFAULT 'transactional', "storeId" TEXT,
   "toEmail" TEXT NOT NULL, "subject" TEXT NOT NULL, "html" TEXT NOT NULL,
   "text" TEXT NOT NULL DEFAULT '', "headers" TEXT NOT NULL DEFAULT '{}',
   "status" TEXT NOT NULL DEFAULT 'pending', "attempts" INTEGER NOT NULL DEFAULT 0,
   "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
   "lockedAt" TIMESTAMP(3), "lastError" TEXT NOT NULL DEFAULT '',
   "sentAt" TIMESTAMP(3),
   "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
   "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
  // Partial/older table (created by an earlier deploy or a manual push):
  // add any missing column instead of failing every enqueue.
  for(const col of [
   `"idempotencyKey" TEXT`,`"kind" TEXT NOT NULL DEFAULT 'transactional'`,`"storeId" TEXT`,
   `"toEmail" TEXT`,`"subject" TEXT`,`"html" TEXT`,`"text" TEXT NOT NULL DEFAULT ''`,
   `"headers" TEXT NOT NULL DEFAULT '{}'`,`"status" TEXT NOT NULL DEFAULT 'pending'`,
   `"attempts" INTEGER NOT NULL DEFAULT 0`,
   `"nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP`,
   `"lockedAt" TIMESTAMP(3)`,`"lastError" TEXT NOT NULL DEFAULT ''`,`"sentAt" TIMESTAMP(3)`,
   `"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP`,
   `"updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP`])
   await tx.$executeRawUnsafe(`ALTER TABLE "EmailOutbox" ADD COLUMN IF NOT EXISTS ${col}`);
  await tx.$executeRawUnsafe(
   `CREATE UNIQUE INDEX IF NOT EXISTS "EmailOutbox_idempotencyKey_key" ON "EmailOutbox"("idempotencyKey")`);
  await tx.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "EmailOutbox_status_nextAttemptAt_idx" ON "EmailOutbox"("status","nextAttemptAt")`);
  await tx.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "EmailOutbox_storeId_createdAt_idx" ON "EmailOutbox"("storeId","createdAt")`);
 }).catch(e=>{ready=null;throw e});
 return ready;
}

// Delegate exists after `prisma generate` (run by the build script).
const outbox=()=>(prisma as any).emailOutbox;

export interface EnqueueEmailInput{
 to:string;subject:string;html:string;text?:string;
 storeId?:string|null;headers?:Record<string,string>;
 kind?:string;idempotencyKey?:string;
}
export interface EnqueueEmailResult{
 outboxId:string;status:string;duplicate:boolean;
 /** True only when this call's immediate attempt really delivered. */
 sent:boolean;dev:boolean;via?:string;
 /** True when the row is durably queued for (further) delivery. */
 queued:boolean;
}

// dec30-next95: shared boundary cleaner — also drops envelope-override
// header names (Bcc/Cc/Reply-To/…) a stored headers blob could carry.
const cleanHeaders=cleanMailHeaders;

/** Persist one email. Never sends. Duplicate key = existing row returned. */
export async function enqueueEmail(input:EnqueueEmailInput){
 await ensureEmailOutboxTable();
 // dec30-next95: the old regex accepted "victim,attacker@y" (one @),
 // which nodemailer reroutes to the attacker only at delivery. One
 // bare mailbox or the enqueue refuses; stored legacy rows are caught
 // again in sendMailImmediate and dead-letter as EENVELOPE.
 const to=singleMailAddress(input.to)?.toLowerCase()||'';
 if(!to)throw Object.assign(
  new Error('Invalid email address.'),{code:'EENVELOPE'});
 const idempotencyKey=(input.idempotencyKey||'').trim().slice(0,300)
  ||`auto:${randomUUID()}`;
 const data={
  idempotencyKey,
  kind:(input.kind||'transactional').slice(0,80),
  storeId:input.storeId||null,
  toEmail:to,
  subject:sanitizeHeaderValue(input.subject,300)||'Storvia',
  html:String(input.html||''),
  text:String(input.text||''),
  headers:JSON.stringify(cleanHeaders(input.headers)),
  status:'pending',nextAttemptAt:new Date(),
 };
 try{
  const row=await outbox().create({data});
  return{row,duplicate:false};
 }catch(e:any){
  // Unique-key race / repeat enqueue: the first row wins, unchanged.
  if(e?.code!=='P2002')throw e;
  const row=await outbox().findUnique({where:{idempotencyKey}});
  if(!row)throw e;
  return{row,duplicate:true};
 }
}

/**
 * Claim + attempt delivery of one row. The claim is an atomic
 * updateMany on (status,nextAttemptAt/lockedAt), so two drains (cron +
 * immediate attempt, or two cron hits) can never send the same row
 * twice; the loser sees count 0 and skips. Attempts increment at claim
 * time, so a process dying mid-send still counts the attempt.
 */
export async function deliverOutboxRow(id:string):Promise<
 {outcome:'sent'|'dev'|'retry'|'dead'|'skipped';via?:string;error?:string}>{
 await ensureEmailOutboxTable();
 const now=new Date();
 const claimed=await outbox().updateMany({
  where:{id,OR:[
   {status:'pending',nextAttemptAt:{lte:now}},
   {status:'sending',lockedAt:{lt:new Date(now.getTime()-STALE_CLAIM_MS)}},
  ]},
  data:{status:'sending',lockedAt:now,attempts:{increment:1},updatedAt:now},
 });
 if(claimed.count!==1)return{outcome:'skipped'};
 // dec30-next81: every finalize below pins lockedAt=now (this claim's
 // fence). Pinning status='sending' alone let a claim that finished
 // after a stale-claim takeover overwrite the new owner's row
 // (sent/scrubbed/dead) and strand its delivery.
 const row=await outbox().findUnique({where:{id}});
 if(!row)return{outcome:'skipped'};
 // Suppression is re-checked at DELIVERY time, not just enqueue time:
 // a campaign/flow mail queued while the provider was down must not go
 // out days later to someone who unsubscribed in between, and marketing
 // mail must not leave a store suspended since it was queued. Lookup
 // failure throws into the retry path below (fail closed, never send
 // on an unverified suppression list).
 try{
 const MARKETING_KINDS=new Set(['newsletter','newsletter_welcome','welcome',
  'abandoned_cart','back_in_stock','campaign']);
 const isMarketing=MARKETING_KINDS.has(row.kind)||String(row.kind).startsWith('marketing_');
 if(isMarketing||row.storeId){
  let suppressed=false;
  if(row.storeId){
   const {blockedBySuppression}=await import('./notifications-center');
   suppressed=!!(await blockedBySuppression(row.storeId,row.toEmail,
    isMarketing?'campaign':row.kind));
   if(isMarketing&&!suppressed){
    const st=await prisma.store.findUnique({where:{id:row.storeId},select:{status:true}});
    suppressed=!st||st.status!=='active';
   }
  }else if(isMarketing){
   const {platformSuppressedEmails}=await import('./newsletter-campaigns');
   const {canonicalEmailIdentity}=await import('./email-identity');
   suppressed=(await platformSuppressedEmails([row.toEmail])).has(canonicalEmailIdentity(row.toEmail)); // set is canonical (next57)
  }
  if(suppressed){
   await outbox().updateMany({where:{id,status:'sending',lockedAt:now},data:{
    status:'dead',lockedAt:null,lastError:'SUPPRESSED: recipient unsubscribed/suppressed or store not active at delivery',
    html:'',text:'',headers:'{}',updatedAt:new Date()}}).catch((e:any)=>console.error('[Storvia mail] outbox finalize failed:',id,e?.code||'',e instanceof Error?e.message:e));
   return{outcome:'skipped',error:'SUPPRESSED'};
  }
 }
 }catch(e:any){
  // Suppression/store lookup failed: fail closed — schedule a retry
  // (attempt already counted at claim), never deliver unverified.
  const dead=row.attempts>=EMAIL_OUTBOX_MAX_ATTEMPTS;
  await outbox().updateMany({where:{id,status:'sending',lockedAt:now},data:{
   status:dead?'dead':'pending',lockedAt:null,
   nextAttemptAt:new Date(Date.now()+emailBackoffMs(row.attempts)),
   lastError:`SUPPRESSION_CHECK_FAILED: ${String(e?.message||e).slice(0,300)}`,
   updatedAt:new Date(),...(dead?{html:'',text:'',headers:'{}'}:{})}}).catch((e:any)=>console.error('[Storvia mail] outbox finalize failed:',id,e?.code||'',e instanceof Error?e.message:e));
  return{outcome:dead?'dead':'retry',error:'SUPPRESSION_CHECK_FAILED'};
 }
 let headers:Record<string,string>|undefined;
 // Corrupt/non-object headers must not read as {}: marketing rows carry
 // List-Unsubscribe there, and sending without it breaks the one-click
 // opt-out the recipient was promised. Dead-letter honestly, no send.
 if(String(row.headers||'').trim()&&String(row.headers).trim()!=='{}'){
  let h:any;try{h=JSON.parse(row.headers)}catch{h=null}
  if(!h||typeof h!=='object'||Array.isArray(h)){
   await outbox().updateMany({where:{id,status:'sending',lockedAt:now},data:{
    status:'dead',lockedAt:null,lastError:'HEADERS_CORRUPT: stored mail headers could not be read; not sent',
    html:'',text:'',headers:'{}',updatedAt:new Date()}}).catch((e:any)=>console.error('[Storvia mail] outbox finalize failed:',id,e?.code||'',e instanceof Error?e.message:e));
   return{outcome:'dead',error:'HEADERS_CORRUPT'};
  }
  headers=cleanHeaders(h);
 }
 // dec30-next81: re-verify claim ownership immediately before sending;
 // a takeover during the suppression/header checks means another drain
 // owns delivery now — sending anyway would double-mail.
 const fence=await outbox().updateMany({where:{id,status:'sending',lockedAt:now},
  data:{lockedAt:now,updatedAt:new Date()}});
 if(fence.count!==1)return{outcome:'skipped'};
 try{
  const r:any=await sendMailImmediate(row.toEmail,row.subject,row.html,
   row.text||undefined,{storeId:row.storeId||undefined,headers});
  if(r?.dev){
   // Dev-only unconfigured SMTP: mailer logged instead of sending.
   // Honest dead-letter, never a fake 'sent' (production throws instead
   // and is retried below, so fixing the config revives queued mail).
   await outbox().updateMany({where:{id,status:'sending',lockedAt:now},data:{
    status:'dead',lockedAt:null,lastError:'SMTP_NOT_CONFIGURED (dev: logged only)',
    html:'',text:'',updatedAt:new Date()}}).catch((e:any)=>console.error('[Storvia mail] outbox finalize failed:',id,e?.code||'',e instanceof Error?e.message:e));
   return{outcome:'dev',error:'SMTP_NOT_CONFIGURED'};
  }
  await outbox().updateMany({where:{id,status:'sending',lockedAt:now},data:{
   status:'sent',sentAt:new Date(),lockedAt:null,lastError:'',
   // Scrub the body once delivered: no reason to keep customer mail
   // content (order details, unsubscribe tokens) sitting in the DB.
   html:'',text:'',headers:'{}',updatedAt:new Date()}}).catch((e:any)=>console.error('[Storvia mail] outbox finalize failed:',id,e?.code||'',e instanceof Error?e.message:e));
  return{outcome:'sent',via:r?.via};
 }catch(e:any){
  const code=mailErrorCode(e);
  const detail=String(e?.message||e).slice(0,300);
  // Recipient/envelope rejection will fail identically forever; every
  // other failure (provider down, bad app password, not configured yet)
  // is retryable until the attempt cap.
  const permanent=code==='EENVELOPE';
  const dead=permanent||row.attempts>=EMAIL_OUTBOX_MAX_ATTEMPTS;
  await outbox().updateMany({where:{id,status:'sending',lockedAt:now},data:{
   status:dead?'dead':'pending',lockedAt:null,
   nextAttemptAt:new Date(Date.now()+emailBackoffMs(row.attempts)),
   lastError:`${code}: ${detail}`.slice(0,500),updatedAt:new Date(),
   ...(dead?{html:'',text:'',headers:'{}'}:{})}}).catch((e:any)=>console.error('[Storvia mail] outbox finalize failed:',id,e?.code||'',e instanceof Error?e.message:e));
  console.error('[Storvia mail] outbox attempt failed',
   {code,kind:row.kind,attempts:row.attempts,dead});
  return{outcome:dead?'dead':'retry',error:code};
 }
}

/**
 * Enqueue + one immediate attempt. This is what queued sendMail() does:
 * healthy provider = delivered now exactly as before; provider failure
 * = durably queued for cron retry instead of lost. Never throws for a
 * provider failure (the row is the receipt); it DOES throw when the row
 * itself cannot be persisted, so callers never believe mail is queued
 * when it is not.
 */
export async function enqueueAndAttemptEmail(
 input:EnqueueEmailInput):Promise<EnqueueEmailResult>{
 const {row,duplicate}=await enqueueEmail(input);
 if(row.status==='sent')
  return{outboxId:row.id,status:row.status,duplicate,sent:true,dev:false,queued:false};
 if(row.status==='dead')
  return{outboxId:row.id,status:row.status,duplicate,sent:false,
   dev:row.lastError.startsWith('SMTP_NOT_CONFIGURED'),queued:false};
 const r=await deliverOutboxRow(row.id);
 const after=await outbox().findUnique({where:{id:row.id},
  select:{status:true}}).catch(()=>null);
 const status=after?.status||row.status;
 return{outboxId:row.id,status,duplicate,
  sent:r.outcome==='sent'||status==='sent',
  dev:r.outcome==='dev',via:r.via,
  queued:status==='pending'||status==='sending'};
}

/** Drain due rows (cron worker). Sequential: SMTP providers rate-limit,
 *  and a bounded batch keeps one cron hit inside its time budget. */
export async function drainEmailOutbox(limit=50,deadlineMs=50_000){ // batch64 total bound
 await ensureEmailOutboxTable();
 const take=Math.min(200,Math.max(1,Math.floor(limit)||50));
 const now=new Date();
 const due=await outbox().findMany({
  where:{OR:[
   {status:'pending',nextAttemptAt:{lte:now}},
   {status:'sending',lockedAt:{lt:new Date(now.getTime()-STALE_CLAIM_MS)}},
  ]},
  orderBy:{nextAttemptAt:'asc'},take,select:{id:true},
 });
 let sent=0,retried=0,dead=0,dev=0,skipped=0,remaining=0;
 const deadline=Date.now()+Math.min(300_000,Math.max(1_000,deadlineMs));
 for(let oi=0;oi<due.length;oi++){const {id}=due[oi];
  if(Date.now()>deadline){remaining=due.length-oi;
   console.error('[email-outbox] deadline exceeded:',remaining,'row(s) not reached');break}
  const r=await deliverOutboxRow(id);
  if(r.outcome==='sent')sent++;
  else if(r.outcome==='retry')retried++;
  else if(r.outcome==='dead')dead++;
  else if(r.outcome==='dev')dev++;
  else skipped++;
 }
 // Bounded housekeeping: drop long-finished rows (bodies already scrubbed).
 const pruned=await outbox().deleteMany({where:{
  status:{in:['sent','dead']},
  updatedAt:{lt:new Date(Date.now()-RETENTION_MS)}}})
  .then((r:any)=>r.count)
  .catch((e:any)=>{console.error('[Storvia mail] outbox prune failed:',e?.code||'',e instanceof Error?e.message:e);return 0});
 const pending=await outbox().count({where:{status:{in:['pending','sending']}}})
  .catch(()=>-1);
 return{due:due.length,sent,retried,dead,dev,skipped,pruned,pending,remaining,deadlineExceeded:remaining>0};
}
