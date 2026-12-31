// Agent 64 — WhatsApp Chat app (floating button) config + link building.
// Config lives in Store.settings JSON (unknown keys survive store-settings
// saves via normalizeStoreSettings' merge), so no schema change is needed:
//   whatsapp (number, also editable in Settings), whatsappLabel,
//   whatsappGreeting, whatsappMessage, whatsappAgentName,
//   whatsappPosition ('right'|'left'), whatsappShowLabel (bool),
//   whatsappDelaySeconds (0-30), whatsappHideOnCheckout (bool),
//   whatsappOff (bool — explicit off when the number is cleared, so the
//   phone fallback below cannot resurrect a button the merchant turned off)
// Bug fixed vs. the original inline button: it used settings.phone and
// ignored the dedicated settings.whatsapp number, and sent no prefilled
// message. Now whatsapp wins, phone is only a fallback.
export type WhatsAppConfig={
 number:string;label:string;greeting:string;message:string;agentName:string;
 position:'right'|'left';showLabel:boolean;delaySeconds:number;
 hideOnCheckout:boolean;
};
export const defaultWhatsApp={
 label:'WhatsApp us',
 greeting:'Assalam-o-Alaikum! 👋 How can we help you today?',
 message:'Assalam-o-Alaikum! I have a question about {store}.',
 agentName:'Support',
};
const str=(v:any,max:number)=>typeof v==='string'?v.slice(0,max):'';
/**
 * Normalize to wa.me digits (country code + number, no +/spaces).
 * Handles +92…, 0092…, and local Pakistani 03xx… (11 digits -> 923xx…),
 * the common way merchants type their number. Returns '' if unusable.
 */
export function normalizeWhatsAppNumber(raw:unknown):string{
 let d=String(raw??'').replace(/[^0-9]/g,'');
 if(d.startsWith('00'))d=d.slice(2);
 // Local PK mobile only (03xx…, 11 digits). A landline (021…) or any other
 // 0-leading number is not a WhatsApp mobile — converting it to 92… built
 // a dead wa.me link that looked valid in settings.
 if(d.startsWith('0')){if(!/^03\d{9}$/.test(d))return '';d='92'+d.slice(1);}
 // wa.me needs full international format; <10 digits cannot be one, and a
 // 92… number that is not exactly 12 digits is a mistyped PK number.
 if(d.length<10||d.length>15)return '';
 if(d.startsWith('92')&&d.length!==12)return '';
 // Obviously fake subscriber part (923000000000, 923111111111,
 // repeating 300300300): a dead/stranger wa.me link that looked valid.
 const sub=d.startsWith('92')?d.slice(2):d;
 if(/^(\d)\1+$/.test(sub)||/^(\d{2,4})\1+$/.test(sub))return '';
 return d;
}
import {isOffValue,parseStrictNumber} from './validation';
export function whatsappConfig(settings:any):WhatsAppConfig{
 const s=(settings&&typeof settings==='object')?settings:{};
 const delay=parseStrictNumber(s.whatsappDelaySeconds);
 return{
  // whatsappOff present-but-corrupt ("off"/"yes"/{}) read as not-off
  // and the phone fallback resurrected the button. Only explicit
  // false-ish means on; absent keeps the legacy number-driven state.
  // dec30-next83: ' FALSE ' read as off-flag set, button vanished.
  // Only explicit false-ish (trim/case) means on; any other present
  // value stays off (corrupt must not resurrect via phone fallback).
  number:!(s.whatsappOff===undefined||s.whatsappOff===false||s.whatsappOff===0
    ||(typeof s.whatsappOff==='string'&&['false','0'].includes(s.whatsappOff.trim().toLowerCase())))?'':normalizeWhatsAppNumber(s.whatsapp)||normalizeWhatsAppNumber(s.phone),
  label:str(s.whatsappLabel,40).trim()||defaultWhatsApp.label,
  greeting:str(s.whatsappGreeting,300).trim()||defaultWhatsApp.greeting,
  message:str(s.whatsappMessage,500).trim()||defaultWhatsApp.message,
  agentName:str(s.whatsappAgentName,60).trim()||defaultWhatsApp.agentName,
  position:s.whatsappPosition==='left'?'left':'right',
  showLabel:!isOffValue(s.whatsappShowLabel),
  delaySeconds:delay!==null?Math.min(30,Math.max(0,Math.round(delay))):0,
  hideOnCheckout:!isOffValue(s.whatsappHideOnCheckout),
 };
}
/** Fill {store} / {page} placeholders in the prefilled message. */
export function fillWhatsAppMessage(template:string,storeName:string,pageUrl=''){
 return template.replaceAll('{store}',storeName||'your store')
  .replaceAll('{page}',pageUrl).trim();
}
/** https://wa.me/<digits>?text=<encoded> — null when no valid number. */
export function whatsappChatLink(number:string,message=''):string|null{
 const d=normalizeWhatsAppNumber(number);if(!d)return null;
 return `https://wa.me/${d}${message?`?text=${encodeURIComponent(message)}`:''}`;
}
/** Non-blocking typo warning: sequential digits or a number that does
 * not match the store phone are the classic one-digit-off mistake —
 * shoppers then message a stranger and the seller never sees it. */
export function whatsappNumberWarning(number:string,storePhone=''):string|null{
 const d=normalizeWhatsAppNumber(number);if(!d)return null;
 const sub=d.startsWith('92')?d.slice(2):d;
 if(/012345|123456|234567|345678|456789|987654|876543/.test(sub))
  return 'This number looks like a placeholder (sequential digits). Check every digit — shoppers will message this exact number.';
 const phone=normalizeWhatsAppNumber(storePhone);
 if(phone&&phone!==d)
  return 'This WhatsApp number is different from your store phone. Check every digit — shoppers will message this exact number.';
 return null;
}
export function validateWhatsApp(cfg:WhatsAppConfig,rawNumber:string):string|null{
 if(rawNumber.trim()&&!normalizeWhatsAppNumber(rawNumber))
  return 'Enter a valid WhatsApp number with country code (e.g. 923001234567).';
 if(!cfg.number)
  return 'Add a WhatsApp number (with country code) so the button can open a chat.';
 return null;
}

export type WhatsAppTruth={installed:boolean;number:string;live:boolean;
 label:string;tone:'ok'|'warn'|'off';line:string;next:string};
/** One truth for every WhatsApp door (Integrations / General / Apps /
 *  Notifications). The storefront button renders ONLY when the WhatsApp
 *  Chat app is installed AND whatsappConfig has a usable number
 *  (whatsapp number, else store-phone fallback, unless whatsappOff).
 *  A saved number alone is NOT a live button. Canonical home (Apps vs
 *  General) is still Muzammil's decision — this only states the truth
 *  and every door points at the full button editor in Apps. */
export function whatsappTruth(settings:any,installed:boolean):WhatsAppTruth{
 const s=(settings&&typeof settings==='object')?settings:{};
 const cfg=whatsappConfig(s);
 const saved=normalizeWhatsAppNumber(s.whatsapp);
 const fromPhone=!!cfg.number&&!saved;
 if(!installed)return{installed,number:cfg.number,live:false,
  label:saved?'Number saved · app off':'Not set',tone:saved?'warn':'off',
  line:saved?`Number +${saved} saved, but WhatsApp Chat app is off — no button on your store.`
   :'WhatsApp Chat app is off — no button on your store.',
  next:'Next: install WhatsApp Chat in Apps.'};
 if(cfg.number===''&&s.whatsappOff!==undefined&&!isOffValue(s.whatsappOff))return{installed,number:'',live:false,
  label:'Off',tone:'off',line:'App on, button off (number cleared).',
  next:'Next: add a number in Apps to turn it on.'};
 if(!cfg.number)return{installed,number:'',live:false,
  label:'App on · no number',tone:'warn',
  line:'App on, but no usable WhatsApp/store-phone number — no button shows.',
  next:'Next: add a number with country code in Apps.'};
 return{installed,number:cfg.number,live:true,
  label:'Live · Not tested',tone:'warn',
  line:`Button opens +${cfg.number}${fromPhone?' (your store phone)':''}.`,
  next:'Next: open your store and tap the WhatsApp button once.'};
}
