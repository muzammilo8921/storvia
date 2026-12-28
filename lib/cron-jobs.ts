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
export async function recordCron(id:string,status:string,result:unknown,trigger='cron'){
 const value=JSON.stringify({status,finishedAt:new Date().toISOString(),trigger,result:JSON.stringify(result).slice(0,500)});
 await prisma.platformSetting.upsert({where:{key:`cron:last:${id}`},create:{key:`cron:last:${id}`,value},update:{value}}).catch(()=>{});
}
export async function cronStatuses(){
 // DB failure is UNKNOWN, not "never ran".
 let unknown=false;
 const rows=await prisma.platformSetting.findMany({where:{key:{startsWith:'cron:last:'}}})
  .catch((e:any)=>{unknown=true;console.error('[cron] status read failed:',e?.code||'',e instanceof Error?e.message:e);return[] as any[]});
 const by=Object.fromEntries(rows.map((r:any)=>[r.key.replace('cron:last:',''),r.value]));
 return CRON_JOBS.map(j=>{let last=null;try{last=by[j.id]?JSON.parse(by[j.id]):null}catch{}return{...j,last,lastUnknown:unknown,secretConfigured:(process.env.CRON_SECRET||'').length>=16&&!isUnusableSecretValue('CRON_SECRET',process.env.CRON_SECRET)};});
}
