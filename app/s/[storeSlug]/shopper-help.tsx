import Link from 'next/link';
import {whatsappChatLink} from '@/lib/whatsapp';
/** human5: order help hamesha ek tap door — tracking (order + mobile number,
 * email lazmi nahi), returns policy, aur WhatsApp par store se madad.
 * Sirf tab WhatsApp dikhayein jab store ne number diya ho. */
export function ShopperHelp({slug,whatsappNumber='',context:rawContext='order'}:{slug:string;whatsappNumber?:string;context?:string}){
 const context=typeof rawContext==='string'&&rawContext.trim()?rawContext.trim().slice(0,60):'order'; // dec30-next79: object context WhatsApp msg mein [object] jata tha
 const s=encodeURIComponent(slug);
 // Normalize (03xx -> 923xx) and drop unusable/fake numbers instead of
 // linking wa.me/<raw digits>, which dead-ends or reaches a stranger.
 const wa=whatsappChatLink(whatsappNumber,`Assalamualaikum, mujhay apnay ${context} ke baray mein madad chahiye.`);
 return <nav className="sv-shopper-help" aria-label="Order madad">
  <Link href={`/s/${s}/track`}>Order track karein<span className="muted" style={{fontWeight:500}}> (mobile number se)</span></Link>
  <Link href={`/s/${s}/policies/returns`}>Wapsi / Returns policy</Link>
  {wa&&<a className="sv-wa" href={wa} target="_blank" rel="noreferrer">WhatsApp par madad lein</a>}
 </nav>;
}
