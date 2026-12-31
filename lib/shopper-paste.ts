import {latinDigits} from './shopper-digits';
/** dec30-next92: WhatsApp / SMS se copy kiya hua sahi order number, code
 * ya email aksar saath ke nishano ke saath aata hai — "Order #SV-999.",
 * '"SALE12".', "<name@gmail.com>," ya "name @ gmail.com". System inhen
 * ghalat spelling samajh kar "order nahi mila / code nahi chala" keh
 * deta tha, halanke cheez sahi thi. Paste ke gird ke nishan input par
 * hi saaf kar dein; asal value (imported "#1001" ki exact spelling
 * samait) waisi hi rehti hai. */
const WRAP=/^[\s<([{'"`“”‘’]+|[\s>)}\]'"`“”‘’.,;:!?]+$/g;
// "<name@gmail.com>," / '"SALE12".' — nishan aur jumla-punctuation dono
// kinaron par mile hue hote hain, ek hi pass kaafi nahi.
const unwrap=(s:string)=>{let prev='';while(prev!==s){prev=s;s=s.replace(WRAP,'')}return s};
export function cleanEmailPaste(v:unknown):string{
 return unwrap(latinDigits(v).replace(/^mailto:/i,'')
  .replace(/[\u200B-\u200D\uFEFF\s]+/g,'')).toLowerCase();
}
export function cleanCodePaste(v:unknown):string{
 return unwrap(latinDigits(v).trim()).replace(/\s+/g,'').toUpperCase();
}
/** dec31-next131: return photo link WhatsApp se aksar nishano / jumlay ke
 * saath aata hai — '"https://…/photo.jpg".' ya "Photo ye hai: https://…
 * dekhein". Poora kachra server ko jata tha, server khamoshi se photo
 * link gira deta tha: shopper samajhta photo lag gayi, store ko kabhi
 * mili hi nahi. Asal link nikaal lein; link na ho to likha hua waisa
 * hi wapas karein taake caller naam se mana kar sake. */
export function cleanPhotoLinkPaste(v:unknown):string{
 const raw=String(v??'').replace(/[\u200B-\u200D\uFEFF]/g,'').trim();
 const m=raw.match(/https?:\/\/[^\s<>"'“”‘’]+/i);
 if(m)return m[0].replace(/[.,;:!?)\]}]+$/,'');
 return unwrap(raw).replace(/[.,;:!?]+$/,'');
}
export function cleanOrderNumberPaste(v:unknown):string{
 const raw=latinDigits(v);
 // Poora jumla paste ho gaya ("Order #SV-999 hai.") to asal number nikaal
 // lein; akela number ho to exact spelling (imported "#1001") na badlein.
 const sv=raw.match(/SV[-\s]?[A-Z0-9]{3,}(?:-[A-Z0-9]+)*/i);
 if(sv&&raw.replace(sv[0],'').replace(/[\s#<([{'"`“”‘’.,;:!?)\]}]/g,'').length>0)
  return 'SV-'+sv[0].replace(/^SV[-\s]?/i,'').toUpperCase();
 const hash=raw.match(/#\d[\w-]*/);
 if(hash&&raw.replace(hash[0],'').replace(/[\s<([{'"`“”‘’.,;:!?)\]}]/g,'').length>0)
  return hash[0].replace(/[.,;:!?]+$/,'').toUpperCase();
 return unwrap(raw.replace(/\s+/g,'')).toUpperCase();
}
/** dec31-next145: courier AWB / lamba tracking id order number ki jagah
 * paste ho jata tha — server had (track/link-order 64, payment-retry
 * 80) se lamba number zod par ruk kar generic "order number aur
 * email/mobile likhein" ya "pending order nahi mila" khata tha,
 * lambai kabhi naam se nahi aati thi, shopper spelling theek karta
 * rehta tha. Caller POST se pehle naam se mana kare. */
export function overLongOrderNumber(v:unknown,max=64):number|null{
 const len=cleanOrderNumberPaste(v).length;
 return len>max?len:null;
}
/** dec31-next146: payment-retry email ki server had 200 harf hai
 * (checkout/retry route), lekin box/initial/session 254 tak leta tha
 * — 201-254 harf wala sahi-format email POST par generic "details
 * check karein" khata tha, lambai naam se kabhi nahi aati thi,
 * shopper spelling theek karta rehta tha. Caller POST se pehle
 * naam se mana kare; initial/session slice(0,254) bhi hata diya
 * taake asal lambai chup chaap kat kar ghalat na dikhe. */
export function overLongEmail(v:unknown,max=200):number|null{
 const len=cleanEmailPaste(v).length;
 return len>max?len:null;
}
export function overLongEmailMsg(v:unknown,len:number,max:number,tail:string,hint='Wahi chhota email likhein jo checkout par diya tha, saath ki tafseel hata dein.'):string{
 // dec31-next147: baaki shopper email khanon (stock-khabar 200,
 // newsletter/review/track 254) par bhi yehi generic spelling ilzaam
 // tha — hint har khane ke hisaab se, lambai hamesha naam se.
 const shown=cleanEmailPaste(v).slice(0,24);
 return `"${shown}…" wala email ${len} harf ka hai — email ki had ${max} harf hai, itna lamba email check nahi hoga, spelling ka masla nahi hai. ${hint} ${tail} Paisay nahi katay.`;
}
export function overLongOrderNumberMsg(v:unknown,len:number,max:number,tail:string):string{
 const shown=cleanOrderNumberPaste(v).slice(0,24);
 return `"${shown}…" wala order number ${len} harf ka hai — order number ki had ${max} harf hai, itna lamba number check nahi hoga, spelling ka masla nahi hai. Sirf confirmation wala order number (SV-…) rakhein, courier wala tracking number ya saath ki tafseel hata dein. ${tail} Paisay nahi katay.`;
}
/** dec31-next132: checkout tip box har ghair-digit nikaal deta tha —
 * WhatsApp paste "Rs. 500" ka currency wala dot decimal ban kar tip
 * ".500" (Rs 1) ho jati thi, aur "-500" ka minus ghayab ho kar tip
 * +500 katne ko tayyar thi. Asal rakam nikaalein; minus wali rakam
 * kabhi ulta charge na bane — caller naam se mana kare. */
export function parseTipPaste(v:unknown):{value:string;negative:string}{
 const raw=latinDigits(v).replace(/[​-‍﻿]/g,'');
 const m=raw.match(/(?:\d[\d,]*(?:\.\d*)?|\.\d+)/);
 if(!m)return{value:raw.trim()==='.'?'.':'',negative:''};
 const before=raw.slice(0,m.index);
 const amount=m[0].replace(/,/g,'');
 // "500/-" ka minus rakam ke BAAD hai (Pakistani likhai), wo negative
 // nahi; minus rakam se pehle ho aur us se pehle koi digit/slash na ho.
 if(/(?:^|[^\d/])[-−–]\s*$/.test(before))return{value:'',negative:amount};
 const value=amount.startsWith('.')?'0'+amount:amount;
 return{value,negative:''};
}
/** dec31-next144: discount/gift code ki server had 50 harf hai
 * (discount/gift-card/checkout zod), lekin ek-code-box 260 tak
 * leta hai (5 codes comma samait) — WhatsApp se paste kiya ek
 * lamba code (57 harf) preview POST par zod 400 kha jata tha,
 * gift fallback bhi, aur jawab sirf "spelling check karein"
 * tha; sahi lambay code ki wajah kahin nahi, baaki sahi codes
 * bhi usi POST mein ruk jate thay. Bhejne se pehle naam se
 * rokein; caller Roman wajah de, POST na bheje. */
export const CODE_MAX = 50;
export function overLongCode(codes: string[]): string | null {
  return codes.find(c => c.length > CODE_MAX) || null;
}
