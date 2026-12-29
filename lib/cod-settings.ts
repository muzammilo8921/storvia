// Agent 81 — Cash on Delivery settings (stored in Store.settings JSON, no schema change).
// codFee: flat extra charge added to COD order totals (0 = free).
// codMinOrder / codMaxOrder: discounted-subtotal bounds for COD (0 = no bound).
// codInstructions: shown at checkout, on confirmation and in the order email.
export type CodSettings={codFee:number;codMinOrder:number;codMaxOrder:number;codInstructions:string};
import {parseStrictNumber,badNumericValue} from './validation';
// Strict (next51): codFee:[] read free COD, codMaxOrder:[] unbounded —
// arrays passed the boolean/NaN guard (Number([])=0 is finite).
const num=(v:unknown,max:number)=>{const n=parseStrictNumber(v);return n!==null?Math.min(max,Math.max(0,n)):0};
export function normalizeCodSettings(o:Record<string,any>|null|undefined):CodSettings{
 const s=o&&typeof o==='object'?o:{};
 // Present-but-non-numeric fee/bounds read as 0 = free COD, no min, no
 // max. Block COD (unreachable minimum) until the seller re-saves.
 const bad=badNumericValue;
 const corrupt=bad(s.codFee)||bad(s.codMinOrder)||bad(s.codMaxOrder);
 return{codFee:Math.round(num(s.codFee,1_000_000)*100)/100,
  codMinOrder:corrupt?100_000_000:num(s.codMinOrder,100_000_000),
  codMaxOrder:num(s.codMaxOrder,100_000_000),
  codInstructions:typeof s.codInstructions==='string'?s.codInstructions.slice(0,1000):''};
}
export function validateCodSettings(s:CodSettings):string|null{
 if(s.codMinOrder>0&&s.codMaxOrder>0&&s.codMinOrder>s.codMaxOrder)
  return 'COD minimum order cannot be higher than the COD maximum order.';
 return null;
}
/** Error when a discounted subtotal is outside the store's COD bounds, else null. */
export function codEligibilityError(s:CodSettings,discountedSubtotal:number,currency='Rs'):string|null{
 if(!Number.isFinite(discountedSubtotal)||discountedSubtotal<0)
  return 'Cash on Delivery is not available for this order. Please choose another payment method.';
 if(s.codMinOrder>0&&discountedSubtotal<s.codMinOrder)
  return `Cash on Delivery is available on orders of ${currency} ${s.codMinOrder.toLocaleString()} or more. Please add more items or choose another payment method.`;
 if(s.codMaxOrder>0&&discountedSubtotal>s.codMaxOrder)
  return `Cash on Delivery is available up to ${currency} ${s.codMaxOrder.toLocaleString()}. Please choose another payment method for this order.`;
 return null;
}
export const codFeeFor=(s:CodSettings,method:string)=>method==='cod'?s.codFee:0;
