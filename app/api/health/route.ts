import {NextResponse} from 'next/server';
import {assertProductionConfig} from '@/lib/owner-role';
export const dynamic='force-dynamic';
/**
 * Public uptime probe. Keep the build marker (deploy verification) and
 * ok/status, but never the config-problem list: naming which secrets /
 * mail settings are missing is a misconfiguration oracle for attackers.
 * Details go to server logs only, where the owner/coordinator reads them.
 */
export async function GET(){
 const problems=assertProductionConfig();
 if(problems.length)console.error('[health] production config problems:',problems.join('; '));
 return NextResponse.json(
  {ok:problems.length===0,service:'storvia',
   build:(process.env.VERCEL_GIT_COMMIT_SHA||'').slice(0,7)||undefined,
   time:new Date().toISOString()},
  {status:problems.length?503:200,headers:{'Cache-Control':'no-store'}});
}
