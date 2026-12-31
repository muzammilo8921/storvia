// Payment retry link for an unpaid online order.
// GET  ?order=<number>&token=<signed>  (link from confirmation email)
// POST {orderNumber, email, phone}     (customer re-enters email + the
//                                        phone on the order, when it has one)
// Both only work while the reservation is live; after expiry the
// reservation is released (stock/discount/gift/loyalty restored) and the
// customer must order again. Never creates a second order.
import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {sharedRateLimited} from '@/lib/auth-guard';
import {verifyPaymentRetryToken} from '@/lib/payment-connections';
import {createPaymentSessionForOrder,httpsPaymentUrl,releaseOrderReservation,
  releaseExpiredReservations,isReservationExpired,reservationExpiresAt} from '@/lib/payment-reservation';
import {isOnlinePaymentMethod} from '@/lib/checkout-payment';
import {escapeHtml} from '@/lib/utils';
import {safeErrorMessage} from '@/lib/api-error'; // dec30-next94
import {assertStoreSellable} from '@/lib/tenant';
import {readTextCapped} from '@/lib/capped-body';
import {trustedClientIp} from '@/lib/auth-edge';
import {normalizePhone} from '@/lib/fraud';
import {canonicalEmailIdentity,emailCandidateWhere,sameEmailIdentity} from '@/lib/email-identity';
import {findCandidate} from '@/lib/candidate-scan'; // dec29-next68 paged candidate scan
import {foldPhoneDigits} from '@/lib/phone-identity';
import {isNonConsumingRequest,nonConsumingResponse,consumingHeadResponse} from '@/lib/prefetch-guard';
export const dynamic='force-dynamic';

async function retry(req:Request,slug:string,orderNumber:string,authorized:boolean){
 const store=await prisma.store.findUnique({where:{slug}});
 if(!store)return NextResponse.json({error:'Store not found'},{status:404});
 await releaseExpiredReservations({storeId:store.id,limit:20}).catch(()=>0);
 // Suspended / paused / plan-paused store: no new payment session may be
 // started (same sellability gate as checkout). Expired reservations above
 // are still released so stock/gift/loyalty are restored.
 const sellable=assertStoreSellable(store as any);
 if(!sellable.ok)return NextResponse.json({error:sellable.error},{status:sellable.status});
 const order:any=await prisma.order.findFirst({where:{storeId:store.id,number:orderNumber}});
 if(!order||!authorized)return NextResponse.json({error:'Order not found.'},{status:404});
 // Seller-blocked customer: no payment retry under that email either
 // (checked only after authorization, so it is not an existence oracle).
 // Fail closed: a failed blocklist read must not mint a payment
 // session for a seller-blocked customer (was .catch(()=>null)).
 let blocked=false;
 try{const be=String(order.email||'');
  // dec29-next56: alias-spelled order email / blocked row = same mailbox.
  const scan=be?await findCandidate((skip,take)=>prisma.customer.findMany({where:{storeId:store.id,status:'blocked',OR:emailCandidateWhere(be)},select:{email:true} as any,orderBy:{id:'asc'},skip,take}),(r:any)=>sameEmailIdentity(r.email,be)):{row:null,truncated:false};
  blocked=!!scan.row||scan.truncated;}
 catch{return NextResponse.json({error:'Payment could not start. Try again.'},{status:503});}
 if(blocked)
  return NextResponse.json({error:'This store cannot accept your order. Contact the store.'},{status:403});
 if(order.paymentStatus==='paid')
  return NextResponse.json({error:'This order is already paid.'},{status:409});
 if(!isOnlinePaymentMethod(order.paymentMethod))
  return NextResponse.json({error:'This order is not paid online.'},{status:400});
 if(!['awaiting_payment','failed'].includes(order.paymentStatus)
  ||['cancelled','refunded','returned','partially_refunded','shipped','delivered','draft'].includes(order.status))
  return NextResponse.json({error:'This payment link has expired. Please order again.'},{status:410});
 if(isReservationExpired(order)){
  await releaseOrderReservation(order.id,'expired').catch(()=>false);
  return NextResponse.json({error:'This payment link has expired. Please order again.'},{status:410});
 }
 // Suspension race: re-read default-deny immediately before creating a
 // payment session (the gate above ran before order/blocked checks).
 const fresh=await prisma.store.findUnique(
  {where:{id:store.id},select:{status:true,settings:true}}).catch(()=>null);
 if(!fresh||fresh.status!=='active')
  return NextResponse.json({error:'This store is temporarily unavailable.'},{status:403});
 const freshSellable=assertStoreSellable(fresh as any);
 if(!freshSellable.ok)
  return NextResponse.json({error:freshSellable.error},{status:freshSellable.status});
 try{
  const origin=new URL(req.url).origin;
  const session=await createPaymentSessionForOrder({store,order,origin,retry:true});
  return {session,order};
 }catch(e:any){
  if(e?.message==='RESERVATION_EXPIRED'){
   await releaseOrderReservation(order.id,'expired').catch(()=>false);
   return NextResponse.json({error:'This payment link has expired. Please order again.'},{status:410});
  }
  console.error('[payment-retry] session failed:',e instanceof Error?e.message:e);
  return NextResponse.json({error:safeErrorMessage(e,'Payment could not start.')},{status:502}); // dec30-next94
 }
}

export async function GET(req:Request,{params}:{params:Promise<{slug:string}>}){
 // dec30-next79: HEAD/prefetch/embed must not mint a payment session
 // or burn the retry rate bucket before the buyer clicks.
 if(isNonConsumingRequest(req))return nonConsumingResponse(req);
 const {slug}=await params;
 const url=new URL(req.url);
 const orderNumber=String(url.searchParams.get('order')||'').trim().slice(0,80);
 const token=String(url.searchParams.get('token')||'').slice(0,2000);
 // Key by order+IP (shared limiter adds the IP bucket): an order-only
 // bucket let anyone burn 20 hits and lock the real buyer out of their
 // signed retry link for an hour. The token itself is the proof.
 if(await sharedRateLimited(req,'payment-retry:'+slug,(orderNumber||'none')+'|'+trustedClientIp(req.headers),20,3600_000))
  return NextResponse.json({error:'Too many attempts. Try later.'},{status:429});
 const authorized=!!orderNumber&&verifyPaymentRetryToken(token,slug,orderNumber);
 const r:any=await retry(req,slug,orderNumber,authorized);
 if(r instanceof NextResponse)return r;
 if(r.session.redirectUrl){
  const dest=httpsPaymentUrl(r.session.redirectUrl);
  if(!dest)
   return NextResponse.json({error:'Payment could not start.'},{status:502});
  return NextResponse.redirect(dest,302);}
 if(r.session.paymentForm){
  const f=r.session.paymentForm;
  if(!httpsPaymentUrl(f.action))
   return NextResponse.json({error:'Payment could not start.'},{status:502});
  const fields=Object.entries(f.fields).map(([k,v])=>
   `<input type="hidden" name="${escapeHtml(k)}" value="${escapeHtml(String(v))}">`).join('');
  return new NextResponse(
   `<!doctype html><title>Pay</title><form method="post" action="${escapeHtml(f.action)}">${fields}</form><script>document.forms[0].submit()</script>`,
   {headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});
 }
 return NextResponse.json({error:'Payment could not start.'},{status:502});
}

export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 // Hard body cap before parsing; order number + email are length/format
 // bounded so neither can be used as an unbounded rate-limit/DB key.
 const raw=await readTextCapped(req,4096).catch(()=>null);
 if(raw===null)return NextResponse.json({error:'Request is too large.'},{status:413});
 let body:any=null;try{body=JSON.parse(raw)}catch{}
 const orderNumber=typeof body?.orderNumber==='string'?body.orderNumber.trim():'';
 const email=typeof body?.email==='string'?body.email.trim().toLowerCase().replace(/\.+$/,''):''; // trailing-dot = same mailbox
 if(!orderNumber||orderNumber.length>80||/[\u0000-\u001f\u007f]/.test(orderNumber)
  ||!email||email.length>200||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
  return NextResponse.json({error:'Enter your order number and email.'},{status:400});
 // Rate-limit on BOTH identities (plus the shared per-IP bucket inside
 // sharedRateLimited): rotating emails cannot brute-force order numbers,
 // and rotating order numbers cannot hammer one victim email.
 // No order-only bucket: rotating emails could burn it and lock the
 // real buyer out. Email+IP and the per-email ceiling already bound
 // phone guessing for the one email that can authorize this order.
 if(await sharedRateLimited(req,'payment-retry:'+slug,canonicalEmailIdentity(email)+'|'+trustedClientIp(req.headers),10,3600_000)
  ||await sharedRateLimited(req,'payment-retry-email:'+slug,canonicalEmailIdentity(email),30,3600_000)) // dec29-next57: alias rotations share the bucket
  return NextResponse.json({error:'Too many attempts. Try later.'},{status:429});
 const phone=typeof body?.phone==='string'
  ?foldPhoneDigits(body.phone).replace(/\D/g,'').slice(0,30):'';
 const store=await prisma.store.findUnique({where:{slug}});
 if(!store)return NextResponse.json({error:'Store not found'},{status:404});
 const order:any=await prisma.order.findFirst({where:{storeId:store.id,number:orderNumber}});
 // Email is not a secret and order numbers carry limited entropy, so
 // email alone never authorizes a new payment session: when the order
 // has a phone, the exact phone must also match (same generic 404 via
 // retry() either way — no existence oracle).
 // Format-insensitive like tracking/discount identity: the shopper who
 // typed 03xx at checkout and +923xx (or 00923xx) here is the same
 // person — exact-digit compare 404'd the real buyer. PK trunk/country
 // unified; other numbers still compare digit-for-digit.
 const orderPhone=normalizePhone(order?.phone);
 const authorized=!!order&&String(order.email||'').toLowerCase().replace(/\.+$/,'')===email
  &&orderPhone.length>=7&&normalizePhone(phone)===orderPhone;
 const r:any=await retry(req,slug,orderNumber,authorized);
 if(r instanceof NextResponse)return r;
 return NextResponse.json({ok:true,number:orderNumber,
  redirectUrl:r.session.redirectUrl,paymentForm:r.session.paymentForm,
  paymentExpiresAt:reservationExpiresAt(r.order).toISOString(),
  paymentRetryUrl:r.session.retryUrl});
}

export const HEAD=consumingHeadResponse;
