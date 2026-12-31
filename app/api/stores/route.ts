import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {getUser,logActivity} from '@/lib/auth';
import {sharedRateLimited} from '@/lib/auth-guard';
import {slugify,defaultSections,defaultSettings} from '@/lib/utils';
import {categoryByKey,isValidCategory,onboardingSlug,themeForStore,CURRENCIES} from '@/lib/onboarding';
import {demoProductsForTheme} from '@/lib/theme-demo-products';
import {storeDto} from '@/lib/tenant';
import {emailGuardHash,ipGuardHash,TRIAL_MSG,ensureGuardTables,trialWindow} from '@/lib/abuse-guard';
import {verifyImage} from '@/lib/image-verify';
import {storeVerifiedImage} from '@/lib/uploads';
import {MAX_PRODUCT_IMAGE_BYTES} from '@/lib/product-images';
import {ensureStoreCreateSchema} from '@/lib/store-create-schema';
import {currencyCodeOf,canonicalCountryCode,countryByCode} from '@/lib/countries';
import {jsonRoute} from '@/lib/api-error';
import {liveStaffRole} from '@/lib/staff-roles';
import {readFormDataCapped,readJsonCapped} from '@/lib/capped-body';
import {updateStoreThemeCas} from '@/lib/store-settings-cas';
import {slugReservedByOther,validateSlug} from '@/lib/store-domains';
import {RESERVED_SLUGS,isImpersonatingSlug,isImpersonatingStoreName} from '@/lib/slug-guard'; // dec31-next144
import {phoneOnlyEmail} from '@/lib/whatsapp-otp-shared'; // next116

export const runtime='nodejs';

const S=z.object({
 name:z.string().trim().min(2).max(80),
 slug:z.string().max(60).optional(),
 category:z.string().max(60).default('General'),
 themeKey:z.string().max(40).optional(),
 description:z.string().trim().max(300).optional().default(''),
 phone:z.string().trim().max(30).optional().default(''),
 country:z.string().max(100).optional().default(''),
 currency:z.string().max(8).optional().default('PKR'),
 seedProducts:z.boolean().optional().default(false), // starter products only on explicit signup choice (off by default; no demo store)
});

async function GETHandler(){
 const user=await getUser();if(!user)return NextResponse.json({error:'Login required'},{status:401});
 // dec31-next115: unverified claimed email (WhatsApp signup) lists no
 // staff stores — invites belong to the verified inbox (lib/auth).
 const staffEmailOk=!!(user as any).emailVerifiedAt;
 const staffEmail=staffEmailOk?user.email:'\u0000unverified';
 const rows=await prisma.store.findMany({where:{OR:[{ownerId:user.id},{staff:{some:{email:staffEmail,status:{in:['invited','active']}}}}]},include:{staff:{where:{email:staffEmail},select:{role:true,status:true,inviteExpiresAt:true,suspendedAt:true}}},orderBy:{createdAt:'desc'},take:500}); // next142: bounded list (was unbounded findMany)
 // Expired pending invites list nothing (same rule as requireStore/my-stores).
 // dec29-next73: suspendedAt/corrupt-role rows list nothing either — a
 // staff row carrying role 'owner' must never surface as the owner.
 const stores=rows.filter(s=>s.ownerId===user.id||!!liveStaffRole(s.staff[0] as any));
 // Allowlisted DTO only: settings/theme/sections blobs carry bankDetails,
 // domainToken and payment/pixel config — never send them from a list API.
 return NextResponse.json({stores:stores.map(s=>storeDto(s,s.ownerId===user.id?'owner':liveStaffRole(s.staff[0] as any) as string))});
}

async function POSTHandler(req:Request){
 const user=await getUser();if(!user)return NextResponse.json({error:'Login required'},{status:401});
 // JSON (no logo) or multipart {data: JSON string, logo: File} from the
 // signup/create-store wizard's store-logo picker.
 let raw:any=null;let logoFile:File|null=null;
 if((req.headers.get('content-type')||'').includes('multipart/form-data')){
  const fd=await readFormDataCapped(req,MAX_PRODUCT_IMAGE_BYTES+65_536); // streamed cap (chunked-safe)
  try{raw=JSON.parse(String(fd?.get('data')||'null'))}catch{raw=null}
  const f=fd?.get('logo');if(f instanceof File&&f.size>0)logoFile=f;
 }else raw=await readJsonCapped(req,16384);
 const p=S.safeParse(raw);
 if(!p.success)return NextResponse.json({error:'Enter a store name (2-80 characters).'},{status:400});
 // dec31-next144: slug guard alone left the NAME free to claim the
 // platform ("Storvia Official Support" at /s/my-store, branded on
 // every order email). Same rule as the email sender name.
 if(isImpersonatingStoreName(p.data.name))
  return NextResponse.json({error:'Store name cannot claim to be Storvia or an official/security/billing team. Use your own store name.'},{status:400});
 const phoneDigits=p.data.phone.replace(/\D/g,'');
 if(p.data.phone&&(phoneDigits.length<7||phoneDigits.length>15))
  return NextResponse.json({error:'Enter the full phone number with country code, or leave it empty.'},{status:400});
 p.data.phone=p.data.phone.replace(/\s+/g,' ').trim();
 // Verify the logo BEFORE creating anything: a bad file must not burn the
 // one-store/one-trial claim. Same structural check as product uploads.
 let logo:any=null;
 if(logoFile){
  if(logoFile.size>MAX_PRODUCT_IMAGE_BYTES)
   return NextResponse.json({error:`Logo is too large (max ${MAX_PRODUCT_IMAGE_BYTES/1024/1024} MB).`},{status:413});
  const verified=verifyImage(new Uint8Array(await logoFile.arrayBuffer()));
  if(!verified.ok)return NextResponse.json({error:`Logo: ${verified.reason}`},{status:verified.sniffed?422:415});
  logo=verified;
 }
 if(await sharedRateLimited(null,'create-store',user.id,10,3600_000))return NextResponse.json({error:'Too many stores created. Try later.'},{status:429});
 const d=p.data;
 // One store + one free month per Gmail and per IP (owner exempt).
 // Trial resume (Muzammil, Dec 24): deleting the account/store and
 // recreating with the SAME email is allowed any number of times, but the
 // free month never resets — it continues from the original start, and
 // days spent deleted still count toward the original end date.
 const isOwner=(user as any).role==='OWNER'&&(user as any).status==='active'&&!!(user as any).emailVerifiedAt;
 // next116: an UNVERIFIED given email (WhatsApp signup) is not an
 // identity: trial claim keys on the verified phone instead (else it
 // burns/blocks the real mailbox owner's trial), reserved-slug
 // exception and store contact email likewise verified-only (seeded
 // reserved .invalid embedded the full phone in public JSON-LD).
 const verifiedEmail=(user as any).emailVerifiedAt?user.email:undefined;
 const eHash=emailGuardHash(verifiedEmail||((user as any).phone?phoneOnlyEmail((user as any).phone):user.email)),iHash=ipGuardHash(req);
 let trialStart=new Date(),trialResumed=false;
 if(!isOwner){
  // Guard tables may not exist yet if the deploy's db push was skipped/
  // failed (non-fatal in build): create them before checking/claiming,
  // otherwise the claim insert 500s and onboarding shows a generic error.
  try{await ensureGuardTables()}catch(e){
   console.error('[create-store] guard tables unavailable:',e instanceof Error?e.message:e);
   return NextResponse.json({error:'Store creation is temporarily unavailable. Please try again in a minute, or contact support.',code:'GUARD_TABLES'},{status:503});
  }
  const ownStore=await prisma.store.findFirst({where:{ownerId:user.id},select:{id:true}});
  // No .catch(()=>null): a failed claim read read as "no claim" and
  // minted a FRESH free month (trialStart=now) for a resumed trial.
  const emailClaim=await (prisma as any).trialClaim.findUnique({where:{emailHash:eHash}});
  if(ownStore){
   // Backfill legacy claims (created before storeId existed) so a
   // canonical-email alias account is blocked below from now on.
   if(emailClaim&&!emailClaim.storeId)
    await (prisma as any).trialClaim.updateMany({where:{emailHash:eHash,storeId:null},data:{storeId:ownStore.id}}).catch(()=>{});
   return NextResponse.json({error:TRIAL_MSG,contactSupport:true},{status:403});
  }
  // Same canonical Gmail (dots/+tag alias account) with a still-live store
  // is NOT a trial resume — resume is only after that store is deleted.
  if(emailClaim?.storeId&&await prisma.store.findUnique({where:{id:emailClaim.storeId},select:{id:true}}))
   return NextResponse.json({error:TRIAL_MSG,contactSupport:true},{status:403});
  const ipClaim=iHash?await (prisma as any).trialClaim.findUnique({where:{ipHash:iHash}}):null;
  // A DIFFERENT email on a connection that already claimed its free month
  // is still blocked; the same email resumes its own original trial.
  if(ipClaim&&ipClaim.emailHash!==eHash)
   return NextResponse.json({error:TRIAL_MSG,contactSupport:true},{status:403});
  if(emailClaim){
   trialStart=new Date(emailClaim.trialStartedAt||emailClaim.createdAt);
   trialResumed=true;
  }else{
   // Legacy accounts that created a store before claims existed (store/
   // account since deleted): resume from that first store's creation.
   const prior=verifiedEmail?await (prisma as any).activityLog.findFirst({where:{actor:verifiedEmail,action:'store.create'},orderBy:{createdAt:'asc'},select:{createdAt:true}}):null;
   if(prior){trialStart=new Date(prior.createdAt);trialResumed=true}
  }
 }
 // Live DB can lag schema (non-fatal db-push): heal missing columns first.
 try{await ensureStoreCreateSchema()}catch(e){console.error('[create-store] schema ensure failed:',e instanceof Error?e.message:e)}
 const category=isValidCategory(d.category)?d.category:'General';
 const cat=categoryByKey(category);
 const currency=CURRENCIES.includes(d.currency)?currencyCodeOf(d.currency):'PKR';
 // Store country persists as businessCountry (ISO, provider eligibility +
 // default market) and legacy country name (settings form). Explicit but
 // unknown country fails closed; absent (old clients) keeps PK default.
 const businessCountry=d.country?canonicalCountryCode(d.country):'PK';
 if(!businessCountry)return NextResponse.json({error:'Pick your store country.'},{status:400});
 const theme=themeForStore(d.themeKey||cat.suggestedTheme,d.name,d.description,currency);
 const settings={...defaultSettings,email:(user as any).emailVerifiedAt?user.email:'',phone:d.phone,currency,businessCountry,country:countryByCode(businessCountry)?.name||'Pakistan'};
 const base=onboardingSlug(d.name,d.slug);
 // Explicit slug, explicit answer: a typed address that onboardingSlug
 // would rewrite (reserved/impersonating/too short/long/numbers-only)
 // is refused with the suggestion, never silently replaced. A slug
 // derived from the store NAME (field left blank) keeps auto-deriving.
 const requestedSlug=d.slug?.trim()?slugify(d.slug):'';
 // Punctuation/space/underscore typed explicitly (my.store, my_store,
 // "my store!") slugifies to a DIFFERENT address than typed — refuse
 // 400 with the checked suggestion, never silently rewrite (batch59).
 const typedSlug=d.slug?.trim()||''; // case-exact consent: 'My-Store' is a rewrite to 'my-store', refused with suggestion like punctuation
 if(requestedSlug&&typedSlug!==requestedSlug){
  const suggestionFree=validateSlug(requestedSlug).ok&&await (async()=>{
   try{return !(await prisma.store.findUnique({where:{slug:requestedSlug},select:{id:true}}))
     &&!(await slugReservedByOther(requestedSlug,undefined,verifiedEmail))}catch{return false}})();
  return NextResponse.json({error:'Store address can only use letters, numbers and hyphens (no spaces, dots or underscores).',
   slug:typedSlug,reserved:false,
   ...(suggestionFree?{suggestion:requestedSlug}:{}),code:'SLUG_NOT_ALLOWED'},{status:400});}
 if(requestedSlug&&requestedSlug!==base){
  // Suggestion must itself be valid + free (check-slug already checks
  // its suggestion; this create path returned the rewrite unchecked, so
  // e.g. a punctuation/short slug promised a taken/reserved address).
  // A lookup failure omits the suggestion rather than promising blind.
  const suggestionFree=validateSlug(base).ok&&await (async()=>{
   try{return !(await prisma.store.findUnique({where:{slug:base},select:{id:true}}))
     &&!(await slugReservedByOther(base,undefined,verifiedEmail))}catch{return false}})();
  return NextResponse.json({error:RESERVED_SLUGS.has(requestedSlug)||isImpersonatingSlug(requestedSlug)
    ?`"${requestedSlug}" is reserved by Storvia. Pick another address.`
    :requestedSlug.length>40?'Store address must be at most 40 characters.'
    :/^\d+$/.test(requestedSlug)?'Store address cannot be only numbers.'
    :'Store address must be at least 3 characters (letters, numbers, hyphens).',
   slug:requestedSlug,reserved:RESERVED_SLUGS.has(requestedSlug)||isImpersonatingSlug(requestedSlug),
   ...(suggestionFree?{suggestion:base}:{}),code:'SLUG_NOT_ALLOWED'},{status:409});}
 const suffixed=(n:number)=>`${base.slice(0,40-String(n).length-1).replace(/-+$/,'')}-${n}`;

 // Create store + all starter content in ONE transaction: a failure can
 // never leave a half-seeded store behind. Slug races retry with -2, -3, …
 let slug=base;let i=2;let store:any=null;
 for(let attempt=0;attempt<10&&!store;attempt++){
  // Defense in depth: the final candidate (derived/suffixed) must pass
  // the same reserved/invalid rules as rename — never insert a slug
  // validateSlug would refuse.
  if(!validateSlug(slug).ok)
   return NextResponse.json({error:'That store address is not allowed. Pick another address.',slug,code:'SLUG_NOT_ALLOWED'},{status:409});
  // Reserved old slugs (renamed away <30d ago) are skipped like taken
  // ones: a new store must not inherit another store's old address.
  try{while(await prisma.store.findUnique({where:{slug},select:{id:true}})
    ||await slugReservedByOther(slug,undefined,verifiedEmail)){
    // Explicit address taken/reserved by ANOTHER store (batch63):
    // suffixing silently gave the seller a different address than the
    // one they typed and check-slug had promised. 409 + checked
    // suggestion; only a name-derived slug may auto-suffix.
    if(requestedSlug){
     const cand=suffixed(2);
     const candFree=validateSlug(cand).ok&&!(await prisma.store.findUnique({where:{slug:cand},select:{id:true}}))
       &&!(await slugReservedByOther(cand,undefined,verifiedEmail));
     return NextResponse.json({error:`"${requestedSlug}" is already taken or reserved. Pick another address.`,
      slug:requestedSlug,reserved:true,...(candFree?{suggestion:cand}:{}),code:'SLUG_TAKEN'},{status:409});}
    slug=suffixed(i++)}} 
  catch(e){console.error('[create-store] slug check failed:',e instanceof Error?e.message:e);
   return NextResponse.json({error:'Your store could not be created — nothing was saved. Please try again in a minute. If it keeps failing, contact support.',code:'DB_UNAVAILABLE'},{status:503})}
  try{
   store=await prisma.$transaction(async tx=>{
    if(!isOwner){
     // Serialise creates per canonical email and re-check inside the tx:
     // parallel requests (incl. alias accounts, and trial-resume creates
     // where no new claim row is inserted) cannot mint two stores.
     await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'store-create:'+eHash},0))`;
     const oneStore=()=>Object.assign(new Error('One store per account.'),{code:'ONE_STORE'});
     if(await tx.store.count({where:{ownerId:user.id}})>0)throw oneStore();
     const claim=await (tx as any).trialClaim.findUnique({where:{emailHash:eHash}});
     if(claim?.storeId&&await tx.store.findUnique({where:{id:claim.storeId},select:{id:true}}))throw oneStore();
     // IP leg re-checked in-tx too: the pre-check above is outside any
     // lock, so a different email claiming this connection in the gap
     // (or a resumed claim that never binds an IP) walked past it.
     if(iHash){const ipRow=await (tx as any).trialClaim.findUnique({where:{ipHash:iHash}});
      if(ipRow&&ipRow.emailHash!==eHash)throw oneStore();}
     // Trial start comes from the CLAIM row in-tx, never the pre-check
     // snapshot: a stale/failed pre-read must not reset the free month.
     if(claim){trialStart=new Date(claim.trialStartedAt||claim.createdAt);trialResumed=true;}
     if(!claim)await (tx as any).trialClaim.create({data:{emailHash:eHash,ipHash:iHash,trialStartedAt:trialStart}});
     // First claim had no IP (header absent): bind this connection now so
     // the one-IP rule applies from the resumed store onward.
     else if(!claim.ipHash&&iHash)await (tx as any).trialClaim.updateMany({where:{emailHash:eHash,ipHash:null},data:{ipHash:iHash}});
    }
    // Slug-claim lock shared with rename + delete-marker: the reserved/
    // taken check above ran outside any lock, so a rename freeing (and
    // reserving) or a delete reserving this slug concurrently could be
    // squatted in the gap. Re-check under the lock, inside the tx.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'storvia:slug-claim'}))`;
    if(await tx.store.findUnique({where:{slug},select:{id:true}})
      ||await slugReservedByOther(slug,undefined,verifiedEmail,tx))
     throw Object.assign(new Error('Slug taken.'),{code:'SLUG_TAKEN'});
    const win=trialWindow(trialStart);
    const s=await tx.store.create({data:{ownerId:user.id,name:d.name,slug,category,description:d.description,plan:'trial',
      planStatus:isOwner?'trialing':win.status,trialStartedAt:trialStart,
      pausedAt:!isOwner&&win.status==='paused'?win.graceEndsAt:null,
      theme:JSON.stringify(theme),sections:JSON.stringify(defaultSections),settings:JSON.stringify(settings),
      apps:JSON.stringify(['abandoned'])} as any}); // recovery on by default; seller can switch off in Apps
    if(!isOwner)await (tx as any).trialClaim.update({where:{emailHash:eHash},data:{storeId:s.id}});
    const col=await tx.collection.create({data:{storeId:s.id,title:cat.collection,slug:slugify(cat.collection),
      description:`${cat.label} picks from ${d.name}`,image:cat.products[0]?.image||''}});
    if(d.seedProducts){
     for(const prod of demoProductsForTheme((theme as any).preset)){
      const created=await tx.product.create({data:{storeId:s.id,collectionId:col.id,slug:slugify(prod.title),
        sku:slugify(prod.title).toUpperCase(),...prod}});
      await tx.variant.create({data:{productId:created.id,title:'Default',price:prod.price,stock:prod.stock,sku:created.sku}});
     }
    }
    await tx.page.createMany({data:[
     {storeId:s.id,title:'About',slug:'about',body:d.description||`Welcome to ${d.name}. We sell quality products with honest prices.`},
     {storeId:s.id,title:'Shipping',slug:'shipping',body:'Delivery in 2-4 working days. Cash on delivery available.'},
     {storeId:s.id,title:'Returns',slug:'returns',body:'Easy returns within 7 days of delivery.'},
    ]});
    await tx.blogPost.create({data:{storeId:s.id,title:'Welcome to our store',slug:'welcome',excerpt:'Our story begins.',
      body:'Thank you for visiting. New products arrive every week.',image:cat.products[0]?.image||''}});
    // Seeded INACTIVE with an unguessable suffix: a predictable live 10%
    // code on every new store is free money for anyone who guesses it,
    // even after the seller enables it. Seller sees/renames it in
    // Dashboard → Discounts and enables it knowingly.
    const welcomeSuffix=globalThis.crypto.randomUUID().replace(/-/g,'').slice(0,8).toUpperCase();
    await tx.discount.create({data:{storeId:s.id,code:`WELCOME10-${welcomeSuffix}`,type:'percent',value:10,active:false,perCustomerLimit:1}});
    return s;
   },{maxWait:15000,timeout:60000});
  }catch(e:any){
   if(e?.code==='SLUG_TAKEN'){
    if(requestedSlug)return NextResponse.json({error:`"${requestedSlug}" is already taken or reserved. Pick another address.`,slug:requestedSlug,reserved:true,code:'SLUG_TAKEN'},{status:409});
    slug=suffixed(i++);continue}
   if(e?.code==='ONE_STORE')return NextResponse.json({error:TRIAL_MSG,contactSupport:true},{status:403});
   if(e?.code==='P2002'&&String(e?.meta?.target||'').match(/emailHash|ipHash/))return NextResponse.json({error:TRIAL_MSG,contactSupport:true},{status:403});
   if(String(e?.message||e).includes('Unique')||e?.code==='P2002'){
    // P2002 metadata (batch65): target may be ['slug'], 'Store_slug_key'
    // or absent with fields only in the message. Suffix-retry ONLY on
    // a proven slug conflict; any other unique violation (collection/
    // product/discount seed, claim) suffixing the store slug masked
    // the real failure and could hand an explicit-slug seller a
    // different address than typed. Unknown = fail closed 503.
    const target=[].concat(e?.meta?.target||[]).join(',');
    const slugConflict=/(^|[,(_])slug([,)_]|$)|_slug_key/i.test(target)
     ||/fields?:\s*\(?`?slug`?\)?/i.test(String(e?.message||''));
    if(slugConflict){
     if(requestedSlug)
      return NextResponse.json({error:`"${requestedSlug}" is already taken or reserved. Pick another address.`,slug:requestedSlug,reserved:true,code:'SLUG_TAKEN'},{status:409});
     slug=suffixed(i++);continue}
    console.error('[create-store] non-slug unique conflict:',target||e?.code||'');
    return NextResponse.json({error:'Your store could not be created — nothing was saved. Please try again in a minute. If it keeps failing, contact support.',code:'CREATE_FAILED'},{status:503});}
   // Never bubble a bare 500 (onboarding could only show a generic
   // "Could not create store"): log the real cause server-side and tell
   // the seller plainly that nothing was created and what to do next.
   console.error('[create-store] transaction failed:',e?.code||'',e instanceof Error?e.message:e);
   return NextResponse.json({error:'Your store could not be created — nothing was saved. Please try again in a minute. If it keeps failing, contact support.',code:e?.code||'CREATE_FAILED'},{status:503});
  }
 }
 if(!store)return NextResponse.json({error:'Could not create store. Try another name.'},{status:400});
 // Save the signup logo durably (Blob/Postgres, same as product uploads)
 // and set it as the storefront header logo (theme.header.logoImage, the
 // field store-chrome renders and the header editor can later change).
 // A storage failure never un-creates the store: report it as a warning.
 let logoUrl='';let logoWarning='';
 if(logo){
  try{
   const stored=await storeVerifiedImage(store.id,logo.bytes,logo.sniffed,logo.width,logo.height,logo.stripped);
   logoUrl=stored.url;
   // CAS-merge the logo into the FRESH theme: writing the create-time
   // snapshot back wiped any theme edit the owner saved meanwhile.
   const cas=await updateStoreThemeCas(store.id,({theme:fresh})=>({value:true,
    theme:{...fresh,header:{...((fresh as any).header||{}),logoImage:logoUrl,logoText:'',logoWidth:140}}}));
   if(!cas.ok)throw new Error(cas.error);
  }catch(e){
   logoWarning='Your store is live, but the logo could not be saved. Add it again in Dashboard → Theme → Header.';
   console.error('[create-store] logo save failed:',e instanceof Error?e.message:e);
  }
 }
 const win=trialWindow(trialStart);
 await logActivity(user.email,'store.create',`${store.slug} (${category}, theme=${theme.preset}, plan=${store.plan}${trialResumed?', trial resumed, ends '+win.endsAt.toISOString():''}${logoUrl?', logo set':''})`).catch(()=>{});
 return NextResponse.json({ok:true,store:storeDto(store,'owner'),
  // Honest adjustment: taken/reserved typed slug got the shown
  // suggestion (wizard review already displays it); flag any drift.
  slugAdjusted:!!requestedSlug&&store.slug!==requestedSlug,
  ...(requestedSlug?{requestedSlug}:{}),
  trial:{resumed:trialResumed,startedAt:trialStart.toISOString(),endsAt:win.endsAt.toISOString(),daysLeft:win.daysLeft,status:isOwner?'trialing':win.status},
  ...(logoUrl?{logoUrl}:{}),...(logoWarning?{logoWarning}:{})});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
