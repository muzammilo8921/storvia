import {NextResponse} from 'next/server';import {hashPassword,verifyPassword} from '@/lib/password';
import {logEvent} from '@/lib/observability'; // dec31-next143
import {readJsonCapped} from '@/lib/capped-body';
import {requireOwner} from '@/lib/auth';
import {sharedRateLimited} from '@/lib/auth-guard';
import {cronStatuses,recordCron} from '@/lib/cron-jobs';
import {jsonRoute} from '@/lib/api-error';
export const dynamic='force-dynamic';
async function GETHandler(){const o=await requireOwner();if(!o)return NextResponse.json({error:'Owner only.'},{status:403});
 return NextResponse.json({ok:true,jobs:await cronStatuses()});}
async function POSTHandler(req:Request){const o=await requireOwner();if(!o)return NextResponse.json({error:'Owner only.'},{status:403});
 const body=(await readJsonCapped(req,1048576))??{};const job=String(body?.job||'');
 if(await sharedRateLimited(null,'owner-cron-reauth',o.id,10,3600_000))return NextResponse.json({error:'Too many runs. Try later.'},{status:429});
 const okPw=!!(o as any).passwordHash&&await verifyPassword(String(body?.password||''),(o as any).passwordHash);
 if(!okPw)return NextResponse.json({error:'Enter your owner password to run this job.'},{status:401});
 const {assertOwnerFresh}=await import('@/lib/owner-admin');
 const stale=await assertOwnerFresh(o);
 if(stale&&!stale.ok)return NextResponse.json({error:stale.error},{status:stale.status});
 try{
  let result:any;
  if(job==='webhooks'){const {retryDueWebhooks}=await import('@/lib/webhooks-out');result=await retryDueWebhooks(50,40_000);}
  else if(job==='marketing'){const {runMarketingFlows}=await import('@/lib/marketing');const {processDueCampaigns}=await import('@/lib/newsletter-campaigns');let campaignFailed=false;const campaignRun=await processDueCampaigns('owner',20_000).catch((e:any)=>{campaignFailed=true;logEvent('error','owner.cron.campaigns_failed',{err:e?.code||'',message:e instanceof Error?e.message:String(e)});return {processed:0,failed:1}});if(campaignRun.failed>0)campaignFailed=true;result={flows:await runMarketingFlows({deadlineMs:20_000}),ownerCampaigns:campaignRun.processed,campaignFailed,campaignsFailed:campaignRun.failed};}
  else if(job==='abandoned-cart'){const {sendDueRecoveryEmails}=await import('@/lib/abandoned-cart');result=await sendDueRecoveryEmails({deadlineMs:40_000});}
  else if(job==='subscriptions'){const {runProductTypeSweeps}=await import('@/lib/product-types-server');const {siteUrl}=await import('@/lib/site-url');result=await runProductTypeSweeps(100,siteUrl(),undefined,40_000);}
  else if(job==='payment-reservations'){const {releaseExpiredReservations}=await import('@/lib/payment-reservation');let released=0;const stats:{listFailed:boolean;failed:number;deadlineExceeded?:boolean;remaining?:number}={listFailed:false,failed:0};const started=Date.now();for(let i=0;i<10;i++){const left=40_000-(Date.now()-started);if(left<1_000){stats.deadlineExceeded=true;break}const n=await releaseExpiredReservations({limit:100,stats,deadlineMs:left});released+=n;if(n<100||stats.listFailed||stats.deadlineExceeded)break;}result={released,listFailed:stats.listFailed,failed:stats.failed,deadlineExceeded:!!stats.deadlineExceeded};}
  else if(job==='email-outbox'){const {drainEmailOutbox}=await import('@/lib/email-outbox');result=await drainEmailOutbox(100,40_000);}
  else return NextResponse.json({error:'This job runs on schedule only.'},{status:400});
  // Same honesty as the cron routes: a job result carrying failures
  // (abandoned failed, outbox dead, webhook list/prune, sweep failed)
  // must not record ok just because the owner pressed the button.
  let partial=!!(result?.campaignFailed||result?.listFailed||result?.pruneFailed||result?.attemptFailed||result?.deadlineExceeded||result?.flows?.deadlineExceeded||(result?.flows?.failed||0)>0
   ||(result?.failed||0)>0||(result?.dead||0)>0||(typeof result?.pending==='number'&&result.pending<0));
  if(!await recordCron(job,partial?'partial':'ok',result,'owner'))partial=true;
  return NextResponse.json({ok:!partial,result,jobs:await cronStatuses()},{status:partial?502:200});
 }catch(e:any){logEvent('error','owner.cron.job_failed',{job,err:e?.code||'',message:e instanceof Error?e.message:String(e)});
  await recordCron(job,'failed',{error:'Job failed. See server logs.'},'owner');
  return NextResponse.json({error:'Job failed. See server logs.'},{status:502});}
}
export const GET=jsonRoute(GETHandler);export const POST=jsonRoute(POSTHandler);
