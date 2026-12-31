/** Shopper ko server ki raw English kabhi na dikhayein.
 *  Checkout/account/track/review APIs abhi bhi kai English error bhejte
 *  hain ("A product is unavailable.", "Wrong or expired code.") — Roman
 *  UI mein ye shopper ko phansa deta hai: pata hi nahi chalta masla kya
 *  hai aur agla qadam kya hai. Ye mapper pehchani hui English ko Roman
 *  mein badalta hai, pehle se Roman server message waisa hi rakhta hai,
 *  aur na-pehchani hui English ki jagah caller ka Roman fallback deta
 *  hai (raw leak kabhi nahi). API contract nahi badla — sirf display. */
const RULES: [RegExp, string][] = [
  [/store not found/i, 'Ye store link ab kaam nahi kar raha — link bhejne walay se sahi link maang lein. Order nahi hua, paisay nahi katay.'],
  [/temporarily unavailable|store is closed|checkout is closed/i, 'Store abhi order nahi le raha — thodi dair baad dobara try karein. Order nahi hua, paisay nahi katay.'],
  [/cannot accept your order|account is blocked/i, 'Is store par aapka order nahi ho sakta — store se rabta karein. Paisay nahi katay.'],
  [/too many (orders|attempts|tries|requests|reviews|searches)/i, 'Bohat zyada koshish ho gayi hai — kuch minute ruk kar dobara try karein.'],
  [/idempotency key is too weak/i, 'Checkout dobara shuru karein — page refresh karke order karein. Order nahi hua, paisay nahi katay.'],
  [/already used|idempotency/i, 'Ye checkout pehle istemal ho chuka hai — page refresh karke naya checkout shuru karein. Dobara payment na karein jab tak pehla clear na ho.'],
  [/expired or was cancelled|payment link has expired/i, 'Ye order/payment link khatam ho gaya hai — naya order karein. Paisay katay hon to store se rabta karein, dobara pay na karein.'],
  [/could not be verified|total could not be verified/i, 'Order abhi confirm nahi ho saka — page refresh karke dobara try karein. Paisay katay hon to dobara pay na karein, pehle order track karein.'],
  [/delivery option is not available/i, 'Chuna hua delivery option is address par nahi mil raha — page refresh karke doosra option chunein. Order nahi hua, paisay nahi katay.'],
  [/payment method not available/i, 'Ye payment tareeqa abhi nahi chal raha — doosra tareeqa chunein, masalan Cash on Delivery. Order nahi hua, paisay nahi katay.'],
  // dec29-next48: ye server errors generic fallback par girte thay
  // ("dobara payment na karein" wala darr, wajah gayab) — Roman + paisay.
  [/cash on delivery is not available/i, 'Is store par Cash on Delivery nahi hai — doosra payment tareeqa chunein. Order nahi hua, paisay nahi katay.'],
  [/bank transfer is not available/i, 'Is store par bank transfer nahi hai — doosra payment tareeqa chunein, masalan Cash on Delivery. Order nahi hua, paisay nahi katay.'],
  [/invalid payment method/i, 'Payment tareeqa theek chunein — page refresh karke dobara try karein. Order nahi hua, paisay nahi katay.'],
  [/enter a valid phone number/i, 'Mobile number theek likhein — masalan 0300 1234567. Order nahi hua, paisay nahi katay.'],
  [/company name is required/i, 'Company ka naam likhein — is store par ye zaroori hai. Order nahi hua, paisay nahi katay.'],
  [/please accept the terms/i, 'Order karne ke liye shartein (terms) wala box tick karein. Order nahi hua, paisay nahi katay.'],
  [/gift cards are not accepted/i, 'Is store par gift card code nahi chalta — code hata kar order kar dein. Code box ek hi hai. Order nahi hua, paisay nahi katay.'],
  [/cart notes are not accepted/i, 'Cart note is store par nahi chalta — page refresh karke note hata kar order karein. Order nahi hua, paisay nahi katay.'],
  [/tips are not accepted|tip option is not available|custom tips are not accepted|either a tip percentage or a custom tip/i, 'Tip wala option badal gaya hai — page refresh karke tip dobara chunein ya tip hata dein. Order nahi hua, paisay nahi katay.'],
  [/gift wrap is not available|gift messages are not available/i, 'Gift wrap / card paighaam is store par ab nahi hai — page refresh karke baghair is ke order karein. Order nahi hua, paisay nahi katay.'],
  [/discount code has expired|discount has not started|no longer active|usage limit/i, 'Ye discount code ab nahi chalta (khatam ho gaya hai) — code hata kar order kar dein, ya doosra code lagayein. Order nahi hua, paisay nahi katay.'],
  [/first orders only/i, 'Ye discount sirf pehle order par hai — code hata kar order kar dein. Order nahi hua, paisay nahi katay.'],
  [/email or mobile number to check this code/i, 'Is code ko check karne ke liye email ya mobile number likhein, phir code lagayein. Order nahi hua, paisay nahi katay.'],
  [/does not apply to sale items/i, 'Ye discount sale wali cheezon par nahi lagta — code hata kar order kar dein. Order nahi hua, paisay nahi katay.'],
  [/does not apply to these items|no saving on this cart/i, 'Ye discount in cheezon par nahi lagta — code hata kar order kar dein. Order nahi hua, paisay nahi katay.'],
  [/quantity limit is 99/i, 'Ek cheez zyada se zyada 99 ho sakti hai — quantity kam karke dobara try karein. Order nahi hua, paisay nahi katay.'],
  [/variant is unavailable|option no longer available/i, 'Chuna hua option ab nahi mil raha — product page par doosra option chunein, ya ye cheez cart se hata dein. Order nahi hua, paisay nahi katay.'],
  [/product is unavailable|product not found|no longer sold|unavailable/i, 'Cart ki ek cheez ab nahi mil rahi — cart mein ja kar wo cheez hata dein, phir order karein. Order nahi hua, paisay nahi katay.'],
  [/choose a variant/i, 'Pehle product ka option (size/rang) chunein, phir order karein. Order nahi hua, paisay nahi katay.'],
  [/delivery address and city/i, 'Delivery ka pata aur sheher likhein — parcel wahi aayega. Order nahi hua, paisay nahi katay.'],
  [/discount code is not valid|discount codes are not accepted/i, 'Ye discount code nahi chala — spelling check karein, ya code hata kar order kar dein. Code box ek hi hai, discount/gift dono usi mein lagte hain. Order nahi hua, paisay nahi katay.'],
  [/gift card is not valid/i, 'Ye gift card code nahi chala — spelling check karein, ya code hata kar order kar dein. Order nahi hua, paisay nahi katay.'],
  [/not enough loyalty points/i, 'Itne loyalty points nahi hain — points kam karke dobara try karein, ya baghair points ke order kar dein. Order nahi hua, paisay nahi katay.'],
  [/loyalty points are not enabled/i, 'Is store par loyalty points nahi chalte — baghair points ke order kar dein. Order nahi hua, paisay nahi katay.'],
  [/sign in with your account to spend|sign in first/i, 'Pehle apne account mein sign in karein, phir dobara try karein. Order nahi hua, paisay nahi katay.'],
  [/check checkout details|check your details|invalid request|invalid cart|invalid quote/i, 'Details check karke dobara try karein — khaali ya ghalat khana reh gaya lagta hai. Likha hua yahin hai. Order nahi hua, paisay nahi katay.'],
  [/request is too large|checkout request is too large/i, 'Request bohat bari ho gayi — page refresh karke dobara try karein. Order nahi hua, paisay nahi katay.'],
  [/wrong or expired code/i, 'Code ghalat hai ya khatam ho gaya hai — email wala 6-digit code dobara likhein, ya naya code mangwayein.'],
  [/email does not match/i, 'Ye email is account se match nahi karta — wahi email likhein jis se account bana tha.'],
  [/maximum 20 addresses/i, 'Zyada se zyada 20 address save ho sakte hain — purana address hata kar naya jodein.'],
  [/address not found/i, 'Ye address nahi mila — list refresh karke dobara try karein.'],
  [/email is not configured|code email could not be sent/i, 'Code wala email abhi nahi bheja ja sakta — thodi dair baad dobara try karein. COD order ke liye account/email lazmi nahi, mobile number se order ho jayega.'],
  [/logout could not/i, 'Logout nahi ho saka — dobara try karein.'],
  [/enter a valid email|valid email/i, 'Email theek likhein — masalan name@gmail.com. Aam COD order par email khaali bhi chhor sakte hain, mobile number chalega. Order nahi hua, paisay nahi katay.'],
  [/order number and email/i, 'Order number ke saath checkout wala email ya mobile number likhein — dono se order milta hai.'],
  [/order not found/i, 'Order nahi mila. Order number aur checkout wala email / mobile number check kar lein.'],
  [/reviews are off/i, 'Is store/product par review band hain — review nahi bheja ja sakta.'],
  [/already counted/i, 'Aapka vote pehle hi gin liya gaya hai.'],
  [/review not found/i, 'Ye review nahi mila — page refresh karke dobara try karein.'],
  [/already placed/i, 'Ye order pehle hi ho chuka hai — dobara order ya dobara payment na karein, order number se track kar lein.'],
  [/already paid/i, 'Ye order pehle hi pay ho chuka hai — dobara pay na karein, order track karein.'],
  [/not paid online/i, 'Ye order online payment wala nahi hai — COD hai to parcel / pickup / store confirm par cash dein, dobara online pay na karein.'], // dec29-next62 pickup/digital
  [/payment could not start/i, 'Payment shuru nahi ho saki — details check karke dobara try karein. Paisay nahi katay.'],
  [/checkout failed/i, 'Order nahi ho saka — details check karke dobara try karein. Dobara payment na karein jab tak pehla clear na ho.'],
  [/enter a discount code/i, 'Pehle code likhein, phir "Code lagayein" dabayein. Paisay nahi katay.'],
  [/subscription plan is not available/i, 'Chuna hua subscription plan ab nahi mil raha — product page par doosra plan chunein ya ek dafa ki khareed chunein. Order nahi hua, paisay nahi katay.'],
  [/members_only/i, 'sirf members ke liye hai'],
  [/sold out/i, 'stock khatam hai'],
];
/** Pehle se Roman server message (COD email wala, order-nahi-mila wala)
 *  waisa hi dikhayein — usay generic fallback se na badlein. */
const ROMAN = /\b(nahi|karein|chahiye|likhein|khaali|baghair|ho gaya|ho gayi|mil gaya|check kar|dobara|koshish|aapka|aapki|wala|wali|mein|par hai|se rabta)\b/i;
export function shopperError(raw: unknown, fallback: string): string {
  const s = String(raw ?? '').trim();
  if (!s) return fallback;
  const maxItemM = s.match(/maximum (\d+) of any one item/i);
  if (maxItemM) return `Is store par ek cheez zyada se zyada ${maxItemM[1]} ho sakti hai — cart mein quantity kam karke dobara try karein. Order nahi hua, paisay nahi katay.`;
  const maxItemsM = s.match(/maximum (\d+) items per order/i);
  if (maxItemsM) return `Is store par ek order mein zyada se zyada ${maxItemsM[1]} cheezein ho sakti hain — cart mein kuch kam karke dobara try karein. Order nahi hua, paisay nahi katay.`;
  // dec28-next39: stock/members/bundle errors carry the item title —
  // generic fallback left Roman guessing WHICH cheez khatam hui.
  const stockM = s.match(/not enough stock for (.+?)\.?$/i);
  if (stockM) return `"${stockM[1]}" ka stock itna nahi hai — cart mein is ki quantity kam karein ya hata dein, phir order karein. Bundle aur alag cheez ek hi stock se aati hai. Order nahi hua, paisay nahi katay.`;
  const bundleM = s.match(/^(.+?) bundle has no contents yet\.?$/i);
  if (bundleM) return `"${bundleM[1]}" bundle abhi tayyar nahi hai — ye cheez cart se hata kar order karein, ya store se pooch lein. Order nahi hua, paisay nahi katay.`;
  const memberM = s.match(/^(.+?) is for members only\./i);
  if (memberM) return `"${memberM[1]}" sirf members ke liye hai — member account se sign in karein, ya ye cheez cart se hata kar order karein. Order nahi hua, paisay nahi katay.`;
  const variantM = s.match(/choose a variant for (.+?)\.?$/i);
  if (variantM) return `"${variantM[1]}" ka option (size/rang) pehle chunein, phir order karein. Order nahi hua, paisay nahi katay.`;
  const planM = s.match(/subscription plan is not available for (.+?)\.?$/i);
  if (planM) return `"${planM[1]}" ka chuna hua subscription plan ab nahi mil raha — product page par doosra plan ya ek dafa ki khareed chunein. Order nahi hua, paisay nahi katay.`;
  const deliverM = s.match(/we don't deliver to (.+?) yet/i);
  if (deliverM) return `Is store ki delivery abhi ${deliverM[1]} tak nahi hai — address/sheher check karein ya store se rabta karein. Order nahi hua, paisay nahi katay.`;
  // dec28-next40: COD bounds (lib/cod-settings) reached the shopper as
  // raw English / generic fallback after the whole form was filled.
  // dec29-next56: server currency token (JPY/KWD/USD) phenk kar har rakam
  // "Rs" ban jati thi — wahi currency naam se rakhein (PKR = Rs).
  const curLabel=(c:string)=>/^(rs|pkr)$/i.test(c)?'Rs':c;
  const codMinM = s.match(/cash on delivery is available on orders of (\S+) ([0-9][0-9,.]*) or more/i);
  if (codMinM) return `Cash on Delivery sirf ${curLabel(codMinM[1])} ${Number(codMinM[2].replace(/,/g, '')).toLocaleString('en-PK')} ya us se baray order par hai — kuch aur add karein ya doosra payment tareeqa chunein. Order nahi hua, paisay nahi katay.`; // dec30-next104: phone language qeemat/tareekh ke digits badal deti thi (Rs 120.000 / Arabic digits), receipt se mismatch + hydration
  const codMaxM = s.match(/cash on delivery is available up to (\S+) ([0-9][0-9,.]*)/i);
  if (codMaxM) return `Cash on Delivery sirf ${curLabel(codMaxM[1])} ${Number(codMaxM[2].replace(/,/g, '')).toLocaleString('en-PK')} tak ke order par hai — is order ke liye doosra payment tareeqa chunein. Order nahi hua, paisay nahi katay.`;
  // dec29-next48: discount/loyalty ki asal wajah rakam ke saath.
  const discMinM = s.match(/code needs a minimum order of (?:(\S+) )?([0-9][0-9,.]*)/i);
  if (discMinM) return `Ye code kam se kam ${discMinM[1]?curLabel(discMinM[1])+' ':''}${Number(discMinM[2].replace(/,/g, '')).toLocaleString('en-PK')} ke order par lagta hai — kuch aur add karein ya code hata kar order kar dein. Order nahi hua, paisay nahi katay.`;
  const discQtyM = s.match(/discount needs at least (\d+) items?/i);
  if (discQtyM) return `Ye discount kam se kam ${discQtyM[1]} cheezon par lagta hai — cart mein aur add karein ya code hata kar order kar dein. Order nahi hua, paisay nahi katay.`;
  const combineM = s.match(/^(.+?) cannot combine with the applied discount/i);
  if (combineM) return `"${combineM[1]}" doosray discount ke saath nahi lag sakta — jo zyada bachat de wahi lagaya gaya hai. Order nahi hua, paisay nahi katay.`;
  const loyaltyM = s.match(/need at least (\d+) points to redeem \(balance (\d+)\)/i);
  if (loyaltyM) return `Loyalty points kam se kam ${loyaltyM[1]} hon to istemal hote hain — aapke paas ${loyaltyM[2]} hain. Baghair points ke order kar dein. Order nahi hua, paisay nahi katay.`;
  const noteM = s.match(/^(.+?) is required\.?$/i);
  if (noteM && !/company/i.test(s)) return `"${noteM[1]}" likhna zaroori hai — wo khana bhar kar dobara try karein. Order nahi hua, paisay nahi katay.`;
  const minM = s.match(/minimum order is (?:(\S+) )?([0-9][0-9,.]*)/i);
  if (minM) return `Is store par kam se kam ${minM[1]?curLabel(minM[1])+' ':''}${Number(minM[2].replace(/,/g, '')).toLocaleString('en-PK')} ka order hota hai — kuch aur cheezein add karke dobara try karein. Order nahi hua, paisay nahi katay.`;
  for (const [re, roman] of RULES) if (re.test(s)) return roman;
  if (ROMAN.test(s)) return s;
  return fallback;
}
/** Reorder skip reason code ("unavailable"/"members_only"/"sold out")
 *  shopper ko raw code ki surat mein dikhta tha — Roman wajah dein. */
export function reorderReasonRoman(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (/members_only/i.test(s)) return 'sirf members ke liye hai';
  if (/sold out/i.test(s)) return 'stock khatam hai';
  if (/option/i.test(s)) return 'chuna hua option ab nahi milta';
  return 'ab nahi milti';
}
