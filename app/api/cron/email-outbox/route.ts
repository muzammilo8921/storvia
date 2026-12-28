// Drain the email outbox: retry due order/status/newsletter mail with
// backoff (lib/email-outbox.ts). CRON_SECRET-gated via lib/cron-auth
// (strong, constant-time, fail closed in prod) like every cron route.
// Vercel Cron (vercel.json) is the daily backstop; an external scheduler
// POSTing every few minutes with the same bearer secret gives tight
// retries. Optional JSON body / query: {limit?: number} (max 200).
import {NextResponse} from 'next/server';
import {readJsonCapped} from '@/lib/capped-body';
import {drainEmailOutbox} from '@/lib/email-outbox';
import {cronAuthError} from '@/lib/cron-auth';
import {jsonRoute} from '@/lib/api-error';
import {recordCron,runCronJob} from '@/lib/cron-jobs';
export const dynamic='force-dynamic';
async function handle(req:Request){
 const authError=cronAuthError(req);if(authError)return authError;
 return runCronJob('email-outbox',async()=>{
 const body:any=(await readJsonCapped(req,16384))??{};
 const limit=Number(body?.limit)||Number(new URL(req.url).searchParams.get('limit'))||50;
 // Drain in bounded batches while rows keep flowing, so one hit clears
 // a backlog without an unbounded run.
 let total={due:0,sent:0,retried:0,dead:0,dev:0,skipped:0,pruned:0,pending:0,remaining:0,deadlineExceeded:false};
 const deadline=Date.now()+50_000; // batch64: 5x200 sequential SMTP, one total budget
 for(let i=0;i<5;i++){
  const left=deadline-Date.now();
  if(left<1_000){total.deadlineExceeded=true;break}
  const r=await drainEmailOutbox(limit,left);
  if(r.deadlineExceeded){total.deadlineExceeded=true;total.remaining=r.remaining}
  total={due:total.due+r.due,sent:total.sent+r.sent,retried:total.retried+r.retried,
   dead:total.dead+r.dead,dev:total.dev+r.dev,skipped:total.skipped+r.skipped,
   pruned:total.pruned+r.pruned,pending:r.pending,remaining:total.remaining,deadlineExceeded:total.deadlineExceeded};
  if(r.due<Math.min(200,Math.max(1,limit)))break;
 }
 // dead = mail permanently failed this run; pending=-1 = count
 // query failed. Either recorded ok before (cron honesty).
 let partial=total.dead>0||total.pending<0||total.deadlineExceeded;
 if(!await recordCron('email-outbox',partial?'partial':'ok',total))partial=true;
 return NextResponse.json({ok:!partial,...total},{status:partial?500:200});
});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(handle);
export const POST=jsonRoute(handle);
