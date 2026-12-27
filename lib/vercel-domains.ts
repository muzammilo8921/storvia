// Vercel project-domain attach/detach/status (jan batch 11, parity 17 C1/C2).
// DNS verification alone never made a domain serve: nothing attached it to
// the hosting project, so no TLS certificate was provisioned. This module is
// that missing half. Server-only; token from env, never sent to the client.
// Unconfigured is an honest state, not a fake "connected": callers surface
// sslStatus 'not-configured' and the exact env vars the owner must set.
import {platformIntegrations} from './platform-integrations';
const API='https://api.vercel.com';

export type SslStatus='not-configured'|'provisioning'|'active'|'failed';
export async function vercelDomainsConfigured():Promise<boolean>{
 const c=await platformIntegrations();
 return Boolean(c.vercelToken&&c.vercelProjectId);
}
export const VERCEL_DOMAINS_HINT='Owner panel > Settings > Integrations mein Vercel token aur project ID save karein, phir verified domains aur SSL khud lag jayega. Tab tak domain Vercel project mein haath se add karein.';

async function call(method:string,path:string,body?:unknown,timeoutMs=10_000):Promise<{status:number;data:any}>{
 const c=await platformIntegrations();
 const team=c.vercelTeamId;
 const r=await fetch(`${API}${path}${team?`${path.includes('?')?'&':'?'}teamId=${encodeURIComponent(team)}`:''}`,{
  method,
  headers:{authorization:`Bearer ${c.vercelToken}`,'content-type':'application/json'},
  signal:AbortSignal.timeout(Math.max(500,Math.min(10_000,timeoutMs))),
  ...(body!==undefined?{body:JSON.stringify(body)}:{}),
 });
 return{status:r.status,data:await r.json().catch(()=>null)};
}
const project=async()=>encodeURIComponent((await platformIntegrations()).vercelProjectId);

export type DomainAttachResult={ok:boolean;sslStatus:SslStatus;detail:string};

/** Attach a DNS-verified domain to the Vercel project (idempotent: already
 *  attached to this project is ok; attached to a DIFFERENT project is a
 *  plain failure, never silently claimed). */
export async function attachDomain(domain:string):Promise<DomainAttachResult>{
 if(!(await vercelDomainsConfigured()))return{ok:false,sslStatus:'not-configured',detail:VERCEL_DOMAINS_HINT};
 try{
  const r=await call('POST',`/v10/projects/${await project()}/domains`,{name:domain});
  if(r.status>=200&&r.status<300)return domainHostingStatus(domain);
  if(r.status===409){
   const existing=await call('GET',`/v9/projects/${await project()}/domains/${encodeURIComponent(domain)}`);
   if(existing.status===200)return domainHostingStatus(domain);
   return{ok:false,sslStatus:'failed',detail:`${domain} is already attached to a different Vercel project. Remove it there first.`};
  }
  const msg=r.data?.error?.message||`Vercel returned ${r.status}.`;
  return{ok:false,sslStatus:'failed',detail:`Could not attach ${domain} for hosting/SSL: ${msg}`};
 }catch{
  return{ok:false,sslStatus:'failed',detail:`Could not reach Vercel to attach ${domain}. Try Verify again.`};
 }
}

/** Live hosting state: attached + Vercel-verified + DNS config not
 *  misconfigured = SSL active. Anything less is 'provisioning' with the
 *  reason, never a dead "connected". */
export async function domainHostingStatus(domain:string):Promise<DomainAttachResult>{
 if(!(await vercelDomainsConfigured()))return{ok:false,sslStatus:'not-configured',detail:VERCEL_DOMAINS_HINT};
 try{
  const [proj,config]=await Promise.all([
   call('GET',`/v9/projects/${await project()}/domains/${encodeURIComponent(domain)}`),
   call('GET',`/v6/domains/${encodeURIComponent(domain)}/config`),
  ]);
  if(proj.status===404)return{ok:false,sslStatus:'provisioning',detail:`${domain} is not attached to hosting yet. Press Verify DNS to attach it.`};
  if(proj.status!==200)return{ok:false,sslStatus:'failed',detail:`Hosting check for ${domain} failed (Vercel ${proj.status}).`};
  const misconfigured=config.data?.misconfigured===true;
  if(proj.data?.verified&&!misconfigured)
   return{ok:true,sslStatus:'active',detail:`${domain} is live with SSL.`};
  if(misconfigured)
   return{ok:false,sslStatus:'provisioning',detail:`Setting up SSL for ${domain}. If this lasts over an hour, check the DNS records below and that your CAA records allow letsencrypt.org.`};
  return{ok:false,sslStatus:'provisioning',detail:`Setting up SSL for ${domain} — this usually takes a few minutes.`};
 }catch{
  return{ok:false,sslStatus:'failed',detail:`Could not reach Vercel to check ${domain}.`};
 }
}

export type DetachResult={ok:boolean;detail:string;retryable?:boolean};
export async function detachDomain(domain:string,timeoutMs=10_000):Promise<DetachResult>{
 // Unconfigured is not success: callers only surface !ok notes, so
 // ok:true here silently orphaned the host+cert on the project.
 if(!(await vercelDomainsConfigured()))return{ok:false,detail:'Hosting detach skipped (Vercel API not configured); remove the domain from the Vercel project by hand if it was added there.'};
 try{
  const r=await call('DELETE',`/v9/projects/${await project()}/domains/${encodeURIComponent(domain)}`,undefined,timeoutMs);
  if(r.status===200||r.status===404)return{ok:true,detail:`${domain} detached from hosting.`};
  // Only transient failures earn a retry inside the caller's budget:
  // retrying a 4xx (bad project/token) just starved the twin host.
  return{ok:false,retryable:r.status===429||r.status>=500,
   detail:`Could not detach ${domain} from hosting (Vercel ${r.status}). Remove it in the Vercel project settings.`};
 }catch{
  return{ok:false,retryable:true,detail:`Could not reach Vercel to detach ${domain}. Remove it in the Vercel project settings.`};
 }
}

/** Detach every host inside ONE total budget (callers hold the global
 *  domain-claim lock across this). Fair share per remaining host: the
 *  old loops let the first host's retries consume the whole budget
 *  and the www/apex twin was never even attempted. Retryable failures
 *  retry with short backoff only while that host's share remains;
 *  a budget-skipped host is a note, never success. */
export async function detachDomainHosts(hosts:string[],totalMs=15_000):Promise<string[]>{
 const notes:string[]=[];const deadline=Date.now()+totalMs;
 const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));
 for(let i=0;i<hosts.length;i++){
  const host=hosts[i];
  const share=Math.floor((deadline-Date.now())/(hosts.length-i));
  const hostDeadline=Date.now()+share;
  let r:DetachResult={ok:false,detail:`Could not detach ${host} from hosting. Remove it in the Vercel project settings.`};
  for(let attempt=0;attempt<3&&!r.ok;attempt++){
   const left=hostDeadline-Date.now();
   if(left<1_000)break;
   if(attempt)await sleep(Math.min(300*attempt,Math.max(0,left-1_000)));
   const left2=hostDeadline-Date.now();
   if(left2<500)break;
   r=await detachDomain(host,left2).catch(()=>({ok:false,retryable:true,detail:r.detail}));
   if(!r.retryable)break;
  }
  if(!r.ok)notes.push(r.detail);
 }
 return notes;
}
