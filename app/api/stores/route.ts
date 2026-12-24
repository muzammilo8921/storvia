import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {getUser,rateLimit,logActivity} from '@/lib/auth';
import {slugify,defaultSections,defaultSettings} from '@/lib/utils';
import {categoryByKey,isValidCategory,onboardingSlug,themeForStore,CURRENCIES} from '@/lib/onboarding';
import {demoProductsForTheme} from '@/lib/theme-demo-products';
import {storeDto} from '@/lib/tenant';
import {emailGuardHash,ipGuardHash,TRIAL_MSG} from '@/lib/abuse-guard';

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
 const p=S.safeParse(await req.json().catch(()=>null));
 if(!p.success)return NextResponse.json({error:'Enter a store name (2-80 characters).'},{status:400});
 if(!rateLimit('create-store:'+user.id,10,3600_000))return NextResponse.json({error:'Too many stores created. Try later.'},{status:429});
 const d=p.data;
 // One store + one free month per Gmail and per IP (owner exempt).
 const isOwner=(user as any).role==='OWNER';
 const eHash=emailGuardHash(user.email),iHash=ipGuardHash(req);
 if(!isOwner){
  if(await prisma.store.count({where:{ownerId:user.id}})>0)
   return NextResponse.json({error:TRIAL_MSG,contactSupport:true},{status:403});
  const claim=await (prisma as any).trialClaim.findFirst({where:{OR:[{emailHash:eHash},...(iHash?[{ipHash:iHash}]:[])]},select:{id:true}}).catch(()=>null);
  if(claim)return NextResponse.json({error:TRIAL_MSG,contactSupport:true},{status:403});
  // Legacy accounts that already created a store before claims existed
  // (store since deleted) don't get a second free month.
  const prior=await (prisma as any).activityLog.findFirst({where:{actor:user.email,action:'store.create'},select:{id:true}}).catch(()=>null);
  if(prior)return NextResponse.json({error:TRIAL_MSG,contactSupport:true},{status:403});
 }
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
  while(await prisma.store.findUnique({where:{slug},select:{id:true}}))slug=`${base}-${i++}`;
  try{
   store=await prisma.$transaction(async tx=>{
    if(!isOwner)await (tx as any).trialClaim.create({data:{emailHash:eHash,ipHash:iHash}});
    const s=await tx.store.create({data:{ownerId:user.id,name:d.name,slug,category,description:d.description,plan:'trial',
      planStatus:'trialing',trialStartedAt:new Date(),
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
   });
  }catch(e:any){
   if(e?.code==='P2002'&&String(e?.meta?.target||'').match(/emailHash|ipHash/))return NextResponse.json({error:TRIAL_MSG,contactSupport:true},{status:403});
   if(!String(e?.message||e).includes('Unique'))throw e;
   slug=`${base}-${i++}`;
  }
 }
 if(!store)return NextResponse.json({error:'Could not create store. Try another name.'},{status:400});
 await logActivity(user.email,'store.create',`${store.slug} (${category}, theme=${theme.preset}, plan=${store.plan})`).catch(()=>{});
 return NextResponse.json({ok:true,store:storeDto(store,'owner')});
}
