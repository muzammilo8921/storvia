import Link from 'next/link';import {notFound} from 'next/navigation';
import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';import {money,parseJSON,defaultSettings} from '@/lib/utils';
import {normalizeTimezone} from '@/lib/analytics-insights';import {OrderDetailStatus,OrderStatusPill} from '@/components/order-detail-status';import {OrderReturns} from '@/components/order-returns';import {isOwnerAdmin} from '@/lib/tenant';import {paymentMethodLabel,orderTotalsMismatch,parseOrderTimeline,orderReactivationBlocked} from '@/lib/order-detail'; // dec31-next124
import {OrderTimeline} from '@/components/order-timeline';
import {panelLabel} from '@/components/panel-label';import {parseTags} from '@/lib/customer-segments';import {TaxIdLine} from '@/components/tax-id-line';import {assessOrdersRisk,riskPill} from '@/lib/fraud';import {CourierBooking} from '@/components/courier-booking';import {OrderFulfilmentPanel} from '@/components/order-fulfilment-panel';import {codState,orderEditBlock} from '@/lib/order-fulfilment';import {OrderNextAction} from '@/components/order-next-action';
import {mailtoHref,telHref} from '@/lib/contact-links'; // dec30-next109 stored contact-URI gate
import {maskedActorIdentity} from '@/lib/whatsapp-otp-shared'; // dec31-next118
import {collectedMinorOf} from '@/lib/returns'; // dec31-next122
export const dynamic='force-dynamic';
export const metadata={title:'Order'}; // dec30-next99 own tab title (was layout default)
export default async function Page({params}:{params:Promise<{storeSlug:string;id:string}>}){
 const {storeSlug,id}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 const order=await prisma.order.findFirst({where:{id,storeId:ctx.store.id},include:{items:true,courierBookings:{orderBy:{createdAt:'desc'}}}});
 if(!order)notFound();
 let refundsLoaded=true;
 const [refunds,returnCases]=await Promise.all([
  // A failed refund lookup must not read as "no refund" and offer
  // reactivation the API 409s (next124) — fail closed below.
  prisma.refund.findMany({where:{storeId:ctx.store.id,orderId:order.id},orderBy:{createdAt:'desc'}}).catch(()=>{refundsLoaded=false;return[]}),
  prisma.returnCase.findMany({where:{storeId:ctx.store.id,orderId:order.id},orderBy:{createdAt:'desc'}}).catch(()=>[]),
 ]);
 // Timeline: stored events (status/note/tag/draft) + courier/refund/return
 // derived from their own tables (never duplicated into Order.timeline).
 const events=[
  ...parseOrderTimeline((order as any).timeline),
  ...(order as any).courierBookings.map((b:any)=>({id:`courier-${b.id}`,kind:'courier',
    body:`${panelLabel(b.courier)} ${panelLabel(b.status)}${b.trackingNumber?` · ${b.trackingNumber}`:''}`,actor:'',at:b.createdAt.toISOString()})),
  ...refunds.map((r:any)=>({id:`refund-${r.id}`,kind:'refund',
    body:`Refund ${r.number||''} ${panelLabel(r.status)} · ${(r.amountMinor/100).toLocaleString()} ${r.currency}${r.reason?` · ${r.reason}`:''}`,actor:maskedActorIdentity(r.actorEmail||''),at:r.createdAt.toISOString()})),
  ...returnCases.map((r:any)=>({id:`return-${r.id}`,kind:'return',
    body:`${panelLabel(r.kind)} ${r.number} · ${panelLabel(r.status)}${r.reasonCode?` · ${panelLabel(r.reasonCode)}`:''}`,actor:'',at:r.createdAt.toISOString()})),
  {id:'placed',kind:'created',body:order.status==='draft'?'Draft created':'Order placed',actor:'',at:order.createdAt.toISOString()},
 ].sort((a,b)=>b.at.localeCompare(a.at));
 const isDraft=order.status==='draft';
 const editBlock=orderEditBlock(order as any);
 const editProducts=isOwnerAdmin(ctx.role)?await prisma.product.findMany({where:{storeId:ctx.store.id,status:'active'},select:{id:true,title:true,price:true,stock:true,variants:{select:{id:true,title:true,price:true,stock:true}}},orderBy:{title:'asc'},take:200}).catch(()=>[]):[];
 const cod=codState(parseOrderTimeline((order as any).timeline));
 const cur=(order as any).currency||'Rs';
 const tz=normalizeTimezone({...defaultSettings,...parseJSON<any>(ctx.store.settings,{})}.timezone);
 const risk=(await assessOrdersRisk(ctx.store.id,[order]).catch(()=>new Map())).get(order.id);const pill=riskPill(risk);
 return <div><Link href={`/dashboard/${storeSlug}/orders`} className="muted panel-back">← Back to orders</Link>
 <h1 style={{marginTop:10,display:'flex',flexWrap:'wrap',gap:10,alignItems:'center'}}>{order.number} <OrderStatusPill status={order.status}/>{pill&&<span className="pill" style={{background:pill.bg,color:pill.fg}}>{pill.label}</span>}</h1>
 <p style={{margin:'2px 0 0',fontWeight:700}}>{order.name} · {money(order.total,cur)} · {paymentMethodLabel(order.paymentMethod)}{order.phone&&<> · {telHref(order.phone)?<a href={telHref(order.phone)!}>{order.phone}</a>:order.phone}</>}</p>
 <p className="muted" style={{marginTop:2}}>Placed {order.createdAt.toLocaleString(undefined,{timeZone:tz})} ({tz.replace('_',' ')})</p>
 {!isDraft&&<OrderNextAction slug={storeSlug} id={order.id} status={order.status}
   paymentMethod={order.paymentMethod} paymentStatus={(order as any).paymentStatus||'pending'}
   shippingMethod={(order as any).shippingMethod} hasCourier={(order as any).courierBookings.length>0}
   codConfirmed={cod.confirmed}/>}
 <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(300px,100%),1fr))',marginTop:20,alignItems:'start'}}>
  <div><div className="card"><h3 style={{marginTop:0}}>Items</h3>
   <table><tbody>{order.items.map(i=><tr key={i.id}><td>{i.title}{i.variant?` (${i.variant})`:''}<br/><span className="muted">{money(i.price,cur)} × {i.quantity}</span></td><td>{money(i.price*i.quantity,cur)}</td></tr>)}</tbody></table>
   <table style={{marginTop:14}}><tbody>
    <tr><td>Subtotal</td><td>{money(order.subtotal,cur)}</td></tr>
    {(order as any).promoDiscount>0&&<tr><td>Discount</td><td>-{money((order as any).promoDiscount,cur)}</td></tr>}
    {(order as any).giftCardAmount>0&&<tr><td>Gift card</td><td>-{money((order as any).giftCardAmount,cur)}</td></tr>}
    {(order as any).loyaltyDiscount>0&&<tr><td>Loyalty points{(order as any).loyaltyPointsRedeemed?` (${(order as any).loyaltyPointsRedeemed})`:''}</td><td>-{money((order as any).loyaltyDiscount,cur)}</td></tr>}
    {order.discount>0&&!((order as any).promoDiscount>0)&&!((order as any).giftCardAmount>0)&&<tr><td>Discount</td><td>-{money(order.discount,cur)}</td></tr>}
    <tr><td>{(order as any).shippingMethod==='pickup'?'Pickup':(order as any).shippingMethod==='local'?'Local delivery':'Shipping'}{(order as any).shippingRate?` (${(order as any).shippingRate}${(order as any).shippingZone?` · ${(order as any).shippingZone}`:''})`:''}</td><td>{money(order.shipping,cur)}</td></tr>
    {(order as any).codFee>0&&<tr><td>COD fee</td><td>{money((order as any).codFee,cur)}</td></tr>}
    {(order as any).giftWrap&&<tr><td>Gift wrap</td><td>{money((order as any).giftWrapFee||0,cur)}</td></tr>}
    {(order as any).tip>0&&<tr><td>Tip</td><td>{money((order as any).tip,cur)}</td></tr>}
    <tr><td>{(order as any).taxLabel||'Tax'}{(order as any).taxRate?` (${(order as any).taxRate}%)`:''}{(order as any).taxInclusive?' included':''}</td><td>{money(order.tax,cur)}</td></tr>
    <tr><td><b>Total</b></td><td><b>{money(order.total,cur)}</b></td></tr>
   </tbody></table>
   <TaxIdLine settings={ctx.store.settings} variant="note"/>
   {order.discountCode&&<p className="muted">Discount code: {order.discountCode}</p>}
   {order.giftCardCode&&<p className="muted">Gift card: {order.giftCardCode}</p>}
   {(order as any).pickupLocation&&<p className="muted">Pickup: {(order as any).pickupLocation}{(order as any).deliveryEstimate?` — ${(order as any).deliveryEstimate}`:''}</p>}
   {!(order as any).pickupLocation&&(order as any).deliveryEstimate&&<p className="muted">Delivery estimate: {(order as any).deliveryEstimate}</p>}
   {order.note&&<p className="muted">Note: {order.note}</p>}
   {(order as any).giftMessage&&<p className="muted">Gift message: {(order as any).giftMessage}</p>}
   {orderTotalsMismatch(order)&&<p style={{color:'#92400e',fontWeight:600,fontSize:13}}>Totals check: subtotal − discount + shipping + tax does not equal the stored total.</p>}
  </div>
   <OrderFulfilmentPanel slug={storeSlug} storeName={ctx.store.name}
     order={{id:order.id,number:order.number,status:order.status,paymentMethod:order.paymentMethod,
       name:order.name,email:order.email,phone:order.phone,address:order.address,city:order.city,
       province:(order as any).province||'',postalCode:(order as any).postalCode||'',note:order.note,
       discount:order.discount,shipping:order.shipping,taxRate:(order as any).taxRate||0,
       taxInclusive:!!(order as any).taxInclusive,total:order.total,currency:(order as any).currency||'Rs',
       items:order.items.map(i=>({id:i.id,productId:i.productId,title:i.title,variant:i.variant,price:i.price,quantity:i.quantity}))}}
     cod={cod}
     canEdit={isOwnerAdmin(ctx.role)} editBlock={editBlock} products={editProducts as any}/>
   <OrderTimeline slug={storeSlug} orderId={order.id} status={order.status}
     tags={parseTags((order as any).tags)} events={events} canManageDraft={isOwnerAdmin(ctx.role)}/>
  </div>
  <div>
   {risk&&risk.flags.length>0&&<div className="card" style={{marginBottom:18,borderColor:pill?.fg}}><h3 style={{marginTop:0}}>Risk check</h3><ul style={{margin:0,paddingLeft:18}}>{risk.flags.map((f:any)=><li key={f.code} style={{fontSize:13}}>{f.label}</li>)}</ul><p className="muted" style={{fontSize:13}}>From this store's order history only. Warning, not a block — confirm with the customer before dispatch.</p></div>}
   <div className="card"><h3 style={{marginTop:0}}>Customer</h3><p>{order.customerId?<Link href={`/dashboard/${storeSlug}/customers/${order.customerId}`}>{order.name}</Link>:order.name}<br/>{mailtoHref(order.email)?<a href={mailtoHref(order.email)!}>{order.email}</a>:order.email}{order.phone&&<><br/>{telHref(order.phone)?<a href={telHref(order.phone)!}>{order.phone}</a>:order.phone}</>}{(order.address||order.city)&&<><br/>{[order.address,order.city,(order as any).province,(order as any).postalCode].filter(Boolean).join(', ')}</>}</p></div>
   {!isDraft&&<><div className="card" style={{marginTop:18}}><h3 style={{marginTop:0}}>Change status</h3><p className="muted" style={{fontSize:13,marginTop:-6}}>Only to fix a mistake — the Next step above is the normal way.</p><OrderDetailStatus slug={storeSlug} id={order.id} status={order.status} canManage={isOwnerAdmin(ctx.role)} cancelBlocked={collectedMinorOf(order)-((order as any).refundedMinor||0)>0} reactivateBlocked={order.status==='cancelled'&&(!refundsLoaded||orderReactivationBlocked((order as any).paymentStatus,refunds.map((r:any)=>r.status)))}/></div>
   {isOwnerAdmin(ctx.role)&&<OrderReturns slug={storeSlug} order={{id:order.id,status:order.status,total:order.total,currency:(order as any).currency,paymentMethod:order.paymentMethod,paymentStatus:(order as any).paymentStatus,refundedMinor:(order as any).refundedMinor||0,paidMinor:(order as any).paidMinor||0,shipping:order.shipping,tax:order.tax}} products={editProducts as any}/>}
   <div id="courier-booking" style={{scrollMarginTop:90}}><CourierBooking slug={storeSlug} orderId={order.id}/></div></>}
  </div>
 </div></div>
}
