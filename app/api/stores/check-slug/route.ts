import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {getUser} from '@/lib/auth';
import {sharedRateLimited} from '@/lib/auth-guard';
import {slugReservedByOther,validateSlug} from '@/lib/store-domains';
import {randomBytes} from 'node:crypto';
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
 const verifiedEmail=(user as any).emailVerifiedAt?user.email:undefined; // next116: unverified claimed email reclaims no reserved slug
 const raw=new URL(req.url).searchParams.get('slug')||'';
 if(!raw.trim())return NextResponse.json({error:'Enter a store link.'},{status:400});
 const slug=onboardingSlug(raw,raw);
 // Transform truth: onboardingSlug silently rewrites reserved words to
 // '<word>-store' and impersonating names to 'my-store', so checking
 // 'admin'/'storvia' reported the REWRITE as available:true and the
 // seller was promised an address create would never give them.
 const wanted=slugify(raw);
 // Typed punctuation/spaces/underscores rewrite to another address:
 // report invalid (with the checked suggestion), never available.
 if(raw.trim()!==wanted){ // case-exact: uppercase is a rewrite, suggestion only
  const free=validateSlug(wanted).ok&&!(await prisma.store.findUnique({where:{slug:wanted},select:{id:true}}))
   &&!(await slugReservedByOther(wanted,undefined,verifiedEmail));
  return NextResponse.json({slug:raw.trim(),available:false,reserved:false,
   error:'Store address can only use letters, numbers and hyphens (no spaces, dots or underscores).',
   status:'invalid',...(free?{suggestion:wanted}:{})});}
 if(slug!==wanted){
  const free=!(await prisma.store.findUnique({where:{slug},select:{id:true}}))
   &&!(await slugReservedByOther(slug,undefined,verifiedEmail));
  const reserved=RESERVED_SLUGS.has(wanted)||isImpersonatingSlug(wanted);
  // Explicit reason, never a silent rewrite: reserved/impersonating,
  // too long (>40, the rename limit), too short, or numbers-only.
  const error=reserved?`"${wanted}" is reserved by Storvia. Pick another address.`
   :wanted.length>40?'Store address must be at most 40 characters.'
   :/^\d+$/.test(wanted)?'Store address cannot be only numbers.'
   :'Store address must be at least 3 characters (letters, numbers, hyphens).';
  // Suggestion must itself be a valid, free address — never promise
  // a rewrite validateSlug would refuse at create/rename.
  return NextResponse.json({slug:wanted,available:false,reserved,error,status:'invalid',
   ...(free&&validateSlug(slug).ok?{suggestion:slug}:{})});}
 // Reserved old slugs (renamed away <30d) are NOT available: create
 // silently suffixes them, so saying available:true here lied to the
 // seller, who then got a different store address than promised.
 const taken=await prisma.store.findUnique({where:{slug},select:{id:true}});
 if(!taken&&!(await slugReservedByOther(slug,undefined,verifiedEmail)))return NextResponse.json({slug,available:true,reserved:false,status:'available'});
 let i=2;const sugBase=slug.slice(0,36).replace(/-+$/,'');let suggestion=`${sugBase}-${i}`;
 // Bounded: a popular name must not turn one availability check into an
 // unbounded run of database queries.
 while(i<=100&&(await prisma.store.findUnique({where:{slug:suggestion},select:{id:true}})
   ||await slugReservedByOther(suggestion,undefined,verifiedEmail)))suggestion=`${sugBase}-${++i}`;
 if(i>100){
  // Fallback was returned UNCHECKED (timestamp suffix): it could be
  // taken/reserved/invalid while the wizard promised "aap ko /s/X
  // milega". Try a few random suffixes, each fully checked; omit the
  // suggestion rather than promise an address create would refuse.
  suggestion='';
  for(let t=0;t<5&&!suggestion;t++){
   const cand=`${sugBase}-${randomBytes(3).toString('hex')}`.slice(0,40).replace(/-+$/,'');
   if(validateSlug(cand).ok
     &&!(await prisma.store.findUnique({where:{slug:cand},select:{id:true}}))
     &&!(await slugReservedByOther(cand,undefined,verifiedEmail)))suggestion=cand;
  }
 }
 // Oracle hygiene (batch65): status/reserved distinguished a live
 // store ('taken') from a renamed/deleted store's reservation
 // ('reserved') to any logged-in enumerator. One answer for both.
 // (200 = availability answer, not a mutation; create/rename 409.)
 return NextResponse.json({slug,available:false,reserved:true,status:'taken',
  error:`"${slug}" is already taken or reserved. Pick another address.`,
  ...(suggestion?{suggestion}:{})});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
