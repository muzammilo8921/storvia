/**
 * dec31-next123: does a payments-section patch change where customer
 * money goes? Bank details are shown at checkout and in the order
 * confirmation mail, so replacing them diverts every future bank
 * transfer. The UI always sends the whole COD/bank form, so the gate
 * must compare against the stored values: unchanged details, COD-only
 * edits and turning bank transfer OFF stay friction-free; new/changed/
 * cleared details and switching bank transfer ON need password reauth
 * (lib/password-reauth) in the route.
 */
const details=(v:unknown)=>typeof v==='string'?v.slice(0,2000):'';
// Same on-values as lib/validation isOnValue (writer normalizes to bool).
const on=(v:unknown)=>v===true||v===1
 ||(typeof v==='string'&&['true','1'].includes(v.trim().toLowerCase()));

export function bankDestinationChanged(
 stored:Record<string,any>|null|undefined,
 patch:Record<string,any>|null|undefined,
):boolean{
 if(!patch||typeof patch!=='object')return false;
 const prev=stored&&typeof stored==='object'?stored:{};
 if('bankDetails' in patch&&details(patch.bankDetails)!==details(prev.bankDetails))
  return true;
 if('bankTransferEnabled' in patch&&on(patch.bankTransferEnabled)&&!on(prev.bankTransferEnabled))
  return true;
 return false;
}
