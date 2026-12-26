import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {getUser,requireStore,rateLimit} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';import {clientIp} from '@/lib/rate-limit';
import {slugAvailability,validateSlug,validateDomain,domainOf,domainClaimedByOther,claimExpired,newDomainToken,verifyDomainDns,dnsInstructions,storeSubdomain,domainHosts,domainStatusLine,CNAME_TARGET} from '@/lib/store-domains';
import {attachDomain,detachDomain,vercelDomainsConfigured} from '@/lib/vercel-domains';
import {jsonRoute} from '@/lib/api-error';
import {requireWritableStore} from '@/lib/tenant';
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
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'storvia:domain-claim'}))`;
    return fn(tx);
  });
}
async function claimedByOtherTx(tx:any,domain:string,exceptStoreId:string){
  const hosts=new Set(domainHosts(domain));
  const stores=await tx.store.findMany({select:{id:true,settings:true}});
  return stores.some((st:any)=>{
    if(st.id===exceptStoreId)return false;
    const d=domainOf(st);
    return Boolean(d.customDomain)&&domainHosts(d.customDomain as string).some(h=>hosts.has(h))&&!claimExpired(d);
  });
}
/** Merge a patch into FRESH settings only if this store still claims the
 *  same domain+token and no other store has claimed it meanwhile. Prevents
 *  a slow verify/SSL poll from resurrecting a removed/changed domain by
 *  writing back a stale settings snapshot (wrong-tenant serving). */
async function saveDomainIfStillClaimed(storeId:string,domain:string,token:string,patch:Record<string,unknown>):Promise<{settings?:any;error?:string}>{
  return withDomainLock(async(tx)=>{
    const fresh=await tx.store.findUnique({where:{id:storeId},select:{settings:true}});
    if(!fresh)return{error:'changed' as const};
    const cur=parseJSON<any>(fresh.settings,{});
    if(cur.customDomain!==domain||(token&&cur.domainToken!==token))return{error:'changed' as const};
    if(await claimedByOtherTx(tx,domain,storeId))return{error:'conflict' as const};
    const next={...cur,...patch};
    await tx.store.update({where:{id:storeId},data:{settings:JSON.stringify(next)}});
    return{settings:next};
  });
}
/** After DNS verification: attach domain + www/apex twin to hosting so SSL
 *  provisions. Returns the settings patch for the resulting state. */
async function provisionHosting(domain:string):Promise<Record<string,unknown>>{
  const results=[];
  for(const host of domainHosts(domain))results.push(await attachDomain(host));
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
  const d=domainOf({settings:JSON.stringify(settings)});
  // The TXT verification token is an ownership proof: only the store owner
  // (who alone may change/verify the domain) receives it. Admin/staff reads
  // get the public CNAME rows with the TXT/token row stripped entirely.
  const instructions=d.customDomain
    ?dnsInstructions(d.customDomain,includeToken?d.domainToken||'':'')
      .filter(r=>includeToken||r.type!=='TXT')
    :[];
  return{slug:store.slug,path:`/s/${store.slug}`,subdomain:storeSubdomain(store.slug),plan:store.plan,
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
    if(!rateLimit('slug-check:'+clientIp(req.headers),60,60_000))return err('Too many checks. Wait a minute.',429);
    return NextResponse.json(await slugAvailability(q.get('slug')||''));
  }
  if(!rateLimit('domain-store:'+clientIp(req.headers),120,60_000))return err('Too many requests. Wait a minute.',429);
  const storeSlug=q.get('store')||'';
  const ctx=await requireStore(storeSlug).catch(()=>null);
  // Uniform 404: logged-out, non-member and nonexistent slug are
  // indistinguishable, so this endpoint cannot enumerate store slugs.
  if(!ctx)return err('Not found.',404);
  let settings=parseJSON<any>(ctx.store.settings,{});
  const d=domainOf(ctx.store);
  // Poll SSL provisioning on read so "Setting up SSL…" resolves to Live
  // without the seller pressing anything again.
  // GET stays available while suspended, but its SSL-poll must not write
  // settings / provision hosting for a suspended store.
  if(ctx.store.status!=='suspended'&&d.customDomain&&d.domainStatus==='verified'&&d.sslStatus==='provisioning'&&(await vercelDomainsConfigured())){
    const patch=await provisionHosting(d.customDomain);
    const saved=await saveDomainIfStillClaimed(ctx.store.id,d.customDomain,d.domainToken||'',patch);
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
  const p=Body.safeParse(await req.json().catch(()=>null));if(!p.success)return err('Invalid request.');
  const ctx=await requireStore(p.data.store).catch(()=>null);
  if(!ctx)return err('Not found.',404);
  if(ctx.user?.id!==user.id)return err('Login required.',401);
  if(ctx.role!=='owner'&&user.role!=='OWNER')return err('Only the store owner can change its address/domain.',403);
  // Suspended store: rename-slug/set/verify/remove domain all blocked
  // (platform owner unsuspends via owner panel first).
  const w=requireWritableStore(ctx.store as any,{suspendedOnly:true});
  if(!w.ok)return NextResponse.json({error:w.error,code:w.code},{status:w.status});
  if(!rateLimit('domain:'+user.id,20,3600_000))return err('Too many domain changes. Try later.',429);
  const store=ctx.store;

  if(p.data.action==='rename-slug'){
    const v=validateSlug(p.data.slug||'');if(!v.ok)return err(v.error);
    if(v.slug===store.slug)return NextResponse.json({ok:true,slug:store.slug,unchanged:true});
    const avail=await slugAvailability(v.slug,store.id);
    if(!avail.available)return NextResponse.json({error:avail.error,suggestions:avail.suggestions},{status:409});
    try{const updated=await prisma.store.update({where:{id:store.id},data:{slug:v.slug}});
      return NextResponse.json({ok:true,slug:updated.slug,path:`/s/${updated.slug}`,subdomain:storeSubdomain(updated.slug),
        note:'Old /s/'+store.slug+' links stop working — share the new address.'});}
    catch(e:any){if(e?.code==='P2002'||String(e?.message||e).includes('Unique'))return err('That address was just taken. Pick another.',409);
      console.error('[domains] slug rename failed:',e instanceof Error?e.message:e);
      return err('Could not change the store address. Please try again.',500)}
  }
  if(p.data.action==='set-domain'){
    const v=validateDomain(p.data.domain||'');if(!v.ok)return err(v.error);
    // Atomic claim (see withDomainLock): conflict scan + write in one
    // locked transaction on fresh settings. Concurrent claimants of the
    // same domain/twin: one wins, the other gets 409.
    // Re-connecting the SAME domain is a no-op: the input is prefilled with
    // it, and resetting a live/verified domain to 'pending' here took a
    // serving store offline until the seller re-verified.
    const claim=await withDomainLock(async(tx)=>{
      const fresh=await tx.store.findUnique({where:{id:store.id},select:{settings:true}});
      const cur=parseJSON<any>(fresh?.settings||'{}',{});
      if(await claimedByOtherTx(tx,v.domain,store.id))
        return{kind:'conflict' as const,settings:cur,previous:''};
      if(cur.customDomain===v.domain&&cur.domainToken)
        return{kind:'unchanged' as const,settings:cur,previous:''};
      const same=cur.customDomain===v.domain;
      const next={...cur,customDomain:v.domain,domainStatus:'pending',domainToken:newDomainToken(),
        domainVerifiedAt:'',domainLiveAt:'',sslStatus:'',domainDetail:'',
        domainClaimedAt:same&&cur.domainClaimedAt?cur.domainClaimedAt:new Date().toISOString()};
      await tx.store.update({where:{id:store.id},data:{settings:JSON.stringify(next)}});
      return{kind:'ok' as const,settings:next,previous:same?'':(cur.customDomain||'')};
    });
    if(claim.kind==='conflict')
      return err('That domain is already connected to another Storvia store.',409);
    if(claim.kind==='unchanged')
      return NextResponse.json({ok:true,unchanged:true,cnameTarget:CNAME_TARGET,
        ...(await domainPayload(store,claim.settings,true))});
    // Changing domains: the DB claim already moved (resolve stops serving
    // the old host immediately); detach the old host from hosting too so
    // no orphan route/cert lingers. Best-effort with a plain warning.
    const notes:string[]=[];
    if(claim.previous)for(const host of domainHosts(claim.previous)){
      const r=await detachDomain(host);if(!r.ok)notes.push(r.detail);
    }
    return NextResponse.json({ok:true,cnameTarget:CNAME_TARGET,
      ...(await domainPayload(store,claim.settings,true)),
      ...(notes.length?{warning:notes.join(' ')}:{})});
  }
  if(p.data.action==='verify-domain'){
    const d=domainOf(store);if(!d.customDomain)return err('Add a custom domain first.');
    // An expired claim may have been taken by another store meanwhile.
    if(await domainClaimedByOther(d.customDomain,store.id))
      return err('That domain is now connected to another Storvia store.',409);
    const r=await verifyDomainDns(d.customDomain,d.domainToken||'');
    if(!r.verified){
      // A live domain stays live on a failed re-check (transient DNS
      // resolver failure must not take the store offline); the detail
      // warns the seller the records no longer check out.
      const keepLive=d.domainStatus==='live';
      const saved=await saveDomainIfStillClaimed(store.id,d.customDomain,d.domainToken||'',{
        domainStatus:keepLive?'live':r.ownership?'ownership-verified':'pending',
        domainDetail:keepLive?`Still live, but the latest DNS check failed: ${r.detail}`:r.detail});
      if(!saved.settings)return err(saved.error==='conflict'
        ?'That domain is now connected to another Storvia store.'
        :'That domain was changed or removed while verifying. Reload and try again.',409);
      return NextResponse.json({ok:false,ownership:r.ownership,routing:r.routing,...(await domainPayload(store,saved.settings,true))},{status:422});
    }
    const hosting=await provisionHosting(d.customDomain);
    // Re-check the claim under the lock before marking verified/live: a
    // concurrent claim/removal during the DNS+hosting round-trip must win.
    const saved=await saveDomainIfStillClaimed(store.id,d.customDomain,d.domainToken||'',{
      domainVerifiedAt:new Date().toISOString(),...hosting});
    if(!saved.settings)return err(saved.error==='conflict'
      ?'That domain is now connected to another Storvia store.'
      :'That domain was changed or removed while verifying. Reload and try again.',409);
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
  const removed=await withDomainLock(async(tx)=>{
    const fresh=await tx.store.findUnique({where:{id:store.id},select:{settings:true}});
    const cur=parseJSON<any>(fresh?.settings||'{}',{});
    const previous=cur.customDomain||'';
    const next={...cur,customDomain:'',domainStatus:'',domainToken:'',
      domainVerifiedAt:'',domainClaimedAt:'',domainLiveAt:'',sslStatus:'',domainDetail:''};
    await tx.store.update({where:{id:store.id},data:{settings:JSON.stringify(next)}});
    return{previous,settings:next};
  });
  const notes:string[]=[];
  if(removed.previous)for(const host of domainHosts(removed.previous)){
    const r=await detachDomain(host);if(!r.ok)notes.push(r.detail);
  }
  return NextResponse.json({ok:true,...(await domainPayload(store,removed.settings,true)),
    ...(notes.length?{warning:notes.join(' ')}:{})});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
