/** Seller content visibility (FEATURE-PARITY §12): draft / scheduled / live
 * for Pages + BlogPosts, shared by storefront, sitemap, RSS, search, menus.
 * Model: published=false => draft; published=true + future publishAt =>
 * scheduled; otherwise live. No cron: the predicate is time-based, so a
 * scheduled item goes live on its own. Backdating = publishAt in the past
 * (display date uses publishAt ?? createdAt). */
import {isOnValue,parseStrictDate} from './validation';
export type ContentLike={published:boolean;publishAt?:Date|string|null;createdAt?:Date|string};
// next52 fail-closed: published:"false" is truthy and publishAt:true/[]
// is the epoch, so a draft/scheduled page read live; a corrupt publishAt
// string read 'live' in contentStatus while isLive said no. Only an
// on-value publishes; a present publishAt must parse strict (Date/string)
// and be due — corrupt/wrong-type stays scheduled, never live. Absent/
// null publishAt keeps the legacy live-when-published rule.
const publishAtOf=(c:ContentLike)=>c.publishAt==null||c.publishAt===''?null:parseStrictDate(c.publishAt);
export const isLive=(c:ContentLike,now=new Date())=>{
  if(!isOnValue(c.published))return false;
  if(c.publishAt==null||c.publishAt==='')return true;
  const at=publishAtOf(c);return !!at&&at.getTime()<=now.getTime();};
export const contentStatus=(c:ContentLike,now=new Date()):'draft'|'scheduled'|'live'=>
  !isOnValue(c.published)?'draft':(isLive(c,now)?'live':'scheduled');
/** Prisma where-fragment for live content (spread into a where object). */
export const liveWhere=(now=new Date())=>({
  published:true,
  OR:[{publishAt:null},{publishAt:{lte:now}}],
});
export const displayDate=(c:ContentLike)=>parseStrictDate(c.publishAt)||parseStrictDate(c.createdAt)||new Date();
/** Comma tag list: trim, lowercase, dedupe, cap. */
export function normalizeTags(raw:unknown):string{
  const parts=Array.isArray(raw)?raw:String(raw||'').split(',');
  const seen=new Set<string>();const out:string[]=[];
  for(const p of parts){
    const t=String(p).trim().toLowerCase().replace(/\s+/g,' ').slice(0,40);
    if(t&&!seen.has(t)){seen.add(t);out.push(t)}
    if(out.length>=20)break;
  }
  return out.join(', ');
}
export const tagList=(tags?:string|null)=>normalizeTags(tags||'').split(', ').filter(Boolean);
export const hasTag=(tags:string|null|undefined,tag:string)=>tagList(tags).includes(tag.trim().toLowerCase());
