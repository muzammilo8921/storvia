import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {getUser} from '@/lib/auth';
import {sharedRateLimited} from '@/lib/auth-guard';
import {slugReservedByOther} from '@/lib/store-domains';
import {onboardingSlug} from '@/lib/onboarding';
import {slugify} from '@/lib/utils';
import {RESERVED_SLUGS,isImpersonatingSlug} from '@/lib/slug-guard';
import {jsonRoute} from '@/lib/api-error';

export const dynamic='force-dynamic';

/** GET /api/stores/check-slug?slug=my-store
 *  Live availability for the onboarding wizard. Auth required so the
 *  endpoint cannot be used to enumerate store slugs anonymously. */
async function GETHandler(req:Request){
 const user=await getUser();
 if(!user)return NextResponse.json({error:'Login required'},{status:401});
 // Auth alone is not a cap: one account could enumerate slugs (each
 // check can fan out to ~100 suggestion queries) at full speed.
 if(await sharedRateLimited(null,'check-slug',user.id,60,60_000))return NextResponse.json({error:'Too many checks. Wait a minute.'},{status:429});
 const raw=new URL(req.url).searchParams.get('slug')||'';
 if(!raw.trim())return NextResponse.json({error:'Enter a store link.'},{status:400});
 const slug=onboardingSlug(raw,raw);
 // Transform truth: onboardingSlug silently rewrites reserved words to
 // '<word>-store' and impersonating names to 'my-store', so checking
 // 'admin'/'storvia' reported the REWRITE as available:true and the
 // seller was promised an address create would never give them.
 const wanted=slugify(raw);
 if(slug!==wanted){
  const free=!(await prisma.store.findUnique({where:{slug},select:{id:true}}))
   &&!(await slugReservedByOther(slug,undefined,user.email));
  return NextResponse.json({slug:wanted,available:false,
   reserved:RESERVED_SLUGS.has(wanted)||isImpersonatingSlug(wanted),
   error:`"${wanted}" is reserved by Storvia. Pick another address.`,
   ...(free?{suggestion:slug}:{})});}
 // Reserved old slugs (renamed away <30d) are NOT available: create
 // silently suffixes them, so saying available:true here lied to the
 // seller, who then got a different store address than promised.
 const taken=await prisma.store.findUnique({where:{slug},select:{id:true}});
 if(!taken&&!(await slugReservedByOther(slug,undefined,user.email)))return NextResponse.json({slug,available:true,reserved:false});
 let i=2;let suggestion=`${slug}-${i}`;
 // Bounded: a popular name must not turn one availability check into an
 // unbounded run of database queries.
 while(i<=100&&(await prisma.store.findUnique({where:{slug:suggestion},select:{id:true}})
   ||await slugReservedByOther(suggestion,undefined,user.email)))suggestion=`${slug}-${++i}`;
 if(i>100)suggestion=`${slug}-${Date.now().toString(36)}`;
 return NextResponse.json({slug,available:false,reserved:!taken,suggestion});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
