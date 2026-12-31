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
import {getConnection,verifyStripeSignature,verifySafepaySignature,verifyPayFastHash,safepayEventOutcome} from '@/lib/payment-connections';
import {currencyExponent} from '@/lib/markets';
import {confirmProviderRefund} from '@/lib/returns-server';
import {activatePurchases} from '@/lib/product-types-server';
import {claimWebhookEventFenced,markWebhookEvent} from '@/lib/payment-webhook-claim';
import {logActivity} from '@/lib/auth';
import {readTextCapped} from '@/lib/capped-body';
import {logEvent} from '@/lib/observability'; // next143
import {awardOrderLoyaltyEarn} from '@/lib/loyalty';
import {sendPurchaseCapiForPaidOrder} from '@/lib/meta-pixel';
import {parseJSON} from '@/lib/utils';
import {checkRateLimit,clientIp} from '@/lib/rate-limit';
import {jsonRoute} from '@/lib/api-error';
import {emitWebhook,orderWebhookData} from '@/lib/webhooks-out'; // dec31-next138

const LIVE=['stripe','safepay','payfast'];

// Every pre-signature failure returns this one response. Distinct
// order-not-found / store-not-found / provider-mismatch / not-configured /
// bad-signature replies were an unauthenticated enumeration oracle (order
// numbers are per-store sequential, e.g. PayFast basket = bare number).
const uniformReject=()=>NextResponse.json({error:'Invalid webhook.'},
  {status:401,headers:{'Cache-Control':'no-store'}});

async function POSTHandler(req:Request,{params}:{params:Promise<{provider:string}>}){
  const{provider}=await params;
  // Pre-signature failures are uniform 401 — including a provider with no
  // live adapter: which providers are wired up is not unauthenticated info.
  if(!LIVE.includes(provider))return uniformReject();
  if(!checkRateLimit(`pay-webhook:${provider}:${clientIp(req.headers)}`,600,60_000).allowed)
    return NextResponse.json({error:'Too many requests.'},{status:429,headers:{'Retry-After':'60'}});
  // Streamed cap: a chunked body has no content-length, so checking the
  // header then req.text() buffered an unbounded payload before the 413.
  const raw=await readTextCapped(req,262_144);
  if(raw===null)return NextResponse.json({error:'Payload too large'},{status:413});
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
    // async_payment_succeeded: delayed methods complete unpaid first,
    // then succeed — ignoring it left a paid order unpaid forever.
    paid=(body?.type==='checkout.session.completed'
      ||body?.type==='checkout.session.async_payment_succeeded')
      &&obj?.payment_status==='paid';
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
      // Same mapping as refund.updated above: only 'succeeded' is paid.
      // pending/requires_action credited the refund before money moved
      // (and 'canceled' credited a refund that will never move); those
      // now read failed/ignored, and the later refund.updated event
      // with the terminal status confirms for real.
      refundStatus=r?.status==='succeeded'?'paid'
        :r?.status==='failed'||r?.status==='canceled'?'failed':'';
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
    // dec30-next81: one outcome — contradictory type/success shapes and
    // unknown types credit nothing (see safepayEventOutcome).
    const outcome=safepayEventOutcome(type,success);
    paid=outcome==='paid';failed=outcome==='failed';
    if(outcome==='refunded'){refundStatus='paid';refundRef=tracker;}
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
    if(!orderNumber||!errCode)return uniformReject();
  }
  if(!eventId)return uniformReject();

  // Store-bound resolution. Order numbers are only unique per store and
  // PayFast's basket_id is the bare number (no store binding in the IPN),
  // so a bare-number/tracker lookup must NEVER pick an arbitrary store:
  // collect every candidate order (provider method always required;
  // store slug / tracker / number must all agree when present), then let
  // the signature decide — exactly one candidate store's credentials may
  // verify. Zero (unknown order, wrong provider, unconfigured, bad
  // signature) and >1 (ambiguous: same merchant/secret reused across
  // stores with the same basket) both get the uniform rejection.
  // NOTE: the durable fix is a store-bound unique basket/ref at checkout
  // creation (lib/payment-reservation.ts, outside this slice); until then
  // candidate verification is capped at the 50 most recently updated
  // matches, which covers any order still awaiting payment.
  type Cand={order:any;store:any;conn?:any};
  let candidates:Cand[]=[];
  if(refundStatus&&refundRef&&provider!=='safepay'){
    const rows=await (prisma as any).refund.findMany({
      where:{providerRef:refundRef},include:{store:true,order:true},take:26});
    // Truncated candidate set could hide a second verifying store: fail
    // closed (uniform) instead of crediting the visible subset.
    if(rows.length>25)return uniformReject();
    candidates=rows.filter((r:any)=>r.store&&r.order)
      .map((r:any)=>({order:r.order,store:r.store}));
    if(storeSlug)candidates=candidates.filter(c=>c.store.slug===storeSlug);
    if(orderNumber)candidates=candidates.filter(c=>c.order.number===orderNumber);
    // Refund initiated outside Storvia may have no Refund row yet: fall
    // back to the metadata store+number pair (both required, still
    // signature-bound below) so the provider retry is not a dead end.
    if(!candidates.length&&storeSlug&&orderNumber){
      const o=await prisma.order.findFirst({
        where:{number:orderNumber,store:{slug:storeSlug}}});
      if(o){
        const s=await prisma.store.findUnique({where:{id:o.storeId}});
        if(s)candidates=[{order:o,store:s}];
      }
    }
  }else{
    const where:any={paymentMethod:provider};
    if(tracker)where.paymentRef=tracker;
    else if(orderNumber){
      where.number=orderNumber;
      // PayFast binds paymentRef=order number at checkout; requiring it
      // narrows bare-basket matches to orders actually sent to PayFast.
      if(provider==='payfast')where.paymentRef=orderNumber;
    }else return uniformReject();
    if(tracker&&orderNumber)where.number=orderNumber;
    if(storeSlug)where.store={slug:storeSlug};
    const orders=await prisma.order.findMany({
      where,orderBy:{updatedAt:'desc'},take:51});
    if(orders.length>50)return uniformReject(); // truncated set: see above
    const stores=await prisma.store.findMany({
      where:{id:{in:[...new Set(orders.map(o=>o.storeId))]}}});
    const byId=new Map(stores.map(s=>[s.id,s]));
    candidates=orders.filter(o=>byId.has(o.storeId))
      .map(o=>({order:o,store:byId.get(o.storeId)}));
  }
  if(!candidates.length)return uniformReject();

  // Complete credentials only (webhook secret included): a half-saved
  // connection must never verify events. Test-mode is revealed only after
  // a signature verifies against that store's own secret.
  const verified:Cand[]=[];
  let testModeStore:any=null;
  // Verify per store (one secret per store) but count distinct ORDERS:
  // two candidate orders in the same store (shared tracker / reused
  // refund ref) both "verify" under that store's secret, and picking the
  // first would credit an arbitrary order. >1 verified order = ambiguous.
  const connByStore=new Map<string,any>();
  const seenOrders=new Set<string>();
  for(const c of candidates){
    if(seenOrders.has(c.order.id))continue;
    seenOrders.add(c.order.id);
    if(!connByStore.has(c.store.id))
      connByStore.set(c.store.id,await getConnection(c.store.id,provider));
    const conn=connByStore.get(c.store.id);
    if(!conn)continue;
    const creds=conn.creds;
    let ok=false;
    if(provider==='stripe')
      ok=verifyStripeSignature(raw,req.headers.get('stripe-signature')||'',creds.webhookSecret||'');
    else if(provider==='safepay')
      ok=verifySafepaySignature(raw,req.headers.get('x-sfpy-signature')||'',creds.webhookSecret||'');
    else
      ok=verifyPayFastHash({basketId:c.order.number,securedKey:creds.securedKey||'',
        merchantId:creds.merchantId||'',errCode:body.__errCode,hash:body.__hash});
    if(!ok)continue;
    if(conn.mode==='test'||(provider==='stripe'&&body?.livemode===false)){
      testModeStore=c.store;continue;
    }
    verified.push({...c,conn});
  }
  if(!verified.length&&testModeStore){
    await logActivity('system','payment.test_mode_ignored',`${testModeStore.slug} ${provider} sandbox event ignored`).catch(()=>{});
    return NextResponse.json({ok:true,ignored:'test_mode'});
  }
  if(verified.length!==1){
    if(verified.length>1)
      await logActivity('system','payment.webhook_ambiguous',
        `${provider} ref matched ${verified.length} orders with verifying credentials — rejected, no order credited`).catch(()=>{});
    return uniformReject();
  }
  const order=verified[0].order;
  const store=verified[0].store;
  storeSlug=store.slug;orderNumber=order.number;
  if(provider==='payfast'&&paid&&(!providerTxnRef||amountMinor<0))
    return NextResponse.json({error:'Missing transaction fields'},{status:400});
  // A refund event with no refund/tracker ref can never be confirmed;
  // reject BEFORE the idempotency claim instead of consuming the claim
  // and leaving the event stuck in 'processing' until it goes stale.
  if(refundStatus&&!refundRef)
    return NextResponse.json({error:'Missing refund reference'},{status:400});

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
  const {result:claim,fence}=await claimWebhookEventFenced(`seller:${provider}:${store.id}`,eventId,
    refundStatus?'refund.'+refundStatus:paid?'payment.paid':'payment.failed');
  if(claim==='duplicate'){if(paid&&providerTxnRef&&order&&order.paymentRef&&providerTxnRef!==order.paymentRef)await logActivity('system','payment.late_or_duplicate',`${store.slug} ${order.number} ${provider} duplicate txn ${providerTxnRef} — possible double charge, refund needed`).catch(()=>{});return NextResponse.json({ok:true,duplicate:true});}

  try{
    if(refundStatus){
      const refundRow:any=await confirmProviderRefund({storeId:store.id,providerRef:refundRef,
        status:refundStatus as 'paid'|'failed',provider,
        currency:currency||undefined,
        amountMinor:Number.isFinite(amountMinor)&&amountMinor>0?amountMinor:undefined});
      if(refundRow&&refundStatus==='paid'&&refundRow.status!=='paid')
        await logActivity('system','payment.refund_amount_mismatch',
          `${store.slug} refund ${refundRef} sent ${amountMinor} expected ${refundRow.amountMinor}`).catch(()=>{});
    }else if(paid){
      // CAS: only one paid event (session.completed vs async success vs
      // retry session) transitions the order and activates purchases.
      // CAS binds the exact status + paymentRef seen at resolution: the
      // old write replayed the stale status over a concurrently shipped
      // order, and credited an order whose checkout session had already
      // been replaced. On a lost CAS, re-read and retry a bounded number
      // of times against fresh state; a changed paymentRef means this
      // event belongs to a superseded session — never credit it.
      let won={count:0};
      const boundPaymentRef=order.paymentRef||'';
      for(let attempt=0;attempt<3&&won.count===0;attempt++){
        // Cancelled/refunded/returned orders are never credited: the
        // old CAS pinned whatever status was read, so paying an old
        // checkout link after seller cancellation marked it paid and
        // activated digital purchases. Excluded here, the lost CAS
        // falls through to the late/duplicate refund-needed log.
        won=await prisma.order.updateMany({
          where:{id:order.id,paymentStatus:{in:['awaiting_payment','failed','pending']},
            status:{equals:order.status,notIn:['cancelled','refunded','returned']},
            paymentRef:order.paymentRef||''},
          data:{paymentStatus:'paid',
            ...(providerTxnRef?{paymentRef:providerTxnRef}:{}),
            status:order.status==='pending'||order.status==='awaiting_payment'?'processing':order.status} as any});
        if(won.count>0)break;
        const fresh=await prisma.order.findUnique({where:{id:order.id}});
        if(!fresh)break;
        Object.assign(order,fresh);
        if(!['awaiting_payment','failed','pending'].includes(order.paymentStatus))break;
        if(['cancelled','refunded','returned'].includes(order.status))break;
        // Session replaced since resolution: stale event for a
        // superseded session (compare to the ref bound at resolution —
        // e.g. Stripe's payment_intent never equals the session id).
        if((order.paymentRef||'')!==boundPaymentRef)break;
      }
      if(won.count>0){
        // No swallow: if activation fails the webhook errors so the
        // provider retries; grants are idempotent (unique order+asset).
        await activatePurchases(order.id,{paid:true,
          origin:process.env.NEXT_PUBLIC_SITE_URL||new URL(req.url).origin});
        await (prisma as any).storePaymentConnection.updateMany({
          where:{storeId:store.id,provider},
          data:{status:'connected',lastVerifiedAt:new Date()}});
        // Loyalty earn + Meta CAPI Purchase: both self-gate on paid and are
        // idempotent (ledger marker / dedupe eventId). No swallow: a throw
        // fails the webhook, the provider retries, and the already-paid
        // branch below re-runs both — earn/CAPI can never strand silently.
        await awardOrderLoyaltyEarn(order.id);
        const items=await (prisma as any).orderItem.findMany(
          {where:{orderId:order.id},select:{productId:true,title:true,variant:true,price:true,quantity:true}});
        await sendPurchaseCapiForPaidOrder(
          parseJSON<any>(store.settings,{}),
          {...order,paymentStatus:'paid',
           productIds:items.map((i:any)=>i.productId).filter(Boolean)});
        // dec31-next138: paid is the key money transition — integrations
        // subscribed to order.updated never learned of it. Emit last in
        // the won branch (a throw above = provider retry = heal branch
        // below emits; duplicate claim blocks any second emit).
        const paidStatus=order.status==='pending'||order.status==='awaiting_payment'?'processing':order.status;
        const payItems=items;
        emitWebhook(store.id,'order.updated',orderWebhookData({...order,paymentStatus:'paid',status:paidStatus,items:payItems})).catch(()=>{});
      }else if(order.paymentStatus==='paid'&&!['cancelled','refunded','returned'].includes(order.status)){
        await activatePurchases(order.id,{paid:true,
          origin:process.env.NEXT_PUBLIC_SITE_URL||new URL(req.url).origin});
        // Provider retry after a post-credit failure: finish earn + CAPI.
        await awardOrderLoyaltyEarn(order.id);
        const items=await (prisma as any).orderItem.findMany(
          {where:{orderId:order.id},select:{productId:true,title:true,variant:true,price:true,quantity:true}});
        await sendPurchaseCapiForPaidOrder(
          parseJSON<any>(store.settings,{}),
          {...order,paymentStatus:'paid',
           productIds:items.map((i:any)=>i.productId).filter(Boolean)});
        // dec31-next138: heal retry — first attempt threw before its
        // emit, so this is still the one order.updated for the payment.
        const paidStatus=order.status;
        const payItems=items;
        emitWebhook(store.id,'order.updated',orderWebhookData({...order,paymentStatus:'paid',status:paidStatus,items:payItems})).catch(()=>{});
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
      const failedWon=await prisma.order.updateMany({
        where:{id:order.id,paymentStatus:'awaiting_payment'},
        data:{paymentStatus:'failed'} as any});
      // dec31-next138: failed payment is an order.updated too — only
      // the CAS winner emits (late failure over a paid order emits none).
      if(failedWon.count>0)emitWebhook(store.id,'order.updated',orderWebhookData({...order,paymentStatus:'failed',items:await (prisma as any).orderItem.findMany({where:{orderId:order.id},select:{productId:true,title:true,variant:true,price:true,quantity:true}})})).catch(()=>{});
    }
  }catch(e){
    await markWebhookEvent(`seller:${provider}:${store.id}`,eventId,'failed',fence).catch(()=>{});
    // 500 (not a bare throw) so the provider retries; the event row is
    // 'failed', so the retry is reprocessed instead of deduped away.
    logEvent('error','webhooks.payments.processing_failed',{message:e instanceof Error?e.message:String(e)});
    return NextResponse.json({error:'Webhook processing failed'},{status:500});
  }
  await markWebhookEvent(`seller:${provider}:${store.id}`,eventId,'processed',fence);
  return NextResponse.json({ok:true,...(refundStatus?{refund:refundStatus}:{})});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
