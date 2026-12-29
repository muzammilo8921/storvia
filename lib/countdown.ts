// Agent 60 — Announcement Countdown app + countdown section config.
// Config lives in Store.settings JSON (unknown keys survive store-settings
// saves via normalizeStoreSettings' merge), so no schema change is needed:
//   countdownMessage, countdownEndsAt (ISO), countdownExpiredText,
//   countdownLink, countdownEvergreen (bool: restart daily at midnight)
export type CountdownConfig={
 message:string;endsAt:string;expiredText:string;link:string;evergreen:boolean;
};
export const defaultCountdown:CountdownConfig={
 message:'Sale jald khatam ho rahi hai — aaj hi order karein!',endsAt:'',expiredText:'Offer khatam ho gayi hai',
 link:'',evergreen:true,
};
import {isPublicHttpUrl} from './url-guard';
const str=(v:any,max:number)=>typeof v==='string'?v.slice(0,max):'';
/** Only internal paths / https links may be used as the bar link. */
export function safeCountdownLink(link:string,fallback=''){
 const l=(link||'').trim();
 if(l.startsWith('/')&&!l.startsWith('//')&&!l.startsWith('/\\')&&!/[\u0000-\u0020\u007f\\]/.test(l))return l;
 if(isPublicHttpUrl(l,{httpsOnly:true}))return l; // no loopback/userinfo
 return fallback;
}
export function countdownConfig(settings:any):CountdownConfig{
 const s=(settings&&typeof settings==='object')?settings:{};
 return{
  message:str(s.countdownMessage,160)||defaultCountdown.message,
  endsAt:str(s.countdownEndsAt,40),
  expiredText:str(s.countdownExpiredText,160)||defaultCountdown.expiredText,
  link:safeCountdownLink(str(s.countdownLink,500)),
  // Evergreen defaults ON so a freshly installed app ticks immediately
  // (to tonight midnight) before the merchant sets a sale end date.
  // Absent defaults on; present corrupt/"off"/null must not resurrect
  // an expired sale daily — only explicit true-ish keeps evergreen.
  evergreen:s.countdownEvergreen===undefined||s.countdownEvergreen===true
    ||s.countdownEvergreen==='true'||s.countdownEvergreen===1||s.countdownEvergreen==='1',
 };
}
/** Next local midnight strictly after `now`. */
export function nextMidnight(now:number){
 const d=new Date(now);d.setHours(24,0,0,0);return d.getTime();
}
/**
 * Resolve the ticking target (epoch ms), or null when there is nothing to
 * count to (no/invalid endsAt and evergreen off). A past endsAt with
 * evergreen on rolls to tonight midnight; with evergreen off it is returned
 * as-is so the UI can show the expired text.
 */
export function countdownTarget(cfg:Pick<CountdownConfig,'endsAt'|'evergreen'>,now=Date.now()):number|null{
 const t=cfg.endsAt?new Date(cfg.endsAt).getTime():NaN;
 if(Number.isFinite(t)){
  if(t>now)return t;
  return cfg.evergreen?nextMidnight(now):t;
 }
 return cfg.evergreen?nextMidnight(now):null;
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
