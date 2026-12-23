// Vercel project-domain attach/detach/status (jan batch 11, parity 17 C1/C2).
// DNS verification alone never made a domain serve: nothing attached it to
// the hosting project, so no TLS certificate was provisioned. This module is
// that missing half. Server-only; token from env, never sent to the client.
// Unconfigured is an honest state, not a fake "connected": callers surface
// sslStatus 'not-configured' and the exact env vars the owner must set.
const API='https://api.vercel.com';

export type SslStatus='not-configured'|'provisioning'|'active'|'failed';
export function vercelDomainsConfigured():boolean{
 return Boolean((process.env.VERCEL_API_TOKEN||'').trim()&&(process.env.VERCEL_PROJECT_ID||'').trim());
}
export const VERCEL_DOMAINS_HINT='Set VERCEL_API_TOKEN and VERCEL_PROJECT_ID (and VERCEL_TEAM_ID for team projects) in the server env so Storvia can attach verified domains and provision SSL automatically. Until then, add the domain to the Vercel project by hand.';

function url(path:string):string{
 const team=(process.env.VERCEL_TEAM_ID||'').trim();
 return `${API}${path}${team?`${path.includes('?')?'&':'?'}teamId=${encodeURIComponent(team)}`:''}`;
}
async function call(method:string,path:string,body?:unknown):Promise<{status:number;data:any}>{
 const r=await fetch(url(path),{
  method,
  headers:{authorization:`Bearer ${(process.env.VERCEL_API_TOKEN||'').trim()}`,'content-type':'application/json'},
  ...(body!==undefined?{body:JSON.stringify(body)}:{}),
 });
 return{status:r.status,data:await r.json().catch(()=>null)};
}
const project=()=>encodeURIComponent((process.env.VERCEL_PROJECT_ID||'').trim());

export type DomainAttachResult={ok:boolean;sslStatus:SslStatus;detail:string};

/** Attach a DNS-verified domain to the Vercel project (idempotent: already
 *  attached to this project is ok; attached to a DIFFERENT project is a
 *  plain failure, never silently claimed). */
export async function attachDomain(domain:string):Promise<DomainAttachResult>{
 if(!vercelDomainsConfigured())return{ok:false,sslStatus:'not-configured',detail:VERCEL_DOMAINS_HINT};
 try{
  const r=await call('POST',`/v10/projects/${project()}/domains`,{name:domain});
  if(r.status>=200&&r.status<300)return domainHostingStatus(domain);
  if(r.status===409){
   const existing=await call('GET',`/v9/projects/${project()}/domains/${encodeURIComponent(domain)}`);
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
 if(!vercelDomainsConfigured())return{ok:false,sslStatus:'not-configured',detail:VERCEL_DOMAINS_HINT};
 try{
  const [proj,config]=await Promise.all([
   call('GET',`/v9/projects/${project()}/domains/${encodeURIComponent(domain)}`),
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

export async function detachDomain(domain:string):Promise<{ok:boolean;detail:string}>{
 if(!vercelDomainsConfigured())return{ok:true,detail:'Hosting detach skipped (Vercel API not configured); remove the domain from the Vercel project by hand if it was added there.'};
 try{
  const r=await call('DELETE',`/v9/projects/${project()}/domains/${encodeURIComponent(domain)}`);
  if(r.status===200||r.status===404)return{ok:true,detail:`${domain} detached from hosting.`};
  return{ok:false,detail:`Could not detach ${domain} from hosting (Vercel ${r.status}). Remove it in the Vercel project settings.`};
 }catch{
  return{ok:false,detail:`Could not reach Vercel to detach ${domain}. Remove it in the Vercel project settings.`};
 }
}
