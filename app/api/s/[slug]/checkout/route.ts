
import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';
import {isPurchasable} from '@/lib/product-options';import {parseJSON,defaultSettings,escapeHtml} from '@/lib/utils';import {sendMail} from '@/lib/mailer';import {logActivity} from '@/lib/auth';import {sharedRateLimited} from '@/lib/auth-guard';import {assessCheckoutRisk} from '@/lib/fraud';import {hasApp} from '@/lib/apps';import {randomBytes} from 'node:crypto';import {paymentLabel} from '@/lib/checkout-payment';import {marketsFromSettings,marketForCountry,methodAvailability,toMarketMinor,minorToMajor,currencyExponent,countryName} from '@/lib/markets';import {connectedProviderIds,getConnection,createStripeCheckoutSession,createSafepayCheckout,createPayFastCheckout} from '@/lib/payment-connections';import {notificationsFromSettings} from '@/lib/notifications-settings';import {pickOption} from '@/lib/shipping-zones';import {shippingOptionsFor,optionFeeMinor} from '@/lib/checkout-shipping';import {sendStoreTemplate} from '@/lib/email-templates';import {normalizeCodSettings,codEligibilityError,codFeeFor} from '@/lib/cod-settings';import {computeTax,taxSettingsForMarket} from '@/lib/tax-settings';import {parseCheckoutSettings,validateCheckoutSubmission,tipMinorFor} from '@/lib/checkout-settings';import {normalizeCode,isExpired,resolveDiscounts,discountTitle} from '@/lib/discounts';import {normalizeGiftCode} from '@/lib/gift-cards';import {assertStoreSellable} from '@/lib/tenant';
import {emitWebhook,orderWebhookData} from '@/lib/webhooks-out';import {sendCapiEvent} from '@/lib/meta-pixel';import {liveProductWhere} from '@/lib/products';import {adjustStock,InvError} from '@/lib/inventory-service';
const S=z.object({name:z.string().min(2).max(100),email:z.string().email(),phone:z.string().max(30).optional().default(''),company:z.string().max(120).optional().default(''),termsAccepted:z.boolean().optional(),marketingOptIn:z.boolean().optional(),address:z.string().max(500).optional().default(''),city:z.string().max(100).optional().default(''),province:z.string().max(100).optional().default(''),postalCode:z.string().max(20).optional().default(''),country:z.string().max(100).optional().default(''),shippingOptionId:z.string().max(160).optional().default(''),note:z.string().max(500).optional().default(''),cartNote:z.string().max(500).optional().default(''),idempotencyKey:z.string().min(8).max(100).regex(/^[A-Za-z0-9_-]+$/).optional(),tipPercent:z.number().int().min(0).max(100).optional().default(0),tipCustomMinor:z.number().int().min(0).max(100000000).optional().default(0),giftWrap:z.boolean().optional().default(false),giftMessage:z.string().max(300).optional().default(''),
 discountCode:z.string().max(50).optional().default(''),discountCodes:z.array(z.string().max(50)).max(5).optional().default([]),giftCardCode:z.string().max(50).optional().default(''),giftCardCodes:z.array(z.string().max(50)).max(10).optional().default([]),paymentMethod:z.enum(['cod','bank_transfer','safepay','payfast','jazzcash','easypaisa','raast','stripe']).optional(),marketCountry:z.string().max(2).optional().default(''),
 items:z.array(z.object({productId:z.string(),variantId:z.string().optional(),quantity:z.number().int().min(1).max(99)})).min(1).max(50)});
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 const store=await prisma.store.findUnique({where:{slug}});if(!store)return NextResponse.json({error:'Store not found'},{status:404});
 const p=S.safeParse(await req.json().catch(()=>null));if(!p.success)return NextResponse.json({error:'Check checkout details.'},{status:400});
 const d=p.data;const settings={...defaultSettings,...parseJSON<any>(store.settings,{})};
 // Idempotency (parity A4): a retried submit (double-tap, network retry,
 // refresh) with the same key returns the original order — no second stock
 // decrement, discount/gift consumption, or duplicate charge.
 if(d.idempotencyKey){
  const prior=await prisma.order.findFirst({where:{storeId:store.id,checkoutKey:d.idempotencyKey} as any,select:{number:true,total:true,paymentMethod:true,currency:true} as any}).catch(()=>null);
  if(prior)return NextResponse.json({ok:true,number:(prior as any).number,total:(prior as any).total,paymentMethod:(prior as any).paymentMethod,currency:(prior as any).currency,duplicate:true,idempotentReplay:true});
 }
 if(await sharedRateLimited(req,'checkout:'+slug,d.email.toLowerCase(),10,3600_000))return NextResponse.json({error:'Too many orders. Try later.'},{status:429});
 // Seller-blocked customer (fraud blocklist): no new orders under that email.
 const blocked=await prisma.customer.findUnique({where:{storeId_email:{storeId:store.id,email:d.email.toLowerCase()}},select:{status:true} as any}).catch(()=>null);
 if((blocked as any)?.status==='blocked')return NextResponse.json({error:'This store cannot accept your order. Contact the store.'},{status:403});
 const sellable=assertStoreSellable(store as any,settings);
 if(!sellable.ok)return NextResponse.json({error:sellable.error},{status:sellable.status});
 const co=parseCheckoutSettings(store.settings);const coErr=validateCheckoutSubmission(co,d);if(coErr)return NextResponse.json({error:coErr},{status:400});
 // Markets: shopper country decides currency/shipping/COD/methods; server
 // recomputes every amount in minor units (client prices never trusted).
 const cfg=marketsFromSettings(settings);
 if(cfg.configured&&d.marketCountry&&!cfg.markets.some(m=>m.country===d.marketCountry.toUpperCase()&&m.active!==false))
   return NextResponse.json({error:`We don't deliver to ${countryName(d.marketCountry.toUpperCase())} yet.`},{status:400});
 const market=marketForCountry(cfg,d.marketCountry||undefined);
 const connected=await connectedProviderIds(store.id).catch(()=>[] as any[]);
 const availability=methodAvailability({businessCountry:cfg.businessCountry,market,connected,bankReady:!!String(settings.bankDetails||'').trim()});
 let paymentMethod:any=d.paymentMethod;
 if(paymentMethod){const a=availability.find(x=>x.provider===paymentMethod);
   if(!a?.available)return NextResponse.json({error:a?.reason||'Payment method not available.'},{status:400});}
 else{paymentMethod=availability.find(x=>x.available)?.provider;
   if(!paymentMethod)return NextResponse.json({error:'Checkout is closed right now.'},{status:400});}
 settings.shippingFee=Math.max(0,Number(settings.shippingFee)||0);settings.freeShippingOver=Math.max(0,Number(settings.freeShippingOver)||0);settings.taxPercent=Math.min(100,Math.max(0,Number(settings.taxPercent)||0));
 // Merge duplicate product/variant lines so per-line stock checks cannot be bypassed by splitting quantity
 const merged=new Map<string,any>();for(const i of d.items){const k=i.productId+':'+(i.variantId||'');const m=merged.get(k);if(m)m.quantity+=i.quantity;else merged.set(k,{...i})}
 let subtotal=0;const lines:any[]=[];
 for(const item of merged.values()){
   const prod=await prisma.product.findFirst({where:{id:item.productId,storeId:store.id,...liveProductWhere()},include:{variants:true}});
   if(!prod)return NextResponse.json({error:'A product is unavailable.'},{status:400});
   if(!item.variantId&&prod.variants.length>1)return NextResponse.json({error:`Choose a variant for ${prod.title}.`},{status:400});
   const variant=item.variantId?prod.variants.find(v=>v.id===item.variantId):prod.variants[0];
   if(item.variantId&&!variant)return NextResponse.json({error:'A product variant is unavailable.'},{status:400});
   const price=variant?variant.price:prod.price;const stock=variant?variant.stock:prod.stock;
   // Untracked / backorder variants sell past 0; inactive never sells (B13/B14/B19).
   if(variant?!isPurchasable(variant as any,item.quantity):stock<item.quantity)return NextResponse.json({error:`Not enough stock for ${prod.title}.`},{status:400});
   subtotal+=price*item.quantity;
   lines.push({productId:prod.id,variantId:variant?.id,collectionId:prod.collectionId,compareAt:(variant as any)?.compareAt??prod.compareAt,trackStock:(variant as any)?.trackStock!==false,backorder:(variant as any)?.backorder||'deny',title:prod.title,variant:prod.variants.length>1?(variant?.title||''):'',price,quantity:item.quantity,weightKg:(variant as any)?.weightKg>0?(variant as any).weightKg:((prod as any).weightKg||0),requiresShipping:(variant as any)?.requiresShipping!==false&&(prod as any).requiresShipping!==false});
 }
 // Discounts (parity): entered code + automatic discounts through the shared
 // resolveDiscounts engine — startsAt/minQty/maxDiscount/firstOrderOnly/
 // excludeSale/combine all enforced here, same math as the preview endpoint.
 const codes=[...new Set([d.discountCode,...(d.discountCodes||[])].map(normalizeCode).filter(Boolean))].slice(0,5);
 const code=codes[0]||'';
 const emailLc=d.email.toLowerCase();
 const [enteredDiscs,automaticDiscs,priorOrders,priorRedemptions]=await Promise.all([
   codes.length?prisma.discount.findMany({where:{storeId:store.id,code:{in:codes}}}):Promise.resolve([] as any[]),
   prisma.discount.findMany({where:{storeId:store.id,method:'automatic',active:true}}),
   prisma.order.count({where:{storeId:store.id,email:emailLc,status:{notIn:['cancelled','refunded','returned']},createdAt:{lt:new Date(Date.now()-120_000)}}}),
   // Per-customer limit counts by email OR phone (Shopify one-per-customer).
   prisma.discountRedemption.findMany({where:{storeId:store.id,OR:[{email:emailLc},...(d.phone?[{phone:d.phone}]:[])]},select:{discountId:true},take:2000}).catch(()=>[] as any[]),
 ]);
 const customerUses:Record<string,number>={};for(const r of priorRedemptions as any[])customerUses[r.discountId]=(customerUses[r.discountId]||0)+1;
 const enteredDisc=(enteredDiscs as any[])[0]||null;
 const discCtx={email:emailLc,phone:d.phone,firstOrder:priorOrders===0,customerUses,country:(d as any).country||market.country};
 const discCandidates=[...(enteredDiscs as any[]),...automaticDiscs] as any[];
 let resolved=resolveDiscounts(discCandidates,lines,discCtx);
 for(const c of codes){
   if(resolved.applied.some(a=>(a.discount as any).code===c))continue;
   const drop=resolved.dropped.find(x=>(x.discount as any).code===c);
   if(!(enteredDiscs as any[]).some((x:any)=>x.code===c)||(drop&&drop.reason!=='combine'))
     return NextResponse.json({error:drop?.message||'Discount code is not valid.'},{status:400});
 }
 let discount=resolved.merchandiseDiscount;
 if(Number(settings.minOrderAmount)>0&&subtotal<Number(settings.minOrderAmount))return NextResponse.json({error:`Minimum order is ${settings.minOrderAmount}.`},{status:400});
 const exp=currencyExponent(market.currency);
 const subtotalMinor=lines.reduce((a,l)=>a+toMarketMinor(l.price,market)*l.quantity,0);
 let discountMinor=Math.min(subtotalMinor,toMarketMinor(discount,market));
 // Shipping options (zones/rates/pickup/local, markets merged): customer
 // picks an option id, server re-prices it from DB weight + discounted
 // subtotal. Forged/inapplicable id = error, never a cheaper fee.
 const shipLines=lines.filter((l:any)=>l.requiresShipping);
 const shipOptions=shippingOptionsFor({settings,market,configured:cfg.configured,opts:{
   city:d.city,province:d.province,postalCode:d.postalCode,
   country:(d as any).country||countryName(market.country)||settings.country,
   subtotal:subtotal-discount,
   weightKg:shipLines.reduce((a:number,l:any)=>a+(l.weightKg||0)*l.quantity,0),
   itemCount:shipLines.reduce((a:number,l:any)=>a+l.quantity,0),
   requiresShipping:shipLines.length>0}});
 const shipOpt=pickOption(shipOptions,d.shippingOptionId||null);
 if(!shipOpt)return NextResponse.json({error:d.shippingOptionId?'That delivery option is not available for this address. Refresh and choose again.':`We don't deliver to ${d.city||countryName(market.country)} yet.`},{status:400});
 if(shipOpt.kind!=='pickup'&&shipOpt.source!=='none'&&(d.address.trim().length<5||d.city.trim().length<2))
   return NextResponse.json({error:'Enter your delivery address and city.'},{status:400});
 const shipQuote={fee:shipOpt.fee,zoneName:shipOpt.zoneName,rateName:shipOpt.rateName,estimate:shipOpt.estimate};
 const shippingGrossMinor=optionFeeMinor(shipOpt,market);
 // Free-shipping discounts zero delivery, never a pickup fee.
 const feeBase=shipOpt.kind==='pickup'?0:shipOpt.fee;
 if(feeBase>0&&discCandidates.some((x:any)=>x.kind==='shipping')){
   resolved=resolveDiscounts(discCandidates,lines,discCtx,{shippingFee:feeBase});
   discount=resolved.merchandiseDiscount;discountMinor=Math.min(subtotalMinor,toMarketMinor(discount,market));
 }
 const shippingDiscountMinor=Math.min(shippingGrossMinor,toMarketMinor(resolved.shippingDiscount,market));
 if(shippingDiscountMinor<=0)resolved.applied=resolved.applied.filter(a=>!((a.discount as any).kind==='shipping'&&a.amount<=0));
 const shippingMinor=Math.max(0,shippingGrossMinor-shippingDiscountMinor);
 const shipping=minorToMajor(shippingMinor,market.currency);
 const shippingDiscountMarket=minorToMajor(shippingDiscountMinor,market.currency);
 const taxSettings=taxSettingsForMarket(settings,market);
 const taxQuote=computeTax(taxSettings,{taxable:minorToMajor(subtotalMinor-discountMinor,market.currency),shipping,city:d.city,province:d.province,country:market.country});
 const taxMinor=Math.round(taxQuote.tax*10**exp);const tax=minorToMajor(taxMinor,market.currency);
 const taxAddedMinor=taxQuote.inclusive?0:taxMinor;
 const cod=normalizeCodSettings(settings);
 if(paymentMethod==='cod'){const ce=codEligibilityError(cod,subtotal-discount,settings.currency||'Rs');if(ce)return NextResponse.json({error:ce},{status:400})}
 const codFeeMinor=toMarketMinor(codFeeFor(cod,paymentMethod),market);
 const codFee=minorToMajor(codFeeMinor,market.currency);
 const tipMinor=tipMinorFor(co,d,subtotalMinor-discountMinor);
 const tip=minorToMajor(tipMinor,market.currency);
 const giftWrapMinor=d.giftWrap&&co.giftWrapEnabled?toMarketMinor(co.giftWrapFee,market):0;
 const giftWrapFee=minorToMajor(giftWrapMinor,market.currency);
 let totalMinor=Math.max(0,subtotalMinor-discountMinor+shippingMinor+taxAddedMinor+codFeeMinor+tipMinor+giftWrapMinor);
 let giftUsed=0;let giftMinorTotal=0;const giftCodes=[...new Set([d.giftCardCode,...(d.giftCardCodes||[])].map(normalizeGiftCode).filter(Boolean))].slice(0,10);
 const giftCode=giftCodes[0]||'';const giftApplied:any[]=[];
 for(const gc of giftCodes){
   const card=await prisma.giftCard.findFirst({where:{storeId:store.id,code:gc,active:true}});
   if(!card||card.balance<=0||isExpired(card))return NextResponse.json({error:'Gift card is not valid.'},{status:400});
   const giftMinor=Math.min(toMarketMinor(card.balance,market),totalMinor);
   const used=minorToMajor(giftMinor,market.currency);
   const base=Math.min(card.balance,giftMinor/((market.exchangeRate||1)*10**exp));
   giftApplied.push({card,code:gc,used,base,remainingBalance:Math.round((card.balance-base)*100)/100});
   giftUsed=Math.round((giftUsed+used)*100)/100;totalMinor-=giftMinor;giftMinorTotal+=giftMinor;
 }
 // Exact-total invariant: every displayed line, in minor units, once.
 if(totalMinor!==Math.max(0,subtotalMinor-discountMinor+shippingMinor+taxAddedMinor+codFeeMinor+tipMinor+giftWrapMinor-giftMinorTotal))
   return NextResponse.json({error:'Checkout total could not be verified. Refresh and try again.'},{status:500});
 const total=minorToMajor(totalMinor,market.currency);
 const subtotalMarket=minorToMajor(subtotalMinor,market.currency);
 const discountMarket=minorToMajor(discountMinor,market.currency);
 // Signature includes variant + price: ordering a different variant (same price/qty/total)
 // within the window is a new order, not a duplicate of the previous one.
 const sig=lines.map(l=>l.productId+':'+l.variant+':'+minorToMajor(toMarketMinor(l.price,market),market.currency)+':'+l.quantity).sort().join(',');
 const dup=d.idempotencyKey?null:await prisma.order.findFirst({where:{storeId:store.id,email:d.email.toLowerCase(),phone:d.phone,total,paymentMethod,status:{notIn:['cancelled','refunded','returned']},createdAt:{gte:new Date(Date.now()-120_000)}},include:{items:true},orderBy:{createdAt:'desc'}});
 if(dup&&dup.items.map(i=>(i.productId||'')+':'+i.variant+':'+i.price+':'+i.quantity).sort().join(',')===sig)
   return NextResponse.json({ok:true,number:dup.number,total:dup.total,paymentMethod,duplicate:true});
 const risk=await assessCheckoutRisk(store.id,{email:d.email,phone:d.phone,total,paymentMethod,createdAt:new Date()}).catch(()=>null);
 const customer=await prisma.customer.upsert({where:{storeId_email:{storeId:store.id,email:d.email.toLowerCase()}},update:{name:d.name,phone:d.phone,address:d.address,city:d.city},create:{storeId:store.id,name:d.name,email:d.email.toLowerCase(),phone:d.phone,address:d.address,city:d.city}});
 const number='SV-'+Date.now().toString(36).toUpperCase()+randomBytes(3).toString('hex').toUpperCase();
 let redirectUrl='';let paymentRef='';let paymentForm:any=null;
 const onlineMethod=['stripe','safepay','payfast'].includes(paymentMethod);
 if(onlineMethod){
   const conn=await getConnection(store.id,paymentMethod);
   if(!conn)return NextResponse.json({error:'Online payment is not connected yet.'},{status:400});
   const creds=conn.creds;
   const origin=new URL(req.url).origin;
   // On the store's own verified domain the return URLs are clean paths;
   // /s/<slug> would leak the platform address (parity 17 B17).
   const reqHost=new URL(req.url).hostname.toLowerCase();
   const cd=String(settings.customDomain||'').toLowerCase();
   const twin=cd.split('.').length===2?'www.'+cd:(cd.startsWith('www.')?cd.slice(4):'');
   const onCustomDomain=Boolean(cd)&&(reqHost===cd||reqHost===twin)&&['verified','live'].includes(String(settings.domainStatus||''));
   const base=onCustomDomain?origin:`${origin}/s/${slug}`;
   const successUrl=`${base}/confirmation?order=${number}&total=${total}&pay=${paymentMethod}`;
   const cancelUrl=`${base}/checkout`;
   if(paymentMethod==='stripe'){
     const session=await createStripeCheckoutSession({secretKey:creds.secretKey,amountMinor:totalMinor,
       currency:market.currency,orderNumber:number,storeSlug:slug,storeName:store.name,
       customerEmail:d.email.toLowerCase(),successUrl,cancelUrl});
     if('error' in session)return NextResponse.json({error:session.error},{status:400});
     redirectUrl=session.url;paymentRef=session.id;
   }else if(paymentMethod==='safepay'){
     const session=await createSafepayCheckout({apiKey:creds.apiKey,secretKey:creds.secretKey,mode:conn.mode,
       amountMinor:totalMinor,currency:market.currency,orderId:number,
       metadata:{store_slug:slug},successUrl,cancelUrl});
     if('error' in session)return NextResponse.json({error:session.error},{status:400});
     redirectUrl=session.url;paymentRef=session.tracker;
   }else{
     const form=await createPayFastCheckout({merchantId:creds.merchantId,merchantName:creds.merchantName,
       securedKey:creds.securedKey,mode:conn.mode,amountMinor:totalMinor,basketId:number,
       email:d.email.toLowerCase(),phone:d.phone,successUrl,failureUrl:cancelUrl,
       ipnUrl:`${origin}/api/webhooks/payments/payfast`,description:`${store.name} order ${number}`});
     if('error' in form)return NextResponse.json({error:form.error},{status:400});
     paymentForm=form;paymentRef=number;
   }
 }
 let order:any;
 try{order=await prisma.$transaction(async(tx)=>{
   // Conditional decrements: concurrent checkouts cannot oversell stock, reuse a capped discount, or overdraw a gift card
   for(const l of lines){
     if(l.variantId){if(l.trackStock!==false){const allowBack=String(l.backorder||'').startsWith('allow');
         if(allowBack){const r=await tx.variant.updateMany({where:{id:l.variantId},data:{stock:{decrement:l.quantity}}});if(r.count===0)throw new Error('STOCK:'+l.title);}
         else{ // oversell guard + location levels + history, one transaction
          const prod=await tx.product.findFirst({where:{id:l.productId,storeId:store.id},include:{variants:true}});
          const variant=prod?.variants.find((v:any)=>v.id===l.variantId);
          if(!prod||!variant||variant.stock<l.quantity)throw new Error('STOCK:'+l.title);
          try{await adjustStock(tx,{store,product:prod,variant,delta:-l.quantity,reason:'order',refType:'order',actor:'checkout'});}
          catch(e:any){if(e instanceof InvError)throw new Error('STOCK:'+l.title);throw e;}}}
       const vars=await tx.variant.findMany({where:{productId:l.productId},select:{stock:true,trackStock:true,active:true}});await tx.product.update({where:{id:l.productId},data:{stock:vars.filter((v:any)=>v.active!==false&&v.trackStock!==false).reduce((s:number,v:any)=>s+Math.max(0,v.stock),0)}});}
     else{const r=await tx.product.updateMany({where:{id:l.productId,stock:{gte:l.quantity}},data:{stock:{decrement:l.quantity}}});if(r.count===0)throw new Error('STOCK:'+l.title)}
   }
   // Consume each applied discount by id (automatic ones have no code);
   // re-check window/active inside the tx, usage cap via increment-then-check.
   for(const a of resolved.applied){
     const did=(a.discount as any).id as string;
     const fresh=await tx.discount.findFirst({where:{id:did,storeId:store.id,active:true}});
     if(!fresh||isExpired(fresh)||(fresh.startsAt&&fresh.startsAt>new Date()))throw new Error('DISCOUNT');
     const r=await tx.discount.updateMany({where:{id:did,storeId:store.id,active:true},data:{usedCount:{increment:1}}});
     if(r.count===0)throw new Error('DISCOUNT');
     const after=await tx.discount.findFirst({where:{id:did}});
     if(after?.usageLimit&&after.usedCount>after.usageLimit)throw new Error('DISCOUNT');
     if(after?.perCustomerLimit!=null){
       // Serialize same customer+discount checkouts, then recount in-tx so
       // concurrent orders cannot both pass the per-customer limit.
       if(String(process.env.DATABASE_URL||'').startsWith('postgres'))
         await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${did+':'+emailLc}))`;
       const prior=await tx.discountRedemption.count({where:{discountId:did,OR:[{email:emailLc},...(d.phone?[{phone:d.phone}]:[])]}});
       if(prior>=after.perCustomerLimit)throw new Error('DISCOUNT');
     }
   }
   for(const g of giftApplied){if(g.base>0){const r=await tx.giftCard.updateMany({where:{id:g.card.id,storeId:store.id,active:true,balance:{gte:g.base}},data:{balance:{decrement:g.base}}});if(r.count===0)throw new Error('GIFT')}}
   const created=await tx.order.create({data:{storeId:store.id,customerId:customer.id,number,email:d.email.toLowerCase(),name:d.name,phone:d.phone,address:d.company?`${d.company}, ${d.address}`:d.address,city:d.city,province:d.province,postalCode:d.postalCode,shippingMethod:shipOpt.kind,shippingZone:shipOpt.zoneName||'',shippingRate:shipOpt.rateName||'',deliveryEstimate:shipOpt.estimate||'',pickupLocation:shipOpt.pickupLocation||'',taxRate:taxQuote.rate,taxLabel:taxQuote.label,taxInclusive:taxQuote.inclusive,subtotal:subtotalMarket,discount:discountMarket+giftUsed,promoDiscount:discountMarket,shippingDiscount:shippingDiscountMarket,giftCardAmount:giftUsed,shipping,tax,total,currency:market.currency,marketCountry:market.country,paymentStatus:onlineMethod?'awaiting_payment':'pending',discountCode:(resolved.applied.find(a=>(a.discount as any).code)?.discount as any)?.code||'',giftCardCode:giftCode,paidMinor:totalMinor+giftMinorTotal,giftCardMinor:giftMinorTotal,codFee,tip,tipMinor,giftWrap:!!(d.giftWrap&&co.giftWrapEnabled),giftWrapFee,giftMessage:co.giftMessageEnabled?d.giftMessage.trim():'',checkoutKey:d.idempotencyKey||null,paymentRef,note:[co.showOrderNote?d.note.trim():'',co.showCartNote&&d.cartNote.trim()&&d.cartNote.trim()!==d.note.trim()?`Cart note: ${d.cartNote.trim()}`:'',co.marketingOptInEnabled?(d.marketingOptIn?'Marketing opt-in: yes':'Marketing opt-in: no'):'',...resolved.applied.filter(a=>(a.discount as any).method==='automatic').map(a=>`[Discount: ${discountTitle(a.discount as any)}]`)].filter(Boolean).join(' '),paymentMethod,items:{create:lines.map(({variantId,collectionId,compareAt,weightKg,requiresShipping,...l})=>({...l,price:minorToMajor(toMarketMinor(l.price,market),market.currency)}))},
     orderDiscounts:{create:resolved.applied.map(a=>({discountId:(a.discount as any).id,code:(a.discount as any).code||'',title:discountTitle(a.discount as any),kind:(a.discount as any).kind||'order',amount:minorToMajor(toMarketMinor(a.amount,market),market.currency),shippingAmount:minorToMajor(toMarketMinor(a.shippingAmount,market),market.currency)}))},orderGiftCards:{create:giftApplied.map(g=>({giftCardId:g.card.id,code:g.code,amount:g.used,baseAmount:g.base}))}} as any});
   for(const a of resolved.applied)
     await tx.discountRedemption.create({data:{storeId:store.id,discountId:(a.discount as any).id,orderId:created.id,email:emailLc,phone:d.phone,amount:a.amount+a.shippingAmount}});
   for(const g of giftApplied){if(g.base<=0)continue;
     const fresh=await tx.giftCard.findFirst({where:{id:g.card.id},select:{balance:true}});
     await tx.giftCardLedger.create({data:{storeId:store.id,giftCardId:g.card.id,orderId:created.id,delta:-g.base,balanceAfter:fresh?Math.round(fresh.balance*100)/100:g.remainingBalance,reason:'redeem',note:number}});}
   return created;
 })}catch(e:any){
   if(d.idempotencyKey&&(e.code==='P2002'||/checkoutKey/.test(e.message||''))){
     const prior=await prisma.order.findFirst({where:{storeId:store.id,checkoutKey:d.idempotencyKey} as any,select:{number:true,total:true,paymentMethod:true,currency:true} as any}).catch(()=>null);
     if(prior)return NextResponse.json({ok:true,number:(prior as any).number,total:(prior as any).total,paymentMethod:(prior as any).paymentMethod,currency:(prior as any).currency,duplicate:true,idempotentReplay:true});
   }
   if(e.message?.startsWith('STOCK:'))return NextResponse.json({error:`Not enough stock for ${e.message.slice(6)}.`},{status:400});
   if(e.message==='DISCOUNT')return NextResponse.json({error:'Discount code is not valid.'},{status:400});
   if(e.message==='GIFT')return NextResponse.json({error:'Gift card is not valid.'},{status:400});
   throw e;
 }
 if(hasApp(store as any,'loyalty')){const pts=Math.max(1,Math.floor(total/100));
   await prisma.customer.update({where:{id:customer.id},data:{points:{increment:pts}} as any}).catch(()=>{})}
 // Address book (§06 C6): remember the checkout address as default if new,
 // so account + next checkout prefill it. Best-effort, never blocks the order.
 try{
  const existingAddr=await prisma.customerAddress.findFirst({where:{customerId:customer.id,line:d.address,city:d.city}});
  if(!existingAddr){
   await prisma.customerAddress.updateMany({where:{customerId:customer.id},data:{isDefault:false}});
   await prisma.customerAddress.create({data:{customerId:customer.id,label:'Home',name:d.name,phone:d.phone,line:d.address,city:d.city,isDefault:true}});
  }else if(!existingAddr.isDefault){
   await prisma.customerAddress.updateMany({where:{customerId:customer.id},data:{isDefault:false}});
   await prisma.customerAddress.update({where:{id:existingAddr.id},data:{isDefault:true,name:d.name,phone:d.phone}});
  }
 }catch{}
 if(hasApp(store as any,'abandoned'))await prisma.abandonedCart.updateMany({where:{storeId:store.id,email:d.email.toLowerCase()},data:{recovered:true}}).catch(()=>{});
 if(co.marketingOptInEnabled&&d.marketingOptIn){const em=d.email.toLowerCase();
  await prisma.subscriber.upsert({where:{storeId_email:{storeId:store.id,email:em}},update:{status:'subscribed'},create:{storeId:store.id,email:em,status:'subscribed'}}).catch(()=>{});
  await (prisma as any).emailSuppression.deleteMany({where:{storeId:store.id,email:em,reason:'unsubscribe'}}).catch(()=>{});}
 await logActivity(d.email,'order.placed',`${slug} ${number} total=${total}`);
 emitWebhook(store.id,'order.created',orderWebhookData({...order,items:lines})).catch(()=>{});
 // Server-side Meta Purchase; eventId matches browser PurchaseEvent so Meta dedupes.
 sendCapiEvent(settings,{eventName:'Purchase',eventId:'purchase-'+number,value:total,currency:market.currency,email:d.email,phone:d.phone,contentIds:lines.map((l:any)=>String(l.productId)),orderId:number}).catch(()=>{});
 const notif=notificationsFromSettings(settings);
 if(notif.orderConfirmation)await sendStoreTemplate(store,'order_confirmation',d.email,{customer_name:d.name,order_number:number,order_total:`${market.currency} ${total}`,payment_method:paymentLabel(paymentMethod),payment_instructions:paymentMethod==='bank_transfer'&&settings.bankDetails?`Please transfer to:\n${String(settings.bankDetails)}`:'',delivery_instructions:shipOpt.kind==='pickup'?`Pickup: ${shipOpt.pickupLocation}${shipOpt.estimate?` — ${shipOpt.estimate}`:''}${shipOpt.info?`\n${shipOpt.info}`:''}`:shipOpt.rateName?`${shipOpt.kind==='local'?'Local delivery':'Delivery'}: ${shipOpt.rateName}${shipOpt.estimate?` — ${shipOpt.estimate}`:''}${shipOpt.info?`\n${shipOpt.info}`:''}`:''}).catch(()=>{});
 if(risk&&risk.level!=='low')await logActivity(d.email,'order.risk',`${slug} ${number} ${risk.level}: ${risk.flags.map(f=>f.code).join(',')}`);
 if(notif.newOrderSeller&&notif.sellerEmail)await sendMail(notif.sellerEmail,`New order ${number} — ${store.name}`,escapeHtml(`Order ${number}: ${market.currency} ${total} (${paymentLabel(paymentMethod)}) from ${d.name}.${risk&&risk.level!=='low'?` Risk check (${risk.level}): ${risk.flags.map(f=>f.label).join('; ')}. Review before dispatch — the order was not blocked automatically.`:''}`),undefined,{storeId:store.id}).then(async(r:any)=>{const{logEmail}=await import('@/lib/store-mail');await logEmail(store.id,'new_order_alert',notif.sellerEmail,`New order ${number} — ${store.name}`,r?.dev?'dev':'sent')}).catch(async(e:any)=>{const{logEmail}=await import('@/lib/store-mail');await logEmail(store.id,'new_order_alert',notif.sellerEmail,`New order ${number} — ${store.name}`,'failed',e?.message||'')});
 return NextResponse.json({ok:true,number,total,totalMinor,discount:discountMarket,shippingDiscount:shippingDiscountMarket,appliedDiscounts:resolved.applied.map(x=>({code:(x.discount as any).code||'',title:discountTitle(x.discount as any),automatic:(x.discount as any).method==='automatic',amount:x.amount,shippingAmount:x.shippingAmount})),droppedDiscounts:resolved.dropped.filter(x=>codes.includes((x.discount as any).code)).map(x=>({code:(x.discount as any).code,reason:x.reason,message:x.message})),giftCards:giftApplied.map(g=>({code:g.code,applied:g.used,remainingBalance:g.remainingBalance})),giftCardAmount:giftUsed,tip,tipMinor,giftWrap:!!(d.giftWrap&&co.giftWrapEnabled),giftWrapFee,giftMessage:co.giftMessageEnabled?d.giftMessage.trim():'',subtotal:subtotalMarket,currency:market.currency,marketCountry:market.country,redirectUrl:redirectUrl||undefined,paymentForm:paymentForm||undefined,paymentMethod,codFee,tax,taxLabel:taxQuote.label,taxRate:taxQuote.rate,taxInclusive:taxQuote.inclusive,shipping,shippingMethod:shipOpt.kind,shippingZone:shipQuote.zoneName,shippingRate:shipQuote.rateName,deliveryEstimate:shipQuote.estimate,pickupLocation:shipOpt.pickupLocation||'',thankYouMessage:co.thankYouMessage});
}
