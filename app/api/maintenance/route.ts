import {NextResponse} from 'next/server';
import {getPlatformSettings} from '@/lib/owner-settings';
import {maintenanceMessage} from '@/lib/maintenance-gate';
import {checkRateLimit,clientIp} from '@/lib/rate-limit';
import {jsonRoute} from '@/lib/api-error';
export const runtime='nodejs';
export const dynamic='force-dynamic';
// Middleware-only maintenance resolve (dec31-next119): {on,message} from
// the STRICT platform-settings read, so a DB error is a 503 here — never
// a guessed "off" that silently re-opens a paused site, and never a
// guessed "on" that takes a live site down. Middleware caches 5s per
// instance (positive + negative, failures never cached) and fails open
// on a resolve failure: if settings cannot be read the app is already
// broken, and the owner paths stay exempt either way so the owner can
// always reach Settings. The state/message are visitor-facing by
// design (the maintenance page shows them); no other setting leaks.
const headers={'Cache-Control':'no-store'};
let cache:{at:number;body:{on:boolean;message:string}}|null=null;
async function GETHandler(req:Request){
 // Exempt from the middleware API limit (middleware-internal), so
 // throttle here like domains/resolve: generous for cached middleware
 // lookups, caps direct DB hammering. The 5s module cache below means
 // even an unthrottled flood costs one settings read per window.
 if(!checkRateLimit(`maintenance:${clientIp(req.headers)}`,1200,60_000).allowed)
  return NextResponse.json({error:'Too many requests.'},{status:429,headers});
 try{
  if(cache&&Date.now()-cache.at<5_000)
   return NextResponse.json(cache.body,{headers});
  const s=await getPlatformSettings(true);
  const body={on:s.maintenance==='on',message:maintenanceMessage(s.maintenanceMessage)};
  cache={at:Date.now(),body};
  return NextResponse.json(body,{headers});
 }catch{
  return NextResponse.json({error:'Maintenance lookup unavailable.'},{status:503,headers});
 }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
