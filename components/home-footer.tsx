import Link from 'next/link';
import s from './home-footer.module.css';

const COLS:{title:string;links:[string,string][]}[]=[
 {title:'Product',links:[['Features','#features'],['Themes','#themes'],['Apps','#apps'],['Pricing','#pricing']]},
 // #stories/#guides are real homepage sections (app/page.tsx) that the
 // footer previously left undiscoverable; adding them also balances the
 // columns at four links each instead of 4/3/3.
 {title:'Company',links:[['Blog','/blog'],['Support','/support'],['FAQ','/faq'],['Why Storvia','#stories']]},
 // "Dashboard preview" (the #dashboard section), not "Dashboard": the real
 // dashboard lives in the Account column, and two same-named links pointing
 // to different places are confusing in a screen-reader link list.
 {title:'Developers',links:[['Docs','/docs'],['Dashboard preview','#dashboard'],['How it works','#how'],['Guides','#guides']]},
];

/** Homepage footer: light white glass panel, sheen sweep, staggered link
 *  underlines, live-status pulse and back-to-top. The newsletter capture
 *  lives once, in the #newsletter section above (app/page.tsx); the footer
 *  only links up to it, so the page never shows two identical forms.
 *  Pure server component. */
export function HomeFooter({user}:{user:boolean}){
 const cta=user?'/dashboard':'/signup';
 // Account column follows auth state: signed-in visitors should not be
 // offered Login/Sign up, and signed-out visitors should not be sent to
 // /dashboard only to bounce to the login page.
 const cols=[...COLS,{title:'Account',links:(user
  ?[['Dashboard','/dashboard'],['New store','/onboarding'],['Newsletter','#newsletter']]
  :[['Login','/login'],['Sign up','/signup'],['Newsletter','#newsletter']]) as [string,string][]}];
 return <footer className={s.footer}>
  <div className={s.panel} data-reveal>
   <span className={s.sheen} aria-hidden="true"/>
   <div className={s.grid}>
    <div className={s.brand}>
     <Link href="/" className={s.logo} aria-label="Storvia home">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.webp" alt="" width={34} height={34} loading="lazy" decoding="async"/><span>Storvia</span>
     </Link>
     <p className={s.tag}>Build your store. Own your future.</p>
     <p className={s.status}><i aria-hidden="true"/>All systems live — stores open in minutes</p>
     <div className={s.news}>
      <a className={s.newsLink} href="#newsletter">
       <span>Get Storvia tips &amp; new themes</span>
       <span className={s.newsArrow} aria-hidden="true">→</span>
      </a>
      <p className={s.newsMicro}>The Storvia letter — once in a while, never spam.</p>
     </div>
     <Link className="sv-btn small" href={cta}>{user?'Dashboard':'Start free'}</Link>
    </div>
    {cols.map((col,ci)=><nav key={col.title} aria-label={col.title} className={s.col}>
     <h3>{col.title}</h3>
     {col.links.map(([label,href],i)=>href.startsWith('#')
      ?<a key={label} href={href} style={{'--i':ci*4+i} as React.CSSProperties}>{label}</a>
      :<Link key={label} href={href} style={{'--i':ci*4+i} as React.CSSProperties}>{label}</Link>)}
    </nav>)}
   </div>
   <div className={s.bottom}>
    <span>© {new Date().getFullYear()} Storvia</span>
    <span className={s.motto}>Your store. Your rules.</span>
    <Link href="/owner-login" style={{opacity:.55,fontSize:13}}>Owner login</Link>
    <a className={s.top} href="#top" aria-label="Back to top">↑<span>Top</span></a>
   </div>
  </div>
 </footer>;
}
