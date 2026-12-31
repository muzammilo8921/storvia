// Daily trial/billing job: reminders at 7/3/1 days, grace reminders,
// paused stamp (90-day data clock), 90-day final warning. Deduped per
// store+day via AuditLog. Vercel Cron sends Authorization: Bearer
// CRON_SECRET via lib/cron-auth (strong, constant-time, fail closed).
import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';import {sendMail} from '@/lib/mailer';import {escapeHtml} from '@/lib/utils';
import {getPlanAccess,planRecordFromStore,stampPausedIfNeeded,dataDeletionDate} from '@/lib/plan-state';
import {siteUrl} from '@/lib/site-url';
import {cronAuthError} from '@/lib/cron-auth';
import {jsonRoute} from '@/lib/api-error';
import {recordCron,runCronJob} from '@/lib/cron-jobs';
export const dynamic='force-dynamic';
async function GETHandler(req:Request){
 const authError=cronAuthError(req);if(authError)return authError;
 return runCronJob('trial-reminders',async()=>{
 const today=new Date().toISOString().slice(0,10);
 // batch65: deadline from the START and page-streamed processing.
 // The old shape loaded EVERY active store into memory (unbounded
 // scan) before the 50s deadline even started, so list time + mail
 // time overran the window and the run died unrecorded, re-mailing
 // the head next run. Now: 200-store pages, deadline checked per
 // store and per page; past budget = partial with remaining unknown
 // (counted as deadlineExceeded, never ok).
 const deadline=Date.now()+50_000;
 let sent=0,paused=0,mailFailed=0,failed=0,scanned=0,remaining=0;
 let cursor:string|undefined;
 pageLoop:
 for(;;){
  if(Date.now()>deadline){remaining=-1; // unknown tail
   console.error('[trial-reminders] deadline exceeded before page scan');break}
  const stores=await prisma.store.findMany({
   where:{status:'active'},
   include:{owner:{select:{email:true,name:true,emailVerifiedAt:true} as any}},
   orderBy:{id:'asc'},take:200,
   ...(cursor?{cursor:{id:cursor},skip:1}:{})});
  if(!stores.length)break;
  cursor=stores[stores.length-1].id;
  for(let si=0;si<stores.length;si++){const store=stores[si];scanned++;
  if(Date.now()>deadline){remaining=(stores.length-si);
   console.error('[trial-reminders] deadline exceeded:',remaining,'store(s) in page not reached, tail unknown');break pageLoop}
  // Legacy rows without trial dates: backfill from launch, never instant-pause.
  // Paid-plan legacy rows stay paid (+30d) — never downgrade to trialing.
  if(!store.trialStartedAt&&!store.currentPeriodEndsAt&&store.planStatus!=='paused'){
   const paidPlan=store.plan==='growth'||store.plan==='pro';
   // Pinned to the legacy shape read: a payment landing mid-cron set
   // currentPeriodEndsAt/planStatus, and the unconditional write then
   // downgraded a just-paid store back to trialing (or reset its period).
   await prisma.store.updateMany({where:{id:store.id,trialStartedAt:null,
     currentPeriodEndsAt:null,planStatus:store.planStatus} as any,
    data:(paidPlan
     ?{planStatus:'active',currentPeriodEndsAt:new Date(Date.now()+30*86400_000),pausedAt:null}
     :{trialStartedAt:new Date(),planStatus:'trialing'}) as any})
    .catch((e:any)=>{failed++;
     console.error('[trial-reminders] legacy backfill failed:',store.id,e?.code||'',e instanceof Error?e.message:e);
     return{count:0}});
   continue;
  }
  // Pending without a start stamp gets NO protection (plan-state fails
  // secure). Stamping "now" here would grant a fresh 7 days to a claim
  // of unknown age, defeating the pending cap — leave it unstamped.
  const rec=planRecordFromStore(store);const access=getPlanAccess(rec);
  const stamp=stampPausedIfNeeded(rec,access);
  if(stamp){
   // Pin planStatus+period read: paying mid-cron must not be paused over.
   const r=await prisma.store.updateMany({where:{id:store.id,
     planStatus:store.planStatus,currentPeriodEndsAt:store.currentPeriodEndsAt??null} as any,
    data:{planStatus:'paused',pausedAt:stamp.pausedAt} as any})
    .catch((e:any)=>{failed++;
     console.error('[trial-reminders] pause stamp failed:',store.id,e?.code||'',e instanceof Error?e.message:e);
     return{count:0}});
   if(!r.count)continue; // state moved (e.g. just paid): don't mail a stale paused warning
   paused++;}
  const deletion=dataDeletionDate({...rec,pausedAt:stamp?.pausedAt??rec.pausedAt});
  const finalWarning=!!deletion&&deletion.getTime()-Date.now()<7*86400_000&&deletion.getTime()>Date.now();
  if(!access.reminderDue&&access.level!=='paused'&&!finalWarning)continue;
  const kind=finalWarning?'trial.data_final_warning':access.level==='paused'?'trial.paused':
   access.level==='grace'?'trial.grace':'trial.reminder';
  // Claim-first under a per-store+kind+day lock: parallel cron runs both
  // passed the old check-then-mail and double-mailed. Audit row already
  // deduped even on mail failure, so claiming before sending keeps the
  // same semantics; sent flag is patched after.
  const claim=await prisma.$transaction(async(tx:any)=>{
   await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'trial-mail:'+store.id+':'+kind+':'+today}))`;
   const dupe=await tx.auditLog.findFirst({where:{storeId:store.id,action:kind,detail:{contains:today}}});
   if(dupe)return null;
   return tx.auditLog.create({data:{actorType:'system',storeId:store.id,action:kind,
    detail:JSON.stringify({day:today,sent:false,pending:true,daysLeft:access.daysLeft,graceDaysLeft:access.graceDaysLeft})}});
  }).catch((e:any)=>{failed++;
   console.error('[trial-reminders] mail claim failed:',store.id,kind,e?.code||'',e instanceof Error?e.message:e);
   return null}); // fail closed: unknown dedupe must not re-mail, but counted
  if(!claim)continue;
  const link=`${siteUrl()}/dashboard/${store.slug}/settings/billing`;
  const text=finalWarning
   ?`Your store "${store.name}" data will be deleted soon. Choose a plan to restore it: ${link}`
   :access.level==='paused'
   ?`Your store "${store.name}" is paused. Your data is safe for 90 days. Choose a plan to go live again: ${link}`
   :`${access.banner||'Your free month is ending.'} Choose a plan: ${link}`;
  // dec31-next117: verified inbox only — an unverified given email
  // (WhatsApp signup) must not receive billing mail; reserved
  // .invalid never (mailer also refuses centrally). Claim row above
  // still dedupes the day; sent flag stays false honestly.
  const mail=(store.owner as any).emailVerifiedAt?await sendMail((store.owner as any).email,`Storvia: ${store.name}`,
   `<div style="font-family:sans-serif"><p>${escapeHtml(text)}</p></div>`,text).catch(()=>null):null;
  await (prisma as any).auditLog.updateMany({where:{id:claim.id},
   data:{detail:JSON.stringify({day:today,sent:!!(mail as any)?.sent,daysLeft:access.daysLeft,graceDaysLeft:access.graceDaysLeft})}})
   .catch((e:any)=>{failed++;
    console.error('[trial-reminders] claim patch failed:',store.id,e?.code||'',e instanceof Error?e.message:e)});
  if((mail as any)?.sent)sent++;else mailFailed++;
 }
 } // pageLoop
 // Honesty: backfill/stamp/claim/patch DB failures were silent catches
 // indistinguishable from legit state-moved no-ops, so a run that
 // reminded nobody recorded ok. Counted now: partial + 500.
 let partial=mailFailed>0||failed>0||remaining!==0;
 if(!await recordCron('trial-reminders',partial?'partial':'ok',{stores:scanned,sent,paused,mailFailed,failed,remaining}))partial=true;
 return NextResponse.json({ok:!partial,stores:scanned,sent,paused,mailFailed,failed,remaining,deadlineExceeded:remaining!==0},{status:partial?500:200});
});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
