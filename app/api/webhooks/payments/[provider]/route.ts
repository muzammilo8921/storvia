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
import {getCredentials,verifyStripeSignature,verifySafepaySignature,verifyPayFastHash} from '@/lib/payment-connections';
import {currencyExponent} from '@/lib/markets';
import {confirmProviderRefund} from '@/lib/returns-server';
import {activatePurchases} from '@/lib/product-types-server';

const LIVE=['stripe','safepay','payfast'];

export async function POST(req:Request,{params}:{params:Promise<{provider:string}>}){
  const{provider}=await params;
  if(!LIVE.includes(provider))
    return NextResponse.json({error:'Direct wallet webhooks are not live. Use Safepay or PayFast.'},{status:501});
  const raw=await req.text();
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
    amountMinor=Number(obj?.amount_total);
    currency=String(obj?.currency||'').toUpperCase();
    paid=body?.type==='checkout.session.completed'&&obj?.payment_status==='paid';
    failed=body?.type==='checkout.session.expired'||body?.type==='checkout.session.async_payment_failed';
    providerTxnRef=String(obj?.payment_intent||'');
    if(['refund.updated','refund.created','charge.refund.updated'].includes(body?.type)){
      refundRef=String(obj?.id||'');amountMinor=Number(obj?.amount);
      currency=String(obj?.currency||'').toUpperCase();
      refundStatus=obj?.status==='succeeded'?'paid':obj?.status==='failed'||obj?.status==='canceled'?'failed':'';
    }else if(body?.type==='charge.refunded'){
      const r=(obj?.refunds?.data||[])[0]||{};
      refundRef=String(r?.id||'');amountMinor=Number(r?.amount);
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
    eventId=`${orderNumber}:${errCode}:${providerTxnRef}`;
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

  const creds=await getCredentials(store.id,provider);
  if(!creds)return NextResponse.json({error:'Webhook not configured'},{status:503});
  let ok=false;
  if(provider==='stripe')
    ok=verifyStripeSignature(raw,req.headers.get('stripe-signature')||'',creds.webhookSecret||'');
  else if(provider==='safepay')
    ok=verifySafepaySignature(raw,req.headers.get('x-sfpy-signature')||'',creds.webhookSecret||'');
  else
    ok=verifyPayFastHash({basketId:orderNumber,securedKey:creds.securedKey||'',
      merchantId:creds.merchantId||'',errCode:body.__errCode,hash:body.__hash});
  if(!ok)return NextResponse.json({error:'Bad signature'},{status:401});

  // Amount/currency exact-match when the provider sends them.
  if(paid&&order&&amountMinor>=0){
    const expectedMinor=Math.round(order.total*10**currencyExponent(order.currency||'PKR'));
    if(amountMinor!==expectedMinor||(currency&&currency!==String(order.currency||'PKR').toUpperCase()))
      return NextResponse.json({error:'Amount mismatch'},{status:400});
  }

  // Idempotency claim: processed = duplicate no-op; failed/stale = retry.
  const claim=await (async()=>{
    try{
      await (prisma as any).webhookEvent.create({data:{
        provider:`seller:${provider}`,providerEventId:eventId,
        type:refundStatus?'refund.'+refundStatus:paid?'payment.paid':'payment.failed',status:'processing'}});
      return 'new';
    }catch{
      const row=await (prisma as any).webhookEvent.findUnique({
        where:{provider_providerEventId:{provider:`seller:${provider}`,providerEventId:eventId}}}).catch(()=>null);
      if(row?.status==='processed')return 'duplicate';
      if(row)await (prisma as any).webhookEvent.update({where:{id:row.id},
        data:{status:'processing',attempts:{increment:1}}}).catch(()=>{});
      return 'retry';
    }
  })();
  if(claim==='duplicate')return NextResponse.json({ok:true,duplicate:true});

  try{
    if(refundStatus){
      if(!refundRef)return NextResponse.json({error:'Missing refund reference'},{status:400});
      await confirmProviderRefund({storeId:store.id,providerRef:refundRef,
        status:refundStatus as 'paid'|'failed',
        amountMinor:Number.isFinite(amountMinor)&&amountMinor>0?amountMinor:undefined});
    }else if(paid&&order.paymentStatus!=='paid'){
      await prisma.order.update({where:{id:order.id},data:{
        paymentStatus:'paid',
        ...(providerTxnRef?{paymentRef:providerTxnRef}:{}),
        status:order.status==='pending'||order.status==='awaiting_payment'?'processing':order.status} as any});
      // Paid: deliver digital grants, start memberships/subscriptions.
      await activatePurchases(order.id,{paid:true,
        origin:process.env.NEXT_PUBLIC_SITE_URL||new URL(req.url).origin}).catch(()=>{});
      await (prisma as any).storePaymentConnection.updateMany({
        where:{storeId:store.id,provider},
        data:{status:'connected',lastVerifiedAt:new Date()}});
    }else if(failed&&order.paymentStatus!=='paid'){
      await prisma.order.update({where:{id:order.id},data:{paymentStatus:'failed'} as any});
    }
  }catch(e){
    await (prisma as any).webhookEvent.updateMany({
      where:{provider:`seller:${provider}`,providerEventId:eventId},
      data:{status:'failed'}}).catch(()=>{});
    // 500 (not a bare throw) so the provider retries; the event row is
    // 'failed', so the retry is reprocessed instead of deduped away.
    console.error('[webhooks/payments] processing failed:',e instanceof Error?e.message:e);
    return NextResponse.json({error:'Webhook processing failed'},{status:500});
  }
  await (prisma as any).webhookEvent.updateMany({
    where:{provider:`seller:${provider}`,providerEventId:eventId},
    data:{status:'processed',processedAt:new Date()}});
  return NextResponse.json({ok:true,...(refundStatus?{refund:refundStatus}:{})});
}
