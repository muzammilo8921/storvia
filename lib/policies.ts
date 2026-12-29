// Store policies: the five standard policy pages every store needs
// (Shopify-style). Policies live in the existing Page table so merchants edit
// them with the normal Pages editor; this module owns the canonical keys,
// slugs, aliases for pages seeded before policies existed, and the default
// text shown until a merchant writes their own.
import type {StorePage} from './pages-editor';
import {isOnValue,parseStrictDate} from './validation';

export type PolicyKey='refund'|'privacy'|'terms'|'shipping'|'contact';
export type PolicyDef={key:PolicyKey;title:string;slug:string;aliases:string[];blurb:string};

export const POLICY_DEFS:PolicyDef[]=[
 {key:'refund',title:'Refund policy',slug:'refund-policy',aliases:['returns','returns-refunds','refund','return-policy'],
  blurb:'How returns, exchanges and refunds work.'},
 {key:'privacy',title:'Privacy policy',slug:'privacy-policy',aliases:['privacy'],
  blurb:'What customer data you collect and how you use it.'},
 {key:'terms',title:'Terms of service',slug:'terms-of-service',aliases:['terms','terms-and-conditions'],
  blurb:'The rules customers agree to when they order.'},
 {key:'shipping',title:'Shipping policy',slug:'shipping-policy',aliases:['shipping','delivery','delivery-policy'],
  blurb:'Delivery times, charges and cash on delivery.'},
 {key:'contact',title:'Contact information',slug:'contact-information',aliases:['contact','contact-us'],
  blurb:'How customers can reach your store.'},
];

export function policyByKey(key:string):PolicyDef|null{
 return POLICY_DEFS.find(p=>p.key===key||p.slug===key||p.aliases.includes(key))||null;
}

/** The merchant's saved page for a policy (canonical slug wins over aliases). */
export function findPolicyPage<T extends {slug:string}>(pages:T[],def:PolicyDef):T|null{
 return pages.find(p=>p.slug===def.slug)||pages.find(p=>def.aliases.includes(p.slug))||null;
}

export function isPolicySlug(slug:string):boolean{return !!policyByKey(slug)}

/** Default policy text, personalised with the store name. Markdown-lite,
 *  rendered by renderPageBody exactly like merchant-written pages. */
export function defaultPolicyBody(def:PolicyDef,storeName:string):string{
 const name=storeName||'our store';
 switch(def.key){
  case 'refund':return `## Returns\n\nIf something you ordered from **${name}** is damaged, wrong, or not as described, contact us within **7 days** of delivery and we will make it right.\n\n1. Message us with your order number and a photo of the item\n2. We arrange a pickup or guide you on returning it\n3. Your refund or replacement is processed within 3–5 working days of us receiving the item\n\n## Conditions\n\n- Items must be unused and in their original packaging\n- Sale items can be exchanged but not refunded, unless damaged or wrong\n\n## Refunds\n\nApproved refunds are sent back the same way you paid. Cash-on-delivery orders are refunded by bank transfer or mobile wallet.`;
  case 'privacy':return `## What we collect\n\nWhen you order from **${name}** we collect only what we need to fulfil your order: your name, phone number, delivery address and order details.\n\n## How we use it\n\n- To deliver your order and contact you about it\n- To send order updates and, only if you subscribe, our newsletter\n\n## What we never do\n\nWe never sell your personal information. We share delivery details only with the courier delivering your parcel.\n\n## Your rights\n\nContact us any time to see, correct, or delete the details we hold about you.`;
  case 'terms':return `## Ordering\n\nBy placing an order with **${name}** you agree to provide correct contact and delivery details, and to accept delivery of the items you ordered.\n\n## Prices\n\nPrices are shown in our store currency and may change without notice. A confirmed order always keeps the price shown when it was placed.\n\n## Cash on delivery\n\nIf you choose cash on delivery, payment is due when your parcel arrives. Repeated refusal of confirmed parcels may lead us to stop offering cash on delivery to that address.\n\n## Liability\n\nWe are not responsible for delays caused by courier services or events outside our control, but we will always help you track your parcel.`;
  case 'shipping':return `## Delivery times\n\n- **Same city:** 1–2 working days\n- **Nationwide:** 2–5 working days\n\n## Charges\n\nDelivery charges are calculated and shown at checkout before you confirm your order. Orders above the free-shipping limit shown at checkout ship free.\n\n## Cash on delivery\n\nPay when your parcel arrives. Please keep your phone reachable so the rider can find you.\n\n## Delays\n\nIf your parcel is late, contact us with your order number and we will chase the courier for you.`;
  case 'contact':return `## Get in touch\n\nQuestions about an order or a product at **${name}**? We reply within one working day.\n\n- **Hours:** Monday to Saturday, 9am – 9pm\n\nUse the contact details shown in our store footer, or reply to your order confirmation message, and include your order number so we can help you faster.`;
 }
}

export type PolicyStatus={def:PolicyDef;page:StorePage|null;live:boolean;url:string};
export function policyStatuses(storeSlug:string,pages:StorePage[]):PolicyStatus[]{
 return POLICY_DEFS.map(def=>{
  const page=findPolicyPage(pages,def);
  // next53: published:"false"/"off" and publishAt:true/[]/garbage read live
  // (content.ts fixed next52; policy status had its own truthy copy).
  const at=page?.publishAt==null||page?.publishAt===''?null:parseStrictDate(page.publishAt);
  return {def,page,live:page?isOnValue(page.published)&&(page.publishAt==null||page.publishAt===''||(!!at&&at.getTime()<=Date.now())):true,url:`/s/${storeSlug}/policies/${def.slug}`};
 });
}

/** Shopper-facing Roman labels for the storefront policy pages only.
 *  POLICY_DEFS titles stay English for seller panels / menus / SEO. */
export const POLICY_ROMAN:Record<PolicyKey,{title:string;blurb:string}>={
 refund:{title:'Wapsi aur refund policy',blurb:'Return, exchange aur refund kaisay hota hai.'},
 privacy:{title:'Privacy policy',blurb:'Aap ki kaun si maloomat li jati hain aur kyun.'},
 terms:{title:'Sharaait (Terms)',blurb:'Order karne par kin baaton par razamandi hoti hai.'},
 shipping:{title:'Delivery policy',blurb:'Delivery ka waqt, charges aur Cash on Delivery.'},
 contact:{title:'Rabta maloomat',blurb:'Store se rabta kaisay karein.'},
};

/** Roman rendering of defaultPolicyBody — same terms, word for word in
 *  meaning, for shoppers. Used only on the storefront when the store has
 *  not written its own policy (the page says so, plainly). */
export function defaultPolicyBodyRoman(def:PolicyDef,storeName:string):string{
 const name=storeName||'hamari store';
 switch(def.key){
  case 'refund':return `## Wapsi (Returns)\n\nAgar **${name}** se mangwai gayi cheez kharab, ghalat, ya tasveer/tafseel se mukhtalif niklay, to delivery ke **7 din** ke andar rabta karein — hum masla theek kar dein gay.\n\n1. Order number aur cheez ki photo bhej kar message karein\n2. Hum pickup ka bandobast karein gay ya wapsi ka tareeqa bata dein gay\n3. Cheez wapas milne ke 3–5 working days mein refund ya replacement ho jayega\n\n## Sharaait\n\n- Cheez istemal na hui ho aur asal packing mein ho\n- Sale wali cheez exchange ho sakti hai, refund nahi — siwaye kharab ya ghalat niklay\n\n## Refund\n\nManzoor-shuda refund usi tareeqay se wapas bheja jata hai jis se payment hui thi. Cash on Delivery walay order ka refund bank transfer ya mobile wallet se hota hai.`;
  case 'privacy':return `## Hum kya maloomat lete hain\n\nJab aap **${name}** se order karte hain to sirf wohi maloomat li jati hain jo order poora karne ke liye chahiyein: aap ka naam, mobile number, delivery ka pata aur order ki tafseel.\n\n## Istemal kaisay hota hai\n\n- Order deliver karne aur us ke baray mein rabta karne ke liye\n- Order ki updates bhejne ke liye, aur newsletter sirf tab jab aap khud subscribe karein\n\n## Hum kabhi nahi karte\n\nAap ki zaati maloomat kabhi nahi bechi jateen. Delivery ki tafseel sirf us courier ko di jati hai jo aap ka parcel la raha ho.\n\n## Aap ke huqooq\n\nApni maloomat dekhne, theek karwane ya delete karwane ke liye kisi bhi waqt rabta karein.`;
  case 'terms':return `## Order karna\n\n**${name}** par order karke aap razamand hain ke rabta aur delivery ki tafseel durust dein gay aur mangwai gayi cheezein wasool karein gay.\n\n## Qeematein\n\nQeematein store ki currency mein dikhai jati hain aur baghair pehle bataye badal sakti hain. Confirm shuda order ki qeemat wohi rehti hai jo order ke waqt dikhai gayi thi.\n\n## Cash on Delivery\n\nAgar Cash on Delivery chunein to payment parcel milne par deni hai. Confirm shuda parcel baar baar lene se inkaar par is patay ke liye Cash on Delivery band ki ja sakti hai.\n\n## Zimmedari\n\nCourier ki wajah se honay wali dair ya hamaray ikhtiyar se bahar wajah ki zimmedari hum par nahi, lekin parcel track karne mein hum hamesha madad karein gay.`;
  case 'shipping':return `## Delivery ka waqt\n\n- **Usi shehar mein:** 1–2 working days\n- **Poore mulk mein:** 2–5 working days\n\n## Charges\n\nDelivery charges checkout par order confirm karne se pehle hisaab karke dikhai jate hain. Checkout par dikhai gayi free-shipping hadd se zyada ke order par delivery muft hoti hai.\n\n## Cash on Delivery\n\nParcel milne par paisay dein. Mobile qareeb rakhein taake rider aap tak pohanch sakay.\n\n## Dair ho jaye to\n\nParcel dair se aaye to order number ke saath rabta karein, hum courier se pata karke bata dein gay.`;
  case 'contact':return `## Rabta karein\n\n**${name}** par order ya kisi cheez ke baray mein sawal hai? Hum ek working day ke andar jawab dete hain.\n\n- **Waqt:** Peer se Hafta, subah 9 se raat 9 bajay tak\n\nStore ke footer mein di gayi rabta tafseel istemal karein, ya order confirmation message ka jawab dein — order number zaroor likhein taake madad jaldi ho sakay.`;
 }
}
