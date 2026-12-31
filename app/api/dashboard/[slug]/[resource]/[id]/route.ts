import {NextResponse} from 'next/server';
import {logEvent} from '@/lib/observability'; // dec31-next143
import {readJsonCapped} from '@/lib/capped-body';
import {sendStoreTemplate} from '@/lib/email-templates';
import {prisma} from '@/lib/prisma';import {requireStore,logActivity} from '@/lib/auth';import {slugify} from '@/lib/utils';import {parseVariants,variantPriceRange,totalVariantStock,resolveVariantByTitle} from '@/lib/variants';import {isValidProductImageUrl} from '@/lib/product-images';import {notifyBackInStockSafe} from '@/lib/back-in-stock';
import {reverseOrderLoyalty,reapplyOrderLoyalty,awardOrderLoyaltyEarn} from '@/lib/loyalty';
import {sendPurchaseCapiForPaidOrder} from '@/lib/meta-pixel';
import {normalizeCode,withDiscountScope,discountFromForm,discountToForm} from '@/lib/discounts';import {normalizeGiftCode} from '@/lib/gift-cards';import {isOwnerAdmin,assertStoreWritable} from '@/lib/tenant';
import {canManageStaff,inviteExpiry} from '@/lib/staff-roles';
import {emitWebhook,orderWebhookData,productWebhookData,refundWebhookData} from '@/lib/webhooks-out';import {sanitizeHtml} from '@/lib/sanitize';import {normalizeTags,htmlToText,parseIdList,normalizeIdList} from '@/lib/products';
import {normalizeTags as normalizeCustomerTags} from '@/lib/customer-segments';
import {appendOrderTimeline,canOrderTransition} from '@/lib/order-detail';
import {maskedActorIdentity} from '@/lib/whatsapp-otp-shared'; // dec31-next118
import {collectedMinorOf,toMinor,toMajor} from '@/lib/returns';
import {normalizeTags as normalizePostTags} from '@/lib/content';
import {prepareOptionsMedia,syncVariants,skuConflict,barcodeConflict,parseOptions} from '@/lib/product-variants-server';
import {activatePurchases,revokePurchases,bundleComponents} from '@/lib/product-types-server';
import {normalizeKind,isPreorder} from '@/lib/product-types';import {autoRedirect,contentPath,RESERVED_SLUGS_CONTENT} from '@/lib/redirects';
import {jsonRoute} from '@/lib/api-error';
import {ensureWebhookCreatedByColumn} from '@/lib/schema-lock';
import {notificationsFromSettings} from '@/lib/notifications-settings';
import {parseStrictNumber,parseStrictDate} from '@/lib/validation';import {parseJSON} from '@/lib/utils';
const models:any={products:'product',collections:'collection',orders:'order',customers:'customer',discounts:'discount',giftcards:'giftCard',pages:'page',posts:'blogPost',reviews:'review',staff:'staff',subscribers:'subscriber'};
// Per-resource field allowlist: a PATCH can never write another resource's
// fields (e.g. balance on a product, price on an order) or money totals.
const FIELDS:any={
 products:['title','slug','description','descriptionHtml','shortDescription','tags','vendor','productType','seoTitle','seoDescription','upsellIds','crossSellIds','visibility','publishAt','price','compareAt','image','stock','sku','status','featured','finalSale','reviewsEnabled','weightKg','requiresShipping','collectionId','options','media','kind','memberOnly','membershipPlanId','digitalDelivery','preorderReleaseAt','preorderDepositPercent'],
 collections:['title','slug','description','image','seoTitle','seoDescription','ogImage','noindex'],
 orders:['status','note','paymentMethod','name','email','phone','address','city'],
 customers:['name','email','phone','address','city','status','tags','note'], // status=blocklist, owner/admin only (gate above)
 discounts:['code','title','method','kind','type','value','minOrder','minQty','maxOrder','maxDiscount','usageLimit','perCustomerLimit','startsAt','expiresAt','firstOrderOnly','excludeSale','excludeSaleItems','productIds','collectionIds','excludeProductIds','perItem','eligibleEmails','countries','buyQty','getQty','buyProductIds','getProductIds','getPercent','combineProduct','combineOrder','combineShipping','active'],
 giftcards:['code','balance','expiresAt','active','recipientEmail','recipientName','message','currency'],
 pages:['title','slug','body','published','publishAt','seoTitle','seoDescription','ogImage','noindex'],
 posts:['title','slug','excerpt','body','image','imageAlt','authorName','tags','published','publishAt','seoTitle','seoDescription','ogImage','noindex'],
 reviews:['status','reply'],
 staff:['role','status'],
 subscribers:['status'],
};
// Plain staff: fulfilment + draft content only. Price/stock/publish, customer
// PII edits, codes and money stay owner/admin (jan staff matrix).
const STAFF_FIELDS:any={
 products:['title','description','descriptionHtml','shortDescription','tags','vendor','productType','seoTitle','seoDescription','image','sku','collectionId'],
 collections:['title','description','image'],
 orders:['status','note'],
 pages:['title','body'],
 posts:['title','excerpt','body','image','imageAlt','authorName','tags'],
 reviews:['status','reply'],
};
const err=(m:string,s=400)=>NextResponse.json({error:m},{status:s});
// Response DTO: list route strips these, PATCH returned the raw row —
// plain staff could read giftCardCode (spendable), paymentRef and the
// checkoutKey replay bearer (legacy plaintext) by saving an order note.
const dto=(resource:string,row:any,admin:boolean)=>{
 if(!row||typeof row!=='object')return row;
 if(resource==='orders')return{...row,checkoutKey:null,...(admin?{}:{giftCardCode:'',paymentRef:''})};
 if(resource==='customers')return{...row,tokenVersion:undefined,...(admin?{}:{note:'',wishlist:'[]'})};
 return row;};

/** Restock (dir=+1) or re-decrement (dir=-1) every line of an order inside tx.
 *  Variant matched by title (order items store the variant title); product
 *  stock is re-synced to the variant sum so it can never drift or go negative.
 *  Throws STOCK:<title> when re-decrementing past available stock. */
async function moveOrderStock(tx:any,storeId:string,order:any,dir:1|-1){
 for(const item of order.items){
  if(!item.productId)continue;
  const prod=await tx.product.findFirst({where:{id:item.productId,storeId},include:{variants:true}});
  if(!prod)continue;
  const pkind=normalizeKind((prod as any).kind);
  if(pkind==='digital'||pkind==='membership'||isPreorder(prod as any))continue;
  if(pkind==='bundle'){
   for(const c of await bundleComponents(storeId,prod.id)){
    if(!c.trackStock||(c.unavailable&&dir===1))continue;const need=c.qty*item.quantity; // restock skips withdrawn components
    if(c.variantId){if(dir===1)await tx.variant.update({where:{id:c.variantId},data:{stock:{increment:need}}});
     else{const r=await tx.variant.updateMany({where:{id:c.variantId,stock:{gte:need}},data:{stock:{decrement:need}}});
      if(r.count===0)throw new Error('STOCK:'+item.title);}}
    else if(dir===1)await tx.product.update({where:{id:c.componentProductId},data:{stock:{increment:need}}});
    else{const r=await tx.product.updateMany({where:{id:c.componentProductId,stock:{gte:need}},data:{stock:{decrement:need}}});
     if(r.count===0)throw new Error('STOCK:'+item.title);}
   }
   continue;
  }
  const variant:any =resolveVariantByTitle(prod.variants,item.variant); // dec29-next67
  // dec29-next67: unresolved title on a variant product — restock skips
  // (never inflate the mirror), re-decrement fails closed (never pool).
  if(!variant&&prod.variants.length){if(dir===-1)throw new Error('STOCK:'+item.title);continue;}
  if(dir===1){
   if(variant)await tx.variant.update({where:{id:variant.id},data:{stock:{increment:item.quantity}}});
   else await tx.product.update({where:{id:prod.id},data:{stock:{increment:item.quantity}}});
  }else{
   if(variant){const r=await tx.variant.updateMany({where:{id:variant.id,stock:{gte:item.quantity}},data:{stock:{decrement:item.quantity}}});
    if(r.count===0)throw new Error('STOCK:'+item.title);}
   else{const r=await tx.product.updateMany({where:{id:prod.id,stock:{gte:item.quantity}},data:{stock:{decrement:item.quantity}}});
    if(r.count===0)throw new Error('STOCK:'+item.title);}
  }
  if(variant){const vars=await tx.variant.findMany({where:{productId:prod.id},select:{stock:true,active:true,trackStock:true}});
   await tx.product.update({where:{id:prod.id},data:{stock:vars.filter((v:any)=>v.active!==false&&v.trackStock!==false).reduce((s:number,v:any)=>s+Math.max(0,v.stock),0)}});}
 }
}

async function PATCHHandler(req:Request,{params}:{params:Promise<{slug:string,resource:string,id:string}>}){
 const {slug,resource,id}=await params;const ctx=await requireStore(slug);
 if(!ctx)return err('Not allowed',403);
 const admin=isOwnerAdmin(ctx.role);
 const writable=assertStoreWritable(ctx.store as any,{fulfil:resource==='orders'});
 if(!writable.ok)return err(writable.error,writable.status);
 if(['giftcards','discounts','customers','subscribers'].includes(resource)&&!admin)return err('Owner/admin only.',403);
 if(resource==='staff'&&!isOwnerAdmin(ctx.role))return err('Owner/admin only.',403);
 // dec30-next78: models/FIELDS['constructor'] resolve via the prototype
 // chain to functions; the unknown-resource 404 passed and iterating
 // the allowlist crashed (500). Own table entries only.
 const model=Object.prototype.hasOwnProperty.call(models,resource)?models[resource]:undefined;if(!model)return err('Unknown',404);
 const body=(await readJsonCapped(req,2097152))??{};
 const allowed=admin?(Object.prototype.hasOwnProperty.call(FIELDS,resource)?FIELDS[resource]:[])
  :(Object.prototype.hasOwnProperty.call(STAFF_FIELDS,resource)?STAFF_FIELDS[resource]:[]);
 if(!admin&&!allowed.length)return err('Owner/admin only.',403);
 const data:any={};for(const k of allowed)if(k in body)data[k]=body[k];
 // Staff sending only forbidden fields (e.g. price) is a permission error,
 // not a silent no-op success.
 if(!admin&&Object.keys(data).length===0&&Object.keys(body).length>0)return err('Owner/admin only for that change.',403);
 // Strict numbers/dates (next50): Number(true)=1, Number([])=0 and
 // new Date(true|[])=epoch manufactured a Rs1/free price, a Rs1 cap, or
 // an instantly-published scheduled product from corrupt payloads.
 for(const k of ['price','compareAt','stock','value','minOrder','maxDiscount','balance','weightKg','preorderDepositPercent'])if(k in data){
   if(data[k]===null&&['price','stock','value','balance'].includes(k))return err('That field cannot be blank.');
   const raw=data[k];data[k]=raw===''||raw==null?null:parseStrictNumber(raw);
   if(raw!==''&&raw!=null&&data[k]==null)return err('Enter a valid number.');
   if(data[k]!=null&&data[k]<0)return err('That cannot be negative.');}
 if('preorderDepositPercent' in data&&data.preorderDepositPercent!=null)
   data.preorderDepositPercent=Math.min(100,Math.floor(data.preorderDepositPercent));
 for(const k of ['usageLimit','minQty','perCustomerLimit','buyQty','getQty','getPercent','maxOrder'])if(k in data){
   const raw=data[k];const n=raw===''||raw==null?null:parseStrictNumber(raw);
   if(raw!==''&&raw!=null&&n==null)return err('Enter a valid number.');
   data[k]=n==null?null:(k==='getPercent'||k==='maxOrder'?n:Math.floor(n));}
 for(const k of ['expiresAt','startsAt','preorderReleaseAt'])if(k in data){
   const raw=data[k];data[k]=raw?parseStrictDate(raw):null;
   if(raw&&!data[k])return err('Invalid date.');}
 if('usageLimit' in data&&data.usageLimit!=null&&(!Number.isFinite(data.usageLimit)||data.usageLimit<1))return err('Usage limit must be at least 1, or blank for unlimited.');
 if('expiresAt' in data&&data.expiresAt&&isNaN(data.expiresAt.getTime()))return err('Invalid expiry date.');
 if('startsAt' in data&&data.startsAt&&isNaN(data.startsAt.getTime()))return err('Invalid start date.');
 if('minQty' in data&&data.minQty!=null&&(!Number.isFinite(data.minQty)||data.minQty<1||data.minQty>999))return err('Minimum quantity must be 1-999, or blank.');
 if('maxDiscount' in data&&data.maxDiscount!=null&&(!Number.isFinite(data.maxDiscount)||data.maxDiscount<=0))return err('Max discount must be more than 0, or blank.');
 if(data.method&&!['code','automatic'].includes(data.method))return err('Bad method');
 if(resource==='discounts'&&data.kind&&!['order','products','bxgy','shipping'].includes(data.kind))return err('Bad kind');
 if(resource==='products'&&data.kind&&!['physical','digital','bundle','membership'].includes(data.kind))return err('Bad kind');
 for(const k of ['featured','finalSale','reviewsEnabled','active','published','firstOrderOnly','excludeSale','excludeSaleItems','perItem','combineProduct','combineOrder','combineShipping','requiresShipping','noindex','memberOnly'])if(k in data)data[k]=data[k]===true||data[k]==='true'||data[k]===1;
 if(resource==='orders'&&data.status&&!['pending','confirmed','ready_for_pickup','shipped','delivered','cancelled'].includes(data.status))
   return err(['refunded','returned','partially_refunded'].includes(data.status)?'Use the refund/return action on the order page (owner/admin, with amount and reason).':'Bad status');
 if(resource==='products'&&data.status&&!['active','draft','archived'].includes(data.status))return err('Bad status');
 if(resource==='products'&&data.visibility&&!['visible','unlisted','hidden'].includes(data.visibility))return err('Bad visibility');
 if(resource==='products'&&'publishAt' in data){const raw=data.publishAt;data.publishAt=raw?parseStrictDate(raw):null;if(raw&&!data.publishAt)return err('Invalid publish date.')}
 if(resource==='products'){
   if('descriptionHtml' in data){data.descriptionHtml=sanitizeHtml(String(data.descriptionHtml??'').slice(0,20000));if(data.descriptionHtml)data.description=htmlToText(data.descriptionHtml).slice(0,5000)}
   if('tags' in data)data.tags=normalizeTags(data.tags);
   for(const k of ['shortDescription','vendor','productType','seoTitle','seoDescription'])if(k in data)data[k]=String(data[k]??'').trim().slice(0,['shortDescription','seoDescription'].includes(k)?300:k==='seoTitle'?120:100);
   for(const k of ['upsellIds','crossSellIds'])if(k in data)data[k]=normalizeIdList(data[k],id);
   if('slug' in data){data.slug=slugify(String(data.slug||''));if(!data.slug)delete data.slug}
   if('options' in data)data.options=String(data.options??'[]').slice(0,20000);
   if('media' in data)data.media=String(data.media??'[]').slice(0,60000);
 }
 if(['pages','posts','collections'].includes(resource)){
   if('slug' in data){data.slug=slugify(String(data.slug||''));
     if(RESERVED_SLUGS_CONTENT.has(data.slug))return err(`"${data.slug}" is a reserved address.`)}
   for(const k of ['seoTitle','seoDescription'])if(k in data)data[k]=String(data[k]??'').trim().slice(0,k==='seoTitle'?200:400);
   if('ogImage' in data&&!isValidProductImageUrl(data.ogImage))return err('Social image must be an uploaded file, an http(s) image URL, or a path starting with /.');
   if('publishAt' in data){const raw=data.publishAt;data.publishAt=raw?parseStrictDate(raw):null;
     if(raw&&!data.publishAt)return err('Invalid publish date.')}
   if(resource==='posts'){
     if('tags' in data)data.tags=normalizePostTags(data.tags);
     for(const k of ['imageAlt','authorName'])if(k in data)data[k]=String(data[k]??'').trim().slice(0,k==='authorName'?80:200);
   }
 }
 if(resource==='reviews'&&data.status&&!['approved','pending','hidden'].includes(data.status))return err('Bad status');
 if(resource==='reviews'&&'reply' in data){data.reply=String(data.reply||'').trim().slice(0,1000);
   data.replyAt=data.reply?new Date():null;}
 if(resource==='customers'&&data.status&&!['active','blocked'].includes(data.status))return err('Bad status');
 if(resource==='customers'&&'tags' in data)data.tags=JSON.stringify(normalizeCustomerTags(data.tags));
 if(resource==='subscribers'&&data.status!=='unsubscribed'&&data.status!=='subscribed')return err('Bad status');
 if(resource==='subscribers'&&data.status==='subscribed')return err('Subscribers confirm by email; status cannot be set to subscribed manually.',409);
 if('image' in data&&['products','collections','posts'].includes(resource)&&!isValidProductImageUrl(data.image))return err('Image must be an uploaded file, an http(s) image URL, or a path starting with /.');
 if(data.recipientEmail)data.recipientEmail=String(data.recipientEmail).toLowerCase().trim().replace(/\.+$/,'');
 if(data.role&&!['admin','staff'].includes(data.role))return err('Bad role');
 if(data.type&&!['percent','fixed'].includes(data.type))return err('Bad type');
 if(data.paymentMethod&&!['cod','bank_transfer'].includes(data.paymentMethod))return err('Bad payment method');
 for(const k of ['price','stock','minOrder'])if(k in data&&(data[k]==null||!Number.isFinite(data[k])||data[k]<0))return err(`Invalid ${k}`);
 if('weightKg' in data&&(data.weightKg==null||!Number.isFinite(data.weightKg)||data.weightKg<0||data.weightKg>1000))return err('Weight must be 0–1000 kg');
 if('value' in data&&(!Number.isFinite(data.value)||data.value<=0))return err('Value must be more than 0.');
 if('balance' in data&&(!Number.isFinite(data.balance)||data.balance<0||data.balance>100000000||Math.round(data.balance*100)!==data.balance*100))return err('Balance must be 0 or more, with at most 2 decimals.');
 if('compareAt' in data&&data.compareAt!=null&&(!Number.isFinite(data.compareAt)||data.compareAt<0))return err('Invalid compareAt');
 if('stock' in data)data.stock=Math.floor(data.stock);
 if(data.email){data.email=String(data.email).toLowerCase().trim().replace(/\.+$/,''); /* a@gmail.com. = same mailbox: blocked/loyalty identity must not split on the dot */ if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(data.email))return err('Invalid email')}
 for(const k of ['title','name','description','body','excerpt','note','phone','address','city','sku'])if(k in data)data[k]=String(data[k]??'').slice(0,k==='body'?50000:5000);
 if('code' in data){
   data.code=resource==='discounts'?normalizeCode(data.code):normalizeGiftCode(data.code);
   if(resource==='discounts'&&data.code.length<2)data.code=data.code||null; // validated vs method below
   // Same 10-char floor as creation: editing must not shorten a gift code
   // back into guessable range (held-round minimum, verified Dec 27).
   if(resource==='giftcards'&&(data.code.length<10||data.code.length>50))return err('Code must be 10–50 characters.');
 }
 if(!data.collectionId&&'collectionId' in data)data.collectionId=null;
 try{
   const existing=await (prisma as any)[model].findFirst({where:{id,storeId:ctx.store.id},...(resource==='orders'?{include:{items:true,orderDiscounts:true,orderGiftCards:true}}:{})});
   if(!existing)return err('Not found',404);
   if(resource==='staff'){
     if(existing.email===ctx.user.email.toLowerCase())return err('You cannot change your own role or status.',403);
     if(!canManageStaff(ctx.role,existing.role,data.role??existing.role))
       return err('Only the store owner can change admins or promote to admin.',403);
     if(data.status&&!['invited','active','suspended'].includes(data.status))return err('Bad status');
     // Last-admin guard for admin actors (owner always remains, so owner may remove admins).
     const losingAdmin=existing.role==='admin'&&(data.role==='staff'||data.status==='suspended');
     if(losingAdmin&&ctx.role!=='owner'){
       const admins=await prisma.staff.count({where:{storeId:ctx.store.id,role:'admin',status:{in:['active','invited']}}});
       if(admins<=1)return err('Cannot demote or suspend the last admin.',409);
     }
     if(data.status==='suspended')data.suspendedAt=new Date();
     if(data.status==='active'){data.suspendedAt=null;data.inviteExpiresAt=null}
     if(data.status==='invited'){data.suspendedAt=null;data.inviteExpiresAt=inviteExpiry()} // resend
   }
   if('title' in data&&resource!=='discounts'){data.title=data.title.trim();if(!data.title)return err('Title is required.')} // slug changes only via explicit slug field
   if('name' in data&&resource==='customers'){data.name=data.name.trim();if(!data.name)return err('Name is required.')}
   if(!admin&&['pages','posts'].includes(resource)&&existing.published)
     return err('Staff can edit drafts only. Ask an owner/admin to unpublish it first.',403);
   // Staff = orders + draft products only (staff guardrails): without
   // this, plain staff could rewrite a LIVE product's title,
   // description, image and collection on the storefront.
   if(!admin&&resource==='products'&&existing.status!=='draft')
     return err('Staff can edit draft products only. Ask an owner/admin to change a live product.',403);
   if(data.slug&&data.slug!==existing.slug&&['products','pages','posts','collections'].includes(resource)
     &&await (prisma as any)[model].findFirst({where:{storeId:ctx.store.id,slug:data.slug,NOT:{id}}}))
     return err(`That web address is already used by another ${resource.slice(0,-1)}.`);
   if(resource==='discounts'&&(data.type??existing.type)==='percent'&&(data.value??existing.value)>100)return err('Percent discount cannot exceed 100.');
   if(resource==='discounts'){
     const built=discountFromForm({...discountToForm(existing),...data,
       excludeSaleItems:data.excludeSaleItems??data.excludeSale??discountToForm(existing).excludeSaleItems});
     if('error' in built)return err(built.error);
     for(const k of Object.keys(data))delete data[k];
     Object.assign(data,built.data);
   }
   if(data.collectionId&&!(await prisma.collection.findFirst({where:{id:data.collectionId,storeId:ctx.store.id}})))return err('Collection not found in this store.');
   if(resource==='products'&&('membershipPlanId' in data||'kind' in data)){
     const nextKind=data.kind??existing.kind;
     if(nextKind!=='membership')data.membershipPlanId='';
     else if('membershipPlanId' in data){data.membershipPlanId=String(data.membershipPlanId||'').slice(0,100);
       if(data.membershipPlanId&&!(await (prisma as any).membershipPlan.findFirst({where:{id:data.membershipPlanId,storeId:ctx.store.id}}).catch(()=>null)))
        return err('Membership plan not found in this store.');}}
   if(resource==='products')for(const k of ['upsellIds','crossSellIds'])if(k in data){const ids=parseIdList(data[k]);
     if(ids.length&&await prisma.product.count({where:{storeId:ctx.store.id,id:{in:ids}}})!==ids.length)return err('Upsell/cross-sell product not found in this store.')}
   if(resource==='products'){prepareOptionsMedia(data,existing);
     if('sku' in data||typeof body.variants==='string'){
       const pv=typeof body.variants==='string'?parseVariants(body.variants,Number(data.price??existing.price),Number(data.stock??existing.stock)):[];
       const dupSku=await skuConflict(prisma,ctx.store.id,[String(data.sku??existing.sku??''),...pv.map((v:any)=>v.sku)],id);
       if(dupSku)return err(`SKU "${dupSku}" is already used in this store. SKUs must be unique.`);
       const dupBarcode=await barcodeConflict(prisma,ctx.store.id,pv.map((v:any)=>v.barcode),id);
       if(dupBarcode)return err(`Barcode "${dupBarcode}" is already used in this store. Barcodes must be unique.`);}}

   if(resource==='orders'&&data.status&&data.status!==existing.status){
     // Terminal money states never move via PATCH; refund/return route owns them.
     if(['refunded','returned','partially_refunded'].includes(existing.status))return err(`This order is ${existing.status} and cannot change status via PATCH.`);
     if(!canOrderTransition(existing.status,data.status,admin))return err(`Cannot move order from ${existing.status} to ${data.status}.`,409);
     // dec31-next133: prepaid portion with no gift card behind it is
     // exchange credit (returned goods) — already collected value even
     // while a balance is pending, so cancelling owes it back in cash.
     const prepaidCreditOf=(o:any)=>!o.giftCardCode&&!o.orderGiftCards?.length
       ?Math.max(0,Math.floor(Number(o.giftCardMinor)||0)-(o.giftRefundedMinor||0)):0;
     const dueOnCancel=data.status==='cancelled'?Math.max(0,Math.max(collectedMinorOf(existing),prepaidCreditOf(existing))-(existing.refundedMinor||0)):0;
     if(dueOnCancel>0&&!admin)return err('Owner/admin only to cancel a paid order (refund due).',403);
     if(existing.status==='cancelled'){
       // No .catch(()=>null): a failed refund lookup read as "no refund"
       // and reactivated a cancelled order whose refund was already paid.
       const liveRefund=await (prisma as any).refund.findFirst({where:{orderId:id,status:{in:['pending','processing','paid']}}});
       if(liveRefund||['refunded','partially_refunded'].includes(existing.paymentStatus))return err('This cancelled order has a refund — it cannot be reactivated.',409);
     }
     // Drafts hold no stock: convert/delete via orders-actions only, never
     // PATCH (cancelling a draft here would wrongly restock it).
     if(existing.status==='draft')return err('This is a draft order. Convert or delete it from the order page.',409);
     const to=data.status,from=existing.status;
     // Cancelling a shipped/delivered order is RTO/return handling: owner/admin.
     if(to==='cancelled'&&['shipped','delivered'].includes(from)&&!admin)return err('Owner/admin only to cancel a shipped order (RTO).',403);
     const {status:_s,...rest}=data;
     let cancelRefund:any=null; // dec31-next148: refund.created after commit
     const updated=await prisma.$transaction(async(tx:any)=>{
       // Reactivation re-consumes the discount use below: reset
       // discountRestored or a later full refund skips restoring it.
       const r=await tx.order.updateMany({where:{id,storeId:ctx.store.id,status:from},data:{status:to,...rest,...(from==='cancelled'?{discountRestored:false}:{}),...(to==='delivered'&&!existing.deliveredAt?{deliveredAt:new Date()}:{}),timeline:appendOrderTimeline(existing.timeline,{kind:'status',body:`Status ${from} -> ${to}`,actor:ctx.user.email})}});
       if(r.count===0)throw new Error('CONFLICT');
       if(to==='cancelled'){
         await moveOrderStock(tx,ctx.store.id,existing,1);
         // Give the discount use back; restore gift balance when the gift
         // portion is exact (no discount code also applied).
         if(existing.orderDiscounts?.length)for(const od of existing.orderDiscounts)if(od.discountId)await tx.discount.updateMany({where:{id:od.discountId,storeId:ctx.store.id,usedCount:{gt:0}},data:{usedCount:{decrement:1}}});
         else if(existing.discountCode)await tx.discount.updateMany({where:{storeId:ctx.store.id,code:existing.discountCode,usedCount:{gt:0}},data:{usedCount:{decrement:1}}});
         await tx.discountRedemption.deleteMany({where:{orderId:id}});
         await tx.order.update({where:{id},data:{discountRestored:true}}); // use restored above even when unpaid (collected=0 branch below never set it)
         // Gift wallet preserve, exactly once: restore only the gift
         // portion not already refunded (giftRefundedMinor), and keep
         // it out of the cash refund due below — collectedMinorOf
         // includes the gift value, so restoring the balance AND
         // refunding the full collected amount paid the gift twice.
         const giftTotalMinor=Math.max(0,Math.floor(Number(existing.giftCardMinor)||0))
           ||toMinor(Number(existing.giftCardAmount)||0,existing.currency||'PKR')
           ||(existing.giftCardCode&&!existing.discountCode&&!existing.orderDiscounts?.length
             ?toMinor(Number(existing.discount)||0,existing.currency||'PKR'):0);
         let giftRestoreMinor=Math.max(0,giftTotalMinor-(existing.giftRefundedMinor||0));
         let giftRestoredMinor=giftRestoreMinor;
         if(existing.orderGiftCards?.length){for(const og of existing.orderGiftCards){
           if(giftRestoreMinor<=0)break;
           const ogMinor=toMinor(Number(og.amount)||0,existing.currency||'PKR');
           const partMinor=ogMinor>0?Math.min(ogMinor,giftRestoreMinor):giftRestoreMinor;
           const fullBack=og.baseAmount>0?og.baseAmount:og.amount;
           const back=ogMinor>0?Math.round(fullBack*(partMinor/ogMinor)*100)/100:fullBack;
           if(!(back>0))continue;
           giftRestoreMinor-=partMinor;
           const card=og.giftCardId?await tx.giftCard.findFirst({where:{id:og.giftCardId,storeId:ctx.store.id}}):await tx.giftCard.findFirst({where:{storeId:ctx.store.id,code:og.code}});
           if(!card)giftRestoredMinor-=partMinor; // card gone: cash refund must cover it
           if(card){await tx.giftCard.update({where:{id:card.id},data:{balance:{increment:back}}});
             await tx.giftCardLedger.create({data:{storeId:ctx.store.id,giftCardId:card.id,orderId:id,delta:back,balanceAfter:Math.round((card.balance+back)*100)/100,reason:'cancel_restore',note:existing.number}});}}}
         else{const giftBackFull=existing.giftCardAmount>0?existing.giftCardAmount:(!existing.discountCode&&!existing.orderDiscounts?.length?existing.discount:0);
           const giftBack=Math.min(giftBackFull,toMajor(giftRestoreMinor,existing.currency||'PKR'));
           if(existing.giftCardCode&&giftBack>0){const card=await tx.giftCard.findFirst({where:{storeId:ctx.store.id,code:existing.giftCardCode}});
             if(!card)giftRestoredMinor=0;
             if(card){await tx.giftCard.update({where:{id:card.id},data:{balance:{increment:giftBack}}});
               await tx.giftCardLedger.create({data:{storeId:ctx.store.id,giftCardId:card.id,orderId:id,delta:giftBack,balanceAfter:Math.round((card.balance+giftBack)*100)/100,reason:'cancel_restore',note:existing.number}});}}
           // dec31-next133: no gift code = nothing was restored (exchange
           // credit); counting it restored trapped the credit and marked
           // the order refunded with no refund row. Cash due covers it.
           else giftRestoredMinor=0;}
         await reverseOrderLoyalty(existing,tx);
         const prepaidCreditMinor=prepaidCreditOf(existing);
         const collectedMinor=Math.max(collectedMinorOf(existing),prepaidCreditMinor);
         const due=Math.max(0,collectedMinor-(existing.refundedMinor||0)-giftRestoredMinor);
         if(due>0){
           cancelRefund=await tx.refund.create({data:{storeId:ctx.store.id,orderId:id,number:'RF-CANCEL-'+existing.number,amountMinor:due,currency:existing.currency||'PKR',method:existing.paymentMethod==='cod'?'cod_payout':'manual',status:'pending',idempotencyKey:`cancel:${id}:${existing.refundedMinor||0}`,reason:'Paid order cancelled — refund due',actorEmail:maskedActorIdentity(ctx.user.email)}});
         }
         // Account the gift leg in refundedMinor too (a fully
         // gift-paid cancelled order is refunded, not still 'paid').
         if(collectedMinor>0&&(due>0||giftRestoredMinor>0)){
           const refundedAfter=(existing.refundedMinor||0)+due+giftRestoredMinor;
           await tx.order.update({where:{id},data:{refundedMinor:{increment:due+giftRestoredMinor},
             paymentStatus:refundedAfter>=collectedMinor?'refunded':'partially_refunded',discountRestored:true}});
         }
       }
       if(from==='cancelled'){
         await moveOrderStock(tx,ctx.store.id,existing,-1);
         if(existing.orderDiscounts?.length){
           for(const od of existing.orderDiscounts){if(!od.discountId)continue;
             // Increment-then-check (checkout pattern): read-check-increment
             // let two concurrent reactivations both pass at limit-1 and
             // overshoot the usage limit; throwing rolls this tx back.
             const disc=await tx.discount.findFirst({where:{id:od.discountId,storeId:ctx.store.id}});
             if(disc){const after=await tx.discount.update({where:{id:disc.id},data:{usedCount:{increment:1}}});
               if(after.usageLimit&&after.usedCount>after.usageLimit)throw new Error('DISCOUNT_USED_UP');}}
         }else if(existing.discountCode){
           const disc=await tx.discount.findFirst({where:{storeId:ctx.store.id,code:existing.discountCode}});
           if(disc){const after=await tx.discount.update({where:{id:disc.id},data:{usedCount:{increment:1}}});
             if(after.usageLimit&&after.usedCount>after.usageLimit)throw new Error('DISCOUNT_USED_UP');}
         }
         for(const od of existing.orderDiscounts||[])if(od.discountId)
           await tx.discountRedemption.create({data:{storeId:ctx.store.id,discountId:od.discountId,orderId:id,email:existing.email,phone:existing.phone||'',amount:(od.amount||0)+(od.shippingAmount||0)}});
         const giftAgainTotalMinor=Math.max(0,(Math.max(0,Math.floor(Number(existing.giftCardMinor)||0))
           ||toMinor(Number(existing.giftCardAmount)||0,existing.currency||'PKR')
           ||(existing.giftCardCode&&!existing.discountCode&&!existing.orderDiscounts?.length
             ?toMinor(Number(existing.discount)||0,existing.currency||'PKR'):0))-(existing.giftRefundedMinor||0));
         let giftAgainMinor=giftAgainTotalMinor;
         if(existing.orderGiftCards?.length){for(const og of existing.orderGiftCards){
           if(giftAgainMinor<=0)break;
           const ogMinor=toMinor(Number(og.amount)||0,existing.currency||'PKR');
           const partMinor=ogMinor>0?Math.min(ogMinor,giftAgainMinor):giftAgainMinor;
           const fullAgain=og.baseAmount>0?og.baseAmount:og.amount;
           const again=ogMinor>0?Math.round(fullAgain*(partMinor/ogMinor)*100)/100:fullAgain;
           if(!(again>0))continue;
           giftAgainMinor-=partMinor;
           const card=og.giftCardId?await tx.giftCard.findFirst({where:{id:og.giftCardId,storeId:ctx.store.id}}):await tx.giftCard.findFirst({where:{storeId:ctx.store.id,code:og.code}});
           if(!card)throw new Error('GIFT_SPENT');
           const r2=await tx.giftCard.updateMany({where:{id:card.id,balance:{gte:again}},data:{balance:{decrement:again}}});
           if(r2.count===0)throw new Error('GIFT_SPENT');
           await tx.giftCardLedger.create({data:{storeId:ctx.store.id,giftCardId:card.id,orderId:id,delta:-again,balanceAfter:Math.round((card.balance-again)*100)/100,reason:'reactivate',note:existing.number}});}}
         else{const giftAgain=Math.min(existing.giftCardAmount>0?existing.giftCardAmount:(!existing.discountCode&&!existing.orderDiscounts?.length?existing.discount:0),toMajor(giftAgainTotalMinor,existing.currency||'PKR'));
           if(existing.giftCardCode&&giftAgain>0){
             const card=await tx.giftCard.findFirst({where:{storeId:ctx.store.id,code:existing.giftCardCode}});
             const r2=await tx.giftCard.updateMany({where:{storeId:ctx.store.id,code:existing.giftCardCode,balance:{gte:giftAgain}},data:{balance:{decrement:giftAgain}}});
             if(r2.count===0)throw new Error('GIFT_SPENT');
             if(card)await tx.giftCardLedger.create({data:{storeId:ctx.store.id,giftCardId:card.id,orderId:id,delta:-giftAgain,balanceAfter:Math.round((card.balance-giftAgain)*100)/100,reason:'reactivate',note:existing.number}});
           }}
         await reapplyOrderLoyalty(tx,existing);
       }
       return tx.order.findUnique({where:{id}});
     }).catch((e:any)=>{
       if(e.message==='CONFLICT')return null;
       if(e.message==='LOYALTY')return 'LOYALTY';
       if(e.message==='GIFT_SPENT')return 'GIFT_SPENT';
       if(e.message==='DISCOUNT_USED_UP')return 'DISCOUNT_USED_UP';
       throw e;
     });
     if(updated==='LOYALTY')return err('Customer no longer has the loyalty points this order redeemed.',409);
     if(updated==='GIFT_SPENT')return err('Gift card balance was already spent.',409);
     if(updated==='DISCOUNT_USED_UP')return err('Discount usage limit reached.',409);
     if(!updated)return err('Order status changed just now. Refresh and try again.',409);
     await logActivity(ctx.user.email,'order.status',`${slug} ${existing.number} ${from}->${to}`);
     // COD/bank digital+membership+subscription activation on confirm/deliver;
     // cancellation revokes grants/memberships/subscriptions/preorders.
     let activationWarning='';
     if(['confirmed','ready_for_pickup','shipped','delivered'].includes(to)){
       try{await activatePurchases(id,{paid:true,origin:new URL(req.url).origin});}
       catch(e:any){activationWarning='Digital/membership activation failed — retry by saving the status again.';
         await logActivity(ctx.user.email,'order.activation_failed',`${slug} ${existing.number} ${e?.message||''}`).catch(()=>{});}
     }
     if(to==='cancelled'){try{await revokePurchases(id);}
       catch(e:any){activationWarning=(activationWarning?activationWarning+' ':'')+'Digital/membership revocation failed — retry by saving the status again.';
         await logActivity(ctx.user.email,'order.revoke_failed',`${slug} ${existing.number} ${e?.message||''}`).catch(()=>{});}}
    // Pending loyalty earn + Meta CAPI fire only once paid/delivered
    // (helpers self-gate, idempotent). Every forward transition retries
    // them so a failed webhook/earlier attempt cannot strand the earn;
    // failures surface as a warning, never swallowed.
    if(['confirmed','ready_for_pickup','shipped','delivered'].includes(to)){
      try{await awardOrderLoyaltyEarn(id);
        const items=Array.isArray(existing.items)?existing.items:[];
        await sendPurchaseCapiForPaidOrder(parseJSON<any>(ctx.store.settings,{}),{...updated,status:to,productIds:items.map((i:any)=>i.productId).filter(Boolean)});
      }catch(e:any){activationWarning=(activationWarning?activationWarning+' ':'')+'Loyalty/CAPI update failed — save the status again to retry.';
        await logActivity(ctx.user.email,'order.loyalty_capi_failed',`${slug} ${existing.number} ${e?.message||''}`).catch(()=>{});}
    }
     const key:any=({confirmed:'order_confirmation',ready_for_pickup:'order_ready_pickup',shipped:'order_shipped',delivered:'order_delivered',cancelled:'order_cancelled'} as any)[to];
     emitWebhook(ctx.store.id,'order.updated',orderWebhookData({...updated,items:existing.items})).catch(()=>{});
     if(cancelRefund)emitWebhook(ctx.store.id,'refund.created',refundWebhookData(cancelRefund,existing.number)).catch(()=>{}); // dec31-next148
     const notifOff=key==='order_confirmation'&&!notificationsFromSettings(ctx.store.settings).orderConfirmation;
     if(key&&existing.email&&!notifOff){const {latestBooking,trackingInfoText}=await import('@/lib/notifications-center');const booking=to==='shipped'?await latestBooking(existing.id):null;sendStoreTemplate(ctx.store,key,existing.email,{customer_name:existing.name,order_number:existing.number,order_total:`${existing.currency||'Rs'} ${existing.total}`,payment_method:existing.paymentMethod,tracking_info:trackingInfoText(booking)},{idempotencyKey:to==='shipped'?`order:${id}:shipped:${booking?.trackingNumber||''}`:`order:${id}:status:${to}`}).catch(()=>{});}
     return NextResponse.json({ok:true,data:dto(resource,updated,admin),...(activationWarning?{warning:activationWarning}:{})});
   }

   if(resource==='products'&&typeof body.variants==='string'&&!admin)return err('Owner/admin only for variants.',403);
   if(resource==='customers'&&(body.revokeSessions===true||data.status==='blocked')){
     if(!admin)return err('Owner/admin only.',403);
     data.tokenVersion={increment:1}; // kill every live customer session now
   }
   // Unchanged balance in a full-form PATCH must not be written back:
   // the absolute value read above would resurrect a checkout spend
   // that landed between the read and the generic update below.
   if(resource==='giftcards'&&'balance' in data&&data.balance===existing.balance)delete data.balance;
   if(resource==='giftcards'&&'balance' in data){
     const delta=Math.round((data.balance-existing.balance)*100)/100;
     // CAS on the exact balance read (same class as loyalty casPoints):
     // a concurrent checkout decrement / refund increment between read
     // and write must not be overwritten by the absolute adjustment,
     // and the ledger delta must match the committed change.
     const updated=await prisma.$transaction(async(tx:any)=>{
       const r=await tx.giftCard.updateMany({where:{id,storeId:ctx.store.id,balance:existing.balance},data});
       if(r.count===0)return null;
       await tx.giftCardLedger.create({data:{storeId:ctx.store.id,giftCardId:id,delta,balanceAfter:data.balance,reason:'adjust',note:`Adjusted by ${ctx.user.email}`}});
       return tx.giftCard.findFirst({where:{id,storeId:ctx.store.id}})});
     if(!updated)return err('Gift card balance just changed (a checkout or refund used it). Refresh and try again.',409);
     await logActivity(ctx.user.email,'giftcards.adjust',`${slug} ${id} delta=${delta} balance=${data.balance}`);
     return NextResponse.json({ok:true,data:dto(resource,updated,admin)});
   }
   const slugChanged=['pages','posts'].includes(resource)&&data.slug&&existing.slug&&data.slug!==existing.slug;
   if(slugChanged){
     await prisma.$transaction(async(tx:any)=>{
       const r=await (tx as any)[model].updateMany({where:{id,storeId:ctx.store.id},data});
       if(r.count===0)throw new Error('NOT_FOUND');
       // Old address 301s to the new one (only if it was ever published).
       if(existing.published)await autoRedirect(tx,ctx.store.id,
         contentPath(resource,existing.slug),contentPath(resource,data.slug));
     });
   }else{
     // Pin the draft condition in the write itself: an admin publishing
     // between the read above and this update must not let a staff edit
     // land on the now-live row.
     // Demote/suspend/re-invite(active->invited loses dashboard access
     // but keys are email-bound, not status-bound): revoke FIRST, abort
     // on failure. The old post-write best-effort swallow reported
     // success while a demoted/suspended staffer's keys stayed live —
     // and a retry no longer matched the demote condition, so nothing
     // ever revoked them. Revoking first fails closed (reissue is easy).
     if(resource==='staff'&&(data.role==='staff'&&existing.role==='admin'||data.status==='suspended'||(data.status==='invited'&&existing.status==='active'))){
       try{
         await (prisma as any).apiKey.updateMany({where:{storeId:ctx.store.id,createdBy:existing.email,revokedAt:null},data:{revokedAt:new Date()}});
         await ensureWebhookCreatedByColumn();
         await (prisma as any).webhookSubscription.deleteMany({where:{storeId:ctx.store.id,createdBy:existing.email}});
       }catch(e:any){logEvent('error','staff.revoke_demote_failed',{refId:id,err:e?.code||'',message:e instanceof Error?e.message:String(e)});
         return err('Could not revoke this staff member\'s API keys/webhooks, so nothing was changed. Try again.',502);}
     }
     // dec29-next72: staff writes pin the row as authorized (role/
     // status/email, same pin DELETE already used) — an admin who read
     // a plain staffer could otherwise suspend/demote them after the
     // owner promoted them to admin mid-request, and a stale write
     // could overwrite a concurrent suspension. Miss = 409 refresh.
     const wr=await (prisma as any)[model].updateMany({where:{id,storeId:ctx.store.id,
       ...(resource==='staff'?{role:existing.role,status:existing.status,email:existing.email}:{}),
       ...(!admin&&resource==='products'?{status:'draft'}:{}),
       ...(!admin&&['pages','posts'].includes(resource)?{published:false}:{})},data});
     if(!admin&&['products','pages','posts'].includes(resource)&&wr.count===0)
       return err('Staff can edit drafts only. This was just published — ask an owner/admin.',403);
     if(wr.count===0)return resource==='staff'
       ?err('That staff member just changed. Refresh and try again.',409)
       :err('Not found',404);
   }
   if(resource==='products'&&data.slug&&existing.slug&&data.slug!==existing.slug){
     // Old URL keeps working via redirect; new slug is canonical, so drop any
     // stale redirect that claimed it.
     await (prisma as any).productRedirect.deleteMany({where:{storeId:ctx.store.id,fromSlug:data.slug}}).catch(()=>{});
     await (prisma as any).productRedirect.upsert({where:{storeId_fromSlug:{storeId:ctx.store.id,fromSlug:existing.slug}},
       update:{productId:id},create:{storeId:ctx.store.id,fromSlug:existing.slug,productId:id}}).catch(()=>{});
   }
   const updated=await (prisma as any)[model].findFirst({where:{id,storeId:ctx.store.id}});
   if(resource==='subscribers'&&data.status==='unsubscribed'&&updated){
     // Both suppression records, always: status flip alone left no
     // suppression-table row, so deleting the subscriber later erased
     // the opt-out. Record the instant for confirm-freshness too.
     const {addSuppression}=await import('@/lib/notifications-center');
     await addSuppression(ctx.store.id,updated.email,'unsubscribe','dashboard');
     await logActivity(updated.email,'subscriber.unsubscribe',ctx.store.id,{storeId:ctx.store.id});
   }
   if(resource==='products'&&typeof body.variants==='string'){
     const parsedVariants=parseVariants(body.variants,Number(data.price??existing.price),Number(data.stock??existing.stock));
     // Stable ids for kept variants; removed ones soft-disabled (B18/B19).
     await syncVariants(prisma,id,parsedVariants,parseOptions(data.options??existing.options),data.media??existing.media);
     await prisma.product.update({where:{id},data:{price:variantPriceRange(parsedVariants,Number(data.price??existing.price)).min,stock:totalVariantStock(parsedVariants)}});
   }
   if(resource==='products'){await notifyBackInStockSafe(id);emitWebhook(ctx.store.id,'product.updated',productWebhookData(updated)).catch(()=>{})}
   if(['discounts','giftcards','staff','pages','posts','collections','customers','products'].includes(resource)){
     const diff=Object.keys(data).filter(k=>String((existing as any)[k]??'')!==String(data[k]??''))
       .map(k=>resource==='staff'||k==='price'||k==='stock'?`${k}: ${(existing as any)[k]??''}->${data[k]}`:k).join(', ');
     if(diff)await logActivity(ctx.user.email,`${resource}.update`,`${slug} ${id} ${diff}${body.revokeSessions?' revokeSessions':''}`,{storeId:ctx.store.id,resource,resourceId:id});
   }
   return NextResponse.json({ok:true,data:dto(resource,updated,admin)});
 }catch(e:any){
   if(String(e.message||'').startsWith('STOCK:'))return err(`Not enough stock to reactivate: ${e.message.slice(6)}.`,409);
   if(e.message==='DISCOUNT_USED_UP')return err('Discount code usage limit is used up; cannot reactivate.',409);
   if(e.message==='GIFT_SPENT')return err('Gift card balance was already spent; cannot reactivate.',409);
   if(e.code==='P2002'||String(e.message||'').includes('Unique'))return err('That code/email already exists in this store.');
   return err('Could not update. Check values / duplicates.');
 }
}
async function DELETEHandler(req:Request,{params}:{params:Promise<{slug:string,resource:string,id:string}>}){
 const {slug,resource,id}=await params;const ctx=await requireStore(slug);
 if(!ctx)return err('Not allowed',403);
 // Deletes are owner/admin; staff removal follows owner > admin > staff.
 if(!isOwnerAdmin(ctx.role))return err('Owner/admin only.',403);
 const writable=assertStoreWritable(ctx.store as any);
 if(!writable.ok)return err(writable.error,writable.status);
 const model=Object.prototype.hasOwnProperty.call(models,resource)?models[resource]:undefined;if(!model)return err('Unknown',404);
 const existing=await (prisma as any)[model].findFirst({where:{id,storeId:ctx.store.id}});
 if(!existing)return err('Not found',404);
 if(resource==='subscribers'&&existing.status!=='subscribed'&&existing.status!=='pending')
   // Deleting an unsubscribed/unknown row can erase the only opt-out
   // record (legacy rows may have no suppression-table row) and the
   // address could be re-imported and mailed again. Retain it.
   return err('Unsubscribed addresses are retained as suppression records and cannot be deleted.',409);
 if(resource==='staff'){
   if(existing.email===ctx.user.email.toLowerCase())return err('You cannot remove yourself.',403);
   if(!canManageStaff(ctx.role,existing.role))return err('Only the store owner can remove admins.',403);
 }
 if(resource==='staff'){
   // Abort removal if revocation fails: deleting the staff row while
   // their API keys/webhooks stay live (old best-effort swallow) left
   // a removed staffer with working credentials and no row to retry from.
   try{
     await (prisma as any).apiKey.updateMany({where:{storeId:ctx.store.id,createdBy:existing.email,revokedAt:null},data:{revokedAt:new Date()}});
     await ensureWebhookCreatedByColumn();
     await (prisma as any).webhookSubscription.deleteMany({where:{storeId:ctx.store.id,createdBy:existing.email}});
   }catch(e:any){logEvent('error','staff.revoke_remove_failed',{refId:id,err:e?.code||'',message:e instanceof Error?e.message:String(e)});
     return err('Could not revoke this staff member\'s API keys/webhooks, so they were not removed. Try again.',502);}
 }
 // Pin the checked condition in the delete itself: an unsubscribe
 // landing between read and delete must not lose its suppression row,
 // and a staff member promoted to admin in between must not be removed
 // by an admin who could only remove plain staff.
 const dr=await (prisma as any)[model].deleteMany({where:{id,storeId:ctx.store.id,
   ...(resource==='subscribers'?{status:{in:['subscribed','pending']}}:{}),
   ...(resource==='staff'?{role:existing.role,email:existing.email}:{})}});
 if(dr.count===0)return err(resource==='subscribers'
   ?'Unsubscribed addresses are retained as suppression records and cannot be deleted.'
   :resource==='staff'?'That staff member just changed. Refresh and try again.'
   :'Not found',resource==='subscribers'||resource==='staff'?409:404);
 await logActivity(ctx.user.email,`${resource}.delete`,`${slug} ${id}${resource==='staff'?` ${existing.email} role=${existing.role}`:''}`,{storeId:ctx.store.id,resource,resourceId:id});
 if(resource==='products')emitWebhook(ctx.store.id,'product.deleted',productWebhookData(existing)).catch(()=>{});
 return NextResponse.json({ok:true});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const PATCH=jsonRoute(PATCHHandler);
export const DELETE=jsonRoute(DELETEHandler);
