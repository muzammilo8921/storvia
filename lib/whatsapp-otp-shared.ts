// dec31-next113: WhatsApp OTP alongside email OTP (Muzammil, Dec 31).
// Pure, client-safe helpers shared by signup/login UI and the auth API:
// WhatsApp-first countries, phone normalization to international digits,
// and the honest not-configured message. No secrets, no prisma, no fetch.
import {ALL_COUNTRIES,countryByCode} from './countries';
import {foldPhoneDigits} from './phone-identity';
import {normalizeWhatsAppNumber} from './whatsapp';

export type OtpChannel='email'|'whatsapp';

/** Countries where WhatsApp is the everyday inbox and email often is
 *  not used — verification defaults/suggests WhatsApp first there.
 *  Muzammil's named set (PK IN BD ID BR MX NG EG) plus similar
 *  WhatsApp-heavy markets. Suggestion only: user can always switch. */
export const WHATSAPP_FIRST_COUNTRIES=new Set([
 'PK','IN','BD','ID','BR','MX','NG','EG',
 'AF','NP','LK','MM','PH','VN','TH','MY','KH','LA',
 'AR','CO','PE','CL','VE','EC','GT','DO','CR','PA','UY','PY','BO','HN','SV','NI',
 'KE','GH','ZA','TZ','UG','ET','MA','DZ','TN','SN','CI','CM','AO','MZ','ZM','ZW',
 'IQ','JO','LB','PS','SA','AE','QA','KW','OM','YE','SD','TR',
]);
export const isWhatsAppFirstCountry=(code?:string|null)=>
 WHATSAPP_FIRST_COUNTRIES.has(String(code||'').trim().toUpperCase());

/** Dial codes of WhatsApp-first countries, longest first for prefix match. */
const WA_DIALS=[...new Set(ALL_COUNTRIES
 .filter(c=>isWhatsAppFirstCountry(c.code)).map(c=>c.dial))]
 .sort((a,b)=>b.length-a.length);
export const isWhatsAppFirstDial=(digits:string)=>{
 const d=String(digits||'').replace(/\D/g,'');
 return WA_DIALS.some(dial=>d.startsWith(dial));
};

/** Country whose dial code prefixes these international digits
 *  (longest dial wins; shared dials like +1 resolve to the first
 *  country listed with it — used only for the channel suggestion). */
export function countryForDialDigits(digits:string):string|null{
 const d=String(digits||'').replace(/\D/g,'');
 let best:string|null=null,bestLen=0;
 for(const c of ALL_COUNTRIES)
  if(d.startsWith(c.dial)&&c.dial.length>bestLen){best=c.code;bestLen=c.dial.length}
 return best;
}

export interface NormalizedPhone{digits:string;country:string;dial:string;e164:string}
/** National-number length range (subscriber+area, no trunk/dial) by
 *  dial code, for the major WhatsApp markets. dec31-next114 audit:
 *  without it, identity SPLIT on spelling — +44 (0)7911… and
 *  +447911… were two different accounts, an IN local number starting
 *  "91…" (or BR DDD 55) was misread as already-international and the
 *  code went to a wrong/short number, and out-of-length subscriber
 *  parts were accepted as distinct identities. Dial codes not listed
 *  keep the previous generic length rules (no guessing). */
const NSN_RANGE:Record<string,[number,number]>={'1':[10,10],'7':[10,10],
 '20':[10,10],'27':[9,9],'30':[10,10],'31':[9,9],'32':[8,9],'33':[9,9],
 '34':[9,9],'36':[9,9],'39':[9,10],'40':[9,9],'41':[9,9],'44':[10,10],
 '45':[8,8],'46':[7,10],'47':[8,8],'48':[9,9],'49':[10,11],'51':[9,9],
 '52':[10,10],'54':[10,11],'55':[10,11],'56':[9,9],'57':[10,10],
 '58':[10,10],'60':[9,10],'61':[9,9],'62':[9,12],'63':[10,10],
 '64':[8,10],'65':[8,8],'66':[9,9],'81':[10,11],'82':[9,11],'84':[9,9],
 '86':[11,11],'90':[10,10],'91':[10,10],'92':[10,10],'93':[9,9],
 '94':[9,9],'95':[7,10],'98':[10,10],'212':[9,9],'213':[9,9],
 '216':[8,8],'221':[9,9],'225':[10,10],'233':[9,9],'234':[10,10],
 '237':[9,9],'244':[9,9],'251':[9,9],'254':[9,9],'255':[9,9],
 '256':[9,9],'258':[9,9],'260':[9,9],'263':[9,9],'351':[9,9],
 '353':[9,9],'358':[6,10],'375':[9,9],'380':[9,9],'420':[9,9],
 '43':[9,11],'229':[10,10],'354':[7,7],'355':[9,9],'356':[8,8],
 '357':[8,8],'359':[8,9],'370':[8,8],'371':[8,8],'372':[7,8],
 '373':[8,8],'374':[8,8],'381':[8,9],'382':[8,8],'385':[8,9],
 '386':[8,8],'387':[8,9],'389':[8,8],'421':[9,9],'423':[7,7],
 '502':[8,8],'593':[9,9],'852':[8,8],'855':[8,9],'856':[8,10],
 '976':[8,8],'992':[9,9],'993':[8,8],'994':[9,9],'995':[9,9],
 '996':[9,9],'998':[9,9],
 '880':[10,10],'886':[9,9],'962':[9,9],'964':[10,10],'965':[8,8],
 '966':[9,9],'967':[9,9],'968':[8,8],'971':[9,9],'972':[9,9],
 '974':[8,8],'977':[10,10]};
const nsnOk=(dial:string,nsnLen:number)=>{
 const r=NSN_RANGE[dial];return !r||(nsnLen>=r[0]&&nsnLen<=r[1]);};
/** WhatsApp canonical spelling (Meta/Twilio deliver these variants to
 *  the SAME WhatsApp account, so keeping both = duplicate accounts /
 *  trial reset): MX drops the old mobile "1" (+52 1… -> +52…), BR
 *  gains the 9th digit (DDD + 8-digit mobile starting 6-9), AR gains
 *  the mobile "9" (+54… -> +54 9…). Landline-shaped BR (subscriber
 *  starting 2-5) is left alone. */
function canonicalWhatsAppDigits(digits:string):string{
 if(digits.startsWith('52')&&digits.length===13&&digits[2]==='1')
  return '52'+digits.slice(3);
 if(digits.startsWith('55')&&digits.length===12&&/[6-9]/.test(digits[4]))
  return digits.slice(0,4)+'9'+digits.slice(4);
 if(digits.startsWith('54')&&digits.length===12)
  return '549'+digits.slice(2);
 return digits;
}
/**
 * Normalize a phone typed with a selected country, or as a full
 * international number (+92…, 0092…), to international digits.
 * Local trunk 0 is stripped against the selected country (0300… with
 * PK selected -> 92300…; 07123… with KE -> 2547123…). Returns null
 * for anything that cannot be a real mobile: unknown dial prefix,
 * too short/long, PK length wrong, or obviously fake repeating digits
 * (normalizeWhatsAppNumber's rules). Never guesses a country when the
 * number is local and none was selected.
 * next114: "(0)" trunk notation, fullwidth ＋, RU/KZ "8" and HU "06"
 * trunks, AR local "15" mobile prefix, dial-prefix collisions (IN
 * local starting 91, BR DDD 55) and BR/MX/AR canonical forms all fold
 * to ONE identity; letters/extensions are rejected instead of folding
 * their digits into a different number.
 */
export function normalizePhoneInput(countryCode:unknown,raw:unknown):NormalizedPhone|null{
 const text=String(raw??'').trim();
 if(!text||/[A-Za-z]/.test(text))return null; // letters/ext: not a WhatsApp number
 // "(0)" is trunk notation, never part of the subscriber number —
 // +44 (0)7911… must be the same identity as +447911… (any zero
 // spelling, ASCII/fullwidth parens).
 const noTrunk=text.replace(/[(（]\s*[0٠۰]\s*[)）]/g,'');
 const intl=/^[+＋]/.test(noTrunk)||foldPhoneDigits(noTrunk).startsWith('00');
 let digits=foldPhoneDigits(noTrunk);
 if(digits.startsWith('00'))digits=digits.slice(2);
 let country=String(countryCode||'').trim().toUpperCase();
 if(!intl){
  const c=countryByCode(country);
  if(!c)return null; // local number, no country: do not guess
  // Trunk rules by selected country. CI/IT subscriber numbers keep a
  // leading 0 (it is part of the NSN, stripping splits identity).
  if(country==='HU'&&digits.startsWith('06')&&digits.length===11)digits=digits.slice(2);
  else if((country==='RU'||country==='KZ')&&digits.startsWith('8')&&digits.length===11)digits=digits.slice(1);
  else if(country==='BY'&&digits.startsWith('80')&&digits.length===11)digits=digits.slice(2);
  else if(country!=='CI'&&country!=='IT'&&country!=='BJ'&&digits.startsWith('0'))digits=digits.slice(1); // BJ NSN itself starts 01 (next116)
  // AR local mobile: 0 + area + 15 + number (011 15 1234-5678) is
  // +54 9 11 1234-5678. Only the 12-digit local shape can carry "15".
  if(country==='AR'&&digits.length===12&&!digits.startsWith('54')){
   for(const area of[2,3,4])
    if(digits.slice(area,area+2)==='15'){
     digits=digits.slice(0,area)+digits.slice(area+2);break;}
  }
  // Already typed with the dial code but no + (92300… with PK picked):
  // keep as international instead of doubling the dial code — UNLESS
  // the digits are a plausible LOCAL number for the picked country
  // (IN 9198765432 is a subscriber starting 91, BR 55987654321 is
  // DDD 55 + mobile; misreading either sent the code to a wrong
  // number and split the account from its +91/+55 spelling).
  const asIntl=digits.startsWith(c.dial)&&digits.length>=c.dial.length+7
   &&nsnOk(c.dial,digits.length-c.dial.length)
   &&!(NSN_RANGE[c.dial]&&nsnOk(c.dial,digits.length)
       &&digits.length-c.dial.length<NSN_RANGE[c.dial][0]);
  if(!asIntl)digits=c.dial+digits;
 }else{
  country=countryForDialDigits(digits)||country;
 }
 digits=canonicalWhatsAppDigits(digits);
 const clean=normalizeWhatsAppNumber(digits);
 if(!clean)return null;
 // Subscriber length must fit the dial's national plan where known:
 // +44 07911… (trunk kept, no parens) or +91 9-digit subscriber are
 // not second identities for the same person, they are rejected.
 const dialOf=countryForDialDigits(clean)
  ?countryByCode(countryForDialDigits(clean)!)!.dial:'';
 if(dialOf&&!nsnOk(dialOf,clean.length-dialOf.length))return null;
 // dec31-next115: trunk-kept international spelling (+62 0812…,
 // +60 012…, +81 090…) slipped through wherever the NSN range is
 // wider than one length — a SECOND identity for the same WhatsApp
 // account (duplicate account/trial reset) and a paid message to an
 // invalid E.164. In a known numbering plan the subscriber part
 // never starts with the trunk 0, except CI/IT where 0 is part of
 // the NSN. Unlisted dial codes keep generic rules (some, e.g. BJ,
 // legitimately carry a leading 0 — no guessing there).
 const resolvedCountry=countryForDialDigits(clean);
 if(dialOf&&NSN_RANGE[dialOf]&&resolvedCountry!=='CI'&&resolvedCountry!=='IT'&&resolvedCountry!=='BJ'
  &&clean[dialOf.length]==='0')return null;
 // Placeholder subscriber part (0300-0000000): normalizeWhatsAppNumber
 // only rejects fully-repeating digits, so 3000000000 slipped through
 // and an OTP (paid message) would go to a dead/stranger number.
 const sub=clean.slice((countryForDialDigits(clean)
  ?countryByCode(countryForDialDigits(clean)!)!.dial:'').length);
 if(sub.length>=7&&(/^(.)\1+$/.test(sub)||/^.0+$/.test(sub)))return null;
 const resolved=countryForDialDigits(clean);
 if(!resolved)return null; // dial prefix belongs to no known country
 const c=countryByCode(resolved)!;
 return{digits:clean,country:resolved,dial:c.dial,e164:'+'+clean};
}

/** OTP identity key stored in OtpCode.email for WhatsApp codes. The
 *  existing OTP core binds hash/encryption to identity+purpose, so a
 *  WhatsApp code can never verify as an email code or vice versa. */
export const whatsappOtpIdentity=(digits:string)=>'wa:'+String(digits).replace(/\D/g,'');

/** Masked display: +92 ••• ••• 4567 (never the full number in logs/UI
 *  echoes beyond what the user just typed themselves). */
export function maskPhone(digits:string):string{
 const d=String(digits||'').replace(/\D/g,'');
 if(d.length<7)return '+•••';
 const c=countryForDialDigits(d);
 const dial=c?countryByCode(c)!.dial:d.slice(0,2);
 return `+${dial} ••• ••• ${d.slice(-4)}`;
}

/** Phone-only accounts (no email given at WhatsApp signup) still need
 *  the unique User.email column. A reserved .invalid address is used:
 *  it can never receive mail, emailVerifiedAt stays null, and every
 *  mail path (forgot-password, newsletter) already requires a verified
 *  email, so nothing is ever sent to it. */
export const phoneOnlyEmail=(digits:string)=>
 `wa.${String(digits).replace(/\D/g,'')}@phone.storvia.invalid`;
export const isPhoneOnlyEmail=(email?:string|null)=>
 /^wa\.\d+@phone\.storvia\.invalid$/.test(String(email||'').trim().toLowerCase());
/** dec31-next117: actor/identity fields that normally hold an email
 *  must never store the reserved address (it embeds the FULL phone)
 *  — masked phone instead. Verified/claimed emails pass through;
 *  callers gate claimed-vs-verified where identity matters. */
export const maskedActorIdentity=(actor?:string|null)=>
 isPhoneOnlyEmail(actor)?maskPhone(String(actor).replace(/\D/g,'')):String(actor||'');
/** Addresses mail must NEVER be sent to (next114): the reserved
 *  phone-only address above plus RFC 2606/6761 special-use domains.
 *  Email-channel signup/otp/forgot with one of these gets the same
 *  generic answer and no send — otherwise anyone could make the
 *  platform mail-bomb/bounce against .invalid addresses, squat a
 *  phone account's reserved address through the email channel, or
 *  use it to probe whether that phone account exists. */
export const isUndeliverableEmail=(email?:string|null)=>{
 const e=String(email||'').trim().toLowerCase();
 return isPhoneOnlyEmail(e)||/@[^@\s]+\.(invalid|test|example|localhost)$/.test(e)
  ||/@(localhost|example\.(com|net|org))$/.test(e);}

/** Honest Roman message when no WhatsApp gateway is configured.
 *  Never claim a code was sent; email fallback is always offered. */
export const WHATSAPP_UNAVAILABLE_MESSAGE=
 'WhatsApp par code abhi nahi bheja ja sakta — WhatsApp service set nahi hai. Email par code mangwa lein, wo chal raha hai.';

/** Timezone -> country for the default-channel suggestion (browser
 *  only hint; covers the WhatsApp-first markets, else null). */
const TZ_COUNTRY:Record<string,string>={
 'Asia/Karachi':'PK','Asia/Kolkata':'IN','Asia/Calcutta':'IN','Asia/Dhaka':'BD',
 'Asia/Jakarta':'ID','Asia/Makassar':'ID','Asia/Jayapura':'ID','America/Sao_Paulo':'BR',
 'America/Mexico_City':'MX','Africa/Lagos':'NG','Africa/Cairo':'EG','Asia/Kabul':'AF',
 'Asia/Kathmandu':'NP','Asia/Colombo':'LK','Asia/Yangon':'MM','Asia/Manila':'PH',
 'Asia/Ho_Chi_Minh':'VN','Asia/Bangkok':'TH','Asia/Kuala_Lumpur':'MY','Asia/Phnom_Penh':'KH',
 'America/Argentina/Buenos_Aires':'AR','America/Bogota':'CO','America/Lima':'PE',
 'America/Santiago':'CL','America/Caracas':'VE','America/Guayaquil':'EC',
 'America/Guatemala':'GT','America/Santo_Domingo':'DO','Africa/Nairobi':'KE',
 'Africa/Accra':'GH','Africa/Johannesburg':'ZA','Africa/Dar_es_Salaam':'TZ',
 'Africa/Kampala':'UG','Africa/Addis_Ababa':'ET','Africa/Casablanca':'MA',
 'Africa/Algiers':'DZ','Africa/Tunis':'TN','Asia/Baghdad':'IQ','Asia/Amman':'JO',
 'Asia/Beirut':'LB','Asia/Riyadh':'SA','Asia/Dubai':'AE','Asia/Qatar':'QA',
 'Asia/Kuwait':'KW','Asia/Muscat':'OM','Asia/Aden':'YE','Africa/Khartoum':'SD',
 'Europe/Istanbul':'TR',
};
export function suggestedCountry():string|null{
 try{
  const tz=Intl.DateTimeFormat().resolvedOptions().timeZone;
  if(tz&&TZ_COUNTRY[tz])return TZ_COUNTRY[tz];
  const lang=(typeof navigator!=='undefined'&&navigator.language)||'';
  const region=lang.split('-')[1]?.toUpperCase();
  if(region&&countryByCode(region))return region;
 }catch{}
 return null;
}
export const suggestedChannel=():OtpChannel=>
 isWhatsAppFirstCountry(suggestedCountry())?'whatsapp':'email';
