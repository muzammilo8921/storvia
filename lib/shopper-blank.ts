// dec30-next89: sirf spaces / NBSP / zero-width paste (WhatsApp se copy)
// HTML required + minLength pass kar deta tha — COD order khaali naam/
// address par ban jata, review khaali lag jata. Blank = dikhai dene wala
// koi harf nahi.
const INVISIBLE = /[\s\u200B-\u200D\uFEFF\u00AD]/g;
export function isBlankText(v: unknown): boolean {
  return typeof v !== 'string' || v.replace(INVISIBLE, '') === '';
}
// dec31-next133: address box ki koi had nahi thi, landmark 120 tak —
// dono mil kar submit par chup chaap 500 harf par kat jate thay, aur
// landmark aakhir mein judta hai is liye wohi pehle ghayab hota tha,
// halanke review mein pura pata dikhta tha. Jod kar had yahin naapein;
// caller zyada honay par naam se roke, kabhi khamoshi se kaate nahi.
export const ADDRESS_MAX = 500;
export function joinAddressLandmark(address: unknown, landmark: unknown): { joined: string; overBy: number } {
  const base = cleanText(address);
  const lm = cleanText(landmark);
  const joined = base + (lm ? ` — Landmark: ${lm}` : '');
  return { joined, overBy: Math.max(0, joined.length - ADDRESS_MAX) };
}
// dec31-next134: naam/city/province/company/postal/email khanon ki
// client par koi had nahi thi, lekin server (checkout zod) inhen
// 100/100/100/120/20/200 harf par rok deta hai — WhatsApp se paste
// kiya lamba naam ya city khane mein pura pata review mein theek
// dikhta, order dabane par sirf generic "khaali ya ghalat khana"
// aata, khane ka naam hi nahi, shopper wahin phansa rehta. Had yahin
// naapein (bheji jane wali cleanText value par); caller naam se roke.
export type OverLongField = { id: string; label: string; len: number; max: number; hint: string };
export function overLongCheckoutField(form: Record<string, unknown>): OverLongField | null {
  const fields: [string, string, string, number, string][] = [
    ['name', 'co-name', 'Naam', 120, 'sirf apna pura naam rakhein, baaki tafseel address ya note mein likh dein'],
    ['email', 'co-email', 'Email', 200, 'sirf email likhein, saath ki tafseel hata dein'],
    ['company', 'co-company', 'Company', 120, 'sirf company ka naam rakhein'],
    ['city', 'co-city', 'City (shehar)', 120, 'sirf shehar ka naam rakhein, pura pata address wale khane mein likhein'],
    ['province', 'co-province', 'Sooba / Province', 100, 'sirf soobay ka naam rakhein'],
    ['postalCode', 'co-postal', 'Postal code', 20, 'sirf postal code likhein, masalan 54000'],
    // dec31-next142: saved phone 40 tak hota hai, checkout had 30 thi —
    // prefill order generic error mein phans jata tha, khana naam hi nahi.
    ['phone', 'co-phone', 'Mobile number', 40, 'sirf number rakhein, saath ki tafseel hata dein'],
  ];
  for (const [key, id, label, max, hint] of fields) {
    const len = key === 'phone' ? (typeof form?.[key] === 'string' ? (form[key] as string).length : 0) : cleanText(form?.[key]).length;
    if (len > max) return { id, label, len, max, hint };
  }
  return null;
}
// dec31-next136: cart page/drawer wala order note bhi maxLength=500 +
// setCartNote slice(0,500) se khamoshi se kat jata tha (next135 residual)
// — checkout par wahi kata note jata tha, aakhir wali hidayat ghayab.
// Bheji jane wali cleanText value naapein; caller naam se roke.
export const CART_NOTE_MAX = 500;
export function overLongCartNote(note: unknown): { len: number; max: number; over: number } | null {
  const len = cleanText(note).length;
  return len > CART_NOTE_MAX ? { len, max: CART_NOTE_MAX, over: len - CART_NOTE_MAX } : null;
}
// dec31-next137: return form ki tafseel (500) aur photo link (500) par
// maxLength tha (next135/136 residual) — WhatsApp se lambi tafseel ya
// signed photo link paste karte hi browser aakhir khamoshi se kaat
// deta tha, request usi kate alfaaz / toote link par "bhej di" ho
// jati thi. Bheji jane wali value naapein (tafseel cleanText, photo
// caller saaf karke + https jod kar deta hai); caller maxLength hata
// kar naam se roke, kabhi khamoshi se kaate nahi. id = khane ki
// pehchan ('note' | 'photo'), asal DOM id caller ke paas hai.
export const RETURN_NOTE_MAX = 500;
export const RETURN_PHOTO_MAX = 500;
export function overLongReturnText(reasonNote: unknown, photoSent: unknown): OverLongField | null {
  const fields: [string, string, number, number, string][] = [
    ['note', 'Tafseel', cleanText(reasonNote).length, RETURN_NOTE_MAX,
      'tafseel chhoti karein — sirf wohi rakhein jo store ko zaroor parhna hai, baaki WhatsApp par bata dein'],
    ['photo', 'Photo ka link', typeof photoSent === 'string' ? photoSent.length : 0, RETURN_PHOTO_MAX,
      'itna lamba link yahan nahi jayega — link khaali chhor kar request bhej dein aur photo WhatsApp par bhej dein'],
  ];
  for (const [id, label, len, max, hint] of fields) {
    if (len > max) return { id, label, len, max, hint };
  }
  return null;
}
// dec31-next135: landmark (120) / order note (500) / gift card paigham
// (300) par maxLength tha — WhatsApp se lambi dua/note paste karte hi
// browser aakhir wala hissa khamoshi se kaat deta tha, koi warning
// nahi, aur order usi kate hue alfaaz par chala jata tha (card par
// aadhi dua, rider ko aadhi hidayat). Had yahin naapein bheji jane
// wali value par (note raw jata hai, landmark/gift cleanText); caller
// maxLength hata kar naam se roke, kabhi khamoshi se kaate nahi.
export function overLongCheckoutText(v: {
  landmark?: unknown; note?: unknown; giftMessage?: unknown;
  showNote?: boolean; showGift?: boolean;
}): OverLongField | null {
  const fields: [string, string, number, number, string][] = [
    ['co-landmark', 'Landmark (qareebi mashhoor jagah)', cleanText(v?.landmark).length, 120,
      'sirf qareebi mashhoor jagah rakhein, pura pata address wale khane mein likhein'],
    ...(v?.showNote ? [['co-note', 'Order note',
      typeof v?.note === 'string' ? v.note.length : 0, 500,
      'note chhota karein — sirf wohi rakhein jo rider/store ko zaroor parhna hai'] as [string, string, number, number, string]] : []),
    ...(v?.showGift ? [['co-gift-message', 'Gift card wala paigham',
      cleanText(v?.giftMessage).length, 300,
      'paigham chhota karein — card par yehi alfaaz likhe jayenge, apna naam aakhir mein zaroor rakhein'] as [string, string, number, number, string]] : []),
  ];
  for (const [id, label, len, max, hint] of fields) {
    if (len > max) return { id, label, len, max, hint };
  }
  return null;
}
// dec31-next138: review ke Naam (80) / Unwaan (120) / Review (2000)
// par maxLength tha (next137 residual, is family ka aakhri) — WhatsApp
// se lamba review paste karte hi browser aakhir khamoshi se kaat deta
// tha, koi warning nahi, aur review usi kate alfaaz par lag jata tha;
// draft restore bhi dobara slice kar deta tha. Doosre ReviewForm par
// maxLength nahi tha lekin lamba review server ke generic error mein
// phans jata tha, khane ka naam hi nahi. Bheji jane wali cleanText
// value naapein; caller maxLength hata kar naam se roke, kabhi
// khamoshi se kaate nahi. id = khane ki pehchan, DOM id caller ke paas.
export const REVIEW_NAME_MAX = 80;
export const REVIEW_TITLE_MAX = 120;
export const REVIEW_BODY_MAX = 2000;
export function overLongReviewText(form: { authorName?: unknown; title?: unknown; body?: unknown }): OverLongField | null {
  const fields: [string, string, number, number, string][] = [
    ['name', 'Naam', cleanText(form?.authorName).length, REVIEW_NAME_MAX,
      'sirf apna pura naam rakhein, baaki tafseel review wale khane mein likh dein'],
    ['title', 'Unwaan', cleanText(form?.title).length, REVIEW_TITLE_MAX,
      'unwaan chhota karein — sirf khulasa rakhein, tafseel review wale khane mein likh dein'],
    ['body', 'Review', cleanText(form?.body).length, REVIEW_BODY_MAX,
      'review chhota karein — sirf wohi rakhein jo doosre khareedaron ko zaroor parhna hai, baaki WhatsApp par bata dein'],
  ];
  for (const [id, label, len, max, hint] of fields) {
    if (len > max) return { id, label, len, max, hint };
  }
  return null;
}
// dec31-next139: account ke save-address form mein landmark par
// maxLength=120 tha (checkout next135 mein theek, account reh gaya) —
// lamba landmark khamoshi se kat kar save ho jata tha, halanke address
// chhota ho to pura landmark joined 500 had ke andar aa sakta tha.
// Label (40) / poora naam (120) / city (120) par client had hi nahi
// thi, server generic error deta tha, khane ka naam hi nahi. Bheji
// jane wali cleanText value naapein; caller landmark ka maxLength
// hata kar (joined had next133 wali naam se rokti hai) aur in teenon
// ko naam se roke, kabhi khamoshi se kaate nahi.
export function overLongAccountAddress(form: { label?: unknown; name?: unknown; city?: unknown; phone?: unknown }): OverLongField | null {
  const fields: [string, string, string, number, string][] = [
    ['label', 'acct-addr-label', 'Address ka naam', 40,
      'sirf chhota naam rakhein, masalan Ghar ya Daftar — baaki tafseel address wale khane mein likhein'],
    ['name', 'acct-addr-name', 'Poora naam', 120,
      'sirf apna pura naam rakhein, baaki tafseel address wale khane mein likhein'],
    ['city', 'acct-addr-city', 'City (shehar)', 120,
      'sirf shehar ka naam rakhein, pura pata address wale khane mein likhein'],
    // dec31-next143: address phone (40) is list mein tha hi nahi —
    // lamba number+note generic server error mein phans jata tha.
    ['phone', 'acct-profile-phone', 'Phone number', 40,
      'sirf apna mobile number rakhein, saath ki tafseel hata dein'],
  ];
  for (const [key, id, label, max, hint] of fields) {
    const raw = (form as any)?.[key];
    const len = key === 'phone'
      ? (typeof raw === 'string' ? raw.trim().length : 0)
      : cleanText(raw).length;
    if (len > max) return { id, label, len, max, hint };
  }
  return null;
}
// dec31-next141: profile form ki haden (naam 80, phone 40, address
// 500, city 120 — PATCH zod jitni hi; address/city/phone default
// save-address se sync hote hain is liye unki haden wahi hain).
// Client had na honay par lamba paste generic server error mein
// phans jata tha, khane ka naam hi nahi. Bheji jane wali value
// naapein (naam/address/city cleanText, phone trim); caller naam se
// roke, kabhi khamoshi se kaate nahi.
export function overLongProfile(form: { name?: unknown; phone?: unknown; address?: unknown; city?: unknown }): OverLongField | null {
  const fields: [string, string, string, number, string][] = [
    ['name', 'acct-profile-name', 'Poora naam', 80,
      'sirf apna pura naam rakhein, baaki tafseel address wale khane mein likhein'],
    ['phone', 'acct-profile-phone', 'Phone number', 40,
      'sirf apna mobile number rakhein, saath ki tafseel hata dein'],
    ['address', 'acct-profile-address', 'Address', 500,
      'address chhota karein — ghar, gali, area aur landmark rakhein, baaki tafseel hata dein'],
    ['city', 'acct-profile-city', 'City (shehar)', 120,
      'sirf shehar ka naam rakhein, pura pata address wale khane mein likhein'],
  ];
  for (const [key, id, label, max, hint] of fields) {
    const raw = (form as any)?.[key];
    const len = key === 'phone'
      ? (typeof raw === 'string' ? raw.trim().length : 0)
      : cleanText(raw).length;
    if (len > max) return { id, label, len, max, hint };
  }
  return null;
}
// dec31-next148: teeno talash khanon (header, shop/catalog, search
// page) par maxLength=100 tha — WhatsApp se product ki lambi tafseel
// paste karte hi browser aakhir khamoshi se kaat deta tha, talash usi
// kate alfaaz par chalti thi aur "kuch nahi mila" spelling ka ilzaam
// lagta tha; server bhi q ko 100 par slice kar deta hai (SEARCH_MAX_Q).
// Bheji jane wali cleanText value naapein; caller maxLength hata kar
// naam se roke (fetch/submit dono), kabhi khamoshi se kaate nahi.
export const SEARCH_QUERY_MAX = 100;
// dec31-next149: baaki do talash khane reh gaye thay (next148 residual) —
// account order-search server par 80 harf par slice hota hai, blog talash
// 100 par; WhatsApp paste ka aakhir (asal order number / khaas alfaaz)
// khamoshi se kat jata tha aur "koi order/post nahi mili" spelling ka
// ilzaam lagta tha. Had caller deta hai, usool wahi: naam se roko.
export const ORDER_SEARCH_MAX = 80;
export function overLongSearch(v: unknown, max: number = SEARCH_QUERY_MAX): { len: number; max: number; over: number } | null {
  const len = cleanText(v).length;
  return len > max ? { len, max, over: len - max } : null;
}
export function overLongSearchMsg(len: number, max: number = SEARCH_QUERY_MAX, hint: string = 'Sirf product ka naam ya 2–3 khaas alfaaz rakhein, saath ki tafseel hata dein.'): string {
  return `Talash ${len} harf ki hai — talash ki had ${max} harf hai, itni lambi talash nahi chalegi, spelling ka masla nahi hai. ${hint} Talash nahi chali, likha hua yahin hai. Paisay nahi katay.`;
}
// Kinaron ki invisible safai; andar ke spaces/line waisi hi (address).
export function cleanText(v: unknown): string {
  return typeof v === 'string'
    ? v.replace(/^[\s\u200B-\u200D\uFEFF\u00AD]+|[\s\u200B-\u200D\uFEFF\u00AD]+$/g, '')
    : '';
}
