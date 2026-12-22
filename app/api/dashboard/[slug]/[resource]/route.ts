
import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';
import {seedThemeDemoProducts} from '@/lib/seed-theme-demo';import {requireStore} from '@/lib/auth';import {slugify,escapeHtml} from '@/lib/utils';import {sendMail} from '@/lib/mailer';import {APP_KEYS,installedApps} from '@/lib/apps';import {isAppEnabled} from '@/lib/owner-apps';import {sanitizeHtml,scopeCss,validPixelId,csvCell} from '@/lib/sanitize';import {checkProductLimit,planUsage} from '@/lib/plan-limits';import {parseVariants,variantPriceRange,totalVariantStock} from '@/lib/variants';import {isValidProductImageUrl} from '@/lib/product-images';import {isHexColor,isSafeFont,sanitizeColorsFonts} from '@/lib/theme-editor';import {normalizeGiftCode,generateGiftCode} from '@/lib/gift-cards';
import {normalizeCode} from '@/lib/discounts';
import {csvDownloadResponse} from '@/lib/csv-export';
const str=z.string().max(5000).optional().default('');
const img=z.string().max(2000).optional().default('').refine(isValidProductImageUrl,{message:'Image must be an uploaded file, an http(s) image URL, or a path starting with /.'});
const schemas:any={
 products:z.object({title:z.string().min(1),description:str,price:z.coerce.number().min(0),compareAt:z.coerce.number().optional().nullable(),image:img,stock:z.coerce.number().int().min(0).default(0),sku:str,status:z.enum(['active','draft']).default('active'),featured:z.boolean().default(false),collectionId:z.string().optional().nullable(),variants:z.string().optional().default('')}),
 collections:z.object({title:z.string().min(1),description:str,image:img}),
 customers:z.object({name:z.string().min(1),email:z.string().email(),phone:str,address:str,city:str}),
 discounts:z.object({code:z.string().min(2).max(50),type:z.enum(['percent','fixed']).default('percent'),value:z.coerce.number().positive('Value must be more than 0.'),minOrder:z.coerce.number().min(0).default(0),usageLimit:z.preprocess(v=>v===''||v==null?null:v,z.coerce.number().int().min(1).nullable().optional()),expiresAt:z.preprocess(v=>v===''||v==null?null:v,z.coerce.date().nullable().optional()),active:z.boolean().default(true)}).refine(d=>d.type!=='percent'||d.value<=100,{message:'Percent discount cannot exceed 100.'}),
 giftcards:z.object({code:z.string().min(3).optional(),balance:z.coerce.number().min(1),expiresAt:z.preprocess(v=>v===''||v==null?null:v,z.coerce.date().nullable().optional()),active:z.boolean().default(true)}),
 pages:z.object({title:z.string().min(1),body:str,published:z.boolean().default(true)}),
 posts:z.object({title:z.string().min(1).max(200),excerpt:z.string().max(1000).optional().default(''),body:z.string().max(50000).optional().default(''),image:img,published:z.boolean().default(true)}),
 staff:z.object({email:z.string().email(),role:z.enum(['admin','staff']).default('staff')}),
 subscribers:z.object({email:z.string().email()}),
 campaign:z.object({subject:z.string().min(1).max(200),body:z.string().min(1).max(10000)}),
 theme:z.object({theme:z.object({primary:z.string().refine(isHexColor,'Primary must be a hex color'),accent:z.string().refine(isHexColor,'Accent must be a hex color'),background:z.string().refine(isHexColor,'Background must be a hex color'),text:z.string().refine(isHexColor,'Text must be a hex color'),buttonText:z.string().refine(isHexColor).optional(),surface:z.string().refine(isHexColor).optional(),muted:z.string().refine(isHexColor).optional(),font:z.string().max(120).refine(isSafeFont,'Invalid font'),headingFont:z.string().max(120).refine(isSafeFont).optional(),bodySize:z.coerce.number().min(12).max(20).optional(),headingSize:z.coerce.number().min(20).max(64).optional(),headingWeight:z.coerce.number().optional(),announcement:z.string().max(600),heroTitle:z.string().max(200),heroText:z.string().max(1000),heroImage:z.string().max(2000),currency:z.string().max(10),preset:z.string().max(40).optional(),headerStyle:z.enum(['classic','dark','centered','minimal']).optional(),cardStyle:z.enum(['soft','sharp','round','flat']).optional(),radius:z.coerce.number().min(0).max(40).optional(),announcementOn:z.boolean().optional(),announcementLink:z.string().max(500).optional(),announcementBg:z.string().max(50).optional(),announcementFg:z.string().max(50).optional(),published:z.boolean().optional(),publishedAt:z.string().max(40).optional(),themeName:z.string().max(80).optional()}).partial(),
  sections:z.array(z.object({id:z.string().max(50),type:z.enum(['hero','featured','collections','products','newsletter','text','custom','banner','richtext','multicolumn','slideshow','testimonials','faq','countdown','featured-collection','logo-list']),title:z.string().max(200),text:z.string().max(5000).optional().default(''),enabled:z.boolean(),html:z.string().max(20000).optional().default(''),css:z.string().max(10000).optional().default(''),image:z.string().max(2000).optional().default(''),collectionSlug:z.string().max(100).optional().default(''),settings:z.record(z.string().max(2000)).optional().default({})})).max(40)}),
 settings:z.object({name:z.string().min(2).max(80).optional(),description:str,settings:z.object({email:z.string().max(200).optional().default(''),phone:z.string().max(50).optional().default(''),address:z.string().max(500).optional().default(''),shippingFee:z.coerce.number().min(0).max(1000000).optional().default(250),freeShippingOver:z.coerce.number().min(0).max(100000000).optional().default(5000),taxPercent:z.coerce.number().min(0).max(100).optional().default(0),codEnabled:z.boolean().optional().default(true),currency:z.string().max(10).optional().default('Rs'),metaPixelId:z.string().max(40).optional().default(''),tiktokPixelId:z.string().max(40).optional().default(''),gaId:z.string().max(40).optional().default(''),gtmId:z.string().max(40).optional().default('')})}),
 apps:z.object({key:z.string().max(40),install:z.boolean()}),
 abandonedSend:z.object({id:z.string().max(100)}),
};
export async function GET(req:Request,{params}:{params:Promise<{slug:string,resource:string}>}){
 const {slug,resource}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 const sid=ctx.store.id;let data:any=[];
 if(resource==='products')data=await prisma.product.findMany({where:{storeId:sid},include:{variants:true,collection:true},orderBy:{createdAt:'desc'}});
 else if(resource==='collections')data=await prisma.collection.findMany({where:{storeId:sid},include:{_count:{select:{products:true}}}});
 else if(resource==='orders')data=await prisma.order.findMany({where:{storeId:sid},include:{items:true},orderBy:{createdAt:'desc'}});
 else if(resource==='customers')data=await prisma.customer.findMany({where:{storeId:sid},include:{_count:{select:{orders:true}}}});
 else if(resource==='discounts')data=await prisma.discount.findMany({where:{storeId:sid}});
 else if(resource==='giftcards')data=await prisma.giftCard.findMany({where:{storeId:sid}});
 else if(resource==='subscribers')data=await prisma.subscriber.findMany({where:{storeId:sid},orderBy:{createdAt:'desc'}});
 else if(resource==='pages')data=await prisma.page.findMany({where:{storeId:sid}});
 else if(resource==='posts')data=await prisma.blogPost.findMany({where:{storeId:sid},orderBy:{createdAt:'desc'}});
 else if(resource==='reviews')data=await prisma.review.findMany({where:{storeId:sid},include:{product:true},orderBy:{createdAt:'desc'}});
 else if(resource==='staff')data=await prisma.staff.findMany({where:{storeId:sid}});
 else if(resource==='abandoned')data=await prisma.abandonedCart.findMany({where:{storeId:sid},orderBy:{createdAt:'desc'}});
 else if(resource==='apps')data=installedApps(ctx.store as any);
 else if(resource==='plan-usage')data=await planUsage(ctx.store as any,ctx.user as any);
 else if(resource==='export-products'||resource==='export-orders'){
   const esc=csvCell; // formula-injection safe
   let csv='';
   if(resource==='export-products'){const rows=await prisma.product.findMany({where:{storeId:sid}});
     csv=['title,price,compareAt,stock,sku,status,featured',...rows.map(r=>[r.title,r.price,r.compareAt??'',r.stock,r.sku,r.status,r.featured].map(esc).join(','))].join('\n');}
   else{const rows=await prisma.order.findMany({where:{storeId:sid},orderBy:{createdAt:'desc'}});
     csv=['number,name,email,phone,city,status,total,createdAt',...rows.map(r=>[r.number,r.name,r.email,r.phone,r.city,r.status,r.total,r.createdAt.toISOString()].map(esc).join(','))].join('\n');}
   return csvDownloadResponse(csv, `${slug}-${resource}.csv`);
 }
 else return NextResponse.json({error:'Unknown resource'},{status:404});
 return NextResponse.json({data});
}
export async function POST(req:Request,{params}:{params:Promise<{slug:string,resource:string}>}){
 const {slug,resource}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 // Plain 'staff' must not manage staff, store settings/theme, gift-card money, or bulk email.
 if(['staff','settings','theme','campaign','giftcards','apps','abandonedSend'].includes(resource)&&!['owner','admin'].includes(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const schema=schemas[resource];if(!schema)return NextResponse.json({error:'Unknown resource'},{status:404});
 const p=schema.safeParse(await req.json().catch(()=>null));
 if(!p.success)return NextResponse.json({error:p.error.issues[0]?.message||'Invalid input'},{status:400});
 const d:any=p.data;const sid=ctx.store.id;
 try{
  if(resource==='apps'){
    if(!APP_KEYS.includes(d.key))return NextResponse.json({error:'Unknown app.'},{status:400});
    if(d.install&&!(await isAppEnabled(d.key)))return NextResponse.json({error:'This app is disabled by the platform owner.'},{status:403});
    const cur=new Set(installedApps(ctx.store as any));
    if(d.install)cur.add(d.key);else cur.delete(d.key);
    await prisma.store.update({where:{id:sid},data:{apps:JSON.stringify([...cur])} as any});
    return NextResponse.json({ok:true,apps:[...cur]});
  }
  if(resource==='abandonedSend'){
    const {sendRecoveryEmail}=await import('@/lib/abandoned-cart');
    const r=await sendRecoveryEmail(d.id,sid,{force:true});
    if(!r.ok)return NextResponse.json({error:r.error},{status:r.status});
    return NextResponse.json({ok:true,dev:r.dev});
  }
  if(resource==='campaign'){
    const subs=await prisma.subscriber.findMany({where:{storeId:sid,status:'subscribed'}});
    const esc=d.body.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\n/g,'<br>');
    let sent=0;for(const s of subs){await sendMail(s.email,d.subject,`<div style="font-family:sans-serif">${esc}</div>`,d.body);sent++}
    return NextResponse.json({ok:true,sent});
  }
  if(resource==='theme'){
    const sections=(d.sections||[]).map((sec:any)=>({...sec,html:sec.html?sanitizeHtml(sec.html):'',css:sec.css?scopeCss(sec.css,'sv-'+String(sec.id).replace(/[^a-zA-Z0-9_-]/g,'')):''}));
    const prev=(()=>{try{return JSON.parse(ctx.store.theme||'{}')}catch{return{}}})();await prisma.store.update({where:{id:sid},data:{theme:JSON.stringify(sanitizeColorsFonts({...prev,...d.theme})),sections:JSON.stringify(sections)}});const demoAdded=await seedThemeDemoProducts(sid,(d.theme&&d.theme.preset)||prev.preset);return NextResponse.json({ok:true,demoAdded})}
  if(resource==='settings'){
    for(const k of ['metaPixelId','tiktokPixelId','gaId','gtmId']){const v=(d.settings[k]||'').trim();if(v&&!validPixelId(v))return NextResponse.json({error:`Invalid ${k}. Use only letters, numbers, - and _.`},{status:400});d.settings[k]=v}
    await prisma.store.update({where:{id:sid},data:{...(d.name?{name:d.name}:{}),description:d.description||'',settings:JSON.stringify(d.settings)}});return NextResponse.json({ok:true})}
  if(resource==='products'){
    const limit=await checkProductLimit(ctx.store as any,ctx.user as any);
    if(!limit.ok)return NextResponse.json({error:limit.error,code:limit.code,plan:limit.plan,limit:limit.limit,used:limit.used},{status:403});
    const {variants,...rest}=d;if(!rest.collectionId)rest.collectionId=null;if(!rest.compareAt)rest.compareAt=null;
    if(rest.collectionId&&!(await prisma.collection.findFirst({where:{id:rest.collectionId,storeId:sid}})))return NextResponse.json({error:'Collection not found in this store.'},{status:400});
    let s=slugify(d.title);let base=s,i=2;while(await prisma.product.findFirst({where:{storeId:sid,slug:s}}))s=`${base}-${i++}`;
    const parsedVariants=parseVariants(variants,d.price,d.stock);
    const prod=await prisma.product.create({data:{storeId:sid,slug:s,...rest,price:variantPriceRange(parsedVariants,d.price).min,stock:totalVariantStock(parsedVariants)}});
    await prisma.variant.createMany({data:parsedVariants.map(v=>({productId:prod.id,...v}))});
    return NextResponse.json({ok:true,data:prod});
  }
  if(resource==='collections'){let s=slugify(d.title),b=s,i=2;while(await prisma.collection.findFirst({where:{storeId:sid,slug:s}}))s=`${b}-${i++}`;const data=await prisma.collection.create({data:{storeId:sid,slug:s,...d}});return NextResponse.json({ok:true,data})}
  if(resource==='customers'){const data=await prisma.customer.upsert({where:{storeId_email:{storeId:sid,email:d.email.toLowerCase()}},update:{...d,email:d.email.toLowerCase()},create:{storeId:sid,...d,email:d.email.toLowerCase()}});return NextResponse.json({ok:true,data})}
  if(resource==='discounts'){const code=normalizeCode(d.code);if(code.length<2)return NextResponse.json({error:'Code must be at least 2 characters.'},{status:400});const data=await prisma.discount.create({data:{storeId:sid,...d,code}});return NextResponse.json({ok:true,data})}
  if(resource==='giftcards'){const code=normalizeGiftCode(d.code)||generateGiftCode();const data=await prisma.giftCard.create({data:{storeId:sid,code,balance:d.balance,initial:d.balance,active:d.active,expiresAt:d.expiresAt??null}});return NextResponse.json({ok:true,data})}
  if(resource==='pages'){let s=slugify(d.title),b=s,i=2;while(await prisma.page.findFirst({where:{storeId:sid,slug:s}}))s=`${b}-${i++}`;const data=await prisma.page.create({data:{storeId:sid,slug:s,...d}});return NextResponse.json({ok:true,data})}
  if(resource==='posts'){let s=slugify(d.title),b=s,i=2;while(await prisma.blogPost.findFirst({where:{storeId:sid,slug:s}}))s=`${b}-${i++}`;const data=await prisma.blogPost.create({data:{storeId:sid,slug:s,...d}});return NextResponse.json({ok:true,data})}
  if(resource==='staff'){
    const email=d.email.toLowerCase();const u=await prisma.user.findUnique({where:{email}});
    const data=await prisma.staff.upsert({where:{storeId_email:{storeId:sid,email}},update:{role:d.role,userId:u?.id||null},create:{storeId:sid,email,role:d.role,userId:u?.id||null}});
    await sendMail(email,`You were invited to ${ctx.store.name} on Storvia`,`<p>You were invited to <b>${escapeHtml(ctx.store.name)}</b> as ${d.role}. Signup/login with this email, then open the dashboard.</p>`);
    return NextResponse.json({ok:true,data});
  }
  if(resource==='subscribers'){const data=await prisma.subscriber.upsert({where:{storeId_email:{storeId:sid,email:d.email.toLowerCase()}},update:{status:'subscribed'},create:{storeId:sid,email:d.email.toLowerCase()}});return NextResponse.json({ok:true,data})}
 }catch(e:any){return NextResponse.json({error:e.message?.includes('Unique')?'Already exists.':'Could not save.'},{status:400})}
 return NextResponse.json({error:'Unknown'},{status:404});
}
