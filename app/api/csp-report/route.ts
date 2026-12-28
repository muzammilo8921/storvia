import {NextResponse} from 'next/server';
import {logActivity} from '@/lib/auth';
import {clientIp} from '@/lib/rate-limit';
import {sharedRateLimited} from '@/lib/auth-guard';
import {jsonRoute} from '@/lib/api-error';
export const dynamic='force-dynamic';
/**
 * CSP violation reports (report-uri in next.config.mjs). Public by design
 * (browsers send these unauthenticated), so: shared per-IP cap, 8KB body
 * cap, and only directive + blocked-origin are logged — never the full
 * blocked URL (may carry tokens/query strings). Always 204: a report
 * endpoint must not become an oracle or break the page that sent it.
 */
async function POSTHandler(req:Request){
 try{
  if(await sharedRateLimited(null,'csp-report',clientIp(req.headers),60,60_000))
   return new NextResponse(null,{status:204});
  if(Number(req.headers.get('content-length')||0)>8192)
   return new NextResponse(null,{status:204});
  // Stream-cap the body: slicing after req.text() does not bound memory.
  let text='';
  if(req.body){const reader=req.body.getReader();const dec=new TextDecoder();
   for(;;){const{done,value}=await reader.read();if(done)break;
    text+=dec.decode(value,{stream:true});
    if(text.length>8192){await reader.cancel().catch(()=>{});return new NextResponse(null,{status:204});}}}
  const body=JSON.parse(text||'{}');
  // report-uri: {csp-report:{...}}; report-to: [{type,body:{...}}]
  const reports=Array.isArray(body)?body.filter((x:any)=>x?.type==='csp-violation'):[];
  // A report-to batch with no CSP violations (other report types, or a
  // crafted array) logged a directive=unknown row: unauthenticated log
  // spam with no violation behind it. Drop it like a malformed report.
  if(Array.isArray(body)&&!reports.length)return new NextResponse(null,{status:204});
  const r=Array.isArray(body)?(reports[0]?.body||{}):(body['csp-report']||body);
  const directive=String(r['violated-directive']||r.effectiveDirective||'unknown')
   .replace(/[^a-z0-9-]/gi,'').slice(0,80)||'unknown';
  let blocked='unknown';
  try{const u=new URL(String(r['blocked-uri']||r.blockedURL||''));
   // data:/blob:/javascript: origins serialise as "null" — log the
   // scheme only, never the raw value (may carry tokens/payload).
   blocked=u.origin&&u.origin!=='null'?u.origin:`${u.protocol.replace(/:$/,'')}:`;
  }catch{/* never log raw: may carry tokens */}
  // directive= prefix: bare `${directive} …` let an unauthenticated caller
  // set directive=<victim-slug> and inject a row into that seller's
  // activity log (legacy scope matches detail starting '<slug> ').
  await logActivity('csp','csp.violation',
   `directive=${directive} blocked=${blocked}${reports.length>1?` extra=${reports.length-1}`:''}`);
 }catch{/* malformed report: drop silently */}
 return new NextResponse(null,{status:204});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
