import '../storefront-polish.css';

import Link from 'next/link';import {getStore} from '@/lib/store';import {PurchaseEvent} from '@/components/pixels';import {prisma} from '@/lib/prisma';import {parseCheckoutSettings} from '@/lib/checkout-settings';import {TaxIdLine} from '@/components/tax-id-line';import {PaymentRetryForm} from '@/components/payment-retry';import {ConfirmationActions} from '@/components/confirmation-actions';import {BankCopy} from '@/components/bank-copy';import {verifyOrderProof} from '@/lib/order-proof';
import {cookies} from 'next/headers';import {whatsappConfig,whatsappChatLink} from '@/lib/whatsapp';import {ShopperHelp} from '../shopper-help';import {hasApp} from '@/lib/apps';
import {LOCALE_COOKIE,resolveStoreLocale,t} from '@/lib/i18n';import {minorToMajor,currencyExponent} from '@/lib/markets'; // dec29-next53: refund rakam minor units se
export const metadata={title:'Order confirmation',robots:{index:false,follow:false}};
const fmt=(n:number,currency='Rs')=>{const v=Number.isFinite(Number(n))?Math.max(0,Number(n)):0;return /^(rs|pkr)$/i.test(String(currency||'').trim())?Math.round(v).toLocaleString('en-US'):v.toLocaleString('en-US',{maximumFractionDigits:currencyExponent(currency)})}; // dec30-next85 manfi/NaN rakam raseed par jhoot thi
const cap=(v:any,n:number)=>typeof v==='string'?v.slice(0,n):'';
const maskEmail=(v:any)=>{const e=String(v||'').trim();const m=e.match(/^(.)[^@\s]*(@[^@\s]+)$/);return m?`${m[1]}•••${m[2]}`:'•••'}; // dec29-next77: @ baghair wala email poora dikh jata tha, masked ka dawa jhoot
export default async function Page({params,searchParams}:{params:Promise<{storeSlug:string}>;searchParams:Promise<any>}){
 const {storeSlug}=await params;const spRaw=await searchParams;
 const firstParam=(v:any)=>Array.isArray(v)?String(v[0]||''):String(v||''); // dec29-next77: ?q=a&q=b array "a,b" talash/filter ban jata tha, pehla wala hi sach
 const sp:any=Object.fromEntries(Object.entries(spRaw||{}).map(([k,v])=>[k,firstParam(v)]));const store=await getStore(storeSlug);const found=sp.order&&store?await prisma.order.findFirst({where:{number:String(sp.order),storeId:store.id,status:{not:'draft'}},include:{items:{include:{product:{select:{kind:true,requiresShipping:true}}}}}}).catch(()=>null):null;
 // Proof only: signed link token. The order number alone (sequential),
 // or knowing the checkout email/phone, reveals nothing here — tracking
 // (order + mobile/email) is the door for shoppers without this link.
 const proofOk=!!found&&store&&verifyOrderProof(String(sp.proof||''),store.id,found.id);
 const ord=proofOk?found:null;
 // The database order is the source of truth: never show a total or payment
 // method taken from the URL, which anyone could edit in the address bar.
 const locale=resolveStoreLocale((await cookies()).get(LOCALE_COOKIE)?.value,store?.settingsObj);
 const currencyRaw=(ord as any)?.currency?((ord as any).currency==='PKR'?'Rs':(ord as any).currency):(store?.themeObj.currency||'Rs');
 const currency=typeof currencyRaw==='string'&&currencyRaw.trim()?currencyRaw.trim().slice(0,12):'Rs'; // dec30-next85 object/be-had currency
 const slugPath=encodeURIComponent(storeSlug); // dec30-next85 slug raw hrefs tod deta tha
 if(!ord)return <div className="card sv-receipt" style={{textAlign:'center',padding:'clamp(24px,6vw,56px) clamp(16px,5vw,56px)',maxWidth:640,margin:'30px auto'}}>
  <h1>Ye link kaam nahi kar raha</h1>
  <p className="muted">Order is link se nahi mila — link purana / expire ho sakta hai, ya order number adhoora copy hua hai. Agar order ho gaya tha to order number se track kar lein (email ya mobile number ke saath). Track kiye baghair dobara order ya dobara payment na karein.</p>
  <div className="row" style={{justifyContent:'center',marginTop:20,flexWrap:'wrap',gap:10}}>
   <Link className="btn" style={{minHeight:52,alignItems:'center'}} href={`/s/${slugPath}/track`}>{t('trackOrder',locale)}</Link>
   <Link className="btn secondary" style={{minHeight:52,alignItems:'center'}} href={`/s/${slugPath}/shop`}>{t('continueShopping',locale)}</Link>
  </div>
  {store&&<ShopperHelp slug={storeSlug} context="order confirmation" whatsappNumber={hasApp(store as any,'whatsapp')?whatsappConfig(store.settingsObj).number:''}/>}
 </div>;
 // dec28-next30: deposit preorder — total is only the advance; the
 // reservation holds the balance due at release. Proof-gated above.
 const preorderBalance=await (prisma as any).preorderReservation.aggregate({where:{orderId:ord.id,status:{in:['reserved','released']}},_sum:{balanceDue:true}}).then((r:any)=>r?._sum?.balanceDue||0).catch(()=>0);
 // dec29-next49: sab items download/membership hon to parcel/rider
 // wording jhoot hai (next47/48 residual); product delete ho to parcel
 // wording hi rehti hai.
 const noShip=ord.items.length>0&&ord.items.every((i:any)=>i.product&&(['digital','membership'].includes(i.product.kind)||i.product.requiresShipping===false));
 const bank=ord.paymentMethod==='bank_transfer';const bankDetails=cap((store?.settingsObj as any)?.bankDetails,1000);
 const waHelp=store&&hasApp(store as any,'whatsapp')
  ?whatsappChatLink(whatsappConfig(store.settingsObj).number,`Assalamualaikum, mere order ${ord.number} ke baray mein madad chahiye. Payment screenshot bhej raha/rahi hoon.`)
  :null;
 // Status-aware heading: a cancelled/failed/awaiting-payment order must
 // never read "Order placed" (nor fire a Purchase pixel). COD/bank orders
 // are paymentStatus 'pending' yet genuinely placed; online orders sit at
 // 'awaiting_payment' until the provider webhook confirms.
 const payStatus=String((ord as any).paymentStatus||'pending');
 const state=ord.status==='cancelled'||payStatus==='cancelled'?'cancelled'
  :ord.status==='failed'||payStatus==='failed'?'failed'
  :payStatus==='awaiting_payment'||ord.status==='awaiting_payment'?'awaiting'
  :ord.status==='draft'?'draft'
  :ord.status==='refunded'||payStatus==='refunded'?'refunded'
  :payStatus==='partially_refunded'?'partially_refunded'
  :ord.status==='returned'?'returned':'placed';
 const heading=state==='placed'?`${t('orderPlaced',locale)}!`
  :locale==='ur-Latn'?(state==='cancelled'?'Order cancel ho gaya':state==='failed'?'Payment nahi hui':state==='awaiting'?'Payment ka intezar hai':state==='draft'?'Order confirm nahi hua':state==='refunded'?'Paisay wapas ho gaye':state==='partially_refunded'?'Kuch paisay wapas hue':'Order wapas ho gaya')
  :locale==='ur'?(state==='cancelled'?'آرڈر منسوخ ہو گیا':state==='failed'?'ادائیگی نہیں ہوئی':state==='awaiting'?'ادائیگی کا انتظار ہے':state==='draft'?'آرڈر تصدیق شدہ نہیں':state==='refunded'?'رقم واپس ہو گئی':state==='partially_refunded'?'کچھ رقم واپس ہوئی':'آرڈر واپس ہو گیا')
  :state==='cancelled'?'Order cancelled'
  :state==='failed'?'Payment failed'
  :state==='awaiting'?'Awaiting payment'
  :state==='draft'?'Order not confirmed'
  :state==='refunded'?'Order refunded'
  :state==='partially_refunded'?'Order partially refunded':'Order returned';
 const refundMajor=minorToMajor((ord as any).refundedMinor||0,(ord as any).currency||'PKR'); // dec29-next53/58
 const dueMajor=Math.max(0,ord.total-refundMajor); // dec29-next63: refund ke baad due = kul − refund (bank/COD kul maangna overpay tha)
 const stateNote=state==='cancelled'?`Ye order cancel ho gaya hai, ${noShip?'download / membership nahi milegi':(ord as any).shippingMethod==='pickup'?'pickup nahi hoga':'parcel nahi aayega'}. Paisay dene nahi hain — pehle de diye thay to store wapas karega.` // dec29-next59 pickup
  :state==='failed'?'Payment nahi hui, is liye order confirm nahi hai. Dobara order karein ya store se rabta karein — paisay kat gaye hon to dobara pay na karein, pehle payment screenshot store ko dikhayein (card number kabhi na bhejein).'
  :state==='awaiting'?'Order mil gaya hai, payment abhi confirm nahi hui. Abhi pay kiya hai to kuch minute rukain — clear hote hi update milegi. Dobara pay bilkul na karein.'
  :state==='draft'?'Ye order abhi confirm nahi hua — is par paisay dene nahi hain, parcel/download ki umeed na rakhein. Confirmation ki umeed thi to store se rabta karein.'
  :state==='refunded'?(refundMajor>0?'Is order ke paisay wapas ho gaye hain — rakam neeche likhi hai. Dobara order/payment na karein jab tak store na kahe.':'Is order ke paisay wapas ho gaye hain. Dobara order/payment na karein jab tak store na kahe.')
  :state==='partially_refunded'?(ord.status==='delivered'?'Order mil gaya hai — kuch paisay wapas hue hain, baaki order mukammal hai.':'Is order ke kuch paisay wapas hue hain — baaki order waisa hi hai.')
  :state==='returned'?(refundMajor>0?'Ye order wapas ho gaya hai aur paisay wapas hue hain — rakam neeche likhi hai, dobara kuch dena nahi hai.':'Ye order wapas ho gaya hai — paisay wapas hue ya nahi, ye yahan tay nahi hai; dobara kuch na dein, store se order number de kar pooch lein.'):'';
 // Seller's thank-you message (dashboard checkout settings). The checkout API
 // already returns it, but CheckoutForm discards it on redirect, so read it
 // from store settings here — also correct on refresh / direct link.
 const thankYouRaw=store?parseCheckoutSettings(store.settings).thankYouMessage.trim():'';
 const thankYou=thankYouRaw==='Thank you! Your order has been placed.'?'Shukriya! Aap ka order mil gaya hai.':thankYouRaw.slice(0,500); // dec29-next60: platform default Roman, seller ka apna paighaam waisa hi
 return <div className="card sv-receipt" style={{textAlign:'center',padding:'clamp(24px,6vw,56px) clamp(16px,5vw,56px)',maxWidth:640,margin:'30px auto'}}>
  <div className="icon" style={{margin:'0 auto 16px',width:64,height:64,borderRadius:20,fontSize:28}}>{state==='placed'?'✓':state==='awaiting'?'…':'!'}</div>
  {state==='placed'&&(payStatus==='paid'||ord.status==='delivered')&&ord.total>0&&<PurchaseEvent order={ord.number} total={ord.total} currency={currency} items={ord.items.map(i=>({item_id:i.productId||i.id,item_name:i.title,price:i.price,quantity:i.quantity}))}/>}<h1>{heading}</h1>
  {stateNote&&<p className="muted" style={{maxWidth:440,margin:'0 auto'}}>{stateNote}</p>}
  {state==='placed'&&thankYou&&<p className="muted" style={{whiteSpace:'pre-line',maxWidth:440,margin:'0 auto'}}>{thankYou}</p>}
  <p>{t('orderNumber',locale)}: <bdi><b>{ord.number}</b></bdi></p>
  {(state==='placed'||state==='awaiting')&&(ord.email||ord.phone||ord.city)&&<p className="muted" style={{fontSize:14}}>
   {ord.email&&<>Update is email par jayegi: <b>{maskEmail(ord.email)}</b></>}
   {ord.phone&&<> · {noShip||(ord as any).shippingMethod==='pickup'?'Store is number par rabta kar sakta hai':'Rider / store is number par call kar sakta hai'}: <b dir="ltr">•••{String(ord.phone).replace(/[^0-9]/g,'').slice(-4)}</b></>}
   {ord.city&&!noShip&&<> · {cap(ord.city,60)}</>}
   <br/>Number ya address ghalat hai to store ko foran bata dein — {noShip?'store confirm se pehle':(ord as any).shippingMethod==='pickup'?'pickup se pehle':'parcel nikalne se pehle'} theek ho jayega.
   {store&&hasApp(store as any,'whatsapp')&&whatsappChatLink(whatsappConfig(store.settingsObj).number,`Assalamualaikum, mere order ${ord.number} mein correction hai: `)&&<> {' '}
    <a href={whatsappChatLink(whatsappConfig(store.settingsObj).number,`Assalamualaikum, mere order ${ord.number} mein correction hai: `)!}
     target="_blank" rel="noreferrer" style={{fontWeight:800,color:'#15803d',display:'inline-flex',alignItems:'center',minHeight:52}}>WhatsApp par correction bhej dein</a></>}</p>}
  <div style={{textAlign:'start',margin:'20px auto',maxWidth:440}}>
   {ord.items.map(i=><div key={i.id} className="row" style={{justifyContent:'space-between',gap:12,flexWrap:'wrap'}}><span style={{minWidth:0,overflowWrap:'anywhere'}}>{cap(i.title,160)||'Cheez'}{i.variant?` (${cap(i.variant,80)})`:''} × {i.quantity}</span><b>{currency} {fmt(i.price*i.quantity,currency)}</b></div>)}
   <hr/>
   <div className="row" style={{justifyContent:'space-between'}}><span className="muted">{t('subtotal',locale)}</span><span>{currency} {fmt(ord.subtotal,currency)}</span></div>
   {/* Split tenders so the lines sum to the total: ord.discount bundles
       promo+gift, and loyalty was missing entirely. Legacy orders with
       no split fields fall back to the single discount row. */}
   {(ord as any).promoDiscount>0&&<div className="row" style={{justifyContent:'space-between'}}><span className="muted">{t('discount',locale)}{ord.discountCode?` (${cap(ord.discountCode,40)})`:''}</span><span>−{currency} {fmt((ord as any).promoDiscount,currency)}</span></div>}
   {(ord as any).giftCardAmount>0&&<div className="row" style={{justifyContent:'space-between'}}><span className="muted">{t('giftCard',locale)}</span><span>−{currency} {fmt((ord as any).giftCardAmount,currency)}</span></div>}
   {(ord as any).loyaltyDiscount>0&&<div className="row" style={{justifyContent:'space-between'}}><span className="muted">Loyalty points istemal hue{(ord as any).loyaltyPointsRedeemed?` (${(ord as any).loyaltyPointsRedeemed})`:''}</span><span>−{currency} {fmt((ord as any).loyaltyDiscount,currency)}</span></div>}
   {ord.discount>0&&!((ord as any).promoDiscount>0)&&!((ord as any).giftCardAmount>0)&&<div className="row" style={{justifyContent:'space-between'}}><span className="muted">{t('discount',locale)}</span><span>−{currency} {fmt(ord.discount,currency)}</span></div>}
   <div className="row" style={{justifyContent:'space-between'}}><span className="muted">{noShip?'Download / membership — delivery nahi hai':(ord as any).shippingMethod==='pickup'?'Khud le jayein (pickup)':(ord as any).shippingMethod==='local'?'Qareebi delivery':t('shipping',locale)}{(ord as any).shippingRate?` (${cap((ord as any).shippingRate,60)})`:''}{(ord as any).shippingDiscount>0&&<span style={{display:'block',fontSize:13,color:'#65a30d',fontWeight:600}}>Code se delivery ke {currency} {fmt((ord as any).shippingDiscount,currency)} kam ho gaye hain</span>}</span><span>{ord.shipping>0?`${currency} ${fmt(ord.shipping,currency)}`:'Charges nahi lage'}</span></div>
   {(ord as any).shippingMethod==='pickup'&&(ord as any).pickupLocation&&state==='placed'&&ord.status!=='delivered' /* dec29-next63: unpaid par pickup/delivery wada nahi */ &&<p className="muted" style={{margin:'4px 0'}}>Pickup yahan se: {cap((ord as any).pickupLocation,200)}{bank&&payStatus!=='paid'?' — transfer confirm honay ke baad pickup hoga, pehle store se confirm kar lein':(ord as any).deliveryEstimate?` — ${cap((ord as any).deliveryEstimate,120)}`:''}</p>} {/* dec29-next69 bank-unpaid pickup wada */}
   {state==='placed'&&ord.status!=='delivered'&&!noShip&&!((ord as any).shippingMethod==='pickup'&&(ord as any).pickupLocation)&&(ord as any).deliveryEstimate&&<p className="muted" style={{margin:'4px 0'}}>{(ord as any).shippingMethod==='pickup'?'Tayyar hone ka andaza':t('delivery',locale)}: {cap((ord as any).deliveryEstimate,120)}</p>}
   {ord.tax>0&&<div className="row" style={{justifyContent:'space-between'}}><span className="muted">{cap((ord as any).taxLabel,60)||t('tax',locale)}{(ord as any).taxRate?` (${(ord as any).taxRate}%)`:''}{(ord as any).taxInclusive?' shamil hai':''}</span><span>{currency} {fmt(ord.tax,currency)}</span></div>}
   {(ord as any).codFee>0&&<div className="row" style={{justifyContent:'space-between'}}><span className="muted">{t('codFee',locale)}</span><span>{currency} {fmt((ord as any).codFee,currency)}</span></div>}
   {(ord as any).giftWrap&&<div className="row" style={{justifyContent:'space-between'}}><span className="muted">Gift wrap (tohfa bandhna)</span><span>{(ord as any).giftWrapFee>0?`${currency} ${fmt((ord as any).giftWrapFee,currency)}`:t('free',locale)}</span></div>}
   {(ord as any).tip>0&&<div className="row" style={{justifyContent:'space-between'}}><span className="muted">Tip (extra khushi)</span><span>{currency} {fmt((ord as any).tip,currency)}</span></div>}
   {(ord as any).giftMessage&&<p className="muted" style={{margin:'4px 0',whiteSpace:'pre-line'}}>Gift par likha paighaam: {cap((ord as any).giftMessage,500)}</p>}
   <TaxIdLine settings={store?.settings}/>
   <div className="row" style={{justifyContent:'space-between',gap:12,flexWrap:'wrap'}}><span style={{minWidth:0,overflowWrap:'anywhere'}}>{t('total',locale)} ({ord.paymentMethod==='bank_transfer'?t('bankTransfer',locale):ord.paymentMethod==='cod'?t('cashOnDelivery',locale):ord.paymentMethod==='card'?'Card (online payment)':ord.paymentMethod==='wallet'?'Wallet (online payment)':cap(ord.paymentMethod,40).replace(/_/g,' ')})</span><b>{currency} {fmt(ord.total,currency)}</b></div>
   {/* dec28-next32: balance sat ABOVE total inside the summary, so the
       lines looked like they summed to total+balance; bank-transfer note
       never mentioned it; awaiting-payment hid it entirely. Below total,
       labelled outside it, for placed + awaiting. */}
   {preorderBalance>0&&(state==='placed'||state==='awaiting'||state==='partially_refunded')&&<div className="row" style={{justifyContent:'space-between',gap:12,flexWrap:'wrap',color:'#b45309',fontWeight:600,marginTop:6}}><span>Pre-order ke baaki paisay (release par, upar walay kul mein shamil nahi)</span><span>{currency} {fmt(preorderBalance,currency)}</span></div>}
   {refundMajor>0&&<div className="row" style={{justifyContent:'space-between',gap:12,flexWrap:'wrap',fontWeight:600,marginTop:6}}><span>Paisay wapas hue (refund)</span><span>−{currency} {fmt(refundMajor,currency)}</span></div>}
   {state==='partially_refunded'&&bank&&['pending','confirmed','processing','ready_for_pickup','shipped'].includes(ord.status)&&<p className="muted" style={{margin:'6px 0 0'}}>{dueMajor>0?<>Bank transfer baaki hai to ab <b>{currency} {fmt(dueMajor,currency)}</b> transfer karein — kul {currency} {fmt(ord.total,currency)} mein se {currency} {fmt(refundMajor,currency)} wapas ho chuke hain, is se zyada na dein. Reference mein order number {ord.number} likhein; transfer kar diya hai to dobara na karein.</>:'Is order par ab transfer nahi karna — refund ke baad baaki kuch nahi bacha.'}</p>} {/* dec29-next63: partial-refund bank due gayab tha */}
   {state==='partially_refunded'&&ord.paymentMethod==='cod'&&['pending','confirmed','processing','ready_for_pickup','shipped'].includes(ord.status)&&<p className="muted" style={{margin:'6px 0 0'}}>{Math.max(0,ord.total-refundMajor)>0?<>{noShip?'Store ko':(ord as any).shippingMethod==='pickup'?'Pickup par store ko':'Parcel milne par rider ko'} ab <b>{currency} {fmt(Math.max(0,ord.total-refundMajor),currency)}</b> cash dein — kul {currency} {fmt(ord.total,currency)} mein se {currency} {fmt(refundMajor,currency)} wapas ho chuke hain, is se zyada nahi dena.</>:'Is order par ab cash nahi dena — refund ke baad baaki kuch nahi bacha.'}</p>}
  </div>
  {state!=='placed'?null:payStatus==='paid'?<p className="muted">Payment mil gayi hai — dobara cash ya transfer na dein. Shukriya!{preorderBalance>0?<> Pre-order ke baaki {currency} {fmt(preorderBalance,currency)} release par alag dene honge.</>:''}</p>:bank&&ord.status==='delivered'&&(payStatus==='paid'||dueMajor<=0)?<p className="muted">Order mil gaya hai — dobara transfer na karein{preorderBalance>0?<>; pre-order ke baaki {currency} {fmt(preorderBalance,currency)} release par alag dene honge</>:''}. Store kahe ke kuch baaki hai to pehle order number se confirm karein.</p>:bank
   ?dueMajor<=0?<p className="muted">Is order par transfer nahi karna — kul rakam {currency} {fmt(ord.total,currency)} hai{refundMajor>0?`, ${currency} ${fmt(refundMajor,currency)} wapas ho chuke hain`:''}, baaki kuch nahi bacha{preorderBalance>0?<>; pre-order ke baaki {currency} {fmt(preorderBalance,currency)} release par alag dene honge</>:''}.</p>
   :<>{bankDetails?<div className="success" style={{textAlign:'start',whiteSpace:'pre-line',overflowWrap:'anywhere',maxWidth:440,margin:'0 auto'}}><b>{currency} {fmt(dueMajor,currency)} is account mein transfer karein{refundMajor>0?` (kul ${currency} ${fmt(ord.total,currency)} mein se ${currency} ${fmt(refundMajor,currency)} wapas ho chuke hain, is se zyada na dein)`:''}{preorderBalance>0?` — pre-order ke baaki ${currency} ${fmt(preorderBalance,currency)} release par alag dene honge, abhi nahi`:''}:</b>{'\n'}{bankDetails}{'\n'}Payment reference mein order number {ord.number} zaroor likhein, warna store ko pata nahi chalega paisay kis order ke hain.<BankCopy details={bankDetails} amount={dueMajor} currency={currency} orderNumber={ord.number}/></div>
   :<div className="success" style={{textAlign:'start',overflowWrap:'anywhere',maxWidth:440,margin:'0 auto'}}><b>Bank transfer baaki hai: {currency} {fmt(dueMajor,currency)}</b>{refundMajor>0?` (kul ${currency} ${fmt(ord.total,currency)} mein se ${currency} ${fmt(refundMajor,currency)} wapas ho chuke hain)`:''} — lekin bank details yahan nahi hain. Store se order number {ord.number} de kar account details lein; baghair confirm kiye kisi aur account mein paisay na bhejein.</div>}<p className="muted">Transfer milte hi order confirm ho jayega. {waHelp
     ?<>Screenshot <a href={waHelp} target="_blank" rel="noreferrer" style={{fontWeight:800,color:'#15803d',display:'inline-flex',alignItems:'center',minHeight:52}}>store ko WhatsApp kar dein</a> to jaldi confirm hoga (card number kabhi na bhejein).</>
     :'Payment screenshot apne paas rakhein aur store se rabta karke dikha dein (card number kabhi na bhejein).'}</p></>
   :ord.paymentMethod==='cod'?<>{ord.status==='delivered'?<p className="muted">Order mil gaya hai — COD cash dobara na dein{preorderBalance>0?<>; pre-order ke baaki {currency} {fmt(preorderBalance,currency)} release par alag dene honge</>:''}. Store kahe ke kuch baaki hai to pehle order number se confirm karein.</p>:dueMajor>0?<p className="muted">{noShip?'Store ko':(ord as any).shippingMethod==='pickup'?'Pickup par store ko':'Parcel milne par rider ko'} <b>{currency} {fmt(dueMajor,currency)}</b> cash dein{refundMajor>0?` (kul ${currency} ${fmt(ord.total,currency)} mein se ${currency} ${fmt(refundMajor,currency)} wapas ho chuke hain)`:''}{preorderBalance>0?<> — pre-order ke baaki {currency} {fmt(preorderBalance,currency)} release par alag dene honge</>:' — is se zyada nahi'}. Khulay paisay ready rakhein.</p>:<p className="muted">Is order par cash nahi dena — kul rakam {currency} {fmt(ord.total,currency)} hai{refundMajor>0?`, ${currency} ${fmt(refundMajor,currency)} wapas ho chuke hain, baaki kuch nahi bacha`:''}{preorderBalance>0?<> — pre-order ke baaki {currency} {fmt(preorderBalance,currency)} release par alag dene honge</>:''}.</p>}{ord.status!=='delivered'&&dueMajor>0&&!noShip&&(ord as any).shippingMethod!=='pickup'&&(store?.settingsObj as any)?.codInstructions&&<p className="muted" style={{whiteSpace:'pre-line',overflowWrap:'anywhere'}}>{cap((store!.settingsObj as any).codInstructions,500)}</p>}</>:<p className="muted">{(ord as any).paymentStatus==='paid'?'Payment mil gayi hai. Shukriya!':'Payment confirm ho rahi hai — clear hote hi update milegi. Dobara pay na karein.'}</p>}
  {state==='placed'&&ord.status==='pending'&&<p className="muted">Store call / WhatsApp par order confirm kar sakta hai — phone paas rakhein. Order number note kar lein — order number + email ya mobile number se kabhi bhi track kar sakte hain.</p>}
  {(state==='awaiting'||(state==='placed'&&ord.status!=='pending'))&&<p className="muted">Order number + email ya mobile number se kabhi bhi track kar sakte hain.</p>}
  {(state==='awaiting'||state==='failed')&&<>{/* No initialEmail: page masks email/phone, so the retry form must
     not unmask the full email (or persist it in sessionStorage). */}
  <PaymentRetryForm slug={storeSlug} initialNumber={ord.number} codEnabled={(store?.settingsObj as any)?.codEnabled===true}/>
  <p className="muted" style={{fontSize:13}}>Paisay kat chuke hain lekin yahan pending hai? Dobara pay na karein — kuch minute baad track karein{waHelp
     ?<>, ya <a href={waHelp} target="_blank" rel="noreferrer" style={{fontWeight:800,color:'#15803d',display:'inline-flex',alignItems:'center',minHeight:52}}>payment screenshot store ko WhatsApp kar dein</a></>
     :', ya payment screenshot apne paas rakh kar store se rabta karein'} (card number kabhi na bhejein). COD par switch karna hai to bhi store se keh dein; yahan se method change nahi hota.</p></>}
  <ConfirmationActions orderNumber={ord.number}/>
  <div className="row" style={{justifyContent:'center',marginTop:20,flexWrap:'wrap',gap:10}}>
   <Link className="btn" style={{minHeight:52,alignItems:'center'}} href={`/s/${slugPath}/track?order=${encodeURIComponent(ord.number)}`}>{t('trackOrder',locale)}</Link>
   <Link className="btn secondary" style={{minHeight:52,alignItems:'center'}} href={`/s/${storeSlug}/shop`}>{t('continueShopping',locale)}</Link>
   <Link className="btn secondary" style={{minHeight:52,alignItems:'center'}} href={`/s/${slugPath}/policies/returns`}>Wapsi / Returns</Link>
  </div>
  <p className="muted" style={{fontSize:13}}>Ye page sirf aapke khaas proof link se khulta hai — email/mobile masked dikhai dete hain, kisi aur ko order ki tafseel nahi milti.</p>
 </div>
}
