
import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';import {slugify} from '@/lib/utils';import {parseVariants,variantPriceRange,totalVariantStock} from '@/lib/variants';import {isValidProductImageUrl} from '@/lib/product-images';import {notifyBackInStockSafe} from '@/lib/back-in-stock';
import {normalizeCode} from '@/lib/discounts';
const models:any={products:'product',collections:'collection',orders:'order',customers:'customer',discounts:'discount',giftcards:'giftCard',pages:'page',posts:'blogPost',reviews:'review',staff:'staff',subscribers:'subscriber'};
export async function PATCH(req:Request,{params}:{params:Promise<{slug:string,resource:string,id:string}>}){
 const {slug,resource,id}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 if(['staff','giftcards'].includes(resource)&&!['owner','admin'].includes(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const model=models[resource];if(!model)return NextResponse.json({error:'Unknown'},{status:404});
 const body=await req.json().catch(()=>({}));
 const allowed=['title','description','price','compareAt','image','stock','sku','status','featured','collectionId','name','email','phone','address','city','code','type','value','minOrder','usageLimit','expiresAt','active','balance','body','excerpt','published','role','paymentMethod','note'];
 const data:any={};for(const k of allowed)if(k in body)data[k]=body[k];
 // coerce numbers/booleans
 for(const k of ['price','compareAt','stock','value','minOrder','balance'])if(k in data)data[k]=data[k]===''?null:Number(data[k]);
 if('usageLimit' in data)data.usageLimit=data.usageLimit===''||data.usageLimit==null?null:Math.floor(Number(data.usageLimit));
 if('expiresAt' in data)data.expiresAt=data.expiresAt?new Date(data.expiresAt):null;
 if('usageLimit' in data&&data.usageLimit!=null&&(!Number.isFinite(data.usageLimit)||data.usageLimit<1))return NextResponse.json({error:'Usage limit must be at least 1, or blank for unlimited.'},{status:400});
 if('expiresAt' in data&&data.expiresAt&&isNaN(data.expiresAt.getTime()))return NextResponse.json({error:'Invalid expiry date.'},{status:400});
 for(const k of ['featured','active','published'])if(k in data)data[k]=!!data[k];
 if(resource==='orders'&&data.status&&!['pending','confirmed','shipped','delivered','cancelled'].includes(data.status))return NextResponse.json({error:'Bad status'},{status:400});
 if(resource==='products'&&data.status&&!['active','draft'].includes(data.status))return NextResponse.json({error:'Bad status'},{status:400});
 if(resource==='reviews'&&data.status&&!['approved','pending','hidden'].includes(data.status))return NextResponse.json({error:'Bad status'},{status:400});
 if('image' in data&&['products','collections','posts'].includes(resource)&&!isValidProductImageUrl(data.image))return NextResponse.json({error:'Image must be an uploaded file, an http(s) image URL, or a path starting with /.'},{status:400});
 if(data.role&&!['admin','staff'].includes(data.role))return NextResponse.json({error:'Bad role'},{status:400});
 if(data.type&&!['percent','fixed'].includes(data.type))return NextResponse.json({error:'Bad type'},{status:400});
 for(const k of ['price','stock','value','minOrder','balance'])if(k in data&&(data[k]==null||!Number.isFinite(data[k])||data[k]<0))return NextResponse.json({error:`Invalid ${k}`},{status:400});
 if('compareAt' in data&&data.compareAt!=null&&(!Number.isFinite(data.compareAt)||data.compareAt<0))return NextResponse.json({error:'Invalid compareAt'},{status:400});
 if('stock' in data)data.stock=Math.floor(data.stock);
 if(data.email){data.email=String(data.email).toLowerCase().trim();if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(data.email))return NextResponse.json({error:'Invalid email'},{status:400})}
 if(data.title&&(resource==='products'||resource==='collections'||resource==='pages'||resource==='posts'))data.slug=slugify(data.title);
 if(data.code)data.code=resource==='discounts'?normalizeCode(data.code):String(data.code).toUpperCase();if(resource==='discounts'&&'code' in data&&data.code.length<2)return NextResponse.json({error:'Code must be at least 2 characters.'},{status:400});
 if(!data.collectionId&&'collectionId' in data)data.collectionId=null;
 try{
   const existing=await (prisma as any)[model].findFirst({where:{id,storeId:ctx.store.id}});
   if(!existing)return NextResponse.json({error:'Not found'},{status:404});
   if('title' in data){data.title=String(data.title||'').trim();if(!data.title)return NextResponse.json({error:'Title is required.'},{status:400});data.slug=slugify(data.title)}
   if(data.slug&&data.slug!==existing.slug){let base=data.slug,i=2;while(await (prisma as any)[model].findFirst({where:{storeId:ctx.store.id,slug:data.slug,NOT:{id}}}))data.slug=`${base}-${i++}`}
   if(resource==='discounts'&&(data.type??existing.type)==='percent'&&(data.value??existing.value)>100)return NextResponse.json({error:'Percent discount cannot exceed 100.'},{status:400});
   if(data.collectionId&&!(await prisma.collection.findFirst({where:{id:data.collectionId,storeId:ctx.store.id}})))return NextResponse.json({error:'Collection not found in this store.'},{status:400});
   const updated=await (prisma as any)[model].update({where:{id},data});
   if(resource==='products'&&typeof body.variants==='string'){
     const parsedVariants=parseVariants(body.variants,Number(data.price??existing.price),Number(data.stock??existing.stock));
     await prisma.variant.deleteMany({where:{productId:id}});
     await prisma.variant.createMany({data:parsedVariants.map(v=>({productId:id,...v}))});
     await prisma.product.update({where:{id},data:{price:variantPriceRange(parsedVariants,Number(data.price??existing.price)).min,stock:totalVariantStock(parsedVariants)}});
   }
   if(resource==='products')await notifyBackInStockSafe(id); // Back in Stock app: email waitlist if restocked
   return NextResponse.json({ok:true,data:updated});
 }catch(e:any){return NextResponse.json({error:'Could not update. Check values / duplicates.'},{status:400})}
}
export async function DELETE(req:Request,{params}:{params:Promise<{slug:string,resource:string,id:string}>}){
 const {slug,resource,id}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 if(['staff','giftcards','orders','customers'].includes(resource)&&!['owner','admin'].includes(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const model=models[resource];if(!model)return NextResponse.json({error:'Unknown'},{status:404});
 const existing=await (prisma as any)[model].findFirst({where:{id,storeId:ctx.store.id}});
 if(!existing)return NextResponse.json({error:'Not found'},{status:404});
 await (prisma as any)[model].delete({where:{id}});
 return NextResponse.json({ok:true});
}
