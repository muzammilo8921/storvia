// Pure slug impersonation guard (no prisma imports: the onboarding
// wizard imports this in the browser, store creation + rename on server).
/** Impersonation shapes, not just exact words: any slug carrying the
 * platform name (storvia-official, official-storvia, storvia123) or
 * claiming to be an official/verified/support/billing channel is
 * refused, so a lookalike store cannot pose as Storvia itself. */
export function isImpersonatingSlug(slug:string){
 if(slug.includes('storvia')||/^(official|verified|support|admin|security|billing|payments|helpdesk)(-|$)/.test(slug)||/-(official|verified)$/.test(slug))return true;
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
