// Daily trial/billing job: reminders at 7/3/1 days, grace reminders,
// paused stamp (90-day data clock), 90-day final warning. Deduped per
// store+day via AuditLog. Vercel Cron sends Authorization: Bearer
// CRON_SECRET; fail closed in production when CRON_SECRET is unset.
import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';import {sendMail} from '@/lib/mailer';import {escapeHtml} from '@/lib/utils';
import {getPlanAccess,planRecordFromStore,stampPausedIfNeeded,dataDeletionDate} from '@/lib/plan-state';
import {siteUrl} from '@/lib/site-url';
export const dynamic='force-dynamic';
export async function GET(req:Request){
 const secret=process.env.CRON_SECRET||'';
 if(process.env.NODE_ENV==='production'&&!secret)
  return NextResponse.json({error:'Cron not configured'},{status:503});
 if(secret&&req.headers.get('authorization')!==`Bearer ${secret}`)
  return NextResponse.json({error:'Unauthorized'},{status:401});
 const today=new Date().toISOString().slice(0,10);
 const stores=await prisma.store.findMany({
  where:{status:{not:'suspended'}},
  include:{owner:{select:{email:true,name:true}}},take:1000}).catch(()=>[] as any[]);
 let sent=0,paused=0;
 for(const store of stores as any[]){
  // Legacy rows without trial dates: backfill from launch, never instant-pause.
  // Paid-plan legacy rows stay paid (+30d) — never downgrade to trialing.
  if(!store.trialStartedAt&&!store.currentPeriodEndsAt&&store.planStatus!=='paused'){
   const paidPlan=store.plan==='growth'||store.plan==='pro';
   await prisma.store.update({where:{id:store.id},
    data:(paidPlan
     ?{planStatus:'active',currentPeriodEndsAt:new Date(Date.now()+30*86400_000),pausedAt:null}
     :{trialStartedAt:new Date(),planStatus:'trialing'}) as any}).catch(()=>{});
   continue;
  }
  // Pending protection needs its start stamp (plan-state fails secure without it).
  if(store.paymentPending&&!store.paymentPendingSince){
   await prisma.store.update({where:{id:store.id},
    data:{paymentPendingSince:new Date()} as any}).catch(()=>{});
   store.paymentPendingSince=new Date();
  }
  const rec=planRecordFromStore(store);const access=getPlanAccess(rec);
  const stamp=stampPausedIfNeeded(rec,access);
  if(stamp){paused++;
   await prisma.store.update({where:{id:store.id},
    data:{planStatus:'paused',pausedAt:stamp.pausedAt} as any}).catch(()=>{});}
  const deletion=dataDeletionDate({...rec,pausedAt:stamp?.pausedAt??rec.pausedAt});
  const finalWarning=!!deletion&&deletion.getTime()-Date.now()<7*86400_000&&deletion.getTime()>Date.now();
  if(!access.reminderDue&&access.level!=='paused'&&!finalWarning)continue;
  const kind=finalWarning?'trial.data_final_warning':access.level==='paused'?'trial.paused':
   access.level==='grace'?'trial.grace':'trial.reminder';
  const dedupe=await (prisma as any).auditLog.findFirst({
   where:{storeId:store.id,action:kind,detail:{contains:today}}}).catch(()=>null);
  if(dedupe)continue;
  const link=`${siteUrl()}/dashboard/${store.slug}/settings/billing`;
  const text=finalWarning
   ?`Your store "${store.name}" data will be deleted soon. Choose a plan to restore it: ${link}`
   :access.level==='paused'
   ?`Your store "${store.name}" is paused. Your data is safe for 90 days. Choose a plan to go live again: ${link}`
   :`${access.banner||'Your free month is ending.'} Choose a plan: ${link}`;
  const mail=await sendMail(store.owner.email,`Storvia: ${store.name}`,
   `<div style="font-family:sans-serif"><p>${escapeHtml(text)}</p></div>`,text).catch(()=>null);
  await (prisma as any).auditLog.create({data:{actorType:'system',storeId:store.id,action:kind,
   detail:JSON.stringify({day:today,sent:!!(mail as any)?.sent,daysLeft:access.daysLeft,graceDaysLeft:access.graceDaysLeft})}}).catch(()=>{});
  if((mail as any)?.sent)sent++;
 }
 return NextResponse.json({ok:true,stores:stores.length,sent,paused});
}
