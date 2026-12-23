
import Link from 'next/link';import {getStore} from '@/lib/store';import {PurchaseEvent} from '@/components/pixels';import {prisma} from '@/lib/prisma';import {parseCheckoutSettings} from '@/lib/checkout-settings';import {TaxIdLine} from '@/components/tax-id-line';
import {cookies} from 'next/headers';
import {LOCALE_COOKIE,resolveStoreLocale,t} from '@/lib/i18n';
export const metadata={title:'Order placed',robots:{index:false,follow:false}};
const fmt=(n:number)=> (Math.round(n*100)/100).toLocaleString('en-US',{maximumFractionDigits:2});
export default async function Page({params,searchParams}:{params:Promise<{storeSlug:string}>;searchParams:Promise<any>}){
 const {storeSlug}=await params;const sp=await searchParams;const store=await getStore(storeSlug);const ord=sp.order&&store?await prisma.order.findFirst({where:{number:String(sp.order),storeId:store.id},include:{items:true}}).catch(()=>null):null;
 // The database order is the source of truth: never show a total or payment
 // method taken from the URL, which anyone could edit in the address bar.
 const locale=resolveStoreLocale((await cookies()).get(LOCALE_COOKIE)?.value,store?.settingsObj);
 const currency=(ord as any)?.currency?((ord as any).currency==='PKR'?'Rs':(ord as any).currency):(store?.themeObj.currency||'Rs');
 if(!ord)return <div className="card" style={{textAlign:'center',padding:56,maxWidth:640,margin:'30px auto'}}>
  <h1>Order not found</h1>
  <p className="muted">We could not find that order. If you just placed it, check your email for the order number, or track it below.</p>
  <div className="row" style={{justifyContent:'center',marginTop:20}}>
   <Link className="btn" href={`/s/${storeSlug}/track`}>{t('trackOrder',locale)}</Link>
   <Link className="btn secondary" href={`/s/${storeSlug}/shop`}>{t('continueShopping',locale)}</Link>
  </div>
 </div>;
 const bank=ord.paymentMethod==='bank_transfer';const bankDetails=String((store?.settingsObj as any)?.bankDetails||'');
 // Seller's thank-you message (dashboard checkout settings). The checkout API
 // already returns it, but CheckoutForm discards it on redirect, so read it
 // from store settings here — also correct on refresh / direct link.
 const thankYou=store?parseCheckoutSettings(store.settings).thankYouMessage.trim():'';
 return <div className="card" style={{textAlign:'center',padding:56,maxWidth:640,margin:'30px auto'}}>
  <div className="icon" style={{margin:'0 auto 16px',width:64,height:64,borderRadius:20,fontSize:28}}>✓</div>
  <PurchaseEvent order={ord.number} total={ord.total} currency={currency} items={ord.items.map(i=>({item_id:i.productId||i.id,item_name:i.title,price:i.price,quantity:i.quantity}))}/><h1>{t('orderPlaced',locale)}!</h1>
  {thankYou&&<p className="muted" style={{whiteSpace:'pre-line',maxWidth:440,margin:'0 auto'}}>{thankYou}</p>}
  <p>{t('orderNumber',locale)}: <bdi><b>{ord.number}</b></bdi></p>
  <div style={{textAlign:'start',margin:'20px auto',maxWidth:440}}>
   {ord.items.map(i=><div key={i.id} className="row" style={{justifyContent:'space-between',gap:12}}><span>{i.title}{i.variant?` (${i.variant})`:''} × {i.quantity}</span><b>{currency} {fmt(i.price*i.quantity)}</b></div>)}
   <hr/>
   <div className="row" style={{justifyContent:'space-between'}}><span className="muted">{t('subtotal',locale)}</span><span>{currency} {fmt(ord.subtotal)}</span></div>
   {ord.discount>0&&<div className="row" style={{justifyContent:'space-between'}}><span className="muted">{t('discount',locale)}</span><span>−{currency} {fmt(ord.discount)}</span></div>}
   <div className="row" style={{justifyContent:'space-between'}}><span className="muted">{(ord as any).shippingMethod==='pickup'?'Pickup':(ord as any).shippingMethod==='local'?'Local delivery':t('shipping',locale)}{(ord as any).shippingRate?` (${(ord as any).shippingRate})`:''}</span><span>{ord.shipping>0?`${currency} ${fmt(ord.shipping)}`:t('free',locale)}</span></div>
   {(ord as any).pickupLocation&&<p className="muted" style={{margin:'4px 0'}}>Pickup from {(ord as any).pickupLocation}{(ord as any).deliveryEstimate?` — ${(ord as any).deliveryEstimate}`:''}</p>}
   {!(ord as any).pickupLocation&&(ord as any).deliveryEstimate&&<p className="muted" style={{margin:'4px 0'}}>{t('delivery',locale)}: {(ord as any).deliveryEstimate}</p>}
   {ord.tax>0&&<div className="row" style={{justifyContent:'space-between'}}><span className="muted">{(ord as any).taxLabel||t('tax',locale)}{(ord as any).taxRate?` (${(ord as any).taxRate}%)`:''}{(ord as any).taxInclusive?' included':''}</span><span>{currency} {fmt(ord.tax)}</span></div>}
   {(ord as any).codFee>0&&<div className="row" style={{justifyContent:'space-between'}}><span className="muted">{t('codFee',locale)}</span><span>{currency} {fmt((ord as any).codFee)}</span></div>}
   {(ord as any).giftWrap&&<div className="row" style={{justifyContent:'space-between'}}><span className="muted">Gift wrap</span><span>{(ord as any).giftWrapFee>0?`${currency} ${fmt((ord as any).giftWrapFee)}`:t('free',locale)}</span></div>}
   {(ord as any).tip>0&&<div className="row" style={{justifyContent:'space-between'}}><span className="muted">Tip</span><span>{currency} {fmt((ord as any).tip)}</span></div>}
   <TaxIdLine settings={store?.settings}/>
   <div className="row" style={{justifyContent:'space-between'}}><span>{t('total',locale)} ({ord.paymentMethod==='bank_transfer'?t('bankTransfer',locale):ord.paymentMethod==='cod'?t('cashOnDelivery',locale):ord.paymentMethod})</span><b>{currency} {fmt(ord.total)}</b></div>
  </div>
  {bank
   ?<>{bankDetails&&<div className="success" style={{textAlign:'start',whiteSpace:'pre-line',maxWidth:440,margin:'0 auto'}}><b>Please transfer {currency} {fmt(ord.total)} to:</b>{'\n'}{bankDetails}{'\n'}Use order number {ord.number} as the payment reference.</div>}<p className="muted">Your order is confirmed once we receive the transfer.</p></>
   :ord.paymentMethod==='cod'?<><p className="muted">Pay {currency} {fmt(ord.total)} in cash when your order arrives.</p>{(store?.settingsObj as any)?.codInstructions&&<p className="muted" style={{whiteSpace:'pre-line'}}>{String((store!.settingsObj as any).codInstructions)}</p>}</>:<p className="muted">{(ord as any).paymentStatus==='paid'?'Payment received. Thank you!':'Payment is being confirmed. We will email you once it clears.'}</p>}
  <p className="muted">We will contact you to confirm. Track your order anytime with your order number and email.</p>
  <div className="row" style={{justifyContent:'center',marginTop:20}}>
   <Link className="btn" href={`/s/${storeSlug}/track`}>{t('trackOrder',locale)}</Link>
   <Link className="btn secondary" href={`/s/${storeSlug}/shop`}>{t('continueShopping',locale)}</Link>
  </div>
 </div>
}
