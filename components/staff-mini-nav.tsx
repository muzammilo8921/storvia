import Link from 'next/link';
// Staff mini-nav: the only Settings pages staff may open (Activity /
// Redirects / Features), one wrapped row, 44px targets, no h-scroll.
// Without it those pages were dead ends (full tab rail is owner/admin).
const ITEMS:[string,string][]=[['','Dashboard'],['settings/activity','Activity'],
 ['settings/redirects','Redirects'],['settings/features','Features']];
export function StaffMiniNav({slug,seg}:{slug:string;seg:string}){
 return <nav aria-label="Your settings" style={{display:'flex',flexWrap:'wrap',gap:8,margin:'0 0 14px'}}>
  {ITEMS.map(([p,label])=>{
   const href=`/dashboard/${slug}${p?'/'+p:''}`;
   const on=p==='settings/'+seg;
   return <Link key={label} href={href} aria-current={on?'page':undefined}
    className={`pill${on?' on':''}`}
    style={{display:'inline-flex',alignItems:'center',minHeight:44,padding:'8px 14px',
     fontSize:13.5,fontWeight:on?800:650,maxWidth:'100%'}}>{label}</Link>;})}
 </nav>;
}
