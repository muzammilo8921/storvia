// Vercel project-domain attach/detach/status (jan batch 11, parity 17 C1/C2).
// DNS verification alone never made a domain serve: nothing attached it to
// the hosting project, so no TLS certificate was provisioned. This module is
// that missing half. Server-only; token from env, never sent to the client.
// Unconfigured is an honest state, not a fake "connected": callers surface
// sslStatus 'not-configured' and the exact env vars the owner must set.
import {platformIntegrations,platformIntegrationsStrict} from './platform-integrations';
const API='https://api.vercel.com';

export type SslStatus='not-configured'|'provisioning'|'active'|'failed';
export async function vercelDomainsConfigured():Promise<boolean>{
 const c=await platformIntegrations();
 return Boolean(c.vercelToken&&c.vercelProjectId);
}
export const VERCEL_DOMAINS_HINT='Owner panel > Settings > Integrations mein Vercel token aur project ID save karein, phir verified domains aur SSL khud lag jayega. Tab tak domain Vercel project mein haath se add karein.';

async function call(method:string,path:string,body?:unknown,timeoutMs=10_000,
 cfg?:Awaited<ReturnType<typeof platformIntegrations>>,deadline?:number):Promise<{status:number;data:any}>{
 const c=cfg||await platformIntegrations();
 const team=c.vercelTeamId;
 // Deadline-aware: config reads above count against the caller's total
 // budget. The old Math.max(500,…) floor started a fresh >=500ms fetch
 // even when the budget was already spent on DB reads, so a detach
 // attempt could overshoot its fair share (and the domain-claim lock
 // budget) by config+fetch+retry. Past the deadline: no fetch at all.
 const budget=deadline?deadline-Date.now():timeoutMs;
 if(budget<=0)throw Object.assign(new Error('detach budget exhausted'),{code:'BUDGET'});
 const r=await fetch(`${API}${path}${team?`${path.includes('?')?'&':'?'}teamId=${encodeURIComponent(team)}`:''}`,{
  method,
  headers:{authorization:`Bearer ${c.vercelToken}`,'content-type':'application/json'},
  signal:AbortSignal.timeout(Math.max(1,Math.min(10_000,budget))),
  ...(body!==undefined?{body:JSON.stringify(body)}:{}),
 });
 return{status:r.status,data:await r.json().catch(()=>null)};
}
export type DomainAttachResult={ok:boolean;sslStatus:SslStatus;detail:string};

/** One config read raced against the caller's deadline (same pattern
 *  as detachDomain): attach/status read config 3-5 times unbounded, so
 *  a slow DB + sequential twin attach held verify open for minutes and
 *  the eventual save hit lock contention (409) after hosting attached. */
async function configWithin(deadline:number){
 let timer:ReturnType<typeof setTimeout>|undefined;
 const c=await Promise.race([
  platformIntegrationsStrict().catch((e:any)=>{
   console.error('[vercel-domains] config read failed:',e?.code||'',e instanceof Error?e.message:e);return null}),
  new Promise<null>(r=>{timer=setTimeout(()=>r(null),Math.max(1,deadline-Date.now()))}),
 ]).finally(()=>clearTimeout(timer));
 return c;
}

/** Attach a DNS-verified domain to the Vercel project (idempotent: already
 *  attached to this project is ok; attached to a DIFFERENT project is a
 *  plain failure, never silently claimed). Total time bounded by
 *  timeoutMs across config + attach + status. */
export async function attachDomain(domain:string,timeoutMs=20_000):Promise<DomainAttachResult>{
 const deadline=Date.now()+timeoutMs;
 const c=await configWithin(deadline);
 if(deadline-Date.now()<=0)return{ok:false,sslStatus:'failed',detail:`Could not attach ${domain} for hosting/SSL in time. Try Verify again.`};
 if(!c?.vercelToken||!c.vercelProjectId)return{ok:false,sslStatus:'not-configured',detail:VERCEL_DOMAINS_HINT};
 const proj=encodeURIComponent(c.vercelProjectId);
 try{
  const r=await call('POST',`/v10/projects/${proj}/domains`,{name:domain},timeoutMs,c,deadline);
  if(r.status>=200&&r.status<300)return domainHostingStatus(domain,Math.max(1,deadline-Date.now()));
  if(r.status===409){
   const existing=await call('GET',`/v9/projects/${proj}/domains/${encodeURIComponent(domain)}`,undefined,timeoutMs,c,deadline);
   if(existing.status===200)return domainHostingStatus(domain,Math.max(1,deadline-Date.now()));
   return{ok:false,sslStatus:'failed',detail:`${domain} is already attached to a different Vercel project. Remove it there first.`};
  }
  const msg=r.data?.error?.message||`Vercel returned ${r.status}.`;
  return{ok:false,sslStatus:'failed',detail:`Could not attach ${domain} for hosting/SSL: ${msg}`};
 }catch(e:any){
  console.error('[vercel-domains] attach failed:',domain,e?.code||'',e instanceof Error?e.message:e);
  return{ok:false,sslStatus:'failed',detail:`Could not reach Vercel to attach ${domain}. Try Verify again.`};
 }
}

/** Live hosting state: attached + Vercel-verified + DNS config not
 *  misconfigured = SSL active. Anything less is 'provisioning' with the
 *  reason, never a dead "connected". Bounded by timeoutMs total. */
export async function domainHostingStatus(domain:string,timeoutMs=15_000):Promise<DomainAttachResult>{
 const deadline=Date.now()+timeoutMs;
 const c=await configWithin(deadline);
 if(deadline-Date.now()<=0)return{ok:false,sslStatus:'failed',detail:`Hosting check for ${domain} timed out. Try Verify again.`};
 if(!c?.vercelToken||!c.vercelProjectId)return{ok:false,sslStatus:'not-configured',detail:VERCEL_DOMAINS_HINT};
 try{
  const [proj,config]=await Promise.all([
   call('GET',`/v9/projects/${encodeURIComponent(c.vercelProjectId)}/domains/${encodeURIComponent(domain)}`,undefined,timeoutMs,c,deadline),
   call('GET',`/v6/domains/${encodeURIComponent(domain)}/config`,undefined,timeoutMs,c,deadline),
  ]);
  if(proj.status===404)return{ok:false,sslStatus:'provisioning',detail:`${domain} is not attached to hosting yet. Press Verify DNS to attach it.`};
  if(proj.status!==200)return{ok:false,sslStatus:'failed',detail:`Hosting check for ${domain} failed (Vercel ${proj.status}).`};
  const misconfigured=config.data?.misconfigured===true;
  if(proj.data?.verified&&!misconfigured)
   return{ok:true,sslStatus:'active',detail:`${domain} is live with SSL.`};
  if(misconfigured)
   return{ok:false,sslStatus:'provisioning',detail:`Setting up SSL for ${domain}. If this lasts over an hour, check the DNS records below and that your CAA records allow letsencrypt.org.`};
  return{ok:false,sslStatus:'provisioning',detail:`Setting up SSL for ${domain} — this usually takes a few minutes.`};
 }catch(e:any){
  console.error('[vercel-domains] status failed:',domain,e?.code||'',e instanceof Error?e.message:e);
  return{ok:false,sslStatus:'failed',detail:`Could not reach Vercel to check ${domain}.`};
 }
}

export type DetachResult={ok:boolean;detail:string;retryable?:boolean};
export async function detachDomain(domain:string,timeoutMs=10_000):Promise<DetachResult>{
 // One config read, counted against the deadline: the old path read
 // config three times (configured? + call + project()) with no budget
 // accounting, then fetched with a 500ms floor — total detach time
 // was config×3 + fetch per attempt, past the shared total budget.
 const deadline=Date.now()+timeoutMs;
 // The config read itself is raced against the deadline: it is a DB
 // read with no timeout of its own, so a hung/slow DB held the
 // caller's domain-claim lock far past the total detach budget even
 // though the fetch was budget-capped (the deadline was only checked
 // after the read returned). Losing the race = budget note, no fetch;
 // the orphaned read settles on its own and writes nothing.
 let configFailed=false;let timer:ReturnType<typeof setTimeout>|undefined;
 const c=await Promise.race([
  platformIntegrationsStrict().catch((e:any)=>{configFailed=true;
   console.error('[vercel-domains] detach config read failed:',e?.code||'',e instanceof Error?e.message:e);return null}),
  new Promise<null>(r=>{timer=setTimeout(()=>r(null),Math.max(1,timeoutMs))}),
 ]).finally(()=>clearTimeout(timer));
 // Budget first: a config read that lost the race returns null, which
 // must read as retryable budget exhaustion, not "not configured"
 // (non-retryable — the twin host's share would never retry this one).
 if(deadline-Date.now()<=0)
  return{ok:false,retryable:true,detail:`Could not detach ${domain} from hosting (detach budget exhausted before the request). Remove it in the Vercel project settings.`};
 // Unconfigured is not success: callers only surface !ok notes, so
 // ok:true here silently orphaned the host+cert on the project.
 // Config-read failure is retryable and must not read as unconfigured.
 if(configFailed)return{ok:false,retryable:true,detail:`Could not detach ${domain} from hosting (hosting config could not be read). Remove it in the Vercel project settings.`};
 if(!c?.vercelToken||!c.vercelProjectId)return{ok:false,detail:'Hosting detach skipped (Vercel API not configured); remove the domain from the Vercel project by hand if it was added there.'};
 try{
  const r=await call('DELETE',`/v9/projects/${encodeURIComponent(c.vercelProjectId)}/domains/${encodeURIComponent(domain)}`,undefined,timeoutMs,c,deadline);
  if(r.status===200||r.status===404)return{ok:true,detail:`${domain} detached from hosting.`};
  // Only transient failures earn a retry inside the caller's budget:
  // retrying a 4xx (bad project/token) just starved the twin host.
  return{ok:false,retryable:r.status===429||r.status>=500,
   detail:`Could not detach ${domain} from hosting (Vercel ${r.status}). Remove it in the Vercel project settings.`};
 }catch(e:any){
  return{ok:false,retryable:true,detail:e?.code==='BUDGET'
   ?`Could not detach ${domain} from hosting (detach budget exhausted before the request). Remove it in the Vercel project settings.`
   :`Could not reach Vercel to detach ${domain}. Remove it in the Vercel project settings.`};
 }
}

/** Detach every host inside ONE total budget (callers hold the global
 *  domain-claim lock across this). Fair share per remaining host: the
 *  old loops let the first host's retries consume the whole budget
 *  and the www/apex twin was never even attempted. Retryable failures
 *  retry with short backoff only while that host's share remains;
 *  a budget-skipped host is a note, never success. */
export async function detachDomainHosts(rawHosts:string[],totalMs=15_000):Promise<string[]>{
 // Case/space-insensitive dedupe: 'Example.com' + 'example.com' each
 // burned a fair share of the total budget on the same host.
 const hosts=[...new Set(rawHosts.map(h=>String(h||'').trim().toLowerCase()).filter(Boolean))];
 const notes:string[]=[];const deadline=Date.now()+totalMs;
 const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));
 for(let i=0;i<hosts.length;i++){
  const host=hosts[i];
  const share=Math.floor((deadline-Date.now())/(hosts.length-i));
  const hostDeadline=Date.now()+share;
  let r:DetachResult={ok:false,detail:`Could not detach ${host} from hosting. Remove it in the Vercel project settings.`};
  let attempts=0;const hostStart=Date.now();
  for(let attempt=0;attempt<3&&!r.ok;attempt++){
   const left=hostDeadline-Date.now();
   if(left<1_000)break;
   if(attempt)await sleep(Math.min(300*attempt,Math.max(0,left-1_000)));
   const left2=hostDeadline-Date.now();
   if(left2<500)break;
   attempts++;
   r=await detachDomain(host,left2).catch(()=>({ok:false,retryable:true,detail:r.detail}));
   if(!r.retryable)break;
  }
  // Exact total in the note: attempts made (0 = budget-skipped, never
  // attempted) inside the shared total budget, never a bare failure.
  if(!r.ok)notes.push(`${r.detail} (${attempts} attempt${attempts===1?'':'s'}, ${Math.max(0,Date.now()-hostStart)}ms spent of ${Math.round(totalMs/1000)}s total detach budget${attempts===0?', skipped — budget exhausted before this host':''}.)`);
 }
 return notes;
}
