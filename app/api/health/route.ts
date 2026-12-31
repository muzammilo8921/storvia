import {NextResponse} from 'next/server';
import {assertProductionConfig} from '@/lib/owner-role';
import {recordLatency,latencySnapshot,circuitState,logEvent} from '@/lib/observability';
export const dynamic='force-dynamic';
/**
 * Public uptime probe. Keep the build marker (deploy verification) and
 * ok/status, but never the config-problem list: naming which secrets /
 * mail settings are missing is a misconfiguration oracle for attackers.
 * Details go to server logs only, where the owner/coordinator reads them.
 * next142: honest per-instance latency metrics (health-route samples on
 * this serverless instance since cold start — labelled, never claimed
 * as platform-wide p95; that needs a paid APM/OTEL collector).
 */
export async function GET(){
 const t0=performance.now();
 const problems=assertProductionConfig();
 if(problems.length)logEvent('error','health.config_problems',{count:problems.length,problems:problems.join('; ')});
 const ms=performance.now()-t0;
 recordLatency('/api/health',ms);
 return NextResponse.json(
  {ok:problems.length===0,service:'storvia',
   build:(process.env.VERCEL_GIT_COMMIT_SHA||'').slice(0,7)||undefined,
   time:new Date().toISOString(),
   metrics:{...latencySnapshot(),uptimeSec:Math.round(process.uptime()),
    memoryMB:Math.round(process.memoryUsage().rss/1048576),circuits:circuitState()}},
  {status:problems.length?503:200,headers:{'Cache-Control':'no-store'}});
}
