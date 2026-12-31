
import {logEvent} from '@/lib/observability'; // dec31-next143
import {NextResponse} from 'next/server';import {z} from 'zod';
import {strictNumber,strictDate,parseStrictNumber} from '@/lib/validation';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';
import {requireStore,logActivity,rateLimit} from '@/lib/auth';import {isOwnerAdmin,assertStoreWritable,mergeSettingsBlob,STORE_CAMPAIGN_MAX_RECIPIENTS,STORE_CAMPAIGN_MAX_PER_DAY} from '@/lib/tenant';import {productsExportCsv} from '@/lib/product-csv';import {ordersExportCsv} from '@/lib/order-csv';import {slugify,escapeHtml} from '@/lib/utils';import {sendMail} from '@/lib/mailer';import {APP_KEYS,installedApps} from '@/lib/apps';import {isAppEnabled,toggleStoreAppAtomic} from '@/lib/owner-apps';import {sanitizeHtml,scopeCss,csvCell,sanitizeHeaderValue} from '@/lib/sanitize';import {parseVariants,variantPriceRange,totalVariantStock} from '@/lib/variants';import {normalizeTags,htmlToText,parseIdList,normalizeIdList} from '@/lib/products';import {isValidProductImageUrl} from '@/lib/product-images';import {isHexColor,isSafeFont,sanitizeColorsFonts} from '@/lib/theme-editor';import {normalizeGiftCode,generateGiftCode} from '@/lib/gift-cards';
import {normalizeCode,withDiscountScope,discountFromForm} from '@/lib/discounts';
import {canManageStaff,inviteExpiry} from '@/lib/staff-roles';
import {csvDownloadResponse} from '@/lib/csv-export';import {pixelIdError} from '@/lib/pixel-ids';import {parseOrdersListParams,ordersWhere,ordersOrderBy} from '@/lib/orders-list';
import {normalizeTags as normalizePostTags} from '@/lib/content';import {RESERVED_SLUGS_CONTENT} from '@/lib/redirects';
import {emitWebhook,productWebhookData,customerWebhookData} from '@/lib/webhooks-out';
import {normalizeTags as normalizeCustomerTags} from '@/lib/customer-segments';
import {prepareOptionsMedia,variantRows,skuConflict,barcodeConflict,parseOptions} from '@/lib/product-variants-server';import {customersExportCsv} from '@/lib/customer-csv';import {loadCrmCustomers,toExportRow} from '@/lib/customer-crm';
import {jsonRoute} from '@/lib/api-error';
import {ensureWebhookCreatedByColumn} from '@/lib/schema-lock';
import {hashPassword,verifyPassword} from '@/lib/password';
import {canonicalEmailIdentity,emailCandidateWhere,sameEmailIdentity} from '@/lib/email-identity';
import {findCandidate} from '@/lib/candidate-scan'; // dec29-next68 paged candidate scan
const str=z.string().max(5000).optional();
const img=z.string().max(2000).optional().refine(isValidProductImageUrl,{message:'Image must be an uploaded file, an http(s) image URL, or a path starting with /.'});
const seoFields={slug:z.string().max(120).optional(),
 seoTitle:z.string().max(200).optional(),seoDescription:z.string().max(400).optional(),
 ogImage:img,noindex:z.boolean().optional().default(false),
 publishAt:strictDate()};
const schemas:any={
 products:z.object({title:z.string().min(1).max(200),slug:z.string().max(100).optional(),description:str,descriptionHtml:z.string().max(20000).optional(),shortDescription:z.string().max(300).optional(),tags:z.string().max(2000).optional(),vendor:z.string().max(100).optional(),productType:z.string().max(100).optional(),seoTitle:z.string().max(120).optional(),seoDescription:z.string().max(300).optional(),upsellIds:z.string().max(2000).optional().default('[]'),crossSellIds:z.string().max(2000).optional().default('[]'),visibility:z.enum(['visible','unlisted','hidden']).default('visible'),publishAt:strictDate(),price:strictNumber(z.number().min(0)),compareAt:strictNumber(z.number().optional().nullable()),image:img,stock:strictNumber(z.number().int().min(0).default(0)),sku:str,status:z.enum(['active','draft','archived']).default('active'),featured:z.boolean().default(false),finalSale:z.boolean().optional().default(false),reviewsEnabled:z.boolean().optional().default(true),weightKg:strictNumber(z.number().min(0).max(1000).optional()),requiresShipping:z.boolean().optional().default(true),collectionId:z.string().optional().nullable(),variants:z.string().optional(),options:z.string().max(20000).optional().default('[]'),media:z.string().max(60000).optional().default('[]'),kind:z.enum(['physical','digital','bundle','membership']).optional().default('physical'),memberOnly:z.boolean().optional().default(false),membershipPlanId:z.string().max(100).optional(),digitalDelivery:z.enum(['on_payment','immediate']).optional().default('on_payment'),preorderReleaseAt:strictDate(),preorderDepositPercent:z.preprocess(v=>v===''||v==null?null:v,strictNumber(z.number().int().min(0).max(100).nullable().optional()))}),
 'products-bulk':z.object({ids:z.array(z.string().min(1).max(64)).min(1).max(500),action:z.enum(['active','draft','archived','feature','unfeature','delete','add-tags','set-collection','price-percent','price-set']),value:z.string().max(500).optional()}),
 collections:z.object({title:z.string().min(1),description:str,image:img,...seoFields}),
 customers:z.object({name:z.string().min(1),email:z.string().email(),phone:str,address:str,city:str,tags:z.union([z.string().max(2000),z.array(z.string().max(40)).max(30)]).optional(),note:z.string().max(2000).optional()}),
 discounts:z.object({code:z.string().max(50).optional(),title:z.string().max(100).optional(),method:z.enum(['code','automatic']).default('code'),kind:z.enum(['order','products','bxgy','shipping']).default('order'),type:z.enum(['percent','fixed']).default('percent'),value:strictNumber(z.number().positive('Value must be more than 0.').max(100000000)),minOrder:strictNumber(z.number().min(0).default(0)),minQty:z.preprocess(v=>v===''||v==null?null:v,strictNumber(z.number().int().min(1).max(999).nullable().optional())),maxDiscount:z.preprocess(v=>v===''||v==null?null:v,strictNumber(z.number().positive().max(100000000).nullable().optional())),usageLimit:z.preprocess(v=>v===''||v==null?null:v,strictNumber(z.number().int().min(1).nullable().optional())),startsAt:strictDate(),expiresAt:strictDate(),perCustomerLimit:z.preprocess(v=>v===''||v==null?null:v,strictNumber(z.number().int().min(1).nullable().optional())),maxOrder:z.preprocess(v=>v===''||v==null?null:v,strictNumber(z.number().positive().nullable().optional())),productIds:str,collectionIds:str,excludeProductIds:str,perItem:z.boolean().default(false),eligibleEmails:str,countries:str,buyQty:z.preprocess(v=>v===''||v==null?undefined:v,strictNumber(z.number().min(1).max(99).optional().default(2))),getQty:z.preprocess(v=>v===''||v==null?undefined:v,strictNumber(z.number().min(1).max(99).optional().default(1))),buyProductIds:str,getProductIds:str,getPercent:z.preprocess(v=>v===''||v==null?undefined:v,strictNumber(z.number().min(1).max(100).optional().default(100))),combineProduct:z.boolean().default(false),combineOrder:z.boolean().default(false),combineShipping:z.boolean().default(false),firstOrderOnly:z.boolean().default(false),excludeSale:z.boolean().default(false),excludeSaleItems:z.boolean().optional(),active:z.boolean().default(true)}).refine(d=>d.type!=='percent'||d.value<=100,{message:'Percent discount cannot exceed 100.'}).refine(d=>!d.startsAt||!d.expiresAt||d.startsAt<=d.expiresAt,{message:'Start date must be before expiry.'}),
 giftcards:z.object({code:z.preprocess(v=>typeof v==='string'&&!v.trim()?undefined:v,z.string().trim().min(10,'Code must be at least 10 characters, or blank for auto.').max(50,'Code must be 50 characters or less.').optional()),balance:strictNumber(z.number().min(1,'Amount must be at least 1.').max(100000000).refine(v=>Math.round(v*100)===v*100,'Amount can have at most 2 decimals.')),expiresAt:strictDate(),active:z.boolean().default(true),recipientEmail:z.string().max(200).optional(),recipientName:z.string().max(100).optional(),message:z.string().max(500).optional(),currency:z.string().max(10).optional()}),
 pages:z.object({title:z.string().min(1).max(200),body:z.string().max(50000).optional(),published:z.boolean().default(true),...seoFields}),
 posts:z.object({title:z.string().min(1).max(200),excerpt:z.string().max(1000).optional(),body:z.string().max(50000).optional(),image:img,imageAlt:z.string().max(200).optional(),authorName:z.string().max(80).optional(),tags:z.string().max(500).optional(),published:z.boolean().default(true),...seoFields}),
 staff:z.object({email:z.string().email(),role:z.enum(['admin','staff']).default('staff')}),
 subscribers:z.object({email:z.string().email()}),
 campaign:z.object({subject:z.string().min(1).max(200),body:z.string().max(10000).optional(),html:z.string().max(120000).optional(),preheader:z.string().max(200).optional(),ctaLabel:z.string().max(60).optional(),ctaUrl:z.string().max(500).refine(v=>!v.trim()||/^https?:\/\//i.test(v.trim()),{message:'CTA link must start with http:// or https://'}).optional(),segment:z.enum(['all','new','repeat','vip','no-orders','at-risk','recent-buyers']).optional().default('all'),mode:z.enum(['send','test']).optional().default('send'),password:z.string().max(200).optional().default('')}),
 marketing:z.object({action:z.enum(['save','run']).default('save'),password:z.string().max(200).optional().default(''),automations:z.record(z.object({enabled:z.boolean(),delayHours:strictNumber(z.number().min(0).max(8760)),subject:z.string().max(200).optional(),body:z.string().max(5000).optional()})).optional()}),
 theme:z.object({theme:z.object({primary:z.string().refine(isHexColor,'Primary must be a hex color'),accent:z.string().refine(isHexColor,'Accent must be a hex color'),background:z.string().refine(isHexColor,'Background must be a hex color'),text:z.string().refine(isHexColor,'Text must be a hex color'),buttonText:z.string().refine(isHexColor).optional(),surface:z.string().refine(isHexColor).optional(),muted:z.string().refine(isHexColor).optional(),font:z.string().max(120).refine(isSafeFont,'Invalid font'),headingFont:z.string().max(120).refine(isSafeFont).optional(),bodySize:strictNumber(z.number().min(12).max(20).optional()),headingSize:strictNumber(z.number().min(20).max(64).optional()),headingWeight:strictNumber(z.number().optional()),announcement:z.string().max(600),heroTitle:z.string().max(200),heroText:z.string().max(1000),heroImage:z.string().max(2000),currency:z.string().max(10),preset:z.string().max(40).optional(),headerStyle:z.enum(['classic','dark','centered','minimal']).optional(),cardStyle:z.enum(['soft','sharp','round','flat']).optional(),radius:strictNumber(z.number().min(0).max(40).optional()),announcementOn:z.boolean().optional(),announcementLink:z.string().max(500).optional(),announcementBg:z.string().max(50).optional(),announcementFg:z.string().max(50).optional(),published:z.boolean().optional(),publishedAt:z.string().max(40).optional(),themeName:z.string().max(80).optional()}).partial(),
  sections:z.array(z.object({id:z.string().max(50),type:z.enum(['hero','featured','collections','products','newsletter','text','custom','banner','richtext','multicolumn','slideshow','testimonials','faq','countdown','featured-collection','logo-list','video','image-with-text','gallery','collapsible','featured-product']),title:z.string().max(200),text:z.string().max(5000).optional(),enabled:z.boolean(),html:z.string().max(20000).optional(),css:z.string().max(10000).optional(),image:z.string().max(2000).optional(),collectionSlug:z.string().max(100).optional(),settings:z.record(z.string().max(2000)).optional().default({}),blocks:z.array(z.object({id:z.string().max(50),title:z.string().max(200).optional(),text:z.string().max(2000).optional(),image:z.string().max(2000).optional(),link:z.string().max(500).optional(),enabled:z.boolean().optional().default(true)})).max(50).optional()})).max(40)}),
 settings:z.object({name:z.string().min(2).max(80).optional(),description:str,settings:z.object({email:z.string().max(200).optional(),phone:z.string().max(50).optional(),address:z.string().max(500).optional(),shippingFee:strictNumber(z.number().min(0).max(1000000).optional()),freeShippingOver:strictNumber(z.number().min(0).max(100000000).optional()),taxPercent:strictNumber(z.number().min(0).max(100).optional()),codEnabled:z.boolean().optional() /* no default: omitted = keep stored, never re-enable COD the seller turned off */,currency:z.string().max(10).optional(),metaPixelId:z.string().max(40).optional(),tiktokPixelId:z.string().max(40).optional(),gaId:z.string().max(40).optional(),gtmId:z.string().max(40).optional()})}),
 apps:z.object({key:z.string().max(40),install:z.boolean()}),
 abandonedSend:z.object({id:z.string().max(100)}),
};
async function GETHandler(req:Request,{params}:{params:Promise<{slug:string,resource:string}>}){
 const {slug,resource}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 const sid=ctx.store.id;let data:any=[];const _u=new URL(req.url);const take=Math.min(1000,Math.max(1,parseInt(_u.searchParams.get('take')||'',10)||1000));const skip=Math.min(100_000,Math.max(0,parseInt(_u.searchParams.get('skip')||'',10)||0)); const page={take,skip}; // skip capped: unbounded OFFSET = DB scan lever
 // Plain staff: fulfilment data only. Staff list, gift-card codes (bearer
 // money), subscriber/abandoned emails and every CSV export are owner/admin.
 if(['staff','giftcards','discounts','subscribers','abandoned','marketing','export-products','export-orders','export-customers'].includes(resource)&&!isOwnerAdmin(ctx.role))
  return NextResponse.json({error:'Owner/admin only.'},{status:403});
 if(resource==='products')data=await prisma.product.findMany({where:{storeId:sid},include:{variants:true,collection:true},orderBy:{createdAt:'desc'},...page});
 else if(resource==='collections')data=await prisma.collection.findMany({where:{storeId:sid},include:{_count:{select:{products:true}}},take:5000}); // bounded: seller-created rows, no creation cap
 else if(resource==='orders'){data=await prisma.order.findMany({where:{storeId:sid},include:{items:true},orderBy:{createdAt:'desc'},...page});
   // Gift-card code on an order is spendable bearer money (giftcards list is
   // owner/admin above) — plain staff fulfil orders without seeing it.
   // checkoutKey is a replay bearer (legacy rows are plaintext): never
   // shipped to any dashboard role, owner/admin included.
   data=data.map((o:any)=>({...o,checkoutKey:null,
    ...(isOwnerAdmin(ctx.role)?{}:{giftCardCode:'',paymentRef:''})}));}
 else if(resource==='customers'){data=await prisma.customer.findMany({where:{storeId:sid},include:{_count:{select:{orders:true}}},orderBy:{createdAt:'desc'},...page});
   // tokenVersion is session-revocation state, never shipped; plain
   // staff fulfil without internal note/wishlist.
   data=data.map((c:any)=>({...c,tokenVersion:undefined,...(isOwnerAdmin(ctx.role)?{}:{note:'',wishlist:'[]'})}));}
 else if(resource==='discounts')data=await prisma.discount.findMany({where:{storeId:sid},take:5000});
 else if(resource==='giftcards')data=await prisma.giftCard.findMany({where:{storeId:sid},take:5000});
 else if(resource==='subscribers')data=await prisma.subscriber.findMany({where:{storeId:sid},orderBy:{createdAt:'desc'},...page});
 else if(resource==='pages')data=await prisma.page.findMany({where:{storeId:sid},take:1000}); // body up to 50k/row
 else if(resource==='posts')data=await prisma.blogPost.findMany({where:{storeId:sid},orderBy:{createdAt:'desc'},take:1000});
 else if(resource==='reviews')data=await prisma.review.findMany({where:{storeId:sid},include:{product:true},orderBy:{createdAt:'desc'},...page});
 else if(resource==='staff')data=await prisma.staff.findMany({where:{storeId:sid},take:5000});
 else if(resource==='abandoned')data=await prisma.abandonedCart.findMany({where:{storeId:sid},orderBy:{createdAt:'desc'},...page});
 else if(resource==='marketing'){const m=await import('@/lib/marketing');
   const [counts,pending]=await Promise.all([m.segmentCounts(sid),
     prisma.subscriber.count({where:{storeId:sid,status:'pending'}})]);
   data={automations:m.parseMarketingConfig(ctx.store.settings),segments:m.SEGMENTS,segmentCounts:counts,
     pending,campaignsToday:await m.campaignsSentToday(slug,sid),
     caps:{maxRecipients:STORE_CAMPAIGN_MAX_RECIPIENTS,maxPerDay:STORE_CAMPAIGN_MAX_PER_DAY}};}
 else if(resource==='apps')data=installedApps(ctx.store as any);
 else if(resource==='plan-usage'){const [products,staff,orders]=await Promise.all([prisma.product.count({where:{storeId:sid}}),prisma.staff.count({where:{storeId:sid}}),prisma.order.count({where:{storeId:sid}})]);
   data={plan:(ctx.store as any).plan||'trial',products:{used:products,limit:0,remaining:null,percent:0,overLimit:false,canAdd:true},staff:{used:staff},orders:{used:orders,limit:0}};}
 else if(resource==='export-products'||resource==='export-orders'||resource==='export-customers'){
   const esc=csvCell; // formula-injection safe
   let csv='';
   let rowCount=0;
   if(resource==='export-products'){const rows=await prisma.product.findMany({where:{storeId:sid},include:{variants:true,collection:{select:{title:true}}},orderBy:{createdAt:'asc'},take:10000});rowCount=rows.length;
     csv=productsExportCsv(rows);}
   else if(resource==='export-customers'){const rows=(await loadCrmCustomers(sid)).slice(0,10000);rowCount=rows.length;
     csv=customersExportCsv(rows.map(toExportRow));}
   else{const p=parseOrdersListParams(Object.fromEntries(new URL(req.url).searchParams));const rows=await prisma.order.findMany({where:ordersWhere(sid,p),include:{items:true},orderBy:ordersOrderBy(p.sort),take:10000});rowCount=rows.length;
     csv=ordersExportCsv(rows);}
   await logActivity(ctx.user.email,'store.export',`${slug} ${resource} rows=${rowCount} role=${ctx.role}`,sid);
   return csvDownloadResponse(csv, `${slug}-${resource}.csv`);
 }
 else return NextResponse.json({error:'Unknown resource'},{status:404});
 return NextResponse.json({data});
}
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string,resource:string}>}){
 const {slug,resource}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 // Plain 'staff' must not manage staff, store settings/theme, gift-card money, or bulk email.
 if(['settings','theme','campaign','marketing','giftcards','discounts','apps','abandonedSend','customers','subscribers','products-bulk'].includes(resource)&&!isOwnerAdmin(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 if(resource==='staff'&&!canManageStaff(ctx.role,'staff'))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const writable=assertStoreWritable(ctx.store as any);if(!writable.ok)return NextResponse.json({error:writable.error},{status:writable.status});
 // dec30-next78: schemas['constructor'] is truthy via the prototype
 // chain and schema.safeParse crashed (500); unknown resource is 404.
 const schema=Object.prototype.hasOwnProperty.call(schemas,resource)?schemas[resource]:undefined;if(!schema)return NextResponse.json({error:'Unknown resource'},{status:404});
 const p=schema.safeParse(await readJsonCapped(req,2097152));
 if(!p.success)return NextResponse.json({error:p.error.issues[0]?.message||'Invalid input'},{status:400});
 const d:any=p.data;const sid=ctx.store.id;
 try{
  if(resource==='apps'){
    if(!APP_KEYS.includes(d.key))return NextResponse.json({error:'Unknown app.'},{status:400});
    if(d.install&&!(await isAppEnabled(d.key)))return NextResponse.json({error:'This app is disabled by the platform owner.'},{status:403});
    let apps;try{apps=await toggleStoreAppAtomic(sid,d.key,!!d.install);}
    catch(e:any){if(e?.code==='APP_DISABLED')return NextResponse.json({error:'This app is disabled by the platform owner.'},{status:403});throw e;}
    if(!apps)return NextResponse.json({error:'Store not found.'},{status:404});
    return NextResponse.json({ok:true,apps});
  }
  if(resource==='abandonedSend'){
    // Same store-wide cap + bucket as POST /abandoned-cart action=send:
    // this legacy endpoint must not be an uncapped side door around it.
    // Ownership stays storeId-scoped inside sendRecoveryEmail (sid is the
    // caller's own store from requireStore, never client-supplied).
    const {sharedRateLimited}=await import('@/lib/auth-guard');
    if(await sharedRateLimited(null,'abandoned-send',sid,60,3600_000))
      return NextResponse.json({error:'Too many abandoned-cart actions. Try later.'},{status:429});
    const {sendRecoveryEmail}=await import('@/lib/abandoned-cart');
    const r=await sendRecoveryEmail(d.id,sid,{});
    if(!r.ok)return NextResponse.json({error:r.error},{status:r.status});
    return NextResponse.json({ok:true,dev:r.dev});
  }
  // Marketing sends are sensitive: password reauth with a DURABLE shared
  // limiter (in-memory reset per instance). Applies to campaign send AND
  // test, and to saving/running flows (enabling a flow arms future cron
  // blasts; Run-now blasts immediately). Hijacked session alone cannot.
  const reauth=async()=>{
    const {sharedRateLimited}=await import('@/lib/auth-guard');
    if(await sharedRateLimited(null,'campaign-reauth',ctx.user.id,20,3600_000))
      return NextResponse.json({error:'Too many attempts. Try again later.'},{status:429});
    const okPw=!!(ctx.user as any).passwordHash
      &&await verifyPassword(d.password||'',(ctx.user as any).passwordHash);
    return okPw?null:NextResponse.json(
      {error:'Enter your password to confirm this marketing action.'},{status:401});
  };
  if(resource==='campaign'){
    // dec31-next117: campaign TEST mail goes to the actor's email with
    // arbitrary subject/body/HTML — verified inbox only, else a
    // WhatsApp account's unverified given email is a phishing target.
    // Real sends to subscribers are unaffected.
    if(d.mode==='test'&&!(ctx.user as any).emailVerifiedAt)
      return NextResponse.json({error:'Test email ke liye pehle apna email verify karein — WhatsApp account par diya gaya email abhi verified nahi hai.'},{status:400});
    const denied=await reauth();if(denied)return denied;
    const {sendStoreCampaign}=await import('@/lib/marketing');
    const r=await sendStoreCampaign(ctx.store as any,ctx.user.email,
      {subject:d.subject,preheader:d.preheader,body:d.body,html:d.html,ctaLabel:d.ctaLabel,ctaUrl:d.ctaUrl,segment:d.segment,mode:d.mode});
    if(!r.ok)return NextResponse.json({error:r.error},{status:r.status});
    return NextResponse.json({...r,cap:STORE_CAMPAIGN_MAX_RECIPIENTS});
  }
  if(resource==='marketing'){
    const denied=await reauth();if(denied)return denied;
    const m=await import('@/lib/marketing');
    if(d.action==='run'){
      const {sharedRateLimited}=await import('@/lib/auth-guard');
      if(await sharedRateLimited(null,'marketing-run',sid,6,3600_000)) // durable: in-memory reset per instance
       return NextResponse.json({error:'Flows were just run. Try again in a while.'},{status:429});
      const result=await m.runMarketingFlows({storeId:sid});
      await logActivity(ctx.user.email,'store.marketing.run',`${slug} ${JSON.stringify(result)}`);
      return NextResponse.json({ok:true,result});
    }
    // Presence + CAS: submitted flows/fields merge over the FRESH stored
    // automations (omitted flow keeps its stored config, not defaults),
    // and the write compare-and-swaps so concurrent saves re-merge.
    const {updateStoreSettingsCas}=await import('@/lib/store-settings-cas');
    let cfg:any=null;
    const cas=await updateStoreSettingsCas(sid,({settings:stored})=>{
      const prev=(stored.marketing&&typeof stored.marketing==='object')?stored.marketing:{};
      const prevAutos=(prev.automations&&typeof prev.automations==='object')?prev.automations:{};
      const mergedAutos=mergeSettingsBlob(JSON.stringify(prevAutos),d.automations||{});
      cfg=m.parseMarketingConfig(JSON.stringify({marketing:{automations:mergedAutos}}));
      return{settings:mergeSettingsBlob(JSON.stringify(stored),{marketing:{automations:cfg}}),value:cfg};
    });
    if(!cas.ok)return NextResponse.json({error:cas.error},{status:cas.status});
    await logActivity(ctx.user.email,'store.marketing.save',`${slug} ${Object.entries(cfg).map(([k,v]:any)=>k+'='+(v.enabled?'on':'off')).join(' ')}`);
    return NextResponse.json({ok:true,automations:cfg});
  }
  if(resource==='theme'){
    // Draft-only (parity #5): this legacy save endpoint no longer writes the
    // live store. It creates a server draft; publish is explicit via
    // POST /themes/:id/publish. Theme save never reseeds demo products.
    const {createDraft,normalizeThemePayload}=await import('@/lib/theme-drafts');
    const {normalizeHeaderFooter}=await import('@/lib/header-footer');
    const {defaultTheme}=await import('@/lib/utils');
    const prev=(()=>{try{return JSON.parse(ctx.store.theme||'{}')}catch{return{}}})();
    const {header,footer}=normalizeHeaderFooter(prev);
    const draft=await createDraft(ctx.store,ctx.user.email,
     String(d.theme?.themeName||'Theme draft'),
     normalizeThemePayload({theme:{...prev,...d.theme},sections:d.sections||[],header,footer},defaultTheme));
    await logActivity(ctx.user.email,'theme.draft.create',`${slug}: ${draft.name} (legacy save)`);
    return NextResponse.json({ok:true,draftId:draft.id,
     message:'Saved as a draft. Publish it from the theme editor to go live.'})}
  if(resource==='settings'){
    for(const k of Object.keys(d.settings))if(d.settings[k]===undefined)delete d.settings[k];
    for(const k of ['metaPixelId','tiktokPixelId','gaId','gtmId']){const v=(d.settings[k]||'').trim();const e=pixelIdError(k,v);if(e)return NextResponse.json({error:e},{status:400});d.settings[k]=v}
    const {updateStoreSettingsCas}=await import('@/lib/store-settings-cas');
    const cas=await updateStoreSettingsCas(sid,({settings:stored})=>({
      settings:mergeSettingsBlob(JSON.stringify(stored),d.settings),
      extra:{...(d.name?{name:d.name}:{}),...(d.description!==undefined?{description:d.description}:{})},
      value:true}));
    if(!cas.ok)return NextResponse.json({error:cas.error},{status:cas.status});
    return NextResponse.json({ok:true})}
  if(resource==='products-bulk'){
    const ids=[...new Set(d.ids as string[])];const where={storeId:sid,id:{in:ids}};
    // next143: bulk was the last silent product door (next142 residual) —
    // snapshot before, emit product.updated/deleted after commit only for
    // rows that actually changed (no-op status/price/tag runs stay silent).
    const bulkBefore=await prisma.product.findMany({where,include:{variants:{select:{id:true,price:true,compareAt:true}}}}).catch(()=>[] as any[]);
    let count=0;
    if(['active','draft','archived'].includes(d.action))count=(await prisma.product.updateMany({where,data:{status:d.action}})).count;
    else if(d.action==='feature'||d.action==='unfeature')count=(await prisma.product.updateMany({where,data:{featured:d.action==='feature'}})).count;
    else if(d.action==='delete')count=(await prisma.product.deleteMany({where})).count;
    else if(d.action==='set-collection'){
      const cid=d.value||null;
      if(cid&&!(await prisma.collection.findFirst({where:{id:cid,storeId:sid}})))return NextResponse.json({error:'Collection not found in this store.'},{status:400});
      count=(await prisma.product.updateMany({where,data:{collectionId:cid}})).count;}
    else if(d.action==='price-percent'||d.action==='price-set'){
      // Number('')=0: a blank bulk price-set zeroed every price.
      const v=parseStrictNumber(d.value);
      if(v==null||(d.action==='price-percent'&&(v<=-100||v>1000))||(d.action==='price-set'&&(v<0||v>100000000)))
       return NextResponse.json({error:d.action==='price-percent'?'Enter a percent change between -99 and 1000 (e.g. -10 or 5).':'Enter a price of 0 or more.'},{status:400});
      const adj=(n:number)=>Math.max(0,Math.round((d.action==='price-set'?v:n*(1+v/100))*100)/100);
      // Read-modify-write under a per-store bulk lock: two parallel
      // price-percent runs read the same prices and one adjustment was
      // silently lost (both reported ok); a concurrent product edit
      // price was likewise overwritten by the stale absolute value.
      count=await prisma.$transaction(async(tx:any)=>{
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'products-bulk:'+sid}))`;
        const rows=await tx.product.findMany({where,include:{variants:true}});
        for(const r of rows){
          await tx.product.update({where:{id:r.id},data:{price:adj(r.price),
            ...(r.compareAt!=null&&d.action==='price-percent'?{compareAt:adj(r.compareAt)}:{})}});
          for(const x of r.variants)
            await tx.variant.update({where:{id:x.id},data:{price:adj(x.price),
              ...(x.compareAt!=null&&d.action==='price-percent'?{compareAt:adj(x.compareAt)}:{})}});
        }
        return rows.length;});}
    else if(d.action==='add-tags'){
      const add=normalizeTags(d.value);if(!add)return NextResponse.json({error:'Enter at least one tag.'},{status:400});
      // Same lock: parallel add-tags runs erased each other's tags.
      count=await prisma.$transaction(async(tx:any)=>{
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'products-bulk:'+sid}))`;
        const rows=await tx.product.findMany({where,select:{id:true,tags:true}});
        for(const r of rows)
          await tx.product.update({where:{id:r.id},data:{tags:normalizeTags([r.tags,add].filter(Boolean).join(','))}});
        return rows.length;});}
    await logActivity(ctx.user.email,'products.bulk',`${slug} ${d.action} count=${count}`);
    try{
      const bulkEvent=d.action==='delete'?'product.deleted':'product.updated';
      const after=await prisma.product.findMany({where:{storeId:sid,id:{in:bulkBefore.map((r:any)=>r.id)}},include:{variants:{select:{id:true,price:true,compareAt:true}}}});
      const afterById=new Map(after.map((r:any)=>[r.id,r]));
      for(const b of bulkBefore){
        const a=afterById.get(b.id);
        if(d.action==='delete'){if(!a)emitWebhook(sid,bulkEvent,productWebhookData(b)).catch(()=>{});continue}
        if(!a)continue;
        const changed=b.status!==a.status||b.featured!==a.featured||b.collectionId!==a.collectionId
          ||b.tags!==a.tags||b.price!==a.price||b.compareAt!==a.compareAt
          ||JSON.stringify(b.variants)!==JSON.stringify(a.variants);
        if(changed)emitWebhook(sid,bulkEvent,productWebhookData(a)).catch(()=>{});
      }
    }catch{/* webhook parity must never fail a committed bulk action */}
    return NextResponse.json({ok:true,count});
  }
  if(resource==='products'){
    if(!isOwnerAdmin(ctx.role)){ // staff create draft shells; price/stock/variants/publish are owner/admin
      if(Number(d.price)>0||Number(d.compareAt)>0||Number(d.stock)>0||String(d.variants||'').trim())
       return NextResponse.json({error:'Owner/admin only for price, stock and variants.'},{status:403});
      d.status='draft';d.visibility='hidden';d.publishAt=null;d.featured=false}
    const {variants,slug:slugIn,...rest}=d;if(!rest.collectionId)rest.collectionId=null;if(!rest.compareAt)rest.compareAt=null;
    rest.descriptionHtml=rest.descriptionHtml?sanitizeHtml(rest.descriptionHtml):'';
    if(rest.descriptionHtml)rest.description=htmlToText(rest.descriptionHtml).slice(0,5000);
    rest.tags=normalizeTags(rest.tags);rest.vendor=(rest.vendor||'').trim();rest.productType=(rest.productType||'').trim();
    rest.shortDescription=(rest.shortDescription||'').trim();rest.publishAt=rest.publishAt??null;
    rest.seoTitle=(rest.seoTitle||'').trim();rest.seoDescription=(rest.seoDescription||'').trim();
    for(const k of ['upsellIds','crossSellIds']){const ids=parseIdList(rest[k]);
      if(ids.length&&await prisma.product.count({where:{storeId:sid,id:{in:ids}}})!==ids.length)return NextResponse.json({error:'Upsell/cross-sell product not found in this store.'},{status:400});
      rest[k]=normalizeIdList(ids)}
    if(rest.collectionId&&!(await prisma.collection.findFirst({where:{id:rest.collectionId,storeId:sid}})))return NextResponse.json({error:'Collection not found in this store.'},{status:400});
    // membershipPlanId was the one foreign id never store-checked on
    // this door (product-types set-kind checks it): another store's
    // plan id planted here sells a membership that activates nothing.
    rest.membershipPlanId=rest.kind==='membership'?String(rest.membershipPlanId||''):'';
    if(rest.membershipPlanId&&!(await (prisma as any).membershipPlan.findFirst({where:{id:rest.membershipPlanId,storeId:sid}}).catch(()=>null)))
     return NextResponse.json({error:'Membership plan not found in this store.'},{status:400});
    let s=slugify(slugIn||d.title);let base=s,i=2;while(await prisma.product.findFirst({where:{storeId:sid,slug:s}}))s=`${base}-${i++}`;
    const parsedVariants=parseVariants(variants,d.price,d.stock);
    prepareOptionsMedia(rest);
    const dupSku=await skuConflict(prisma,sid,[rest.sku||'',...parsedVariants.map(v=>v.sku)]);
    if(dupSku)return NextResponse.json({error:`SKU "${dupSku}" is already used in this store. SKUs must be unique.`},{status:400});
    const dupBarcode=await barcodeConflict(prisma,sid,parsedVariants.map(v=>v.barcode));
    if(dupBarcode)return NextResponse.json({error:`Barcode "${dupBarcode}" is already used in this store. Barcodes must be unique.`},{status:400});
    const prod=await prisma.product.create({data:{storeId:sid,slug:s,...rest,price:variantPriceRange(parsedVariants,d.price).min,stock:totalVariantStock(parsedVariants)}});
    await prisma.variant.createMany({data:variantRows(prod.id,parsedVariants,parseOptions(rest.options),rest.media)});
    emitWebhook(sid,'product.created',productWebhookData(prod)).catch(()=>{});
    return NextResponse.json({ok:true,data:prod});
  }
  if(resource==='collections'){const{slug:wantSlug,publishAt:_pa,...rest}=d;let s=slugify(wantSlug||d.title);if(RESERVED_SLUGS_CONTENT.has(s))return NextResponse.json({error:`"${s}" is a reserved address.`},{status:400});let b=s,i=2;while(await prisma.collection.findFirst({where:{storeId:sid,slug:s}}))s=`${b}-${i++}`;const data=await prisma.collection.create({data:{storeId:sid,slug:s,...rest}});return NextResponse.json({ok:true,data})}
  if(resource==='customers'){if(d.tags!==undefined)d.tags=JSON.stringify(normalizeCustomerTags(d.tags));const existed=await prisma.customer.findFirst({where:{storeId:sid,email:d.email.toLowerCase()}});const data=await prisma.customer.upsert({where:{storeId_email:{storeId:sid,email:d.email.toLowerCase()}},update:{...d,email:d.email.toLowerCase()},create:{storeId:sid,...d,email:d.email.toLowerCase()}});if(!existed)emitWebhook(sid,'customer.created',customerWebhookData(data)).catch(()=>{});return NextResponse.json({ok:true,data})}
  if(resource==='discounts'){
    if(d.expiresAt&&d.expiresAt<new Date(new Date().toDateString()))return NextResponse.json({error:'Expiry date is in the past.'},{status:400});
    const built=discountFromForm({...d,excludeSaleItems:d.excludeSaleItems??d.excludeSale});
    if('error' in built)return NextResponse.json({error:built.error},{status:400});
    const data=await prisma.discount.create({data:{storeId:sid,...built.data}});
    await logActivity(ctx.user.email,'discounts.create',`${slug} ${data.id}`,{storeId:sid,resource:'discounts',resourceId:data.id});
    return NextResponse.json({ok:true,data})}
  if(resource==='giftcards'){if(d.expiresAt&&d.expiresAt<new Date(new Date().toDateString()))return NextResponse.json({error:'Expiry date is in the past.'},{status:400});const code=normalizeGiftCode(d.code)||generateGiftCode();
    const data=await prisma.$transaction(async(tx:any)=>{const card=await tx.giftCard.create({data:{storeId:sid,code,balance:d.balance,initial:d.balance,active:d.active,expiresAt:d.expiresAt??null,recipientEmail:(d.recipientEmail||'').toLowerCase().trim().replace(/\.+$/,''),recipientName:d.recipientName||'',message:d.message||'',currency:d.currency||''}});
      await tx.giftCardLedger.create({data:{storeId:sid,giftCardId:card.id,delta:d.balance,balanceAfter:d.balance,reason:'issue',note:d.recipientEmail?`Issued for ${d.recipientEmail}`:'Issued'}});return card});
    await logActivity(ctx.user.email,'giftcards.create',`${slug} ${data.id} balance=${d.balance}`,{storeId:sid,resource:'giftcards',resourceId:data.id});
    return NextResponse.json({ok:true,data})}
  if(resource==='pages'){if(!isOwnerAdmin(ctx.role)){d.published=false;d.publishAt=null}const{slug:wantSlug,...rest}=d;let s=slugify(wantSlug||d.title);if(RESERVED_SLUGS_CONTENT.has(s))return NextResponse.json({error:`"${s}" is a reserved address.`},{status:400});let b=s,i=2;while(await prisma.page.findFirst({where:{storeId:sid,slug:s}}))s=`${b}-${i++}`;const data=await prisma.page.create({data:{storeId:sid,slug:s,...rest,publishAt:rest.publishAt??null}});return NextResponse.json({ok:true,data})}
  if(resource==='posts'){if(!isOwnerAdmin(ctx.role)){d.published=false;d.publishAt=null}const{slug:wantSlug,...rest}=d;rest.tags=normalizePostTags(rest.tags);let s=slugify(wantSlug||d.title);if(RESERVED_SLUGS_CONTENT.has(s))return NextResponse.json({error:`"${s}" is a reserved address.`},{status:400});let b=s,i=2;while(await prisma.blogPost.findFirst({where:{storeId:sid,slug:s}}))s=`${b}-${i++}`;const data=await prisma.blogPost.create({data:{storeId:sid,slug:s,...rest,publishAt:rest.publishAt??null}});return NextResponse.json({ok:true,data})}
  if(resource==='staff'){
    const email=d.email.toLowerCase();
    // dec29-next57: alias spellings are one mailbox — inviting your own
    // alias, the owner's alias, a suspended staffer's alias, or a second
    // alias row for an existing staffer split revocation/self guards.
    if(sameEmailIdentity(email,ctx.user.email))return NextResponse.json({error:'That is your own email.'},{status:400});
    const owner=await prisma.user.findUnique({where:{id:ctx.store.ownerId},select:{email:true}});
    if(owner&&sameEmailIdentity(email,owner.email))return NextResponse.json({error:'That email already owns this store.'},{status:400});
    const existing=await prisma.staff.findUnique({where:{storeId_email:{storeId:sid,email}}});
    const aliasScan=existing?{row:null,truncated:false}:await findCandidate((skip,take)=>prisma.staff.findMany({
      where:{storeId:sid,OR:emailCandidateWhere(email)},orderBy:{id:'asc'},skip,take}),
      (r:any)=>sameEmailIdentity(r.email,email));
    // Truncated: a suspended/existing alias row may be unseen — refuse.
    if(aliasScan.truncated)return NextResponse.json({error:'Too many staff records to verify this email. Contact support.'},{status:400});
    const aliasRow=aliasScan.row;
    if(aliasRow?.suspendedAt)return NextResponse.json({error:'That staff member is suspended. Unsuspend them first — re-inviting does not clear a suspension.'},{status:400});
    if(aliasRow)return NextResponse.json({error:'That person is already staff under another spelling of this email. Manage that row instead.'},{status:400});
    if(existing?.suspendedAt)return NextResponse.json({error:'That staff member is suspended. Unsuspend them first — re-inviting does not clear a suspension.'},{status:400});
    // owner > admin > staff: admin invites plain staff only, never touches an admin row.
    if(!canManageStaff(ctx.role,existing?.role||'staff',d.role))
     return NextResponse.json({error:'Only the store owner can invite or change admins.'},{status:403});
    // Invite mail is store-branded and sent to an arbitrary address:
    // uncapped re-invites were a mail-bomb / sender-reputation lever
    // (campaign/abandoned/subscriber sends already have durable caps).
    const {sharedRateLimited}=await import('@/lib/auth-guard');
    if(await sharedRateLimited(null,'staff-invite:'+sid,canonicalEmailIdentity(email),3,3600_000)
      ||await sharedRateLimited(null,'staff-invite-store',sid,60,3600_000))
     return NextResponse.json({error:'Too many staff invites. Try again later.'},{status:429});
    // Re-invite resets an ACTIVE staffer to invited (access lost, role
    // may demote admin->staff) but API keys/webhooks are email-bound,
    // not status-bound: revoke FIRST, abort on failure — the PATCH
    // demote/suspend/re-invite path already does, this POST upsert was
    // the sibling bypass that left a demoted staffer's keys live.
    if(existing){
      try{
        await (prisma as any).apiKey.updateMany({where:{storeId:sid,createdBy:existing.email,revokedAt:null},data:{revokedAt:new Date()}});
        await ensureWebhookCreatedByColumn();
        await (prisma as any).webhookSubscription.deleteMany({where:{storeId:sid,createdBy:existing.email}});
      }catch(e:any){logEvent('error','staff.revoke_reinvite_failed',{refId:existing.id,err:e?.code||'',message:e instanceof Error?e.message:String(e)});
        return NextResponse.json({error:'Could not revoke this staff member\'s API keys/webhooks, so nothing was changed. Try again.'},{status:502});}
    }
    const u=await prisma.user.findUnique({where:{email}});
    // Invite (and re-invite/resend) resets to pending with a fresh 7-day expiry.
    const invite={role:d.role,userId:u?.id||null,status:'invited',invitedById:ctx.user.id,inviteExpiresAt:inviteExpiry(),suspendedAt:null};
    // dec29-next72: no unconditional upsert. The role/suspendedAt checks
    // above authorized against the row as read; an upsert landing after
    // a concurrent suspension cleared suspendedAt and resurrected the
    // staffer to invited (and demoted a just-promoted admin). Re-invite
    // is a CAS on the row as read; a fresh invite is a create, so a row
    // landing in between (P2002) is refused, never overwritten.
    let data:any;
    if(existing){
      const wr=await prisma.staff.updateMany({where:{id:existing.id,storeId:sid,email,
        role:existing.role,status:existing.status,suspendedAt:null},data:invite});
      if(!wr.count)return NextResponse.json({error:'That staff member just changed. Refresh and try again.'},{status:409});
      data=await prisma.staff.findUnique({where:{id:existing.id}});
    }else{
      try{data=await prisma.staff.create({data:{storeId:sid,email,...invite}});}
      catch(e:any){
        if(e?.code==='P2002')return NextResponse.json({error:'That person is already staff. Manage that row instead.'},{status:409});
        throw e;
      }
    }
    await logActivity(ctx.user.email,existing?'staff.reinvite':'staff.invite',`${slug} ${email} role=${d.role} expires=${invite.inviteExpiresAt.toISOString().slice(0,10)}`,{storeId:sid,resource:'staff',resourceId:data.id});
    const {sendStoreTemplate}=await import('@/lib/email-templates');
    await sendStoreTemplate(ctx.store as any,'staff_invite',email,{role:d.role}).catch(async()=>{
      await sendMail(email,`You were invited to ${ctx.store.name} on Storvia`,`<p>You were invited to <b>${escapeHtml(ctx.store.name)}</b> as ${d.role}. Signup/login with this email, then open the dashboard.</p>`,undefined,{storeId:sid});});
    return NextResponse.json({ok:true,data});
  }
  if(resource==='subscribers'){const em=d.email.toLowerCase().trim();
    // Manual add = invite to double opt-in, never a fabricated
    // 'subscribed': consent comes only from the person confirming, and
    // a suppressed/unsubscribed/unknown-status address is never
    // resurrected here. No .catch on the suppression lookup (fail-open
    // would let a DB error clear the way past the block).
    // Legacy dotted suppression/subscriber rows are the same mailbox:
    // plain-only lookups resurrected an unsubscribed address here.
    const sup=await (prisma as any).emailSuppression.findFirst({where:{storeId:sid,email:{in:[em,em+'.',em+'..']}}});
    const prev=await prisma.subscriber.findFirst({where:{storeId:sid,email:{in:[em,em+'.',em+'..']},
      status:{notIn:['subscribed','pending']}}})
      ||await prisma.subscriber.findUnique({where:{storeId_email:{storeId:sid,email:em}}});
    if(sup||(prev&&prev.status!=='subscribed'&&prev.status!=='pending'))
     return NextResponse.json({error:'That email unsubscribed or bounced. They must subscribe again themselves from your storefront.'},{status:400});
    const {requestDoubleOptIn,subscribeLimited}=await import('@/lib/marketing');
    // Same durable caps as the public subscribe form: manual add must
    // not be a confirm-mail bomb bypass around email/IP/list/global caps.
    if(await subscribeLimited(req,sid,em))
      return NextResponse.json({error:'Too many confirmation emails. Try again in an hour.'},{status:429});
    await requestDoubleOptIn({store:ctx.store as any,email:em});
    const data=await prisma.subscriber.findUnique({where:{storeId_email:{storeId:sid,email:em}}});
    await logActivity(ctx.user.email,'subscribers.add',`${slug} ${em} pending-confirm`,{storeId:sid,resource:'subscribers',resourceId:data?.id});
    return NextResponse.json({ok:true,data,pending:data?.status==='pending'})}
 }catch(e:any){return NextResponse.json({error:e.message?.includes('Unique')?'Already exists.':'Could not save.'},{status:400})}
 return NextResponse.json({error:'Unknown'},{status:404});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
