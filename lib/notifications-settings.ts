import {isOffValue,isOnValue} from './validation';
export function notificationsFromSettings(settings:any){
  // Corrupt-but-present notifications config (next45): {} defaults
  // re-enabled order-confirmation mail the seller had turned off, and
  // a settings-section save then persisted the resurrected value.
  // Absent keeps defaults; corrupt blob/sub-object fails closed (all
  // mail off, no seller address invented). Accepts the raw settings
  // JSON string too, so top-level corruption is visible here.
  let s=settings;
  if(typeof settings==='string'){
    if(!settings.trim())s={};
    else{try{s=JSON.parse(settings)}catch{s=null}}
  }
  const corrupt=!s||typeof s!=='object'||Array.isArray(s)
    ||(s.notifications!==undefined
      &&(!s.notifications||typeof s.notifications!=='object'||Array.isArray(s.notifications)));
  if(corrupt)return{orderConfirmation:false,newOrderSeller:false,sellerEmail:''};
  const n=s.notifications&&typeof s.notifications==='object'?s.notifications:{};
  return{
    // Wrong-type "false"/0/" FALSE "/"off" is OFF (absent keeps default on).
    orderConfirmation:!isOffValue(n.orderConfirmation),
    newOrderSeller:isOnValue(n.newOrderSeller),
    // String only: String({}) invented '[object Object]' as the address.
    sellerEmail:(typeof n.sellerEmail==='string'?n.sellerEmail
      :typeof s?.email==='string'?s.email:'').slice(0,200),
  };
}
