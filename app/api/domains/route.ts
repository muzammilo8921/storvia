import {NextResponse} from 'next/server';import {z} from 'zod';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';import {getUser,requireStore,requireOwner} from '@/lib/auth';
import {sharedRateLimited} from '@/lib/auth-guard';
import {parseJSON} from '@/lib/utils';import {clientIp} from '@/lib/rate-limit';
import {slugAvailability,slugReservedByOther,slugHistoryOf,SLUG_RESERVATION_MS,validateSlug,validateDomain,domainOf,domainClaimedByOther,claimExpired,newDomainToken,verifyDomainDns,dnsInstructions,storeSubdomain,domainHosts,domainStatusLine,effectiveDomainConfig,withDomainClaimLock} from '@/lib/store-domains';
import {attachDomain,detachDomainHosts,vercelDomainsConfigured} from '@/lib/vercel-domains';
import {jsonRoute} from '@/lib/api-error';
import {requireWritableStore} from '@/lib/tenant';
import {maskedActorIdentity} from '@/lib/whatsapp-otp-shared'; // dec31-next117
export const dynamic='force-dynamic';
const err=(m:string,s=400)=>NextResponse.json({error:m},{status:s});

/** Domain state machine (jan batch 11 + parity 17):
 *  pending -> ownership-verified -> verified (DNS both proofs)
 *          -> live (attached to hosting + SSL active) | failed(reason)
 *  "Verified" alone never claimed to serve; the status line says which. */
/** Domain claims live in Store.settings JSON (no unique column), so the
 *  check-then-write MUST be serialized: every claim/verify/remove runs in
 *  one transaction under a single advisory lock, re-reading fresh settings
 *  and re-scanning other stores inside the lock. Two concurrent claims for
 *  the same domain (or www/apex twin) therefore yield exactly one success
 *  and one 409 — never two stores believing they own it. The lock is
 *  global because twin hosts (example.com vs www.example.com) must also
 *  conflict; domain changes are rare, so contention is irrelevant. */
async function withDomainLock<T>(fn:(tx:any)=>Promise<T>):Promise<T>{
  return prisma.$transaction(async(tx:any)=>{
    // Bounded lock wait + statement cap, same as lib withDomainClaimLock:
    // contention fails fast retryable instead of holding a connection
    // until the 20s tx timeout.
    await tx.$executeRaw`SET LOCAL lock_timeout='10s'`;
    await tx.$executeRaw`SET LOCAL statement_timeout='15s'`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'storvia:domain-claim'}))`;
    return fn(tx);
  },{maxWait:15_000,timeout:20_000});
}
const isLockTimeout=(e:any)=>['P2028','P2034','55P03'].includes(e?.code)||/transaction.*(timeout|timed out)|advisory|lock timeout|canceling statement due to lock/i.test(String(e?.message||''));
/** Platform owner is not a store member, so requireStore 404'd them even
 *  though POST explicitly allows OWNER: load the store directly (verified
 *  platform owner only, via requireOwner) with owner role. */
async function platformOwnerCtx(storeSlug:string){
  if(!storeSlug)return null;
  const owner=await requireOwner().catch(()=>null);if(!owner)return null;
  const store=await prisma.store.findUnique({where:{slug:storeSlug}}).catch(()=>null);
  return store?{user:owner,store,role:'owner' as const}:null;
}
/** Detach hosting only when no OTHER store now claims the host (an expired
 *  claim may have been taken + verified meanwhile; detaching then would
 *  take the new owner's live domain offline) and this store no longer
 *  holds a verified/live claim on it. Returns warning notes. */
async function detachIfOrphaned(domain:string,exceptStoreId:string):Promise<string[]>{
  if(!domain)return[];
  // Check+detach under the domain-claim lock: outside it, another
  // store could claim+verify the host between the orphan check and
  // the hosting detach, and the detach would take THEIR store offline.
  let detachAttempted=false;
  try{return await withDomainClaimLock(async(tx)=>{
    const notes:string[]=[];
    // ONE total budget for scan+detach under the global lock: the old
    // 15s HTTP budget started only after an unbounded claim scan, so
    // lock-hold was scan+15s and could pass the 30s tx timeout — the
    // detach then HAD happened but the catch below claimed it had not.
    const lockStart=Date.now();
    if(await claimedByOtherTx(tx,domain,exceptStoreId,lockStart+10_000))return notes; // budget from lock entry, not scan start
    const self=await tx.store.findUnique({where:{id:exceptStoreId},select:{settings:true}});
    // Self-read counts too (batch65): it ran after the scan with no
    // budget check, so scan+read could pass the detach budget and
    // the left<1000 gate below was the only (late) guard.
    if(Date.now()-lockStart>14_000){notes.push(`Could not detach ${domain} from hosting right now (detach budget exhausted by the claim check). Remove it in the Vercel project settings if it is still attached there.`);return notes}
    const d=self?domainOf(self):null;
    if(d?.customDomain&&domainHosts(d.customDomain).some(h=>domainHosts(domain).includes(h))
       &&(d.domainStatus==='verified'||d.domainStatus==='live'))return notes;
    const left=15_000-(Date.now()-lockStart);
    if(left<1_000){notes.push(`Could not detach ${domain} from hosting right now (detach budget exhausted by the claim check). Remove it in the Vercel project settings if it is still attached there.`);return notes}
    detachAttempted=true;
    notes.push(...await detachDomainHosts(domainHosts(domain),left));
    return notes;
  },30_000);}catch(e:any){
    // Honesty split: failure BEFORE the detach = not attempted (claim
    // state unknown); failure AFTER (tx timeout on commit) = detach
    // may have landed, say so — never claim either way unproven.
    console.error('[domains] detach lock failed:',e?.code||'',e instanceof Error?e.message:e);
    return[detachAttempted
     ?`Detach of ${domain} was attempted but its result could not be confirmed (${isLockTimeout(e)?'lock/transaction timed out':'claim check failed after detach'}). Check the Vercel project settings and remove it there if still attached.`
     :`Could not detach ${domain} from hosting right now (${isLockTimeout(e)?'another domain change held the lock — lock wait timed out':'domain claim check failed'}). Remove it in the Vercel project settings if it is still attached there.`];
  }
}
// One implementation (lib domainClaimedByOther, cursor-paginated): this
// route's copy loaded every store's settings unbounded on each claim.
const claimedByOtherTx=(tx:any,domain:string,exceptStoreId:string,deadlineAt?:number)=>
  domainClaimedByOther(domain,exceptStoreId,tx,deadlineAt);
/** Row-lock the store before a settings read-modify-write inside the
 *  domain-claim lock. The domain lock serializes domain writers only;
 *  generic settings saves (CAS, no domain lock) could commit between
 *  the fresh read and the unconditional update below, and the domain
 *  write then replayed its stale snapshot over them — resurrecting
 *  removed bank/payment settings. FOR UPDATE makes the CAS writer wait,
 *  then its exact-settings CAS fails and it re-merges on fresh state. */
const lockStoreRow=async(tx:any,storeId:string)=>{
  await tx.$queryRaw`SELECT "id" FROM "Store" WHERE "id"=${storeId} FOR UPDATE`;};
/** Strict settings parse for write paths: parseJSON fallback {} made
 *  rename/set-domain/remove-domain REPLACE a corrupt settings blob
 *  (bankDetails, pixel tokens, zones…) with just the domain patch and
 *  claim success (next41 settings-CAS class, domain writers missed).
 *  Null = corrupt/non-object; caller refuses, blob intact. */
const parseSettingsStrict=(raw:unknown):Record<string,any>|null=>{
 if(typeof raw!=='string'||!raw.trim())return{};
 try{const v=JSON.parse(raw);return v&&typeof v==='object'&&!Array.isArray(v)?v:null}catch{return null}};
/** Merge a patch into FRESH settings only if this store still claims the
 *  same domain+token and no other store has claimed it meanwhile. Prevents
 *  a slow verify/SSL poll from resurrecting a removed/changed domain by
 *  writing back a stale settings snapshot (wrong-tenant serving). */
async function saveDomainIfStillClaimed(storeId:string,domain:string,token:string,patch:Record<string,unknown>):Promise<{settings?:any;error?:string}>{
  try{return await withDomainLock(async(tx)=>{
    await lockStoreRow(tx,storeId);
    const fresh=await tx.store.findUnique({where:{id:storeId},select:{settings:true}});
    if(!fresh)return{error:'changed' as const};
    const cur=parseJSON<any>(fresh.settings,{});
    if(cur.customDomain!==domain||(token&&cur.domainToken!==token))return{error:'changed' as const};
    if(await claimedByOtherTx(tx,domain,storeId,Date.now()+10_000))return{error:'conflict' as const}; // locked scan budget (batch65)
    const next={...cur,...patch};
    await tx.store.update({where:{id:storeId},data:{settings:JSON.stringify(next)}});
    return{settings:next};
  });}catch(e){if(isLockTimeout(e))return{error:'busy' as const};throw e}
}
/** One retry on lock-busy: verify attached hosting, then a contended
 *  save answered 409 and (busy exempted from detach) left the host
 *  attached with no claim state saved. Retry once after a short pause;
 *  still busy -> caller detaches the orphan and answers honest 409. */
async function saveDomainBusyRetry(storeId:string,domain:string,token:string,patch:Record<string,unknown>){
  const first=await saveDomainIfStillClaimed(storeId,domain,token,patch);
  if(first.settings||first.error!=='busy')return first;
  await new Promise(r=>setTimeout(r,750));
  return saveDomainIfStillClaimed(storeId,domain,token,patch);
}
/** After DNS verification: attach domain + www/apex twin to hosting so SSL
 *  provisions. Returns the settings patch for the resulting state. */
async function provisionHosting(domain:string):Promise<Record<string,unknown>>{
  const results=[];
  // One 25s budget across primary+twin: sequential unbounded attaches
  // held verify open until the save below hit lock contention (409)
  // with hosting already attached. Twin gets only the remainder.
  const deadline=Date.now()+25_000;
  for(const host of domainHosts(domain)){
    const left=deadline-Date.now();
    if(left<1_000){results.push({ok:false,sslStatus:'failed',detail:`Hosting setup for ${host} timed out. Press Verify DNS to retry.`});continue}
    results.push(await attachDomain(host,left));}
  const primary=results[0];
  // The primary host decides Live; a still-provisioning www/apex twin is
  // noted, never blocks the primary from serving.
  if(primary.ok){
    const twinPending=results.slice(1).find(r=>!r.ok);
    return{domainStatus:'live',sslStatus:'active',domainLiveAt:new Date().toISOString(),
      domainDetail:primary.detail+(twinPending?` Twin address: ${twinPending.detail}`:'')};
  }
  if(primary.sslStatus==='not-configured')
    return{domainStatus:'verified',sslStatus:'not-configured',domainDetail:primary.detail};
  if(primary.sslStatus==='failed')
    return{domainStatus:'failed',sslStatus:'failed',domainDetail:primary.detail};
  return{domainStatus:'verified',sslStatus:'provisioning',domainDetail:primary.detail};
}
async function domainPayload(store:any,settings:any,includeToken=false){
  const cfg=await effectiveDomainConfig();
  const d=domainOf({settings:JSON.stringify(settings)});
  // The TXT verification token is an ownership proof: only the store owner
  // (who alone may change/verify the domain) receives it. Admin/staff reads
  // get the public CNAME rows with the TXT/token row stripped entirely.
  const instructions=d.customDomain
    ?dnsInstructions(d.customDomain,includeToken?d.domainToken||'':'',cfg.cnameTarget)
      .filter(r=>includeToken||r.type!=='TXT')
    :[];
  return{slug:store.slug,path:`/s/${store.slug}`,subdomain:storeSubdomain(store.slug,cfg),cnameTarget:cfg.cnameTarget,plan:store.plan,
    customDomain:d.customDomain||'',domainStatus:d.domainStatus||'none',
    sslStatus:d.sslStatus||'',statusLine:domainStatusLine(d),detail:d.domainDetail||'',
    live:d.domainStatus==='live',hostingConfigured:await vercelDomainsConfigured(),
    domainVerifiedAt:d.domainVerifiedAt||'',domainLiveAt:d.domainLiveAt||'',
    instructions};
}

/** GET ?slug=foo            -> public availability check (signup / rename UI)
 *  GET ?store=<slug>        -> current domain state for that store (member
 *                              only); polls hosting/SSL while provisioning */
async function GETHandler(req:Request){
  const q=new URL(req.url).searchParams;
  if(q.get('slug')!==null){
    // batch64: this was a PUBLIC slug-enumeration oracle (200 +
    // available/taken/reserved + suggestions) while check-slug
    // requires login for exactly that reason; rename UI is logged in.
    const user=await getUser().catch(()=>null);
    if(!user)return err('Login required.',401);
    if(await sharedRateLimited(null,'domain-slug-check',user.id,60,60_000))return err('Too many checks. Wait a minute.',429);
    return NextResponse.json(await slugAvailability(q.get('slug')||''));
  }
  if(await sharedRateLimited(null,'domain-store-check',clientIp(req.headers),120,60_000))return err('Too many requests. Wait a minute.',429);
  const storeSlug=q.get('store')||'';
  const ctx=await requireStore(storeSlug).catch(()=>null)??await platformOwnerCtx(storeSlug);
  // Uniform 404: logged-out, non-member and nonexistent slug are
  // indistinguishable, so this endpoint cannot enumerate store slugs.
  if(!ctx)return err('Not found.',404);
  let settings=parseJSON<any>(ctx.store.settings,{});
  const d=domainOf(ctx.store);
  // Poll SSL provisioning on read so "Setting up SSL…" resolves to Live
  // without the seller pressing anything again.
  // GET stays available while suspended, but its SSL-poll must not write
  // settings / provision hosting for a suspended store.
  if(ctx.store.status==='active'&&d.customDomain&&d.domainStatus==='verified'&&d.sslStatus==='provisioning'&&(await vercelDomainsConfigured())){
    const patch=await provisionHosting(d.customDomain);
    const saved=await saveDomainBusyRetry(ctx.store.id,d.customDomain,d.domainToken||'',patch);
    if(!saved.settings){const notes=await detachIfOrphaned(d.customDomain,ctx.store.id).catch(()=>['detach check failed']);if(notes.length)console.error('[domains] orphan detach incomplete:',ctx.store.slug,notes.join('; '))}
    if(saved.settings)settings=saved.settings;
    else{const fresh=await prisma.store.findUnique({where:{id:ctx.store.id},select:{settings:true}}).catch(()=>null);
      if(fresh)settings=parseJSON<any>(fresh.settings,{});}
  }
  return NextResponse.json(await domainPayload(ctx.store,settings,ctx.role==='owner'));
}

const Body=z.object({store:z.string().min(1),action:z.enum(['rename-slug','set-domain','verify-domain','remove-domain']),
  slug:z.string().max(60).optional(),domain:z.string().max(253).optional()});
async function POSTHandler(req:Request){
  const user=await getUser().catch(()=>null);
  if(!user?.id)return err('Login required.',401);
  const p=Body.safeParse(await readJsonCapped(req,16384));if(!p.success)return err('Invalid request.');
  const ctx=await requireStore(p.data.store).catch(()=>null)??await platformOwnerCtx(p.data.store);
  if(!ctx)return err('Not found.',404);
  if(ctx.user?.id!==user.id)return err('Login required.',401);
  if(ctx.role!=='owner'&&user.role!=='OWNER')return err('Only the store owner can change its address/domain.',403);
  // Suspended store: rename-slug/set/verify/remove domain all blocked
  // (platform owner unsuspends via owner panel first).
  const w=requireWritableStore(ctx.store as any,{suspendedOnly:true});
  if(!w.ok)return NextResponse.json({error:w.error,code:w.code},{status:w.status});
  if(await sharedRateLimited(null,'domain-change',user.id,20,3600_000))return err('Too many domain changes. Try later.',429);
  const store=ctx.store;

  if(p.data.action==='rename-slug'){
    const v=validateSlug(p.data.slug||'');if(!v.ok)return err(v.error);
    // Consent: a typed address validateSlug would rewrite (my.store,
    // my--store, -my-store-) is refused 400 with the rewrite as a
    // suggestion — rename must never silently move the store to an
    // address the seller did not type (create/check-slug rule).
    const typedSlug=(p.data.slug||'').trim(); // case-exact consent
    if(typedSlug!==v.slug){
      // Suggestion checked free like create/check-slug: consenting to a
      // taken/reserved rewrite only to hit 409 next is a broken promise.
      // Lookup failure omits the suggestion, never promises blind.
      const ownerRow:any=await prisma.user.findUnique({where:{id:store.ownerId},select:{email:true,emailVerifiedAt:true} as any}).catch(()=>null);
      const free=await (async()=>{try{
        const taken=await prisma.store.findUnique({where:{slug:v.slug},select:{id:true}});
        return (!taken||taken.id===store.id)
          &&!(await slugReservedByOther(v.slug,store.id,(ownerRow?.emailVerifiedAt?ownerRow.email:undefined)||((ctx.user as any).emailVerifiedAt?ctx.user.email:undefined))); // next116 verified-only
      }catch{return false}})();
      return NextResponse.json({error:'Store address can only use letters, numbers and hyphens (no spaces, dots or underscores).',
        slug:typedSlug,suggestions:free?[v.slug]:[],code:'SLUG_NOT_ALLOWED'},{status:400});}
    if(v.slug===store.slug)return NextResponse.json({ok:true,slug:store.slug,unchanged:true});
    const storeOwner:any=await prisma.user.findUnique({where:{id:store.ownerId},select:{email:true,emailVerifiedAt:true} as any}).catch(()=>null);
    const verifiedOwnerEmail=(storeOwner?.emailVerifiedAt?storeOwner.email:undefined)||((ctx.user as any).emailVerifiedAt?ctx.user.email:undefined);
    const avail=await slugAvailability(v.slug,store.id,verifiedOwnerEmail);
    if(!avail.available)return NextResponse.json({error:avail.error,reserved:avail.reserved,suggestions:avail.suggestions},{status:409});
    try{
      // CAS on slug + exact settings string, re-merge on contention:
      // the old unconditional write replayed a settings snapshot over
      // any concurrent settings/domain save landing in between
      // (lost update / resurrected keys), same class store-settings-cas
      // closed for the other writers.
      // Slug-claim lock shared with create + delete-marker: reservation
      // re-check + CAS write in one locked tx, so a concurrent create
      // cannot squat the target (or the just-freed old slug) in the gap
      // between the availability check and this write.
      const outcome=await prisma.$transaction(async(tx:any)=>{
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'storvia:slug-claim'}))`;
        if(await slugReservedByOther(v.slug,store.id,verifiedOwnerEmail,tx,Date.now()+10_000))return{kind:'reserved' as const}; // locked scan budget
        const holder=await tx.store.findUnique({where:{slug:v.slug},select:{id:true}});
        // Holder is THIS store (a concurrent rename already landed):
        // that is success, not another store's 409.
        if(holder&&holder.id!==store.id)return{kind:'taken' as const};
        const fresh=await tx.store.findUnique({where:{id:store.id},select:{settings:true,slug:true}});
        if(fresh&&fresh.slug===v.slug)return{kind:'unchanged' as const};
        if(!fresh||fresh.slug!==store.slug)return{kind:'changed' as const};
        const cur=parseSettingsStrict(fresh.settings);
        if(!cur)return{kind:'corrupt' as const};
        const hist=[...slugHistoryOf(fresh.settings).filter(h=>h.slug!==store.slug&&Date.now()-Date.parse(h.at)<SLUG_RESERVATION_MS),
          {slug:store.slug,at:new Date().toISOString()}].slice(-10);
        const claimed=await tx.store.updateMany({where:{id:store.id,slug:store.slug,settings:fresh.settings},
          data:{slug:v.slug,settings:JSON.stringify({...cur,slugHistory:hist})}});
        if(claimed.count!==1)return{kind:'changed' as const};
        // Durable reservation marker in the same tx: slugHistory caps at
        // 10, so an 11th rename in 30 days dropped the earliest live
        // reservation. slugReservedByOther reads this marker (excepts
        // only this store) for the full 30 days, delete included.
        // dec31-next117: marker owner= verified-only + actor masked
        // (reserved address embeds full phone; unverified given email
        // handed the reclaim exception to the claimed victim).
        await tx.activityLog.create({data:{actor:maskedActorIdentity(ctx.user.email),action:'store.slug-reserved',
          detail:`slug=${store.slug} store=${store.id} owner=${(verifiedOwnerEmail||'-').toLowerCase()}`.slice(0,500)}});
        return{kind:'ok' as const};
      },{maxWait:15_000,timeout:20_000});
      // One answer for taken/reserved (batch65 oracle): distinguishing
      // leaked a previous owner's rename/delete + reservation window.
      if(outcome.kind==='reserved'||outcome.kind==='taken')return err(`"${v.slug}" is already taken or reserved. Pick another address.`,409);
      if(outcome.kind==='corrupt')return err('Store settings data is corrupted. Contact support before changing the address.',500);
      if(outcome.kind==='unchanged')return NextResponse.json({ok:true,slug:v.slug,unchanged:true});
      if(outcome.kind!=='ok')return err('Store address changed just now. Reload and try again.',409);
      return NextResponse.json({ok:true,slug:v.slug,path:`/s/${v.slug}`,subdomain:storeSubdomain(v.slug,await effectiveDomainConfig()),
        note:'Old /s/'+store.slug+' links stop working — share the new address. The old address stays reserved for your store for 30 days.'});}
    catch(e:any){if(e?.code==='SCAN_DEADLINE')return err('Another address change is in progress. Try again in a few seconds.',409);
      if(e?.code==='P2002'||String(e?.message||e).includes('Unique'))return err('That address was just taken. Pick another.',409);
      console.error('[domains] slug rename failed:',e instanceof Error?e.message:e);
      return err('Could not change the store address. Please try again.',500)}
  }
  if(p.data.action==='set-domain'){
    const cfg=await effectiveDomainConfig();
    const v=validateDomain(p.data.domain||'',cfg.platformDomain);if(!v.ok)return err(v.error);
    // Atomic claim (see withDomainLock): conflict scan + write in one
    // locked transaction on fresh settings. Concurrent claimants of the
    // same domain/twin: one wins, the other gets 409.
    // Re-connecting the SAME domain is a no-op: the input is prefilled with
    // it, and resetting a live/verified domain to 'pending' here took a
    // serving store offline until the seller re-verified.
    let claim:any;
    try{claim=await withDomainLock(async(tx)=>{
      await lockStoreRow(tx,store.id);
      const fresh=await tx.store.findUnique({where:{id:store.id},select:{settings:true}});
      const cur=parseSettingsStrict(fresh?.settings);
      if(!cur)return{kind:'corrupt' as const,settings:{},previous:''};
      if(await claimedByOtherTx(tx,v.domain,store.id,Date.now()+10_000)) // locked scan budget (batch65)
        return{kind:'conflict' as const,settings:cur,previous:''};
      if(cur.customDomain===v.domain&&(cur.domainToken||cur.domainStatus==='verified'||cur.domainStatus==='live')){
        // Re-connecting an EXPIRED unverified claim renews it: the old
        // no-op kept the stale claimedAt, so an actively-setting-up
        // seller's domain stayed squattable by another store forever.
        if(claimExpired(domainOf({settings:JSON.stringify(cur)}))){
          const next={...cur,domainClaimedAt:new Date().toISOString()};
          await tx.store.update({where:{id:store.id},data:{settings:JSON.stringify(next)}});
          return{kind:'unchanged' as const,settings:next,previous:''};
        }
        return{kind:'unchanged' as const,settings:cur,previous:''};}
      const same=cur.customDomain===v.domain;
      const next={...cur,customDomain:v.domain,domainStatus:'pending',domainToken:newDomainToken(),
        domainVerifiedAt:'',domainLiveAt:'',sslStatus:'',domainDetail:'',
        domainClaimedAt:same&&cur.domainClaimedAt?cur.domainClaimedAt:new Date().toISOString()};
      await tx.store.update({where:{id:store.id},data:{settings:JSON.stringify(next)}});
      return{kind:'ok' as const,settings:next,previous:same?'':(typeof cur.customDomain==='string'?cur.customDomain:'')};
    });}catch(e:any){if(isLockTimeout(e)||e?.code==='SCAN_DEADLINE')return err('Another domain change is in progress. Try again in a few seconds.',409);throw e}
    if(claim.kind==='corrupt')
      return err('Store settings data is corrupted. Contact support before connecting a domain.',500);
    if(claim.kind==='conflict')
      return err('That domain is already connected to another Storvia store.',409);
    if(claim.kind==='unchanged')
      return NextResponse.json({ok:true,unchanged:true,
        ...(await domainPayload(store,claim.settings,true))});
    // Changing domains: the DB claim already moved (resolve stops serving
    // the old host immediately); detach the old host from hosting too so
    // no orphan route/cert lingers. Best-effort with a plain warning.
    const notes:string[]=claim.previous?await detachIfOrphaned(claim.previous,store.id):[];
    return NextResponse.json({ok:true,
      ...(await domainPayload(store,claim.settings,true)),
      ...(notes.length?{warning:notes.join(' ')}:{})});
  }
  if(p.data.action==='verify-domain'){
    let d=domainOf(store);const domain=d.customDomain;if(!domain)return err('Add a custom domain first.');
    if(!d.domainToken){
      // Legacy claim with no TXT token could never verify (ownership
      // always false): mint one under the lock, keeping current status.
      const minted=await saveDomainIfStillClaimed(store.id,domain,'',{domainToken:newDomainToken(),
        domainClaimedAt:d.domainClaimedAt||new Date().toISOString()});
      if(minted.settings)d=domainOf({settings:JSON.stringify(minted.settings)});
    }
    // An expired claim may have been taken by another store meanwhile.
    if(await domainClaimedByOther(domain,store.id))
      return err('That domain is now connected to another Storvia store.',409);
    const r=await verifyDomainDns(domain,d.domainToken||'',(await effectiveDomainConfig()).cnameTarget);
    if(!r.verified){
      // A live domain stays live on a failed re-check (transient DNS
      // resolver failure must not take the store offline); the detail
      // warns the seller the records no longer check out.
      const keepLive=d.domainStatus==='live';
      const saved=await saveDomainBusyRetry(store.id,domain,d.domainToken||'',{
        domainStatus:keepLive?'live':r.ownership?'ownership-verified':'pending',
        domainDetail:keepLive?`Still live, but the latest DNS check failed: ${r.detail}`:r.detail});
      if(!saved.settings)return err(saved.error==='conflict'
        ?'That domain is now connected to another Storvia store.'
        :saved.error==='busy'?'Another domain change is in progress. Try again in a few seconds.'
        :'That domain was changed or removed while verifying. Reload and try again.',409);
      return NextResponse.json({ok:false,ownership:r.ownership,routing:r.routing,...(await domainPayload(store,saved.settings,true))},{status:422});
    }
    const hosting=await provisionHosting(domain);
    // Re-check the claim under the lock before marking verified/live: a
    // concurrent claim/removal during the DNS+hosting round-trip must win.
    const saved=await saveDomainBusyRetry(store.id,domain,d.domainToken||'',{
      domainVerifiedAt:new Date().toISOString(),...hosting});
    if(!saved.settings){
      // Hosting was attached but the claim moved meanwhile: detach the
      // orphan unless another store (or this one, live) now holds it.
      // Detach failure must not vanish: hosting stays attached to a
      // domain this store no longer claims. Log exact (GET poll path
      // already does); response stays the honest 409 below.
      const detachNotes=await detachIfOrphaned(domain,store.id)
        .catch((e:any)=>[`detach check failed: ${e?.message||e}`]);
      if(detachNotes.length)console.error('[domains] orphan detach incomplete:',store.slug,detachNotes.join('; '));
      return err(saved.error==='conflict'
      ?'That domain is now connected to another Storvia store.'
      :saved.error==='busy'?'Another domain change is in progress. Try again in a few seconds.'
      :'That domain was changed or removed while verifying. Reload and try again.',409);}
    const payload=await domainPayload(store,saved.settings,true);
    return NextResponse.json({ok:payload.domainStatus!=='failed',ownership:true,routing:true,...payload},
      {status:payload.domainStatus==='failed'?502:200});
  }
  // remove-domain: clear the DB claim FIRST under the lock (fresh
  // settings, so a concurrent change is not clobbered and resolve stops
  // serving this host for this store immediately), then detach hosting.
  // Detaching first left a window where settings still said verified/live
  // for a host no longer attached — and a failed save after detach left
  // the claim in place pointing at nothing.
  let removed:any;
  try{removed=await withDomainLock(async(tx)=>{
    await lockStoreRow(tx,store.id);
    const fresh=await tx.store.findUnique({where:{id:store.id},select:{settings:true}});
    const cur=parseSettingsStrict(fresh?.settings);
    if(!cur)return{kind:'corrupt' as const,previous:'',settings:{}};
    const previous=typeof cur.customDomain==='string'?cur.customDomain:'';
    const next={...cur,customDomain:'',domainStatus:'',domainToken:'',
      domainVerifiedAt:'',domainClaimedAt:'',domainLiveAt:'',sslStatus:'',domainDetail:''};
    await tx.store.update({where:{id:store.id},data:{settings:JSON.stringify(next)}});
    return{previous,settings:next};
  });}catch(e){if(isLockTimeout(e))return err('Another domain change is in progress. Try again in a few seconds.',409);throw e}
  if((removed as any).kind==='corrupt')
    return err('Store settings data is corrupted. Contact support before removing the domain.',500);
  const notes:string[]=removed.previous?await detachIfOrphaned(removed.previous,store.id):[];
  return NextResponse.json({ok:true,...(await domainPayload(store,removed.settings,true)),
    ...(notes.length?{warning:notes.join(' ')}:{})});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
