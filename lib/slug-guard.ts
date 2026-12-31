// Pure slug impersonation guard (no prisma imports: the onboarding
// wizard imports this in the browser, store creation + rename on server).
/** Canonical reserved store slugs — ONE list for create, rename and
 *  subdomain resolution. Create previously used a shorter onboarding
 *  list, so slugs rename/subdomain treat as reserved ('search',
 *  'track', 'app', 'logout', 'null', …) could still be registered. */
export const RESERVED_SLUGS=new Set(['admin','api','app','auth','blog','cart','checkout','dashboard','docs','help','login','logout','mail','onboarding','owner','pricing','privacy','register','s','settings','signup','storvia','support','terms','www','assets','static','cdn','dev','test','null','undefined','official','verified','security','billing','payments','refund','refunds','account','accounts','staff','team','system','platform','helpdesk','faq','features','plans','themes','apps','newsletter','unsubscribe','wishlist','track','recover','confirmation','policies','shop','search','product','collections','pages','accessibility','forgot-password','reset-password','owner-login','verify','manifest','robots','sitemap','health','cron','domains','my-stores','redirects','uploads','v1','webhooks','csp-report','not-found','store','stores','signin','sign-in','register-store','confirm','password','otp','reset','activity','analytics','announcements','campaigns','orders','products','revenue','subscribers','users','invoices','pos','gift-card','gift-cards','customers','integrations','marketing','reports']);
/** Impersonation shapes, not just exact words: any slug carrying the
 * platform name (storvia-official, official-storvia, storvia123) or
 * claiming to be an official/verified/support/billing channel is
 * refused, so a lookalike store cannot pose as Storvia itself. */
export function isImpersonatingSlug(slug:string){
 if(/^(official|verified|support|admin|security|billing|payments|helpdesk)(-|$)/.test(slug)||/-(official|verified|support|admin|security|billing|payments|helpdesk)$/.test(slug))return true; // suffix claim too: brand-support posed as the support channel (prefix-only before)
 return isStorviaLookalike(slug);
}
/** Confusable letters that READ as ASCII (Cyrillic/Greek/Armenian
 *  homoglyphs, dotless ı, long ſ, …). dec30-next91: the sender-name
 *  guard folded these but the platform-name guard did not, and custom
 *  domains reach it punycoded — a single homograph was caught only by
 *  accident (punycode ASCII remainder is edit-distance-1), while
 *  stоrviа.com (Cyrillic о+а) / stórviá.com passed and could be
 *  connected + DNS-verified as a Storvia lookalike. Fold first. */
const CONFUSABLES:Record<string,string>={
 'а':'a','е':'e','о':'o','р':'p','с':'c','у':'y','х':'x','і':'i','ј':'j','ѕ':'s','һ':'h','ԁ':'d','ɡ':'g',
 'т':'t','г':'r','я':'r','в':'b','к':'k','м':'m','н':'h','п':'n','ѵ':'v','ї':'i','є':'e','э':'e',
 'α':'a','β':'b','ε':'e','ι':'i','κ':'k','ν':'v','ο':'o','ρ':'p','τ':'t','υ':'u','μ':'u','χ':'x','ω':'w',
 'օ':'o','ո':'n','ս':'u','ց':'g','ա':'a','ե':'e','ի':'i','ռ':'r','վ':'v','տ':'t',
 'ı':'i','ſ':'s','ɑ':'a','ə':'e','ɪ':'i','ʋ':'v','ƒ':'f','ɔ':'o','ł':'l','đ':'d','ø':'o','æ':'ae','ß':'ss','œ':'oe','þ':'p','ð':'d'};
export const foldConfusables=(raw:unknown)=>String(raw??'').normalize('NFKD')
 .replace(/[\u0300-\u036f]/g,'').toLowerCase().split('').map(c=>CONFUSABLES[c]||c).join('');
/** Only the platform-name shape (storvia / leet / edit-distance-1),
 *  without the official/support claim words — for custom-domain labels,
 *  where support.brand.com and brand.support are legitimate. */
export function isStorviaLookalike(rawSlug:string){
 const slug=foldConfusables(rawSlug);
 // Typosquats: leet-fold each hyphen segment (st0rvia, storv1a) and
 // refuse edit-distance-1 spellings of the platform name (strvia,
 // storviaa, storiva) — lookalike storefronts harvest trust/codes.
 // Creation previously checked only the substring, so storvla/st0rvia
 // could be registered at signup even though rename refused them.
 const leet=(s:string)=>s.replace(/0/g,'o').replace(/1/g,'i').replace(/3/g,'e').replace(/4/g,'a').replace(/5/g,'s').replace(/7/g,'t').replace(/@/g,'a');
 const near=(a:string,b:string)=>{
  if(Math.abs(a.length-b.length)>1)return false;
  let i=0,j=0,d=0;
  while(i<a.length&&j<b.length){
   if(a[i]===b[j]){i++;j++;continue}
   if(++d>1)return false;
   if(a.length>b.length)i++;else if(b.length>a.length)j++;
   else{ // substitution or adjacent transposition
    if(a[i+1]===b[j]&&a[i]===b[j+1]){i+=2;j+=2}else{i++;j++}}}
  return d+(a.length-i)+(b.length-j)<=1;};
 // Also fold the whole slug without hyphens: s-torvia / stor-via segments
 // are each far from the name, joined they are the name itself.
 const joined=leet(slug.replace(/-/g,''));
 if(joined.includes('storvia')||near(joined,'storvia'))return true;
 return slug.split('-').some(seg=>{const f=leet(seg);
  return f.includes('storvia')||near(f,'storvia')});
}

/** Sender/display-name impersonation: inbox shows the name first, so
 *  "S.t.o.r.v.i.a", "ST0RVIA", "Stor Via Support" or "Official Security
 *  Team" must not pass just because the plain substring/regex missed
 *  the spacing, leet or homoglyph spelling. A plain trade word alone
 *  ("Security Shoes", "Official Store") stays allowed. */
export function isImpersonatingSenderName(raw:unknown):boolean{
 const folded=foldConfusables(raw)
  .replace(/0/g,'o').replace(/1/g,'i').replace(/3/g,'e').replace(/4/g,'a').replace(/5/g,'s').replace(/7/g,'t').replace(/@/g,'a').replace(/\$/g,'s');
 const joined=folded.replace(/[^a-z]/g,'');
 if(joined.includes('storvia'))return true;
 const words=folded.split(/[^a-z]+/).filter(Boolean);
 const claim=new Set(['official','security','billing','support','account','admin','helpdesk','verified','payments','refund','refunds']);
 const team=new Set(['team','department','desk','center','centre','support','official','security','billing','account','admin','helpdesk']);
 return words.some((w,i)=>claim.has(w)&&team.has(words[i+1]||''));
}

/** Store identity name (dec31-next144): the slug and the email sender
 *  name were guarded, but the store NAME itself was not — a store
 *  called "Storvia Official Support" (slug auto-suffixed to my-store)
 *  put that claim in the storefront header/footer and, via the
 *  email-template brand fallback, at the top of every order email
 *  ("Sent by Storvia Official Support via Storvia"). Same semantics
 *  as the sender guard: a plain trade word ("Official Store",
 *  "Security Shoes") stays allowed. Logo text shares the rule. */
export const isImpersonatingStoreName=isImpersonatingSenderName;
