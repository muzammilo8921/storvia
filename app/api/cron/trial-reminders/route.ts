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
 // Default-deny (active only), paged (no silent 1000-store cap), and
 // no .catch(() => []): a DB failure must fail the cron run honestly,
 // not report {ok:true, stores:0} while reminders never went out.
 const stores:any[]=[];let cursor:string|undefined;
 for(;;){
  const batch=await prisma.store.findMany({
   where:{status:'active'},
   include:{owner:{select:{email:true,name:true}}},
   orderBy:{id:'asc'},take:1000,
   ...(cursor?{cursor:{id:cursor},skip:1}:{})});
  stores.push(...batch);
  if(batch.length<1000)break;
  cursor=batch[batch.length-1].id;
 }
 let sent=0,paused=0,mailFailed=0,failed=0;
 // batch64 deadline: unbounded sequential mail over every active
 // store was killed mid-run by the platform, no record written and
 // the same head stores re-mailed next run. Stop at 50s, report the
 // remainder as partial (dedup claims make the retry safe).
 const deadline=Date.now()+50_000;let remaining=0;
 for(let si=0;si<stores.length;si++){const store=stores[si];
  if(Date.now()>deadline){remaining=stores.length-si;
   console.error('[trial-reminders] deadline exceeded:',remaining,'store(s) not reached');break}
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
  const mail=await sendMail(store.owner.email,`Storvia: ${store.name}`,
   `<div style="font-family:sans-serif"><p>${escapeHtml(text)}</p></div>`,text).catch(()=>null);
  await (prisma as any).auditLog.updateMany({where:{id:claim.id},
   data:{detail:JSON.stringify({day:today,sent:!!(mail as any)?.sent,daysLeft:access.daysLeft,graceDaysLeft:access.graceDaysLeft})}})
   .catch((e:any)=>{failed++;
    console.error('[trial-reminders] claim patch failed:',store.id,e?.code||'',e instanceof Error?e.message:e)});
  if((mail as any)?.sent)sent++;else mailFailed++;
 }
 // Honesty: backfill/stamp/claim/patch DB failures were silent catches
 // indistinguishable from legit state-moved no-ops, so a run that
 // reminded nobody recorded ok. Counted now: partial + 500.
 let partial=mailFailed>0||failed>0||remaining>0;
 if(!await recordCron('trial-reminders',partial?'partial':'ok',{stores:stores.length,sent,paused,mailFailed,failed,remaining}))partial=true;
 return NextResponse.json({ok:!partial,stores:stores.length,sent,paused,mailFailed,failed,remaining,deadlineExceeded:remaining>0},{status:partial?500:200});
});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
