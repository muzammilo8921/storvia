
import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {makeOrderProof} from '@/lib/order-proof';
import {isPurchasable} from '@/lib/product-options';import {parseJSON,defaultSettings,escapeHtml} from '@/lib/utils';import {sendMail} from '@/lib/mailer';import {logActivity} from '@/lib/auth';import {sharedRateLimited} from '@/lib/auth-guard';import {trustedClientIp} from '@/lib/auth-edge';import {assessCheckoutRisk,normalizePhone,phoneCandidatePatterns} from '@/lib/fraud';import {hasApp} from '@/lib/apps';import {randomBytes,createHash} from 'node:crypto';import {paymentLabel} from '@/lib/checkout-payment';import {marketsFromSettings,marketForCountry,deliveryCountryMismatch,methodAvailability,toMarketMinor,minorToMajor,currencyExponent,countryName} from '@/lib/markets';import {connectedProviderIds} from '@/lib/payment-connections';
import {createPaymentSessionForOrder,releaseOrderReservation,releaseExpiredReservations,reservationExpiresAt,isReservationExpired} from '@/lib/payment-reservation';import {notificationsFromSettings} from '@/lib/notifications-settings';import {pickOption,normalizeZones,normalizePickupLocations} from '@/lib/shipping-zones';import {shippingOptionsFor,optionFeeMinor} from '@/lib/checkout-shipping';import {sendStoreTemplate} from '@/lib/email-templates';import {normalizeCodSettings,codEligibilityError,codFeeFor} from '@/lib/cod-settings';import {computeTax,taxSettingsForMarket} from '@/lib/tax-settings';import {parseCheckoutSettings,validateCheckoutSubmission,tipMinorFor,perItemCapExceeded} from '@/lib/checkout-settings';import {normalizeCode,isExpired,resolveDiscounts,discountTitle,discountScope} from '@/lib/discounts';
import {discountIdentityContext,discountIdentityLockKeys} from '@/lib/discount-identity';
import {canonicalEmailIdentity,emailCandidateWhere,sameEmailIdentity} from '@/lib/email-identity';
import {findCandidate} from '@/lib/candidate-scan'; // dec29-next68 paged candidate scan
import {normalizeGiftCode,planGiftSpend} from '@/lib/gift-cards';import {assertStoreSellable} from '@/lib/tenant';
import {emitWebhook,orderWebhookData,customerWebhookData} from '@/lib/webhooks-out';import {sendPurchaseCapiForPaidOrder} from '@/lib/meta-pixel';import {liveProductWhere} from '@/lib/products';import {adjustStock,InvError} from '@/lib/inventory-service';
import {loyaltyEnabled,loyaltyConfig,quoteRedemption,redeemPoints,earnPointsTx,pointsForAmount} from '@/lib/loyalty';
import {normalizeKind,isVirtualKind,isPreorder,preorderSplit,planPrice,planLinePrice,intervalLabel} from '@/lib/product-types';
import {bundleComponents,activeMembership,recordCheckoutPurchases,sellingPlanTrialUsed,claimSellingPlanTrial,releaseSellingPlanTrialClaims} from '@/lib/product-types-server';
import {getCustomerSession} from '@/lib/customer-account';import {memberDiscountFor,eligibleDiscountFromAllocations} from '@/lib/member-discount';
import {jsonRoute,safeErrorMessage} from '@/lib/api-error'; // dec30-next94
import {readTextCapped} from '@/lib/capped-body';
import {badNumericValue,parseStrictNumber} from '@/lib/validation';
import {neutralizeNoteMarkers,stripDisplaySpoofChars} from '@/lib/sanitize'; // dec30-next85
// dec31-next142: haden saved-address source jitni (naam 120/phone 40/city 120) — default address prefill checkout par rukta tha
const S=z.object({name:z.string().min(2).max(120),email:z.string().max(200).optional().default(''),phone:z.string().max(40).optional().default(''),company:z.string().max(120).optional().default(''),termsAccepted:z.boolean().optional(),marketingOptIn:z.boolean().optional(),address:z.string().max(500).optional().default(''),city:z.string().max(120).optional().default(''),province:z.string().max(100).optional().default(''),postalCode:z.string().max(20).optional().default(''),country:z.string().max(100).optional().default(''),shippingOptionId:z.string().max(160).optional().default(''),note:z.string().max(500).optional().default(''),cartNote:z.string().max(500).optional().default(''),idempotencyKey:z.string().min(8).max(100).regex(/^[A-Za-z0-9_-]+$/).optional(),tipPercent:z.number().int().min(0).max(100).optional().default(0),tipCustomMinor:z.number().int().min(0).max(100000000).optional().default(0),giftWrap:z.boolean().optional().default(false),giftMessage:z.string().max(300).optional().default(''),
 discountCode:z.string().max(50).optional().default(''),discountCodes:z.array(z.string().max(50)).max(5).optional().default([]),giftCardCode:z.string().max(50).optional().default(''),loyaltyPoints:z.number().int().min(0).max(1000000).optional().default(0),giftCardCodes:z.array(z.string().max(50)).max(10).optional().default([]),paymentMethod:z.enum(['cod','bank_transfer','safepay','payfast','jazzcash','easypaisa','raast','stripe']).optional(),marketCountry:z.string().max(2).optional().default(''),
 items:z.array(z.object({productId:z.string().min(1).max(100),variantId:z.string().min(1).max(100).optional(),sellingPlanId:z.string().max(100).optional(),quantity:z.number().int().min(1).max(99)})).min(1).max(50)});
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 // Hard body cap BEFORE buffering/parsing: zod field caps only run after
 // req.json() has already buffered an unbounded body.
 const rawBody=await readTextCapped(req,65536).catch(()=>null);
 if(rawBody===null)return NextResponse.json({error:'Checkout request is too large.'},{status:413});
 let parsedBody:any=null;try{parsedBody=JSON.parse(rawBody)}catch{}
 const store=await prisma.store.findUnique({where:{slug}});if(!store)return NextResponse.json({error:'Store not found'},{status:404});
 await releaseExpiredReservations({storeId:store.id,limit:20}).catch(()=>0);
 const p=S.safeParse(parsedBody);if(!p.success)return NextResponse.json({error:'Check checkout details.'},{status:400});
 const d=p.data;
 // Email-optional COD (human POV): many COD shoppers have no email. No
 // dummy/invented email is ever stored — order.email stays '' and the
 // verified-by-rider mobile is the identity (tracking/returns by phone).
 // Prepaid/online/digital still need a real email for receipts/delivery.
 d.email=String(d.email||'').trim().toLowerCase().replace(/\.+$/,''); // a@gmail.com. = same mailbox: blocked-customer/loyalty/fraud identity must not split on the dot
 if(d.email&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email))
  return NextResponse.json({error:'Email theek likhein, ya COD par email khaali chhor dein.'},{status:400});
 if(!d.email&&d.paymentMethod!=='cod')
  return NextResponse.json({error:'Is payment method ke liye email chahiye. Cash on Delivery par email ke baghair order ho sakta hai — sirf mobile number dein.'},{status:400});
 const identity=(d.email?canonicalEmailIdentity(d.email):'')||('phone:'+normalizePhone(d.phone)); // dec29-next56: alias spellings = one rate bucket; 03xx/+923xx/00923xx = one bucket
 const settings={...defaultSettings,...parseJSON<any>(store.settings,{})};
 // dec29-next58: non-string bankDetails/currency manufactured
 // "[object Object]" bank instructions + a bankReady=true gate.
 if(typeof settings.bankDetails!=='string')settings.bankDetails='';
 if(typeof settings.currency!=='string'||!settings.currency.trim())settings.currency='Rs';
 // Loyalty points and membership benefits are spendable value keyed by email:
 // a bare checkout email proves nothing (anyone who knows a member's email
 // could spend their points / take their discount). Both require the
 // signed-in customer session for THIS store matching the checkout email.
 const custSession=await getCustomerSession(store.id).catch(()=>null);
 const emailVerified=!!custSession&&!!d.email&&custSession.email.toLowerCase()===d.email;
 // Rate-limit, blocked-customer and sellable checks run BEFORE any
 // idempotent replay: a replay issues a confirmation proof + payment
 // retry token, so it must not bypass them.
 // Per email+IP strict bucket + higher per-email global cap: spamming a
 // victim's email from one IP cannot lock that email out everywhere,
 // while distributed abuse of one email still hits a ceiling.
 if(await sharedRateLimited(req,'checkout:'+slug,identity+'|'+trustedClientIp(req.headers),10,3600_000)
  ||await sharedRateLimited(req,'checkout-email:'+slug,identity,30,3600_000))
  return NextResponse.json({error:'Too many orders. Try later.'},{status:429});
 // Seller-blocked customer (fraud blocklist): no new orders under that email.
 // Legacy dotted blocked row (a@gmail.com.) is the same mailbox: the
 // plain unique lookup missed it and the blocked customer ordered.
 // dec29-next56: alias spelling (a.b+tag@gmail.com) is the same mailbox
 // as the blocked ab@gmail.com row, whichever spelling was stored first:
 // candidate fetch + exact canonical compare (lib/email-identity.ts).
 // dec29-next68: paged — take:200 truncation let a blocked customer
 // order once candidate rows flooded past the cap. Truncated = blocked.
 const blockedScan=d.email?await findCandidate((skip,take)=>prisma.customer.findMany({where:{storeId:store.id,status:'blocked',OR:emailCandidateWhere(d.email)},select:{email:true} as any,orderBy:{id:'asc'},skip,take}),(r:any)=>sameEmailIdentity(r.email,d.email)):{row:null,truncated:false};
 if(blockedScan.row||blockedScan.truncated)return NextResponse.json({error:'This store cannot accept your order. Contact the store.'},{status:403});
 // Blocklist is by person, not inbox: email-optional COD (or a fresh
 // email) with the blocked customer's mobile must not walk around it.
 // Grouping-pattern candidate query + exact normalized compare
 // (03xx == +923xx), no fuzzy hit. dec29-next55: the old last-9 contains
 // never fetched a blocked row stored dashed ("0300-1234567"), so the
 // blocked customer ordered plain under a fresh email.
 const blockedPhone=normalizePhone(d.phone);
 if(blockedPhone.length>=10){
  // No .catch(()=>[]): a failed blocklist lookup read as "nobody
  // blocked" and a blocked customer ordered under a fresh email.
  const phoneScan=await findCandidate((skip,take)=>prisma.customer.findMany({where:{storeId:store.id,status:'blocked',
   OR:phoneCandidatePatterns(blockedPhone).map(p=>({phone:{contains:p}}))},select:{phone:true},orderBy:{id:'asc'},skip,take} as any),
   (r:any)=>normalizePhone(r.phone)===blockedPhone);
  if(phoneScan.row||phoneScan.truncated)
   return NextResponse.json({error:'This store cannot accept your order. Contact the store.'},{status:403});
 }
 const sellable=assertStoreSellable(store as any,settings);
 if(!sellable.ok)return NextResponse.json({error:sellable.error},{status:sellable.status});
 // Idempotency (parity A4): a retried submit (double-tap, network retry,
 // refresh) with the same key returns the original order — no second stock
 // decrement, discount/gift consumption, or duplicate charge.
 // The raw key is a bearer credential for that replay, so it is never
 // stored: only a store-namespaced hash is persisted (a leaked order row /
 // dashboard / export cannot be replayed, and the same raw key in another
 // store can never collide). Legacy plaintext rows are still matched so
 // in-flight retries of pre-hash orders keep working.
 // Full-payload fingerprint: every order-shaping field (identity, address,
 // shipping choice, discount/gift codes, loyalty, tip, gift wrap, market/
 // currency selector, payment method, exact cart) is hashed into the stored
 // key, so the same key with ANY of those changed is a conflict, never a
 // replay that mints a confirmation proof / payment-retry token. Total and
 // currency are server-derived from these inputs + store settings, and the
 // replay returns the ORIGINAL total/currency, never a repriced one.
 const normStr=(v:any)=>String(v||'').trim().replace(/\s+/g,' ');
 const mergedItems=new Map<string,number>();
 for(const i of d.items){const k=[i.productId,i.variantId||'',i.sellingPlanId||''].join(':');
  mergedItems.set(k,(mergedItems.get(k)||0)+i.quantity)}
 const fingerprintOf=(phone:string)=>createHash('sha256').update(JSON.stringify({
  name:normStr(d.name),email:d.email,
  phone,company:normStr(d.company),
  address:normStr(d.address),city:normStr(d.city),province:normStr(d.province),
  postalCode:normStr(d.postalCode),country:normStr(d.country),
  shippingOptionId:d.shippingOptionId||'',note:d.note.trim(),cartNote:d.cartNote.trim(),
  termsAccepted:!!d.termsAccepted,marketingOptIn:!!d.marketingOptIn,
  tipPercent:d.tipPercent,tipCustomMinor:d.tipCustomMinor,
  giftWrap:!!d.giftWrap,giftMessage:d.giftMessage.trim(),
  discountCodes:[...new Set([d.discountCode,...(d.discountCodes||[])].map(normalizeCode).filter(Boolean))].sort(),
  giftCardCodes:[...new Set([d.giftCardCode,...(d.giftCardCodes||[])].map(normalizeGiftCode).filter(Boolean))].sort(),
  loyaltyPoints:d.loyaltyPoints,paymentMethod:d.paymentMethod||'',
  marketCountry:(d.marketCountry||'').toUpperCase(),
  items:[...mergedItems.entries()].sort(),
 })).digest('hex');
 // Phone is normalized in the fingerprint (03xx == +923xx): a retry
 // whose autofill reformatted the mobile is the same checkout, not a
 // 409 conflict that pushes the shopper into a duplicate order. The
 // pre-normalization fingerprint is still accepted on replay below
 // (and migrated), so in-flight orders keep replaying.
 const checkoutFingerprint=fingerprintOf(normalizePhone(d.phone));
 const legacyCheckoutFingerprint=fingerprintOf(String(d.phone||'').replace(/\D/g,''));
 const checkoutKeyHash=d.idempotencyKey
  ?createHash('sha256').update(store.id+':'+d.idempotencyKey).digest('hex'):null;
 const storedCheckoutKey=checkoutKeyHash
  ?'ck2:'+checkoutKeyHash+':'+checkoutFingerprint:null;
 const findPriorByKey=async()=>storedCheckoutKey
  ?prisma.order.findFirst({where:{storeId:store.id,OR:[
    {checkoutKey:{startsWith:'ck2:'+checkoutKeyHash+':'}},
    // Legacy rows: hashed key without fingerprint, or pre-hash plaintext.
    {checkoutKey:{in:['ck:'+checkoutKeyHash,d.idempotencyKey as string]}}]} as any,
    // Full applied discount/gift sets: legacy binding below must compare
    // every code, not just the first one mirrored onto the order row.
    include:{items:true,orderDiscounts:{select:{code:true}},
     orderGiftCards:{select:{code:true}}}})
  :null;
 // Replay binding: key + email alone is not enough (emails are not
 // secret). The retry must also match the original phone (when the order
 // has one), payment method (when specified) and exact cart
 // (product + variant + quantity). A different cart under the same key is
 // a conflict, never a replay of the original order. Every mismatch gets
 // the same generic 409 — no order number, proof or retry token leaks.
 const replayConflict=()=>NextResponse.json(
  {error:'This checkout key was already used. Start a new checkout.'},{status:409});
 const replayResponse=async(prior:any):Promise<NextResponse>=>{
  const priorKey=String(prior.checkoutKey||'');
  if(priorKey.startsWith('ck2:')){
   // Fingerprint must match exactly (discount/gift/shipping/address/
   // market/total-shaping fields included) — see checkoutFingerprint.
   // Legacy raw-digit phone fingerprint accepted once, then migrated
   // to the normalized form by the update below.
   if(priorKey!==storedCheckoutKey
    &&priorKey!=='ck2:'+checkoutKeyHash+':'+legacyCheckoutFingerprint)
    return replayConflict();
  }else{
   // Legacy row (no fingerprint): bind every stored order field the
   // payload can be checked against before minting proof/retry token.
   const disc=[...new Set([d.discountCode,...(d.discountCodes||[])].map(normalizeCode).filter(Boolean))].sort();
   const gift=[...new Set([d.giftCardCode,...(d.giftCardCodes||[])].map(normalizeGiftCode).filter(Boolean))].sort();
   // Exact applied sets (automatic discounts carry no code and are
   // excluded; an entered-but-unapplied code therefore conflicts on a
   // legacy replay — start a new checkout — rather than weakening the
   // binding to "first code only").
   const appliedDisc=[...new Set((prior.orderDiscounts||[])
    .map((x:any)=>normalizeCode(x.code||'')).filter(Boolean))].sort();
   if(prior.discountCode&&!appliedDisc.includes(normalizeCode(prior.discountCode)))
    appliedDisc.push(normalizeCode(prior.discountCode));
   const appliedGift=[...new Set((prior.orderGiftCards||[])
    .map((x:any)=>normalizeGiftCode(x.code||'')).filter(Boolean))].sort();
   if(prior.giftCardCode&&!appliedGift.includes(normalizeGiftCode(prior.giftCardCode)))
    appliedGift.push(normalizeGiftCode(prior.giftCardCode));
   const wantAddress=normStr(d.company?`${d.company}, ${d.address}`:d.address);
   // Market/currency: omission is not a pass. The payload's market (or
   // the store default when omitted) must be the order's market, and
   // that market's currency must be the order's currency — a replay can
   // never re-denominate the original total.
   const replayMarket=marketForCountry(marketsFromSettings(settings),
    d.marketCountry||undefined);
   const marketOk=(prior.marketCountry
    ?replayMarket.country===String(prior.marketCountry).toUpperCase()
     &&(!d.marketCountry||d.marketCountry.toUpperCase()===String(prior.marketCountry).toUpperCase())
     // Country name/code, when supplied, must be that market's country.
     &&(!normStr(d.country)||normStr(d.country)===normStr(countryName(String(prior.marketCountry).toUpperCase()))
        ||normStr(d.country).toUpperCase()===String(prior.marketCountry).toUpperCase())
    :replayMarket.currency===String(prior.currency||'').toUpperCase());
   // Tip: exact minor amount. Percent tips recompute on the stored
   // discounted merchandise subtotal (same base as tipMinorFor).
   const priorTipMinor=Number(prior.tipMinor||0);
   const tipBaseMinor=Math.round(Math.max(0,
    Number(prior.subtotal||0)-Number(prior.promoDiscount||0))
    *10**currencyExponent(String(prior.currency||'PKR')));
   const wantTipMinor=!parseCheckoutSettings(store.settings).tipEnabled?0
    :d.tipPercent>0
    ?Math.round(tipBaseMinor*Math.min(100,d.tipPercent)/100)
    :Math.min(tipBaseMinor,d.tipCustomMinor);
   // Shipping choice: resolve the option id against current zones/
   // pickup locations and bind kind + zone + rate names to the stored
   // snapshot. Empty id only replays a plain ship order (pickOption's
   // default is never pickup/local-by-accident); unknown ids conflict.
   const shipId=d.shippingOptionId||'';
   let shippingOk=false;
   if(!shipId)shippingOk=prior.shippingMethod==='ship';
   else if(shipId==='flat'||shipId==='market'||shipId==='none')
    shippingOk=prior.shippingMethod==='ship'&&!normStr(prior.shippingZone);
   else if(shipId.startsWith('pickup:')){
    const loc=normalizePickupLocations(settings.pickupLocations)
     .find((p:any)=>p.id===shipId.slice(7));
    shippingOk=!!loc&&prior.shippingMethod==='pickup'
     &&normStr(prior.shippingRate)===normStr(loc.name)
     &&normStr(prior.pickupLocation).startsWith(normStr(loc.name));
   }else if(shipId.startsWith('zone:')){
    const [,zoneId,rateId]=shipId.split(':');
    const zone=normalizeZones(settings.shippingZones).find((z:any)=>z.id===zoneId);
    const rate=zone?.rates.find((r:any)=>r.id===rateId);
    shippingOk=!!zone&&!!rate&&prior.shippingMethod===rate.kind
     &&normStr(prior.shippingZone)===normStr(zone.name)
     &&normStr(prior.shippingRate)===normStr(rate.name);
   }
   // Note/cart-note/marketing markers are composed into prior.note;
   // a supplied note must be present verbatim, and a stored marketing
   // marker binds the flag both ways.
   const priorNote=String(prior.note||'');
   const coLegacy=parseCheckoutSettings(store.settings);
   const noteOk=(!coLegacy.showOrderNote||!d.note.trim()||priorNote.includes(neutralizeNoteMarkers(d.note.trim())))
    &&(!coLegacy.showCartNote||!d.cartNote.trim()||priorNote.includes(`Cart note: ${neutralizeNoteMarkers(d.cartNote.trim())}`))
    &&(!priorNote.includes('Marketing opt-in: yes')||d.marketingOptIn===true)
    &&(!priorNote.includes('Marketing opt-in: no')||d.marketingOptIn!==true);
   if(normStr(prior.name)!==normStr(d.name)||normStr(prior.address)!==wantAddress
    ||normStr(prior.city)!==normStr(d.city)||normStr(prior.province)!==normStr(d.province)
    ||normStr(prior.postalCode)!==normStr(d.postalCode)
    ||!marketOk||!shippingOk||!noteOk
    ||JSON.stringify(disc)!==JSON.stringify(appliedDisc.sort())
    ||JSON.stringify(gift)!==JSON.stringify(appliedGift.sort())
    ||Number(prior.loyaltyPointsRedeemed||0)!==d.loyaltyPoints
    ||(!!prior.giftWrap)!==!!d.giftWrap
    ||normStr(prior.giftMessage)!==normStr(d.giftWrap?stripDisplaySpoofChars(d.giftMessage):'')
    ||Math.abs(priorTipMinor-wantTipMinor)>(d.tipPercent>0?1:0)) // ±1 minor: stored major amounts are rounded
    return replayConflict();
  }
  if(String(prior.email||'').toLowerCase()!==d.email)
   return replayConflict();
  // Phone binding (empty must match empty): a short/absent original
  // phone is not a free pass for a different phone to claim the proof.
  // Normalized, so 03xx/+923xx spellings of the same mobile bind.
  if(normalizePhone(prior.phone)!==normalizePhone(d.phone))return replayConflict();
  // Method binding is mandatory: omitting it does not skip the check.
  if(!d.paymentMethod||d.paymentMethod!==prior.paymentMethod)
   return replayConflict();
  const prodIds=[...new Set(d.items.map(i=>i.productId))];
  const prods=await prisma.product.findMany(
   {where:{id:{in:prodIds},storeId:store.id},include:{variants:true}}).catch(()=>[] as any[]);
  const byId=new Map((prods as any[]).map(pr=>[pr.id,pr]));
  const incoming=new Map<string,number>();
  for(const i of d.items){
   const prod:any=byId.get(i.productId);
   if(!prod)return replayConflict(); // bogus/deleted product: not this order
   let title='';
   if(i.variantId){
    const v=prod.variants.find((x:any)=>x.id===i.variantId);
    if(!v)return replayConflict(); // bogus variant: not this order
    title=prod.variants.length>1?v.title:'';
   }else if(prod.variants.length>1)return replayConflict();
   // Selling-plan binding: order items carry no plan id, so the plan is
   // bound via the [Subscription: title interval] note marker written at
   // checkout. A trial/plan cart can never replay a one-time order (or
   // vice versa), and a bogus/mismatched plan id conflicts, never replays.
   let planMark='';
   if(i.sellingPlanId){
    const plan=await (prisma as any).sellingPlan.findFirst(
     {where:{id:i.sellingPlanId,storeId:store.id,productId:prod.id,active:true}}).catch(()=>null);
    if(!plan||(plan.variantId&&plan.variantId!==(i.variantId||prod.variants[0]?.id||'')))
     return replayConflict();
    planMark='plan:'+intervalLabel(plan.interval,plan.intervalCount);
    if(!String(prior.note||'').includes(`[Subscription: ${prod.title} ${intervalLabel(plan.interval,plan.intervalCount)}`))
     return replayConflict();
   }
   const k=i.productId+':'+title+':'+planMark;
   incoming.set(k,(incoming.get(k)||0)+i.quantity);
  }
  const original=new Map<string,number>();
  for(const it of prior.items||[]){
   // Mirror the incoming plan marker from the note (see above).
   const sub=String(prior.note||'').match(
    new RegExp('\\[Subscription: '+String(it.title||'').replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+' ([^,\\]]+)'));
   const k=(it.productId||'')+':'+(it.variant||'')+':'+(sub?'plan:'+sub[1].trim():'');
   original.set(k,(original.get(k)||0)+it.quantity);
  }
  if(incoming.size!==original.size
   ||[...incoming].some(([k,q])=>original.get(k)!==q))
   return replayConflict();
  // Stored-total consistency (both key forms): the fingerprint binds
  // every total-shaping input, but the replayed total/currency come
  // from the order row — if that row's lines no longer sum to its
  // total (tamper / partial edit), mint no proof or retry token for
  // the inconsistent amount. discount = promo + gift (see schema).
  const lineSum=Number(prior.subtotal||0)-Number(prior.discount||0)
   -Number(prior.loyaltyDiscount||0)+Number(prior.shipping||0)
   +(prior.taxInclusive?0:Number(prior.tax||0))+Number(prior.codFee||0)
   +Number(prior.tip||0)+Number(prior.giftWrapFee||0);
  if(!Number.isFinite(lineSum)||Math.abs(Math.max(0,lineSum)-Number(prior.total||0))>0.06)
   return replayConflict();
  // Suspension race: sellable was checked before the (async) binding
  // above; re-read the store default-deny right before minting a
  // proof/retry token so a just-suspended store issues neither.
  const freshStore=await prisma.store.findUnique(
   {where:{id:store.id}}).catch(()=>null);
  // Full sellable gate, not status alone: a store closed/paused/
  // plan-paused since the first check must mint no proof/retry token
  // (the retry route already re-checked this; replay did not).
  if(!freshStore||!assertStoreSellable(freshStore as any).ok)
   return NextResponse.json({error:'This store is temporarily unavailable.'},{status:403});
  const unpaidOnline=['stripe','safepay','payfast'].includes(prior.paymentMethod)
   &&['awaiting_payment','failed'].includes(prior.paymentStatus);
  // Expired/cancelled orders never replay as success (no proof for a dead
  // order). Release the reservation and free the key so the customer can
  // actually order again with the same checkout instead of hitting 410
  // forever.
  // Replay mints a fresh 30-day proof, so it cannot be indefinite: after
  // 30 days the key is dead for proof purposes (start a new checkout).
  if(Date.now()-new Date(prior.createdAt).getTime()>30*86400_000)
   return replayConflict();
  if(['cancelled','refunded','returned','draft'].includes(prior.status)
   ||['expired','refunded'].includes(prior.paymentStatus)
   ||(unpaidOnline&&isReservationExpired(prior))){
   if(unpaidOnline)await releaseOrderReservation(prior.id,'expired').catch(()=>false);
   await prisma.order.updateMany({where:{id:prior.id,
    checkoutKey:priorKey} as any,
    data:{checkoutKey:null} as any}).catch(()=>null);
   return NextResponse.json({ok:false,expired:true,
    error:'That order expired or was cancelled and was released. Please order again.'},{status:410});
  }
  let paymentRetryUrl:string|undefined;
  if(unpaidOnline){
   const {signPaymentRetryToken}=await import('@/lib/payment-connections');
   paymentRetryUrl=`${new URL(req.url).origin}/api/s/${slug}/checkout/retry?order=${encodeURIComponent(prior.number)}&token=${signPaymentRetryToken(slug,prior.number,reservationExpiresAt(prior))}`;
  }
  // Migrate a legacy (hashed-no-fingerprint or plaintext) key to the
  // fingerprinted form on first verified replay: plaintext keys do not
  // survive in the DB once their owner has replayed once.
  if(priorKey!==storedCheckoutKey)
   await prisma.order.updateMany({where:{id:prior.id,checkoutKey:priorKey} as any,
    data:{checkoutKey:storedCheckoutKey} as any}).catch(()=>null);
  // Proof like the first response, so a lost first response still lands
  // on the confirmation page — only after the full binding above matched.
  return NextResponse.json({ok:true,number:prior.number,proof:makeOrderProof(store.id,prior.id),total:prior.total,paymentMethod:prior.paymentMethod,currency:prior.currency,duplicate:true,idempotentReplay:true,paymentRetryUrl,paymentExpiresAt:unpaidOnline?reservationExpiresAt(prior).toISOString():undefined});
 };
 if(d.idempotencyKey){
  // Fail closed: a failed prior-order lookup must never read as "no
  // prior" and create a duplicate — retry with the same key instead.
  let prior:any;
  try{prior=await findPriorByKey()}
  catch{return NextResponse.json(
   {error:'Checkout could not be verified. Retry with the same checkout.'},{status:503})}
  if(prior)return replayResponse(prior);
  // Weak keys (8-char / low-entropy human-chosen) may still REPLAY a
  // legacy order above, but never create a new one: new keys need 16+
  // chars with real entropy (the storefront sends a UUID).
  if(d.idempotencyKey.length<16||new Set(d.idempotencyKey).size<8)
   return NextResponse.json({error:'Idempotency key is too weak. Refresh and try again.'},{status:400});
 }
 const co=parseCheckoutSettings(store.settings);const coErr=validateCheckoutSubmission(co,d);if(coErr)return NextResponse.json({error:coErr},{status:400});
 // Markets: shopper country decides currency/shipping/COD/methods; server
 // recomputes every amount in minor units (client prices never trusted).
 const cfg=marketsFromSettings(settings);
 if(cfg.configured&&d.marketCountry&&!cfg.markets.some(m=>m.country===d.marketCountry.toUpperCase()&&m.active!==false))
   return NextResponse.json({error:`We don't deliver to ${countryName(d.marketCountry.toUpperCase())} yet.`},{status:400});
 const market=marketForCountry(cfg,d.marketCountry||undefined);
 // dec30-next102: delivery country must be the priced market's country
 // (configured markets) — AE pricing with a Pakistan delivery address
 // split tax/shipping/COD/discount-country from where goods go.
 if(deliveryCountryMismatch(cfg,market,d.country))
   return NextResponse.json({error:`Delivery country does not match the selected market (${countryName(market.country)}). Choose your delivery country first.`},{status:400});
 const connected=await connectedProviderIds(store.id).catch(()=>[] as any[]);
 const availability=methodAvailability({businessCountry:cfg.businessCountry,market,connected,bankReady:typeof settings.bankDetails==='string'&&!!settings.bankDetails.trim()});
 let paymentMethod:any=d.paymentMethod;
 if(paymentMethod){const a=availability.find(x=>x.provider===paymentMethod);
   if(!a?.available)return NextResponse.json({error:a?.reason||'Payment method not available.'},{status:400});}
 else{paymentMethod=availability.find(x=>x.available)?.provider;
   if(!paymentMethod)return NextResponse.json({error:'Checkout is closed right now.'},{status:400});}
 // Omitted method resolving to COD gets the same reachable-phone rule
 // validateCheckoutSubmission applies to an explicit COD choice.
 if(paymentMethod==='cod'){const ce=validateCheckoutSubmission(co,{...d,paymentMethod});
  if(ce)return NextResponse.json({error:ce},{status:400})}
 // dec29-next58: do NOT pre-coerce shippingFee/freeShippingOver/
 // taxPercent with Number() here — [] became free shipping, [1] free
 // over Rs 1 and [16] a 16% tax before quoteOptions/computeTax strict
 // guards ever saw the corrupt values. Raw values fail closed there;
 // legit numbers/numeric strings parse strict downstream unchanged.
 // Merge duplicate product/variant lines so per-line stock checks cannot be bypassed by splitting quantity
 const merged=new Map<string,any>();for(const i of d.items){const k=i.productId+':'+(i.variantId||'')+':'+(i.sellingPlanId||'');const m=merged.get(k);if(m)m.quantity+=i.quantity;else merged.set(k,{...i})}
 if([...merged.values()].some((i:any)=>i.quantity>99))return NextResponse.json({error:'Quantity limit is 99 per item.'},{status:400});
 let subtotal=0;const lines:any[]=[];
 for(const item of merged.values()){
   const prod=await prisma.product.findFirst({where:{id:item.productId,storeId:store.id,...liveProductWhere()},include:{variants:true}});
   if(!prod)return NextResponse.json({error:'A product is unavailable.'},{status:400});
   if(!item.variantId&&prod.variants.length>1)return NextResponse.json({error:`Choose a variant for ${prod.title}.`},{status:400});
   const variant=item.variantId?prod.variants.find(v=>v.id===item.variantId):prod.variants[0];
   if(item.variantId&&!variant)return NextResponse.json({error:'A product variant is unavailable.'},{status:400});
   if(variant&&(variant as any).active===false)return NextResponse.json({error:'A product variant is unavailable.'},{status:400});
   const basePrice=variant?variant.price:prod.price;
   const stock=variant?variant.stock:prod.stock;
   if(!Number.isFinite(basePrice)||basePrice<0||!Number.isFinite(stock))return NextResponse.json({error:'A product is unavailable.'},{status:400});
   // Product types: digital/membership never ship or decrement; bundle
   // stock = scarcest component; preorder bypasses stock until release;
   // member-only needs an active membership for the checkout email.
   const kind=normalizeKind((prod as any).kind);const virtual=isVirtualKind(kind);
   if(!d.email&&(virtual||item.sellingPlanId||(prod as any).memberOnly))
     return NextResponse.json({error:`${prod.title} ke liye email chahiye (download / membership / subscription email par milti hai). Baaki cheezein COD par email ke baghair order ho sakti hain.`},{status:400});
   const preorder=isPreorder(prod as any)?{releaseAt:(prod as any).preorderReleaseAt,
     ...preorderSplit(basePrice,(prod as any).preorderDepositPercent)}:null;
   if((prod as any).memberOnly&&!(emailVerified&&await activeMembership(store.id,d.email)))
     return NextResponse.json({error:emailVerified?`${prod.title} is for members only. Join a membership first.`:`${prod.title} is for members only. Sign in with your member account first.`},{status:403});
   let bundleComps:any[]|null=null;
   if(kind==='bundle'){
     bundleComps=await bundleComponents(store.id,prod.id);
     if(!bundleComps.length)return NextResponse.json({error:`${prod.title} bundle has no contents yet.`},{status:400});
     // A members-only component inside a public bundle is still
     // members-only: bundling must not launder the gate.
     if(bundleComps.some((c:any)=>c.memberOnly)&&!(emailVerified&&await activeMembership(store.id,d.email)))
       return NextResponse.json({error:`${prod.title} is for members only. Sign in with your member account first.`},{status:403});
     // dec30-next93: a hidden/scheduled component is not buyable direct,
     // so bundling must not launder it into a sale either (unlisted
     // bundle-only components stay sellable: live flag, lib/product-types-server).
     if(bundleComps.some((c:any)=>c.live===false))
       return NextResponse.json({error:`${prod.title} is unavailable.`},{status:400});
     for(const c of bundleComps)if(c.trackStock&&!(c.backorder==='allow'||c.backorder==='allow_notify')&&c.stock<c.qty*item.quantity)
       return NextResponse.json({error:`Not enough stock for ${prod.title}.`},{status:400});
   }else if(!virtual&&!preorder){
     // Untracked / backorder variants sell past 0; inactive never sells (B13/B14/B19).
     if(variant?!isPurchasable(variant as any,item.quantity):!isPurchasable({stock,trackStock:(prod as any).trackStock,backorder:(prod as any).backorder} as any,item.quantity))return NextResponse.json({error:`Not enough stock for ${prod.title}.`},{status:400}); // dec29-next48: no-variant backorder/untracked bhi sell past 0
   }
   // Selling plan (subscribe & save): server-priced, trial cycle = 0 now.
   let plan:any=null;let price=preorder?preorder.deposit:basePrice;let trialApplied=false;
   if(item.sellingPlanId){
     plan=await (prisma as any).sellingPlan.findFirst({where:{id:item.sellingPlanId,storeId:store.id,productId:prod.id,active:true}}).catch(()=>null);
     if(!plan||(plan.variantId&&plan.variantId!==(variant?.id||'')))
       return NextResponse.json({error:`That subscription plan is not available for ${prod.title}.`},{status:400});
     // dec29-next66: free trial is one-time per mailbox+product — a
     // repeat trial reprices to the paid plan price (subscription
     // stays available). Lookup failure fails closed (no blind 0).
     const trialUsed=plan.trialDays>0
       ?await sellingPlanTrialUsed(store.id,prod.id,d.email).catch(()=>true):false;
     trialApplied=plan.trialDays>0&&!trialUsed;
     price=planLinePrice(basePrice,plan,trialUsed);
   }
   subtotal+=price*item.quantity;
   lines.push({productId:prod.id,variantId:variant?.id,collectionId:prod.collectionId,compareAt:(variant as any)?.compareAt??prod.compareAt,trackStock:!virtual&&!preorder&&kind!=='bundle'&&(variant?(variant as any).trackStock!==false:(prod as any).trackStock!==false),backorder:(variant as any)?.backorder||(prod as any).backorder||'deny',title:prod.title,variant:prod.variants.length>1?(variant?.title||''):'',price,quantity:item.quantity,weightKg:virtual?0:((variant as any)?.weightKg>0?(variant as any).weightKg:((prod as any).weightKg||0)),requiresShipping:!virtual&&(variant as any)?.requiresShipping!==false&&(prod as any).requiresShipping!==false,kind,noStock:virtual||!!preorder||kind==='bundle',bundleComps,sellingPlanId:plan?.id||'',plan,trialApplied,planUnitPrice:plan?planPrice(basePrice,plan.discountPercent):undefined,preorder});
 }
 // dec29-next65: per-item cap on RESOLVED lines — validateCheckoutSubmission
 // aggregates the raw lines, but an omitted variantId (resolves to the
 // default variant above) split against an explicit one, and plan vs
 // one-time lines, were different merge keys, so 99+99 of one variant
 // passed the hard cap and the seller cap alike.
 if(perItemCapExceeded(lines,Math.min(99,co.maxQuantityPerItem)))
  return NextResponse.json({error:`Maximum ${Math.min(99,co.maxQuantityPerItem)} of any one item per order.`},{status:400});
 // Discounts (parity): entered code + automatic discounts through the shared
 // resolveDiscounts engine — startsAt/minQty/maxDiscount/firstOrderOnly/
 // excludeSale/combine all enforced here, same math as the preview endpoint.
 const codes=[...new Set([d.discountCode,...(d.discountCodes||[])].map(normalizeCode).filter(Boolean))].slice(0,5);
 const code=codes[0]||'';
 const emailLc=d.email;
 const [enteredDiscs,automaticDiscs,discIdentity]=await Promise.all([
   codes.length?prisma.discount.findMany({where:{storeId:store.id,code:{in:codes}}}):Promise.resolve([] as any[]),
   // Bounded like the preview endpoint (same window superset + cap, so
   // preview and checkout consider the same automatic candidates).
   prisma.discount.findMany({where:{storeId:store.id,method:'automatic',active:true,
     AND:[{OR:[{startsAt:null},{startsAt:{lte:new Date()}}]},
          {OR:[{expiresAt:null},{expiresAt:{gte:new Date(Date.now()-86400_000)}}]}]},
     orderBy:{createdAt:'desc'},take:500}),
   // First-order / per-customer identity = email OR phone, BOTH matched,
   // phone format-insensitive (03xx == +923xx). Previously first-order
   // checked email XOR phone with a 2-minute recency window and exact
   // phone strings: fresh email + same mobile, reformatted mobile, or a
   // second order inside 2 minutes all read as "first order" again.
   // Shared with the preview endpoint so both always agree.
   discountIdentityContext(prisma,store.id,emailLc,d.phone),
 ]);
 const enteredDisc=(enteredDiscs as any[])[0]||null;
 const discCtx={email:emailLc,phone:d.phone,firstOrder:discIdentity.firstOrder,customerUses:discIdentity.customerUses,country:market.country};
 const discCandidates=[...(enteredDiscs as any[]),...automaticDiscs] as any[];
 let resolved=resolveDiscounts(discCandidates,lines,discCtx);
 for(const c of codes){
   if(resolved.applied.some(a=>(a.discount as any).code===c))continue;
   const drop=resolved.dropped.find(x=>(x.discount as any).code===c);
   if(!(enteredDiscs as any[]).some((x:any)=>x.code===c)||(drop&&drop.reason!=='combine')){
     // Same existence-oracle mask as the preview endpoint: unknown,
     // paused (seeded inactive WELCOME10) and not-yet-started codes
     // answer identically at checkout too.
     const hidden=!drop||['not_found','inactive','not_started','expired','usage_limit'].includes(drop.reason);
     return NextResponse.json({error:hidden?'Discount code is not valid.':drop.message},{status:400});}
 }
 let discount=resolved.merchandiseDiscount;
 // Member pricing: active membership % off non-membership lines, on top of
 // codes/automatics, capped so discount never exceeds the subtotal.
 const member=emailVerified?await activeMembership(store.id,emailLc).catch(()=>null):null;
 let memberDiscount=member?memberDiscountFor(lines,discount,member.plan.discountPercent||0,eligibleDiscountFromAllocations(lines,resolved.applied)):0; // dec30-next87: % on eligible remaining
 discount+=memberDiscount;
 // Corrupt minOrderAmount (incl. []/[0], next51) = minimum lifted.
 if(badNumericValue(settings.minOrderAmount))
   return NextResponse.json({error:'This store is temporarily unavailable.'},{status:403});
 const minOrderAmt=parseStrictNumber(settings.minOrderAmount)??0;
 if(minOrderAmt>0&&subtotal<minOrderAmt)return NextResponse.json({error:`Minimum order is ${minOrderAmt}.`},{status:400});
 const exp=currencyExponent(market.currency);
 const subtotalMinor=lines.reduce((a,l)=>a+toMarketMinor(l.price,market)*l.quantity,0);
 let discountMinor=Math.min(subtotalMinor,toMarketMinor(discount,market));
 // Shipping options (zones/rates/pickup/local, markets merged): customer
 // picks an option id, server re-prices it from DB weight + discounted
 // subtotal. Forged/inapplicable id = error, never a cheaper fee.
 const shipLines=lines.filter((l:any)=>l.requiresShipping);
 const shipOptions=shippingOptionsFor({settings,market,configured:cfg.configured,opts:{
   city:d.city,province:d.province,postalCode:d.postalCode,
   country:countryName(market.country),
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
   memberDiscount=member?memberDiscountFor(lines,resolved.merchandiseDiscount,member.plan.discountPercent||0,eligibleDiscountFromAllocations(lines,resolved.applied)):0;
   discount=resolved.merchandiseDiscount+memberDiscount;discountMinor=Math.min(subtotalMinor,toMarketMinor(discount,market));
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
 const giftWrapMinor=d.giftWrap&&co.giftWrapEnabled&&shipLines.length>0?toMarketMinor(co.giftWrapFee,market):0; // dec29-next53: digital/membership-only par wrap fee nahi (tohfa bandhna hi nahi)
 const giftWrapFee=minorToMajor(giftWrapMinor,market.currency);
 let totalMinor=Math.max(0,subtotalMinor-discountMinor+shippingMinor+taxAddedMinor+codFeeMinor+tipMinor+giftWrapMinor);
 // Loyalty redemption (depth): points are a tender like gift cards, capped
 // by merchant config (% of merchandise subtotal after promo discount),
 // spent atomically inside the order transaction below — never here.
 let loyaltyMinor=0;let loyaltyValue=0;let loyaltyPts=0;let loyaltyEarn=0;
 const loyaltyCfg=loyaltyEnabled(store as any)?loyaltyConfig(store as any):null;
 if(d.loyaltyPoints>0){
   if(!loyaltyCfg)return NextResponse.json({error:'Loyalty points are not enabled for this store.'},{status:400});
   if(!emailVerified)return NextResponse.json({error:'Sign in with your account to spend loyalty points.'},{status:401});
   const existing=await prisma.customer.findUnique({where:{storeId_email:{storeId:store.id,email:d.email}},select:{points:true}}).catch(()=>null);
   const q=quoteRedemption(existing?.points??0,d.loyaltyPoints,Math.max(0,subtotal-discount),loyaltyCfg);
   if(!q.ok)return NextResponse.json({error:q.error},{status:400});
   loyaltyPts=q.points;loyaltyValue=q.value;
   loyaltyMinor=Math.min(totalMinor,toMarketMinor(loyaltyValue,market));
   totalMinor-=loyaltyMinor;
 }
 let giftUsed=0;let giftMinorTotal=0;const giftCodes=[...new Set([d.giftCardCode,...(d.giftCardCodes||[])].map(normalizeGiftCode).filter(Boolean))].slice(0,10);
 const giftCode=giftCodes[0]||'';const giftApplied:any[]=[];
 for(const gc of giftCodes){
   const card=await prisma.giftCard.findFirst({where:{storeId:store.id,code:gc,active:true}});
   if(!card||card.balance<=0||isExpired(card))return NextResponse.json({error:'Gift card is not valid.'},{status:400});
   // dec29-next74: balance is in card.currency (store credit = order
   // currency); treating it as base and multiplying by the market rate
   // manufactured value cross-market. Currency-aware plan, uniform
   // refusal for a card denominated in neither base nor this market.
   const spend=planGiftSpend(card,{baseCurrency:settings.currency,marketCurrency:market.currency,
     exchangeRate:market.exchangeRate,exponent:exp,totalMinor});
   if(!spend.ok)return NextResponse.json({error:'Gift card is not valid.'},{status:400});
   const giftMinor=spend.giftMinor;
   const used=minorToMajor(giftMinor,market.currency);
   const base=spend.debit;
   giftApplied.push({card,code:gc,used,base,remainingBalance:Math.round((card.balance-base)*100)/100});
   giftUsed=Math.round((giftUsed+used)*100)/100;totalMinor-=giftMinor;giftMinorTotal+=giftMinor;
 }
 const giftBaseTotal=giftApplied.reduce((a,g)=>a+(g.base||0),0);
 const loyaltyEarnBase=Math.max(0,subtotal-discount-loyaltyValue-giftBaseTotal);
 if(loyaltyCfg&&emailLc)loyaltyEarn=pointsForAmount(loyaltyEarnBase,loyaltyCfg); // no email = no points account, earn honestly 0
 // Earn is PENDING at checkout: credited only once the order is paid
 // (online webhook / seller confirms bank) or delivered (COD), via
 // awardOrderLoyaltyEarn. Sole exception: already paid in full here
 // (total due 0 by any tender). Unpaid COD/bank/online earn 0 now.
 const loyaltyPaidNow=totalMinor<=0; // paid in full by any tender (gift already debited in-tx; earn base above excludes the gift portion)
 // Exact-total invariant: every displayed line, in minor units, once.
 if(totalMinor!==Math.max(0,subtotalMinor-discountMinor+shippingMinor+taxAddedMinor+codFeeMinor+tipMinor+giftWrapMinor-loyaltyMinor-giftMinorTotal))
   return NextResponse.json({error:'Checkout total could not be verified. Refresh and try again.'},{status:500});
 const total=minorToMajor(totalMinor,market.currency);
 const subtotalMarket=minorToMajor(subtotalMinor,market.currency);
 const discountMarket=minorToMajor(discountMinor,market.currency);
 // Signature includes variant + price: ordering a different variant (same price/qty/total)
 // within the window is a new order, not a duplicate of the previous one.
 const sig=lines.map(l=>l.productId+':'+l.variant+':'+minorToMajor(toMarketMinor(l.price,market),market.currency)+':'+l.quantity).sort().join(',');
 // Phone compared normalized in code (03xx == +923xx): exact-string
 // match let a double-tap whose autofill reformatted the mobile place
 // a second COD order inside the duplicate window.
 const dupCandidates=d.idempotencyKey?[]:await prisma.order.findMany({where:{storeId:store.id,email:d.email,name:d.name,address:d.company?`${d.company}, ${d.address}`:d.address,city:d.city,total,currency:market.currency,paymentMethod,status:{notIn:['cancelled','refunded','returned']},createdAt:{gte:new Date(Date.now()-120_000)}},include:{items:true},orderBy:{createdAt:'desc'},take:10});
 const dup=dupCandidates.find((o:any)=>normalizePhone(o.phone)===normalizePhone(d.phone))||null;
 if(dup&&d.phone.trim().length>=7&&dup.items.map(i=>(i.productId||'')+':'+i.variant+':'+i.price+':'+i.quantity).sort().join(',')===sig){
   // Heuristic duplicate (no idempotency key): email+phone+address+cart
   // knowledge is not a secret, so this returns NO order number, total,
   // proof or retry token — it only stops a second order. Proof is only
   // issued on the fingerprinted key-bound replay or the first response.
   return NextResponse.json({error:d.email?'This order was already placed. Check your email for confirmation.':'Ye order pehle hi ho chuka hai. Order number se track kar lein — dobara order na karein.',duplicate:true},{status:409});
  }
 const risk=await assessCheckoutRisk(store.id,{email:d.email,phone:d.phone,total,paymentMethod,createdAt:new Date()}).catch(()=>null);
 let customer:any=null; // resolved inside the order tx below
 let newCustomer:any=null; // dec31-next141: first-seen profile, for customer.created after commit
 const number='SV-'+Date.now().toString(36).toUpperCase()+randomBytes(3).toString('hex').toUpperCase();
 let redirectUrl='';let paymentForm:any=null;let paymentRetryUrl='';let paymentExpiresAt='';
 const onlineMethod=totalMinor>0&&['stripe','safepay','payfast'].includes(paymentMethod);
 let order:any;
 try{order=await prisma.$transaction(async(tx)=>{
   // Suspension race: assertStoreSellable ran before pricing/validation;
   // re-read status inside the tx so a store suspended in between cannot
   // take the order or move stock (direct decrements bypass the
   // inventory-service gate).
   const freshStore=await tx.store.findUnique({where:{id:store.id}});
   if(!freshStore||!assertStoreSellable(freshStore as any).ok)
    throw new Error('STORE_CLOSED');
   // Same-key race: the stored key now embeds the payload fingerprint, so
   // two concurrent submits with the same key but different payloads have
   // different checkoutKeys and the unique index alone cannot stop both.
   // Serialize on the key hash and re-check for a prior order in-tx.
   if(checkoutKeyHash){
     if(String(process.env.DATABASE_URL||'').startsWith('postgres'))
       await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'checkout-key:'+store.id+':'+checkoutKeyHash}))`;
     const raced=await tx.order.findFirst({where:{storeId:store.id,OR:[
       {checkoutKey:{startsWith:'ck2:'+checkoutKeyHash+':'}},
       {checkoutKey:{in:['ck:'+checkoutKeyHash,d.idempotencyKey as string]}}]} as any,
       select:{id:true}}).catch(()=>null);
     if(raced)throw new Error('CHECKOUT_REPLAY');
   }
   // Customer profile: a bare checkout email proves nothing, so an existing
   // profile is never overwritten unless the signed-in session matches it.
   // Done inside the tx so a failed order leaves no profile changes behind.
   // No email = no invented customer profile; order stands on its phone.
   if(emailLc){
    if(String(process.env.DATABASE_URL||'').startsWith('postgres'))
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'customer:'+store.id+':'+emailLc}))`;
    customer=await tx.customer.findUnique({where:{storeId_email:{storeId:store.id,email:emailLc}}});
    if(!customer){customer=await tx.customer.create({data:{storeId:store.id,name:d.name,email:emailLc,phone:d.phone,address:d.address,city:d.city}});newCustomer=customer}
    else if(emailVerified)customer=await tx.customer.update({where:{id:customer.id},data:{name:d.name,...(d.phone.trim()?{phone:d.phone}:{}),...(d.address.trim()?{address:d.address}:{}),...(d.city.trim()?{city:d.city}:{})}});
   }
   // Conditional decrements: concurrent checkouts cannot oversell stock, reuse a capped discount, or overdraw a gift card
   for(const l of lines){
     if(l.variantId){const fv=await tx.variant.findFirst({where:{id:l.variantId,productId:l.productId},select:{active:true}});
       if(!fv||fv.active===false)throw new Error('STOCK:'+l.title);}
     if(l.bundleComps){for(const c of l.bundleComps){
       if(!c.trackStock||(c.backorder==='allow'||c.backorder==='allow_notify'))continue;
       const need=c.qty*l.quantity;
       if(c.variantId){const r=await tx.variant.updateMany({where:{id:c.variantId,stock:{gte:need}},data:{stock:{decrement:need}}});
         if(r.count===0)throw new Error('STOCK:'+l.title);
         const vars=await tx.variant.findMany({where:{productId:c.componentProductId},select:{stock:true,trackStock:true,active:true}});
         await tx.product.update({where:{id:c.componentProductId},data:{stock:vars.filter((v:any)=>v.active!==false&&v.trackStock!==false).reduce((s2:number,v:any)=>s2+Math.max(0,v.stock),0)}});}
       else{const r=await tx.product.updateMany({where:{id:c.componentProductId,stock:{gte:need}},data:{stock:{decrement:need}}});
         if(r.count===0)throw new Error('STOCK:'+l.title);}
     }continue}
     if(l.noStock)continue;
     if(l.variantId){if(l.trackStock!==false){const allowBack=(l.backorder==='allow'||l.backorder==='allow_notify');
         if(allowBack){const r=await tx.variant.updateMany({where:{id:l.variantId},data:{stock:{decrement:l.quantity}}});if(r.count===0)throw new Error('STOCK:'+l.title);}
         else{ // oversell guard + location levels + history, one transaction
          const prod=await tx.product.findFirst({where:{id:l.productId,storeId:store.id},include:{variants:true}});
          const variant=prod?.variants.find((v:any)=>v.id===l.variantId);
          if(!prod||!variant||(variant as any).active===false||variant.stock<l.quantity)throw new Error('STOCK:'+l.title);
          try{await adjustStock(tx,{store,product:prod,variant,delta:-l.quantity,reason:'order',refType:'order',actor:'checkout'});}
          catch(e:any){if(e instanceof InvError)throw new Error('STOCK:'+l.title);throw e;}}}
       const vars=await tx.variant.findMany({where:{productId:l.productId},select:{stock:true,trackStock:true,active:true}});await tx.product.update({where:{id:l.productId},data:{stock:vars.filter((v:any)=>v.active!==false&&v.trackStock!==false).reduce((s:number,v:any)=>s+Math.max(0,v.stock),0)}});}
     else if(l.trackStock!==false){ // dec29-next48: no-variant backorder sell past 0 (variant mirror), untracked no decrement
       const allowBack=(l.backorder==='allow'||l.backorder==='allow_notify');
       const r=await tx.product.updateMany({where:allowBack?{id:l.productId}:{id:l.productId,stock:{gte:l.quantity}},data:{stock:{decrement:l.quantity}}});if(r.count===0)throw new Error('STOCK:'+l.title)}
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
     if(after?.perCustomerLimit!=null||discountScope(fresh as any).firstOrderOnly){
       // Serialize same-customer checkouts on BOTH identity legs (email
       // and normalized phone — changing only one still serializes), then
       // recount in-tx: concurrent orders cannot both pass a per-customer
       // limit, and two simultaneous "first" orders cannot both take a
       // first-order discount (the pre-tx check alone races).
       if(String(process.env.DATABASE_URL||'').startsWith('postgres'))
         for(const k of discountIdentityLockKeys(store.id,emailLc,d.phone))
           await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${k}))`;
       const idNow=await discountIdentityContext(tx,store.id,emailLc,d.phone);
       if(!idNow.hasIdentity)throw new Error('DISCOUNT');
       if(after?.perCustomerLimit!=null&&(idNow.customerUses?.[did]||0)>=after.perCustomerLimit)
         throw new Error('DISCOUNT');
       if(discountScope(fresh as any).firstOrderOnly&&idNow.firstOrder!==true)
         throw new Error('DISCOUNT');
     }
   }
   for(const g of giftApplied){if(g.base>0){const r=await tx.giftCard.updateMany({where:{id:g.card.id,storeId:store.id,active:true,balance:{gte:g.base},
     // dec29-next74: expiry re-pinned in-tx (discount leg already did):
     // a seller shortening expiry / the clock crossing it between the
     // read above and this decrement must not still spend. Date-only
     // expiry is valid through that day, hence the 1-day grace.
     OR:[{expiresAt:null},{expiresAt:{gte:new Date(Date.now()-86400_000)}}]},
     data:{balance:{decrement:g.base}}});if(r.count===0)throw new Error('GIFT')}}
   if(loyaltyPts>0)await redeemPoints(tx,customer.id,loyaltyPts,{storeId:store.id});
   const created=await tx.order.create({data:{storeId:store.id,customerId:customer?.id||null,number,email:d.email,name:d.name,phone:d.phone,address:d.company?`${d.company}, ${d.address}`:d.address,city:d.city,province:d.province,postalCode:d.postalCode,shippingMethod:shipOpt.kind,shippingZone:shipOpt.zoneName||'',shippingRate:shipOpt.rateName||'',deliveryEstimate:shipOpt.estimate||'',pickupLocation:shipOpt.pickupLocation?(shipOpt.info?`${shipOpt.pickupLocation} — ${shipOpt.info}`:shipOpt.pickupLocation):'',taxRate:taxQuote.rate,taxLabel:taxQuote.label,taxInclusive:taxQuote.inclusive,subtotal:subtotalMarket,discount:discountMarket+giftUsed,promoDiscount:discountMarket,shippingDiscount:shippingDiscountMarket,giftCardAmount:giftUsed,loyaltyPointsRedeemed:loyaltyPts,loyaltyDiscount:minorToMajor(loyaltyMinor,market.currency),loyaltyPointsEarned:loyaltyEarn,shipping,tax,total,currency:market.currency,marketCountry:market.country,paymentStatus:totalMinor<=0?'paid':onlineMethod?'awaiting_payment':'pending',discountCode:(resolved.applied.find(a=>(a.discount as any).code)?.discount as any)?.code||'',giftCardCode:giftCode,paidMinor:totalMinor+giftMinorTotal+loyaltyMinor,giftCardMinor:giftMinorTotal,codFee,tip,tipMinor,giftWrap:!!(d.giftWrap&&co.giftWrapEnabled&&shipLines.length>0),giftWrapFee,giftMessage:co.giftMessageEnabled&&shipLines.length>0?stripDisplaySpoofChars(d.giftMessage.trim()):'',checkoutKey:storedCheckoutKey,paymentRef:'',note:[co.showOrderNote?neutralizeNoteMarkers(d.note.trim()):'',co.showCartNote&&d.cartNote.trim()&&(!co.showOrderNote||d.cartNote.trim()!==d.note.trim())?`Cart note: ${neutralizeNoteMarkers(d.cartNote.trim())}`:'',co.marketingOptInEnabled?(d.marketingOptIn?'Marketing opt-in: yes':'Marketing opt-in: no'):'',...resolved.applied.filter(a=>(a.discount as any).method==='automatic').map(a=>`[Discount: ${discountTitle(a.discount as any)}]`),
     ...(memberDiscount>0?[`[Member discount ${member.plan.name}: -${member.plan.discountPercent}%]`]:[]),
     ...lines.filter((l:any)=>l.plan).map((l:any)=>`[Subscription: ${l.title} ${intervalLabel(l.plan.interval,l.plan.intervalCount)}${l.trialApplied?`, ${l.plan.trialDays}d trial`:''}]`),
     ...lines.filter((l:any)=>l.preorder).map((l:any)=>`[Pre-order: ${l.title} releases ${new Date(l.preorder.releaseAt).toISOString().slice(0,10)}${l.preorder.balance>0?`, balance ${l.preorder.balance*l.quantity} due at release`:''}]`),
     ...lines.filter((l:any)=>l.kind==='digital').map((l:any)=>`[Digital: ${l.title}]`),
     ...lines.filter((l:any)=>l.kind==='bundle').map((l:any)=>`[Bundle: ${l.title} = ${(l.bundleComps||[]).map((c:any)=>`${c.qty}x ${c.title}`).join(', ')}]`),
     ].filter(Boolean).join(' '),paymentMethod,items:{create:lines.map(({variantId,collectionId,compareAt,weightKg,requiresShipping,trackStock,backorder,kind,noStock,bundleComps,sellingPlanId,plan,trialApplied,planUnitPrice,preorder,...l})=>({...l,price:minorToMajor(toMarketMinor(l.price,market),market.currency)}))},
     orderDiscounts:{create:resolved.applied.map(a=>({discountId:(a.discount as any).id,code:(a.discount as any).code||'',title:discountTitle(a.discount as any),kind:(a.discount as any).kind||'order',amount:minorToMajor(toMarketMinor(a.amount,market),market.currency),shippingAmount:minorToMajor(toMarketMinor(a.shippingAmount,market),market.currency)}))},orderGiftCards:{create:giftApplied.map(g=>({giftCardId:g.card.id,code:g.code,amount:g.used,baseAmount:g.base}))}} as any});
   // dec29-next66: claim each priced-as-trial line in THIS tx — a
   // concurrent first trial for the same mailbox+product loses here
   // and retries into the paid price, never a second free cycle.
   for(const l of lines)if(l.trialApplied){
     if(!(await claimSellingPlanTrial(tx,{storeId:store.id,productId:l.productId,planId:l.plan.id,email:d.email,orderId:created.id})))
       throw new Error('TRIAL');}
   for(const a of resolved.applied)
     await tx.discountRedemption.create({data:{storeId:store.id,discountId:(a.discount as any).id,orderId:created.id,email:emailLc,phone:d.phone,amount:a.amount+a.shippingAmount}});
   for(const g of giftApplied){if(g.base<=0)continue;
     const fresh=await tx.giftCard.findFirst({where:{id:g.card.id},select:{balance:true}});
     await tx.giftCardLedger.create({data:{storeId:store.id,giftCardId:g.card.id,orderId:created.id,delta:-g.base,balanceAfter:fresh?Math.round(fresh.balance*100)/100:g.remainingBalance,reason:'redeem',note:number}});}
   if(loyaltyPaidNow&&loyaltyCfg&&loyaltyEarn>0&&customer)await earnPointsTx(tx,store.id,customer.id,
     loyaltyEarnBase,loyaltyCfg,created.id);
   return created;
 })}catch(e:any){
   if(d.idempotencyKey&&(e.message==='CHECKOUT_REPLAY'||e.code==='P2002'||/checkoutKey/.test(e.message||''))){
     // Concurrent duplicate won the unique index: replay it through the
     // exact same binding/proof/expired path as an early replay. If no
     // prior exists this P2002 was something else — fall through to 500.
     const prior:any=await findPriorByKey();
     if(prior)return replayResponse(prior);
   }
   if(e.message==='STORE_CLOSED')return NextResponse.json({error:'This store is temporarily unavailable.'},{status:403});
   if(e.message?.startsWith('STOCK:'))return NextResponse.json({error:`Not enough stock for ${e.message.slice(6)}.`},{status:400});
   if(e.message==='DISCOUNT')return NextResponse.json({error:'Discount code is not valid.'},{status:400});
   if(e.message==='GIFT')return NextResponse.json({error:'Gift card is not valid.'},{status:400});
   if(e.message==='TRIAL')return NextResponse.json({error:'Free trial is one-time per email for this product and was just used. Please checkout again — the subscription will start at the paid plan price.'},{status:400});
   if(e.message==='LOYALTY')return NextResponse.json({error:'Not enough loyalty points. Refresh and try again.'},{status:400});
   console.error('[checkout] order transaction failed:',e instanceof Error?e.message:e);
   return NextResponse.json({error:'Checkout failed. Please try again.'},{status:500});
 }
 // dec31-next141: first checkout minted the profile — integrations
 // subscribed to customer.created (dashboard-create parity) never
 // learned about the customers who actually arrive. After commit
 // only (tx rollback returns in the catch above, never emits);
 // advisory lock in-tx makes concurrent first checkouts emit once.
 if(newCustomer)emitWebhook(store.id,'customer.created',customerWebhookData(newCustomer)).catch(()=>{});
 if(onlineMethod){
   try{
    const session=await createPaymentSessionForOrder({store,order,origin:new URL(req.url).origin,amountMinor:totalMinor});
    redirectUrl=session.redirectUrl||'';paymentForm=session.paymentForm||null;
    paymentRetryUrl=session.retryUrl;paymentExpiresAt=session.expiresAt.toISOString();
   }catch(e:any){
    await releaseOrderReservation(order.id,'session_failed').catch(()=>false);
    await releaseSellingPlanTrialClaims(order.id).catch(()=>{}); // dec29-next66: dead order must not burn the one trial
    // Free the idempotency key: this order is dead, a retry must be able
    // to place a fresh order instead of replaying the cancelled one.
    if(storedCheckoutKey)await prisma.order.updateMany({where:{id:order.id,checkoutKey:storedCheckoutKey} as any,data:{checkoutKey:null} as any}).catch(()=>null);
    console.error('[checkout] payment session failed:',e instanceof Error?e.message:e);
    return NextResponse.json({error:safeErrorMessage(e,'Online payment could not start. Try another method.')},{status:502}); // dec30-next94: never echo raw provider/DB text
   }
  }
 // Digital grants / subscriptions / memberships / preorders. Paid online
 // activates now; COD/bank activates when seller confirms/delivers (order
 // PATCH hook) or the payment webhook lands. Never deliver unpaid COD files.
 await recordCheckoutPurchases({store,order,lines,paid:totalMinor<=0,
   origin:new URL(req.url).origin,currency:market.currency}).catch(()=>{});
 // Address book (§06 C6): remember the checkout address as default if new,
 // so account + next checkout prefill it. Best-effort, never blocks the order.
 try{
  if(emailVerified&&customer&&d.address.trim().length>=5&&d.city.trim().length>=2){
  // Under the address-book lock + the same 20 cap as account/CRM:
  // checkout remembered a new default per distinct address with no cap
  // and raced the shopper's own default choice. At cap, the order still
  // succeeds — only the remembering is skipped.
  const {addressBookTx}=await import('@/lib/customer-crm');
  await addressBookTx(customer.id,async(tx:any)=>{
   const existingAddr=await tx.customerAddress.findFirst({where:{customerId:customer.id,line:d.address,city:d.city}});
   if(!existingAddr){
    if(await tx.customerAddress.count({where:{customerId:customer.id}})>=20)return;
    await tx.customerAddress.updateMany({where:{customerId:customer.id},data:{isDefault:false}});
    await tx.customerAddress.create({data:{customerId:customer.id,label:'Home',name:d.name,phone:d.phone,line:d.address,city:d.city,isDefault:true}});
   }else if(!existingAddr.isDefault){
    await tx.customerAddress.updateMany({where:{customerId:customer.id},data:{isDefault:false}});
    await tx.customerAddress.update({where:{id:existingAddr.id},data:{isDefault:true,name:d.name,phone:d.phone}});
   }
  });
  }
 }catch{}
 if(d.email&&hasApp(store as any,'abandoned'))await prisma.abandonedCart.updateMany({where:{storeId:store.id,email:d.email},data:{recovered:true}}).catch(()=>{});
 if(d.email&&co.marketingOptInEnabled&&d.marketingOptIn){
  // Double opt-in only: a checkout checkbox (possibly with someone
  // else's email) must never flip an unsubscribed address back to
  // subscribed or delete its suppression — only a fresh confirm
  // token issued after the opt-out clears suppression.
  const {requestDoubleOptIn,subscribeLimited}=await import('@/lib/marketing');
  // Same durable caps as the subscribe form: a checkout checkbox with
  // someone else's email must not bypass the confirm-mail caps.
  if(!(await subscribeLimited(req,store.id,d.email).catch(()=>true)))
    await requestDoubleOptIn({store:store as any,email:d.email}).catch(()=>{});}
 await logActivity(d.email||'guest-cod','order.placed',`${slug} ${number} total=${total}`,{storeId:store.id,resource:'orders',resourceId:order.id});
 emitWebhook(store.id,'order.created',orderWebhookData({...order,items:lines})).catch(()=>{});
 // Server-side Meta Purchase ONLY when already paid in full at checkout.
 // COD/bank/online-unpaid fire later on paid/delivered via
 // sendPurchaseCapiForPaidOrder (webhook/dashboard), same dedupe eventId.
 // Hash fields only from a verified session email; phone is never verified
 // at checkout, so it is never sent.
 if(totalMinor<=0)sendPurchaseCapiForPaidOrder(settings,{number,total,currency:market.currency,status:order.status,paymentStatus:'paid',...(emailVerified?{email:d.email,emailVerified:true}:{}),consent:d.marketingOptIn===true,productIds:[...new Set(lines.map((l:any)=>String(l.productId)))]}).catch((e:any)=>console.error('[checkout] CAPI Purchase failed:',e?.message||e));
 const notif=notificationsFromSettings(settings);
 if(d.email&&notif.orderConfirmation)await sendStoreTemplate(store,'order_confirmation',d.email,{customer_name:d.name,order_number:number,order_total:`${market.currency} ${total}`,payment_method:paymentLabel(paymentMethod),payment_instructions:paymentMethod==='bank_transfer'&&settings.bankDetails?`Please transfer to:\n${String(settings.bankDetails)}`:onlineMethod&&paymentRetryUrl?`Pay within 2 hours here: ${paymentRetryUrl}`:'',delivery_instructions:shipOpt.kind==='pickup'?`Pickup: ${shipOpt.pickupLocation}${shipOpt.estimate?` — ${shipOpt.estimate}`:''}${shipOpt.info?`\n${shipOpt.info}`:''}`:shipOpt.rateName?`${shipOpt.kind==='local'?'Local delivery':'Delivery'}: ${shipOpt.rateName}${shipOpt.estimate?` — ${shipOpt.estimate}`:''}${shipOpt.info?`\n${shipOpt.info}`:''}`:''},{idempotencyKey:`order:${order.id}:confirmation`}).catch(()=>{});
 if(risk&&risk.level!=='low')await logActivity(d.email||'guest-cod','order.risk',`${slug} ${number} ${risk.level}: ${risk.flags.map(f=>f.code).join(',')}`);
 if(notif.newOrderSeller&&notif.sellerEmail)await sendMail(notif.sellerEmail,`New order ${number} — ${store.name}`,escapeHtml(`Order ${number}: ${market.currency} ${total} (${paymentLabel(paymentMethod)}) from ${d.name} (${d.email||('COD, no email — phone '+d.phone)}).${risk&&risk.level!=='low'?` Risk check (${risk.level}): ${risk.flags.map(f=>f.label).join('; ')}. Review before dispatch — the order was not blocked automatically.`:''}`),undefined,{storeId:store.id,queue:true,kind:'new_order_alert',idempotencyKey:`order:${order.id}:seller-alert`}).then(async(r:any)=>{const{logEmail}=await import('@/lib/store-mail');await logEmail(store.id,'new_order_alert',notif.sellerEmail,`New order ${number} — ${store.name}`,r?.dev?'dev':r?.sent?'sent':'queued')}).catch(async(e:any)=>{const{logEmail}=await import('@/lib/store-mail');await logEmail(store.id,'new_order_alert',notif.sellerEmail,`New order ${number} — ${store.name}`,'failed',e?.message||'')});
 return NextResponse.json({ok:true,number,proof:makeOrderProof(store.id,order.id),total,totalMinor,discount:discountMarket,shippingDiscount:shippingDiscountMarket,appliedDiscounts:resolved.applied.map(x=>({code:(x.discount as any).code||'',title:discountTitle(x.discount as any),automatic:(x.discount as any).method==='automatic',amount:x.amount,shippingAmount:x.shippingAmount})),droppedDiscounts:resolved.dropped.filter(x=>codes.includes((x.discount as any).code)).map(x=>['not_found','inactive','not_started','expired','usage_limit'].includes(x.reason)?{code:(x.discount as any).code,reason:'not_found',message:'Discount code is not valid.'}:{code:(x.discount as any).code,reason:x.reason,message:x.message}),giftCards:giftApplied.map(g=>({code:g.code,applied:g.used,remainingBalance:g.remainingBalance})),giftCardAmount:giftUsed,loyalty:{pointsRedeemed:loyaltyPts,discount:minorToMajor(loyaltyMinor,market.currency),pointsEarned:loyaltyPaidNow?loyaltyEarn:0,pointsPending:loyaltyPaidNow?0:loyaltyEarn},tip,tipMinor,giftWrap:!!(d.giftWrap&&co.giftWrapEnabled&&shipLines.length>0),giftWrapFee,giftMessage:co.giftMessageEnabled&&shipLines.length>0?d.giftMessage.trim():'',subtotal:subtotalMarket,currency:market.currency,marketCountry:market.country,redirectUrl:redirectUrl||undefined,paymentForm:paymentForm||undefined,paymentRetryUrl:paymentRetryUrl||undefined,paymentExpiresAt:paymentExpiresAt||undefined,paymentMethod,codFee,tax,taxLabel:taxQuote.label,taxRate:taxQuote.rate,taxInclusive:taxQuote.inclusive,shipping,shippingMethod:shipOpt.kind,shippingZone:shipQuote.zoneName,shippingRate:shipQuote.rateName,deliveryEstimate:shipQuote.estimate,pickupLocation:shipOpt.pickupLocation||'',thankYouMessage:co.thankYouMessage});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
