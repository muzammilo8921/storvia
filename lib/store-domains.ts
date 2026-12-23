import {randomBytes} from 'node:crypto';
import {resolveCname,resolveTxt} from 'node:dns/promises';
import {prisma} from './prisma';
import {parseJSON} from './utils';

/** Store slug + custom-domain rules (agent 028).
 * Slug is the canonical address: /s/<slug> (and <slug>.<PLATFORM_DOMAIN> once DNS is live).
 * Custom domain lives in Store.settings JSON ({customDomain,domainStatus,domainToken})
 * so no schema migration is needed; uniqueness is enforced here across all stores. */

export const PLATFORM_DOMAIN=(process.env.NEXT_PUBLIC_PLATFORM_DOMAIN||'storvia.app').toLowerCase();
export const CNAME_TARGET=(process.env.STORVIA_CNAME_TARGET||`stores.${PLATFORM_DOMAIN}`).toLowerCase();

export const RESERVED_SLUGS=new Set(['admin','api','app','auth','blog','cart','checkout','dashboard','docs','help','login','logout','mail','onboarding','owner','pricing','privacy','register','s','settings','signup','storvia','support','terms','www','assets','static','cdn','dev','test','null','undefined']);

export function normalizeSlug(raw:string){return String(raw||'').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,40)}
export function validateSlug(raw:string):{ok:true;slug:string}|{ok:false;error:string}{
  const slug=normalizeSlug(raw);
  if(slug.length<3)return{ok:false,error:'Store address must be at least 3 characters (letters, numbers, hyphens).'};
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))return{ok:false,error:'Use only lowercase letters, numbers and single hyphens.'};
  if(RESERVED_SLUGS.has(slug))return{ok:false,error:`"${slug}" is reserved by Storvia. Pick another address.`};
  if(/^\d+$/.test(slug))return{ok:false,error:'Store address cannot be only numbers.'};
  return{ok:true,slug};
}
export async function slugAvailability(raw:string,exceptStoreId?:string){
  const v=validateSlug(raw);if(!v.ok)return{available:false,slug:normalizeSlug(raw),error:v.error,suggestions:[] as string[]};
  const taken=await prisma.store.findUnique({where:{slug:v.slug},select:{id:true}});
  if(!taken||taken.id===exceptStoreId)return{available:true,slug:v.slug,error:'',suggestions:[] as string[]};
  const suggestions:string[]=[];
  for(const suffix of['-store','-shop','-pk','-official','1','2','3']){
    const cand=(v.slug+suffix).slice(0,40);if(suggestions.length>=3)break;
    if(!(await prisma.store.findUnique({where:{slug:cand},select:{id:true}})))suggestions.push(cand);
  }
  return{available:false,slug:v.slug,error:`"${v.slug}" is already taken.`,suggestions};
}
export const storeUrl=(slug:string)=>`/s/${slug}`;
export const storeSubdomain=(slug:string)=>`${slug}.${PLATFORM_DOMAIN}`;

export function normalizeDomain(raw:string){
  let d=String(raw||'').trim().toLowerCase();
  d=d.replace(/^https?:\/\//,'').split('/')[0].split(':')[0].replace(/\.$/,'');
  try{d=new URL(`http://${d}`).hostname}catch{/* keep raw, validation will reject */}
  return d;
}
export function validateDomain(raw:string):{ok:true;domain:string}|{ok:false;error:string}{
  const domain=normalizeDomain(raw);
  if(!domain||domain.length>253||!domain.includes('.'))return{ok:false,error:'Enter a full domain like shop.yourbrand.com or yourbrand.com.'};
  if(/^\d+\.\d+\.\d+\.\d+$/.test(domain))return{ok:false,error:'IP addresses cannot be used as a store domain.'};
  if(!/^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(domain))return{ok:false,error:'That domain format is not valid.'};
  if(domain===PLATFORM_DOMAIN||domain.endsWith(`.${PLATFORM_DOMAIN}`))return{ok:false,error:`${PLATFORM_DOMAIN} addresses are assigned automatically from your store slug — no need to add one.`};
  if(['localhost','example.com','example.org','example.net'].includes(domain)||domain.endsWith('.local')||domain.endsWith('.internal'))return{ok:false,error:'That domain cannot be connected.'};
  return{ok:true,domain};
}
export type DomainSettings={customDomain?:string;domainStatus?:'pending'|'verified'|'failed';domainToken?:string;domainVerifiedAt?:string};
export const domainOf=(store:{settings:string}):DomainSettings=>{const s=parseJSON<any>(store.settings,{});return{customDomain:s.customDomain||'',domainStatus:s.domainStatus||(s.customDomain?'pending':undefined),domainToken:s.domainToken||'',domainVerifiedAt:s.domainVerifiedAt||''}};
export const newDomainToken=()=>`storvia-verify=${randomBytes(16).toString('hex')}`;

/** Another store already claiming this domain (any status) blocks reuse — prevents hijack. */
export async function domainClaimedByOther(domain:string,exceptStoreId:string){
  const stores=await prisma.store.findMany({select:{id:true,settings:true}});
  return stores.some(s=>s.id!==exceptStoreId&&domainOf(s).customDomain===domain);
}
/** Resolve an incoming Host header to a store slug: verified custom domain or <slug>.storvia.app. */
export async function slugForHost(host:string):Promise<string|null>{
  const h=normalizeDomain(host);if(!h||h==='localhost')return null;
  if(h.endsWith(`.${PLATFORM_DOMAIN}`)){const slug=h.slice(0,-PLATFORM_DOMAIN.length-1);return RESERVED_SLUGS.has(slug)?null:slug}
  // Narrow by the JSON blob first (exact domainOf check still decides), so
  // domain serving never scans every store's settings on a cache miss.
  const stores=await prisma.store.findMany({where:{settings:{contains:`"customDomain":"${h}"`}},select:{slug:true,settings:true}});
  const hit=stores.find(s=>{const d=domainOf(s);return d.customDomain===h&&d.domainStatus==='verified'});
  return hit?.slug||null;
}
/** Verified when TXT _storvia-verify.<domain> contains the token, or CNAME points at Storvia. */
export async function verifyDomainDns(domain:string,token:string):Promise<{verified:boolean;method:string;detail:string}>{
  try{const txt=(await resolveTxt(`_storvia-verify.${domain}`)).map(r=>r.join(''));
    if(token&&txt.some(t=>t.trim()===token))return{verified:true,method:'TXT',detail:'Verification TXT record found.'}}catch{}
  try{const cnames=(await resolveCname(domain)).map(c=>c.toLowerCase().replace(/\.$/,''));
    if(cnames.includes(CNAME_TARGET))return{verified:true,method:'CNAME',detail:`CNAME points to ${CNAME_TARGET}.`}}catch{}
  return{verified:false,method:'',detail:`No matching DNS yet. Add TXT _storvia-verify with your token, or CNAME ${domain} → ${CNAME_TARGET}, then verify again (DNS can take up to a few hours).`};
}
export const dnsInstructions=(domain:string,token:string)=>[
  {type:'CNAME',host:domain.split('.').length>2?domain.split('.')[0]:'@',value:CNAME_TARGET,note:'Points your domain at your Storvia store (apex domains: use your registrar ALIAS/ANAME or www + redirect).'},
  {type:'TXT',host:'_storvia-verify',value:token,note:'Proves you own the domain.'},
];
