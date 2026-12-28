import {prisma} from './prisma';
import {isPlaceholderEnvValue,isUnusableSecretValue} from './env-placeholders';
export const CRON_JOBS=[
 {id:'trial-reminders',label:'Trial reminders',scheduleUtc:'06:00 UTC daily'},
 {id:'webhooks',label:'Webhook retries',scheduleUtc:'07:00 UTC daily'},
 {id:'marketing',label:'Marketing flows',scheduleUtc:'07:00 UTC daily'},
 {id:'subscriptions',label:'Subscriptions',scheduleUtc:'08:00 UTC daily'},
 {id:'abandoned-cart',label:'Abandoned cart',scheduleUtc:'09:00 UTC daily'},
 {id:'payment-reservations',label:'Payment reservations',scheduleUtc:'10:00 UTC daily'},
 {id:'media-gc',label:'Media cleanup (orphaned uploads)',scheduleUtc:'11:00 UTC daily'},
 {id:'email-outbox',label:'Email outbox retries',scheduleUtc:'05:00 UTC daily + external scheduler'},
];
export async function recordCron(id:string,status:string,result:unknown,trigger='cron'):Promise<boolean>{
 const value=JSON.stringify({status,finishedAt:new Date().toISOString(),trigger,result:JSON.stringify(result).slice(0,500)});
 // A failed record write was swallowed: the status page kept showing
 // the PREVIOUS run as if current, and the cron route answered ok.
 // Exact log + false, so callers record partial instead of ok.
 return prisma.platformSetting.upsert({where:{key:`cron:last:${id}`},create:{key:`cron:last:${id}`,value},update:{value}})
  .then(()=>true)
  .catch((e:any)=>{console.error('[cron] record write failed:',id,e?.code||'',e instanceof Error?e.message:e);return false});
}
/** Run a cron job body (auth already passed by the caller): a throw
 *  before recordCron left the PREVIOUS run's ok on the status page —
 *  the scheduler saw 500, the owner panel showed healthy. Record
 *  'failed' (exact log, generic stored error), then rethrow so the
 *  route still answers 500. record=false for dry runs. */
export async function runCronJob<T>(id:string,fn:()=>Promise<T>,record=true):Promise<T>{
 try{return await fn()}
 catch(e:any){console.error('[cron] job failed:',id,e?.code||'',e instanceof Error?e.message:e);
  if(record)await recordCron(id,'failed',{error:'Job failed. See server logs.'});
  throw e}
}
export async function cronStatuses(){
 // DB failure is UNKNOWN, not "never ran".
 let unknown=false;
 const rows=await prisma.platformSetting.findMany({where:{key:{startsWith:'cron:last:'}}})
  .catch((e:any)=>{unknown=true;console.error('[cron] status read failed:',e?.code||'',e instanceof Error?e.message:e);return[] as any[]});
 const by=Object.fromEntries(rows.map((r:any)=>[r.key.replace('cron:last:',''),r.value]));
 return CRON_JOBS.map(j=>{let last=null;let bad=false;try{last=by[j.id]?JSON.parse(by[j.id]):null}catch{bad=true}
  // A stored-but-unparseable record is UNKNOWN, not "never ran".
  return{...j,last,lastUnknown:unknown||bad,secretConfigured:(process.env.CRON_SECRET||'').length>=16&&!isUnusableSecretValue('CRON_SECRET',process.env.CRON_SECRET)};});
}
