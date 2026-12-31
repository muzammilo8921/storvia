import {randomBytes} from 'node:crypto';
import {resolve4,resolveCname,resolveTxt} from 'node:dns/promises';
import {domainToUnicode} from 'node:url';
import {prisma} from './prisma';
import {parseJSON} from './utils';
import {platformIntegrations} from './platform-integrations';

/** Store slug + custom-domain rules (agent 028).
 * Slug is the canonical address: /s/<slug> (and <slug>.<PLATFORM_DOMAIN> once DNS is live).
 * Custom domain lives in Store.settings JSON ({customDomain,domainStatus,domainToken})
 * so no schema migration is needed; uniqueness is enforced here across all stores. */

export const PLATFORM_DOMAIN=(process.env.NEXT_PUBLIC_PLATFORM_DOMAIN||'storvia.app').toLowerCase();
export const CNAME_TARGET=(process.env.STORVIA_CNAME_TARGET||`stores.${PLATFORM_DOMAIN}`).toLowerCase();
/** Effective domain config: owner-panel saved values (Settings >
 *  Integrations > Site) win over env, exactly as the panel promises.
 *  Previously the panel saved platformDomain/cnameTarget/subdomainsLive
 *  but validation, DNS instructions/verification, subdomain display and
 *  host resolution all read only the env constants above, so a panel
 *  change silently did nothing. CNAME defaults to stores.<platform>. */
let domainCfgCache:{at:number;value:{platformDomain:string;cnameTarget:string;subdomainsLive:boolean}}|null=null;
let domainCfgInflight:Promise<{platformDomain:string;cnameTarget:string;subdomainsLive:boolean}>|null=null;
export async function effectiveDomainConfig(){
 // 5s cache + single-flight: the domain resolver calls this on every
 // middleware cache miss, so uncached it was one DB read + decrypt per
 // request (amplification under random-host traffic). 5s matches the
 // middleware resolve cache, so panel changes apply within ~5s.
 if(domainCfgCache&&Date.now()-domainCfgCache.at<5_000)return domainCfgCache.value;
 if(domainCfgInflight)return domainCfgInflight;
 domainCfgInflight=(async()=>{
  const e=await platformIntegrations().catch(()=>null);
  const platformDomain=(e?.platformDomain||PLATFORM_DOMAIN).toLowerCase();
  const cnameTarget=(e?.cnameTarget||`stores.${platformDomain}`).toLowerCase();
  const value={platformDomain,cnameTarget,subdomainsLive:e?.subdomainsLive==='1'};
  domainCfgCache={at:Date.now(),value};
  return value;
 })().finally(()=>{domainCfgInflight=null;});
 return domainCfgInflight;
}
export type DomainConfig=Awaited<ReturnType<typeof effectiveDomainConfig>>;

export {RESERVED_SLUGS} from './slug-guard';
import {RESERVED_SLUGS} from './slug-guard';
export {isImpersonatingSlug} from './slug-guard';
import {isImpersonatingSlug,isStorviaLookalike} from './slug-guard';
const normalizeSlugFull=(raw:string)=>String(raw||'').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
export function normalizeSlug(raw:string){return normalizeSlugFull(raw).slice(0,40).replace(/-+$/,'')}
export const MAX_SLUG_LENGTH=40;
export function validateSlug(raw:string):{ok:true;slug:string}|{ok:false;error:string}{
  // Explicit length: silently truncating to 40 renamed the store to an
  // address the seller never typed (and check-slug promised another).
  if(normalizeSlugFull(raw).length>MAX_SLUG_LENGTH)return{ok:false,error:`Store address must be at most ${MAX_SLUG_LENGTH} characters.`};
  const slug=normalizeSlug(raw);
  if(slug.length<3)return{ok:false,error:'Store address must be at least 3 characters (letters, numbers, hyphens).'};
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))return{ok:false,error:'Use only lowercase letters, numbers and single hyphens.'};
  if(RESERVED_SLUGS.has(slug)||isImpersonatingSlug(slug))return{ok:false,error:`"${slug}" is reserved by Storvia. Pick another address.`};
  if(/^\d+$/.test(slug))return{ok:false,error:'Store address cannot be only numbers.'};
  return{ok:true,slug};
}
/** Old-slug reservation: renaming freed the old address instantly, so
 *  another store could squat it the same minute and inherit the old
 *  store's shared links/QR/customers (impersonation). The old slug is
 *  reserved for its store for 30 days (safe default, owner can revisit);
 *  history lives in settings.slugHistory, written only by rename. */
export const SLUG_RESERVATION_MS=30*24*3600_000;
export function slugHistoryOf(settingsJson:string|null|undefined):{slug:string;at:string}[]{
  const raw=parseJSON<any>(settingsJson||'',{});
  const h=Array.isArray(raw?.slugHistory)?raw.slugHistory:[];
  return h.filter((x:any)=>x&&typeof x.slug==='string'&&typeof x.at==='string')
    .map((x:any)=>({slug:x.slug,at:x.at})).slice(-10);
}
export async function slugReservedByOther(slug:string,exceptStoreId?:string,exceptOwnerEmail?:string,client:any=prisma,deadlineAt?:number):Promise<boolean>{
 // batch65 scan deadline: both cursor loops were unbounded and this
 // runs UNDER the slug-claim lock (create/rename), so scan length was
 // lock-hold length until the tx timeout killed the write. Default
 // 15s; locked callers pass their lock budget. Past it, throw —
 // never answer 'free' on a partial scan (squatting window).
 const scanDeadline=deadlineAt??Date.now()+15_000;
 const checkDeadline=()=>{if(Date.now()>scanDeadline)
  throw Object.assign(new Error('slug reservation scan deadline exceeded'),{code:'SCAN_DEADLINE'});}
  // Cursor-paginated, early exit: the old take:100 bound let >100
  // settings blobs containing the same slug string (or >100 delete
  // markers containing it as a substring) push the real reservation
  // past the scan, freeing a reserved slug for squatting. Pages are
  // bounded (500 rows) so memory stays flat however many stores exist.
  const now=Date.now();
  let after='';
  for(;;){
    checkDeadline();
    const stores=await client.store.findMany({
      // Contains the slug value itself (not the exact JSON spelling):
      // a legacy spaced-JSON blob ('"slug": "x"') missed the exact
      // pattern and freed the reservation. Substring false positives
      // are filtered by the exact slugHistoryOf check below.
      // Narrow on the key name too: slugHistoryOf only reads that key,
      // so blobs merely mentioning the slug elsewhere cannot push the
      // real reservation past pages / hold the slug-claim lock.
      where:{AND:[{settings:{contains:slug}},{settings:{contains:'slugHistory'}}],...(after?{id:{gt:after}}:{})},
      select:{id:true,settings:true},orderBy:{id:'asc'},take:500});
    // fail closed: DB error must not free a reserved slug (throws up)
    if(stores.some((st:any)=>st.id!==exceptStoreId&&slugHistoryOf(st.settings)
      .some(h=>h.slug===slug&&now-Date.parse(h.at)<SLUG_RESERVATION_MS)))return true;
    if(stores.length<500)break;
    after=stores[stores.length-1].id;
  }
  // Deleted stores: slugHistory dies with the row, so deletion writes a
  // store.deleted activity marker (lib/store-delete.ts). Renames write
  // store.slug-reserved markers too: slugHistory is capped at 10, so an
  // 11th rename inside 30 days used to drop the earliest still-live
  // reservation and free that address for squatting. Same 30 days;
  // a delete marker excepts the former owner (delete+recreate reclaim),
  // a rename marker excepts only its own store.
  const mine=(exceptOwnerEmail||'').toLowerCase();
  let afterMarker='';
  for(;;){
    checkDeadline();
    const markers=await client.activityLog.findMany({
      where:{action:{in:['store.deleted','store.slug-reserved']},detail:{contains:slug},
        createdAt:{gte:new Date(now-SLUG_RESERVATION_MS)},
        ...(afterMarker?{id:{gt:afterMarker}}:{})},
      select:{id:true,action:true,detail:true},orderBy:{id:'asc'},take:500});
    for(const m of markers){
      const d=String(m.detail||'');
      const slugs=[...d.matchAll(/(?:^| )(?:slug|history)=([^ ]+)/g)]
        .flatMap(x=>x[1].split(','));
      if(!slugs.includes(slug))continue;
      if(m.action==='store.slug-reserved'){
        const storeId=/ store=([^ ]+)/.exec(d)?.[1]||'';
        if(!exceptStoreId||storeId!==exceptStoreId)return true;
      }else{
        const owner=/ owner=([^ ]+)/.exec(d)?.[1]?.toLowerCase()||'';
        if(!mine||owner!==mine)return true;
      }
    }
    if(markers.length<500)return false;
    afterMarker=markers[markers.length-1].id;
  }
}
export async function slugAvailability(raw:string,exceptStoreId?:string,exceptOwnerEmail?:string){
  // Punctuation/space/underscore typed explicitly (my.store, my_store)
  // normalises to a DIFFERENT address: report invalid with the rewrite
  // as a suggestion the seller must consent to, never available:true
  // for an address they did not type (create/check-slug already 400).
  const typed=String(raw||'').trim(); // case-exact consent, as create/check-slug/rename
  const rewritten=normalizeSlug(raw);
  if(typed&&typed!==rewritten){
    const v0=validateSlug(rewritten);
    const free=v0.ok&&!(await prisma.store.findUnique({where:{slug:rewritten},select:{id:true}}))
      &&!(await slugReservedByOther(rewritten,exceptStoreId,exceptOwnerEmail));
    return{available:false,reserved:false,slug:typed,
      error:'Store address can only use letters, numbers and hyphens (no spaces, dots or underscores).',
      suggestions:free?[rewritten]:[]};
  }
  const v=validateSlug(raw);if(!v.ok)return{available:false,reserved:RESERVED_SLUGS.has(normalizeSlug(raw))||isImpersonatingSlug(normalizeSlug(raw)),slug:normalizeSlugFull(raw),error:v.error,suggestions:[] as string[]};
  const taken=await prisma.store.findUnique({where:{slug:v.slug},select:{id:true}});
  if((!taken||taken.id===exceptStoreId)&&!(await slugReservedByOther(v.slug,exceptStoreId,exceptOwnerEmail)))
    return{available:true,reserved:false,slug:v.slug,error:'',suggestions:[] as string[]};
  const suggestions:string[]=[];
  for(const suffix of['-store','-shop','-pk','-online','1','2','3']){
    const cand=(v.slug+suffix).slice(0,MAX_SLUG_LENGTH).replace(/-+$/,'');if(suggestions.length>=3)break;
    if(!validateSlug(cand).ok||suggestions.includes(cand))continue;
    if(!(await prisma.store.findUnique({where:{slug:cand},select:{id:true}}))&&!(await slugReservedByOther(cand,exceptStoreId,exceptOwnerEmail)))suggestions.push(cand);
  }
  // Oracle hygiene (batch65): taken vs reserved-for-previous-store
  // distinguished a live store from a renamed/deleted one (and its
  // 30-day window) to any logged-in enumerator. One answer for both;
  // availability itself is the signup/rename UX contract (auth +
  // rate-limited), the previous-owner distinction is not.
  return{available:false,reserved:true,slug:v.slug,error:`"${v.slug}" is already taken or reserved. Pick another address.`,suggestions};
}
export const storeUrl=(slug:string)=>`/s/${slug}`;
/** <slug>.<platform> is advertised ONLY when wildcard DNS + wildcard cert
 *  are proven live (owner sets the env flag). Otherwise the honest store
 *  address is the /s/<slug> path — never advertise a subdomain that may
 *  not resolve (parity 17 A1/C7). */
export const PLATFORM_SUBDOMAINS_LIVE=process.env.NEXT_PUBLIC_PLATFORM_SUBDOMAINS_LIVE==='1';
export const storeSubdomain=(slug:string,cfg?:DomainConfig)=>
 (cfg?cfg.subdomainsLive:PLATFORM_SUBDOMAINS_LIVE)?`${slug}.${cfg?.platformDomain||PLATFORM_DOMAIN}`:'';

export function normalizeDomain(raw:string){
  let d=String(raw||'').trim().toLowerCase();
  d=d.replace(/^https?:\/\//,'').split('/')[0].split(':')[0].replace(/\.$/,'');
  try{d=new URL(`http://${d}`).hostname}catch{/* keep raw, validation will reject */}
  return d;
}
export function validateDomain(raw:string,platformDomain:string=PLATFORM_DOMAIN):{ok:true;domain:string}|{ok:false;error:string}{
  const domain=normalizeDomain(raw);
  if(!domain||domain.length>253||!domain.includes('.'))return{ok:false,error:'Enter a full domain like shop.yourbrand.com or yourbrand.com.'};
  if(/^\d+\.\d+\.\d+\.\d+$/.test(domain))return{ok:false,error:'IP addresses cannot be used as a store domain.'};
  if(!/^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(domain))return{ok:false,error:'That domain format is not valid.'};
  if(domain===platformDomain||domain.endsWith(`.${platformDomain}`))return{ok:false,error:`${platformDomain} addresses are assigned automatically from your store slug — no need to add one.`};
  if(['localhost','example.com','example.org','example.net'].includes(domain)||domain.endsWith('.local')||domain.endsWith('.internal'))return{ok:false,error:'That domain cannot be connected.'};
  // Reserved/non-public suffixes and hosting-platform subdomains can
  // never prove TXT ownership here; a pending claim on one only squats
  // it and invites lookalike serving if hosting ever attaches it.
  if(/\.(test|invalid|example|localhost|local|internal|home\.arpa)$/.test(domain)||domain==='vercel.app'||domain.endsWith('.vercel.app'))
    return{ok:false,error:'That domain cannot be connected. Use a domain you own.'};
  // Platform impersonation, same shapes the slug guard refuses
  // (storvia-login.com, login.storvia.example.com, st0rvia.com):
  // a verified lookalike storefront harvests trust and codes.
  // dec30-next91: check the DECODED IDN labels — normalizeDomain
  // punycodes first, so stоrviа.com arrived as xn--strvi-8ve8g.com
  // and no label resembled the name. An xn-- label that does not
  // decode is not a real IDN at all: refuse it fail-closed instead
  // of letting it squat as a claim that can never verify honestly.
  if(domain.split('.').some(label=>label.startsWith('xn--')&&domainToUnicode(label)===label))
    return{ok:false,error:'That domain format is not valid.'};
  if(isLookalikeDomain(domain))
    return{ok:false,error:'That domain looks like Storvia itself, so it cannot be connected. Use your own brand domain.'};
  return{ok:true,domain};
}
/** dec30-next91: does any non-TLD label of this (possibly punycoded)
 *  domain read as the platform name once IDN-decoded and confusable-
 *  folded? Used at claim time AND at serve/verify time, so a homograph
 *  domain verified before this fix stops serving instead of keeping
 *  its grandfathered lookalike storefront. */
export function isLookalikeDomain(domain:unknown):boolean{
 const d=String(domain||'').trim().toLowerCase();
 if(!d||!d.includes('.'))return false;
 return domainToUnicode(d).split('.').slice(0,-1)
  .some(label=>isStorviaLookalike(label));
}
export type DomainStatus='pending'|'ownership-verified'|'verified'|'live'|'failed';
export type DomainSettings={
 customDomain?:string;domainStatus?:DomainStatus;domainToken?:string;
 domainVerifiedAt?:string;domainClaimedAt?:string;domainLiveAt?:string;
 sslStatus?:string;domainDetail?:string;
};
export const DOMAIN_SETTINGS_KEYS=['customDomain','domainStatus','domainToken','domainVerifiedAt','domainClaimedAt','domainLiveAt','sslStatus','domainDetail'] as const;
const strField=(v:unknown)=>typeof v==='string'?v:'';
export const domainOf=(store:{settings?:string|null}|null|undefined):DomainSettings=>{
 const raw=parseJSON<any>(store?.settings||'',{});
 const s=(raw&&typeof raw==='object'&&!Array.isArray(raw))?raw:{};
 const customDomain=strField(s.customDomain).trim().toLowerCase();
 const status=strField(s.domainStatus);
 return{
 customDomain,
 domainStatus:(['pending','ownership-verified','verified','live','failed'].includes(status)?status:(customDomain?'pending':undefined)) as DomainStatus|undefined,
 domainToken:strField(s.domainToken),domainVerifiedAt:strField(s.domainVerifiedAt),
 domainClaimedAt:strField(s.domainClaimedAt),domainLiveAt:strField(s.domainLiveAt),
 sslStatus:strField(s.sslStatus),domainDetail:strField(s.domainDetail)}};
export const newDomainToken=()=>`storvia-verify=${randomBytes(16).toString('hex')}`;

/** Registrable apex: example.com, or example.co.uk / example.com.pk style
 *  (second-level suffix + 2-letter ccTLD). shop.example.com is not apex. */
const SECOND_LEVEL_SUFFIXES=new Set(['co','com','org','net','ac','gov','edu','sch','mil','ne','or','go','gob','gouv']);
export function isApexDomain(domain:string):boolean{
 if(typeof domain!=='string'||!domain)return false;
 const parts=domain.split('.');
 if(parts.length===2)return true;
 return parts.length===3&&parts[2].length===2&&SECOND_LEVEL_SUFFIXES.has(parts[1]);
}
/** Apex <-> www twin: connecting example.com also claims/serves
 *  www.example.com (and vice versa). Other subdomains have no twin. */
export function twinDomain(domain:string):string{
 if(typeof domain!=='string'||!domain)return '';
 if(isApexDomain(domain))return`www.${domain}`;
 if(domain.startsWith('www.')&&isApexDomain(domain.slice(4)))return domain.slice(4);
 return '';
}
export const domainHosts=(domain:unknown):string[]=>typeof domain==='string'&&domain?[domain,twinDomain(domain)].filter(Boolean):[];

/** An unverified claim expires after 7 days so a pending claim cannot
 *  squat a domain forever (parity 17 B11). Verified/live never expire. */
export const DOMAIN_CLAIM_TTL_MS=7*24*3600_000;
export function claimExpired(d:DomainSettings,now=Date.now()):boolean{
 if(!d.customDomain||d.domainStatus==='verified'||d.domainStatus==='live')return false;
 const at=Date.parse(d.domainClaimedAt||'');
 // Legacy unverified claims with no/invalid claim date squatted forever:
 // they no longer block another store (the holder can still verify if
 // nobody else claimed it, and re-claiming stamps a fresh date).
 if(!Number.isFinite(at))return true;
 return now-at>DOMAIN_CLAIM_TTL_MS;
}

/** Another store claiming this domain (or its www/apex twin) blocks reuse
 *  — prevents hijack. Expired unverified claims no longer block. */
/** Serialize domain claim/verify/remove AND hosting detach under one
 *  advisory lock: detach re-check-then-HTTP outside the lock left a
 *  TOCTOU where another store claimed+verified the host between the
 *  check and the detach, and the detach took their live store offline.
 *  Detach callers hold the lock across check+detach (rare, bounded). */
export async function withDomainClaimLock<T>(fn:(tx:any)=>Promise<T>,timeoutMs=20_000):Promise<T>{
 return prisma.$transaction(async(tx:any)=>{
  // Bounded lock wait + per-statement cap (batch63 total-lock): the
  // advisory lock waited until the Prisma tx timeout (30s on detach)
  // holding a pool connection, and the claim scan inside the lock was
  // unbounded pages with no statement cap — lock-hold time was
  // whatever the slowest scan felt like. lock_timeout makes contention
  // fail fast as a retryable 55P03; statement_timeout caps each scan
  // query (the detach HTTP itself runs no DB statement).
  await tx.$executeRaw`SET LOCAL lock_timeout='10s'`;
  await tx.$executeRaw`SET LOCAL statement_timeout='15s'`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'storvia:domain-claim'}))`;
  return fn(tx);
 },{maxWait:15_000,timeout:timeoutMs});
}
export async function domainClaimedByOther(domain:string,exceptStoreId:string,client:any=prisma,deadlineAt?:number){
 // batch65: default budget too — locked callers that passed none
 // (set-domain, saveDomainIfStillClaimed) scanned unbounded under
 // the global domain-claim lock. Explicit caller budget wins.
 deadlineAt=deadlineAt??Date.now()+15_000;
 const hosts=new Set(domainHosts(domain));
 // Cursor-paginated with early exit, narrowed by host value: the old
 // scan loaded EVERY store's settings blob on each claim/verify/
 // detach/delete — and detach holds the global domain-claim lock
 // across scan+HTTP, so scan length was lock-hold length. Narrowing
 // on the exact JSON spelling could miss legacy spaced JSON
 // ("customDomain": "x") and free a claimed domain; narrowing on the
 // host VALUE (case-insensitive: domainOf lowercases) cannot miss a
 // blob whose customDomain is that host, whatever its spacing/case.
 // Substring false positives are filtered by exact domainOf below.
 let after='';
 for(;;){
  // batch64: detach holds the global domain-claim lock across this
  // scan; unbounded pages held it until the tx timeout killed the
  // detach mid-flight. Past the caller's budget, fail retryable
  // (never answer 'unclaimed' on a partial scan).
  if(Date.now()>deadlineAt)
   throw Object.assign(new Error('domain claim scan deadline exceeded'),{code:'SCAN_DEADLINE'});
  const stores=await client.store.findMany({
   // Narrow on the key name: domainOf only reads customDomain, so
   // blobs merely mentioning the host cannot flood the scan pages.
   where:{AND:[{settings:{contains:'customDomain'}},{OR:[...hosts].map(h=>({settings:{contains:h,mode:'insensitive'}}))}],
    ...(after?{id:{gt:after}}:{})},
   select:{id:true,settings:true},orderBy:{id:'asc'},take:500});
  if(stores.some((st:any)=>{
   if(st.id===exceptStoreId)return false;
   const d=domainOf(st);
   return Boolean(d.customDomain)&&domainHosts(d.customDomain as string).some(h=>hosts.has(h))&&!claimExpired(d);
  }))return true;
  if(stores.length<500)return false;
  after=stores[stores.length-1].id;
 }
}
/** Resolve an incoming Host header to a store slug: DNS-verified custom
 *  domain (or its twin), or <slug>.<platform domain> for a real store.
 *  Unverified/unknown hosts resolve to null — middleware answers 404. */
export async function slugForHost(host:string):Promise<string|null>{
 const h=normalizeDomain(host);if(!h||h==='localhost')return null;
 if(isLookalikeDomain(h))return null; // dec30-next91: legacy homograph rows serve nothing
 const {platformDomain}=await effectiveDomainConfig();
 if(h.endsWith(`.${platformDomain}`)){
  const slug=h.slice(0,-platformDomain.length-1);
  if(RESERVED_SLUGS.has(slug)||slug.includes('.'))return null;
  const store=await prisma.store.findUnique({where:{slug},select:{slug:true}});
  return store?.slug||null;
 }
 // dec30-next92: consumption-side revalidation — a legacy verified row
 // naming an IP, the platform domain itself, a reserved suffix or a
 // hosting-platform subdomain (all refused at claim time today) must
 // not serve just because its stored status says verified/live.
 if(!validateDomain(h,platformDomain).ok)return null;
 // Narrow by the JSON blob first (exact domainOf check still decides), so
 // domain serving never scans every store's settings on a cache miss.
 // Twin hosts are not in the blob, so also try the twin's stored form.
 const candidates=[h,twinDomain(h)].filter(Boolean);
 // Cursor-paginated: a fixed take:25 let expired/pending claims naming
 // the same host push the one verified row past the scan (domain stops
 // serving) or hide a second verified row (ambiguity check defeated).
 const slugs=new Set<string>();
 let after='';
 const scanDeadline=Date.now()+10_000; // batch65: public-host scan bound; throw = caller 503, never wrong-tenant guess
 for(;;){
  if(Date.now()>scanDeadline)throw Object.assign(new Error('host resolve scan deadline exceeded'),{code:'SCAN_DEADLINE'});
  const stores=await prisma.store.findMany({
   where:{OR:candidates.map(c=>({settings:{contains:c,mode:'insensitive'}})),
    ...(after?{id:{gt:after}}:{})},
   select:{id:true,slug:true,settings:true},orderBy:{id:'asc'},take:500});
  for(const st of stores){const d=domainOf(st);
   if(d.customDomain&&domainHosts(d.customDomain).includes(h)
    &&(d.domainStatus==='verified'||d.domainStatus==='live'))slugs.add(st.slug);}
  if(slugs.size>1||stores.length<500)break;
  after=stores[stores.length-1].id;
 }
 return slugs.size===1?[...slugs][0]:null;
}
/** Live primary domain for a slug (canonical 301 target), or null. Only
 *  'live' (hosting attached + SSL active) redirects — a merely verified
 *  domain must not steal traffic it cannot serve yet. */
export async function liveDomainForSlug(slug:string):Promise<string|null>{
 const store=await prisma.store.findUnique({where:{slug},select:{settings:true}});
 if(!store)return null;
 const d=domainOf(store);
 // dec30-next91: never canonical-redirect shoppers onto a legacy
 // homograph lookalike, even if it reached 'live' before the fix.
 // dec30-next92: same for every claim-time refusal (IP/platform/
 // reserved/hosting subdomain) — stored status is not revalidation.
 return d.customDomain&&d.domainStatus==='live'&&validateDomain(d.customDomain).ok?d.customDomain:null;
}

export type DomainDnsCheck={ownership:boolean;routing:boolean;verified:boolean;detail:string};
/** BOTH proofs are required before a domain may serve (parity 17 B3):
 *  ownership = TXT _storvia-verify.<domain> contains the token;
 *  routing = CNAME to Storvia, or A records matching the CNAME target
 *  (apex ALIAS/ANAME/CNAME-flattening). TXT-only used to mark a domain
 *  "verified" that could never receive traffic. */
export async function verifyDomainDns(domain:string,token:string,cnameTarget:string=CNAME_TARGET):Promise<DomainDnsCheck>{
 domain=typeof domain==='string'?domain.trim().toLowerCase():'';
 token=typeof token==='string'?token:'';
 let ownership=false,routing=false;
 if(!domain)return{ownership:false,routing:false,verified:false,detail:'No custom domain is connected.'};
 // dec30-next91: a pending homograph claim from before the fix must
 // not verify its way into serving; refuse before any DNS lookup.
 if(isLookalikeDomain(domain))return{ownership:false,routing:false,verified:false,detail:'That domain looks like Storvia itself, so it cannot be connected. Use your own brand domain.'};
 // dec30-next92: a legacy pending claim on an IP/platform/reserved/
 // hosting domain must not verify its way into serving either.
 const dv=validateDomain(domain);
 if(!dv.ok)return{ownership:false,routing:false,verified:false,detail:dv.error};
 try{const txt=(await resolveTxt(`_storvia-verify.${domain}`)).map(r=>Array.isArray(r)?r.join(''):'');
  ownership=Boolean(token)&&txt.some(t=>t.trim()===token)}catch{}
 try{const cnames=(await resolveCname(domain)).map(c=>c.toLowerCase().replace(/\.$/,''));
  routing=cnames.includes(cnameTarget)}catch{}
 if(!routing){
  try{
   const[hostIps,targetIps]=await Promise.all([resolve4(domain).catch(()=>[] as string[]),resolve4(cnameTarget).catch(()=>[] as string[])]);
   routing=hostIps.length>0&&targetIps.length>0&&hostIps.some(ip=>targetIps.includes(ip));
  }catch{}
 }
 const verified=ownership&&routing;
 const detail=verified
  ?'DNS verified: ownership TXT and routing record both found.'
  :ownership
   ?`Ownership TXT found, but ${domain} does not point at Storvia yet. Add the CNAME/ALIAS record below, then verify again.`
   :routing
    ?`Routing record found, but the ownership TXT is missing. Add TXT _storvia-verify.${domain} with your token, then verify again.`
    :`No matching DNS yet. Add both records below, then verify again (DNS can take up to a few hours). Do not change your MX records — your email stays as it is.`;
 return{ownership,routing,verified,detail};
}
/** Full record names, not registrar-relative fragments: for
 *  shop.brand.com the TXT host is _storvia-verify.shop.brand.com — the old
 *  "_storvia-verify" instruction sent subdomain sellers to the wrong name
 *  and they could never verify. */
export const dnsInstructions=(domain:string,token:string,cnameTarget:string=CNAME_TARGET)=>{
 domain=typeof domain==='string'?domain:'';token=typeof token==='string'?token:'';
 if(!domain)return[];
 const twin=twinDomain(domain);
 const apexNote='Apex domain: if your registrar rejects CNAME at the root, use its ALIAS/ANAME record with the same value.';
 const rows=[
  {type:'CNAME',host:domain,value:cnameTarget,note:isApexDomain(domain)
    ?apexNote
    :'Points your domain at your Storvia store.'},
  {type:'TXT',host:`_storvia-verify.${domain}`,value:token,note:'Proves you own the domain. Both records are required.'},
 ];
 if(twin)rows.push({type:'CNAME',host:twin,value:cnameTarget,
  note:'So both the www and non-www address reach your store.'+(isApexDomain(twin)?` ${apexNote}`:'')});
 return rows;
};
/** One plain status line for the seller (jan batch 11): no raw enum, no
 *  dead "connected" state that does not serve. */
export function domainStatusLine(d:DomainSettings):string{
 if(!d.customDomain)return'';
 switch(d.domainStatus){
  case'live':return`Live — https://${d.customDomain} serves your store.`;
  case'verified':
   if(d.sslStatus==='provisioning')return'DNS verified. Setting up hosting and SSL…';
   // Seller cannot fix this by pressing Verify again — hosting attach is
   // a platform-owner step. Say so instead of looping them.
   if(d.sslStatus==='not-configured')
    return'DNS verified, but hosting/SSL is not set up on Storvia yet, so this domain does not serve your store. Your /s/ address keeps working — the platform owner must finish hosting setup.';
   return'DNS verified. Hosting/SSL is not connected yet, so the domain may not serve your store — press Verify DNS to finish setup.';
  case'ownership-verified':return'Waiting for DNS — ownership proven, routing record still missing.';
  case'failed':return`Problem: ${d.domainDetail||'domain setup failed. Press Verify DNS to retry.'}`;
  default:return'Waiting for DNS — add both records below, then press Verify DNS.';
 }
}
