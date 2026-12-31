// Agent 60 — Announcement Countdown app + countdown section config.
// Config lives in Store.settings JSON (unknown keys survive store-settings
// saves via normalizeStoreSettings' merge), so no schema change is needed:
//   countdownMessage, countdownEndsAt (ISO), countdownExpiredText,
//   countdownLink, countdownEvergreen (legacy, ignored: dec31-next146)
export type CountdownConfig={
 message:string;endsAt:string;expiredText:string;link:string;evergreen:boolean;
};
export const defaultCountdown:CountdownConfig={
 message:'Sale jald khatam ho rahi hai — aaj hi order karein!',endsAt:'',expiredText:'Offer khatam ho gayi hai',
 link:'',evergreen:false, // dec31-next146: no invented deadline
};
import {isPublicHttpUrl,isSafeInternalPath} from './url-guard';
const str=(v:any,max:number)=>typeof v==='string'?v.slice(0,max):'';
/** Only internal paths / https links may be used as the bar link. */
export function safeCountdownLink(link:string,fallback=''){
 const l=(link||'').trim();
 if(isSafeInternalPath(l))return l; // central guard: dot-segment escape (next63)
 if(isPublicHttpUrl(l,{httpsOnly:true}))return l; // no loopback/userinfo
 return fallback;
}
export function countdownConfig(settings:any):CountdownConfig{
 const s=(settings&&typeof settings==='object'&&!Array.isArray(settings))?settings:{};
 return{
  message:str(s.countdownMessage,160)||defaultCountdown.message,
  endsAt:str(s.countdownEndsAt,40),
  expiredText:str(s.countdownExpiredText,160)||defaultCountdown.expiredText,
  link:safeCountdownLink(str(s.countdownLink,500)),
  // dec31-next146: evergreen forced off. Blank/past endsAt used to
  // count to tonight midnight and reset daily, so "Sale ends soon"
  // never ended and no offer/price ever changed — platform-invented
  // fake urgency. A legacy stored true cannot resurrect it; the
  // field stays only so saved configs/echoes keep their shape.
  evergreen:false,
 };
}
/**
 * Resolve the ticking target (epoch ms): exactly the seller-set endsAt,
 * or null when there is no real deadline (blank/invalid — bar/section
 * stays hidden). A past endsAt is returned as-is so the UI shows the
 * expired text; it never rolls to a fresh midnight (dec31-next146).
 * `evergreen` is accepted for shape compatibility and ignored.
 */
export function countdownTarget(cfg:Pick<CountdownConfig,'endsAt'|'evergreen'>,now=Date.now()):number|null{
 void now;
 const t=cfg.endsAt?new Date(cfg.endsAt).getTime():NaN;
 return Number.isFinite(t)?t:null;
}
export function countdownParts(diffMs:number){
 const diff=Math.max(0,diffMs);
 return{
  days:Math.floor(diff/86400000),
  hours:Math.floor(diff/3600000)%24,
  minutes:Math.floor(diff/60000)%60,
  seconds:Math.floor(diff/1000)%60,
  expired:diff===0,
 };
}
export const pad2=(n:number)=>String(n).padStart(2,'0');
/** Validate merchant input; returns error message or null. */
export function validateCountdown(cfg:CountdownConfig):string|null{
 if(cfg.endsAt&&!Number.isFinite(new Date(cfg.endsAt).getTime()))
  return 'Sale end date is not a valid date/time.';
 if(cfg.link&&!safeCountdownLink(cfg.link))
  return 'Link must start with / or be a full https:// URL.';
 return null;
}
