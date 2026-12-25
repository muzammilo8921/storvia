// Payment retry link for an unpaid online order.
// GET  ?order=<number>&token=<signed>  (link from confirmation email)
// POST {orderNumber, email}            (customer re-enters their email)
// Both only work while the reservation is live; after expiry the
// reservation is released (stock/discount/gift/loyalty restored) and the
// customer must order again. Never creates a second order.
import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {sharedRateLimited} from '@/lib/auth-guard';
import {verifyPaymentRetryToken} from '@/lib/payment-connections';
import {createPaymentSessionForOrder,releaseOrderReservation,
  releaseExpiredReservations,isReservationExpired,reservationExpiresAt} from '@/lib/payment-reservation';
import {isOnlinePaymentMethod} from '@/lib/checkout-payment';
import {escapeHtml} from '@/lib/utils';
export const dynamic='force-dynamic';

async function retry(req:Request,slug:string,orderNumber:string,authorized:boolean){
 const store=await prisma.store.findUnique({where:{slug}});
 if(!store)return NextResponse.json({error:'Store not found'},{status:404});
 await releaseExpiredReservations({storeId:store.id,limit:20}).catch(()=>0);
 const order:any=await prisma.order.findFirst({where:{storeId:store.id,number:orderNumber}});
 if(!order||!authorized)return NextResponse.json({error:'Order not found.'},{status:404});
 if(order.paymentStatus==='paid')
  return NextResponse.json({error:'This order is already paid.'},{status:409});
 if(!isOnlinePaymentMethod(order.paymentMethod))
  return NextResponse.json({error:'This order is not paid online.'},{status:400});
 if(!['awaiting_payment','failed'].includes(order.paymentStatus)||order.status==='cancelled')
  return NextResponse.json({error:'This payment link has expired. Please order again.'},{status:410});
 if(isReservationExpired(order)){
  await releaseOrderReservation(order.id,'expired').catch(()=>false);
  return NextResponse.json({error:'This payment link has expired. Please order again.'},{status:410});
 }
 try{
  const origin=new URL(req.url).origin;
  const session=await createPaymentSessionForOrder({store,order,origin,retry:true});
  return {session,order};
 }catch(e:any){
  if(e?.message==='RESERVATION_EXPIRED'){
   await releaseOrderReservation(order.id,'expired').catch(()=>false);
   return NextResponse.json({error:'This payment link has expired. Please order again.'},{status:410});
  }
  return NextResponse.json({error:String(e?.message||'Payment could not start.')},{status:502});
 }
}

export async function GET(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 const url=new URL(req.url);
 const orderNumber=String(url.searchParams.get('order')||'');
 const token=String(url.searchParams.get('token')||'');
 if(await sharedRateLimited(req,'payment-retry:'+slug,orderNumber,20,3600_000))
  return NextResponse.json({error:'Too many attempts. Try later.'},{status:429});
 const authorized=!!orderNumber&&verifyPaymentRetryToken(token,slug,orderNumber);
 const r:any=await retry(req,slug,orderNumber,authorized);
 if(r instanceof NextResponse)return r;
 if(r.session.redirectUrl)return NextResponse.redirect(r.session.redirectUrl,302);
 if(r.session.paymentForm){
  const f=r.session.paymentForm;
  const fields=Object.entries(f.fields).map(([k,v])=>
   `<input type="hidden" name="${escapeHtml(k)}" value="${escapeHtml(String(v))}">`).join('');
  return new NextResponse(
   `<!doctype html><title>Pay</title><form method="post" action="${escapeHtml(f.action)}">${fields}</form><script>document.forms[0].submit()</script>`,
   {headers:{'Content-Type':'text/html; charset=utf-8'}});
 }
 return NextResponse.json({error:'Payment could not start.'},{status:502});
}

export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 const body:any=await req.json().catch(()=>null);
 const orderNumber=String(body?.orderNumber||'').trim();
 const email=String(body?.email||'').trim().toLowerCase();
 if(!orderNumber||!email)
  return NextResponse.json({error:'Enter your order number and email.'},{status:400});
 if(await sharedRateLimited(req,'payment-retry:'+slug,email,10,3600_000))
  return NextResponse.json({error:'Too many attempts. Try later.'},{status:429});
 const store=await prisma.store.findUnique({where:{slug}});
 if(!store)return NextResponse.json({error:'Store not found'},{status:404});
 const order:any=await prisma.order.findFirst({where:{storeId:store.id,number:orderNumber}});
 const authorized=!!order&&String(order.email||'').toLowerCase()===email;
 const r:any=await retry(req,slug,orderNumber,authorized);
 if(r instanceof NextResponse)return r;
 return NextResponse.json({ok:true,number:orderNumber,
  redirectUrl:r.session.redirectUrl,paymentForm:r.session.paymentForm,
  paymentExpiresAt:reservationExpiresAt(r.order).toISOString(),
  paymentRetryUrl:r.session.retryUrl});
}
