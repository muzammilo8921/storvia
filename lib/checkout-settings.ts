// Agent 82 — Checkout settings: single source of truth, stored as
// Store.settings.checkout (JSON blob, no schema change). Defaults exactly
// reproduce the previous hardcoded checkout, so existing stores are unchanged
// until the merchant edits /dashboard/<slug>/settings/checkout.


export type CheckoutSettings={
 checkoutNotice:string;        // banner shown above the checkout form
 thankYouMessage:string;       // returned on order confirmation
 requirePhone:boolean;         // email optional on COD only (phone = identity, never a dummy email)
 companyField:'hidden'|'optional'|'required';
 showOrderNote:boolean;orderNoteRequired:boolean;orderNoteLabel:string;
 allowDiscountCodes:boolean;allowGiftCards:boolean;
 termsRequired:boolean;termsText:string;
 marketingOptInEnabled:boolean;marketingOptInLabel:string;marketingOptInDefaultChecked:boolean;
 maxQuantityPerItem:number;    // 1..99
 maxItemsPerOrder:number;      // total quantity cap, 0 = unlimited
 showCartNote:boolean;         // note field on the cart page, carried to the order
 tipEnabled:boolean;tipLabel:string;tipPresets:number[];allowCustomTip:boolean;
 giftMessageEnabled:boolean;giftWrapEnabled:boolean;giftWrapFee:number; // base currency, 0 = free wrap
};
export const defaultCheckoutSettings:CheckoutSettings={
 checkoutNotice:'',thankYouMessage:'Thank you! Your order has been placed.',
 requirePhone:true,companyField:'hidden',
 showOrderNote:true,orderNoteRequired:false,orderNoteLabel:'Order note (optional)',
 allowDiscountCodes:true,allowGiftCards:true,
 termsRequired:false,termsText:'I agree to the terms and conditions.',
 marketingOptInEnabled:false,marketingOptInLabel:'Email me offers and updates',
 marketingOptInDefaultChecked:false,maxQuantityPerItem:99,maxItemsPerOrder:0,
 showCartNote:true,tipEnabled:false,tipLabel:'Add a tip',tipPresets:[5,10,15],allowCustomTip:true,
 giftMessageEnabled:false,giftWrapEnabled:false,giftWrapFee:0,
};
import {parseStrictNumber,badNumericValue,isOnValue,isOffValue} from './validation';
const str=(v:any,max:number,fb='')=>typeof v==='string'?v.slice(0,max):fb;
// Wrong-type stored fields (next45 fixed the corrupt CONTAINER): a
// present "false"/0 is OFF and "true"/1 is ON; any other present value
// takes the restrictive side, never the permissive default —
// allowDiscountCodes:"false" re-allowed codes, termsRequired:"true"
// dropped the terms gate, maxQuantityPerItem:"x" lifted the cap to 99.
const bool=(v:any,fb:boolean,corrupt=fb)=>typeof v==='boolean'?v
 :v===undefined||v===null||v===''?fb
 :isOnValue(v)?true
 :isOffValue(v)?false:corrupt;
// Strict (next51): maxItemsPerOrder:[] read 0=UNLIMITED and
// maxQuantityPerItem:[99] lifted the cap past the corrupt guard.
const int=(v:any,fb:number,min:number,max:number,corrupt=fb)=>{
 if(v===undefined||v===null||v==='')return fb;
 const p=parseStrictNumber(v);if(p===null||p<0||!Number.isInteger(p))return corrupt; // dec29-next59 negative + dec29-next61 fractional: maxItemsPerOrder:0.5 floored to 0=UNLIMITED
 return Math.min(max,Math.max(min,p))};

export function normalizeCheckoutSettings(raw:unknown):CheckoutSettings{
 const o=(raw&&typeof raw==='object'&&!Array.isArray(raw))?raw as Record<string,any>:{};
 const d=defaultCheckoutSettings;
 const s:CheckoutSettings={
  checkoutNotice:str(o.checkoutNotice,300),thankYouMessage:str(o.thankYouMessage,500,d.thankYouMessage)||d.thankYouMessage,
  requirePhone:bool(o.requirePhone,d.requirePhone,true),
  // Present-but-invalid companyField dropped a required field to hidden.
  companyField:['hidden','optional','required'].includes(o.companyField)?o.companyField
    :(o.companyField===undefined?'hidden':'required'),
  showOrderNote:bool(o.showOrderNote,true,false),orderNoteRequired:bool(o.orderNoteRequired,false,true),
  orderNoteLabel:str(o.orderNoteLabel,80,d.orderNoteLabel)||d.orderNoteLabel,
  allowDiscountCodes:bool(o.allowDiscountCodes,true,false),allowGiftCards:bool(o.allowGiftCards,true,false),
  termsRequired:bool(o.termsRequired,false,true),termsText:str(o.termsText,300,d.termsText),
  marketingOptInEnabled:bool(o.marketingOptInEnabled,false),
  marketingOptInLabel:str(o.marketingOptInLabel,120,d.marketingOptInLabel),
  marketingOptInDefaultChecked:bool(o.marketingOptInDefaultChecked,false),
  maxQuantityPerItem:int(o.maxQuantityPerItem,99,1,99,1),maxItemsPerOrder:int(o.maxItemsPerOrder,0,0,10000,1),
  showCartNote:bool(o.showCartNote,true,false),
  tipEnabled:bool(o.tipEnabled,false),tipLabel:str(o.tipLabel,60,d.tipLabel)||d.tipLabel,
  tipPresets:(()=>{const a=Array.isArray(o.tipPresets)?[...new Set(o.tipPresets.map((n:any)=>parseStrictNumber(n)).filter((n:any)=>n!==null).map((n:any)=>Math.floor(n as number)).filter((n:number)=>n>=1&&n<=100))].sort((a:number,b:number)=>a-b).slice(0,5):[];return a.length?a:[...d.tipPresets]})(),
  allowCustomTip:bool(o.allowCustomTip,true),
  giftMessageEnabled:bool(o.giftMessageEnabled,false),giftWrapEnabled:bool(o.giftWrapEnabled,false),
  giftWrapFee:Math.min(100000,Math.max(0,Math.round((parseStrictNumber(o.giftWrapFee)||0)*100)/100)),
 };
 // giftWrapFee:[] was free wrap (array passed the boolean/NaN guard).
 if(badNumericValue(o.giftWrapFee))s.giftWrapEnabled=false;
 if(!s.showOrderNote)s.orderNoteRequired=false;
 if(!s.marketingOptInEnabled)s.marketingOptInDefaultChecked=false;
 return s;
}
/** Corrupt-but-present checkout config (next45): defaults re-allowed
 *  discount codes/gift cards, dropped required terms/phone and lifted
 *  quantity caps the seller had set — assertStoreSellable only proves
 *  the TOP blob parses, a corrupt `checkout` sub-object sailed through.
 *  Absent keeps defaults; present non-object fails closed. */
export const corruptCheckoutSettings:CheckoutSettings={
 ...defaultCheckoutSettings,requirePhone:true,
 orderNoteRequired:false,allowDiscountCodes:false,allowGiftCards:false,
 termsRequired:true,marketingOptInEnabled:false,marketingOptInDefaultChecked:false,
 maxQuantityPerItem:1,maxItemsPerOrder:1,tipEnabled:false,allowCustomTip:false,
 giftMessageEnabled:false,giftWrapEnabled:false,showCartNote:false,
};
const isObj=(v:unknown)=>!!v&&typeof v==='object'&&!Array.isArray(v);
/** From a Store.settings JSON string (or already-parsed object). */
export function parseCheckoutSettings(settings:unknown):CheckoutSettings{
 let o:unknown=settings;
 if(typeof settings==='string'){
  if(!settings.trim())return normalizeCheckoutSettings(undefined);
  try{o=JSON.parse(settings)}catch{o=null}
  if(!isObj(o))return{...corruptCheckoutSettings};
 }
 if(o!=null&&!isObj(o))return{...corruptCheckoutSettings};
 const sub=(o as any)?.checkout;
 if(sub!==undefined&&!isObj(sub))return{...corruptCheckoutSettings};
 return normalizeCheckoutSettings(sub);
}
export function validateCheckoutSettings(s:CheckoutSettings):string|null{
 if(s.termsRequired&&!s.termsText.trim())return 'Add the terms text customers must accept, or turn the terms checkbox off.';
 if(s.marketingOptInEnabled&&!s.marketingOptInLabel.trim())return 'Add a label for the marketing opt-in, or turn it off.';
 return null;
}
export type CheckoutSubmission={phone?:string;paymentMethod?:string;company?:string;note?:string;cartNote?:string;discountCode?:string;
 discountCodes?:string[];giftCardCode?:string;giftCardCodes?:string[];termsAccepted?:boolean;
 items?:{productId?:string;variantId?:string;sellingPlanId?:string;quantity:number}[];
 tipPercent?:number;tipCustomMinor?:number;giftWrap?:boolean;giftMessage?:string};
/** dec29-next65: true when any one item (product+variant, selling plan
 *  ignored) totals over `cap` across ALL lines — duplicate-line and
 *  plan/no-plan splits must not bypass the per-item cap. Lines without
 *  a productId aggregate together (fail closed, never per-line). */
export function perItemCapExceeded(
 items:{productId?:string;variantId?:string|null;quantity:number}[],cap:number):boolean{
 const totals=new Map<string,number>();
 for(const i of items||[]){
  const k=`${i.productId||''}:${i.variantId||''}`;
  const total=(totals.get(k)||0)+(Number(i.quantity)||0);
  if(total>cap)return true;
  totals.set(k,total);
 }
 return false;
}
/** Server-side enforcement; returns an error message or null. Mirrored in the form. */
export function validateCheckoutSubmission(s:CheckoutSettings,d:CheckoutSubmission):string|null{
 const phone=(d.phone||'').trim();
 const digits=phone.replace(/[^0-9]/g,'');
 // Letters/junk with 7 digits embedded (e.g. "abc1234567") used to pass and
 // then fail at the courier/WhatsApp step. Only dialable characters count.
 if(phone&&(!/^[+0-9][0-9\s().-]*$/.test(phone)||digits.length<7||digits.length>15))
  return 'Enter a valid phone number.';
 if(s.requirePhone&&!phone)return 'Enter a valid phone number.';
 // COD is confirmed/delivered by phone: require a reachable mobile even
 // when the store turned requirePhone off for prepaid orders.
 if(d.paymentMethod==='cod'&&(digits.length<9
  ||/^(\d)\1+$/.test(digits)||digits==='123456789'||digits==='987654321'
  ||digits.endsWith('123456789')
  // Sequential / repeating-pattern fakes that passed before
  // (03001234567, 03123456789, 03003003003) and landlines typed as
  // COD mobiles (042…, 021…): courier confirmation can never reach them.
  ||/^(?:923|03)(?:0123456|1234567|2345678|3456789|9876543|8765432)$/.test(digits)
  ||/^(?:92|0)(\d{3})\1+$/.test(digits)
  ||(/^(?:92|0)/.test(digits)&&!/^(?:923\d{9}|03\d{9})$/.test(digits))
  // Near-constant subscriber part (03000000001, 03211111112, alternating
  // 03010101010): <=2 distinct digits after the mobile prefix is a typed
  // fake, not a reachable courier number.
  ||(/^(?:923|03)\d{9}$/.test(digits)
    &&new Set(digits.slice(digits.startsWith('92')?3:2)).size<=2)))
  return 'Ye mobile number theek nahi lag raha — apna asal number likhein, rider isi par call karega.';
 if(s.companyField==='required'&&!(d.company||'').trim())return 'Company name is required.';
 if(s.orderNoteRequired&&!(d.note||'').trim())return `${s.orderNoteLabel.replace(/\s*\(optional\)\s*$/i,'')} is required.`;
 // Singular AND array forms: checkout accepts both, so checking only the
 // singular field let a forged discountCodes/giftCardCodes array bypass
 // the seller turning codes/cards off.
 if(!s.allowDiscountCodes&&((d.discountCode||'').trim()||(d.discountCodes||[]).some(c=>(c||'').trim())))return 'Discount codes are not accepted at this store.';
 if(!s.allowGiftCards&&((d.giftCardCode||'').trim()||(d.giftCardCodes||[]).some(c=>(c||'').trim())))return 'Gift cards are not accepted at this store.';
 if(s.termsRequired&&d.termsAccepted!==true)return 'Please accept the terms to place your order.';
 const items=d.items||[];
 // dec29-next65: aggregate per item before the cap — checking each LINE
 // let a shopper split one item over duplicate lines (2+2 under a cap
 // of 2, 99+99 under the hard cap; plan vs one-time lines of the same
 // variant are the same item). v1 orders already merged first; the
 // storefront validator did not. Checkout re-checks on resolved lines
 // (omitted variantId resolves to the default variant there).
 if(perItemCapExceeded(items,s.maxQuantityPerItem))
  return `Maximum ${s.maxQuantityPerItem} of any one item per order.`;
 if(s.maxItemsPerOrder>0&&items.reduce((a,i)=>a+i.quantity,0)>s.maxItemsPerOrder)
  return `Maximum ${s.maxItemsPerOrder} items per order at this store.`;
 // Stale-settings guard: a checkout page opened before the seller turned a
 // feature off must fail loudly, never silently charge/drop the extra.
 if(!s.showCartNote&&(d.cartNote||'').trim()&&(d.cartNote||'').trim()!==(d.note||'').trim())
  return 'Cart notes are not accepted at this store. Refresh checkout and try again.';
 if(!s.tipEnabled&&((d.tipPercent||0)>0||(d.tipCustomMinor||0)>0))
  return 'Tips are not accepted at this store. Refresh checkout and try again.';
 if(s.tipEnabled&&(d.tipPercent||0)>0&&!s.tipPresets.includes(d.tipPercent!))
  return 'That tip option is not available. Refresh checkout and choose again.';
 if(s.tipEnabled&&(d.tipCustomMinor||0)>0&&!s.allowCustomTip)
  return 'Custom tips are not accepted at this store.';
 if((d.tipPercent||0)>0&&(d.tipCustomMinor||0)>0)return 'Choose either a tip percentage or a custom tip, not both.';
 if(!s.giftWrapEnabled&&d.giftWrap)return 'Gift wrap is not available at this store. Refresh checkout and try again.';
 if(!s.giftMessageEnabled&&(d.giftMessage||'').trim())
  return 'Gift messages are not available at this store. Refresh checkout and try again.';
 return null;
}
/** Tip in market minor units: preset % of the discounted merchandise
 *  subtotal (never shipping/tax), or a custom minor amount capped at that
 *  subtotal so a forged request cannot inflate the order beyond the goods. */
export function tipMinorFor(s:CheckoutSettings,d:{tipPercent?:number;tipCustomMinor?:number},discountedSubtotalMinor:number):number{
 if(!s.tipEnabled)return 0;
 const base=Math.max(0,Math.floor(discountedSubtotalMinor));
 if((d.tipPercent||0)>0)return Math.round(base*Math.min(100,d.tipPercent!)/100);
 return Math.min(base,Math.max(0,Math.floor(d.tipCustomMinor||0)));
}
