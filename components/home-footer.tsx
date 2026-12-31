'use client';
import Link from 'next/link';
import {useSignedIn} from './home-client';
import s from './home-footer.module.css';

// Only links to sections/pages that exist. Support lives only in the
// legal row below (was duplicated in Company/Account columns too).
// Legal row uses plain <a>
// with exact labels so Privacy/Terms/Refund/Support are always in
// the page text layer (Zohaib recheck).
const COLS:{title:string;links:[string,string][]}[]=[
 {title:'Product',links:[['Features','#features'],['Themes','#themes'],['Apps','#apps'],['How it works','#how'],['Pricing','#pricing']]},
 {title:'Help',links:[['Theme guide','/blog'],['FAQ','/faq'],['Developer docs','/docs']]},
];

/** Homepage footer. No repeat CTA button — nav/hero/pricing/final carry it. */
export function HomeFooter({user:initialUser,base=''}:{user:boolean;base?:string}){
 const user=useSignedIn(initialUser);
 const cols=[...COLS,{title:'Account',links:(user
  ?[['Dashboard','/dashboard']]
  :[['Login','/login'],['Start free month','/signup']]) as [string,string][]}];
 return <footer className={s.footer}>
  {/* No data-reveal: footer was blank on fast scroll to bottom. */}
  <div className={s.panel}>
   <span className={s.sheen} aria-hidden="true"/>
   <div className={`${s.grid} sv-foot-grid2`}>
    <div className={s.brand}>
     <Link href="/" className={s.logo} aria-label="Storvia home">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-96.webp" alt="" width={34} height={34} loading="lazy" decoding="async"/><span>Storvia</span>
     </Link>
     <p className={s.tag}>Build your store. Own your future.</p>
     <p className={s.tag}>Storvia never asks for your password or login code.</p>
    </div>
    {cols.map((col,ci)=><nav key={col.title} aria-label={col.title} className={s.col}>
     <h2>{col.title}</h2>
     {col.links.map(([label,href],i)=>href.startsWith('#')
      ?<a key={label} href={`${base}${href}`} style={{'--i':ci*4+i} as React.CSSProperties}>{label}</a>
      :<Link key={label} href={href} style={{'--i':ci*4+i} as React.CSSProperties}>{label}</Link>)}
    </nav>)}
   </div>
   <div className={s.bottom}>
    <span>© {new Date().getFullYear()} Storvia{process.env.NEXT_PUBLIC_BUILD_HASH?` · Build ${process.env.NEXT_PUBLIC_BUILD_HASH}`:''}</span>
    <span className={s.legal}>
     <a href="/privacy">Privacy</a>
     <a href="/terms">Terms</a>
     <a href="/refund">Refund</a>
     <a href="/support">Support</a>
     <a href="/accessibility">Accessibility</a>
    </span>
    <a className={s.top} href={`${base}#top`} aria-label="Back to top">↑<span>Top</span></a>
   </div>
  </div>
 </footer>;
}
