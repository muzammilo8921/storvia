import Link from 'next/link';import {notFound} from 'next/navigation';
import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';import {money} from '@/lib/utils';import {OrderDetailStatus,OrderStatusPill} from '@/components/order-detail-status';import {OrderRefund} from '@/components/order-refund';import {isOwnerAdmin} from '@/lib/tenant';import {paymentMethodLabel,orderTotalsMismatch} from '@/lib/order-detail';import {TaxIdLine} from '@/components/tax-id-line';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string;id:string}>}){
 const {storeSlug,id}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 const order=await prisma.order.findFirst({where:{id,storeId:ctx.store.id},include:{items:true}});
 if(!order)notFound();
 return <div><Link href={`/dashboard/${storeSlug}/orders`} className="muted">← Orders</Link>
 <h1 style={{marginTop:10}}>{order.number} <OrderStatusPill status={order.status}/></h1><p className="muted">Placed {order.createdAt.toLocaleString()} · Updated {order.updatedAt.toLocaleString()} · {paymentMethodLabel(order.paymentMethod)}</p>
 <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(300px,1fr))',marginTop:20,alignItems:'start'}}>
  <div className="card"><h3 style={{marginTop:0}}>Items</h3>
   <table><tbody>{order.items.map(i=><tr key={i.id}><td>{i.title}{i.variant?` (${i.variant})`:''}<br/><span className="muted">{money(i.price)} × {i.quantity}</span></td><td>{money(i.price*i.quantity)}</td></tr>)}</tbody></table>
   <table style={{marginTop:14}}><tbody>
    <tr><td>Subtotal</td><td>{money(order.subtotal)}</td></tr>
    <tr><td>Discount</td><td>-{money(order.discount)}</td></tr>
    <tr><td>Shipping</td><td>{money(order.shipping)}</td></tr>
    <tr><td>Tax</td><td>{money(order.tax)}</td></tr>
    <tr><td><b>Total</b></td><td><b>{money(order.total)}</b></td></tr>
   </tbody></table>
   <TaxIdLine settings={ctx.store.settings} variant="note"/>
   {order.discountCode&&<p className="muted">Discount code: {order.discountCode}</p>}
   {order.giftCardCode&&<p className="muted">Gift card: {order.giftCardCode}</p>}
   {order.note&&<p className="muted">Note: {order.note}</p>}{orderTotalsMismatch(order)&&<p style={{color:'#92400e',fontWeight:600,fontSize:13}}>Totals check: subtotal − discount + shipping + tax does not equal the stored total.</p>}
  </div>
  <div>
   <div className="card"><h3 style={{marginTop:0}}>Customer</h3><p>{order.name}<br/><a href={`mailto:${order.email}`}>{order.email}</a>{order.phone&&<><br/><a href={`tel:${order.phone}`}>{order.phone}</a></>}{(order.address||order.city)&&<><br/>{[order.address,order.city].filter(Boolean).join(', ')}</>}</p></div>
   <div className="card" style={{marginTop:18}}><h3 style={{marginTop:0}}>Status</h3><OrderDetailStatus slug={storeSlug} id={order.id} status={order.status}/></div>
   {isOwnerAdmin(ctx.role)&&<OrderRefund slug={storeSlug} id={order.id} status={order.status} total={order.total}/> }
  </div>
 </div></div>
}
