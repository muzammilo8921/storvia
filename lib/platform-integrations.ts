// Owner-panel integrations: Vercel domains, Blob storage, site/domain config.
// Saved by the owner in Owner -> Settings -> Integrations; secrets AES-256-GCM
// encrypted, never returned to the browser. Saved values win over env, so no
// code/env edit or redeploy is needed. Env stays only as a fallback.
import {prisma} from './prisma';
import {encryptCredentials,decryptCredentials} from './payment-connections';
import {lookup} from 'node:dns/promises';
import {request as httpsRequest} from 'node:https';
import {isPrivateIp} from './private-ip';
import {mutatePlatformSetting} from './platform-setting-cas';
import {withCircuitBreaker} from './observability'; // next142: dead provider fails fast

const KEY='integrations:platform';
export interface PlatformIntegrations{
 vercelToken:string;vercelProjectId:string;vercelTeamId:string;
 blobToken:string;siteUrl:string;platformDomain:string;cnameTarget:string;
 subdomainsLive:string;
}
const EMPTY:PlatformIntegrations={vercelToken:'',vercelProjectId:'',vercelTeamId:'',
 blobToken:'',siteUrl:'',platformDomain:'',cnameTarget:'',subdomainsLive:''};
const DOMAIN=/^(?=.{4,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/;
/** Owner-supplied site URL is fetched server-side by the test action, so
 *  it must be a plain public https origin: no userinfo, port, path,
 *  query, IP literal, localhost or internal suffix (SSRF guard — an
 *  added owner must not probe internal/metadata addresses). */
function publicSiteUrl(raw:string):string{
 let u:URL;try{u=new URL(raw)}catch{return ''}
 const host=u.hostname.toLowerCase();
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.pathname!=='/'||u.search||u.hash)return '';
 if(!DOMAIN.test(host)||host.endsWith('.local')||host.endsWith('.internal'))return '';
 return u.origin;
}
// Present-but-wrong-type is rejected, never coerced (dec29-next76):
// String({})='[object Object]' was saved as a Vercel token (status then
// claimed configured and the saved copy blocked env fallback),
// projectId/platformDomain arrays coerced through their allowlists, and
// subdomainsLive:'false' (truthy) saved as live. Absent/null = blank,
// exactly as before; legit strings unchanged.
const bounded=(v:unknown,max:number)=>{
 if(v===undefined||v===null)return '';
 if(typeof v!=='string')throw new Error('Integration values must be text. Reload and try again.');
 return v.trim().slice(0,max);}
/** Same shape lib/uploads blobStoreIdOf requires (duplicated: uploads
 *  imports this module). Prefix-only accepted 'vercel_blob_rw_' with
 *  an empty store id — uploads then had no trackable object URL. */
const blobTokenShapeOk=(t:string)=>/^vercel_blob_rw_[A-Za-z0-9]+_[A-Za-z0-9_-]+$/.test(t);

function parseSaved(raw:string|null|undefined):PlatformIntegrations{
 if(!raw)return{...EMPTY};
 // Saved-but-undecryptable (key rotation/corrupt) is not "nothing
 // saved": EMPTY fell through to ENV tokens (resurrecting rotated-
 // away credentials) and save/clear then wiped the saved groups.
 const c=decryptCredentials(raw);
 if(!c)throw new Error('Saved integration config could not be decrypted. Re-save it in Owner Settings.');
 // Wrong-type stored field is the same unreadable doc (dec29-next76):
 // String({}) read back as a '[object Object]' credential that blocked
 // env fallback and claimed configured. Absent/null stays blank.
 return{...EMPTY,...Object.fromEntries(Object.keys(EMPTY).map(k=>{
  const v=(c as any)[k];
  if(v!==undefined&&v!==null&&typeof v!=='string')
   throw new Error('Saved integration config could not be decrypted. Re-save it in Owner Settings.');
  return[k,v||''];}))} as PlatformIntegrations;
}
async function saved(strict=false):Promise<PlatformIntegrations>{
 try{
  const row=await prisma.platformSetting.findUnique({where:{key:KEY}});
  return parseSaved(row?.value);
 }catch(e){if(strict)throw e;return{...EMPTY}}
}
/** Effective config: panel-saved first, env fallback. Server-only. */
/** Strict: a DB read failure throws instead of reading as "nothing
 *  configured" — detach (batch62) must tell retryable config-read
 *  failure apart from genuinely unconfigured (non-retryable). */
export async function platformIntegrationsStrict():Promise<PlatformIntegrations>{
 return platformIntegrationsFrom(await saved(true));
}
export async function platformIntegrations():Promise<PlatformIntegrations>{
 // Strict (next40): catch-to-EMPTY fell through to ENV Vercel/Blob
 // tokens on a saved-config read failure, resurrecting rotated-away
 // credentials for uploads/domain attach (billing next39 pattern).
 // Env-only setups unaffected: the row query succeeds with null.
 // Display callers already catch; action callers fail closed.
 return platformIntegrationsFrom(await saved(true));
}
function platformIntegrationsFrom(s:PlatformIntegrations):PlatformIntegrations{
 return{
  vercelToken:s.vercelToken||(process.env.VERCEL_API_TOKEN||'').trim(),
  vercelProjectId:s.vercelProjectId||(process.env.VERCEL_PROJECT_ID||'').trim(),
  vercelTeamId:s.vercelTeamId||(process.env.VERCEL_TEAM_ID||'').trim(),
  blobToken:s.blobToken||(process.env.BLOB_READ_WRITE_TOKEN||'').trim(),
  siteUrl:s.siteUrl||process.env.NEXT_PUBLIC_APP_URL||process.env.APP_URL||process.env.NEXT_PUBLIC_SITE_URL||'',
  platformDomain:(s.platformDomain||process.env.NEXT_PUBLIC_PLATFORM_DOMAIN||'storvia.app').toLowerCase(),
  cnameTarget:(s.cnameTarget||process.env.STORVIA_CNAME_TARGET||'').toLowerCase(),
  subdomainsLive:s.subdomainsLive||(process.env.NEXT_PUBLIC_PLATFORM_SUBDOMAINS_LIVE==='1'?'1':''),
 };
}
export async function platformIntegrationsStatus(){
 const s=await saved(true);const e=platformIntegrationsFrom(s); // strict: status claimed env/none on a failed saved read
 const src=(savedVal:string,envVal:string)=>savedVal?'saved':envVal?'env':'none';
 return{
  vercel:{configured:!!(e.vercelToken&&e.vercelProjectId),
   source:src(s.vercelToken,process.env.VERCEL_API_TOKEN||''),
   projectId:e.vercelProjectId||null,teamId:e.vercelTeamId||null,hasToken:!!e.vercelToken},
  blob:{configured:blobTokenShapeOk(e.blobToken),
   source:src(s.blobToken,process.env.BLOB_READ_WRITE_TOKEN||''),hasToken:!!e.blobToken,
   backend:e.blobToken?'blob':'db'},
  site:{siteUrl:e.siteUrl||null,platformDomain:e.platformDomain,
   cnameTarget:e.cnameTarget||`stores.${e.platformDomain}`,
   subdomainsLive:e.subdomainsLive==='1',
   source:s.siteUrl||s.platformDomain?'saved':'env'},
 };
}
/** Save one group. Blank secret keeps the saved secret. Owner reauth in API.
 *  CAS mutation (dec29-next54): read-modify-write upsert lost concurrent
 *  group actions — clear-blob vs save-site resurrected the cleared Blob
 *  token (blank-keep prev) or dropped the site save, order depending.
 *  Strict prev parse inside the CAS: catch-to-EMPTY made saving one
 *  group wipe the other groups' saved secrets. */
export async function savePlatformIntegration(group:string,input:any){
 if(!input||typeof input!=='object'||Array.isArray(input))
  throw new Error('Integration values must be text. Reload and try again.');
 await mutatePlatformSetting(KEY,raw=>{
 const prev=parseSaved(raw);const next={...prev};
 if(group==='vercel'){
  next.vercelToken=bounded(input?.token,500)||prev.vercelToken;
  next.vercelProjectId=bounded(input?.projectId,100);
  next.vercelTeamId=bounded(input?.teamId,100);
  if(!next.vercelToken||!next.vercelProjectId)
   throw new Error('Vercel token aur project ID dono chahiye.');
  if(!/^[A-Za-z0-9_-]+$/.test(next.vercelProjectId)||(next.vercelTeamId&&!/^[A-Za-z0-9_-]+$/.test(next.vercelTeamId)))
   throw new Error('Vercel project/team ID sahi likhein (sirf letters, numbers, - aur _).');
 }else if(group==='blob'){
  next.blobToken=bounded(input?.token,500)||prev.blobToken;
  if(!blobTokenShapeOk(next.blobToken))
   throw new Error('Ye Vercel Blob token nahi lagta (vercel_blob_rw_<store>_<secret> shape hota hai).');
 }else if(group==='site'){
  const rawSiteUrl=bounded(input?.siteUrl,300).replace(/\/$/,'');
  const siteUrl=rawSiteUrl?publicSiteUrl(rawSiteUrl):'';
  if(rawSiteUrl&&!siteUrl)
   throw new Error('Site URL plain public https:// address ho, maslan https://storvia.example.com (no port/path/IP).');
  const platformDomain=bounded(input?.platformDomain,253).toLowerCase();
  if(platformDomain&&!DOMAIN.test(platformDomain))throw new Error('Platform domain sahi likhein, maslan storvia.app');
  const cnameTarget=bounded(input?.cnameTarget,253).toLowerCase();
  if(cnameTarget&&!DOMAIN.test(cnameTarget))throw new Error('CNAME target sahi likhein.');
  next.siteUrl=siteUrl;next.platformDomain=platformDomain;next.cnameTarget=cnameTarget;
  // Exact boolean only (panel sends true/false): 'false'/{} truthiness
  // manufactured live subdomains (dec29-next76).
  if(input?.subdomainsLive!==undefined&&typeof input.subdomainsLive!=='boolean')
   throw new Error('Subdomains live must be on or off. Reload and try again.');
  next.subdomainsLive=input?.subdomainsLive===true?'1':'';
 }else throw new Error('Unknown integration.');
 return encryptCredentials({...next});
 });
 return platformIntegrationsStatus();
}
export async function clearPlatformIntegration(group:string){
 // CAS mutation as above; strict prev parse: clearing one group on a
 // failed/corrupt read wiped all groups.
 await mutatePlatformSetting(KEY,raw=>{
  const next={...parseSaved(raw)};
  if(group==='vercel'){next.vercelToken='';next.vercelProjectId='';next.vercelTeamId='';}
  else if(group==='blob')next.blobToken='';
  else if(group==='site'){next.siteUrl='';next.platformDomain='';next.cnameTarget='';next.subdomainsLive='';}
  else throw new Error('Unknown integration.');
  return encryptCredentials({...next});
 });
 return platformIntegrationsStatus();
}
export async function testPlatformIntegration(group:string){
 const e=await platformIntegrations();
 if(group==='vercel'){
  if(!e.vercelToken||!e.vercelProjectId)return{ok:false,message:'Pehle Vercel token aur project ID save karein.'};
  const team=e.vercelTeamId?`?teamId=${encodeURIComponent(e.vercelTeamId)}`:'';
  const r=await withCircuitBreaker('vercel-api',async()=>{const x=await fetch(`https://api.vercel.com/v9/projects/${encodeURIComponent(e.vercelProjectId)}${team}`,
   {headers:{authorization:`Bearer ${e.vercelToken}`},signal:AbortSignal.timeout(10_000)});if(x.status>=500)throw new Error('vercel 5xx');return x}).catch(()=>null);
  if(!r)return{ok:false,message:'Vercel tak nahi pahuncha. Dobara try karein.'};
  if(r.ok){const d:any=await r.json().catch(()=>({}));
   return{ok:true,message:`Vercel connected — project "${d.name||e.vercelProjectId}" mil gaya. Domains/SSL ab panel se hoga.`};}
  return{ok:false,message:`Vercel ne mana kiya (${r.status}). Token/project ID check karein.`};
 }
 if(group==='blob'){
  if(!e.blobToken)return{ok:false,message:'Pehle Blob token save karein. Baghair token images database mein save hoti hain.'};
  const r=await withCircuitBreaker('blob-api',async()=>{const x=await fetch('https://blob.vercel-storage.com/?limit=1',
   {headers:{authorization:`Bearer ${e.blobToken}`,'x-api-version':'10'},signal:AbortSignal.timeout(10_000)});if(x.status>=500)throw new Error('blob 5xx');return x}).catch(()=>null);
  if(!r)return{ok:false,message:'Blob storage tak nahi pahuncha. Dobara try karein.'};
  return r.ok?{ok:true,message:'Blob storage connected — nayi images wahan save hongi.'}
   :{ok:false,message:`Blob storage ne mana kiya (${r.status}). Token check karein.`};
 }
 if(group==='site'){
  if(!e.siteUrl)return{ok:false,message:'Site URL save karein, phir test karein.'};
  // Re-validate at fetch time too: an env-supplied URL never went
  // through save-time validation.
  const target=publicSiteUrl(e.siteUrl);
  if(!target)return{ok:false,message:'Site URL plain public https:// address nahi hai — Settings mein theek karein.'};
  // A public-looking hostname can still resolve private (rebinding):
  // resolve once, refuse ANY private answer, and pin the HEAD to that
  // exact public IP with TLS SNI on the hostname — plain fetch would
  // re-resolve at connect time and could probe an internal https
  // service, with the status code as the oracle.
  const host=new URL(target).hostname;
  const addrs=await lookup(host,{all:true}).catch(()=>[] as {address:string;family:number}[]);
  if(!addrs.length||addrs.some(a=>isPrivateIp(a.address)))
   return{ok:false,message:'Site URL public address par resolve nahi hota — Settings mein theek karein.'};
  const status=await new Promise<number|null>((resolve)=>{
   const req=httpsRequest({host,port:443,path:'/',method:'HEAD',servername:host,timeout:10_000,
    lookup:(_h:string,_o:any,cb:any)=>cb(null,addrs[0].address,addrs[0].family)},
    (res)=>{res.resume();res.on('end',()=>resolve(res.statusCode||0));});
   req.on('timeout',()=>req.destroy(new Error('TIMEOUT')));
   req.on('error',()=>resolve(null));req.end();});
  return status!==null?{ok:status<500,message:`${e.siteUrl} jawab de raha hai (${status}).`}
   :{ok:false,message:`${e.siteUrl} tak nahi pahuncha.`};
 }
 return{ok:false,message:'Unknown integration.'};
}
