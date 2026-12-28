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
  [/already used|idempotency/i, 'Ye checkout pehle istemal ho chuka hai — page refresh karke naya checkout shuru karein. Dobara payment na karein jab tak pehla clear na ho.'],
  [/expired or was cancelled|payment link has expired/i, 'Ye order/payment link khatam ho gaya hai — naya order karein. Paisay katay hon to store se rabta karein, dobara pay na karein.'],
  [/could not be verified|total could not be verified/i, 'Order abhi confirm nahi ho saka — page refresh karke dobara try karein. Paisay katay hon to dobara pay na karein, pehle order track karein.'],
  [/delivery option is not available/i, 'Chuna hua delivery option is address par nahi mil raha — page refresh karke doosra option chunein. Order nahi hua, paisay nahi katay.'],
  [/payment method not available/i, 'Ye payment tareeqa abhi nahi chal raha — doosra tareeqa chunein, masalan Cash on Delivery. Order nahi hua, paisay nahi katay.'],
  [/quantity limit is 99/i, 'Ek cheez zyada se zyada 99 ho sakti hai — quantity kam karke dobara try karein.'],
  [/variant is unavailable|option no longer available/i, 'Chuna hua option ab nahi mil raha — product page par doosra option chunein, ya ye cheez cart se hata dein. Order nahi hua.'],
  [/product is unavailable|product not found|no longer sold|unavailable/i, 'Cart ki ek cheez ab nahi mil rahi — cart mein ja kar wo cheez hata dein, phir order karein. Order nahi hua, paisay nahi katay.'],
  [/choose a variant/i, 'Pehle product ka option (size/rang) chunein, phir order karein.'],
  [/delivery address and city/i, 'Delivery ka pata aur sheher likhein — parcel wahi aayega.'],
  [/discount code is not valid|discount codes are not accepted/i, 'Ye discount code nahi chala — spelling check karein, ya code hata kar order kar dein. Code box ek hi hai, discount/gift dono usi mein lagte hain.'],
  [/gift card is not valid/i, 'Ye gift card code nahi chala — spelling check karein, ya code hata kar order kar dein.'],
  [/not enough loyalty points/i, 'Itne loyalty points nahi hain — points kam karke dobara try karein, ya baghair points ke order kar dein.'],
  [/loyalty points are not enabled/i, 'Is store par loyalty points nahi chalte — baghair points ke order kar dein.'],
  [/sign in with your account to spend|sign in first/i, 'Pehle apne account mein sign in karein, phir dobara try karein.'],
  [/check checkout details|check your details|invalid request|invalid cart|invalid quote/i, 'Details check karke dobara try karein — khaali ya ghalat khana reh gaya lagta hai. Likha hua yahin hai.'],
  [/request is too large|checkout request is too large/i, 'Request bohat bari ho gayi — page refresh karke dobara try karein. Order nahi hua.'],
  [/wrong or expired code/i, 'Code ghalat hai ya khatam ho gaya hai — email wala 6-digit code dobara likhein, ya naya code mangwayein.'],
  [/email does not match/i, 'Ye email is account se match nahi karta — wahi email likhein jis se account bana tha.'],
  [/maximum 20 addresses/i, 'Zyada se zyada 20 address save ho sakte hain — purana address hata kar naya jodein.'],
  [/address not found/i, 'Ye address nahi mila — list refresh karke dobara try karein.'],
  [/email is not configured|code email could not be sent/i, 'Code wala email abhi nahi bheja ja sakta — thodi dair baad dobara try karein. COD order ke liye account/email lazmi nahi, mobile number se order ho jayega.'],
  [/logout could not/i, 'Logout nahi ho saka — dobara try karein.'],
  [/order not found/i, 'Order nahi mila. Order number aur checkout wala email / mobile number check kar lein.'],
  [/reviews are off/i, 'Is store/product par review band hain — review nahi bheja ja sakta.'],
  [/already counted/i, 'Aapka vote pehle hi gin liya gaya hai.'],
  [/review not found/i, 'Ye review nahi mila — page refresh karke dobara try karein.'],
  [/already paid/i, 'Ye order pehle hi pay ho chuka hai — dobara pay na karein, order track karein.'],
  [/not paid online/i, 'Ye order online payment wala nahi hai — COD par parcel milne par paisay dein.'],
  [/payment could not start/i, 'Payment shuru nahi ho saki — details check karke dobara try karein. Paisay nahi katay.'],
  [/checkout failed/i, 'Order nahi ho saka — details check karke dobara try karein. Dobara payment na karein jab tak pehla clear na ho.'],
  [/enter a discount code/i, 'Pehle code likhein, phir "Code lagayein" dabayein.'],
  [/subscription plan is not available/i, 'Chuna hua subscription plan ab nahi mil raha — product page par doosra plan chunein ya ek dafa ki khareed chunein.'],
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
  const deliverM = s.match(/we don't deliver to (.+?) yet/i);
  if (deliverM) return `Is store ki delivery abhi ${deliverM[1]} tak nahi hai — address/sheher check karein ya store se rabta karein. Order nahi hua, paisay nahi katay.`;
  // dec28-next40: COD bounds (lib/cod-settings) reached the shopper as
  // raw English / generic fallback after the whole form was filled.
  const codMinM = s.match(/cash on delivery is available on orders of \S+ ([0-9][0-9,.]*) or more/i);
  if (codMinM) return `Cash on Delivery sirf Rs ${Number(codMinM[1].replace(/,/g, '')).toLocaleString()} ya us se baray order par hai — kuch aur add karein ya doosra payment tareeqa chunein. Order nahi hua, paisay nahi katay.`;
  const codMaxM = s.match(/cash on delivery is available up to \S+ ([0-9][0-9,.]*)/i);
  if (codMaxM) return `Cash on Delivery sirf Rs ${Number(codMaxM[1].replace(/,/g, '')).toLocaleString()} tak ke order par hai — is order ke liye doosra payment tareeqa chunein. Order nahi hua, paisay nahi katay.`;
  const minM = s.match(/minimum order is ([0-9][0-9,.]*)/i);
  if (minM) return `Is store par kam se kam Rs ${Number(minM[1].replace(/,/g, '')).toLocaleString()} ka order hota hai — kuch aur cheezein add karke dobara try karein. Order nahi hua, paisay nahi katay.`;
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
