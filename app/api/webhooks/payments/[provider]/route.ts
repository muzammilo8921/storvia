// Seller payment webhooks: signed + idempotent, minor units, server total
// is the truth (amount/currency must match the order exactly when the
// provider sends them; otherwise the server-created session/tracker bound
// to the order is the amount proof).
// Stripe: Stripe-Signature with the seller's webhook secret.
// Safepay: X-SFPY-SIGNATURE = HMAC-SHA512(webhook secret, raw body);
//   order resolved by tracker (Order.paymentRef) or metadata order_id.
// PayFast (PK): IPN form/JSON, validation_hash =
//   sha256(basket_id|secured_key|merchant_id|err_code); basket = order no.
// Direct JazzCash/Easypaisa/Raast have no live adapter — honest 501, never
// an invented generic shape. Wallets run via Safepay/PayFast hosted pages.
import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {getConnection,verifyStripeSignature,verifySafepaySignature,verifyPayFastHash} from '@/lib/payment-connections';
import {currencyExponent} from '@/lib/markets';
import {confirmProviderRefund} from '@/lib/returns-server';
import {activatePurchases} from '@/lib/product-types-server';
import {claimWebhookEvent,markWebhookEvent} from '@/lib/payment-webhook-claim';
import {logActivity} from '@/lib/auth';
import {jsonRoute} from '@/lib/api-error';

const LIVE=['stripe','safepay','payfast'];

async function POSTHandler(req:Request,{params}:{params:Promise<{provider:string}>}){
  const{provider}=await params;
  if(!LIVE.includes(provider))
    return NextResponse.json({error:'Direct wallet webhooks are not live. Use Safepay or PayFast.'},{status:501});
  if(Number(req.headers.get('content-length')||0)>262_144)
    return NextResponse.json({error:'Payload too large'},{status:413});
  const raw=await req.text();
  if(raw.length>262_144)return NextResponse.json({error:'Payload too large'},{status:413});
  let body:any={};
  try{body=JSON.parse(raw)}catch{
    body=Object.fromEntries(new URLSearchParams(raw).entries());
  }
  const get=(...keys:string[])=>{
    for(const k of keys){
      const v=k.split('.').reduce((o:any,x)=>o?.[x],body);
      if(v!==undefined&&v!==null&&v!=='')return v;
    }
    return '';
  };

  let eventId='',storeSlug='',orderNumber='',amountMinor=-1,currency='',paid=false,failed=false;
  let tracker='',providerTxnRef='';
  let refundRef='',refundStatus='';
  if(provider==='stripe'){
    const obj=body?.data?.object||{};
    eventId=String(body?.id||'');
    storeSlug=String(obj?.metadata?.storeSlug||'');
    orderNumber=String(obj?.metadata?.orderNumber||'');
    amountMinor=obj?.amount_total==null?-1:Number(obj.amount_total);
    currency=String(obj?.currency||'').toUpperCase();
    paid=body?.type==='checkout.session.completed'&&obj?.payment_status==='paid';
    failed=body?.type==='checkout.session.expired'||body?.type==='checkout.session.async_payment_failed';
    providerTxnRef=String(obj?.payment_intent||'');
    if(['refund.updated','refund.created','charge.refund.updated'].includes(body?.type)){
      refundRef=String(obj?.id||'');amountMinor=obj?.amount==null?-1:Number(obj.amount);
      currency=String(obj?.currency||'').toUpperCase();
      refundStatus=obj?.status==='succeeded'?'paid':obj?.status==='failed'||obj?.status==='canceled'?'failed':'';
    }else if(body?.type==='charge.refunded'){
      const r=(obj?.refunds?.data||[])[0]||{};
      refundRef=String(r?.id||'');amountMinor=r?.amount==null?-1:Number(r.amount);
      currency=String(r?.currency||obj?.currency||'').toUpperCase();
      refundStatus=r?.status==='failed'?'failed':'paid';
      storeSlug=String(r?.metadata?.storeSlug||storeSlug);orderNumber=String(r?.metadata?.orderNumber||orderNumber);
    }
    if(!paid&&!failed&&!refundStatus)return NextResponse.json({ok:true,ignored:true});
  }else if(provider==='safepay'){
    const type=String(get('type','event','data.type')||'');
    tracker=String(get('data.tracker','tracker','data.tracker_token','tracker_token')||'');
    if(tracker&&typeof tracker==='object')tracker=String((tracker as any).token||'');
    orderNumber=String(get('data.metadata.order_id','metadata.order_id','order_id','data.order_id')||'');
    storeSlug=String(get('data.metadata.store_slug','metadata.store_slug')||'');
    const amt=get('data.amount','amount','data.purchase_totals.quote_amount.amount','data.tracker.purchase_totals.quote_amount.amount');
    amountMinor=amt===''?-1:Number(amt);
    currency=String(get('data.currency','currency','data.purchase_totals.quote_amount.currency')||'').toUpperCase();
    const success=get('data.success','success');
    paid=type==='payment.succeeded'||success===true||success==='true';
    failed=type==='payment.failed'||type==='payment.cancelled'||type==='payment.canceled';
    if(type==='payment.refunded'){refundStatus='paid';refundRef=tracker;}
    eventId=String(get('id','data.id','event_id')||(tracker?`${tracker}:${type}`:''));
    providerTxnRef=tracker;
    if(!paid&&!failed&&!refundStatus)return NextResponse.json({ok:true,ignored:true});
  }else{ // payfast IPN
    orderNumber=String(get('basket_id','BASKET_ID','basketId')||'');
    const errCode=String(get('err_code','ERR_CODE','errCode')||'');
    providerTxnRef=String(get('transaction_id','TRANSACTION_ID','transactionId')||'');
    const amt=get('transaction_amount','TXNAMT','amount','transactionAmount');
    amountMinor=amt===''?-1:Math.round(Number(amt)*100);
    currency='PKR';
    paid=errCode==='000'||errCode==='00';
    failed=!paid&&errCode!=='';
    // Hash binds basket+err_code only (not amount/txn): event id must not
    // include the attacker-controlled txn id, or one captured IPN replays
    // forever with forged txn ids. Amount+txn presence enforced below.
    eventId=`${orderNumber}:${errCode}`;
    body.__errCode=errCode;
    body.__hash=String(get('validation_hash','VALIDATION_HASH','validationHash')||'');
    if(!orderNumber||!errCode)return NextResponse.json({error:'Missing event fields'},{status:400});
  }

  // Resolve order/store BEFORE recording the event, so a bad delivery can
  // be retried by the provider instead of being swallowed as a duplicate.
  let order:any=null;
  if(refundStatus&&refundRef&&provider!=='safepay'){
    const row=await (prisma as any).refund.findFirst({where:{providerRef:refundRef},include:{store:true,order:true}});
    if(row){storeSlug=row.store.slug;orderNumber=row.order.number;order=row.order;}
  }
  if(!order&&tracker)
    order=await prisma.order.findFirst({where:{paymentRef:tracker,paymentMethod:provider}});
  if(!order&&orderNumber){
    order=storeSlug
      ?await prisma.order.findFirst({where:{number:orderNumber,store:{slug:storeSlug}}})
      :await prisma.order.findFirst({where:{number:orderNumber}});
  }
  if(!eventId)return NextResponse.json({error:'Missing event fields'},{status:400});
  if(!order&&!refundStatus)return NextResponse.json({error:'Order not found'},{status:404});
  const store=order
    ?await prisma.store.findUnique({where:{id:order.storeId}})
    :await prisma.store.findUnique({where:{slug:storeSlug}});
  if(!store)return NextResponse.json({error:'Store not found'},{status:404});
  if(order&&order.paymentMethod!==provider)
    return NextResponse.json({error:'Provider mismatch'},{status:400});

  // Complete credentials only (webhook secret included): a half-saved
  // connection must never verify events.
  const conn=await getConnection(store.id,provider);
  if(!conn)return NextResponse.json({error:'Webhook not configured'},{status:503});
  if(conn.mode==='test'){await logActivity('system','payment.test_mode_ignored',`${store.slug} ${provider} sandbox event ignored`).catch(()=>{});return NextResponse.json({ok:true,ignored:'test_mode'});}
  if(provider==='stripe'&&body?.livemode===false)return NextResponse.json({ok:true,ignored:'test_mode'});
  const creds=conn.creds;
  let ok=false;
  if(provider==='stripe')
    ok=verifyStripeSignature(raw,req.headers.get('stripe-signature')||'',creds.webhookSecret||'');
  else if(provider==='safepay')
    ok=verifySafepaySignature(raw,req.headers.get('x-sfpy-signature')||'',creds.webhookSecret||'');
  else
    ok=verifyPayFastHash({basketId:orderNumber,securedKey:creds.securedKey||'',
      merchantId:creds.merchantId||'',errCode:body.__errCode,hash:body.__hash});
  if(!ok)return NextResponse.json({error:'Bad signature'},{status:401});
  if(provider==='payfast'&&paid&&(!providerTxnRef||amountMinor<0))
    return NextResponse.json({error:'Missing transaction fields'},{status:400});

  // Amount/currency exact-match for a paid event. Stripe/PayFast always
  // send both: missing/invalid/wrong is rejected (never treated as
  // "not sent"). Safepay may omit them; then the server-created tracker
  // bound to this order is the amount proof.
  if(paid&&order){
    const expectedMinor=Math.round(order.total*10**currencyExponent(order.currency||'PKR'));
    const expectedCurrency=String(order.currency||'PKR').toUpperCase();
    const amountSent=Number.isInteger(amountMinor)&&amountMinor>=0;
    if(provider!=='safepay'&&(!amountSent||!currency))
      return NextResponse.json({error:'Amount mismatch'},{status:400});
    if(amountSent&&(amountMinor!==expectedMinor||(currency&&currency!==expectedCurrency))){
      await logActivity('system','payment.amount_mismatch',
        `${store.slug} ${order.number} ${provider} sent ${amountMinor} ${currency||'?'} expected ${expectedMinor} ${expectedCurrency}`).catch(()=>{});
      return NextResponse.json({error:'Amount mismatch'},{status:400});
    }
    if(!amountSent&&currency&&currency!==expectedCurrency)
      return NextResponse.json({error:'Amount mismatch'},{status:400});
  }

  // Idempotency claim: processed or in-flight = duplicate no-op;
  // failed/stale-processing = exactly one retry wins the CAS claim.
  const claim=await claimWebhookEvent(`seller:${provider}:${store.id}`,eventId,
    refundStatus?'refund.'+refundStatus:paid?'payment.paid':'payment.failed');
  if(claim==='duplicate'){if(paid&&providerTxnRef&&order&&order.paymentRef&&providerTxnRef!==order.paymentRef)await logActivity('system','payment.late_or_duplicate',`${store.slug} ${order.number} ${provider} duplicate txn ${providerTxnRef} — possible double charge, refund needed`).catch(()=>{});return NextResponse.json({ok:true,duplicate:true});}

  try{
    if(refundStatus){
      if(!refundRef)return NextResponse.json({error:'Missing refund reference'},{status:400});
      const refundRow:any=await confirmProviderRefund({storeId:store.id,providerRef:refundRef,
        status:refundStatus as 'paid'|'failed',
        amountMinor:Number.isFinite(amountMinor)&&amountMinor>0?amountMinor:undefined});
      if(refundRow&&refundStatus==='paid'&&refundRow.status!=='paid')
        await logActivity('system','payment.refund_amount_mismatch',
          `${store.slug} refund ${refundRef} sent ${amountMinor} expected ${refundRow.amountMinor}`).catch(()=>{});
    }else if(paid){
      // CAS: only one paid event (session.completed vs async success vs
      // retry session) transitions the order and activates purchases.
      const won=await prisma.order.updateMany({
        where:{id:order.id,paymentStatus:{in:['awaiting_payment','failed','pending']},
          status:{notIn:['cancelled','refunded','returned']}},
        data:{paymentStatus:'paid',
          ...(providerTxnRef?{paymentRef:providerTxnRef}:{}),
          status:order.status==='pending'||order.status==='awaiting_payment'?'processing':order.status} as any});
      if(won.count>0){
        // No swallow: if activation fails the webhook errors so the
        // provider retries; grants are idempotent (unique order+asset).
        await activatePurchases(order.id,{paid:true,
          origin:process.env.NEXT_PUBLIC_SITE_URL||new URL(req.url).origin});
        await (prisma as any).storePaymentConnection.updateMany({
          where:{storeId:store.id,provider},
          data:{status:'connected',lastVerifiedAt:new Date()}});
      }else if(order.paymentStatus==='paid'&&!['cancelled','refunded','returned'].includes(order.status)){
        await activatePurchases(order.id,{paid:true,
          origin:process.env.NEXT_PUBLIC_SITE_URL||new URL(req.url).origin});
      }else{
        // Money arrived for an order that is already paid (second
        // session) or was released after reservation expiry. Never
        // resurrect it silently: flag for seller refund.
        await logActivity('system','payment.late_or_duplicate',
          `${store.slug} ${order.number} ${provider} txn ${providerTxnRef||eventId} order paymentStatus=${order.paymentStatus} status=${order.status} — refund needed`).catch(()=>{});
      }
    }else if(failed){
      // CAS: a late failure must never overwrite a paid order. The
      // reservation stays held until expiry so the retry link can work.
      await prisma.order.updateMany({
        where:{id:order.id,paymentStatus:'awaiting_payment'},
        data:{paymentStatus:'failed'} as any});
    }
  }catch(e){
    await markWebhookEvent(`seller:${provider}:${store.id}`,eventId,'failed');
    // 500 (not a bare throw) so the provider retries; the event row is
    // 'failed', so the retry is reprocessed instead of deduped away.
    console.error('[webhooks/payments] processing failed:',e instanceof Error?e.message:e);
    return NextResponse.json({error:'Webhook processing failed'},{status:500});
  }
  await markWebhookEvent(`seller:${provider}:${store.id}`,eventId,'processed');
  return NextResponse.json({ok:true,...(refundStatus?{refund:refundStatus}:{})});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
