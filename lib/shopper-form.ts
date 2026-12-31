// dec31-next111: browser ka native validation bubble ("Please fill out
// this field.") English, chhota aur gayab ho jane wala tha — pehli dafa
// aaya shopper samajhta hi nahi tha ke order kyun nahi hua, aur Roman
// item-named error kabhi chalta hi nahi tha (submit se pehle browser
// rok deta tha). Shopper forms ab noValidate hain aur apni Roman ghalti
// khud dikhate hain, pehle khaane par focus ke saath. Ye helper sirf
// wahi jaanch dohrata hai jo native required/type=email/pattern karta
// tha — is se zyada sakht nahi, taake koi sahi order na ruke.
export function shopperEmailOk(v: unknown): boolean {
  return typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
}
/** PhoneInput ka emitted "+92 3001234567" roop. PK par wahi sakhti jo
 *  pattern="3[0-9]{9}" karta tha; doosre mulk par kul digits ki had. */
export function shopperPhoneOk(v: unknown): boolean {
  if (typeof v !== 'string') return false;
  const d = v.replace(/[^0-9]/g, '');
  if (v.trim().startsWith('+92') || (d.startsWith('92') && d.length <= 12)) {
    return /^923\d{9}$/.test(d);
  }
  return d.length >= 7 && d.length <= 15;
}
export function focusShopperField(id: string) {
  // revealShopperResult (next91) error par focus le jata hai ~30ms baad;
  // khaane par focus us ke baad ho, warna shopper ko khaana dhoondna
  // padta hai. Error role=alert se sun bhi liya jata hai.
  setTimeout(() => {
    try {
      const el = document.getElementById(id);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el?.focus({ preventScroll: true });
    } catch { /* focus na mile to error phir bhi dikhta hai */ }
  }, 220);
}
