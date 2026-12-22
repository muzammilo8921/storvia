import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {getUser,requireStore,rateLimit} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';
import {slugAvailability,validateSlug,validateDomain,domainOf,domainClaimedByOther,newDomainToken,verifyDomainDns,dnsInstructions,storeSubdomain,CNAME_TARGET} from '@/lib/store-domains';
export const dynamic='force-dynamic';
const err=(m:string,s=400)=>NextResponse.json({error:m},{status:s});

/** GET ?slug=foo            -> public availability check (signup / rename UI)
 *  GET ?store=<slug>        -> current domain state for that store (member only) */
export async function GET(req:Request){
  const q=new URL(req.url).searchParams;
  if(q.get('slug')!==null){
    if(!rateLimit('slug-check:'+(req.headers.get('x-forwarded-for')||'local'),60,60_000))return err('Too many checks. Wait a minute.',429);
    return NextResponse.json(await slugAvailability(q.get('slug')||''));
  }
  const storeSlug=q.get('store')||'';const ctx=await requireStore(storeSlug);
  if(!ctx)return err('Login required / store not found.',401);
  const d=domainOf(ctx.store);
  return NextResponse.json({slug:ctx.store.slug,path:`/s/${ctx.store.slug}`,subdomain:storeSubdomain(ctx.store.slug),plan:ctx.store.plan,
    customDomain:d.customDomain||'',domainStatus:d.domainStatus||'none',domainVerifiedAt:d.domainVerifiedAt||'',
    instructions:d.customDomain?dnsInstructions(d.customDomain,d.domainToken||''):[]});
}

const Body=z.object({store:z.string().min(1),action:z.enum(['rename-slug','set-domain','verify-domain','remove-domain']),
  slug:z.string().max(60).optional(),domain:z.string().max(253).optional()});
export async function POST(req:Request){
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
    catch(e:any){if(String(e.message).includes('Unique'))return err('That address was just taken. Pick another.',409);throw e}
  }
  if(p.data.action==='set-domain'){
    if(!['pro'].includes((store.plan||'free').toLowerCase())&&user.role!=='OWNER')
      return err('Custom domain is a Pro plan feature. Ask the owner to assign Pro, or upgrade.',403);
    const v=validateDomain(p.data.domain||'');if(!v.ok)return err(v.error);
    if(await domainClaimedByOther(v.domain,store.id))return err('That domain is already connected to another Storvia store.',409);
    const token=settings.customDomain===v.domain&&settings.domainToken?settings.domainToken:newDomainToken();
    const next={...settings,customDomain:v.domain,domainStatus:'pending',domainToken:token,domainVerifiedAt:''};
    await prisma.store.update({where:{id:store.id},data:{settings:JSON.stringify(next)}});
    return NextResponse.json({ok:true,customDomain:v.domain,domainStatus:'pending',cnameTarget:CNAME_TARGET,instructions:dnsInstructions(v.domain,token)});
  }
  if(p.data.action==='verify-domain'){
    const d=domainOf(store);if(!d.customDomain)return err('Add a custom domain first.');
    const r=await verifyDomainDns(d.customDomain,d.domainToken||'');
    const next={...settings,domainStatus:r.verified?'verified':'pending',domainVerifiedAt:r.verified?new Date().toISOString():settings.domainVerifiedAt||''};
    await prisma.store.update({where:{id:store.id},data:{settings:JSON.stringify(next)}});
    return NextResponse.json({ok:r.verified,domainStatus:next.domainStatus,method:r.method,detail:r.detail},{status:r.verified?200:422});
  }
  // remove-domain
  const next={...settings,customDomain:'',domainStatus:'',domainToken:'',domainVerifiedAt:''};
  await prisma.store.update({where:{id:store.id},data:{settings:JSON.stringify(next)}});
  return NextResponse.json({ok:true,customDomain:'',domainStatus:'none',path:`/s/${store.slug}`});
}
