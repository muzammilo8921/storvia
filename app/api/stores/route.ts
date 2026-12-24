import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {getUser,rateLimit,logActivity} from '@/lib/auth';
import {slugify,defaultSections,defaultSettings} from '@/lib/utils';
import {categoryByKey,isValidCategory,onboardingSlug,themeForStore,CURRENCIES} from '@/lib/onboarding';
import {demoProductsForTheme} from '@/lib/theme-demo-products';
import {storeDto} from '@/lib/tenant';
import {emailGuardHash,ipGuardHash,TRIAL_MSG,ensureGuardTables,trialWindow} from '@/lib/abuse-guard';
import {verifyImage} from '@/lib/image-verify';
import {storeVerifiedImage} from '@/lib/uploads';
import {MAX_PRODUCT_IMAGE_BYTES} from '@/lib/product-images';
import {ensureStoreCreateSchema} from '@/lib/store-create-schema';

export const runtime='nodejs';

const S=z.object({
 name:z.string().trim().min(2).max(80),
 slug:z.string().max(60).optional(),
 category:z.string().max(60).default('General'),
 themeKey:z.string().max(40).optional(),
 description:z.string().trim().max(300).optional().default(''),
 phone:z.string().trim().max(30).optional().default(''),
 currency:z.string().max(8).optional().default('Rs'),
 seedProducts:z.boolean().optional().default(false), // demo products only on explicit signup choice
});

export async function GET(){
 const user=await getUser();if(!user)return NextResponse.json({error:'Login required'},{status:401});
 const stores=await prisma.store.findMany({where:{OR:[{ownerId:user.id},{staff:{some:{email:user.email,status:{in:['invited','active']}}}}]},include:{staff:{where:{email:user.email},select:{role:true}}},orderBy:{createdAt:'desc'}});
 // Allowlisted DTO only: settings/theme/sections blobs carry bankDetails,
 // domainToken and payment/pixel config — never send them from a list API.
 return NextResponse.json({stores:stores.map(s=>storeDto(s,s.ownerId===user.id?'owner':(s.staff[0]?.role||'staff')))});
}

export async function POST(req:Request){
 const user=await getUser();if(!user)return NextResponse.json({error:'Login required'},{status:401});
 // JSON (no logo) or multipart {data: JSON string, logo: File} from the
 // signup/create-store wizard's store-logo picker.
 let raw:any=null;let logoFile:File|null=null;
 if((req.headers.get('content-type')||'').includes('multipart/form-data')){
  const fd=await req.formData().catch(()=>null);
  try{raw=JSON.parse(String(fd?.get('data')||'null'))}catch{raw=null}
  const f=fd?.get('logo');if(f instanceof File&&f.size>0)logoFile=f;
 }else raw=await req.json().catch(()=>null);
 const p=S.safeParse(raw);
 if(!p.success)return NextResponse.json({error:'Enter a store name (2-80 characters).'},{status:400});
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
 if(!rateLimit('create-store:'+user.id,10,3600_000))return NextResponse.json({error:'Too many stores created. Try later.'},{status:429});
 const d=p.data;
 // One store + one free month per Gmail and per IP (owner exempt).
 // Trial resume (Muzammil, Dec 24): deleting the account/store and
 // recreating with the SAME email is allowed any number of times, but the
 // free month never resets — it continues from the original start, and
 // days spent deleted still count toward the original end date.
 const isOwner=(user as any).role==='OWNER';
 const eHash=emailGuardHash(user.email),iHash=ipGuardHash(req);
 let trialStart=new Date(),trialResumed=false,claimExists=false;
 if(!isOwner){
  // Guard tables may not exist yet if the deploy's db push was skipped/
  // failed (non-fatal in build): create them before checking/claiming,
  // otherwise the claim insert 500s and onboarding shows a generic error.
  try{await ensureGuardTables()}catch(e){
   console.error('[create-store] guard tables unavailable:',e instanceof Error?e.message:e);
   return NextResponse.json({error:'Store creation is temporarily unavailable. Please try again in a minute, or contact support.',code:'GUARD_TABLES'},{status:503});
  }
  if(await prisma.store.count({where:{ownerId:user.id}})>0)
   return NextResponse.json({error:TRIAL_MSG,contactSupport:true},{status:403});
  const emailClaim=await (prisma as any).trialClaim.findUnique({where:{emailHash:eHash}}).catch(()=>null);
  const ipClaim=iHash?await (prisma as any).trialClaim.findUnique({where:{ipHash:iHash}}).catch(()=>null):null;
  // A DIFFERENT email on a connection that already claimed its free month
  // is still blocked; the same email resumes its own original trial.
  if(ipClaim&&ipClaim.emailHash!==eHash)
   return NextResponse.json({error:TRIAL_MSG,contactSupport:true},{status:403});
  if(emailClaim){
   trialStart=new Date(emailClaim.trialStartedAt||emailClaim.createdAt);
   trialResumed=true;claimExists=true;
  }else{
   // Legacy accounts that created a store before claims existed (store/
   // account since deleted): resume from that first store's creation.
   const prior=await (prisma as any).activityLog.findFirst({where:{actor:user.email,action:'store.create'},orderBy:{createdAt:'asc'},select:{createdAt:true}}).catch(()=>null);
   if(prior){trialStart=new Date(prior.createdAt);trialResumed=true}
  }
 }
 // Live DB can lag schema (non-fatal db-push): heal missing columns first.
 try{await ensureStoreCreateSchema()}catch(e){console.error('[create-store] schema ensure failed:',e instanceof Error?e.message:e)}
 const category=isValidCategory(d.category)?d.category:'General';
 const cat=categoryByKey(category);
 const currency=CURRENCIES.includes(d.currency)?d.currency:'Rs';
 const theme=themeForStore(d.themeKey||cat.suggestedTheme,d.name,d.description,currency);
 const settings={...defaultSettings,email:user.email,phone:d.phone,currency};
 const base=onboardingSlug(d.name,d.slug);

 // Create store + all starter content in ONE transaction: a failure can
 // never leave a half-seeded store behind. Slug races retry with -2, -3, …
 let slug=base;let i=2;let store:any=null;
 for(let attempt=0;attempt<10&&!store;attempt++){
  try{while(await prisma.store.findUnique({where:{slug},select:{id:true}}))slug=`${base}-${i++}`}
  catch(e){console.error('[create-store] slug check failed:',e instanceof Error?e.message:e);
   return NextResponse.json({error:'Your store could not be created — nothing was saved. Please try again in a minute. If it keeps failing, contact support.',code:'DB_UNAVAILABLE'},{status:503})}
  try{
   store=await prisma.$transaction(async tx=>{
    if(!isOwner&&!claimExists)await (tx as any).trialClaim.create({data:{emailHash:eHash,ipHash:iHash,trialStartedAt:trialStart}});
    const win=trialWindow(trialStart);
    const s=await tx.store.create({data:{ownerId:user.id,name:d.name,slug,category,description:d.description,plan:'trial',
      planStatus:isOwner?'trialing':win.status,trialStartedAt:trialStart,
      pausedAt:!isOwner&&win.status==='paused'?win.graceEndsAt:null,
      theme:JSON.stringify(theme),sections:JSON.stringify(defaultSections),settings:JSON.stringify(settings),
      apps:JSON.stringify(['abandoned'])} as any}); // recovery on by default; seller can switch off in Apps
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
    await tx.discount.create({data:{storeId:s.id,code:'WELCOME10',type:'percent',value:10}});
    return s;
   },{maxWait:15000,timeout:60000});
  }catch(e:any){
   if(e?.code==='P2002'&&String(e?.meta?.target||'').match(/emailHash|ipHash/))return NextResponse.json({error:TRIAL_MSG,contactSupport:true},{status:403});
   if(String(e?.message||e).includes('Unique')||e?.code==='P2002'){slug=`${base}-${i++}`;continue}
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
   const nextTheme={...theme,header:{...((theme as any).header||{}),logoImage:logoUrl,logoText:'',logoWidth:140}};
   await prisma.store.update({where:{id:store.id},data:{theme:JSON.stringify(nextTheme)}});
  }catch(e){
   logoWarning='Your store is live, but the logo could not be saved. Add it again in Dashboard → Theme → Header.';
   console.error('[create-store] logo save failed:',e instanceof Error?e.message:e);
  }
 }
 const win=trialWindow(trialStart);
 await logActivity(user.email,'store.create',`${store.slug} (${category}, theme=${theme.preset}, plan=${store.plan}${trialResumed?', trial resumed, ends '+win.endsAt.toISOString():''}${logoUrl?', logo set':''})`).catch(()=>{});
 return NextResponse.json({ok:true,store:storeDto(store,'owner'),
  trial:{resumed:trialResumed,startedAt:trialStart.toISOString(),endsAt:win.endsAt.toISOString(),daysLeft:win.daysLeft,status:isOwner?'trialing':win.status},
  ...(logoUrl?{logoUrl}:{}),...(logoWarning?{logoWarning}:{})});
}
