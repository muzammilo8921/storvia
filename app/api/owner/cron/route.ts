import {NextResponse} from 'next/server';import bcrypt from 'bcryptjs';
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
 const okPw=!!(o as any).passwordHash&&await bcrypt.compare(String(body?.password||''),(o as any).passwordHash);
 if(!okPw)return NextResponse.json({error:'Enter your owner password to run this job.'},{status:401});
 const {assertOwnerFresh}=await import('@/lib/owner-admin');
 const stale=await assertOwnerFresh(o);
 if(stale&&!stale.ok)return NextResponse.json({error:stale.error},{status:stale.status});
 try{
  let result:any;
  if(job==='webhooks'){const {retryDueWebhooks}=await import('@/lib/webhooks-out');result=await retryDueWebhooks(50);}
  else if(job==='marketing'){const {runMarketingFlows}=await import('@/lib/marketing');const {processDueCampaigns}=await import('@/lib/newsletter-campaigns');result={flows:await runMarketingFlows(),ownerCampaigns:await processDueCampaigns('owner').catch((e:any)=>({error:String(e?.message||e)}))};}
  else if(job==='abandoned-cart'){const {sendDueRecoveryEmails}=await import('@/lib/abandoned-cart');result=await sendDueRecoveryEmails({});}
  else if(job==='subscriptions'){const {runProductTypeSweeps}=await import('@/lib/product-types-server');const {siteUrl}=await import('@/lib/site-url');result=await runProductTypeSweeps(100,siteUrl());}
  else if(job==='payment-reservations'){const {releaseExpiredReservations}=await import('@/lib/payment-reservation');let released=0;for(let i=0;i<10;i++){const n=await releaseExpiredReservations({limit:100});released+=n;if(n<100)break;}result={released};}
  else if(job==='email-outbox'){const {drainEmailOutbox}=await import('@/lib/email-outbox');result=await drainEmailOutbox(100);}
  else return NextResponse.json({error:'This job runs on schedule only.'},{status:400});
  await recordCron(job,'ok',result,'owner');
  return NextResponse.json({ok:true,result,jobs:await cronStatuses()});
 }catch(e:any){await recordCron(job,'failed',{error:String(e?.message||e)},'owner');return NextResponse.json({error:String(e?.message||'Job failed.')},{status:502});}
}
export const GET=jsonRoute(GETHandler);export const POST=jsonRoute(POSTHandler);
