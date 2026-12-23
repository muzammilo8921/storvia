import {NextResponse} from 'next/server';
import {sendStoreTemplate} from '@/lib/email-templates';
import {prisma} from '@/lib/prisma';import {requireStore,logActivity} from '@/lib/auth';import {slugify} from '@/lib/utils';import {parseVariants,variantPriceRange,totalVariantStock} from '@/lib/variants';import {isValidProductImageUrl} from '@/lib/product-images';import {notifyBackInStockSafe} from '@/lib/back-in-stock';
import {normalizeCode} from '@/lib/discounts';import {normalizeGiftCode} from '@/lib/gift-cards';import {isOwnerAdmin,assertStoreWritable} from '@/lib/tenant';
const models:any={products:'product',collections:'collection',orders:'order',customers:'customer',discounts:'discount',giftcards:'giftCard',pages:'page',posts:'blogPost',reviews:'review',staff:'staff',subscribers:'subscriber'};
// Per-resource field allowlist: a PATCH can never write another resource's
// fields (e.g. balance on a product, price on an order) or money totals.
const FIELDS:any={
 products:['title','description','price','compareAt','image','stock','sku','status','featured','collectionId'],
 collections:['title','description','image'],
 orders:['status','note','paymentMethod','name','email','phone','address','city'],
 customers:['name','email','phone','address','city'],
 discounts:['code','type','value','minOrder','usageLimit','expiresAt','active'],
 giftcards:['code','balance','expiresAt','active'],
 pages:['title','body','published'],
 posts:['title','excerpt','body','image','published'],
 reviews:['status'],
 staff:['role'],
 subscribers:['status'],
};
// Plain staff: fulfilment + draft content only. Price/stock/publish, customer
// PII edits, codes and money stay owner/admin (jan staff matrix).
const STAFF_FIELDS:any={
 products:['title','description','image','sku','collectionId'],
 collections:['title','description','image'],
 orders:['status','note'],
 pages:['title','body'],
 posts:['title','excerpt','body','image'],
 reviews:['status'],
};
const err=(m:string,s=400)=>NextResponse.json({error:m},{status:s});

/** Restock (dir=+1) or re-decrement (dir=-1) every line of an order inside tx.
 *  Variant matched by title (order items store the variant title); product
 *  stock is re-synced to the variant sum so it can never drift or go negative.
 *  Throws STOCK:<title> when re-decrementing past available stock. */
async function moveOrderStock(tx:any,storeId:string,order:any,dir:1|-1){
 for(const item of order.items){
  if(!item.productId)continue;
  const prod=await tx.product.findFirst({where:{id:item.productId,storeId},include:{variants:true}});
  if(!prod)continue;
  const variant=prod.variants.find((v:any)=>v.title===item.variant)||(prod.variants.length===1?prod.variants[0]:null);
  if(dir===1){
   if(variant)await tx.variant.update({where:{id:variant.id},data:{stock:{increment:item.quantity}}});
   else await tx.product.update({where:{id:prod.id},data:{stock:{increment:item.quantity}}});
  }else{
   if(variant){const r=await tx.variant.updateMany({where:{id:variant.id,stock:{gte:item.quantity}},data:{stock:{decrement:item.quantity}}});
    if(r.count===0)throw new Error('STOCK:'+item.title);}
   else{const r=await tx.product.updateMany({where:{id:prod.id,stock:{gte:item.quantity}},data:{stock:{decrement:item.quantity}}});
    if(r.count===0)throw new Error('STOCK:'+item.title);}
  }
  if(variant){const vars=await tx.variant.findMany({where:{productId:prod.id},select:{stock:true}});
   await tx.product.update({where:{id:prod.id},data:{stock:vars.reduce((s:number,v:any)=>s+Math.max(0,v.stock),0)}});}
 }
}

export async function PATCH(req:Request,{params}:{params:Promise<{slug:string,resource:string,id:string}>}){
 const {slug,resource,id}=await params;const ctx=await requireStore(slug);
 if(!ctx)return err('Not allowed',403);
 const admin=isOwnerAdmin(ctx.role);
 const writable=assertStoreWritable(ctx.store as any,{fulfil:resource==='orders'});
 if(!writable.ok)return err(writable.error,writable.status);
 if(['giftcards','discounts','customers','subscribers'].includes(resource)&&!admin)return err('Owner/admin only.',403);
 if(resource==='staff'&&ctx.role!=='owner')return err('Only the store owner can change staff roles.',403);
 const model=models[resource];if(!model)return err('Unknown',404);
 const body=await req.json().catch(()=>({}));
 const allowed=admin?FIELDS[resource]:(STAFF_FIELDS[resource]||[]);
 if(!admin&&!allowed.length)return err('Owner/admin only.',403);
 const data:any={};for(const k of allowed)if(k in body)data[k]=body[k];
 // Staff sending only forbidden fields (e.g. price) is a permission error,
 // not a silent no-op success.
 if(!admin&&Object.keys(data).length===0&&Object.keys(body).length>0)return err('Owner/admin only for that change.',403);
 for(const k of ['price','compareAt','stock','value','minOrder','balance'])if(k in data)data[k]=data[k]===''?null:Number(data[k]);
 if('usageLimit' in data)data.usageLimit=data.usageLimit===''||data.usageLimit==null?null:Math.floor(Number(data.usageLimit));
 if('expiresAt' in data)data.expiresAt=data.expiresAt?new Date(data.expiresAt):null;
 if('usageLimit' in data&&data.usageLimit!=null&&(!Number.isFinite(data.usageLimit)||data.usageLimit<1))return err('Usage limit must be at least 1, or blank for unlimited.');
 if('expiresAt' in data&&data.expiresAt&&isNaN(data.expiresAt.getTime()))return err('Invalid expiry date.');
 for(const k of ['featured','active','published'])if(k in data)data[k]=!!data[k];
 if(resource==='orders'&&data.status&&!['pending','confirmed','shipped','delivered','cancelled'].includes(data.status))
   return err(['refunded','returned'].includes(data.status)?'Use the refund/return action on the order page (owner/admin, with amount and reason).':'Bad status');
 if(resource==='products'&&data.status&&!['active','draft'].includes(data.status))return err('Bad status');
 if(resource==='reviews'&&data.status&&!['approved','pending','hidden'].includes(data.status))return err('Bad status');
 if(resource==='subscribers'&&data.status&&!['subscribed','unsubscribed'].includes(data.status))return err('Bad status');
 if('image' in data&&['products','collections','posts'].includes(resource)&&!isValidProductImageUrl(data.image))return err('Image must be an uploaded file, an http(s) image URL, or a path starting with /.');
 if(data.role&&!['admin','staff'].includes(data.role))return err('Bad role');
 if(data.type&&!['percent','fixed'].includes(data.type))return err('Bad type');
 if(data.paymentMethod&&!['cod','bank_transfer'].includes(data.paymentMethod))return err('Bad payment method');
 for(const k of ['price','stock','minOrder'])if(k in data&&(data[k]==null||!Number.isFinite(data[k])||data[k]<0))return err(`Invalid ${k}`);
 if('value' in data&&(!Number.isFinite(data.value)||data.value<=0))return err('Value must be more than 0.');
 if('balance' in data&&(!Number.isFinite(data.balance)||data.balance<1||data.balance>100000000||Math.round(data.balance*100)!==data.balance*100))return err('Amount must be at least 1, with at most 2 decimals.');
 if('compareAt' in data&&data.compareAt!=null&&(!Number.isFinite(data.compareAt)||data.compareAt<0))return err('Invalid compareAt');
 if('stock' in data)data.stock=Math.floor(data.stock);
 if(data.email){data.email=String(data.email).toLowerCase().trim();if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(data.email))return err('Invalid email')}
 for(const k of ['title','name','description','body','excerpt','note','phone','address','city','sku'])if(k in data)data[k]=String(data[k]??'').slice(0,k==='body'?50000:5000);
 if('code' in data){
   data.code=resource==='discounts'?normalizeCode(data.code):normalizeGiftCode(data.code);
   if(resource==='discounts'&&data.code.length<2)return err('Code must be at least 2 characters.');
   if(resource==='giftcards'&&(data.code.length<3||data.code.length>50))return err('Code must be 3–50 characters.');
 }
 if(!data.collectionId&&'collectionId' in data)data.collectionId=null;
 try{
   const existing=await (prisma as any)[model].findFirst({where:{id,storeId:ctx.store.id},...(resource==='orders'?{include:{items:true}}:{})});
   if(!existing)return err('Not found',404);
   if('title' in data){data.title=data.title.trim();if(!data.title)return err('Title is required.');data.slug=slugify(data.title)}
   if('name' in data&&resource==='customers'){data.name=data.name.trim();if(!data.name)return err('Name is required.')}
   if(data.slug&&data.slug!==existing.slug){let base=data.slug,i=2;while(await (prisma as any)[model].findFirst({where:{storeId:ctx.store.id,slug:data.slug,NOT:{id}}}))data.slug=`${base}-${i++}`}
   if(resource==='discounts'&&(data.type??existing.type)==='percent'&&(data.value??existing.value)>100)return err('Percent discount cannot exceed 100.');
   if(data.collectionId&&!(await prisma.collection.findFirst({where:{id:data.collectionId,storeId:ctx.store.id}})))return err('Collection not found in this store.');

   if(resource==='orders'&&data.status&&data.status!==existing.status){
     // Terminal money states never move via PATCH; refund/return route owns them.
     if(['refunded','returned'].includes(existing.status))return err(`This order is ${existing.status} and cannot change status.`);
     const to=data.status,from=existing.status;
     // Cancelling a shipped/delivered order is RTO/return handling: owner/admin.
     if(to==='cancelled'&&['shipped','delivered'].includes(from)&&!admin)return err('Owner/admin only to cancel a shipped order (RTO).',403);
     const {status:_s,...rest}=data;
     const updated=await prisma.$transaction(async(tx:any)=>{
       const r=await tx.order.updateMany({where:{id,storeId:ctx.store.id,status:from},data:{status:to,...rest}});
       if(r.count===0)throw new Error('CONFLICT');
       if(to==='cancelled'){
         await moveOrderStock(tx,ctx.store.id,existing,1);
         // Give the discount use back; restore gift balance when the gift
         // portion is exact (no discount code also applied).
         if(existing.discountCode)await tx.discount.updateMany({where:{storeId:ctx.store.id,code:existing.discountCode,usedCount:{gt:0}},data:{usedCount:{decrement:1}}});
         else if(existing.giftCardCode&&existing.discount>0)await tx.giftCard.updateMany({where:{storeId:ctx.store.id,code:existing.giftCardCode},data:{balance:{increment:existing.discount}}});
       }
       if(from==='cancelled'){
         await moveOrderStock(tx,ctx.store.id,existing,-1);
         if(existing.discountCode){
           const disc=await tx.discount.findFirst({where:{storeId:ctx.store.id,code:existing.discountCode}});
           if(disc?.usageLimit&&disc.usedCount>=disc.usageLimit)throw new Error('DISCOUNT_USED_UP');
           if(disc)await tx.discount.update({where:{id:disc.id},data:{usedCount:{increment:1}}});
         }else if(existing.giftCardCode&&existing.discount>0){
           const r2=await tx.giftCard.updateMany({where:{storeId:ctx.store.id,code:existing.giftCardCode,balance:{gte:existing.discount}},data:{balance:{decrement:existing.discount}}});
           if(r2.count===0)throw new Error('GIFT_SPENT');
         }
       }
       return tx.order.findUnique({where:{id}});
     }).catch((e:any)=>{
       if(e.message==='CONFLICT')return null;
       throw e;
     });
     if(!updated)return err('Order status changed just now. Refresh and try again.',409);
     await logActivity(ctx.user.email,'order.status',`${slug} ${existing.number} ${from}->${to}`);
     const key:any=({confirmed:'order_confirmation',shipped:'order_shipped',delivered:'order_delivered',cancelled:'order_cancelled'} as any)[to];
     if(key&&existing.email)sendStoreTemplate(ctx.store,key,existing.email,{customer_name:existing.name,order_number:existing.number,order_total:`${existing.currency||'Rs'} ${existing.total}`,payment_method:existing.paymentMethod,tracking_info:''}).catch(()=>{});
     return NextResponse.json({ok:true,data:updated});
   }

   if(resource==='products'&&typeof body.variants==='string'&&!admin)return err('Owner/admin only for variants.',403);
   const wr=await (prisma as any)[model].updateMany({where:{id,storeId:ctx.store.id},data});
   if(wr.count===0)return err('Not found',404);
   const updated=await (prisma as any)[model].findFirst({where:{id,storeId:ctx.store.id}});
   if(resource==='products'&&typeof body.variants==='string'){
     const parsedVariants=parseVariants(body.variants,Number(data.price??existing.price),Number(data.stock??existing.stock));
     await prisma.$transaction([
       prisma.variant.deleteMany({where:{productId:id}}),
       prisma.variant.createMany({data:parsedVariants.map(v=>({productId:id,...v}))}),
       prisma.product.update({where:{id},data:{price:variantPriceRange(parsedVariants,Number(data.price??existing.price)).min,stock:totalVariantStock(parsedVariants)}}),
     ]);
   }
   if(resource==='products')await notifyBackInStockSafe(id);
   if(['discounts','giftcards','staff'].includes(resource))await logActivity(ctx.user.email,`${resource}.update`,`${slug} ${id} ${Object.keys(data).join(',')}`);
   return NextResponse.json({ok:true,data:updated});
 }catch(e:any){
   if(String(e.message||'').startsWith('STOCK:'))return err(`Not enough stock to reactivate: ${e.message.slice(6)}.`,409);
   if(e.message==='DISCOUNT_USED_UP')return err('Discount code usage limit is used up; cannot reactivate.',409);
   if(e.message==='GIFT_SPENT')return err('Gift card balance was already spent; cannot reactivate.',409);
   if(e.code==='P2002'||String(e.message||'').includes('Unique'))return err('That code/email already exists in this store.');
   return err('Could not update. Check values / duplicates.');
 }
}
export async function DELETE(req:Request,{params}:{params:Promise<{slug:string,resource:string,id:string}>}){
 const {slug,resource,id}=await params;const ctx=await requireStore(slug);
 if(!ctx)return err('Not allowed',403);
 // Deletes are owner/admin for every resource; staff record removal is owner-only.
 if(resource==='staff'&&ctx.role!=='owner')return err('Only the store owner can remove staff.',403);
 if(!isOwnerAdmin(ctx.role))return err('Owner/admin only.',403);
 const writable=assertStoreWritable(ctx.store as any);
 if(!writable.ok)return err(writable.error,writable.status);
 const model=models[resource];if(!model)return err('Unknown',404);
 const existing=await (prisma as any)[model].findFirst({where:{id,storeId:ctx.store.id}});
 if(!existing)return err('Not found',404);
 const dr=await (prisma as any)[model].deleteMany({where:{id,storeId:ctx.store.id}});
 if(dr.count===0)return err('Not found',404);
 await logActivity(ctx.user.email,`${resource}.delete`,`${slug} ${id}`);
 return NextResponse.json({ok:true});
}
