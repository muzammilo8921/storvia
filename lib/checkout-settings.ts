// Agent 82 — Checkout settings: single source of truth, stored as
// Store.settings.checkout (JSON blob, no schema change). Defaults exactly
// reproduce the previous hardcoded checkout, so existing stores are unchanged
// until the merchant edits /dashboard/<slug>/settings/checkout.
import {parseJSON} from './utils';

export type CheckoutSettings={
 checkoutNotice:string;        // banner shown above the checkout form
 thankYouMessage:string;       // returned on order confirmation
 requirePhone:boolean;         // email is always required (order/customer key)
 companyField:'hidden'|'optional'|'required';
 showOrderNote:boolean;orderNoteRequired:boolean;orderNoteLabel:string;
 allowDiscountCodes:boolean;allowGiftCards:boolean;
 termsRequired:boolean;termsText:string;
 marketingOptInEnabled:boolean;marketingOptInLabel:string;marketingOptInDefaultChecked:boolean;
 maxQuantityPerItem:number;    // 1..99
 maxItemsPerOrder:number;      // total quantity cap, 0 = unlimited
};
export const defaultCheckoutSettings:CheckoutSettings={
 checkoutNotice:'',thankYouMessage:'Thank you! Your order has been placed.',
 requirePhone:true,companyField:'hidden',
 showOrderNote:true,orderNoteRequired:false,orderNoteLabel:'Order note (optional)',
 allowDiscountCodes:true,allowGiftCards:true,
 termsRequired:false,termsText:'I agree to the terms and conditions.',
 marketingOptInEnabled:false,marketingOptInLabel:'Email me offers and updates',
 marketingOptInDefaultChecked:false,maxQuantityPerItem:99,maxItemsPerOrder:0,
};
const str=(v:any,max:number,fb='')=>typeof v==='string'?v.slice(0,max):fb;
const bool=(v:any,fb:boolean)=>typeof v==='boolean'?v:fb;
const int=(v:any,fb:number,min:number,max:number)=>{const n=Math.floor(Number(v));return Number.isFinite(n)?Math.min(max,Math.max(min,n)):fb};

export function normalizeCheckoutSettings(raw:unknown):CheckoutSettings{
 const o=(raw&&typeof raw==='object'&&!Array.isArray(raw))?raw as Record<string,any>:{};
 const d=defaultCheckoutSettings;
 const s:CheckoutSettings={
  checkoutNotice:str(o.checkoutNotice,300),thankYouMessage:str(o.thankYouMessage,500,d.thankYouMessage)||d.thankYouMessage,
  requirePhone:bool(o.requirePhone,d.requirePhone),
  companyField:['hidden','optional','required'].includes(o.companyField)?o.companyField:'hidden',
  showOrderNote:bool(o.showOrderNote,true),orderNoteRequired:bool(o.orderNoteRequired,false),
  orderNoteLabel:str(o.orderNoteLabel,80,d.orderNoteLabel)||d.orderNoteLabel,
  allowDiscountCodes:bool(o.allowDiscountCodes,true),allowGiftCards:bool(o.allowGiftCards,true),
  termsRequired:bool(o.termsRequired,false),termsText:str(o.termsText,300,d.termsText),
  marketingOptInEnabled:bool(o.marketingOptInEnabled,false),
  marketingOptInLabel:str(o.marketingOptInLabel,120,d.marketingOptInLabel),
  marketingOptInDefaultChecked:bool(o.marketingOptInDefaultChecked,false),
  maxQuantityPerItem:int(o.maxQuantityPerItem,99,1,99),maxItemsPerOrder:int(o.maxItemsPerOrder,0,0,10000),
 };
 if(!s.showOrderNote)s.orderNoteRequired=false;
 if(!s.marketingOptInEnabled)s.marketingOptInDefaultChecked=false;
 return s;
}
/** From a Store.settings JSON string (or already-parsed object). */
export function parseCheckoutSettings(settings:unknown):CheckoutSettings{
 const o=typeof settings==='string'?parseJSON<any>(settings,{}):settings;
 return normalizeCheckoutSettings((o as any)?.checkout);
}
export function validateCheckoutSettings(s:CheckoutSettings):string|null{
 if(s.termsRequired&&!s.termsText.trim())return 'Add the terms text customers must accept, or turn the terms checkbox off.';
 if(s.marketingOptInEnabled&&!s.marketingOptInLabel.trim())return 'Add a label for the marketing opt-in, or turn it off.';
 return null;
}
export type CheckoutSubmission={phone?:string;company?:string;note?:string;discountCode?:string;
 giftCardCode?:string;termsAccepted?:boolean;items?:{quantity:number}[]};
/** Server-side enforcement; returns an error message or null. Mirrored in the form. */
export function validateCheckoutSubmission(s:CheckoutSettings,d:CheckoutSubmission):string|null{
 const phone=(d.phone||'').trim();
 if(s.requirePhone&&phone.replace(/[^0-9]/g,'').length<7)return 'Enter a valid phone number.';
 if(phone&&phone.replace(/[^0-9]/g,'').length<7)return 'Enter a valid phone number.';
 if(s.companyField==='required'&&!(d.company||'').trim())return 'Company name is required.';
 if(s.orderNoteRequired&&!(d.note||'').trim())return `${s.orderNoteLabel.replace(/\s*\(optional\)\s*$/i,'')} is required.`;
 if(!s.allowDiscountCodes&&(d.discountCode||'').trim())return 'Discount codes are not accepted at this store.';
 if(!s.allowGiftCards&&(d.giftCardCode||'').trim())return 'Gift cards are not accepted at this store.';
 if(s.termsRequired&&d.termsAccepted!==true)return 'Please accept the terms to place your order.';
 const items=d.items||[];
 if(items.some(i=>i.quantity>s.maxQuantityPerItem))return `Maximum ${s.maxQuantityPerItem} of any one item per order.`;
 if(s.maxItemsPerOrder>0&&items.reduce((a,i)=>a+i.quantity,0)>s.maxItemsPerOrder)
  return `Maximum ${s.maxItemsPerOrder} items per order at this store.`;
 return null;
}
