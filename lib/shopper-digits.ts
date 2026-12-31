/** dec30-next87: Pakistani shoppers type/paste Urdu digits (۰۱۲۳, U+06F0),
 * Arabic-Indic (٠١٢٣, U+0660) or fullwidth (０１２３) from an Urdu keyboard /
 * WhatsApp copy. Every shopper input stripped or rejected them silently:
 * COD phone vanished, quantity stayed 1, track/code/loyalty failed as if
 * the shopper typed wrong. Convert to Latin digits at the input edge;
 * stored/sent values stay the same shape as before. */
export function latinDigits(v:unknown):string{
 return String(v??'')
  .replace(/[\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/g,ch=>{
   const c=ch.charCodeAt(0);
   const d=c>=0xFF10?c-0xFF10:c>=0x06F0?c-0x06F0:c-0x0660;
   return String(d);})
  .replace(/\u066B/g,'.') // Arabic decimal separator ٫
  .replace(/\u066C/g,''); // Arabic thousands separator ٬
}
