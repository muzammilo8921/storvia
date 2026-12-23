import {NextResponse} from 'next/server';
import {logActivity} from '@/lib/auth';
import {clientIp} from '@/lib/rate-limit';
import {sharedRateLimited} from '@/lib/auth-guard';
export const dynamic='force-dynamic';
/**
 * CSP violation reports (report-uri in next.config.mjs). Public by design
 * (browsers send these unauthenticated), so: shared per-IP cap, 8KB body
 * cap, and only directive + blocked-origin are logged — never the full
 * blocked URL (may carry tokens/query strings). Always 204: a report
 * endpoint must not become an oracle or break the page that sent it.
 */
export async function POST(req:Request){
 try{
  if(await sharedRateLimited(null,'csp-report',clientIp(req.headers),60,60_000))
   return new NextResponse(null,{status:204});
  const text=(await req.text()).slice(0,8192);
  const body=JSON.parse(text||'{}');
  const r=body['csp-report']||body;
  const directive=String(r['violated-directive']||r.effectiveDirective||'unknown').slice(0,80);
  let blocked='unknown';
  try{blocked=new URL(String(r['blocked-uri']||r.blockedURL||'')).origin}catch{blocked=String(r['blocked-uri']||'').slice(0,40)}
  await logActivity('csp','csp.violation',`${directive} blocked=${blocked}`);
 }catch{/* malformed report: drop silently */}
 return new NextResponse(null,{status:204});
}
