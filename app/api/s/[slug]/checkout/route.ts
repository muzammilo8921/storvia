
import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {parseJSON,defaultSettings,escapeHtml} from '@/lib/utils';import {sendMail} from '@/lib/mailer';import {rateLimit,logActivity} from '@/lib/auth';import {hasApp} from '@/lib/apps';import {randomBytes} from 'node:crypto';import {resolvePaymentMethod,paymentLabel} from '@/lib/checkout-payment';import {quoteShipping} from '@/lib/shipping-zones';import {sendStoreTemplate} from '@/lib/email-templates';import {normalizeCodSettings,codEligibilityError,codFeeFor} from '@/lib/cod-settings';import {computeTax} from '@/lib/tax-settings';import {parseCheckoutSettings,validateCheckoutSubmission} from '@/lib/checkout-settings';import {normalizeCode,isExpired,discountAmount} from '@/lib/discounts';import {normalizeGiftCode} from '@/lib/gift-cards';
const S=z.object({name:z.string().min(2).max(100),email:z.string().email(),phone:z.string().max(30).optional().default(''),company:z.string().max(120).optional().default(''),termsAccepted:z.boolean().optional(),marketingOptIn:z.boolean().optional(),address:z.string().min(5).max(500),city:z.string().min(2).max(100),country:z.string().max(100).optional().default(''),note:z.string().max(500).optional().default(''),
 discountCode:z.string().max(50).optional().default(''),giftCardCode:z.string().max(50).optional().default(''),paymentMethod:z.enum(['cod','bank_transfer']).optional(),
 items:z.array(z.object({productId:z.string(),variantId:z.string().optional(),quantity:z.number().int().min(1).max(99)})).min(1).max(50)});
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 const store=await prisma.store.findUnique({where:{slug}});if(!store)return NextResponse.json({error:'Store not found'},{status:404});
 const p=S.safeParse(await req.json().catch(()=>null));if(!p.success)return NextResponse.json({error:'Check checkout details.'},{status:400});
 const d=p.data;const settings={...defaultSettings,...parseJSON<any>(store.settings,{})};
 if(!rateLimit('checkout:'+slug+':'+d.email.toLowerCase(),10,3600_000))return NextResponse.json({error:'Too many orders. Try later.'},{status:429});
 if((store as any).status==='suspended')return NextResponse.json({error:'This store is temporarily unavailable.'},{status:403});
 if(settings.storeOpen===false)return NextResponse.json({error:settings.pausedMessage||'This store is temporarily closed.'},{status:403});
 const co=parseCheckoutSettings(store.settings);const coErr=validateCheckoutSubmission(co,d);if(coErr)return NextResponse.json({error:coErr},{status:400});
 const pay=resolvePaymentMethod(d.paymentMethod,settings);if('error' in pay)return NextResponse.json({error:pay.error},{status:400});const paymentMethod=pay.method;
 settings.shippingFee=Math.max(0,Number(settings.shippingFee)||0);settings.freeShippingOver=Math.max(0,Number(settings.freeShippingOver)||0);settings.taxPercent=Math.min(100,Math.max(0,Number(settings.taxPercent)||0));
 // Merge duplicate product/variant lines so per-line stock checks cannot be bypassed by splitting quantity
 const merged=new Map<string,any>();for(const i of d.items){const k=i.productId+':'+(i.variantId||'');const m=merged.get(k);if(m)m.quantity+=i.quantity;else merged.set(k,{...i})}
 let subtotal=0;const lines:any[]=[];
 for(const item of merged.values()){
   const prod=await prisma.product.findFirst({where:{id:item.productId,storeId:store.id,status:'active'},include:{variants:true}});
   if(!prod)return NextResponse.json({error:'A product is unavailable.'},{status:400});
   const variant=item.variantId?prod.variants.find(v=>v.id===item.variantId):prod.variants[0];
   if(item.variantId&&!variant)return NextResponse.json({error:'A product variant is unavailable.'},{status:400});
   const price=variant?variant.price:prod.price;const stock=variant?variant.stock:prod.stock;
   if(stock<item.quantity)return NextResponse.json({error:`Not enough stock for ${prod.title}.`},{status:400});
   subtotal+=price*item.quantity;
   lines.push({productId:prod.id,variantId:variant?.id,title:prod.title,variant:prod.variants.length>1?(variant?.title||''):'',price,quantity:item.quantity});
 }
 let discount=0;const code=normalizeCode(d.discountCode); // same normalization/expiry/rounding as preview (lib/discounts)
 if(code){
   const disc=await prisma.discount.findFirst({where:{storeId:store.id,code,active:true}});
   if(!disc||isExpired(disc)||subtotal<disc.minOrder||(disc.usageLimit&&disc.usedCount>=disc.usageLimit))
     return NextResponse.json({error:'Discount code is not valid.'},{status:400});
   discount=discountAmount(disc,subtotal);
 }
 if(Number(settings.minOrderAmount)>0&&subtotal<Number(settings.minOrderAmount))return NextResponse.json({error:`Minimum order is ${settings.minOrderAmount}.`},{status:400});
 const shipQuote=quoteShipping(settings,{city:d.city,country:(d as any).country||settings.country,subtotal:subtotal-discount});const shipping=shipQuote.fee;
 const taxQuote=computeTax(settings,{taxable:subtotal-discount,shipping,city:d.city,country:(d as any).country||settings.country});
 const tax=taxQuote.tax;
 const cod=normalizeCodSettings(settings);
 if(paymentMethod==='cod'){const ce=codEligibilityError(cod,subtotal-discount,settings.currency||'Rs');if(ce)return NextResponse.json({error:ce},{status:400})}
 const codFee=codFeeFor(cod,paymentMethod);
 let total=Math.max(0,subtotal-discount+shipping+taxQuote.addedToTotal+codFee);
 let giftUsed=0;const giftCode=normalizeGiftCode(d.giftCardCode); // same normalization as preview (lib/gift-cards)
 if(giftCode){
   const card=await prisma.giftCard.findFirst({where:{storeId:store.id,code:giftCode,active:true}});
   if(!card||card.balance<=0||isExpired(card))return NextResponse.json({error:'Gift card is not valid.'},{status:400});
   giftUsed=Math.min(card.balance,total);total-=giftUsed;
 }
 // Signature includes variant + price: ordering a different variant (same price/qty/total)
 // within the window is a new order, not a duplicate of the previous one.
 const sig=lines.map(l=>l.productId+':'+l.variant+':'+l.price+':'+l.quantity).sort().join(',');
 const dup=await prisma.order.findFirst({where:{storeId:store.id,email:d.email.toLowerCase(),phone:d.phone,total,paymentMethod,createdAt:{gte:new Date(Date.now()-120_000)}},include:{items:true},orderBy:{createdAt:'desc'}});
 if(dup&&dup.items.map(i=>(i.productId||'')+':'+i.variant+':'+i.price+':'+i.quantity).sort().join(',')===sig)
   return NextResponse.json({ok:true,number:dup.number,total:dup.total,paymentMethod,duplicate:true});
 const customer=await prisma.customer.upsert({where:{storeId_email:{storeId:store.id,email:d.email.toLowerCase()}},update:{name:d.name,phone:d.phone,address:d.address,city:d.city},create:{storeId:store.id,name:d.name,email:d.email.toLowerCase(),phone:d.phone,address:d.address,city:d.city}});
 const number='SV-'+Date.now().toString(36).toUpperCase()+randomBytes(3).toString('hex').toUpperCase();
 let order:any;
 try{order=await prisma.$transaction(async(tx)=>{
   // Conditional decrements: concurrent checkouts cannot oversell stock, reuse a capped discount, or overdraw a gift card
   for(const l of lines){
     if(l.variantId){const r=await tx.variant.updateMany({where:{id:l.variantId,stock:{gte:l.quantity}},data:{stock:{decrement:l.quantity}}});if(r.count===0)throw new Error('STOCK:'+l.title);
       await tx.product.update({where:{id:l.productId},data:{stock:{decrement:l.quantity}}});}
     else{const r=await tx.product.updateMany({where:{id:l.productId,stock:{gte:l.quantity}},data:{stock:{decrement:l.quantity}}});if(r.count===0)throw new Error('STOCK:'+l.title)}
   }
   if(code){const r=await tx.discount.updateMany({where:{storeId:store.id,code,active:true,OR:[{usageLimit:null},{usedCount:{lt:999999999}}]},data:{usedCount:{increment:1}}});if(r.count===0)throw new Error('DISCOUNT');
     const disc=await tx.discount.findFirst({where:{storeId:store.id,code}});if(disc?.usageLimit&&disc.usedCount>disc.usageLimit)throw new Error('DISCOUNT')}
   if(giftCode&&giftUsed>0){const r=await tx.giftCard.updateMany({where:{storeId:store.id,code:giftCode,active:true,balance:{gte:giftUsed}},data:{balance:{decrement:giftUsed}}});if(r.count===0)throw new Error('GIFT')}
   return tx.order.create({data:{storeId:store.id,customerId:customer.id,number,email:d.email.toLowerCase(),name:d.name,phone:d.phone,address:d.company?`${d.company}, ${d.address}`:d.address,city:d.city,subtotal,discount:discount+giftUsed,shipping,tax,total,discountCode:code,giftCardCode:giftCode,note:[co.showOrderNote?d.note:'',co.marketingOptInEnabled?(d.marketingOptIn?'Marketing opt-in: yes':'Marketing opt-in: no'):'',codFee>0?`[COD fee: ${codFee}]`:''].filter(Boolean).join(' '),paymentMethod,items:{create:lines.map(({variantId,...l})=>l)}}});
 })}catch(e:any){
   if(e.message?.startsWith('STOCK:'))return NextResponse.json({error:`Not enough stock for ${e.message.slice(6)}.`},{status:400});
   if(e.message==='DISCOUNT')return NextResponse.json({error:'Discount code is not valid.'},{status:400});
   if(e.message==='GIFT')return NextResponse.json({error:'Gift card is not valid.'},{status:400});
   throw e;
 }
 if(hasApp(store as any,'loyalty')){const pts=Math.max(1,Math.floor(total/100));
   await prisma.customer.update({where:{id:customer.id},data:{points:{increment:pts}} as any}).catch(()=>{})}
 if(hasApp(store as any,'abandoned'))await prisma.abandonedCart.updateMany({where:{storeId:store.id,email:d.email.toLowerCase()},data:{recovered:true}}).catch(()=>{});
 await logActivity(d.email,'order.placed',`${slug} ${number} total=${total}`);
 await sendStoreTemplate(store,'order_confirmation',d.email,{customer_name:d.name,order_number:number,order_total:String(total),payment_method:paymentLabel(paymentMethod),payment_instructions:paymentMethod==='bank_transfer'&&settings.bankDetails?`Please transfer to:\n${String(settings.bankDetails)}`:''}).catch(()=>{});
 return NextResponse.json({ok:true,number,total,paymentMethod,codFee,tax,taxLabel:taxQuote.label,taxRate:taxQuote.rate,taxInclusive:taxQuote.inclusive,shipping,shippingZone:shipQuote.zoneName,shippingRate:shipQuote.rateName,deliveryEstimate:shipQuote.estimate,thankYouMessage:co.thankYouMessage});
}
