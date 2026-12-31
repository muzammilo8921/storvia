// Agent 61 — Free Shipping Bar app: pure logic, shared by cart/checkout/dashboard.
// Single source of truth for the goal is Store.settings.freeShippingOver
// (0 = threshold OFF), exactly as checkout charges it: the goal is measured on
// the DISCOUNTED subtotal (see app/api/s/[slug]/checkout + lib/store-settings
// shippingFor), so the bar must never promise free shipping checkout won't give.
export type FreeShippingState='disabled'|'empty'|'progress'|'almost'|'unlocked';
export type FreeShippingProgress={
 state:FreeShippingState;threshold:number;total:number;remaining:number;
 percent:number;unlocked:boolean;
};
import {parseStrictNumber} from './validation';
import {currencyExponent} from './markets'; // dec29-next58: KWD/JPY par whole-round jhoot tha
// Strict (next51): threshold:[1] promised free shipping over Rs 1.
const finite=(v:unknown)=>parseStrictNumber(v)??0;
/** Progress toward the free-shipping goal for a (discounted) subtotal. */
export function freeShippingProgress(total:unknown,threshold:unknown,currency='Rs'):FreeShippingProgress{
 const over=Math.max(0,finite(threshold));
 const t=Math.max(0,finite(total));
 if(over<=0)return{state:'disabled',threshold:0,total:t,remaining:0,percent:0,unlocked:false};
 const unlocked=t>=over;
 // Round remaining UP to the currency's minor unit (dec29-next58: whole-unit
 // ceil told a KWD shopper 0.001 short to add KWD 1; Rs stays whole).
 const unit=10**currencyExponent(currency);
 const remaining=unlocked?0:Math.ceil((over-t)*unit-1e-9)/unit;
 const percent=unlocked?100:Math.min(99,Math.floor(t/over*100));
 const state:FreeShippingState=unlocked?'unlocked':t<=0?'empty':percent>=80?'almost':'progress';
 return{state,threshold:over,total:t,remaining,percent,unlocked};
}
export const money=(currency:string,n:number)=>/^(rs|pkr)$/i.test(String(currency||'').trim())?`Rs ${Math.round(n).toLocaleString('en-PK')}`:`${currency} ${Number(n||0).toLocaleString('en-PK',{maximumFractionDigits:currencyExponent(currency)})}`; // dec29-next58 // dec30-next104: phone language qeemat/tareekh ke digits badal deti thi (Rs 120.000 / Arabic digits), receipt se mismatch + hydration
/** Customer-facing copy for each state. Empty cart still advertises the goal. */
/** dec28-next37: cart/drawer totals are PRE-discount; the server measures
 *  the threshold on the discounted subtotal, so an automatic/code discount
 *  can revoke "muft" at checkout. Pre-discount surfaces must say so. */
export function freeShippingMessage(p:FreeShippingProgress,currency:string,preDiscount=false):string{
 switch(p.state){
  case 'disabled':return '';
  case 'unlocked':return preDiscount?'Delivery muft wali had tak pohanch gaye hain — ye discount se pehle ki rakam hai; checkout par discount ke baad wali rakam had se kam hui to delivery charges lag sakte hain.':'Delivery muft ho gayi hai — checkout par delivery charges nahi lagenge.';
  case 'empty':return `${money(currency,p.threshold)} ya zyada ke order par delivery muft hai.`;
  case 'almost':return `Bas ${money(currency,p.remaining)} aur add karein — delivery muft ho jayegi.${preDiscount?' (Had discount ke baad wali rakam par ginni jati hai.)':''}`;
  default:return `Delivery muft karne ke liye ${money(currency,p.remaining)} aur add karein.${preDiscount?' (Had discount ke baad wali rakam par ginni jati hai.)':''}`;
 }
}
/** True when the app is installed but can never show (threshold off). */
export function freeShippingMisconfigured(installed:boolean,threshold:unknown):boolean{
 return installed&&Math.max(0,finite(threshold))<=0;
}
