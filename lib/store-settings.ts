import {allCurrencies,isValidCurrency} from './countries';
import {STORE_CATEGORY_KEYS,LEGACY_STORE_CATEGORIES} from './store-categories';
// Agent 27 — Store settings: single source of truth for the Store.settings JSON blob.
// No schema change needed: extended fields live in the same JSON column, unknown
// keys written by other features are preserved on save (merge, never replace).
import {defaultSettings,parseJSON} from './utils';
import {pixelIdError,PIXEL_FIELDS} from './pixel-ids';
import {normalizeCodSettings,validateCodSettings,type CodSettings} from './cod-settings';
import {normalizeTaxSettings,validateTaxSettings,type TaxRegionRate} from './tax-settings';
import {normalizeReturnSettings,type ReturnSettings} from './returns';
import {normalizeWhatsAppNumber} from './whatsapp';
import {isPublicHttpUrl} from './url-guard';
import {parseStrictNumber,isOnValue} from './validation';

// Same catalogue as the signup category dropdown (+ legacy values).
export const STORE_CATEGORIES=[...STORE_CATEGORY_KEYS,...LEGACY_STORE_CATEGORIES] as unknown as readonly [string,...string[]];
export const STORE_CURRENCIES=[...allCurrencies().map(c=>c.code),'Rs','$','€','£'] as const;
export const STORE_TIMEZONES:string[]=(()=>{try{const all=(Intl as any).supportedValuesOf('timeZone') as string[];
 return ['Asia/Karachi',...all.filter(t=>t!=='Asia/Karachi')];}catch{return ['Asia/Karachi','UTC'];}})();

export type StoreSettings={
 email:string;phone:string;whatsapp:string;address:string;city:string;country:string;
 timezone:string;currency:string;
 shippingFee:number;freeShippingOver:number;taxPercent:number;minOrderAmount:number;
 taxEnabled:boolean;taxLabel:string;taxInclusive:boolean;taxOnShipping:boolean;taxId:string;taxRegionRates:TaxRegionRate[];
 deliveryEstimate:string;returnPolicy:string;lowStockThreshold:number;
 codEnabled:boolean;bankTransferEnabled:boolean;bankDetails:string;
 codFee:number;codMinOrder:number;codMaxOrder:number;codInstructions:string;
 storeOpen:boolean;pausedMessage:string;
 seoTitle:string;seoDescription:string;ogImage:string;googleVerification:string;bingVerification:string;
 returns:ReturnSettings;
 instagramUrl:string;facebookUrl:string;tiktokUrl:string;
 metaPixelId:string;tiktokPixelId:string;gaId:string;gtmId:string;
 [key:string]:unknown;
};
export const defaultStoreSettings:StoreSettings={
 ...(defaultSettings as any),
 whatsapp:'',city:'',country:'Pakistan',timezone:'Asia/Karachi',
 minOrderAmount:0,deliveryEstimate:'2-4 business days',returnPolicy:'',lowStockThreshold:5,
 bankTransferEnabled:false,bankDetails:'',codFee:0,codMinOrder:0,codMaxOrder:0,codInstructions:'',
 storeOpen:true,pausedMessage:'We are temporarily closed. Please check back soon.',
 seoTitle:'',seoDescription:'',ogImage:'',googleVerification:'',bingVerification:'',instagramUrl:'',facebookUrl:'',tiktokUrl:'',
 returns:normalizeReturnSettings(undefined),
};
// Strict (next51): Number([])=0 made shippingFee:[] free shipping and
// minOrderAmount:[] lifted the minimum past its corrupt guard.
const num=(v:any,fallback:number,min:number,max:number,corrupt=fallback)=>{if(v===''||v===null||v===undefined)return fallback;const n=parseStrictNumber(v);return n!==null&&n>=0?Math.min(max,Math.max(min,n)):corrupt}; // dec29-next59: negative = corrupt side, not clamp-to-free/lifted
const str=(v:any,max:number)=>typeof v==='string'?v.slice(0,max):'';
// Wrong-type booleans: "false"/0 is OFF, "true"/1 is ON, absent uses the
// fallback, any other present value fails closed (false) — codEnabled /
// storeOpen defaults are true, so "false" must never read as on/open.
const bool=(v:any,fallback:boolean)=>typeof v==='boolean'?v
 :v===undefined||v===null||v===''?fallback
 :isOnValue(v); // " TRUE " on; " FALSE "/"off"/unknown off (fail closed)

/** Normalize any stored/partial blob into a complete, safe StoreSettings. */
export function normalizeStoreSettings(raw:unknown):StoreSettings{
 const o=(raw&&typeof raw==='object'&&!Array.isArray(raw))?raw as Record<string,any>:{};
 return {...o,
  email:str(o.email,200).trim().toLowerCase(),phone:str(o.phone,50).trim(),
  whatsapp:str(o.whatsapp,30).replace(/[^0-9+]/g,''),address:str(o.address,500),
  city:str(o.city,100),country:str(o.country,100)||'Pakistan',
  timezone:STORE_TIMEZONES.includes(o.timezone)?o.timezone:'Asia/Karachi',
  currency:isValidCurrency(o.currency)?o.currency:'Rs',
  shippingFee:num(o.shippingFee,250,0,1_000_000),
  // 0 = free-shipping threshold OFF (previously 0 meant every order shipped free)
  freeShippingOver:num(o.freeShippingOver,5000,0,100_000_000,0), // corrupt = threshold OFF, never the 5000 default
  ...normalizeTaxSettings(o),minOrderAmount:num(o.minOrderAmount,0,0,100_000_000,100_000_000), // corrupt = unreachable minimum, never lifted
  deliveryEstimate:str(o.deliveryEstimate,120),returnPolicy:str(o.returnPolicy,5000),
  lowStockThreshold:Math.floor(num(o.lowStockThreshold,5,0,100000)),
  codEnabled:bool(o.codEnabled,true),bankTransferEnabled:bool(o.bankTransferEnabled,false),
  bankDetails:str(o.bankDetails,2000),...normalizeCodSettings(o),storeOpen:bool(o.storeOpen,true),
  pausedMessage:str(o.pausedMessage,300)||defaultStoreSettings.pausedMessage,
  seoTitle:str(o.seoTitle,120),seoDescription:str(o.seoDescription,300),
  ogImage:str(o.ogImage,2000).trim(),
  googleVerification:str(o.googleVerification,200).trim().replace(/[^A-Za-z0-9_\-]/g,''),
  bingVerification:str(o.bingVerification,200).trim().replace(/[^A-Za-z0-9_\-]/g,''),
  instagramUrl:str(o.instagramUrl,300).trim(),facebookUrl:str(o.facebookUrl,300).trim(),tiktokUrl:str(o.tiktokUrl,300).trim(),
  metaPixelId:str(o.metaPixelId,40).trim(),tiktokPixelId:str(o.tiktokPixelId,40).trim(),
  gaId:str(o.gaId,40).trim(),gtmId:str(o.gtmId,40).trim(),
  returns:normalizeReturnSettings(o.returns),
 };
}
export const SECRET_SETTINGS_KEYS=['metaCapiToken','metaCapiTokenEnc','domainToken'];
/** Secret-shaped unknown keys too: normalizeStoreSettings spreads the
 *  stored blob, so a legacy/imported `fooToken`/`barSecret` key rode
 *  into the settings form payload for owner AND admin. Redact by
 *  shape, not just the three known keys. */
// Anywhere in the key, not just suffix: secretKey/tokenValue/passwordHash/
// apiSecretValue/authTokenHash all rode past the $-anchored shape.
// Aligned with the sibling strippers (lib/export-all, lib/webhooks-out,
// lib/backup-manifest) + credential-field names (lib/payment-connections):
// authorization/bearer headers, otp, giftCardCode/checkoutKey/paymentRef
// bearers, securedKey/hashKey/integritySalt and private* all rode into
// owner+admin payloads and were writable via the general POST while the
// export/backup paths already stripped them. No legit settings key
// matches (checked: cookieConsent/author* deliberately not matched).
export const isSecretSettingsKey=(k:string)=>
 SECRET_SETTINGS_KEYS.includes(k)
 // batch63 shapes: bare `key`, smtpPass (pass, not password), session,
 // jwt, bank* (except the two legit form fields bankDetails/
 // bankTransferEnabled, shown to shoppers at checkout by design),
 // slugHistory (rename-owned reservation state; general form must
 // neither read it into admin payloads nor write/erase it), iban.
 ||k==='key'||k==='slugHistory'
 ||/(^|[^a-z])(pin|cvv|cvc)([^a-z]|$)|Pin(?![a-z])|pinCode|cardNumber|cardNo$/i.test(k) // ownerPin/pinCode/cvv/cardNumber rode past; boundary keeps shipping/panel
 ||(/^bank/i.test(k)&&k!=='bankDetails'&&k!=='bankTransferEnabled')
 ||/(token|secret|password|passwd|passphrase|pass|session|jwt|iban|api[-_]?key|private|credential|authorization|bearer|otp|giftcardcode|storecreditcode|checkoutkey|paymentref|securedkey|hashkey|keyhash|codehash|codeenc|salt|signing|accesskey|encryptionkey|connectionstring|databaseurl|dsn)/i.test(k)
 // batch64: pwd/cookie/auth shapes (pwdHash, sessionCookie value key
 // 'cookie', authKey/authHash) rode past; cookieConsent + author*
 // deliberately survive (auth needs a boundary/capital/digit after).
 ||/oauth|cookie(?!Consent)/i.test(k)||/[Pp]wd(?![a-z])|PWD|[Aa]uth(?=[A-Z0-9_-]|$)|AUTH/.test(k)
 // batch65 shapes: cert/certificate, signature, bare hash, auth/pwd
 // compounds the boundary rules missed (clientCert, webhookSignature,
 // pwdValue, authValue, hashValue, userHash) were writable via the
 // general form and rode into owner+admin payloads. 'author*' and
 // 'certain*' deliberately survive (boundary/capital required).
 ||/certificate|signature/i.test(k)
 ||/(^|[^a-z])(cert|sig|hash|auth|pwd)([^a-z]|$)|Cert(?![a-z])|Sig(?![a-z])|Hash(?![a-z])|Auth(?![a-z])|Pwd(?![a-z])/.test(k);
/** Recursive: nested unknown objects (messaging:{...}, imported blobs)
 *  carried secret-shaped keys past the shallow top-level redact into
 *  owner+admin form payloads. Arrays/objects are copied, never mutated.
 *  Depth-capped: a deeply nested imported/incoming blob (2MB body cap
 *  still allows ~100k nesting levels) recursed until stack overflow
 *  500'd the settings read/save; past the cap the unknown subtree is
 *  dropped (null), never walked. __proto__/constructor/prototype keys
 *  are dropped too so a scrubbed patch can never pollute the merge. */
const MAX_SETTINGS_DEPTH=12;
/** Privilege/identity forge keys (batch65): unknown keys merge into
 *  the settings blob and normalize spreads them back out, so
 *  {isAdmin:true,role:'OWNER',plan:'pro',status:'active'} — top-level
 *  or nested under any unknown object — persisted as seller-written
 *  privilege state waiting for a reader that trusts the blob. Real
 *  role/plan/status live on User/Store columns, never in settings.
 *  Dropped at any depth on both redact (read) and scrub (write). */
export const isForgeSettingsKey=(k:string)=>
 /^(isAdmin|isOwner|isStaff|isPlatformOwner|role|roles|plan|planId|planStatus|status|ownerId|userId|permissions|emailVerifiedAt|suspended|trialStartedAt|currentPeriodEndsAt)$/.test(k);
function walkSettings(v:any,depth:number,forgeOnly=false):any{
 const cap=forgeOnly?64:MAX_SETTINGS_DEPTH; // write-merge must not truncate stored legit nesting
 if(Array.isArray(v))return depth>=cap?null:v.map(x=>walkSettings(x,depth+1,forgeOnly));
 if(v&&typeof v==='object'){
  if(depth>=cap)return null;
  const o:Record<string,any>={};
  for(const[k,val]of Object.entries(v))
   if((forgeOnly||!isSecretSettingsKey(k))&&!isForgeSettingsKey(k)&&k!=='__proto__'&&k!=='constructor'&&k!=='prototype')
    o[k]=walkSettings(val,depth+1,forgeOnly);
  return o;}
 return v;}
/** Forge-only strip for the WRITE merge: stored secret keys
 *  (domainToken, encrypted pixel token) must survive a general save,
 *  but legacy/imported forge keys already in the blob must not be
 *  re-persisted by it. */
export function stripForgeSettingsKeys<T>(v:T):T{
 return walkSettings(v,0,true) as T;}
export function redactStoreSettings<T extends Record<string,any>>(s:T):T{
 return walkSettings(s,0);}
/** Drop secret-shaped keys at any depth from an incoming general-settings
 *  patch (dedicated routes own secrets, encrypted + reauth-gated). */
export function scrubSecretSettingsKeys<T>(v:T):T{
 return walkSettings(v,0) as T;}
export function parseStoreSettings(json:string|null|undefined):StoreSettings{
 return normalizeStoreSettings(parseJSON<any>(json,{}));
}
/** Returns an error message, or null when valid. Used by API (and mirrored in UI). */
export function validateStoreSettings(s:StoreSettings):string|null{
 if(s.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.email))return 'Enter a valid store email.';
 if(s.phone&&s.phone.replace(/[^0-9]/g,'').length<7)return 'Enter a valid phone number.';
 // Same rule as the WhatsApp app route: a landline/short number saved
 // here silently killed the button with no warning to the seller.
 if(s.whatsapp&&!normalizeWhatsAppNumber(s.whatsapp))return 'Enter a valid WhatsApp number (with country code, e.g. 923001234567).';
 for(const[k,label]of[['instagramUrl','Instagram'],['facebookUrl','Facebook'],['tiktokUrl','TikTok']]as const){
  const v=s[k] as string;if(v&&(!/^https:\/\/(www\.)?[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(v)||!isPublicHttpUrl(v,{httpsOnly:true})))return `${label} link must be a full https:// URL.`;} // shape regex alone passed foo.localhost
 for(const f of PIXEL_FIELDS){const e=pixelIdError(f.key,s[f.key]);if(e)return e;}
 const taxErr=validateTaxSettings(s);if(taxErr)return taxErr;
 const marketMethods=Array.isArray((s as any).markets)?(s as any).markets.flatMap((m:any)=>Array.isArray(m?.paymentMethods)?m.paymentMethods:[]):[];
 if(!s.codEnabled&&!s.bankTransferEnabled&&!marketMethods.some((m:string)=>!['cod','bank_transfer'].includes(m)))return 'Enable at least one payment method, or pause the store.';
 if(s.bankTransferEnabled&&!s.bankDetails.trim())return 'Add bank account details, or turn bank transfer off.';
 const codErr=validateCodSettings(s as CodSettings);if(codErr)return codErr;
 return null;
}
/** Shipping for a discounted subtotal. freeShippingOver=0 disables the threshold. */
export function shippingFor(s:Pick<StoreSettings,'shippingFee'|'freeShippingOver'>,discountedSubtotal:number):number{
 if(s.freeShippingOver>0&&discountedSubtotal>=s.freeShippingOver)return 0;
 return Math.max(0,Number(s.shippingFee)||0);
}
