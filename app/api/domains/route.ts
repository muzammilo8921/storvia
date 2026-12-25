import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {getUser,requireStore,rateLimit} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';import {clientIp} from '@/lib/rate-limit';
import {slugAvailability,validateSlug,validateDomain,domainOf,domainClaimedByOther,newDomainToken,verifyDomainDns,dnsInstructions,storeSubdomain,domainHosts,domainStatusLine,CNAME_TARGET} from '@/lib/store-domains';
import {attachDomain,detachDomain,vercelDomainsConfigured} from '@/lib/vercel-domains';
import {jsonRoute} from '@/lib/api-error';
export const dynamic='force-dynamic';
const err=(m:string,s=400)=>NextResponse.json({error:m},{status:s});

/** Domain state machine (jan batch 11 + parity 17):
 *  pending -> ownership-verified -> verified (DNS both proofs)
 *          -> live (attached to hosting + SSL active) | failed(reason)
 *  "Verified" alone never claimed to serve; the status line says which. */
async function saveDomain(storeId:string,settings:any,patch:Record<string,unknown>){
  const next={...settings,...patch};
  await prisma.store.update({where:{id:storeId},data:{settings:JSON.stringify(next)}});
  return next;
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
  const storeSlug=q.get('store')||'';const ctx=await requireStore(storeSlug);
  if(!ctx)return err('Login required / store not found.',401);
  let settings=parseJSON<any>(ctx.store.settings,{});
  const d=domainOf(ctx.store);
  // Poll SSL provisioning on read so "Setting up SSL…" resolves to Live
  // without the seller pressing anything again.
  if(d.customDomain&&d.domainStatus==='verified'&&d.sslStatus==='provisioning'&&(await vercelDomainsConfigured())){
    const patch=await provisionHosting(d.customDomain);
    settings=await saveDomain(ctx.store.id,settings,patch);
  }
  return NextResponse.json(await domainPayload(ctx.store,settings,ctx.role==='owner'));
}

const Body=z.object({store:z.string().min(1),action:z.enum(['rename-slug','set-domain','verify-domain','remove-domain']),
  slug:z.string().max(60).optional(),domain:z.string().max(253).optional()});
async function POSTHandler(req:Request){
  const user=await getUser();if(!user)return err('Login required.',401);
  const p=Body.safeParse(await req.json().catch(()=>null));if(!p.success)return err('Invalid request.');
  const ctx=await requireStore(p.data.store);if(!ctx)return err('Store not found.',404);
  if(ctx.role!=='owner'&&user.role!=='OWNER')return err('Only the store owner can change its address/domain.',403);
  if(!rateLimit('domain:'+user.id,20,3600_000))return err('Too many domain changes. Try later.',429);
  const store=ctx.store;const settings=parseJSON<any>(store.settings,{});

  if(p.data.action==='rename-slug'){
    const v=validateSlug(p.data.slug||'');if(!v.ok)return err(v.error);
    if(v.slug===store.slug)return NextResponse.json({ok:true,slug:store.slug,unchanged:true});
    const avail=await slugAvailability(v.slug,store.id);
    if(!avail.available)return NextResponse.json({error:avail.error,suggestions:avail.suggestions},{status:409});
    try{const updated=await prisma.store.update({where:{id:store.id},data:{slug:v.slug}});
      return NextResponse.json({ok:true,slug:updated.slug,path:`/s/${updated.slug}`,subdomain:storeSubdomain(updated.slug),
        note:'Old /s/'+store.slug+' links stop working — share the new address.'});}
    catch(e:any){if(String(e?.message||e).includes('Unique'))return err('That address was just taken. Pick another.',409);
      console.error('[domains] slug rename failed:',e instanceof Error?e.message:e);
      return err('Could not change the store address. Please try again.',500)}
  }
  if(p.data.action==='set-domain'){
    const v=validateDomain(p.data.domain||'');if(!v.ok)return err(v.error);
    if(await domainClaimedByOther(v.domain,store.id))return err('That domain is already connected to another Storvia store.',409);
    // Re-connecting the SAME domain is a no-op: the input is prefilled with
    // it, and resetting a live/verified domain to 'pending' here took a
    // serving store offline until the seller re-verified.
    if(settings.customDomain===v.domain&&settings.domainToken)
      return NextResponse.json({ok:true,unchanged:true,cnameTarget:CNAME_TARGET,
        ...(await domainPayload(store,settings,true))});
    const same=settings.customDomain===v.domain;
    const token=same&&settings.domainToken?settings.domainToken:newDomainToken();
    const next=await saveDomain(store.id,settings,{customDomain:v.domain,domainStatus:'pending',domainToken:token,
      domainVerifiedAt:'',domainLiveAt:'',sslStatus:'',domainDetail:'',
      domainClaimedAt:same&&settings.domainClaimedAt?settings.domainClaimedAt:new Date().toISOString()});
    return NextResponse.json({ok:true,cnameTarget:CNAME_TARGET,...(await domainPayload(store,next,true))});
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
      const next=await saveDomain(store.id,settings,{
        domainStatus:keepLive?'live':r.ownership?'ownership-verified':'pending',
        domainDetail:keepLive?`Still live, but the latest DNS check failed: ${r.detail}`:r.detail});
      return NextResponse.json({ok:false,ownership:r.ownership,routing:r.routing,...(await domainPayload(store,next,true))},{status:422});
    }
    const hosting=await provisionHosting(d.customDomain);
    const next=await saveDomain(store.id,settings,{
      domainVerifiedAt:new Date().toISOString(),...hosting});
    const payload=await domainPayload(store,next,true);
    return NextResponse.json({ok:payload.domainStatus!=='failed',ownership:true,routing:true,...payload},
      {status:payload.domainStatus==='failed'?502:200});
  }
  // remove-domain: detach from hosting first so no orphan cert/route remains.
  const d=domainOf(store);const notes:string[]=[];
  if(d.customDomain)for(const host of domainHosts(d.customDomain)){
    const r=await detachDomain(host);if(!r.ok)notes.push(r.detail);
  }
  const next=await saveDomain(store.id,settings,{customDomain:'',domainStatus:'',domainToken:'',
    domainVerifiedAt:'',domainClaimedAt:'',domainLiveAt:'',sslStatus:'',domainDetail:''});
  return NextResponse.json({ok:true,...(await domainPayload(store,next,true)),
    ...(notes.length?{warning:notes.join(' ')}:{})});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
