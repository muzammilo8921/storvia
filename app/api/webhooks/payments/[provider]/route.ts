// Seller payment webhooks: signed + idempotent, minor units, server total
// is the truth (amount/currency must match the order exactly).
// Stripe: real Stripe-Signature verification with the seller's saved
// webhook secret; store resolved from session metadata.
// Other providers: generic HMAC-SHA256 over the raw body with the seller's
// saved webhook secret, JSON {eventId,storeSlug,orderNumber,amountMinor,
// currency,status:"paid"|"failed"} — provider-specific adapters plug in
// here once merchant docs/accounts exist (honest ready-to-connect).
import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {getCredentials,verifyHmacSignature,verifyStripeSignature} from '@/lib/payment-connections';
import {currencyExponent} from '@/lib/markets';

export async function POST(req:Request,{params}:{params:Promise<{provider:string}>}){
  const{provider}=await params;
  const raw=await req.text();
  let body:any;try{body=JSON.parse(raw)}catch{return NextResponse.json({error:'Invalid body'},{status:400})}

  let eventId='',storeSlug='',orderNumber='',amountMinor=-1,currency='',paid=false,failed=false;
  if(provider==='stripe'){
    const obj=body?.data?.object||{};
    eventId=String(body?.id||'');
    storeSlug=String(obj?.metadata?.storeSlug||'');
    orderNumber=String(obj?.metadata?.orderNumber||'');
    amountMinor=Number(obj?.amount_total);
    currency=String(obj?.currency||'').toUpperCase();
    paid=body?.type==='checkout.session.completed'&&obj?.payment_status==='paid';
    failed=body?.type==='checkout.session.expired'||body?.type==='checkout.session.async_payment_failed';
    if(!paid&&!failed)return NextResponse.json({ok:true,ignored:true});
  }else{
    eventId=String(body?.eventId||body?.id||'');
    storeSlug=String(body?.storeSlug||'');
    orderNumber=String(body?.orderNumber||'');
    amountMinor=Number(body?.amountMinor);
    currency=String(body?.currency||'').toUpperCase();
    paid=body?.status==='paid'||body?.status==='success';
    failed=body?.status==='failed';
    if(!paid&&!failed)return NextResponse.json({ok:true,ignored:true});
  }
  if(!eventId||!storeSlug||!orderNumber)
    return NextResponse.json({error:'Missing event fields'},{status:400});
  const store=await prisma.store.findUnique({where:{slug:storeSlug}});
  if(!store)return NextResponse.json({error:'Store not found'},{status:404});
  const creds=await getCredentials(store.id,provider);
  const secret=creds?.webhookSecret||'';
  if(!secret)return NextResponse.json({error:'Webhook not configured'},{status:503});
  const ok=provider==='stripe'
    ?verifyStripeSignature(raw,req.headers.get('stripe-signature')||'',secret)
    :verifyHmacSignature(raw,req.headers.get('x-storvia-signature')||req.headers.get('x-signature')||'',secret);
  if(!ok)return NextResponse.json({error:'Bad signature'},{status:401});

  // Idempotency: unique (provider,eventId) — replay is a no-op success.
  try{
    await (prisma as any).webhookEvent.create({data:{
      provider:`seller:${provider}`,providerEventId:eventId,
      type:paid?'payment.paid':'payment.failed',status:'processing'}});
  }catch{return NextResponse.json({ok:true,duplicate:true})}

  const order=await prisma.order.findFirst({where:{storeId:store.id,number:orderNumber}});
  if(!order)return NextResponse.json({error:'Order not found'},{status:404});
  const expectedMinor=Math.round(order.total*10**currencyExponent((order as any).currency||'PKR'));
  if(paid&&(amountMinor!==expectedMinor||currency!==String((order as any).currency||'PKR').toUpperCase()))
    return NextResponse.json({error:'Amount mismatch'},{status:400});
  if(paid&&(order as any).paymentStatus!=='paid'){
    await prisma.order.update({where:{id:order.id},data:{
      paymentStatus:'paid',
      status:order.status==='pending'?'processing':order.status} as any});
    await (prisma as any).storePaymentConnection.updateMany({
      where:{storeId:store.id,provider},
      data:{status:'connected',lastVerifiedAt:new Date()}});
  }
  if(failed&&(order as any).paymentStatus!=='paid'){
    await prisma.order.update({where:{id:order.id},data:{paymentStatus:'failed'} as any});
  }
  await (prisma as any).webhookEvent.updateMany({
    where:{provider:`seller:${provider}`,providerEventId:eventId},
    data:{status:'processed',processedAt:new Date()}});
  return NextResponse.json({ok:true});
}
